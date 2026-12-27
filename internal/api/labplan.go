package api

import (
	"encoding/json"

	"net/http"

	"os"

	"sync"
)

var planMu sync.Mutex

// Called only after the SOC password session and demo checks.
func serveLabPlan(w http.ResponseWriter, r *http.Request) {
	const path = "/var/lib/rackward/socward-plan.json"
	planMu.Lock()
	defer planMu.Unlock()
	current := labPlan{Items: []plannedAsset{}}
	raw, err := os.ReadFile(path)
	if !os.IsNotExist(err) && (err != nil || json.Unmarshal(raw, &current) != nil || !validPlan(current)) {
		writeError(w, 500, "Could not read the saved plan")
		return
	}
	if r.Method == "PUT" {
		origin := r.Header.Get("Origin")
		if r.Header.Get("X-Lab-Action") != "plan" || (origin != "https://"+r.Host && origin != "http://"+r.Host) {
			writeError(w, 403, "Open the map from its original address")
			return
		}
		var next labPlan
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&next) != nil || next.Items == nil || !validPlan(next) {
			writeError(w, 400, "Check the IP, parent, lengths and connection loops")
			return
		}
		if current.Version != next.Version {
			writeError(w, 409, "Another edit was saved. Reload the map before retrying.")
			return
		}
		next.Version++
		if socSave(path, next) != nil {
			writeError(w, 500, "Could not save plan")
			return
		}
		current = next
	}
	writeJSON(w, 200, current)
}
