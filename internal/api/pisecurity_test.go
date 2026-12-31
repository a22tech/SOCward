package api

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Bestbow35/rackward/internal/collector"
	pidns "github.com/Bestbow35/rackward/internal/collector/dns"
	"github.com/Bestbow35/rackward/internal/config"
)

type piTestCatalog struct {
	SourceSetup
	items []collector.Collector
}

func (c piTestCatalog) Collectors(context.Context) ([]collector.Collector, error) {
	return c.items, nil
}

func TestPiResponseSourceBoundary(t *testing.T) {
	p, err := pidns.NewPihole(config.Pihole{Common: config.Common{Name: "resolver", URL: "https://192.168.10.8"}, Password: "never-return-me"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	s := &server{}
	request := func(path string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/api/soc/pihole"+path, nil)
		w := httptest.NewRecorder()
		s.piSecurity(w, r)
		return w
	}
	if w := request(""); strings.TrimSpace(w.Body.String()) != "[]" {
		t.Fatal(w.Body)
	}
	s.sources = piTestCatalog{items: []collector.Collector{p}}
	if w := request(""); strings.TrimSpace(w.Body.String()) != `["resolver"]` {
		t.Fatal("expected only a source name")
	}
	if request("?source=another").Code != 404 {
		t.Error("unknown source selected")
	}
	a := piPermission{Source: "resolver", URL: p.ResolverURL(), Password: "separate"}
	if !a.allows(p) {
		t.Fatal("matching policy refused")
	}
	a.URL = "https://192.168.10.7"
	if a.allows(p) {
		t.Fatal("allowed different endpoint")
	}
	if piProbe(context.Background(), "https://example.org") != "DNS check requires a direct private IP" {
		t.Error("probe must be limited to private IPs")
	}
}
