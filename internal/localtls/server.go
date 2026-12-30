// Package localtls adds a second, private IPv4 listener to a password-protected
// installation. Only a request over the new connection can commit the change.
package localtls

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/hex"
	"encoding/pem"
	"errors"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Status struct {
	LocalOnly   bool     `json:"local_only"`
	Blockers    []string `json:"blockers,omitempty"`
	State       string   `json:"state"`
	URL         string   `json:"url,omitempty"`
	Fingerprint string   `json:"fingerprint,omitempty"`
	PublicRoot  string   `json:"public_root,omitempty"`
}

type Server struct {
	HTTP    *HTTPListener
	mu      sync.RWMutex
	dir     string
	log     *slog.Logger
	handler http.Handler
	srv     *http.Server
	timer   *time.Timer
	port    int
	status  Status
	root    []byte
	closed  bool
}

func New(dir string, log *slog.Logger) *Server {
	return &Server{dir: filepath.Join(dir, "local-https"), log: log, port: 443, status: Status{State: "off"}}
}

func (s *Server) Status() Status {
	s.mu.RLock()
	defer s.mu.RUnlock()
	st := s.status
	if s.HTTP != nil {
		st.LocalOnly = s.HTTP.Addr().(*net.TCPAddr).IP.IsLoopback()
	}
	return st
}

func (s *Server) Root() []byte {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if s.status.State != "on" {
		return nil
	}
	return s.root
}

func (s *Server) Start(h http.Handler) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.handler = h
	data, err := os.ReadFile(filepath.Join(s.dir, "enabled"))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	return s.listen(strings.TrimSpace(string(data)), true)
}

func (s *Server) Close() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.closed = true
	if s.timer != nil {
		s.timer.Stop()
	}
	if s.srv != nil {
		_ = s.srv.Close()
	}
}

func (s *Server) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	st := s.Status()
	if st.State == "on" && r.TLS == nil {
		// Keep the updater's local probe and authenticated legacy sender POSTs.
		ip, _, _ := net.SplitHostPort(r.RemoteAddr)
		if st.LocalOnly && !net.ParseIP(ip).IsLoopback() {
			http.Error(w, "Use HTTPS", http.StatusForbidden)
			return
		}
		health := r.Method == "GET" && r.URL.Path == "/healthz" && net.ParseIP(ip).IsLoopback()
		sample := r.Method == "POST" && (r.URL.Path == "/lab-sample/ids" || r.URL.Path == "/lab-sample/index" || r.URL.Path == "/lab-sample/pve")
		if !health && !sample {
			w.Header().Set("Cache-Control", "no-store")
			if r.Method != "GET" && r.Method != "HEAD" {
				http.Error(w, "Use HTTPS", http.StatusForbidden)
				return
			}
			w.Header().Set("Location", st.URL+r.URL.RequestURI())
			w.WriteHeader(http.StatusTemporaryRedirect)
			return
		}
	}
	s.handler.ServeHTTP(w, r)
}

func (s *Server) Change(r *http.Request, action string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return errors.New("server is stopping")
	}
	switch action {
	case "prepare":
		addr, ok := r.Context().Value(http.LocalAddrContextKey).(*net.TCPAddr)
		if !ok || r.TLS != nil || s.status.State != "off" {
			return errors.New("open the local HTTP address first")
		}
		host, _, err := net.SplitHostPort(r.Host)
		if err != nil || host != addr.IP.String() {
			return errors.New("open SOCward directly by its private IPv4 address and port")
		}
		return s.listen(host, false)
	case "restrict":
		if r.TLS == nil || s.status.State != "on" || "https://"+r.Host != s.status.URL || s.HTTP == nil {
			return errors.New("open the confirmed HTTPS address first")
		}
		return s.HTTP.restrict()
	case "confirm":
		if r.TLS == nil || s.status.State != "pending" || "https://"+r.Host != s.status.URL {
			return errors.New("open the new HTTPS address to confirm")
		}
		if err := write(filepath.Join(s.dir, "enabled"), []byte(strings.TrimPrefix(s.status.URL, "https://"))); err != nil {
			return err
		}
		s.timer.Stop()
		s.status.State = "on"
		return nil
	}
	return errors.New("unknown HTTPS action")
}

