package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"time"

	"github.com/Bestbow35/rackward/internal/collector/httpx"
)

// Use an independent, explicitly provisioned credential and verified TLS.
// Never extend the inventory collector's write allowlist.
type piWriter struct {
	client    *http.Client
	base, sid string
}

func (p *piWriter) call(ctx context.Context, method, path string, body, out any) bool {
	var buf bytes.Buffer
	if body != nil && json.NewEncoder(&buf).Encode(body) != nil {
		return false
	}
	req, e := http.NewRequestWithContext(ctx, method, p.base+path, &buf)
	if e != nil {
		return false
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if p.sid != "" {
		req.Header.Set("X-FTL-SID", p.sid)
	}
	b, _, e := httpx.Do(p.client, req)
	return e == nil && (out == nil || json.Unmarshal(b, out) == nil)
}

const piDeny = "/api/domains/deny/exact"

type piRule struct {
	Domain, Comment, Kind, Type string
	Enabled                     bool
	Groups                      []int
}

func (p *piWriter) rules(ctx context.Context, domain string) ([]piRule, bool) {
	var result struct{ Domains []piRule }
	ok := p.call(ctx, "GET", piDeny+"/"+domain, nil, &result)
	return result.Domains, ok && result.Domains != nil
}
func ownedRule(rows []piRule, d, tag string) bool {
	if len(rows) != 1 || tag == "" {
		return false
	}
	x := rows[0]
	return x.Domain == d && x.Comment == tag && x.Kind == "exact" && x.Type == "deny" && x.Enabled && len(x.Groups) == 1 && x.Groups[0] == 0
}
func (p *piWriter) apply(ctx context.Context, q dnsRequest, key string, owned map[string]string) string {
	rows, ok := p.rules(ctx, q.Domain)
	if !ok {
		return "Cannot inspect rules. No change sent."
	}
	const unknown = "Outcome unknown. Inspect Pi-hole before retrying."
	if q.Operation == "block" {
		if len(rows) > 0 {
			return "Existing exact deny rule left unchanged."
		}
		tag := "SOCward " + rand.Text()
		body := map[string]any{"domain": q.Domain, "comment": tag, "enabled": true, "groups": []int{0}}
		if !p.call(ctx, "POST", piDeny, body, nil) {
			return unknown
		}
		owned[key] = tag
		rows, ok = p.rules(ctx, q.Domain)
		if !ok || !ownedRule(rows, q.Domain, tag) {
			return unknown
		}
		return "Exact deny rule confirmed. Check subsequent client queries."
	}
	if !ownedRule(rows, q.Domain, owned[key]) {
		return "No matching unchanged SOCward rule. Nothing removed."
	}
	if !p.call(ctx, "DELETE", piDeny+"/"+q.Domain, nil, nil) {
		return unknown
	}
	rows, ok = p.rules(ctx, q.Domain)
	if !ok || len(rows) != 0 {
		return unknown
	}
	delete(owned, key)
	return "Exact rule removed. Other filters may still block this domain."
}
func piRun(ctx context.Context, a piPermission, q dnsRequest, owned map[string]string) string {
	client, e := httpx.New(httpx.Options{Collector: "Pi-hole response", CAFile: a.CAFile, Timeout: 6 * time.Second, AllowWrite: []string{"POST /api/auth", "DELETE /api/auth", "POST " + piDeny, "DELETE " + piDeny + "/" + q.Domain}})
	if e != nil {
		return "Check TLS configuration. No change sent."
	}
	defer client.CloseIdleConnections()
	p := piWriter{client: client, base: a.URL}
	var auth struct {
		Session struct {
			SID   string
			Valid bool
		}
	}
	if !p.call(ctx, "POST", "/api/auth", map[string]string{"password": a.Password}, &auth) || !auth.Session.Valid || auth.Session.SID == "" {
		return "Login failed. No change sent."
	}
	p.sid = auth.Session.SID
	defer func() {
		logout, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		p.call(logout, "DELETE", "/api/auth", nil, nil)
	}()
	return p.apply(ctx, q, a.Source+"|"+a.URL+"|"+q.Domain, owned)
}

func piChange(w http.ResponseWriter, r *http.Request, user string, a piPermission, q dnsRequest) {
	if !dnsLock.TryLock() {
		writeError(w, 409, "Another DNS operation is pending")
		return
	}
	defer dnsLock.Unlock()
	var l piLedger
	if !l.load() {
		writeError(w, 500, "Unreadable Pi-hole history")
		return
	}
	row := dnsRecord{At: time.Now().UTC().Format(time.RFC3339Nano), Domain: q.Domain, User: user, Operation: q.Operation, Result: "Requested. Verify outcome."}
	l.Rows = append([]piEntry{{a.Source, a.URL, row}}, l.Rows...)
	l.Rows = l.Rows[:min(len(l.Rows), 500)]
	if socSave(piLog, l) != nil {
		writeError(w, 500, "Cannot record action")
		return
	}
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 30*time.Second)
	defer cancel()
	row.Result = piRun(ctx, a, q, l.Owned)
	row.At = time.Now().UTC().Format(time.RFC3339Nano)
	l.Rows[0].Record = row
	if socSave(piLog, l) != nil {
		writeError(w, 500, "Verify outcome in Pi-hole")
		return
	}
	writeJSON(w, 200, row)
}
