package proxmox

import (
	"testing"
	"time"
)

func TestSOCReading(t *testing.T) {
	defer socCache.Delete("lab")
	sampleSOC("lab", []byte(`{"data":[{"type":"qemu","vmid":1,"cpu":0.25,"mem":32,"maxmem":64,"status":"running"},{"type":"lxc","vmid":2,"status":"stopped","cpu":0},{"type":"qemu","vmid":3,"template":1}]}`), time.Now())
	var rows []SOCGuest
	for _, g := range SOCGuests() {
		if g.Cluster == "lab" {
			rows = append(rows, g)
		}
	}
	if len(rows) != 2 || *rows[0].CPU != 0.25 || *rows[0].MaxMem != 64 || rows[1].CPU != nil {
		t.Fatal(rows)
	}
}

func TestSOCNodeSample(t *testing.T) {
	defer hostCache.Delete("unit")
	defer socCache.Delete("unit")
	at := time.Now()
	sampleHosts("unit", []byte(`{"data":[{"node":"node1","status":"online","maxcpu":8,"mem":12,"maxmem":23,"cpu":0.1}]}`), at)
	sampleSOC("unit", []byte(`{"data":[{"type":"qemu","vmid":11,"node":"node1","maxcpu":4,"maxdisk":99,"status":"stopped"}]}`), at)
	found := false
	for _, h := range SOCHosts() {
		if h.Cluster == "unit" {
			found = h.Node == "node1" && *h.MaxCPU == 8 && *h.MaxMem == 23 && *h.Mem == 12
		}
	}
	if !found {
		t.Fatal("host fields missing")
	}
	for _, g := range SOCGuests() {
		if g.Cluster == "unit" && *g.MaxCPU == 4 && *g.MaxDisk == 99 {
			return
		}
	}
	t.Fatal("stopped guest allocation missing")
}
