import { useEffect, useState } from "react";

type Sample = { At: number; Error?: string };
function reading(sample?: Sample) {
  if (!sample?.At) return "No sample yet";
  if (sample.Error) return "Check sensor";
  return (Date.now()/1000 - sample.At > 180 ? "Stale" : "Received") + " · " + new Date(sample.At * 1000).toLocaleTimeString();
}

const download = "file=$(mktemp /root/soc-sensor.XXXXXXXX.py) &&\ncurl -fsSL --proto '=https' https://raw.githubusercontent.com/a22tech/SOCward/50ced825532d421db779e7754ee2bd39c9880e08/deploy/soc-sensor.py -o \"$file\" &&\necho \"c939df9c8ef7c0169840ebf91e307592bf7e4eea6b60811e4b4b1fe0320d7018  $file\" | sha256sum -c - &&\npython3 \"$file\" --help";
type Report = { ids?: Sample; index?: Sample; wazuh?: { at: number; error?: string } };

export function SensorSetup() {
  const [open, setOpen] = useState(false);
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const refresh = async () => {
      try {
        const response = await fetch("/api/soc?series=0", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw Error();
        const data: Report = await response.json();
        if (!controller.signal.aborted) { setReport(data); setError(false); }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    };
    void refresh();
    const timer = setInterval(refresh, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [open]);
  const [ct, setCT] = useState("");
  const [vm, setVM] = useState("");
  const [kind, choose] = useState<"ids" | "index">("ids");
  const [url, setURL] = useState(location.origin);
  const valid = /^[1-9]\d{2,8}$/.test(ct) && /^[1-9]\d{2,8}$/.test(vm) && ct !== vm &&
    /^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]+)?$/.test(url) && !/[\r\n]/.test(url) && !/^https?:\/\/(localhost|127\.|0\.0\.0\.0\b)/i.test(url);
  const idsMode = kind === "ids";
  const command = download + ' &&\nqm agent ' + vm + ' ping &&\npython3 "$file" install-' + kind + ' ' + ct + ' ' + url + ' ' + vm;
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary style={{cursor:"pointer"}}><strong>Connect Wazuh &amp; Suricata</strong> · Sensor setup</summary>
    {error ? <p role="status">Sign in with a password to check sensor status, or retry later.</p> :
      report && <p role="status">Suricata · {reading(report.ids)}<br/>Wazuh indexer · {reading(report.index)}<br/>
        Wazuh manager · {report.wazuh?.error || reading(report.wazuh && { At: report.wazuh.at })}</p>}
    <p>Install a sender on each Linux VM. SOCward receives encrypted samples every minute. Keep passwords on the machines that use them.</p>
    <div className="row" style={{flexWrap:"wrap"}}>
      <button type="button" aria-pressed={idsMode} onClick={()=>{choose("ids");setVM("")}}>Suricata</button>
      <button type="button" aria-pressed={!idsMode} onClick={()=>{choose("index");setVM("")}}>Wazuh indexer</button>
    </div>
    <h3>{idsMode ? "Suricata · EVE alerts and capture counters" : "Wazuh indexer · findings and monitor alerts"}</h3>
    <p><strong>1 · On the {idsMode ? "Suricata" : "indexer"} VM</strong> check that the QEMU guest agent is running, python3-cryptography is installed and the VM can reach the private SOCward URL.</p>
    <p><strong>2 · On the Proxmox host</strong> check the IDs with <code>pct list</code> and <code>qm list</code>. Enter the CT running SOCward and the VM running {idsMode ? "Suricata" : "the indexer"}.</p>
    <div className="row" style={{flexWrap:"wrap", gap:12}}>
      <label>SOCward CT ID <input inputMode="numeric" value={ct} onChange={e=>setCT(e.target.value)} size={7}/></label>
      <label>{idsMode ? "Suricata" : "Indexer"} VM ID <input inputMode="numeric" value={vm} onChange={e=>setVM(e.target.value)} size={7}/></label>
      <label>Receiver URL <input value={url} onChange={e=>setURL(e.target.value.trim())}/></label>
    </div>
    <p>Run the whole block as root in Bash. It fetches and verifies the matching installer in a new file. Installing rotates this sender’s key. For a code-only update use the refresh steps in the guide.</p>
    {valid ? <>
      <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",userSelect:"all"}}><code>{command}</code></pre>
      <p>Continue only after <code>Configured {kind} on VM {vm}</code> and <code>timer active</code>. If nothing prints, stop and check the download, checksum and guest agent.</p>
    </> : <p className="muted">Enter distinct IDs and a reachable server origin without a path. Loopback addresses point to the VM itself.</p>}
    <p><strong>3 · On the {idsMode ? "Suricata" : "indexer"} VM</strong> {!idsMode && <>for first-time setup, run the exact <code>sudo … setup</code> command printed by Proxmox. Older senders use <code>rackward-metrics</code>. Supply the indexer TLS name, CA and read-only credentials. </>}Use the printed journal command to check for <code>sample delivered</code>. Allow a minute for the status above to refresh.</p>
    <h3>Wazuh manager · agent status</h3>
    <p>For agent status alone, use the SOCward container. From the verified deploy directory run <code>sudo bash lab-install.sh</code>, then <code>sudo /usr/local/sbin/socward-lab setup</code>. Skip the optional GitHub token. Supply the HTTPS manager URL, CA and a reader with agent:read.</p>
    <a href="https://github.com/a22tech/SOCward/blob/main/LAB.md#helpers-and-sensors" target="_blank" rel="noreferrer">Sensor permissions and troubleshooting ↗</a>
  </details>;
}
