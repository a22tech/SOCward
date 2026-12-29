import {useEffect, useMemo, useRef, useState} from "react";
import {dnsTitle} from "./notices";
import {sectionLink} from "./sections";
import {local} from "./SOCInsights";
import type {Snapshot} from "./SOCPage";
import "./dns-history.css";

type Row = NonNullable<Snapshot["dnsAudit"]>[number];
const columns = ["Time", "User", "Domain", "Status"] as const;
type Column = typeof columns[number];
type Sort = {column: Column; descending: boolean};

function status(row: Row) {
  return dnsTitle(row, false);
}

function order(rows: readonly Row[], {column, descending}: Sort) {
  const direction = descending ? -1 : 1;
  return [...rows].sort((a,b) => {
    if (column === "Time") {
      const first = Date.parse(a.At), second = Date.parse(b.At);
      if (!Number.isFinite(first) || !Number.isFinite(second))
        return Number.isFinite(first) ? -1 : Number.isFinite(second) ? 1 : 0;
      return direction * (first - second);
    }
    const first = column === "Status" ? status(a) : a[column];
    const second = column === "Status" ? status(b) : b[column];
    return direction * first.localeCompare(second, "en", {numeric:true, sensitivity:"base"});
  });
}

export function DNSHistory({s, focused}: {s:Snapshot; focused:boolean}) {
  const [sort, setSort] = useState<Sort>({column:"Time", descending:true});
  const rows = useMemo(() => order(s.dnsAudit ?? [], sort), [s.dnsAudit, sort]);
  const heading = useRef<HTMLHeadingElement>(null);
  const Title = focused ? "h2" : "h3";
  useEffect(() => {
    if (focused) heading.current?.focus({preventScroll:true});
  }, [focused]);

  return <div className="dns-history">
    <div className="dns-heading">
      <Title ref={heading} id="dns-heading" tabIndex={-1}>Recent DNS changes</Title>
      {focused && <a href={sectionLink("DNS controls")}>← Back to DNS controls</a>}
    </div>
    {s.dnsAuditError && <p role="alert">DNS audit history unavailable.</p>}
    {!s.dnsAuditError && !rows.length && <p>No recorded DNS changes.</p>}
    {rows.length > 0 && <table aria-labelledby="dns-heading">
      <thead><tr>{columns.map(column => {
        const active = sort.column === column;
        return <th key={column} scope="col" aria-sort={active ? sort.descending ? "descending" : "ascending" : undefined}>
          <button type="button" onClick={() => setSort({column, descending: active ? !sort.descending : column === "Time"})}>
            {column}<span aria-hidden="true">{active ? sort.descending ? "↓" : "↑" : "↕"}</span>
          </button>
        </th>;
      })}</tr></thead>
      <tbody>{rows.map((row,i) => <tr key={row.At + "/" + i}>
        <td data-field="Time"><time dateTime={row.At}>{local(row.At)}</time></td>
        <td data-field="User">{row.User}</td>
        <td data-field="Domain"><div className="dns-domain">
          <strong>{row.Domain}</strong>
          <span className="dns-operation" data-operation={row.Operation}>{row.Operation}</span>
        </div></td>
        <td data-field="Status">{status(row)}</td>
      </tr>)}</tbody>
    </table>}
  </div>;
}
