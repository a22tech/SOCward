# SOCward · Installed interface review

[Application code](https://github.com/a22tech/SOCward/compare/146025fcc5f3e55f0e4f6f0131f2ad407313bb73...f911521d5b07b5e2be44830fd8859220faf6fd31) · [Browser checks and full-size PNGs](https://github.com/a22tech/SOCward/actions/runs/52518019238) · [Linux build](https://github.com/a22tech/SOCward/actions/runs/52518019320)

Chrome loaded the web assets embedded in the Linux executable. Each run used a new local database and synthetic monitoring data. No production credentials, device lists or screenshots were used. The screenshots below are JPEG previews. Click one to inspect it at full size.

## Dashboard

The background extends beyond the centered content. The sidebar has a violet outline on the active page. Search and start-page controls live in the header on desktop. Priority signals expand to show individual observations.

![Dashboard on the review branch](dashboard.jpg)

<details>
<summary>Compare with v3.0 on the same display</summary>

![Unmodified v3.0 Dashboard with System set to dark](dashboard-v3.jpg)

</details>

## Command center

The 12 readings now sit together. Expand SOC health to see how the score is calculated. The sensor cards link directly to Security. The alert delivery settings, launch shortcuts and investigation queue remain available below.

![Command center on the review branch](soc.jpg)

<details>
<summary>Compare with v3.0 on the same display</summary>

![Unmodified v3.0 Command center with System set to dark](soc-v3.jpg)

</details>

## More screens

[Edit mode](edit.jpg) · [Settings](settings.jpg) · [Health](health.jpg) · [Security](security.jpg) · [Light theme](light.jpg) · [Mobile](phone.jpg)

## What to compare

Both desktop comparisons use a 1908 × 912 viewport with System following a dark OS. In v3.0, System skipped the dark-theme overrides. Choosing Dark applied the gradient only to a centered column. Both paths now put the gradient on the full application window. A custom wallpaper still takes precedence.

The new sample includes additional network and sensor counters. This fresh installation has no saved application tiles, no completed setup tasks and no monitoring history outside the sample. Sidebar order, visible pages, timestamps and readings will reflect each installation. The public HTML tour uses its own example lab.

## Review checklist

- Check the gradient at both edges of a wide window and the outline around the active sidebar item.
- Compare the Dashboard with Command center. Running guests and priority signals should agree when sampled at the same time.
- Check the labels in Edit mode and the separation between temperature and load in Health.
- Compare Light with System on a dark desktop. The map keeps its own full-screen workspace.

The browser test checks the background and sidebar styles, the summary count, missing disk data, chart peak selection and arrow-key navigation. It also checks for horizontal overflow on the desktop pages and the mobile Dashboard. The map check only verifies that the page opens without the new header. It uses an empty inventory.

This branch is for review. It does not update existing installations.
