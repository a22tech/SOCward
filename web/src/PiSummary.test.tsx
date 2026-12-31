import {renderToStaticMarkup} from "react-dom/server";
import {expect, it} from "vitest";
import {PiSummary} from "./PiSummary";

it("renders the serialized PiActivity summary, including Pi-hole JSON tags", () => {
  const html = renderToStaticMarkup(<PiSummary summary={{
    Queries: {Total: 10, Blocked: 2, percent_blocked: 20},
    Clients: {Active: 3},
    Gravity: {last_update: 123, domains_being_blocked: 456},
  }}/>);
  expect(html).toContain("<strong>20.0</strong>");
  expect(html).toContain("<strong>456</strong>");
  expect(html).not.toContain("unknown");
});

it("keeps the query log usable with missing, partial and zero statistics", () => {
  const render = (Queries: {Total:number;Blocked:number;percent_blocked?:number|null}) =>
    renderToStaticMarkup(<PiSummary summary={{Queries}}/>);
  expect(render({Total:454,Blocked:119})).toContain("<strong>26.2</strong>");
  expect(render({Total:0,Blocked:0,percent_blocked:null})).toContain("<strong>—</strong>");
  expect(render({Total:0,Blocked:0,percent_blocked:0})).toContain("<strong>0.0</strong>");
  expect(renderToStaticMarkup(<PiSummary summary={undefined}/>)).toContain("Summary unavailable");
});
