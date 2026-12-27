import { loadNewBuild, useNewBuild } from "./build";

import { Icon } from "./Icons";

/**
 * The top of every page: SOCward was updated while this page was open and
 * something typed here isn't saved, so it asks before loading the new version
 * (decision 0061); otherwise the release banner.
 */
export function TopBanner() {
  return useNewBuild() ? <NewBuildBar /> : null;
}

function NewBuildBar() {
  return (
    <aside className="up-banner" aria-label="SOCward was updated">
      <div className="up-line">
        <Icon name="update" />
        <p role="status">
          <strong>SOCward was updated.</strong> Save what you're typing, then reload to use the new version.
        </p>
        <button className="primary" onClick={loadNewBuild}>
          Reload
        </button>
      </div>
    </aside>
  );
}


export function ReleaseQuestion(){return null}
export function UpdateBanner(){return null}
export function UpdateSteps(){return <a href="#/settings">Settings → Update from GitHub</a>}
export const UPGRADE_COMMAND = "Use Settings → Update from GitHub";
