// Package deploy holds the systemd unit and install scripts (M9). This test
// keeps them consistent; it needs bash, and shellcheck when it's installed.
package deploy

import (
	"os"
	"os/exec"
	"strings"
	"testing"
)

// install.sh writes the unit from a heredoc: it must stay identical to
// socward.service.
func TestUnitMatchesInstaller(t *testing.T) {
	unit, err := os.ReadFile("socward.service")
	if err != nil {
		t.Fatal(err)
	}
	sh, err := os.ReadFile("install.sh")
	if err != nil {
		t.Fatal(err)
	}
	const open, closing = "<<'UNIT_EOF'\n", "\nUNIT_EOF\n"
	s := string(sh)
	i := strings.Index(s, open)
	j := strings.Index(s, closing)
	if i < 0 || j < i {
		t.Fatal("install.sh: unit heredoc not found")
	}
	if got := s[i+len(open) : j+1]; got != string(unit) {
		t.Error("install.sh's unit heredoc differs from socward.service: copy socward.service into it")
	}
}

func TestScripts(t *testing.T) {
	for _, f := range []string{"install.sh", "proxmox-lxc.sh", "forward-guest-logs.sh"} {
		if out, err := exec.Command("bash", "-n", f).CombinedOutput(); err != nil {
			t.Errorf("bash -n %s: %v\n%s", f, err, out)
		}
		if _, err := exec.LookPath("shellcheck"); err == nil {
			if out, err := exec.Command("shellcheck", f).CombinedOutput(); err != nil {
				t.Errorf("shellcheck %s:\n%s", f, out)
			}
		}
	}
	unit, err := os.ReadFile("socward.service")
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"ExecStart=/usr/local/bin/socward serve -config /etc/socward/config.yaml",
		"AmbientCapabilities=CAP_NET_RAW", "StateDirectory=socward", "User=socward"} {
		if !strings.Contains(string(unit), want) {
			t.Errorf("socward.service lacks %q", want)
		}
	}
}
