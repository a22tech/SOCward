package api

import (
	"bytes"
	"context"
	"crypto/aes"
	"crypto/cipher"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"strings"
	"time"
)

type EvidencePoint struct {
	Time, Client, Type string
}

type Incident struct {
	Query, QueryType                           string
	SID, Flow, SrcPort, DstPort, Proto, Action string
	SNI, Subject, Issuer, TLS, Fingerprint     string
	SrcASN, DstASN                             string
	TLSCount                                   int
	DNS, History                               []EvidencePoint
	Clients                                    []string
	Time, Src, Dst, Category, Signature        string
	Severity                                   int
}
type Volume struct {
	Name           string
	Data, Metadata float64
}
type SnapshotAge struct {
	Guest, Name string
	Created     int64
}
type FindingSummary struct {
	Time, Host, Title, Level string
}

type socSample struct {
	Transport                                  string `json:",omitempty"` // Overwritten by the receiving listener.
	HostNode                                   string
	HostTemp                                   *float64
	HostLoad                                   []float64
	RulesLoaded, RulesFailed                   *int64
	MonitorAlerts                              []FindingSummary
	Events                                     []FindingSummary
	Incidents                                  []Incident
	LastEvent                                  int64
	Logs                                       map[string]int64
	Vulns                                      map[string]map[string]int64
	Volumes                                    []Volume
	Snapshots                                  []SnapshotAge
	At                                         int64
	Running                                    *bool
	Drops, Packets, LogBytes, Alerts, Findings *int64
	Levels                                     map[string]int64
	Error                                      string
}
type socEntry struct {
	ID, Kind string
	At       int64
	Text     string
	Issue    *socIssue `json:",omitempty"`
}
type socPush struct {
	Target, Text string
	Attempts     int
	Due          int64
}
type socPoint struct {
	At    int64
	Value float64
}
type trafficWindow struct {
	At, Packets int64
	Drops       *int64
}
type socMemory struct {
	OpenIssues         map[string]socIssue `json:",omitempty"`
	NextEvent, Dropped uint64
	Traffic            *trafficWindow
	Config             map[string]map[string]string
	Drift              []socEntry
	Known              map[string]int64

	Series   map[string][]socPoint
	Feed     []socEntry
	States   map[string]string
	Pending  []socPush
	Channels []string
	Last     int64
}

// Normalize lab.4 messages from existing sensors and persisted queues.
var socEnglish = strings.NewReplacer(
	"Kör sudo socward-metrics setup på Wazuh", "Run sudo socward-metrics setup on Wazuh",
	"Ingen aktuell kernel_drops i stats.log", "No recent kernel_drops sample in stats.log",
	"Fynd: ", "Findings: ", "Larm: ", "Alerts: ",
	"Leverans misslyckades · ", "Delivery failed · ",
	" · återställd", " · recovered", " · stoppad", " · stopped",
	"kritisk ≥90 %", "critical ≥90%", "varning ≥80 %", "warning ≥80%",
)

func (m *socMemory) init() {
	for i := range m.Feed {
		m.Feed[i].Text = socEnglish.Replace(m.Feed[i].Text)
	}
	for i := range m.Pending {
		m.Pending[i].Text = socEnglish.Replace(m.Pending[i].Text)
	}
	for k, v := range m.States {
		if v == "stoppad" {
			v = "stopped"
		}
		m.States[k] = socEnglish.Replace(v)
	}

	if m.Series == nil {
		m.Series = map[string][]socPoint{}
	}
	if m.States == nil {
		m.States = map[string]string{}
	}
}
func (m *socMemory) record(now int64, kind, msg string) {
	m.NextEvent++
	e := socEntry{At: now, Text: msg, Kind: kind, ID: fmt.Sprintf("%d-%d", now, m.NextEvent)}
	m.Feed = append([]socEntry{e}, m.Feed...)
	if len(m.Feed) > 100 {
		m.Feed = m.Feed[:100]
	}
}
func (m *socMemory) state(now int64, k, value, label string, notify bool) {
	old, known := m.States[k]
	if known && old == value {
		return
	}
	m.States[k] = value
	if !known && (value == "OK" || !notify) {
		return
	}
	msg := label + " · " + value
	if value == "OK" {
		msg = label + " · recovered"
	}
	kind, _, _ := strings.Cut(k, "/")
	m.record(now, kind, msg)
	if notify {
		m.enqueue(now, msg)
	}
}
func (m *socMemory) enqueue(now int64, msg string) {
	for _, target := range m.Channels {
		if len(m.Pending) >= 240 {
			m.Dropped++
			continue
		}
		m.Pending = append(m.Pending, socPush{target, msg, 0, now})
	}
}

