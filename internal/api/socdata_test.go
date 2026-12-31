package api

import (
	"context"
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
	variants := []Incident{e, e, e, e, e}
	variants[1].Query = "one.test"
	variants[2].SNI = "one.test"
	variants[3].DstPort = "443"
	variants[4].Proto = "UDP"
	if got := recentIncidents(variants, variants, 1767225601); len(got) != len(variants) {
		t.Fatal(got)
	}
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

func TestTrafficWindows(t *testing.T) {
	var m socMemory
	m.init()
	for i, d := range []int64{0, 0, 20, 20, 20, 20} {
		at := int64(1000 + i*60)
		count := int64(i * 1000)
		m.traffic(at, count, &d, at-60, count-1000)
		m.States["packet-drops"] = socNum(d)
	}
	r := m.Series["drop-rate"]
	if len(r) != 2 || r[0].Value != 0 || r[1].Value != 0.5 || r[1].At != 1300 {
		t.Fatal(r)
	}
	d := int64(0)
	m.traffic(1360, 0, &d, 1300, 5000)
	m.traffic(1660, 100, nil, 1360, 0)
	if len(m.Series["drop-rate"]) != 2 {
		t.Fatal("counter reset or gap produced a rate")
	}
}
func TestObservationDelivery(t *testing.T) {
	m := socMemory{Channels: []string{"soc-ntfy"}}
	m.init()
	for range 2 {
		m.notice(12, "network", "Private details", "Device detected")
	}
	if len(m.Feed) != 2 || m.Feed[0].ID == m.Feed[1].ID || len(m.Pending) != 2 || m.Pending[0].Text != "Device detected" {
		t.Fatal(m)
	}
	m.Pending = make([]socPush, 240)
	m.state(13, "disk/test", "critical", "disk", true)
	if m.Dropped != 1 || len(m.Pending) != 240 || m.Feed[0].Kind != "disk" {
		t.Fatal("silent overflow")
	}
}
func TestFreshFailedSample(t *testing.T) {
	var m socMemory
	m.init()
	m.sensorHealth("ids", 999, 1000, "collection error")
	if m.States["stale/ids"] == "OK" || len(m.Feed) != 1 {
		t.Fatal(m)
	}
	m.sensorHealth("ids", 1001, 1002, "")
	if m.States["stale/ids"] != "OK" || len(m.Feed) != 2 {
		t.Fatal(m)
	}
}

func TestNullHistoryIsUnavailable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "history.json")
	if err := os.WriteFile(path, []byte("null"), 0600); err != nil {
		t.Fatal(err)
	}
	var rows []socEntry
	if socRead(path, &rows) {
		t.Fatal("null was treated as an empty audit")
	}
	if _, err := loadHistory(path); err == nil {
		t.Fatal("null was accepted as monitoring history")
	}
}

func TestDeliveryBudget(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	m := socMemory{Channels: []string{"slow", "other", "last"}}
	m.enqueue(1, "example")
	active := map[string]bool{"slow": true, "other": true, "last": true}
	calls := 0
	m.deliver(ctx, 1, active, func(c context.Context, target, _ string) error {
		if _, ok := c.Deadline(); !ok {
			t.Fatal("missing deadline")
		}
		calls++
		if target == "slow" {
			return context.DeadlineExceeded
		}
		cancel()
		return c.Err()
	})
	if calls != 2 || len(m.Pending) != 3 || m.Pending[0].Attempts != 0 || m.Pending[1].Attempts != 0 || m.Pending[2].Target != "slow" || m.Pending[2].Attempts != 1 {
		t.Fatal(m.Pending)
	}
	m.deliver(context.Background(), 2, active, func(context.Context, string, string) error { return nil })
	if len(m.Pending) != 1 || m.Pending[0].Due != 61 {
		t.Fatal(m.Pending)
	}
}

func TestTemperatureIdentityAndSampleClock(t *testing.T) {
	var m socMemory
	m.init()
	temp := 84.6
	s := socSample{At: 10000, HostNode: "hv", HostTemp: &temp}
	m.sampleTemperature("a/hv", "hv", 2, s, 10010)
	m.sampleTemperature("a/hv", "other", 1, s, 10010)
	m.sampleTemperature("a/hv", "hv", 1, s, 10200)
	m.sampleTemperature("a/hv", "hv", 1, s, 9900)
	if len(m.Series) != 0 {
		t.Fatal("attributed an ambiguous, mismatched or stale reading")
	}
	m.sampleTemperature("a/hv", "hv", 1, s, 10010)
	m.sampleTemperature("a/hv", "hv", 1, s, 10070)
	got := m.Series["hosttemp/a/hv"]
	if len(got) != 1 || got[0].At != s.At || got[0].Value != temp {
		t.Fatalf("unexpected series %v", got)
	}
}
