package api

import "testing"

func TestPlanValidation(t *testing.T) {
	a := plannedAsset{ID: "planned:a", Name: "Server", IP: "192.0.2.3", Parent: "switch"}
	b := plannedAsset{ID: "planned:b", Name: "VM", Parent: a.ID}
	valid := func() bool { return validPlan(labPlan{Items: []plannedAsset{a, b}}) }
	if !valid() {
		t.Fatal("valid plan")
	}
	a.Parent = b.ID
	if valid() {
		t.Fatal("loop")
	}
	a.Parent = "planned:missing"
	if valid() {
		t.Fatal("missing parent")
	}
	a.Parent = ""
	b.IP = "example"
	if valid() {
		t.Fatal("invalid address")
	}
	b.IP = ""
	b.ID = a.ID
	if valid() {
		t.Fatal("duplicate id")
	}
}
