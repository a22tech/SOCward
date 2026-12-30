import { useState } from "react";

type Sample = { At: number; Error?: string };
function reading(sample?: Sample) {
  if (!sample?.At) return "No sample yet";
  if (sample.Error) return "Check sensor";
  return (Date.now()/1000 - sample.At > 180 ? "Stale" : "Received") + " · " + new Date(sample.At * 1000).toLocaleTimeString();
}

export function SensorSetup({ ids, index, manager, live }: {
  ids?: Sample; index?: Sample; manager?: string; live?: boolean;
}) {
  const [ct, setCT] = useState("");
  const [vm, setVM] = useState("");
  const [kind, choose] = useState<"ids" | "index">("ids");
  const [url, setURL] = useState(location.origin);
  const valid = /^[1-9]\d{2,8}$/.test(ct) && /^[1-9]\d{2,8}$/.test(vm) && ct !== vm &&
    /^https?:\/\/[a-zA-Z0-9.-]+(:[0-9]+)?$/.test(url) && !/[\r\n]/.test(url);
  const idsMode = kind === "ids";
  return <details className="card">
    <summary style={{cursor:"pointer"}}><strong>Connect Wazuh &amp; Suricata</strong> · Sensor setup</summary>
    {live && <p role="status">Suricata · {reading(ids)}<br/>Wazuh indexer · {reading(index)}<br/>Wazuh manager · {manager || "Connected"}</p>}
    <p>Install a sender on each Linux VM. SOCward receives encrypted samples every minute. Keep passwords on the machines that use them.</p>
    <div className="row" style={{flexWrap:"wrap"}}>
      <button type="button" aria-pressed={idsMode} onClick={()=>{choose("ids");setVM("")}}>Suricata</button>
      <button type="button" aria-pressed={!idsMode} onClick={()=>{choose("index");setVM("")}}>Wazuh indexer</button>
    </div>
    <h3>{idsMode ? "Suricata · EVE alerts and capture counters" : "Wazuh indexer · findings and monitor alerts"}</h3>
    <p>On Proxmox, use the verified release’s deploy directory. The VM needs a running QEMU guest agent, python3-cryptography and access to the private SOCward URL.</p>
    <div className="row" style={{flexWrap:"wrap", gap:12}}>
      <label>SOCward CT ID <input inputMode="numeric" value={ct} onChange={e=>setCT(e.target.value)} size={7}/></label>
      <label>{idsMode ? "Suricata" : "Indexer"} VM ID <input inputMode="numeric" value={vm} onChange={e=>setVM(e.target.value)} size={7}/></label>
      <label>Receiver URL <input value={url} onChange={e=>setURL(e.target.value.trim())}/></label>
    </div>
    <p>Run as root on Proxmox. Installing again rotates this sensor’s key. For code updates use the refresh command in the guide.</p>
    {valid ? <code style={{overflowWrap:"anywhere"}}>python3 soc-sensor.py install-{kind} {ct} {url} {vm}</code> : <p className="muted">Enter two different numeric IDs and a server URL without a path to generate the command.</p>}
    {!idsMode && <p>On the indexer VM, run <code>sudo /usr/local/sbin/socward-metrics setup</code> with a read-only indexer account, TLS hostname and CA.</p>}
    <h3>Wazuh manager · agent status</h3>
    <p>For agent status alone, use the SOCward container. From the verified deploy directory run <code>sudo bash lab-install.sh</code>, then <code>sudo /usr/local/sbin/socward-lab setup</code>. Skip the optional GitHub token. Supply the HTTPS manager URL, CA and a reader with agent:read.</p>
    <a href="https://github.com/a22tech/SOCward/blob/main/deploy/SOC.md#optional-linux-sensors" target="_blank" rel="noreferrer">Sensor permissions and troubleshooting ↗</a>
  </details>;
}
