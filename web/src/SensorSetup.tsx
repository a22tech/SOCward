import { useEffect, useState } from "react";

import { CodeBlock } from "./CopyButton";
import { Icon } from "./Icons";
import { sensorCommand, validOrigin } from "./sensorCommand";

type Sample = { At: number; Error?: string; Transport?: string };
function reading(sample?: Sample) {
  if (!sample?.At) return "No sample yet";
  if (sample.Error) return "Check sensor";
  return (Date.now()/1000 - sample.At > 180 ? "Stale" : "Received") + " · " + new Date(sample.At * 1000).toLocaleTimeString();
}

type Report = { pve?: Sample; ids?: Sample; index?: Sample; wazuh?: { at: number; error?: string } };


export const sensors = {
  suricata: ["Suricata", "Read EVE alerts and capture counters. See which hosts triggered a rule and whether packets were dropped."],
  wazuh: ["Wazuh", "Track agents through the manager API and collect findings and monitor alerts from the indexer."],
  "proxmox-host": ["Proxmox host", "Optional local measurements for thin pools, snapshots and temperatures. The Proxmox VE API can report inventory without this sensor."],
} as const;

export function SensorSetup({sensor, onCancel, manager = false}: {
  sensor: keyof typeof sensors; onCancel: () => void; manager?: boolean;
}) {
  const [title, description] = sensors[sensor];
  const [part, setPart] = useState(manager ? "manager" : "index");
  const isManager = sensor === "wazuh" && part === "manager";
  const host = sensor === "proxmox-host";
  const ids = sensor === "suricata";
  const kind = host ? "pve" : ids ? "ids" : "index";
  const vmName = ids ? "Suricata" : "Wazuh indexer";
  useEffect(() => {
    document.getElementById("sensor-form")?.scrollIntoView({block:"start",behavior:"smooth"});
  }, [sensor]);
  const {report,error} = useSensorReport();
  const [ct, setCT] = useState("");
  const [vm, setVM] = useState("");
  const [url, setURL] = useState(location.origin);
  const [api, setApi] = useState("");
  const [mode, setMode] = useState("");
  const sample: Sample | undefined = isManager ? report?.wazuh && {At:report.wazuh.at, Error:report.wazuh.error} : report?.[kind];
  const refresh = (mode || (sample?.At ? "refresh" : "install")) === "refresh";
  const command = sensorCommand(kind,refresh,ct,vm,url);
  return <section id="sensor-form" className="card sp-setup" aria-label={"Set up "+title}>
    <div className="ms-form sp-form">
      <h3>Set up {title}</h3>
      <p className="muted small">{description}</p>
      {sensor==="wazuh" && <div className="ms-grid">
        <label className="ms-wide">Data source
          <select value={part} onChange={e=>setPart(e.target.value)}>
            <option value="index">Indexer · findings and alerts</option>
            <option value="manager">Manager · agent status</option>
          </select>
        </label>
      </div>}
      <p role="status">{error ? "Unable to check status. Check your session and retry." : !report ? "Checking status…" :
        <>{reading(sample)}{sample?.At && (isManager ? ' · HTTPS API' : ' · '+(sample.Transport || 'Transport pending'))}{sample?.Error && <> · {sample.Error}</>}{!sample?.At && " · SOCward has no measurement for this source. Follow the steps or check the existing helper."}</>}</p>
      {isManager ? <>
        <div className="ms-grid"><label className="ms-wide">Manager API URL
          <input type="url" placeholder="https://manager.example.net:55000" value={api} onChange={e=>setApi(e.target.value.trim())}/>
        </label></div>
        <p>Run inside the SOCward container as root after installing the server helper.</p>
        <CodeBlock code="/usr/local/sbin/socward-lab setup"/>
        {validOrigin(api) && api.startsWith("https://") ? <><p>Paste at the Wazuh API prompt</p><CodeBlock code={api}/></> :
          <p className="small muted">Enter an HTTPS origin with the API port. Enter credentials only in the terminal.</p>}
      </> : <>
        <div className="ms-grid">
          <label className="ms-wide">Action
            <select value={refresh?"refresh":"install"} onChange={e=>setMode(e.target.value)}>
              <option value="install">Install or reconnect · replace sender key</option>
              <option value="refresh">Update existing sender · keep key and settings</option>
            </select>
          </label>
          {!refresh && <label>SOCward CT ID<input placeholder="103" inputMode="numeric" value={ct} onChange={e=>setCT(e.target.value.trim())}/></label>}
          {!host && <label>{vmName} VM ID<input placeholder={ids?"101":"100"} inputMode="numeric" value={vm} onChange={e=>setVM(e.target.value.trim())}/></label>}
          {!refresh && <label className="ms-wide">SOCward receiver URL<input type="url" placeholder="http://192.0.2.30:8080" value={url} onChange={e=>setURL(e.target.value.trim())}/></label>}
        </div>
        <p className="small">{refresh?"Updates the code and migrates rackward-metrics while keeping the receiver and key.":"Installing replaces this sender’s key. Choose Update for an existing connection."} Run the verified block as root in Proxmox Shell.</p>
        {command ? <CodeBlock code={command}/> : <p className="muted small">Use numeric IDs (100 or higher){!refresh && " and a reachable receiver URL without a path or trailing slash"}.{!host && !refresh && " Use different IDs for the container and VM."}</p>}
      </>}
      <p className="small muted">These fields prepare terminal instructions. Status updates every 30 seconds.</p>
      <div><button type="button" onClick={onCancel}>Back to integrations</button></div>
    </div>
    <aside className="sp-guide" aria-label={"How to set up "+title}>
      <h4><Icon name="book" size={16}/> How to set up {title}</h4>
      {sensor==="wazuh" && <p className="small">Choose Manager for agents or Indexer for security events. Set up both separately for full coverage.</p>}
      {isManager ? <>
        <h5>You need</h5>
        <p className="small">A manager API reader with agent:read, a trusted TLS hostname and the public CA certificate if private.</p>
        <ol className="sp-steps small">
          <li>Enter the SOCward container. If the helper is missing, follow the <a href="https://github.com/a22tech/SOCward/blob/main/LAB.md#server-helper" target="_blank" rel="noreferrer">server helper instructions</a> and run <code>bash lab-install.sh</code> from the verified deploy directory.</li>
          <li>Run setup. Press Enter to skip the GitHub token. Supply the HTTPS API URL, username, password and absolute CA path. Leave the CA blank only for system trust.</li>
          <li>Check the timer and recent logs inside the container.<CodeBlock code={"systemctl is-active socward-sensor.timer\njournalctl -u socward-sensor.service -n 15 --no-pager"}/></li>
        </ol>
      </> : <>
        <h5>You need</h5>
        <p className="small">Root access on the Proxmox node running {host?"the SOCward container":"both the SOCward container and the "+vmName+" VM"}. Confirm IDs with <code>pct list</code>{!host && <> and <code>qm list</code></>}. Use the SOCward web address, not the Proxmox API.</p>
        <h5>Steps</h5>
        <ol className="sp-steps small">
          <li>{host?"On the Proxmox host":"Inside the "+vmName+" VM"}, check prerequisites. {!host && "Enable QEMU Guest Agent in VM Options first. On Debian or Ubuntu use sudo if needed."}
            <CodeBlock code={host?"apt-get update && apt-get install -y python3-cryptography curl ca-certificates":"sudo apt-get update && sudo apt-get install -y qemu-guest-agent python3-cryptography curl ca-certificates && sudo systemctl start qemu-guest-agent"}/>
            {command && !refresh && (url.startsWith("https://") ? <p>For native HTTPS the installer reads the public root from the SOCward container. Allow TCP 443 from this sender.</p> : <CodeBlock code={"curl -fsS "+url+"/healthz"}/>)}
            {ids && "Check that Suricata writes EVE and stats logs under /var/log/suricata."}
          </li>
          <li>In Proxmox Shell run the generated block. Check for a matching checksum and {refresh?"an update confirmation":host?"Host sensor installed":"Configured "+kind+" and timer active"}.</li>
          {kind==="index" && !refresh && <li>For first-time credentials only, run on the indexer VM. Supply its TLS hostname without port, CA file and a restricted findings and alerts reader.<CodeBlock code="sudo /usr/local/sbin/socward-metrics setup"/></li>}
          <li>On the {host?"host":vmName+" VM"}, allow two cycles and check for <code>{kind} sample delivered https</code> when using HTTPS. The first encrypted sample can still use HTTP while the sender verifies the certificate. Keep the original port reachable until HTTPS is confirmed.<CodeBlock code={(host?"":"sudo ")+"journalctl -u socward-metrics.service -n 15 --no-pager"}/></li>
        </ol>
        <h5>If it doesn't work</h5>
        <p className="small">Check the timer, receiver address, network and TLS. If the receiver lost its key after a rebuild, use Install or reconnect once. A stale sample means reporting stopped or was delayed.</p>
      </>}
      <a href={"https://github.com/a22tech/SOCward/blob/main/LAB.md#"+(isManager?"server-helper":host?"proxmox-host-sensor":"vm-sensors")} target="_blank" rel="noreferrer">Full instructions and permissions ↗</a>
    </aside>
  </section>;
}

