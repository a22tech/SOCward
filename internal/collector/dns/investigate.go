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
	ID                   string
	Time                 float64
	Domain, Type, Status string
	Client               struct{ IP, Name string }
	Reply                struct{ Type string }
}
type PiActivity struct {
	Queries         []PiQuestion
	WindowEnd       int64
	Rejected        int
	Duplicates      int
	Returned        int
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
	return p.activity(ctx, domain, client, hours, offset, 100)
}

// DetectionSample reads one bounded result set. Do not join pages from
// different moments on a busy resolver, even when their totals agree.
func (p *Pihole) DetectionSample(ctx context.Context) (PiActivity, error) {
	return p.activity(ctx, "", "", 24, 0, 1000)
}

func (p *Pihole) activity(ctx context.Context, domain, client string, hours, offset, limit int) (PiActivity, error) {
	var data PiActivity
	if hours < 1 || hours > 24*30 || offset < 0 || offset > 100000 || offset%100 != 0 || len(domain) > 253 || strings.ContainsAny(domain, "*?%_\\ /") {
		return data, errors.New("invalid filter")
	}
	end := p.now().Unix()
	params := url.Values{"length": {strconv.Itoa(limit)}, "start": {strconv.Itoa(offset)},
		"from": {strconv.FormatInt(end-int64(hours)*3600, 10)}, "until": {strconv.FormatInt(end, 10)}}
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
	if err := data.decodePage(b, end, hours, limit); err != nil {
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

func (page *PiActivity) decodePage(b []byte, end int64, hours, limit int) error {
	var wire struct {
		Queries         []json.RawMessage
		RecordsFiltered *int
	}
	if json.Unmarshal(b, &wire) != nil || wire.Queries == nil || len(wire.Queries) > limit ||
		wire.RecordsFiltered == nil || *wire.RecordsFiltered < 0 {
		return errors.New("invalid query envelope")
	}
	*page = PiActivity{WindowEnd: end, RecordsFiltered: *wire.RecordsFiltered, Returned: len(wire.Queries), Queries: []PiQuestion{}}
	seen := make(map[string]bool)
	for _, raw := range wire.Queries {
		var row struct {
			PiQuestion
			ID json.Number
		}
		q := &row.PiQuestion
		if json.Unmarshal(raw, &row) != nil || q.Time <= 0 || q.Time < float64(end-int64(hours)*3600) ||
			q.Time >= float64(end+1) || strings.TrimSpace(q.Domain) == "" || len(q.Domain) > 253 ||
			q.Client.IP == "" || q.Status == "" || q.Type == "" || q.Reply.Type == "" {
			page.Rejected++
			continue
		}
		// Transfer decimal IDs losslessly. Separate queries may share a timestamp.
		if row.ID != "" {
			id, err := strconv.ParseUint(row.ID.String(), 10, 64)
			if err != nil {
				page.Rejected++
				continue
			}
			q.ID = strconv.FormatUint(id, 10)
			if seen[q.ID] {
				page.Duplicates++
				continue
			}
			seen[q.ID] = true
		}
		page.Queries = append(page.Queries, *q)
	}
	return nil
}
