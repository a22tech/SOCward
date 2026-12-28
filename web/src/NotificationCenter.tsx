import { useEffect, useRef, useState } from "react";
import { Icon } from "./Icons";
import { notices, type Inbox } from "./notices";
import "./notifications.css";

function readMarkers(key: string): string[] {
  try {
    const ids: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(ids)) return ids.filter(id => typeof id === "string").slice(-300);
  } catch { /* Storage is optional. */ }
  return [];
}

export function NotificationCenter({ user, mobile = false }: { user: string; mobile?: boolean }) {
  const key = "socward:notifications:" + user;
  const dialog = useRef<HTMLDialogElement>(null);
  const [read, setRead] = useState(() => new Set(readMarkers(key)));
  const [unreadOnly, filter] = useState(false);
  const [data, setData] = useState<Inbox>();
  const [failed, setFailed] = useState(false);
  const [refresh, reload] = useState(0);

  useEffect(() => {
    let current: AbortController | undefined;
    async function load() {
      if (document.hidden) return;
      current?.abort();
      const request = new AbortController();
      current = request;
      try {
        const res = await fetch("/api/soc/status?notifications=1", { cache: "no-store", signal: request.signal });
        if (!res.ok) throw Error();
        const body: Inbox = await res.json();
        if (!request.signal.aborted) { setData(body); setFailed(false); }
      } catch {
        if (!request.signal.aborted) setFailed(true);
      }
    }
    function sync(e: StorageEvent) {
      if (e.key === key) setRead(new Set(readMarkers(key)));
    }
    void load();
    const timer = setInterval(load, 60000);
    window.addEventListener("storage", sync);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("socward:dns-change", load);
    return () => {
      current?.abort();
      clearInterval(timer);
      window.removeEventListener("storage", sync);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener("socward:dns-change", load);
    };
  }, [key, refresh]);

  const items = notices(data ?? {});
  const unread = items.filter(item => !read.has(item.id));
  const rows = unreadOnly ? unread : items;
  function mark(ids: string[]) {
    const next = new Set([...new Set([...read, ...ids])].slice(-300));
    setRead(next);
    try { localStorage.setItem(key, JSON.stringify([...next])); } catch { /* In-memory only. */ }
  }

  return <>
    <button className={mobile ? "icon-btn ghost nc-bell" : "side-link nc-bell"}
      title="Notification center" aria-label={`Notifications, ${unread.length} unread`} aria-haspopup="dialog"
      onClick={() => { dialog.current?.showModal(); reload(n => n+1); }}>
      <Icon name="alerts" />
      {!mobile && <span className="side-label">Notifications</span>}
      {unread.length > 0 && <span className="nc-count">{unread.length}</span>}
    </button>
    <dialog ref={dialog} className="nc-panel" aria-label="Notification center"
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close(); }}>
      <div>
        <div className="nc-line">
          <h2>Notifications</h2>
          <button className="icon-btn ghost" aria-label="Close notifications" onClick={() => dialog.current?.close()}><Icon name="close"/></button>
        </div>
        <div className="nc-line">
          <button aria-pressed={unreadOnly} onClick={() => filter(!unreadOnly)}>{unreadOnly ? "Show all" : `Unread (${unread.length})`}</button>
          <button disabled={!unread.length} onClick={() => mark(unread.map(n => n.id))}>Mark all as read</button>
        </div>
        {failed ? <p role="status">Refresh failed. Notifications may be out of date.</p> :
          data?.partial && <p role="status">Some monitoring history is unavailable or stale.</p>}
        <div className="nc-list">
          {!rows.length && !failed && <p>{!data ? "Loading…" : unreadOnly ? "All caught up." : "No recent notifications."}</p>}
          {rows.map(n => <a href={n.href} key={n.id} data-unread={!read.has(n.id)}
            onClick={() => { mark([n.id]); dialog.current?.close(); }}>
            <small>{n.category} · {new Date(n.at).toLocaleString()}</small>
            <span>{n.title}</span>
          </a>)}
        </div>
        <small>Latest 100 events · Read status is saved in this browser.</small>
      </div>
    </dialog>
  </>;
}
