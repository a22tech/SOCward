package localtls

import (
	"context"
	"errors"
	"net"
	"os"
	"path/filepath"
	"sync"
)

// HTTPListener lets the running HTTP server retain the local health endpoint
// without asking the unprivileged process to rewrite /etc or restart systemd.
type HTTPListener struct {
	mu      sync.Mutex
	current net.Listener
	local   bool
	closed  bool
	marker  string
}

func ListenHTTP(ctx context.Context, address, dataDir string) (*HTTPListener, error) {
	l := &HTTPListener{}
	if dataDir != "" {
		l.marker = filepath.Join(dataDir, "local-https", "loopback-only")
		if _, err := os.Stat(l.marker); err == nil {
			if _, err = os.Stat(filepath.Join(dataDir, "local-https", "enabled")); err != nil {
				return nil, errors.New("local HTTPS marker missing: restore enabled or remove loopback-only from local-https at the console")
			}
			_, port, err := net.SplitHostPort(address)
			if err != nil {
				return nil, err
			}
			address = net.JoinHostPort("127.0.0.1", port)
		} else if !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
	}
	var lc net.ListenConfig
	ln, err := lc.Listen(ctx, "tcp", address)
	if err != nil {
		return nil, err
	}
	l.current = ln
	l.local = ln.Addr().(*net.TCPAddr).IP.IsLoopback()
	return l, nil
}

func (l *HTTPListener) Addr() net.Addr { l.mu.Lock(); defer l.mu.Unlock(); return l.current.Addr() }
func (l *HTTPListener) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.closed = true
	return l.current.Close()
}

func (l *HTTPListener) Accept() (net.Conn, error) {
	for {
		l.mu.Lock()
		ln := l.current
		l.mu.Unlock()
		c, err := ln.Accept()
		l.mu.Lock()
		changed := ln != l.current
		l.mu.Unlock()
		if !changed {
			return c, err
		}
		if c != nil {
			_ = c.Close()
		}
	}
}

func (l *HTTPListener) restrict() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed || l.marker == "" {
		return errors.New("HTTP listener unavailable")
	}
	if l.local {
		return nil
	}
	old := l.current.Addr().String()
	_, port, err := net.SplitHostPort(old)
	if err != nil {
		return err
	}
	if err = write(l.marker, []byte("127.0.0.1\n")); err != nil {
		return err
	}
	_ = l.current.Close()
	next, err := net.Listen("tcp4", net.JoinHostPort("127.0.0.1", port))
	if err != nil {
		if restored, e := net.Listen("tcp", old); e == nil {
			l.current = restored
			_ = os.Remove(l.marker)
		}
		return err
	}
	l.current = next
	l.local = true
	return nil
}
