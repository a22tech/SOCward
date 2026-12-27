package snmp

import (
	"fmt"
	"github.com/Bestbow35/rackward/internal/collector"
	"github.com/Bestbow35/rackward/internal/configs"
	"github.com/Bestbow35/rackward/internal/model"
	"slices"
)

// Only retain stable IF-MIB and bridge fields. Never include communities,
// credentials, learned client MACs, changing counters or link state.
func switchHistory(s *collector.Snapshot) {
	for _, d := range s.Devices {
		if d.Kind != model.KindSwitch {
			continue
		}
		fields := map[string]string{}
		for _, p := range s.Interfaces {
			if p.DeviceKey != d.Key || p.Name == "" {
				continue
			}
			tags := slices.Clone(p.TaggedVLANs)
			slices.Sort(tags)
			fields[p.Name] = fmt.Sprintf("label=%q native=%d tagged=%v all=%t bond=%q", p.Label, p.NativeVLAN, tags, p.VLANAll, p.BondParent)
		}
		if len(fields) == 0 {
			continue
		}
		text, masked := configs.KV(fields)
		s.Configs = append(s.Configs, model.ConfigFile{DeviceKey: d.Key, Source: s.Collector, Name: "Switch port and VLAN inventory", Format: "kv", Ext: ".conf", Content: text, Masked: masked})
	}
}
