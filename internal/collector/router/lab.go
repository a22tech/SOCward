package router

import (
	"encoding/json"
	"fmt"
	"github.com/Bestbow35/rackward/internal/lab"
	"sort"
	"strconv"
	"strings"
)

func labRouter(name, host string, devices, ifaces, firewall []byte) {
	var dev map[string]owDevice
	var dump owIfaceDump
	if json.Unmarshal(devices, &dev) != nil {
		return
	}
	json.Unmarshal(ifaces, &dump)
	n := lab.Network{Name: name, Host: host, ZoneVLAN: map[string][]int{}}
	vlanByInterface := map[string]int{}
	for _, i := range dump.Interface {
		d := i.L3Device
		if d == "" {
			d = i.Device
		}
		for _, device := range []string{i.Device, d} {
			if at := strings.LastIndexByte(device, '.'); at > 0 {
				if tag, err := strconv.Atoi(device[at+1:]); err == nil && tag > 0 && tag < 4095 {
					vlanByInterface[i.Interface] = tag
					break
				}
			}
		}
		if p, ok := dev[d]; ok && p.Statistics != nil {
			n.Ports = append(n.Ports, lab.Port{Name: i.Interface, Label: d, Up: i.Up, Measured: true, Rx: p.Statistics.RxBytes, Tx: p.Statistics.TxBytes})
		}
	}
	var fw struct{ Values map[string]map[string]any }
	if json.Unmarshal(firewall, &fw) == nil && len(fw.Values) > 0 {
		n.Config = map[string]string{}
		for k, v := range fw.Values {
			get := func(key string) string { return lab.List(v[key]) }
			kind := get(".type")
			if kind == "zone" {
				zone := get("name")
				n.Zones = append(n.Zones, zone)
				for _, iface := range strings.Fields(strings.ReplaceAll(get("network"), ",", " ")) {
					if tag := vlanByInterface[iface]; tag != 0 {
						n.ZoneVLAN[zone] = append(n.ZoneVLAN[zone], tag)
					}
				}
			}
			if kind != "rule" && kind != "forwarding" && kind != "zone" && kind != "defaults" {
				continue
			}
			fields := []string{}
			for _, f := range []string{"name", "src", "dest", "src_ip", "dest_ip", "src_port", "dest_port", "src_mac", "proto", "target", "enabled", "forward", "input", "output", "family", "ipset", "weekdays", "start_time", "stop_time"} {
				if s := get(f); s != "" {
					fields = append(fields, f+"="+s)
				}
			}
			n.Config[fmt.Sprintf("%v %s %s", v[".index"], kind, k)] = strings.Join(fields, " ")
			if get("enabled") == "0" || get("src") == "" || get("dest") == "" || !(kind == "forwarding" || kind == "rule" && strings.EqualFold(get("target"), "ACCEPT")) {
				continue
			}
			limited := kind == "rule" && ((get("proto") != "all" && get("proto") != "any") || get("src_ip")+get("dest_ip")+get("src_mac")+get("src_port")+get("dest_port")+get("ipset")+get("weekdays")+get("start_time")+get("family") != "")
			n.Rules = append(n.Rules, lab.Rule{From: get("src"), To: get("dest"), Name: get("name"), Scope: strings.Join(fields, " "), Limited: limited})
		}
		sort.Strings(n.Zones)
		sort.Slice(n.Rules, func(i, j int) bool { return n.Rules[i].Scope < n.Rules[j].Scope })
	} else {
		n.Warning = "Firewall inventory unavailable"
	}
	lab.Publish(n)
}
