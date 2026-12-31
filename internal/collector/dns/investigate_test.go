package dns

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestPiActivity(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != "GET" {
			t.Error("unexpected write")
		}
		switch r.URL.Path {
		case "/api/queries":
			q := r.URL.Query()
			if q.Get("disk") != "true" || q.Get("length") != "100" || q.Get("start") != "100" || q.Get("client_ip") != "192.0.2.1" {
				t.Error(q)
			}
			io.WriteString(w, `{"queries":[{"domain":"test.example","time":1700000000,"type":"A","status":"GRAVITY","client":{"ip":"192.0.2.1"},"reply":{"type":"IP"}}],"recordsFiltered":101}`)
		case "/api/stats/summary":
			io.WriteString(w, `{"queries":{"total":10,"blocked":2,"percent_blocked":20},"clients":{"active":3},"gravity":{"last_update":123,"domains_being_blocked":456}}`)
		case "/api/dns/blocking":
			io.WriteString(w, `{"blocking":"enabled"}`)
		default:
			t.Error(r.URL.Path)
		}
	}))
	defer server.Close()
	p := &Pihole{base: server.URL, hc: server.Client(), now: func() time.Time { return time.Unix(1700000100, 0) }}
	d, e := p.Activity(context.Background(), "test.example", "192.0.2.1", 168, 100)
	if e != nil || len(d.Queries) != 1 || d.RecordsFiltered != 101 || d.Queries[0].Reply.Type != "IP" || d.Summary.Queries.Percent != 20 || d.Summary.Gravity.Last != 123 || d.Blocking != "enabled" {
		t.Fatal(d, e)
	}
	// Check the serialized response consumed by the PiSummary render test.
	wire, err := json.Marshal(d.Summary)
	if err != nil || string(wire) != `{"Queries":{"Total":10,"Blocked":2,"percent_blocked":20},"Clients":{"Active":3},"Gravity":{"last_update":123,"domains_being_blocked":456}}` {
		t.Fatalf("unexpected summary JSON: %s (%v)", wire, err)
	}
	for _, name := range []string{"*.example", "different.example"} {
		if _, e = p.Activity(context.Background(), name, "192.0.2.1", 168, 100); e == nil {
			t.Error("accepted unrelated results")
		}
	}
}

func TestDetectionSample(t *testing.T) {
	const row = `{"id":9007199254740993,"time":100,"type":"A","domain":"example.test","status":"FORWARDED","client":{"ip":"192.0.2.1"},"reply":{"type":"IP"}}`
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/queries" {
			io.WriteString(w, "{}")
			return
		}
		calls++
		q := r.URL.Query()
		if q.Get("length") != "1000" || q.Get("start") != "0" || q.Get("until") != "86400" || q.Get("from") != "0" {
			t.Error(q)
		}
		io.WriteString(w, `{"queries":[null,{"time":"bad"},`+row+","+row+`],"recordsFiltered":4}`)
	}))
	defer server.Close()
	p := &Pihole{base: server.URL, hc: server.Client(), now: func() time.Time { return time.Unix(86400, 0) }}
	d, err := p.DetectionSample(context.Background())
	if err != nil || calls != 1 || d.Rejected != 2 || d.Duplicates != 1 || len(d.Queries) != 1 || d.Queries[0].ID != "9007199254740993" {
		t.Fatal(d, err, calls)
	}
}
