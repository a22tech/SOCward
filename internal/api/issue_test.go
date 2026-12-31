package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestIncidentRestartAndRecovery(t *testing.T) {
	m := socMemory{Channels: []string{"soc-ntfy"}}
	m.init()
	m.sensorHealth("ids", 100, 100, "EVE alerts unavailable")
	m.sensorHealth("ids", 120, 120, "EVE alerts unavailable")
	if len(m.Feed) != 1 || len(m.Pending) != 1 || strings.Contains(m.Pending[0].Text, "EVE") {
		t.Fatal(m)
	}
	path := filepath.Join(t.TempDir(), "history.json")
	b, _ := json.Marshal(m)
	if e := os.WriteFile(path, b, 0600); e != nil {
		t.Fatal(e)
	}
	loaded, e := loadHistory(path)
	if e != nil {
		t.Fatal(e)
	}
	loaded.sensorHealth("ids", 160, 160, "")
	if len(loaded.Feed) != 2 || len(loaded.Pending) != 2 {
		t.Fatal(loaded)
	}
	for _, row := range loaded.Feed {
		if row.Issue == nil || row.Issue.ID != m.Feed[0].ID || row.Issue.Reason != "EVE alerts unavailable" || row.Issue.End-row.Issue.Start != 60 {
			t.Fatal(row)
		}
	}
	loaded.sensorHealth("ids", 190, 190, "EVE alerts unavailable")
	if loaded.Feed[0].Issue.ID == loaded.Feed[1].Issue.ID {
		t.Fatal("second outage linked to first")
	}
}
func TestIssueRedactionAndRetention(t *testing.T) {
	var m socMemory
	m.init()
	m.sensorHealth("ids", 100, 100, "password=hidden-secret")
	m.sensorHealth("ids", 110, 110, "EVE alerts unavailable")
	x, _ := json.Marshal(m)
	if strings.Contains(string(x), "hidden-secret") || m.Feed[0].Issue.Changes != 1 {
		t.Fatal("redaction or change tracking")
	}
	for i := range 120 {
		m.record(int64(i)+111, "test", "test")
	}
	m.sensorHealth("ids", 300, 300, "")
	if len(m.Feed) != 100 || m.Feed[0].Issue.Start != 100 || m.Feed[0].Issue.Latest != "EVE alerts unavailable" {
		t.Fatal("lost start on rotation")
	}
}
