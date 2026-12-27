// "Make this my start page": on every page worth opening SOCward on.
import { Icon } from "./Icons";
import { pageInfo, type NavPage } from "./pages";
import { useUI } from "./uiSettings";

export function StartPageButton({ page, className = "" }: { page: NavPage; className?: string }) {
  const ui = useUI();
  if (!pageInfo(page)?.start) return null;
  const on = ui.startPage === page;
  // The map is where SOCward opens when nothing else is chosen, so it can't be unchosen.
  const fixed = on && page === "map";
  return (
    <>
      <button
        type="button"
        className={`start-btn ${on ? "on" : ""} ${className}`}
        aria-pressed={on}
        onClick={() => !fixed && ui.setStartPage(on ? "map" : page)}
        title={
          fixed
            ? "SOCward opens on this page"
            : on
              ? "SOCward opens on this page. Click to open on the map instead."
              : "Open SOCward on this page from now on, in every browser"
        }
      >
        <Icon name={on ? "check" : "flag"} size={15} />
        <span>{on ? "Start page" : "Make this my start page"}</span>
      </button>
      {ui.error && (
        <span className="small bad" role="alert">
          {ui.error}
        </span>
      )}
    </>
  );
}
