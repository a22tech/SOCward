// About (M19, decision 0034): SOCward's own version, commit, build date and
// database schema; the opt-in check for a newer release; how to upgrade and
// roll back; the release notes the binary carries. Also the "What's new"
// panel shown once after an upgrade, and the shared about data the sidebar
// reads its version line from.
import { Fragment, useCallback, useEffect, useState, type ReactNode } from "react";
import { api, type AboutReport, type ChangelogSection } from "./api";
import { Modal } from "./ManualTools";
import { PageBar, PageHeader } from "./Shell";
import { timeAgo } from "./time";
import { UpdateSteps } from "./UpdateNotice";

// The project's chat: questions, problems and ideas. Only a link; SOCward sends nothing there.
const CHAT_URL = "https://github.com/a22tech/SOCward/issues";

// One fetch shared by the sidebar, the What's new panel and the page.
let cached: Promise<AboutReport> | null = null;
const listeners = new Set<(a: AboutReport) => void>();

export function refreshAbout(): Promise<AboutReport> {
  cached = api.about();
  cached.then((a) => listeners.forEach((f) => f(a))).catch(() => (cached = null));
  return cached;
}

export function useAbout(): AboutReport | null {
  const [a, setA] = useState<AboutReport | null>(null);
  useEffect(() => {
    listeners.add(setA);
    (cached ?? refreshAbout()).then(setA).catch(() => undefined);
    return () => {
      listeners.delete(setA);
    };
  }, []);
  return a;
}

/** "v1.2.0" for a release, the short build string otherwise. */
export function versionLabel(v: string): string {
  return /^v?\d+(?:\.\d+){0,2}$/.test(v) ? (v.startsWith("v") ? v : `v${v}`) : v;
}

