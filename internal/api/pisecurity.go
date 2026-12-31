package api

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"net/netip"
	"net/url"
	"os"
	"strconv"
	"strings"
	"sync/atomic"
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
	var data pidns.PiActivity
	var activityErr error
	if q.Get("sample") == "detections" {
		data, activityErr = p.DetectionSample(ctx)
	} else {
		data, activityErr = p.Activity(ctx, domain, q.Get("client"), hours, offset)
	}
	if activityErr != nil {
		writeError(w, 502, "Check filters and Pi-hole permissions, or retry after inventory collection")
		return
	}
	elapsed := time.Since(start).Milliseconds()
	probe := piProbe(ctx, p.ResolverURL())
	var history piLedger
	ok := history.load()
	var rows []dnsRecord
	for _, item := range history.Rows {
		if item.Source == p.Name() && item.URL == p.ResolverURL() {
			rows = append(rows, item.Record)
		}
	}
	writeJSON(w, 200, map[string]any{"data": data, "source": p.Name(), "elapsed": elapsed, "probe": probe, "write": allowed && ok, "audit": rows, "auditError": !ok})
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

// Check a fixed local name through the selected resolver only. An API proxy
// or custom local domain can make this inconclusive even when DNS works.
func piProbe(parent context.Context, base string) string {
	u, e := url.Parse(base)
	if e != nil {
		return "DNS check unavailable"
	}
	ip, e := netip.ParseAddr(u.Hostname())
	if e != nil || !ip.IsPrivate() || ip.Zone() != "" {
		return "DNS check requires a direct private IP"
	}
	ctx, cancel := context.WithTimeout(parent, 2*time.Second)
	defer cancel()
	start := time.Now()
	var dialed atomic.Bool
	resolver := net.Resolver{PreferGo: true, Dial: func(ctx context.Context, network, _ string) (net.Conn, error) {
		dialed.Store(true)
		var dialer net.Dialer
		return dialer.DialContext(ctx, network, net.JoinHostPort(ip.String(), "53"))
	}}
	ips, e := resolver.LookupIP(ctx, "ip4", "pi.hole.")
	if e != nil || !dialed.Load() || len(ips) == 0 {
		return "No confirmed pi.hole A reply"
	}
	return "pi.hole A reply in " + time.Since(start).Round(time.Microsecond).String()
}
