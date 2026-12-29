package api

import (
	"bytes"
	"context"
	"crypto/sha256"
	"crypto/tls"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"regexp"
	"strings"
	"sync"
	"time"

	"golang.org/x/net/publicsuffix"
)

const dnsFile = "/etc/rackward/dns-action.json"
const auditFile = "/var/lib/rackward/dns-changes.json"

type dnsConfig struct{ Router, Pin, User, Password string }
type dnsRequest struct{ Domain, Operation, Confirm string }
type dnsRecord struct{ At, User, Domain, Operation, Result string }

var dnsLock sync.Mutex
var dnsLabel = regexp.MustCompile("^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$")
var dnsTLD = regexp.MustCompile("^[a-z]{2,63}$")

func validBlock(d string) bool {
	labels := strings.Split(d, ".")
	if len(d) > 253 || len(labels) < 2 || !dnsTLD.MatchString(labels[len(labels)-1]) {
		return false
	}
	for _, l := range labels {
		if !dnsLabel.MatchString(l) {
			return false
		}
	}
	suffix, _ := publicsuffix.PublicSuffix(d)
	_, icann := publicsuffix.PublicSuffix(labels[len(labels)-1])
	return icann && suffix != d && d != "example.com" && d != "example.org" && d != "example.net"
}
func dnsSettings() (dnsConfig, bool) {
	var c dnsConfig
	ok := socRead(dnsFile, &c)
	ip := net.ParseIP(c.Router)
	return c, ok && ip.To4() != nil && ip.IsPrivate() && len(c.Pin) == 64 && c.User == "socward-dns" && c.Password != ""
}
func dnsStatus(out map[string]any) {
	_, out["dnsEnabled"] = dnsSettings()
	var rows []dnsRecord
	if socRead(auditFile, &rows) {
		out["dnsAudit"] = rows
	} else if _, err := os.Stat(auditFile); !os.IsNotExist(err) {
		out["dnsAuditError"] = true
	}
	var total int64
	for _, ext := range []string{"", "-wal", "-shm"} {
		if st, e := os.Stat("/var/lib/rackward/rackward.db" + ext); e == nil {
			total += st.Size()
		}
	}
	out["dbBytes"] = total
}

// A fixed private HTTPS endpoint with exact leaf certificate pinning for self-signed LuCI.
func routerChange(ctx context.Context, c dnsConfig, q dnsRequest) string {
	tr := &http.Transport{TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, InsecureSkipVerify: true,
		VerifyConnection: func(cs tls.ConnectionState) error {
			if len(cs.PeerCertificates) > 0 {
				cert := cs.PeerCertificates[0]
				if time.Now().After(cert.NotBefore) && time.Now().Before(cert.NotAfter) && fmt.Sprintf("%x", sha256.Sum256(cert.Raw)) == strings.ToLower(c.Pin) {
					return nil
				}
			}
			return fmt.Errorf("router certificate mismatch")
		}}}
	defer tr.CloseIdleConnections()
	client := http.Client{Transport: tr, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	call := func(id, obj, method string, params map[string]string) (string, string) {
		b, _ := json.Marshal(map[string]any{"jsonrpc": "2.0", "id": 1, "method": "call", "params": []any{id, obj, method, params}})
		req, err := http.NewRequestWithContext(ctx, "POST", "https://"+c.Router+"/ubus", bytes.NewReader(b))
		if err != nil {
			return "", ""
		}
		req.Header.Set("Content-Type", "application/json")
		r, err := client.Do(req)
		if err != nil {
			if errors.Is(err, context.DeadlineExceeded) {
				return "", "timeout"
			}
			return "", ""
		}
		defer r.Body.Close()
		var reply struct{ Result []json.RawMessage }
		if r.StatusCode != 200 || json.NewDecoder(io.LimitReader(r.Body, 32768)).Decode(&reply) != nil || len(reply.Result) == 0 {
			return "", ""
		}
		if string(reply.Result[0]) == "7" { // UBUS_STATUS_TIMEOUT
			return "", "timeout"
		}
		if len(reply.Result) != 2 || string(reply.Result[0]) != "0" {
			return "", ""
		}
		var result struct {
			Session string `json:"ubus_rpc_session"`
			Status  string `json:"status"`
		}
		if json.Unmarshal(reply.Result[1], &result) != nil {
			return "", ""
		}
		return result.Session, result.Status
	}
	session, login := call(strings.Repeat("0", 32), "session", "login", map[string]string{"username": c.User, "password": c.Password})
	if login == "timeout" || errors.Is(ctx.Err(), context.DeadlineExceeded) {
		return "Login timed out - no change requested"
	}
	if len(session) != 32 {
		return "Login or certificate check failed"
	}
	_, status := call(session, "socward.dns", q.Operation, map[string]string{"domain": q.Domain})
	return dnsOutcome(q.Operation, status, ctx.Err())
}

