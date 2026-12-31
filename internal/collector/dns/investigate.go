package dns

import (
	"context"
	"encoding/json"
	"errors"
	"net/netip"
	"net/url"
	"strconv"
	"strings"
)

// Only expose the fields used for investigation. Never save the upstream
// response in inventory snapshots, which have a different retention policy.
type PiQuestion struct {
	Time                 float64
	Domain, Type, Status string
	Client               struct{ IP, Name string }
	Reply                struct{ Type string }
}
type PiActivity struct {
	Queries         []PiQuestion
	RecordsFiltered int
	Summary         struct {
		Queries struct {
			Total, Blocked int
			Percent        float64 `json:"percent_blocked"`
		}
		Clients struct{ Active int }
		Gravity struct {
			Last    int64 `json:"last_update"`
			Domains int   `json:"domains_being_blocked"`
		}
	}
	Blocking string
	Partial  bool
}

func (p *Pihole) ResolverURL() string { return strings.TrimRight(p.base, "/") }

func (p *Pihole) Activity(ctx context.Context, domain, client string, hours, offset int) (PiActivity, error) {
	var data PiActivity
	if hours < 1 || hours > 24*30 || offset < 0 || offset > 100000 || offset%100 != 0 || len(domain) > 253 || strings.ContainsAny(domain, "*?%_\\ /") {
		return data, errors.New("invalid filter")
	}
	params := url.Values{"length": {"100"}, "start": {strconv.Itoa(offset)}, "from": {strconv.FormatInt(p.now().Unix()-int64(hours)*3600, 10)}}
	if domain != "" {
		params.Set("domain", domain)
	}
	if client != "" {
		ip, e := netip.ParseAddr(client)
		if e != nil || ip.Zone() != "" {
			return data, errors.New("invalid client")
		}
		params.Set("client_ip", ip.String())
	}
	if hours > 24 {
		params.Set("disk", "true")
	}
	if !p.mu.TryLock() {
		return data, errors.New("source busy")
	}
	defer p.mu.Unlock()
	b, e := p.get(ctx, "/api/queries?"+params.Encode())
	if e != nil {
		return data, e
	}
	if json.Unmarshal(b, &data) != nil || data.Queries == nil || len(data.Queries) > 100 {
		return PiActivity{}, errors.New("unexpected query data")
	}
	// Never present unrelated rows as matches if an older server ignores filters.
	for _, q := range data.Queries {
		if domain != "" && !strings.EqualFold(q.Domain, domain) || client != "" && q.Client.IP != params.Get("client_ip") {
			return PiActivity{}, errors.New("filter unsupported")
		}
	}
	var state struct{ Blocking string }
	b, e = p.get(ctx, "/api/stats/summary")
	if e != nil || json.Unmarshal(b, &data.Summary) != nil {
		data.Partial = true
	}
	b, e = p.get(ctx, "/api/dns/blocking")
	if e == nil && json.Unmarshal(b, &state) == nil {
		data.Blocking = state.Blocking
	}
	return data, nil
}
