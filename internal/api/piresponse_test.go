package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
)

func TestPiResponseOwnership(t *testing.T) {
	var mu sync.Mutex
	rows := []piRule{}
	writes := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		if r.Header.Get("X-FTL-SID") != "fake" {
			t.Error("missing session")
		}
		switch r.Method + " " + r.URL.Path {
		case "GET " + piDeny + "/test.example":
			json.NewEncoder(w).Encode(map[string]any{"domains": rows})
		case "POST " + piDeny:
			var item piRule
			if json.NewDecoder(r.Body).Decode(&item) != nil {
				t.Error("malformed body")
			}
			item.Type = "deny"
			item.Kind = "exact"
			rows = append(rows, item)
			writes++
			w.WriteHeader(201)
		case "DELETE " + piDeny + "/test.example":
			rows = []piRule{}
			writes++
			w.WriteHeader(204)
		default:
			t.Error(r.Method, r.URL.Path)
		}
	}))
	defer server.Close()
	p := piWriter{server.Client(), server.URL, "fake"}
	owned := map[string]string{}
	run := func(op string, want int) {
		t.Helper()
		result := p.apply(context.Background(), dnsRequest{Operation: op, Domain: "test.example"}, "source", owned)
		mu.Lock()
		defer mu.Unlock()
		if writes != want {
			t.Fatal(op, result, writes)
		}
	}
	run("block", 1)
	run("block", 1)
	mu.Lock()
	tag := rows[0].Comment
	rows[0].Comment = "admin"
	mu.Unlock()
	run("unblock", 1)
	mu.Lock()
	rows[0].Comment = tag
	rows[0].Groups = []int{2}
	mu.Unlock()
	run("unblock", 1)
	mu.Lock()
	rows[0].Groups = []int{0}
	mu.Unlock()
	run("unblock", 2)
	run("unblock", 2)
	if len(owned) != 0 {
		t.Fatal("ownership left behind")
	}
}
