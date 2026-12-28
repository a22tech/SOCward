package api

import (
	"crypto/aes"
	"crypto/cipher"
	"math"
	"os"
	"path/filepath"
	"testing"
)

func TestSOCTrendAndThreshold(t *testing.T) {
	m := socMemory{Channels: []string{"soc-ntfy", "soc-discord", "soc-telegram"}}
	m.init()
	for i := 0; i <= 24; i++ {
		m.sample("disk", int64(i*3600), float64(52+i))
	}
	if math.Abs(socDays(m.Series["disk"])-1) > 1e-6 || socDays(m.Series["disk"][:5]) != -1 {
		t.Fatal("forecast")
	}
	for _, v := range []float64{79, 80, 81, 90, 90, 70} {
		m.state(1, "disk", socDiskLevel(v), "VM", true)
	}
	if len(m.Pending) != 9 || len(m.Feed) != 3 {
		t.Fatal(m.Pending)
	}
}
func TestSOCSensor(t *testing.T) {
	k := make([]byte, 32)
	b, _ := aes.NewCipher(k)
	a, _ := cipher.NewGCMWithRandomNonce(b)
	packet := a.Seal(nil, nil, []byte(`{"At":900,"Drops":1}`), []byte("ids"))
	if _, e := socDecode(k, packet, "ids", 901); e != nil {
		t.Fatal(e)
	}
	if _, e := socDecode(k, packet, "ids", 1200); e == nil {
		t.Fatal("stale")
	}
	if _, e := socDecode(k, packet, "index", 901); e == nil {
		t.Fatal("wrong sensor")
	}
}

func TestRecentIncidents(t *testing.T) {
	e := Incident{Time: "2026-01-01T00:00:00.123456+0000", SID: "7"}
	batch := []Incident{e, e, {Time: "bad"}, {Time: "2025-12-30T00:00:00Z"}}
	if got := recentIncidents(nil, batch, 1767225601); len(got) != 1 || got[0].SID != "7" {
		t.Fatal(got)
	}
	for i := 0; i < 110; i++ {
		e.Flow = string(rune('a' + i))
		batch = append(batch, e)
	}
	if got := recentIncidents(batch, batch, 1767225601); len(got) != 100 {
		t.Fatal(len(got))
	}
}

func TestHistoryGuard(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history")
	m, e := loadHistory(path)
	if e != nil || m.States == nil {
		t.Fatal(e)
	}
	for _, raw := range []string{"{", "null", "{}", `{"Series":{},"States":{"a":42}}`} {
		if err := os.WriteFile(path, []byte(raw), 0600); err != nil {
			t.Fatal(err)
		}
		if _, err := loadHistory(path); err == nil {
			t.Fatal("accepted", raw)
		}
	}
	if err := os.WriteFile(path, []byte(`{"Series":{},"States":{"a":"OK"},"Last":123}`), 0600); err != nil {
		t.Fatal(err)
	}
	if m, e := loadHistory(path); e != nil || m.Last != 123 || m.States["a"] != "OK" {
		t.Fatal(e)
	}
}
func TestMissingCollector(t *testing.T) {
	m := socMemory{Channels: []string{"soc-ntfy"}}
	m.init()
	for _, at := range []int64{0, 800, 0, 0, 800} {
		m.sensorHealth("ids", at, 900)
	}
	if len(m.Pending) != 2 || m.States["stale/ids"] != "OK" {
		t.Fatal(m.Pending)
	}
}
