// JSON keys are the ones emitted by Go, including Pi-hole's explicit JSON tags.
export type ResolverSummary = {
  Queries?: { Total?: number; Blocked?: number; percent_blocked?: number | null };
  Clients?: { Active?: number };
  Gravity?: { last_update?: number; domains_being_blocked?: number };
};

export function PiSummary({summary}: {summary: ResolverSummary | undefined}) {
  if (!summary?.Queries) return <p>Summary unavailable</p>;
  const {Total, Blocked, percent_blocked} = summary.Queries;
  const percent = typeof percent_blocked === "number" && Number.isFinite(percent_blocked)
    ? percent_blocked
    : typeof Total === "number" && Total > 0 && typeof Blocked === "number"
      ? 100 * Blocked / Total
      : undefined;
  const updated = summary.Gravity?.last_update;
  const fields = [
    ["Queries", Total],
    ["Blocked", Blocked],
    ["Blocked %", percent?.toFixed(1)],
    ["Active clients", summary.Clients?.Active],
    ["Gravity", summary.Gravity?.domains_being_blocked],
  ] as const;
  return <>
    <div className="pi-grid">
      {fields.map(([key, value]) => (
        <div key={key}><small>{key}</small><strong>{value?.toLocaleString() ?? "—"}</strong></div>
      ))}
    </div>
    <small>Pi-hole summary across all clients · Gravity updated {updated ? new Date(updated*1000).toLocaleString() : "unknown"}</small>
  </>;
}
