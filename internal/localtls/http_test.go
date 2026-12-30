package localtls

import (
	"context"
	"net"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestRestrictLiveAndRestart(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "local-https")
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	if err := write(filepath.Join(path, "enabled"), []byte("192.168.10.30")); err != nil {
		t.Fatal(err)
	}
	l, err := ListenHTTP(context.Background(), "0.0.0.0:0", dir)
	if err != nil {
		t.Fatal(err)
	}
	defer l.Close()
	_, port, _ := net.SplitHostPort(l.Addr().String())
	done := make(chan error, 1)
	go func() {
		c, e := l.Accept()
		if c != nil {
			c.Close()
		}
		done <- e
	}()
	if err = l.restrict(); err != nil {
		t.Fatal(err)
	}
	if l.Addr().String() != "127.0.0.1:"+port {
		t.Fatal(l.Addr())
	}
	c, err := net.DialTimeout("tcp", l.Addr().String(), time.Second)
	if err != nil {
		t.Fatal(err)
	}
	c.Close()
	select {
	case e := <-done:
		if e != nil {
			t.Fatal(e)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("accept stalled")
	}
	l.Close()
	again, err := ListenHTTP(context.Background(), ":0", dir)
	if err != nil {
		t.Fatal(err)
	}
	defer again.Close()
	if !again.Addr().(*net.TCPAddr).IP.IsLoopback() {
		t.Fatal("external bind after restart")
	}
}
