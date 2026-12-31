package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/Bestbow35/rackward/internal/collector"
	pidns "github.com/Bestbow35/rackward/internal/collector/dns"
)

type piCatalog interface {
	Collectors(context.Context) ([]collector.Collector, error)
}
type piPermission struct{ Source, URL, Password, CAFile string }

const piPolicy = "/etc/socward/pihole-action.json"
const piLog = "/var/lib/socward/pihole-history.json"

func (a piPermission) allows(p *pidns.Pihole) bool {
	u, e := url.Parse(a.URL)
	if e != nil || u.Scheme != "https" || u.User != nil || u.Path != "" || u.RawQuery != "" || u.Fragment != "" || a.Password == "" || a.Source != p.Name() || p.ResolverURL() != a.URL {
		return false
	}
	ip, e := netip.ParseAddr(u.Hostname())
	return e == nil && ip.IsPrivate() && ip.Zone() == ""
}

func (s *server) piSecurity(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	var sources []*pidns.Pihole
	names := []string{}
	if c, ok := s.sources.(piCatalog); ok {
		all, e := c.Collectors(ctx)
		if e != nil {
			writeError(w, 503, "Sources unavailable")
			return
		}
		for _, col := range all {
			if p, ok := col.(*pidns.Pihole); ok {
				sources = append(sources, p)
				names = append(names, p.Name())
			}
		}
	}
	q := r.URL.Query()
	if r.Method == "GET" && q.Get("source") == "" {
		writeJSON(w, 200, names)
		return
	}
	var p *pidns.Pihole
	for _, candidate := range sources {
		if candidate.Name() == q.Get("source") {
			p = candidate
		}
	}
	if p == nil {
		writeError(w, 404, "Choose an enabled Pi-hole source")
		return
	}
	var policy piPermission
	allowed := socRead(piPolicy, &policy) && policy.allows(p)
	if r.Method == "POST" {
		if !allowed || !dnsSessionAllowed(r, s.auth.user(r), fromNearby(r)) {
			writeError(w, 403, "Pi-hole changes disabled or session not trusted")
			return
		}
		var req dnsRequest
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&req) != nil || !validBlock(req.Domain) || req.Domain != req.Confirm || (req.Operation != "block" && req.Operation != "unblock") {
			writeError(w, 400, "Check domain and confirmation")
			return
		}
		piChange(w, r, s.auth.user(r), policy, req)
		return
	}
	hours, _ := strconv.Atoi(q.Get("hours"))
	offset, _ := strconv.Atoi(q.Get("offset"))
	domain := strings.TrimSuffix(strings.ToLower(strings.TrimSpace(q.Get("domain"))), ".")
	start := time.Now()
	data, e := p.Activity(ctx, domain, q.Get("client"), hours, offset)
	if e != nil {
		writeError(w, 502, "Check filters and Pi-hole permissions, or retry after inventory collection")
		return
	}
	var history piLedger
	ok := history.load()
	var rows []dnsRecord
	for _, item := range history.Rows {
		if item.Source == p.Name() && item.URL == p.ResolverURL() {
			rows = append(rows, item.Record)
		}
	}
	writeJSON(w, 200, map[string]any{"data": data, "source": p.Name(), "elapsed": time.Since(start).Milliseconds(), "write": allowed && ok, "audit": rows, "auditError": !ok})
}

type piEntry struct {
	Source, URL string
	Record      dnsRecord
}
type piLedger struct {
	Rows  []piEntry
	Owned map[string]string
}

func (l *piLedger) load() bool {
	if _, e := os.Stat(piLog); os.IsNotExist(e) {
		l.Owned = map[string]string{}
		return true
	}
	return socRead(piLog, l) && l.Owned != nil
}
