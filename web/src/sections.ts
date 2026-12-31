// Native pages keep their URL and filters, even when opened from old bookmarks.
export const networkTabs = [
  ["Network","Overview"], ["Wi-Fi","Wi-Fi"], ["VLANs","VLANs"],
  ["ipam","IP addresses"], ["Switch ports","Switch ports"], ["Internet","Internet"],
  ["domains","Domains"], ["floors","Floor plans"], ["Topology","Topology"],
] as const;
export const securityTabs = [
  ["Security","Overview"], ["Detections","Detections"], ["Alerts & findings","Alerts & findings"], ["Investigate","Investigate"],
  ["Investigation lab","Investigation lab"], ["Agents","Agents & sensors"],
  ["Activity","Activity"], ["Changes","Config changes"], ["Posture","Security posture"],
  ["exposure","Attack surface"], ["Policy matrix","Policy matrix"], ["Incident notebook","Incident notebook"],
  ["DNS controls","DNS controls"],
] as const;
export const healthTabs = [
  ["health","Overview"], ["guests","Guests"], ["capacity","Capacity advisor"], ["checks","Checks"],
  ["space","Disk space"], ["backups","Backups"], ["power","Power"], ["updates","Updates"],
] as const;

export function sectionLink(key:string){
  if (["Network","Security"].includes(key)) return "#/"+key.toLowerCase();
  if (["ipam","domains","floors","exposure","health","backups","power","updates"].includes(key)) return "#/"+key;
  if (healthTabs.some(([id])=>id===key)) return "#/health/"+key;
  const root=securityTabs.some(([id])=>key===id)?"security":networkTabs.some(([id])=>key===id)?"network":"soc";
  return "#/"+root+"?tab="+encodeURIComponent(key);
}