// Limit total time spent in the monitoring loop. Defer retries behind
// unsent messages so one slow destination cannot monopolize every cycle.
func (m *socMemory) deliver(ctx context.Context, now int64, active map[string]bool, send func(context.Context, string, string) error) {
	sendCtx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	queue := m.Pending
	m.Pending = nil
	var retries []socPush
	for _, p := range queue {
		if !active[p.Target] {
			continue
		}
		if p.Due > now || sendCtx.Err() != nil {
			m.Pending = append(m.Pending, p)
			continue
		}
		if err := send(sendCtx, p.Target, p.Text); err != nil {
			if ctx.Err() != nil {
				m.Pending = append(m.Pending, p)
				continue
			}
			p.Attempts++
			p.Due = now + int64(60*p.Attempts)
			if p.Attempts < 4 {
				retries = append(retries, p)
			} else {
				m.record(now, "delivery", "Delivery failed · "+p.Target)
			}
		}
	}
	m.Pending = append(m.Pending, retries...)
}
func (m *socMemory) sample(k string, t int64, v float64) {
	p := m.Series[k]
	if n := len(p); n > 0 && t-p[n-1].At < 240 {
		return
	}
	p = append(p, socPoint{t, v})
	for len(p) > 0 && (len(p) > 2100 || p[0].At < t-7*86400) {
		p = p[1:]
	}
	m.Series[k] = p
}
func socDiskLevel(v float64) string {
	if v >= 90 {
		return "critical ≥90%"
	}
	if v >= 80 {
		return "warning ≥80%"
	}
	return "OK"
}

// Least-squares slope on at most seven days. Suppress projections across
// gaps and when the data is too short, flat or shrinking.
func socDays(p []socPoint) float64 {
	n := len(p)
	if n < 12 || p[n-1].At-p[0].At < 86400 {
		return -1
	}
	var sx, sy, sxx, sxy float64
	for i, v := range p {
		if i > 0 && v.At-p[i-1].At > 7200 {
			return -1
		}
		x := float64(v.At-p[0].At) / 86400
		sx += x
		sy += v.Value
		sxx += x * x
		sxy += x * v.Value
	}
	slope := (float64(n)*sxy - sx*sy) / (float64(n)*sxx - sx*sx)
	if slope <= 0.01 || p[n-1].Value <= p[0].Value {
		return -1
	}
	return math.Max(0, (100-p[n-1].Value)/slope)
}

func socDecode(key, packet []byte, name string, now int64) (socSample, error) {
	var s socSample
	if len(key) != 32 {
		return s, errors.New("key")
	}
	b, e := aes.NewCipher(key)
	if e != nil {
		return s, e
	}
	a, e := cipher.NewGCMWithRandomNonce(b)
	if e != nil {
		return s, e
	}
	if len(packet) < a.Overhead() {
		return s, errors.New("short")
	}
	raw, e := a.Open(nil, nil, packet, []byte(name))
	if e != nil {
		return s, e
	}
	if json.Unmarshal(raw, &s) != nil || s.At < now-120 || s.At > now+30 {
		return s, errors.New("sample")
	}
	return s, nil
}
func socSave(path string, v any) error {
	data, e := json.Marshal(v)
	if e != nil {
		return e
	}
	tmp, e := os.CreateTemp("/var/lib/socward", "soc-")
	if e != nil {
		return e
	}
	defer os.Remove(tmp.Name())
	_, e = tmp.Write(data)
	if e == nil {
		e = tmp.Sync()
	}
	err := tmp.Close()
	if e != nil {
		return e
	}
	if err != nil {
		return err
	}
	return os.Rename(tmp.Name(), path)
}
func socNum(n any) string { return fmt.Sprint(n) }
func socNow() int64       { return time.Now().Unix() }

func socSensorFile(key string) string { return "/var/lib/socward/soc-" + key + ".json" }
func socRead(path string, v any) bool {
	b, e := os.ReadFile(path)
	return e == nil && !bytes.Equal(bytes.TrimSpace(b), []byte("null")) && json.Unmarshal(b, v) == nil
}

// Keep only observed EVE alerts. A quiet sample should not clear the queue.
func recentIncidents(current, previous []Incident, now int64) []Incident {
	var out []Incident
	seen := make(map[[13]string]bool)
	for _, batch := range [][]Incident{current, previous} {
		for _, e := range batch {
			t, err := time.Parse(time.RFC3339Nano, e.Time)
			if err != nil {
				t, err = time.Parse("2006-01-02T15:04:05-0700", e.Time)
			}
			key := [13]string{e.Time, e.Flow, e.SID, e.Signature, e.Src, e.Dst,
				e.Query, e.QueryType, e.SNI, e.SrcPort, e.DstPort, e.Proto, e.Action}
			if err != nil || t.Unix() < now-86400 || t.Unix() > now+60 || seen[key] {
				continue
			}
			seen[key] = true
			out = append(out, e)
			if len(out) == 100 {
				return out
			}
		}
	}
	return out
}

// A missing history is a first start. Never write a fresh history over a
// file we couldn't read, including a partially decoded JSON document.
func loadHistory(path string) (socMemory, error) {
	var m socMemory
	b, err := os.ReadFile(path)
	if err != nil && !os.IsNotExist(err) {
		return m, err
	}
	if err == nil {
		var saved *socMemory
		if e := json.Unmarshal(b, &saved); e != nil {
			return socMemory{}, e
		}
		if saved == nil || saved.States == nil || saved.Series == nil {
			return socMemory{}, errors.New("incomplete SOC history")
		}
		m = *saved
	}
	m.init()
	return m, nil
}

