package proxmox

import (
	"encoding/json"
	"sort"
	"sync"
	"time"
)

// Sample only the public numeric fields from the existing inventory call.
type SOCGuest struct {
	Uptime                            int64
	VMID                              int
	Name, Node, Type, Status, Cluster string
	CPU                               *float64
	Mem, MaxMem, MaxDisk              *int64
	MaxCPU                            *int
	At                                time.Time
}

var socCache sync.Map

func sampleSOC(cluster string, raw []byte, at time.Time) {
	var r struct {
		Data []struct {
			SOCGuest
			Template int
		}
	}
	if json.Unmarshal(raw, &r) != nil {
		return
	}
	rows := []SOCGuest{}
	for _, v := range r.Data {
		if v.Template != 0 || (v.Type != "lxc" && v.Type != "qemu") || v.VMID <= 0 {
			continue
		}
		g := v.SOCGuest
		g.Cluster = cluster
		g.At = at
		if g.Status != "running" {
			g.CPU = nil
			g.Mem = nil
		}
		rows = append(rows, g)
	}
	socCache.Store(cluster, rows)
}
func SOCGuests() []SOCGuest {
	rows := []SOCGuest{}
	socCache.Range(func(_, value any) bool {
		for _, g := range value.([]SOCGuest) {
			if time.Since(g.At) < time.Hour {
				rows = append(rows, g)
			}
		}
		return true
	})
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Cluster != rows[j].Cluster {
			return rows[i].Cluster < rows[j].Cluster
		}
		return rows[i].VMID < rows[j].VMID
	})
	return rows
}

// SOCHost is the numeric subset of the existing /nodes response.
type SOCHost struct {
	Cluster, Node, Status string
	At                    time.Time
	CPU                   *float64
	MaxCPU                *int
	Mem, MaxMem           *int64
}

var hostCache sync.Map

func sampleHosts(cluster string, raw []byte, at time.Time) {
	var envelope struct{ Data []SOCHost }
	if json.Unmarshal(raw, &envelope) != nil {
		return
	}
	hosts := []SOCHost{}
	for _, h := range envelope.Data {
		if h.Node == "" {
			continue
		}
		h.Cluster, h.At = cluster, at
		hosts = append(hosts, h)
	}
	hostCache.Store(cluster, hosts)
}

func SOCHosts() []SOCHost {
	rows := []SOCHost{}
	hostCache.Range(func(_, value any) bool {
		for _, h := range value.([]SOCHost) {
			if time.Since(h.At) < time.Hour {
				rows = append(rows, h)
			}
		}
		return true
	})
	sort.Slice(rows, func(i, j int) bool {
		if rows[i].Cluster != rows[j].Cluster {
			return rows[i].Cluster < rows[j].Cluster
		}
		return rows[i].Node < rows[j].Node
	})
	return rows
}
