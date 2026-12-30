// The UI's own settings (decision 0044): the page Rackward opens on and the
// pages pinned to the sidebar. One set for the install, so every browser and
// phone gets the same.
package api

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"os"
	"slices"
	"strings"

	"github.com/Bestbow35/rackward/internal/localtls"
	"github.com/Bestbow35/rackward/internal/widgets"
)

const (
	settingDefaultPage = "default_page"
	settingNav         = "nav"
)

// startPages can be the page Rackward opens on: the ones that show the lab.
var startPages = []string{"home", "map", "racks", "floors", "domains", "ipam", "exposure", "models",
	"services", "soc", "security", "network", "health", "backups", "power", "updates", "configs", "alerts", "logs", "media",
	"notes", "recovery", "assets"}

// navPages can be pinned to the sidebar: the start pages, plus the tools and
// setup pages. Account isn't one: it has a fixed place at the bottom of the
// sidebar (decision 0049), so a list saved with it is read without it.
var navPages = append(slices.Clone(startPages), "labels", "showcase", "start", "sources")

// UISettings is GET /api/settings.
type UISettings struct {
	HTTPS       *localtls.Status `json:"https,omitempty"`
	DefaultPage string           `json:"default_page"`
	// Nav is the pages pinned to the sidebar; null = the UI's own choice.
	Nav []string `json:"nav"`
	// OwnIconFirst: Home cards show the app's own icon before the bundled one (M32).
	OwnIconFirst bool `json:"own_icon_first"`
	// InternetWidgets: Home widgets that call internet services are allowed
	// (M34, off by default); InternetServices are those widgets and the hosts
	// they would call.
	InternetWidgets  bool                      `json:"internet_widgets"`
	InternetServices []widgets.InternetService `json:"internet_services"`
}

// GET /api/settings
func (s *server) settings(w http.ResponseWriter, r *http.Request) {
	hd, ok := s.homeData(w)
	if !ok {
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), dbTimeout)
	defer cancel()
	def, err := hd.UISetting(ctx, settingDefaultPage)
	var nav string
	if err == nil {
		nav, err = hd.UISetting(ctx, settingNav)
	}
	var own, inet string
	if err == nil {
		own, err = hd.UISetting(ctx, settingOwnIconFirst)
	}
	if err == nil {
		inet, err = hd.UISetting(ctx, widgets.SettingInternet)
	}
	if err != nil {
		s.log.Error("api: settings", "err", err)
		writeError(w, http.StatusInternalServerError, "could not load the settings")
		return
	}
	out := UISettings{DefaultPage: def, OwnIconFirst: own == "1", InternetWidgets: inet == "1",
		InternetServices: widgets.InternetServices()}
	if !slices.Contains(startPages, out.DefaultPage) {
		out.DefaultPage = "soc"
	}
	if nav != "" {
		var saved []string
		if json.Unmarshal([]byte(nav), &saved) == nil {
			// A page this version no longer has is left out.
			out.Nav = slices.DeleteFunc(saved, func(p string) bool { return !slices.Contains(navPages, p) })
		}
	}
	if s.localTLS != nil && !s.auth.cfg.Demo && s.auth.cfg.Mode == AuthPassword && s.auth.stillValid(r) {
		st := s.localTLS.Status()
		if st.State == "on" && !st.LocalOnly {
			st.Blockers = httpBlockers()
		}
		out.HTTPS = &st
	}
	writeJSON(w, http.StatusOK, out)
}