func dnsOutcome(operation, status string, err error) string {
	if status == "timeout" || errors.Is(err, context.DeadlineExceeded) {
		return "Timed out - check DNS and saved rules before retrying"
	}
	switch status {
	case "added", "added_ready":
		if operation == "block" {
			return status
		}
	case "removed", "removed_ready":
		if operation == "unblock" {
			return status
		}
	case "unavailable":
		return "Local DNS check failed before change - nothing written"
	case "missing_lock":
		return "OpenWrt needs flock - nothing written"
	case "busy":
		return "Router busy - no new change made"
	case "pending":
		return "Pending DHCP edits - check saved rules on router"
	case "conflict":
		return "Configuration conflict - verify saved rules on router"
	case "reverted":
		return "Apply failed - previous rule restored"
	case "recovery_failed":
		return "Recovery failed - check dnsmasq and saved rules now"
	case "existing", "unmanaged", "limit":
		return status
	}
	return "Unknown outcome - verify on router"
}

// Only accept a browser action for this exact host and port. The server
// determines proximity independently of the Origin header and the UI.
func dnsSessionAllowed(r *http.Request, user string, nearby bool) bool {
	if r.Method != http.MethodPost || user == "" || r.Host == "" || r.Header.Get("X-Lab-Action") != "dns" {
		return false
	}
	origin := r.Header.Get("Origin")
	return origin == "https://"+r.Host || (nearby && origin == "http://"+r.Host)
}

func dnsChange(w http.ResponseWriter, r *http.Request, user string, nearby bool) {
	if !dnsSessionAllowed(r, user, nearby) {
		dnsError(w, 403, "Use a signed-in session on this site over a local connection or HTTPS")
		return
	}
	c, ok := dnsSettings()
	if !ok {
		dnsError(w, 403, "DNS actions disabled")
		return
	}
	var q dnsRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024)).Decode(&q) != nil || !validBlock(q.Domain) || q.Confirm != q.Domain || (q.Operation != "block" && q.Operation != "unblock") {
		dnsError(w, 400, "Check the domain, operation and confirmation")
		return
	}
	if !dnsLock.TryLock() {
		dnsError(w, 409, "Another DNS operation is pending")
		return
	}
	defer dnsLock.Unlock()
	var rows []dnsRecord
	if !socRead(auditFile, &rows) {
		if _, e := os.Stat(auditFile); !os.IsNotExist(e) {
			dnsError(w, 500, "Unreadable audit history")
			return
		}
	}
	rows = append([]dnsRecord{{time.Now().UTC().Format(time.RFC3339Nano), user, q.Domain, q.Operation, "Requested - verify outcome"}}, rows...)
	if len(rows) > 500 {
		rows = rows[:500]
	}
	if socSave(auditFile, rows) != nil {
		dnsError(w, 500, "Cannot record change")
		return
	}
	// Allow the router's 30-second RPC deadline to report a result. A closed
	// browser must not abandon the audit of an already accepted action.
	ctx, cancel := context.WithTimeout(context.WithoutCancel(r.Context()), 40*time.Second)
	defer cancel()
	rows[0].Result = routerChange(ctx, c, q)
	if socSave(auditFile, rows) != nil {
		dnsError(w, 500, "Outcome not saved - verify router")
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(rows[0])
}

func dnsError(w http.ResponseWriter, status int, msg string) { http.Error(w, msg, status) }
