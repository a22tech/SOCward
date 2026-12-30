package localtls

import (
	"crypto/tls"
	"crypto/x509"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestIdentity(t *testing.T) {
	dir := t.TempDir()
	ip := net.ParseIP("192.0.2.30")
	cfg, root, fp, err := identity(dir, ip, false)
	if err != nil {
		t.Fatal(err)
	}
	pool := x509.NewCertPool()
	if !pool.AppendCertsFromPEM(root) {
		t.Fatal("missing root")
	}
	for i := 0; i < 2; i++ {
		leaf, err := cfg.GetCertificate(nil)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = leaf.Leaf.Verify(x509.VerifyOptions{Roots: pool, DNSName: "192.0.2.31"}); err == nil {
			t.Fatal("wrong IP accepted")
		}
		server, client := net.Pipe()
		go func() { defer server.Close(); _ = tls.Server(server, cfg).Handshake() }()
		err = tls.Client(client, &tls.Config{RootCAs: pool, ServerName: ip.String(), MinVersion: tls.VersionTLS12}).Handshake()
		client.Close()
		if err != nil {
			t.Fatal(err)
		}
		var next string
		cfg, _, next, err = identity(dir, ip, true)
		if err != nil || next != fp {
			t.Fatalf("restore %s %v", next, err)
		}
	}
	if err := os.Remove(filepath.Join(dir, ip.String()+".pem")); err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := identity(dir, ip, true); err == nil {
		t.Fatal("silently replaced identity")
	}
}

func TestTrialAndRedirect(t *testing.T) {
	s := New(t.TempDir(), slog.Default())
	defer s.Close()
	if err := s.Start(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(204) })); err != nil {
		t.Fatal(err)
	}
	r := httptest.NewRequest("GET", "http://host.invalid/", nil)
	if s.Change(r, "prepare") == nil {
		t.Fatal("unverified host")
	}
	s.status = Status{State: "pending", URL: "https://192.0.2.30"}
	if s.Change(r, "confirm") == nil {
		t.Fatal("HTTP confirmation")
	}
	w := httptest.NewRecorder()
	s.ServeHTTP(w, r)
	if w.Code != 204 {
		t.Fatal("trial locked out HTTP")
	}
	s.status.State = "on"
	for _, tc := range []struct {
		method, path, addr string
		code               int
	}{
		{"GET", "/a?x=2", "192.0.2.10:1", 307},
		{"GET", "/healthz", "127.0.0.1:42", 204},
		{"GET", "/healthz", "192.0.2.11:42", 307},
		{"POST", "/api/login", "192.0.2.10:1", 403},
		{"POST", "/lab-sample/ids", "192.0.2.10:1", 204},
		{"POST", "/lab-sample/unknown", "192.0.2.10:1", 403},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		r.Host = "attacker.invalid"
		r.RemoteAddr = tc.addr
		w := httptest.NewRecorder()
		s.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Fatalf("%s got %d", tc.path, w.Code)
		}
		if tc.code == 307 && w.Header().Get("Location") != s.status.URL+tc.path {
			t.Fatal("unsafe redirect")
		}
	}
}

func TestConfirmationRequiresTrialOrigin(t *testing.T) {
	s := New(t.TempDir(), slog.Default())
	defer s.Close()
	if err := os.MkdirAll(s.dir, 0700); err != nil {
		t.Fatal(err)
	}
	s.status = Status{State: "pending", URL: "https://192.168.10.30"}
	s.timer = time.AfterFunc(time.Hour, func() {})
	if err := s.Change(httptest.NewRequest("PUT", "https://192.168.10.31/api/settings", nil), "confirm"); err == nil {
		t.Fatal("wrong origin confirmed")
	}
	r := httptest.NewRequest("PUT", s.status.URL+"/api/settings", nil)
	if err := s.Change(r, "confirm"); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(filepath.Join(s.dir, "enabled"))
	if err != nil || string(data) != "192.168.10.30" || s.Status().State != "on" {
		t.Fatalf("confirmation failed %q %v", data, err)
	}
	if err := s.Change(r, "confirm"); err == nil {
		t.Fatal("accepted replay")
	}
}