function useSensorReport() {
  const [report, setReport] = useState<Report>();
  const [error, setError] = useState(false);
  useEffect(() => {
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
  }, []);
  return {report,error};
}

const channels = [
  ["pve", "Proxmox host", "proxmox-host"],
  ["ids", "Suricata", "suricata"],
  ["index", "Wazuh indexer", "wazuh"],
  ["wazuh", "Wazuh manager", "wazuh-manager"],
] as const;

export function SensorSources() {
  const {report,error} = useSensorReport();
  return <div style={{marginTop:18}}>
    <h4 style={{marginBottom:4}}>Sensors and data collection</h4>
    <p className="small muted">Check the last connection or open a guide to set up or update a sender. Refreshes every 30 seconds.</p>
    <div style={{overflowX:"auto"}}>
      <table className="tbl" aria-label="Sensor connections">
        <thead><tr><th>Sensor</th><th>Connection</th><th>Last sample</th><th>Manage</th></tr></thead>
        <tbody>{channels.map(([id,name,route]) => {
          const manager = id === "wazuh";
          const sample: Sample | undefined = manager ? report?.wazuh && {At:report.wazuh.at,Error:report.wazuh.error} : report?.[id];
          const at = sample?.At;
          const state = error ? "Unavailable" : !report ? "Checking…" : !at ? "No sample" : sample?.Error ? "Check sensor" :
            Date.now()/1000-at>180 ? "Stale" : "Reporting";
          const protocol = manager ? "HTTPS API" : sample?.Transport;
          return <tr key={id}>
            <td><strong>{name}</strong></td>
            <td>{!at || error ? "—" : <span className="pill">{protocol || "Awaiting next sample"}</span>}</td>
            <td><span style={{color:state==="Reporting"?"#38b89f":undefined}}>{state}</span>
              {!!at && !error && <span className="muted small"> · {new Date(at*1000).toLocaleTimeString()}</span>}</td>
            <td><a href={"#/sources/"+route} aria-label={"Manage "+name}>{!report || error ? "Manage" : !at ? "Set up" : manager ? "Manage" : "Update sender"} →</a></td>
          </tr>;
        })}</tbody>
      </table>
    </div>
  </div>;
}
