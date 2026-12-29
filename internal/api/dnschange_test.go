package api

import (
	"context"
	"strings"
	"net/http/httptest"
	"testing"
)

func TestDNSGuard(t *testing.T) {
	for _, x := range []string{"local", "localhost", "router.lan", "com", "co.uk", "github.io", "example.net", "192.0.2.1", "a/b.com", "*.test.com", "foo..org", "-abc.com", "abc.com\n"} {
		if validBlock(x) {
			t.Errorf("accepted %q", x)
		}
	}
	if !validBlock("test.example.org") {
		t.Fatal("valid hostname rejected")
	}
}

func TestDNSSession(t *testing.T) {
	const host = "192.168.10.8:8080"
	const local = "http://" + host
	for _, tc := range []struct {
		name, method, origin, user, action string
		nearby, want                       bool
	}{
		{"LAN", "POST", local, "admin", "dns", true, true},
		{"remote HTTP", "POST", local, "admin", "dns", false, false},
		{"secure", "POST", "https://" + host, "admin", "dns", false, true},
		{"other origin", "POST", "http://another.example", "admin", "dns", true, false},
		{"wrong port", "POST", "http://192.168.10.8", "admin", "dns", true, false},
		{"no origin", "POST", "", "admin", "dns", true, false},
		{"no login", "POST", local, "", "dns", true, false},
		{"wrong action", "POST", local, "admin", "plan", true, false},
		{"read", "GET", local, "admin", "dns", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(tc.method, local+"/api/soc/dns", nil)
			r.Header.Set("Origin", tc.origin)
			r.Header.Set("X-Lab-Action", tc.action)
			if got := dnsSessionAllowed(r, tc.user, tc.nearby); got != tc.want {
				t.Fatalf("allowed = %t, want %t", got, tc.want)
			}
		})
	}
}

func TestDNSOutcome(t *testing.T) {
	for _, tc := range []struct {
		op, status string
		err        error
		want       string
	}{
		{"block", "added_ready", nil, "added_ready"},
		{"unblock", "removed_ready", nil, "removed_ready"},
		{"unblock", "added_ready", nil, "Unknown"},
		{"block", "", context.DeadlineExceeded, "Timed out"},
		{"block", "timeout", nil, "Timed out"},
		{"block", "unavailable", nil, "nothing written"},
		{"block", "busy", nil, "Router busy"},
		{"block", "reverted", nil, "previous rule restored"},
		{"block", "recovery_failed", nil, "Recovery failed"},
		{"block", "unexpected", nil, "Unknown"},
	} {
		if got := dnsOutcome(tc.op, tc.status, tc.err); !strings.Contains(got, tc.want) {
			t.Errorf("%s %q = %s, want %s", tc.op, tc.status, got, tc.want)
		}
	}
}