// PUT /api/settings {default_page?, nav?}: what's left out stays; "nav": null
// goes back to the UI's own choice of pinned pages.
func (s *server) putSettings(w http.ResponseWriter, r *http.Request) {
	hd, ok := s.homeData(w)
	if !ok {
		return
	}
	var b struct {
		HTTPSAction  *string         `json:"https_action"`
		DefaultPage  *string         `json:"default_page"`
		Nav          json.RawMessage `json:"nav"`
		OwnIconFirst *bool           `json:"own_icon_first"`
		// InternetWidgets: M34's switch.
		InternetWidgets *bool `json:"internet_widgets"`
	}
	if !decodeStrict(w, r, &b) {
		return
	}
	if b.HTTPSAction != nil {
		if s.localTLS == nil || s.auth.cfg.Demo || s.auth.cfg.Mode != AuthPassword || !s.auth.stillValid(r) {
			writeError(w, 403, "a local administrator session is required")
			return
		}
		if b.Nav != nil || b.DefaultPage != nil || b.OwnIconFirst != nil || b.InternetWidgets != nil {
			writeError(w, 400, "save HTTPS separately")
			return
		}
		if *b.HTTPSAction == "restrict" {
			socSensorLock.Lock()
			defer socSensorLock.Unlock()
			if reasons := httpBlockers(); len(reasons) > 0 {
				writeError(w, 409, "Check senders before closing HTTP: "+strings.Join(reasons, ", "))
				return
			}
		}
		if err := s.localTLS.Change(r, *b.HTTPSAction); err != nil {
			writeError(w, 400, err.Error())
			return
		}
		s.log.Info("local HTTPS", "action", *b.HTTPSAction)
		if *b.HTTPSAction == "confirm" {
			s.auth.endOtherSessions("", "")
			s.auth.handleLogout(w, r)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	save := map[string]string{}
	if b.InternetWidgets != nil {
		save[widgets.SettingInternet] = map[bool]string{true: "1", false: ""}[*b.InternetWidgets]
	}
	if b.OwnIconFirst != nil {
		save[settingOwnIconFirst] = map[bool]string{true: "1", false: ""}[*b.OwnIconFirst]
	}
	if b.DefaultPage != nil {
		if !slices.Contains(startPages, *b.DefaultPage) {
			writeError(w, http.StatusBadRequest, "default_page: not a page Rackward can open on")
			return
		}
		save[settingDefaultPage] = *b.DefaultPage
	}
	switch {
	case b.Nav == nil:
	case string(bytes.TrimSpace(b.Nav)) == "null":
		save[settingNav] = "" // removes it
	default:
		var pages []string
		if err := json.Unmarshal(b.Nav, &pages); err != nil || pages == nil {
			writeError(w, http.StatusBadRequest, "nav is a list of pages, or null")
			return
		}
		seen := map[string]bool{}
		for _, p := range pages {
			if !slices.Contains(navPages, p) || seen[p] {
				writeError(w, http.StatusBadRequest, "nav: each page once, from the sidebar's pages")
				return
			}
			seen[p] = true
		}
		enc, err := json.Marshal(pages)
		if err != nil {
			s.manualError(w, "save the settings", err)
			return
		}
		save[settingNav] = string(enc)
	}
	if len(save) == 0 {
		writeError(w, http.StatusBadRequest, "nothing to save: send default_page, nav, own_icon_first or internet_widgets")
		return
	}
	ctx, cancel := manualCtx(r)
	defer cancel()
	for k, v := range save {
		if err := hd.SetUISetting(ctx, k, v); err != nil {
			s.manualError(w, "save the settings", err)
			return
		}
	}
	if b.InternetWidgets != nil {
		s.log.Info("api: home widgets that call internet services", "on", *b.InternetWidgets)
		if s.widgets.Loop != nil {
			s.widgets.Loop.Trigger() // read (or stop reading) them now
		}
	}
	s.broker.PublishHome()
	w.WriteHeader(http.StatusNoContent)
}

// The manager is polled locally. Only these three senders post to SOCward.
func httpBlockers() []string {
	var reasons []string
	for _, item := range []struct{ id, label string }{{"pve", "Proxmox host"}, {"ids", "Suricata"}, {"index", "Wazuh indexer"}} {
		_, err := os.Stat("/etc/socward/soc-" + item.id + ".key")
		if errors.Is(err, os.ErrNotExist) {
			continue
		}
		var sample socSample
		if err != nil || !socRead(socSensorFile(item.id), &sample) || sample.At < socNow()-180 || sample.At > socNow()+30 {
			reasons = append(reasons, item.label+" (no recent sample)")
		} else if sample.Transport != "HTTPS" {
			reasons = append(reasons, item.label+" (HTTPS unverified)")
		}
	}
	return reasons
}
