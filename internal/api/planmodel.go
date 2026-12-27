package api

import (
	"math"
	"net/netip"
	"strings"
)

type plannedAsset struct {
	ID, Name, Kind, IP, VLAN, Parent, Port, Details string
	X, Y                                            float64
}
type labPlan struct {
	Version int
	Items   []plannedAsset
}

func validPlan(p labPlan) bool {
	if len(p.Items) > 250 {
		return false
	}
	parents := map[string]string{}
	for _, item := range p.Items {
		if _, ok := parents[item.ID]; ok || !strings.HasPrefix(item.ID, "planned:") || len(item.ID) > 100 || strings.TrimSpace(item.Name) == "" || len(item.Name) > 240 || len(item.Details) > 2048 || len(item.Parent) > 512 || len(item.VLAN) > 120 || len(item.Port) > 160 || len(item.Kind) > 80 || math.Abs(item.X) > 1000000 || math.Abs(item.Y) > 1000000 {
			return false
		}
		if item.IP != "" {
			if _, e := netip.ParseAddr(item.IP); e != nil {
				return false
			}
		}
		parents[item.ID] = item.Parent
	}
	for id := range parents {
		cursor := id
		for i := 0; strings.HasPrefix(cursor, "planned:"); i++ {
			next, ok := parents[cursor]
			if !ok || i >= len(parents) {
				return false
			}
			cursor = next
		}
	}
	return true
}
