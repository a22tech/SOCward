# SOCward v3.6.0 review

The baseline is 2ebf1f2. Each row describes the implementation and what to verify on a release candidate. Review the release checklist before installing.

| Finding | Change | Verification |
|---|---|---|
| C01 | Save a recoverable Home version, serialize Home writes and attempt restoration on errors using a separate deadline. Refuse an incomplete info strip replacement. | Exercise a failing write, restore and recovery errors on a disposable database. |
| H01, H04, H09 | One fixed-window request for up to 1,000 queries, with ID checks and partial-coverage warnings. | DNS collector and dnsSample tests. Compare counts against an active Pi-hole v6 source. |
| H02, H03 | Check timestamps before selection and include query, TLS name, ports, protocol and action in event identity. | Sensor and recent incident tests. Refresh the Suricata sender. |
| H05, M01 | Decode rows independently, validate nested objects and count rejected rows. | DNS collector and dnsSample tests. |
| H06, M12 | Check sizes before reading. Invalidate preview and conflict selections when inputs change. | Upload an oversized file. Change a variable and verify Import stays disabled until preview. |
| H07 | Reject duplicate keys and additional documents. | Home import tests. |
| H08 | Pause the score on unavailable Suricata or stale listed disks. Show coverage. | Dashboard model tests. Check stale readings in the UI. |
| M02, M03 | Use the latest supplied sample at each timestamp. Show single readings. | Dashboard model tests and a one-point history. |
| M04 | Cache search text and construct matching query rows on expansion. | Filter a busy sample and open evidence. |
| M05, M06 | Separate topology preferences, selection and Wi-Fi geometry helpers. Index node lookups. | Topology model tests and drag, fold, undo and keyboard checks. The page still owns interactions. |
| M07, M08 | Distinguish source fetch failures, missing sources and empty lists. Require explicit selection for an invalid link. | Test an unavailable resolver and a failing source list. |
| M09, M10, M11 | Freeze DNS bins, expose interval counts as tables, use opaque severity labels. | Keyboard, light and dark themes, narrow viewport and zoom checks. |
| M13 | Scope rule settings to browser origin and current user. Anonymous sessions use memory. | Check two users on one browser. Reapply previous exclusions. |
| M14 | Document network requirements and the standalone demo. | Fresh builds need registries or populated caches. |
| M15 | Move the optional release lookup and cache to SOCward. | Feed tests. The package updater remains independent. |
| M16 | Add Home import, Home API and feed tests to Linux packaging. | Check the package job. The selected suites do not cover the entire repository. |
| L01, L05 | Replace touch with Node, add strict TypeScript and source hygiene commands. | npm run lint and npm run build. A full React Hooks lint suite remains separate. |
| L02, L03, L04 | Align version and download pins, add demo detections, rename frontend package and import text. | Check release metadata, preview the HTML offline and verify the sensor digest. The installed screenshots retain their original version labels. |

## Boundaries

Home recovery compensates for reported failures. The individual writes do not share one database transaction. A process or machine failure may require manual recovery from Home history. Avoid concurrent edits from external tools. A missing inventory item cannot be inferred from an empty list. Health coverage refers to the current inventory, and unconfigured Suricata appears as unavailable. Sampled views have no archival guarantee.
