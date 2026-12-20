# Files startup directory

## Architecture decision

Source review baseline (upstream `main` on 20 December 2026): UI `eb926b78`, Core `0f885d67`, UserService `c9f3599a`, Gateway `21bf6583`. Latest releases at review were UI `v0.4.346`, Core `v0.4.174`, UserService `v0.4.48`, and Gateway `v0.4.52`. Searches for startup directory and Files default folder did not reveal an existing implementation before this branch.

[CasaOS-UI #455](https://github.com/ReCasaOS/CasaOS-UI/pull/455), which superseded [#423](https://github.com/ReCasaOS/CasaOS-UI/pull/423), deliberately moved widget placement and presentation into account custom storage. Its implementation saves via `users.getCustomStorage` and `users.setCustomStorage`, checks the API envelope, preserves other widget fields, and tests a second mount with no browser preference storage. Files follows the same contract. The scope is a new independent Files preference, so it belongs in its own account keys.

| Key | JSON value | When written |
| --- | --- | --- |
| `files_config` | `{"mode":"custom","directory":"/media/Pool"}`; mode is `default`, `custom`, or `last`, and directory is empty for default and last | Explicit user preference changes only |
| `files_last_directory` | `"/media/Pool"` (one absolute directory path) | Successful directory navigation in last mode, coalesced per panel |

The existing UserService `/v1/users/current/custom/:key` handlers use the authenticated user ID and the user's own directory, one JSON file per key. A missing key answers with an empty string. The Gateway already permits the authenticated custom storage routes, and Core already owns directory listing authorization via `fileaccess.Scope` and `fileroots` (ManagementRoots). No new route, table, privilege or migration is introduced. Widget layouts and desktop layouts, including #481, keep their own keys. The AppData-root drafts can change the physical backing directory independently; Files uses the existing logical paths available through the listing API.

`files_config` is read afresh before an explicit save and unknown fields of the object are retained. The response is checked before the UI commits the change. The automatic last-directory value has a dedicated scalar key; automatic writes cannot overwrite the user's selected mode or unrelated preferences. LocalStorage is used only by the existing signed-in identity check. The account preference is fetched on opening Files, independently of dashboard style or browser. Older backends implementing the custom storage contract can use these keys; older frontends ignore them. A refused account read falls back to the legacy directory.

The existing backend had a generic truncating custom-file writer and returned an empty value for all read errors. [UserService #32](https://github.com/ReCasaOS/CasaOS-UserService/pull/32) hardens this existing path: a unique temporary file, file sync, close, and atomic rename, preserving the original file until a complete replacement is ready. This is especially important for simultaneous browser usage. Separate keys prevent inter-feature conflicts. Same-key edits use last-completed-write semantics, since the current API has no compare-and-swap or server merge. The UI fresh read preserves unknown fields present at read time; simultaneous writers of the same future field would need a stronger contract. An older backend still has the original same-key concurrent-write and read-error limitations.

## Interaction

Open Files from Classic, New Dashboard, Desktop or its dedicated tab. Expand **Files startup directory** in the sidebar. Choose **Default directory**, **Choose a folder**, or **Last opened directory**. Current mode and selected/remembered path are shown. The existing folder picker lists only the root being visited. The user can choose permitted mount locations such as `/media/Pool` or `/media/AppData`, if available. On a phone the same section is in the existing Files sidebar drawer.

The explicit path of a link/open action takes precedence. A saved path is syntactically checked and listed through the normal server-authorized folder API. The actual listing is used to open it. If permission or availability prevents listing, Files tries its normal root and then the known management/granted roots. Failed preferred directories remain configured, so reconnecting a disk can restore the preference. The normal owner default and account first-folder behavior are retained for missing configuration. Refreshes, background file changes, startup fallback and failed listings do not record a new last folder.

Last-folder updates are coalesced for 500 ms, duplicate values are skipped and pending saves in one panel are serialized. A re-open waits for a pending write; on normal component closure it is flushed. A browser page-hide sends a small pending value with the existing authenticated keepalive pattern if no save is in flight. Hard termination or lost connectivity can still lose an unacknowledged visit. Across simultaneously active devices, the last completed write is the remembered location; there is no polling or cross-device navigation takeover. Other modes and unrelated resources remain independent.

## Verification

- 477 targeted UI tests in 34 files, including Files, desktop launch/window, dedicated tab, dashboard layout and widget-preservation tests. The new startup suite adds 18 tests (including six malformed-path cases); one new picker test checks lazy root access. Existing regression tests were updated for the intentional refresh semantics and picker API response envelope. Windows Node 22 requires `NODE_OPTIONS=--no-experimental-webstorage` for happy-dom in this checkout.
- Changed-file lint: zero errors, existing warnings; the final production build completed successfully (Vite: 59.98 seconds).
- UserService isolated Linux tests with generated APIs passed for atomic replacement, independent keys, current-account directory confinement and fresh-login account isolation, including the scalar last-directory round trip. Core `pkg/fileroots` and `pkg/fileaccess` tests also passed in a disposable Linux container.
- The screenshots are from the actual Files UI with the repository's synthetic mock server, saved custom path `/media/Backup`, and its `Archives` folder. A headless Chromium test also selected `/media/Backup/Archives` in the real picker, verified the mock server stored it, cleared LocalStorage, and restored the folder on reload. No production NAS was contacted.
- Independent reviews covered architecture (#455), security, performance, code quality, test coverage, UI/UX and backward compatibility. Findings included stale navigation responses, account changes, two-init ordering, fallback retention on background refresh, last-directory save ordering and the backend's torn writes. The implementation and targeted tests were revised in response.

## Remaining integration work

A complete browser-to-real-Gateway/Core/UserService test, true multi-device concurrent access, server process restart, physical removable storage, device/theme matrix (Aurora, Dusk, Daylight, High Contrast) remain to be verified. The backend deliberately retains last-completed-write semantics for same-key writes. Browser tab termination, network loss and an in-flight write during page close remain best-effort. The UserService atomic replace targets Linux; the Windows file-sharing probe could not run the concurrent rename test successfully. Draft publication is appropriate pending these integration checks.
