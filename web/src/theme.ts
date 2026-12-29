// Light, dark or the system's: kept in this browser.
import { useState } from "react";

export type Theme = "auto" | "light" | "dark";

function saved(): Theme {
  try {
    const t = localStorage.getItem("rackward.theme");
    return t === "light" || t === "dark" ? t : "auto";
  } catch {
    return "auto";
  }
}

// Keep the saved choice as "auto" while exposing the resolved palette to CSS.
// A manual selection takes precedence over subsequent system changes.
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
let choice = saved();
function apply(t: Theme) {
  choice = t;
  document.documentElement.dataset.theme = t === "auto"
    ? (systemDark.matches ? "dark" : "light")
    : t;
}
systemDark.addEventListener("change", () => {
  if (choice === "auto") apply(choice);
});
apply(choice);

export function useTheme(): [Theme, (t: Theme) => void] {
  const [theme, setTheme] = useState(saved);
  const pick = (t: Theme) => {
    setTheme(t);
    apply(t);
    try {
      localStorage.setItem("rackward.theme", t);
    } catch {
      /* storage blocked: the setting lasts for this page only */
    }
  };
  return [theme, pick];
}
