package api

import "testing"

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
