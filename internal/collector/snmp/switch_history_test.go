package snmp

import (
	"github.com/Bestbow35/rackward/internal/collector"
	"github.com/Bestbow35/rackward/internal/model"
	"testing"
)

func TestSwitchHistory(t *testing.T) {
	s := collector.NewSnapshot("sample", Kind)
	s.Devices = []model.Device{{Key: "self", Kind: model.KindSwitch}}
	s.Interfaces = []model.Interface{{DeviceKey: "self", Name: "Gi1", NativeVLAN: 3, TaggedVLANs: []int{20, 10}}}
	switchHistory(s)
	if len(s.Configs) != 1 {
		t.Fatal("missing switch history")
	}
	first := s.Configs[0].Content
	s.Interfaces[0].OperUp = true
	s.Interfaces[0].TaggedVLANs = []int{10, 20}
	switchHistory(s)
	if string(first) != string(s.Configs[1].Content) {
		t.Fatal("link status altered configuration")
	}
	s.Interfaces[0].NativeVLAN = 4
	switchHistory(s)
	if string(first) == string(s.Configs[2].Content) {
		t.Fatal("VLAN change not retained")
	}
}
