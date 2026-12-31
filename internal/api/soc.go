package api

import (
	"encoding/json"
	"github.com/Bestbow35/rackward/internal/collector/proxmox"
	"github.com/Bestbow35/rackward/internal/lab"
	"net/http"
	"os"
	"time"
)

const labSignal = "/var/lib/socward/.lab-request"

func (s *server) soc(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if s.auth.cfg.Mode != AuthPassword || s.auth.cfg.Demo || s.auth.user(r) == "" {
		writeError(w, 403, "Password session required")
		return
	}
	if r.URL.Path == "/api/soc/status" && r.Method == "GET" && r.URL.Query().Get("notifications") == "1" {
		s.notificationCenter(w, r)
		return
	}
	if r.URL.Path == "/api/soc/pihole" {
		s.piSecurity(w, r)
		return
	}
	if r.URL.Path == "/api/soc/dns" {
		dnsChange(w, r, s.auth.user(r), fromNearby(r))
		return
	}
	if r.URL.Path == "/api/soc/plan" {
		serveLabPlan(w, r)
		return
	}
	_, err := os.Stat("/run/socward-lab/socward-enabled")
	if r.Method == "POST" {
		if err != nil || r.Header.Get("X-Lab-Action") != "update" || r.Header.Get("Origin") == "" || r.Header.Get("Origin") != "https://"+r.Host && r.Header.Get("Origin") != "http://"+r.Host {
			writeError(w, 403, "Update unavailable")
			return
		}
		f, e := os.OpenFile(labSignal, os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if e != nil {
			writeError(w, 409, "Update already requested or unavailable")
			return
		}
		f.Close()
		writeJSON(w, 202, map[string]bool{"queued": true})
		return
	}
	if r.URL.Path == "/api/soc/network" {
		writeJSON(w, 200, lab.Read())
		return
	}
	answer := map[string]any{"version": s.build.Version, "guests": proxmox.SOCGuests(), "enabled": err == nil}
	for _, key := range []string{"wazuh", "update"} {
		if buf, e := os.ReadFile("/run/socward-lab/" + key + ".json"); e == nil && json.Valid(buf) {
			answer[key] = json.RawMessage(buf)
		}
	}
	if r.URL.Path != "/api/soc/status" {
		answer["hosts"] = proxmox.SOCHosts()
		socDetails(r.Context(), s.data, answer)
		if r.URL.Query().Get("series") == "0" {
			delete(answer, "series")
		}
		dnsStatus(answer)
		if answer["dnsEnabled"] == true {
			answer["dnsLocal"] = fromNearby(r)
		}
	} else {
		delete(answer, "guests")
		delete(answer, "wazuh")
	}
	writeJSON(w, 200, answer)
}

// Reuse existing bounded records. Do not send history series, message bodies,
// credentials or raw delivery errors to the bell.
func (s *server) notificationCenter(w http.ResponseWriter, r *http.Request) {
	type delivery struct {
		ID, Incident               int64
		At                         time.Time
		Title, Kind, State, Target string
	}
	history := latestFeed.Load()
	if history == nil {
		history = &feedSummary{}
	}
	partial := history.Last < socNow()-180
	var audit []dnsRecord
	if !socRead(auditFile, &audit) {
		audit = nil
		if _, err := os.Stat(auditFile); !os.IsNotExist(err) {
			partial = true
		}
	}
	var sent []delivery
	if db, ok := s.data.(AlertData); ok {
		rows, err := db.Notifications(r.Context(), 60)
		if err != nil {
			partial = true
		}
		for _, n := range rows {
			at := n.CreatedAt
			if !n.SentAt.IsZero() {
				at = n.SentAt
			}
			sent = append(sent, delivery{n.ID, n.IncidentID, at, n.Title, n.Kind, n.State, n.Target})
		}
	} else {
		partial = true
	}
	writeJSON(w, 200, map[string]any{"feed": history.Feed, "dns": audit[:min(len(audit), 50)], "deliveries": sent, "partial": partial})
}
