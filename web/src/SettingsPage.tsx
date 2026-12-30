// Settings (decision 0044): every page of the app with a tick to pin it to the
// sidebar, the page SOCward opens on, appearance, the port map export and the
// account.
import {useState,useEffect} from "react";
import { api, type Session, type UISettings } from "./api";
import { Icon } from "./Icons";
import { parentPages, pageInfo, fixedPage, groups, pages, type NavPage } from "./pages";
import { deviceExportFormats, portMapFormats } from "./PortMapExport";
import { href, type Route } from "./route";
import { PageBar, PageHeader } from "./Shell";
import { useTheme, type Theme } from "./theme";
import { uiSizes, useUISize } from "./uiSize";
import { useUI } from "./uiSettings";
import { ChangelogTab, useAbout, versionLabel } from "./AboutPage";
import { CodeBlock } from "./CopyButton";
import { LabUpdate } from "./LabUpdate";
import { ApiTokens } from "./ApiTokens";

const themes: { theme: Theme; label: string; icon: "auto" | "sun" | "moon" }[] = [
  { theme: "auto", label: "System", icon: "auto" },
  { theme: "light", label: "Light", icon: "sun" },
  { theme: "dark", label: "Dark", icon: "moon" },
];

export function SettingsPage({ session, onLoggedOut }: { session: Session; onLoggedOut: () => void }) {
  const [notes,setNotes]=useState(location.hash==="#/settings/changelog");
  useEffect(()=>{
    const sync=()=>setNotes(location.hash==="#/settings/changelog");
    window.addEventListener("hashchange",sync);
    return ()=>window.removeEventListener("hashchange",sync);
  },[]);
  const ui = useUI();
  const [theme, pickTheme] = useTheme();
  const [size, pickSize] = useUISize();
  const about = useAbout();
  const listed = pages.filter((p) => p.page !== "account" || session.mode === "password");

  return (
    <div className="page">
      <PageBar />
      <main className="page-body st">
        <PageHeader title="Settings" sub="Every page, what the sidebar shows, where SOCward opens, and exports." />
        <nav className="sw-related" aria-label="Settings views">
          <button aria-pressed={!notes} onClick={()=>{setNotes(false);history.replaceState(history.state,"","#/settings")}}>General</button>
          <button aria-pressed={notes} onClick={()=>{setNotes(true);history.replaceState(history.state,"","#/settings/changelog")}}>Changelog</button>
        </nav>
        {notes?<ChangelogTab open={tab=>{location.hash="#/soc?tab="+encodeURIComponent(tab)}}/>:<>
        {session.mode==="password"&&<><LabUpdate/><LocalHTTPS/></>}
        {ui.error && (
          <p className="error" role="alert">
            {ui.error}
          </p>
        )}

        <section className="card" aria-labelledby="st-pages">
          <div className="st-head">
            <div>
              <h3 id="st-pages">Pages</h3>
              <p className="muted small">
                Tick <b>In sidebar</b> to keep a page on the main menu. Everything else stays here. To change the order, drag the tabs
                in the sidebar, or press <b>Rearrange tabs</b> under them. The same sidebar and start page show in every browser.
              </p>
            </div>
            <button onClick={ui.resetPinned} disabled={!ui.customNav}>
              <Icon name="refresh" size={15} /> Reset the sidebar
            </button>
          </div>
          <label className="st-start">
            SOCward opens on
            <select value={ui.startPage} onChange={(e) => ui.setStartPage(e.target.value as NavPage)}>
              {pages
                .filter((p) => p.start)
                .map((p) => (
                  <option key={p.page} value={p.page}>
                    {p.label}
                  </option>
                ))}
            </select>
          </label>
          {groups.map((g) => (
            <div className="st-group" key={g}>
              <h4>{g}</h4>
              <ul className="st-list">
                {listed
                  .filter((p) => p.group === g)
                  .map((p) => (
                    <li key={p.page} className="st-row">
                      <a className="st-open" href={href({ page: p.page } as Route)}>
                        <span className="st-icon">
                          <Icon name={p.icon} />
                        </span>
                        <span className="st-text">
                          <strong>{p.label}</strong>
                          <span className="muted small">{p.about}</span>
                        </span>
                      </a>
                      {ui.startPage === p.page && <span className="badge st-badge">start page</span>}
                      {parentPages[p.page] ? <span className="muted small">Under {pageInfo(parentPages[p.page]!)?.label}</span> : p.page === fixedPage ? (
                        <span className="muted small">Always at the bottom of the sidebar</span>
                      ) : (
                        <label className="st-pin">
                          <input
                            type="checkbox"
                            checked={ui.pinned.includes(p.page)}
                            onChange={(e) => ui.setPinned(p.page, e.target.checked)}
                          />
                          <span>
                            In sidebar<span className="sr-only">: {p.label}</span>
                          </span>
                        </label>
                      )}
                    </li>
                  ))}
              </ul>
            </div>
          ))}
        </section>

        <section className="card" aria-labelledby="st-home">
          <h3 id="st-home">Home</h3>
          <label className="check">
            <input type="checkbox" checked={ui.ownIconFirst} onChange={(e) => ui.setOwnIconFirst(e.target.checked)} /> Show
            each app's own icon first
          </label>
          <p className="muted small">
            Cards use an icon you uploaded, then the icon bundled with SOCward for a recognised app, then the icon the app
            shows on its own page, then a letter. Tick this to put the app's own icon before the bundled one.
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={ui.internetWidgets}
              onChange={(e) => ui.setInternetWidgets(e.target.checked)}
            />{" "}
            Widgets that call internet services
          </label>
          <p className="muted small">
            Off: no widget request leaves your network, and these widgets can't be added. On: they can be added, and each one
            you add calls its service with the key you give it.
            {ui.internetServices.some((s) => s.source) &&
              " A widget that uses a source you set up, which already calls the service, works either way."}
          </p>
          {ui.internetServices.length > 0 && (
            <ul className="st-calls muted small" aria-label="Services these widgets would call">
              {ui.internetServices.map((s) => (
                <li key={s.slug}>
                  <strong>{s.name}</strong>: {s.calls.join(", ")}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card" aria-labelledby="st-export">
          <h3 id="st-export">Export the port map</h3>
          <p className="muted small">
            What is plugged in where, where every cable goes and how many there are: speeds, cable types and colors, patch panels,
            wall jacks, VLANs, PoE and free ports. For one device, use the export button on its page.
          </p>
          <div className="st-exports">
            {portMapFormats.map((f) => (
              <a key={f.format} className="st-export" href={api.portMapURL(f.format)} download>
                <Icon name={f.icon} size={20} />
                <span>
                  <strong>{f.title}</strong>
                  <span className="muted small">{f.about}</span>
                </span>
                <Icon name="download" size={16} />
              </a>
            ))}
          </div>
        </section>

        <section className="card" aria-labelledby="st-inventory">
          <h3 id="st-inventory">Export the device inventory</h3>
          <p className="muted small">
            One row per device: kind, vendor and model, serial, addresses, MACs, where it is (rack and U, floor, the switch
            port it's plugged into, its host) and its sources and status. A <code>read</code> token can fetch it too:{" "}
            <code>/api/devices.csv</code>, <code>/api/devices.md</code>.
          </p>
          <div className="st-exports">
            {deviceExportFormats.map((f) => (
              <a key={f.format} className="st-export" href={api.deviceExportURL(f.format)} download>
                <Icon name={f.icon} size={20} />
                <span>
                  <strong>{f.title}</strong>
                  <span className="muted small">{f.about}</span>
                </span>
                <Icon name="download" size={16} />
              </a>
            ))}
          </div>
        </section>

        <ApiTokens />

        <div className="st-cols">
          <section className="card" aria-labelledby="st-look">
            <h3 id="st-look">Appearance</h3>
            <div className="seg" role="group" aria-label="Theme">
              {themes.map((t) => (
                <button key={t.theme} aria-pressed={theme === t.theme} onClick={() => pickTheme(t.theme)}>
                  <Icon name={t.icon} size={15} /> {t.label}
                </button>
              ))}
            </div>
            <h4 id="st-size">UI size</h4>
            <div className="seg" role="group" aria-labelledby="st-size">
              {uiSizes.map((z) => (
                <button key={z} aria-pressed={size === z} onClick={() => pickSize(z)}>
                  {z === "auto" ? "Auto" : `${z} %`}
                </button>
              ))}
            </div>
            <p className="muted small">
              Auto draws a very large screen about as a 1440p one: bigger on 4K, the same on 1080p, 1440p and phones. Both
              are kept in this browser.
            </p>
          </section>

          <section className="card" aria-labelledby="st-system">
            <h3 id="st-system">Account and system</h3>
            <ul className="st-links">
              {session.mode === "password" ? (
                <li>
                  <a href={href({ page: "account" })}>Password and recovery code</a>
                  <span className="muted small"> logged in as {session.user}</span>
                </li>
              ) : (
                <li className="muted small">
                  {session.mode === "proxy"
                    ? "Your reverse proxy handles the login."
                    : "This server has no login (server.auth is none)."}
                </li>
              )}
              <li>
                <a href={href({ page: "sources" })}>Integrations</a>
                <span className="muted small"> where the lab is read from</span>
              </li>
              <li>
                <a href={href({ page: "about" })}>About SOCward</a>
                {about && <span className="muted small"> {versionLabel(about.version)}</span>}
              </li>
            </ul>
            {session.mode === "password" && (
              <button onClick={() => api.logout().finally(onLoggedOut)}>
                <Icon name="logout" size={15} /> Log out
              </button>
            )}
          </section>
        </div>
        </>}
      </main>
    </div>
  );
}

function LocalHTTPS() {
  const [status, setStatus] = useState<UISettings["https"]>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = () => api.settings().then(s => {
      if (active) setStatus(s.https);
    }).catch(() => { if (active) setError("Could not check HTTPS. Reload Settings."); });
    void refresh();
    const id = window.setInterval(refresh, status?.state === "pending" ? 5000 : 30000);
    return () => { active = false; window.clearInterval(id); };
  }, [status?.state]);
  async function change(action: "prepare" | "confirm" | "restrict") {
    setBusy(true);
    setError("");
    try {
      await api.changeHTTPS(action);
      if (action === "confirm") {
        window.location.reload();
        return;
      }
      setStatus((await api.settings()).https);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not change HTTPS.");
    } finally { setBusy(false); }
  }
  if (!status || (status.state === "off" && location.protocol === "https:")) {
    return error ? <p role="alert" className="error">{error}</p> : null;
  }
  return <section className="card" aria-labelledby="st-https">
    <div className="st-head"><div>
      <h3 id="st-https">Security · HTTPS</h3>
      {status.state === "off" ? <>
        <label><input type="checkbox" checked={false} disabled={busy} onChange={() => void change("prepare")} /> Enable HTTPS</label>
        <p className="muted small">Open SOCward by its private IPv4 address. Try a local certificate on port 443 for five minutes. HTTP stays available until you confirm.</p>
      </> : <>
        <p><a href={status.url + "/#/settings"}>{status.url}</a> · {status.state === "on" ? "HTTPS enabled" : "Waiting for confirmation"}</p>
        {status.state === "pending" && (location.origin === status.url ?
          <><p>Keep this address and redirect HTTP visits here? All browsers will need to sign in again.</p>
          <button className="primary" disabled={busy} onClick={() => void change("confirm")}>Keep HTTPS</button></> :
          <p>Verify the local certificate, then open the link above and select Keep HTTPS within five minutes. Otherwise HTTP stays unchanged.</p>)}
        {status.state === "on" && <>
          <label><input type="checkbox" checked={!!status.local_only}
            disabled={busy || status.local_only || !!status.blockers?.length || location.origin!==status.url}
            onChange={() => { if (window.confirm("Stop external HTTP and redirects? Use HTTPS bookmarks. Restoring external HTTP requires server console access.")) void change("restrict"); }} /> Disable external HTTP access</label>
          <p className="muted small">{status.local_only ? "HTTP is limited to this server. The local health check remains available." :
            status.blockers?.length ? "Waiting for recent HTTPS deliveries from "+status.blockers.join(", ")+". Keep the original port open." :
            "This also stops HTTP redirects. Update bookmarks and API clients first. The local health check stays available."}</p>
          <p><a href="#/sources">Check connections and update senders →</a></p>
        </>}
        <details><summary>Certificate and sensors</summary>
          <p>Browsers may warn until you trust the public root. Verify the file on the server before importing it. Never share the private PEM file.</p>
          {status.public_root && <a download="root.crt" href={"data:application/x-x509-ca-cert;charset=utf-8," + encodeURIComponent(status.public_root)}>Download public root.crt</a>}
          <p>Before trusting this download, compare its SHA-256 with the output of this command in the server console.</p>
          <code style={{overflowWrap:"anywhere"}}>sha256sum /var/lib/socward/local-https/root.crt</code>
          <p>root.crt · SHA-256</p><code style={{overflowWrap:"anywhere"}}>{status.fingerprint}</code>
          <p>Older senders keep posting encrypted samples on the original port. Refresh each sender using the lab guide before restricting that port.</p>
        </details>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      {error.includes("CAP_NET_BIND_SERVICE") && <>
        <h4>Allow SOCward to use port 443</h4>
        <p>For the standard systemd installation, run this once as root inside the SOCward container or server. This restarts SOCward. Reload Settings and try again.</p>
        <CodeBlock code={`install -d /etc/systemd/system/socward.service.d &&
printf '%s\\n' '[Service]' 'AmbientCapabilities=CAP_NET_RAW CAP_NET_BIND_SERVICE' 'CapabilityBoundingSet=CAP_NET_RAW CAP_NET_BIND_SERVICE' > /etc/systemd/system/socward.service.d/https.conf &&
systemctl daemon-reload && systemctl restart socward && systemctl is-active socward`}/>
      </>}
    </div></div>
  </section>;
}