func (s *Server) listen(host string, restore bool) error {
	ip := net.ParseIP(host)
	if ip.To4() == nil || !ip.IsPrivate() || host != ip.String() {
		return errors.New("use a private IPv4 address")
	}
	ln, err := net.Listen("tcp4", fmt.Sprintf("%s:%d", host, s.port))
	if err != nil {
		if errors.Is(err, os.ErrPermission) {
			return fmt.Errorf("permission denied on port %d. Check CAP_NET_BIND_SERVICE in the SOCward service", s.port)
		}
		return fmt.Errorf("cannot open HTTPS port %d: %w", s.port, err)
	}
	cfg, root, fp, err := identity(s.dir, ip, restore)
	if err != nil {
		ln.Close()
		return err
	}
	srv := &http.Server{Handler: s.handler, TLSConfig: cfg, ReadHeaderTimeout: 10 * time.Second, ReadTimeout: 30 * time.Second, IdleTimeout: 120 * time.Second, WriteTimeout: 30 * time.Minute}
	s.root = root
	s.srv = srv
	s.status = Status{State: "pending", URL: "https://" + host, Fingerprint: fp, PublicRoot: string(root)}
	if restore {
		s.status.State = "on"
	} else {
		s.timer = time.AfterFunc(5*time.Minute, func() {
			s.mu.Lock()
			defer s.mu.Unlock()
			if s.srv == srv && s.status.State == "pending" {
				s.status = Status{State: "off"}
				s.srv = nil
				_ = srv.Close()
			}
		})
	}
	go func() {
		if err := srv.ServeTLS(ln, "", ""); err != nil && !errors.Is(err, http.ErrServerClosed) {
			s.log.Error("HTTPS listener stopped", "err", err)
		}
	}()
	return nil
}

func write(path string, data []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), ".tmp-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(data)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), path)
}

func identity(dir string, ip net.IP, restore bool) (*tls.Config, []byte, string, error) {
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, nil, "", err
	}
	path := filepath.Join(dir, ip.String()+".pem")
	data, err := os.ReadFile(path)
	if errors.Is(err, os.ErrNotExist) && !restore {
		key, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if e != nil {
			return nil, nil, "", e
		}
		ca := &x509.Certificate{
			Subject:   pkix.Name{CommonName: "SOCward local " + ip.String()},
			NotBefore: time.Now().Add(-5 * time.Minute), NotAfter: time.Now().AddDate(10, 0, 0),
			BasicConstraintsValid: true, IsCA: true, MaxPathLenZero: true, KeyUsage: x509.KeyUsageCertSign,
			ExtKeyUsage:                 []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
			PermittedDNSDomainsCritical: true, ExcludedDNSDomains: []string{""},
			PermittedIPRanges: []*net.IPNet{{IP: ip.To4(), Mask: net.CIDRMask(32, 32)}},
		}
		der, e := x509.CreateCertificate(rand.Reader, ca, ca, &key.PublicKey, key)
		if e != nil {
			return nil, nil, "", e
		}
		priv, e := x509.MarshalECPrivateKey(key)
		if e != nil {
			return nil, nil, "", e
		}
		data = append(pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), pem.EncodeToMemory(&pem.Block{Type: "EC PRIVATE KEY", Bytes: priv})...)
		err = write(path, data)
	}
	if err != nil {
		return nil, nil, "", err
	}
	pair, err := tls.X509KeyPair(data, data)
	if err != nil {
		return nil, nil, "", err
	}
	ca, err := x509.ParseCertificate(pair.Certificate[0])
	if err != nil {
		return nil, nil, "", err
	}
	root := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: ca.Raw})
	if err = write(filepath.Join(dir, "root.crt"), root); err != nil {
		return nil, nil, "", err
	}
	pools := x509.NewCertPool()
	pools.AddCert(ca)
	var mu sync.Mutex
	var leaf *tls.Certificate
	get := func(_ *tls.ClientHelloInfo) (*tls.Certificate, error) {
		mu.Lock()
		defer mu.Unlock()
		if leaf != nil && time.Until(leaf.Leaf.NotAfter) > 30*24*time.Hour {
			return leaf, nil
		}
		key, e := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
		if e != nil {
			return nil, e
		}
		tpl := &x509.Certificate{IPAddresses: []net.IP{ip}, NotBefore: time.Now().Add(-5 * time.Minute), NotAfter: time.Now().AddDate(0, 0, 180), KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth}}
		der, e := x509.CreateCertificate(rand.Reader, tpl, ca, &key.PublicKey, pair.PrivateKey)
		if e != nil {
			return nil, e
		}
		cert, e := x509.ParseCertificate(der)
		if e != nil {
			return nil, e
		}
		if _, e = cert.Verify(x509.VerifyOptions{Roots: pools, DNSName: ip.String()}); e != nil {
			return nil, e
		}
		leaf = &tls.Certificate{Certificate: [][]byte{der}, PrivateKey: key, Leaf: cert}
		return leaf, nil
	}
	if _, err = get(nil); err != nil {
		return nil, nil, "", err
	}
	sum := sha256.Sum256(root)
	return &tls.Config{MinVersion: tls.VersionTLS12, GetCertificate: get}, root, hex.EncodeToString(sum[:]), nil
}