// Unconfigured collectors are optional. Once seen, a missing sample must be visible.
func (m *socMemory) sensorHealth(name string, at, now int64, problem ...string) {
	key := "stale/" + name
	if at <= 0 && m.States[key] == "" {
		return
	}
	status := "OK"
	if at <= 0 || now-at > 180 || at > now+30 {
		status = "sensor stale"
	} else if len(problem) > 0 && problem[0] != "" {
		status = "sensor reported an error"
	}
	reason := ""
	if status == "sensor stale" {
		reason = "No current sample within the monitoring window"
	}
	if status == "sensor reported an error" {
		reason = sensorReason(socEnglish.Replace(problem[0]))
	}
	m.observeIssue(now, key, name, status, reason, true)
}

// A sensor identifies its node, but not the cluster. Never attribute a
// temperature to more than one node or give a repeated sample a new time.
func (m *socMemory) sampleTemperature(id, node string, matches int, sensor socSample, now int64) {
	if matches != 1 || node == "" || sensor.HostNode != node || sensor.HostTemp == nil ||
		sensor.At < now-180 || sensor.At > now+30 || math.IsNaN(*sensor.HostTemp) || math.IsInf(*sensor.HostTemp, 0) {
		return
	}
	m.sample("hosttemp/"+id, sensor.At, *sensor.HostTemp)
}

// The UI receives only recognized diagnostics. Never forward raw response
// bodies, stack traces or credentials to saved history or push channels.
type socIssue struct {
	ID, Source, Reason, Latest string
	Start, End                 int64
	Changes                    int
}

func sensorReason(raw string) string {
	switch raw {
	case "EVE alerts unavailable", "No recent kernel_drops sample in stats.log", "EVE alerts unavailable. No recent kernel_drops sample in stats.log", "Incomplete snapshot inventory", "Only the oldest 150 snapshots are shown", "Run sudo socward-metrics setup on Wazuh", "Finding summaries unavailable", "Finding timestamp unavailable", "Vulnerability list truncated", "Vulnerability index unavailable":
		return raw
	}
	if strings.HasPrefix(raw, "Incomplete EVE sample (") {
		var n int
		if _, e := fmt.Sscanf(raw, "Incomplete EVE sample (%d unreadable records)", &n); e == nil && n > 0 {
			clean := fmt.Sprintf("Incomplete EVE sample (%d unreadable records)", n)
			if raw == clean || raw == clean+". No recent kernel_drops sample in stats.log" {
				return raw
			}
		}
	}
	for _, prefix := range []string{"", "Findings: ", "Alerts: ", "Thin pool sample unavailable / dmsetup: "} {
		for _, kind := range []string{"TimeoutError", "PermissionError", "HTTPError", "URLError", "ConnectionError", "OSError", "ValueError", "FileNotFoundError", "CalledProcessError", "JSONDecodeError", "TimeoutExpired"} {
			if raw == prefix+kind {
				return raw
			}
		}
	}
	return "Sensor returned an unrecognized error. Check its local journal."
}
func collectorReason(raw string) string {
	text := strings.ToLower(raw)
	for _, x := range [][2]string{{"401", "Authentication rejected (401)"}, {"403", "Access denied (403)"}, {"429", "Rate limit (429)"}, {"x509", "TLS certificate validation failed"}, {"connection refused", "Connection refused"}, {"timeout", "Request timed out"}, {"deadline exceeded", "Request timed out"}, {"no such host", "Name resolution failed"}} {
		if strings.Contains(text, x[0]) {
			return x[1]
		}
	}
	return "Collection failed. Check this source in Integrations."
}

// Pair only transitions for the same source. Keep a separate copy of the
// opening observation in case it ages out of the 100-row activity feed.
func (m *socMemory) observeIssue(now int64, key, name, status, reason string, notify bool) {
	if m.OpenIssues == nil {
		m.OpenIssues = make(map[string]socIssue)
	}
	issue, open := m.OpenIssues[key]
	if status == "OK" && !open {
		if notify {
			m.state(now, key, status, name, true)
		}
		return
	}
	if open && status != "OK" && issue.Latest == reason && m.States[key] == status {
		return
	}
	if status == "OK" {
		issue.End = now
		delete(m.OpenIssues, key)
	} else if open {
		issue.Latest = reason
		issue.Changes++
	} else {
		issue = socIssue{Source: name, Reason: reason, Latest: reason, Start: now}
	}
	label := status
	if status == "OK" {
		label = "recovered"
	}
	msg := name + " · " + label
	m.record(now, "monitoring", msg)
	if issue.ID == "" {
		issue.ID = m.Feed[0].ID
	}
	if status != "OK" {
		m.OpenIssues[key] = issue
	}
	m.States[key] = status
	if !notify && status == "OK" {
		delete(m.States, key)
	}
	for i := range m.Feed {
		row := &m.Feed[i]
		if i == 0 || row.Issue != nil && row.Issue.ID == issue.ID {
			copy := issue
			row.Issue = &copy
		}
	}
	if notify && (!open || status == "OK") {
		m.enqueue(now, msg)
	}
}
