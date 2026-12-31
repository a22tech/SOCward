import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Check source hygiene without adding a network dependency during the build.
for (const name of readdirSync("src", { recursive: true })) {
  if (!/\.(tsx?|css)$/.test(name)) continue;
  const path = join("src", name);
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  for (const [i, line] of lines.entries()) {
    // Markdown templates include a deliberate space after each empty list marker.
    if (name === "noteTemplates.ts" && /^(?:- (?:\[ \] )?|[0-9]+\. )$/.test(line)) continue;
    if (/^(<{7}|={7}|>{7})( |$)/.test(line) || /[ \t]+$/.test(line)) {
      console.error(path + ":" + (i + 1) + " unresolved merge marker or trailing whitespace");
      process.exitCode = 1;
    }
  }
}