// A small Markdown subset for the changelog: ### headings, - lists, `code`,
// [links](url), paragraphs. Text only: React escapes it. A link to a file in
// the repository (docs/…) shows as its text: there's nothing here to open.
function inline(s: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] !== undefined) out.push(<code key={m.index}>{m[1]}</code>);
    else if (m[2] !== undefined && !/^https?:\/\//i.test(m[3]!)) out.push(m[2]);
    else if (m[2] !== undefined)
      out.push(
        <a key={m.index} href={m[3]} target="_blank" rel="noreferrer">
          {m[2]}
        </a>,
      );
    else out.push(<strong key={m.index}>{m[4]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join(" "))}</p>);
    if (list.length)
      blocks.push(
        <ul key={blocks.length}>
          {list.map((x, i) => (
            <li key={i}>{inline(x)}</li>
          ))}
        </ul>,
      );
    para = [];
    list = [];
  };
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    if (/^#{3,6}\s/.test(line)) {
      flush();
      blocks.push(<h4 key={blocks.length}>{inline(line.replace(/^#+\s*/, ""))}</h4>);
    } else if (/^\s*[-*]\s/.test(line)) {
      if (para.length) flush();
      list.push(line.replace(/^\s*[-*]\s/, ""));
    } else if (/^\s{2,}\S/.test(line) && list.length) {
      list[list.length - 1] += " " + line.trim(); // a list item's next line
    } else if (line.trim() === "") {
      flush();
    } else {
      if (list.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return <div className="md">{blocks}</div>;
}

function Sections({ sections }: { sections: ChangelogSection[] }) {
  return (
    <>
      {sections.map((s) => (
        <Fragment key={s.version || "unreleased"}>
          <h3 className="ab-rel">
            {s.version ? `v${s.version}` : "Not released yet"}
            {s.date && <span className="muted small"> · {s.date}</span>}
          </h3>
          <Markdown text={s.body} />
        </Fragment>
      ))}
    </>
  );
}

/** Shown once after an upgrade: the releases since the version seen last. */
export function WhatsNew() {
  const a = useAbout();
  const [closed, setClosed] = useState(false);
  const done = useCallback(() => {
    setClosed(true);
    api.aboutSeen().catch(() => undefined);
  }, []);
  // The update question comes first (UpdateNotice.tsx).
  if (!a?.whats_new || a.ask_releases || closed) return null;
  return (
    <Modal title={`What's new in SOCward ${versionLabel(a.whats_new.to)}`} onClose={done}>
      <p className="muted">Updated from {versionLabel(a.whats_new.from)}.</p>
      <div className="ab-whatsnew">
        <Sections sections={a.whats_new.sections} />
      </div>
      <div className="form-actions">
        <button className="primary" onClick={done}>
          Got it
        </button>
      </div>
    </Modal>
  );
}

export function AboutPage(_props: { onLoggedOut: () => void }) {
  const a = useAbout();
  const unreleased = a?.changelog.find((s) => !s.version);
  const released = a?.changelog.filter((s) => s.version) ?? [];

  return (
    <div className="page">
      <PageBar current="about" />
      <main className="page-body">
        <PageHeader
          title="About SOCward"
          sub={a && versionLabel(a.version)}
        />
        {a && (
          <>
            <section className="card ab-card">
              <h3>This installation</h3>
              <dl className="ab-facts">
                <dt>Version</dt>
                <dd className="mono">{a.version}</dd>
                <dt>Commit</dt>
                <dd className="mono">{a.commit}</dd>
                <dt>Built</dt>
                <dd>{a.date}</dd>
                <dt>Database schema</dt>
                <dd>{a.schema}</dd>
                {a.last_upgrade && (
                  <>
                    <dt>Last upgrade</dt>
                    <dd>
                      {timeAgo(a.last_upgrade.at)}: schema {a.last_upgrade.from_schema} → {a.last_upgrade.to_schema}
                      {a.last_upgrade.by && <span className="muted"> (by {versionLabel(a.last_upgrade.by)})</span>}. A copy of the
                      database from before it is kept for <code>rackward rollback</code>.
                    </dd>
                  </>
                )}
              </dl>
              {!a.release && (
                <p className="muted small">
                  This is a development build, not a release: there's no newer release to compare it with, and What's new isn't shown.
                </p>
              )}
            </section>

            <section className="card ab-card">
              <h3>How to update</h3>
              <p className="small">SOCward builds come from a22tech/SOCward on GitHub.</p>
              <div className="small">
                <UpdateSteps />
              </div>
            </section>

            <section className="card ab-card ab-chat">
              <div className="ab-chat-text">
                <h3>Project support</h3>
                <p className="small">
                  Ask a question, report a problem, or tell us what you'd like SOCward to do next. It helps to say
                  what gear you run, so we know which sources matter most.
                </p>
              </div>
              <a className="button primary" href={CHAT_URL} target="_blank" rel="noreferrer">
                Open GitHub issues
              </a>
            </section>


            <section className="card ab-card">
              <h3>Built with</h3><p>Derived from <a href="https://github.com/Bestbow35/rackward">Rackward</a>. <a href="https://github.com/a22tech/SOCward">SOCward source and AGPL license</a>.</p>
              <p className="small">
                Home's widgets are ported from{" "}
                <a href="https://github.com/gethomepage/homepage" target="_blank" rel="noreferrer">
                  Homepage
                </a>{" "}
                (GPL-3.0), rewritten in Go to only read. Its app icons come from{" "}
                <a href="https://github.com/homarr-labs/dashboard-icons" target="_blank" rel="noreferrer">
                  dashboard-icons
                </a>{" "}
                (Apache-2.0); the logos belong to their owners. Port layouts come from the NetBox devicetype-library (CC0).
                Every license is in THIRD_PARTY_NOTICES.txt, or run <code>rackward licenses</code>.
              </p>
            </section>

            <section className="card ab-card">
              <h3>Release notes</h3>
              {released.length > 0 && <Sections sections={released} />}
              {unreleased && released.length === 0 && (
                <>
                  <p className="muted small">No release has been made yet. This build carries:</p>
                  <Markdown text={unreleased.body} />
                </>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

export function ChangelogTab({open}:{open:(tab:string)=>void}){
 const report=useAbout();
 const [query,set]=useState("");
 const sections=report?.changelog.filter(x=>("v"+x.version+" "+x.date+" "+x.body).toLowerCase().includes(query.trim().toLowerCase()));
 return <section className="card op-panel"><h2>Changelog</h2>
 <div className="lab-tools"><input type="search" aria-label="Filter release notes" placeholder="Version, date or feature" value={query} onChange={e=>set(e.target.value)}/>
 <button onClick={()=>open("Documentation")}>Network timeline</button><a href="#/configs">Configuration history</a></div>
 {sections?.length?<Sections sections={sections}/>:<p>{report?"No matching releases.":"Release notes unavailable or loading."}</p>}</section>
}
