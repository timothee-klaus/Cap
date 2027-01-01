# Cap

A personal workspace to choose the next useful action, protect attention, and resume work after real-life interruptions. The interface is in French.

## Available now

- Daily dashboard: current or paused work first, next actions ordered by recent session activity, due tasks, and attention alerts. Project lists and sidebar shortcuts follow recent work instead of creation order.
- Projects: dedicated detail pages with linked tasks, task-based progress, invested time, blockers, and a journal of recorded sessions, interruptions, and completions. Category and status share the card header.
- Tasks: confirmed deletion (including linked work sessions), independent or project-linked, quick capture (`N`), filters, estimates, deadlines, concentration level, and offline suitability.
- Daily planning: a compact dashboard timeline and a dedicated Planning page for dated work blocks, breaks, leisure and independent commitments. Task deadlines stay separate. Slots can be edited, moved, reordered with drag-and-drop or mobile buttons, and replanned without losing interrupted history. Flexible tasks remain usable without reserving any slot.
- Calendar: month and agenda views for task deadlines, project deadlines and latest follow-up dates on paused/blocked tasks. Uses the full available width until a date is selected, then reveals an animated detail panel bounded by the calendar height. Includes filters, overdue items, keyboard date navigation and task capture on the selected date.
- A soft warning above two active development projects; academic and community projects are excluded from this limit.
- One running work session at a time, with start/pause/resume/finish, optional task completion, optional interruption notes, and follow-up dates. Pausing allows switching tasks without losing history. A saved return note appears as a dismissible notification when resuming.
- Configurable session check-ins (25 minutes by default) and reminders at the start of planned blocks. A Web Push backend (Vercel + Redis + QStash) can send notifications with Cap closed after server setup and device subscription. See [activation and verification](docs/push-notifications.md). In-app reminders work without permission and remain integrated into the current session card. Preferences and acknowledgements are account-scoped.
- Forgotten time can be reduced from the current session or its history. Corrections trim the latest worked segments, preserve pause gaps, pause a running session, and synchronize the corrected timestamps and an audit note to Sheets.
- Task details open before editing: context, latest resume note, past sessions, priority, deadline, and invested time are directly accessible.
- Task and project forms use three short, animated steps. Quick capture can save after the first step; optional details stay in the draft when going back.
- Timestamp-based durations that exclude pauses and survive reloads.
- Seven-day activity and category distribution charts based on recorded sessions, plus a session journal. No invented productivity statistics.
- Validated local persistence, JSON export/import with replacement confirmation, and raw-data export for recovery.
- Google-only login with verified identity and account-separated local caches. Google Identity Services authorization and real Sheets REST adapters: create a private Cap spreadsheet, reopen an authorized document, preview a three-way merge, resolve record conflicts, and verify writes by reading the document back.
- New accounts start with an empty personal workspace; existing Cap spreadsheets are reopened automatically. Legacy local records have an explicit recovery choice.
- A responsive transparent-glass interface over an original landscape wallpaper, readable typography, distinct workspace panes, custom SVG icons, native dialogs, keyboard focus, and reduced-motion support.

## Development

Node.js **22.18+** and npm are recommended for the supported dependency toolchain (initial environment: Node 22.14).

```sh
npm ci
npm run dev
```

Google login requires a public OAuth Web client ID. Copy `.env.example` to `.env.local`, set `VITE_GOOGLE_CLIENT_ID`, and restart Vite. Follow the [French setup guide](docs/google-integration.md). No client secret or backend is used. Without configuration, the login page clearly indicates that Google is not activated.

```sh
npm test             # Domain, storage, and essential interaction tests
npm run lint        # ESLint and React hooks
npm run typecheck   # Strict TypeScript
npm run build       # Type checking and production bundle
npm run preview     # Serve production bundle
npx playwright install chromium
npm run test:e2e     # Desktop and mobile workflows
```

To use an installed Chrome instead of downloaded Chromium, set `CAP_BROWSER_CHANNEL=chrome` before running the browser tests.

## Architecture and tradeoffs

React, strict TypeScript, Vite, React Router, Tailwind CSS, Zod, Vitest, Testing Library, and Playwright. CSS tokens and handwritten styles define the visual system. Custom SVG icons avoid an extra dependency. Manrope is served locally.

```text
src/
  app/                 Workspace provider and persistence boundary
  features/
    dashboard/         Next action and attention alerts
    tasks/             Forms, lists, pure state transitions
    projects/          Editing and task-based progress
    tracking/          Session controls, duration rules, charts
    settings/          Account, synchronization, backups and imports
  integrations/local/  Validated per-account storage and legacy recovery
  shared/              Domain schemas and reusable UI
```

`applyAction` handles transitions without browser I/O. Priority and time rules are pure functions. The provider validates and persists each change **before** publishing it to React. A failed write retains the last saved state and shows an error; unreadable storage is preserved and further writes are blocked. `WorkspaceStorage` is a small persistence boundary, not an abstract generic repository.

Recommendations consider overdue status, user priority, and deadline; blocked tasks and unavailable projects are excluded. The user remains in control through task editing. Progress means completed tasks / non-cancelled tasks, never elapsed time.

## Privacy and backups

Data lives under `cap.workspace.v1:<Google sub>` in this browser's localStorage. Cap verifies the account through Google userinfo and automatically opens or creates its private Sheets workspace after sign-in. Later edits synchronize automatically after a one-second pause; offline changes resume when the network returns. Remote changes are checked every thirty seconds while the app is open and authorized. Cap adds no telemetry. **Export backups regularly.** Browser storage is neither an encrypted vault nor a backup; clearing site data removes the workspace. A different domain or local port has separate storage.

`cap.google.v1:<Google sub>` stores the public client ID, the private document reference, the last verified remote snapshot (for three-way merging), and the last sync time. The verified profile and access tokens stay in memory, expire, and disappear on reload or disconnect. Reload requires Google sign-in again. This is a client-side entry gate, not a server session or an encrypted local vault. They are excluded from workspace exports and connection storage. Disconnecting clears the in-memory token; revoke the app's consent separately in your Google Account if desired.

Demo fixtures exist only for development tests; the product has no demo entry. Never commit personal exports, real client or mentoring information, tokens, secrets, or private document IDs. `.env*` files are ignored except `.env.example`. Every `VITE_` variable is public build configuration.

A revision check detects sequential stale writes from multiple tabs. It is not transactional and cannot guarantee protection against simultaneous writes: use one editing tab. Reload after a conflict. Imports validate references and require explicit replacement confirmation.

On unreadable storage, use the opening screen’s raw export action before recovery. A developer can repair that JSON against `src/shared/model.ts`; retain the original file before replacing storage with validated data. Automatic destructive repair is intentionally absent.

## Google and deployment

The Google connection, private spreadsheet creation, REST read/write, validation, automatic sync, conflict review, and post-write verification are implemented. See the [step-by-step setup guide (French)](docs/google-integration.md) and [data contract](docs/data-format.md).

**Live end-to-end Sheets verification remains separate from automated testing.** The public OAuth client has been configured locally; a real consent and Sheets write verification is still required. Unit tests and browser tests use explicit HTTP/GIS mocks; production code has no simulated Google success path. Complete the live acceptance steps in the guide with a dedicated private test spreadsheet before relying on cloud synchronization for personal data.

The integration requests `openid email profile` for identity and `drive.file` for documents. It discovers owned files already authorized for this app and creates a Cap file if none exists. Arbitrary existing spreadsheets cannot be opened merely by pasting their ID; an additional Picker authorization flow is not implemented. ChatGPT access to the same private file must be granted separately.

Each sync compares local and remote data with the last verified base. Independent edits merge; conflicting edits to the same record require an explicit whole-record choice. Local and remote states are checked again before writing. All managed tabs are updated in one Sheets batch, then read back. There is **no compare-and-swap lock**: an external edit in the narrow interval between the final read and write can still race. Avoid simultaneous edits while confirming sync; this is not transactional concurrent synchronization. Any detected mismatch blocks local replacement.

For Vercel: select Vite, use `npm ci`, build with `npm run build`, output `dist`, and use Node 22.12+ or a compatible LTS. `vercel.json` provides SPA routing and basic response headers. No deployment has been performed. Export/import to move data between localhost and the deployed origin.

## Limitations and next step

- Live OAuth/Sheets acceptance still requires your Google Cloud client and consent. Picker access to arbitrary existing files, Google Calendar synchronization and offline application-shell caching are not implemented. A manifest and home-screen icons support installation for mobile Web Push; installing does not guarantee reopening offline.
- Once loaded, local edits need no connection. Reopening offline is not guaranteed.
- Recurring planning rules, learning tracks, mentoring, milestones, and review forms belong to later deliveries. No empty navigation items advertise them.
- In-app reminders need an open tab. Closed-app reminders require the separately configured push backend and an authorized device. This environment has no configured Redis/QStash or production secrets: the server code and tests do not constitute live activation. Already uploaded schedules can run without a Google token; changes still need a connected authorized client. No automatic inference of working time is performed. Follow-up dates do not trigger alarms.
- An unpaused session includes time while the tab is closed or the device sleeps. The device clock is the time source.
- Charts refresh on navigation or saved changes; the session clock refreshes each second.
- Workspace and Sheets schema v2 includes PlanningBlocks. V1 imports migrate without inventing schedules; browser originals are backed up and existing Sheets tabs are duplicated in the atomic upgrade. Imports accept v1/v2 files up to 10 MB. Google login uses a client-side session; local records are not encrypted.

**Next step:** configure the Google Cloud OAuth Web client, sign in from the login page, and perform the documented live create/read/write/conflict checks with a dedicated private test document. No deployment or GitHub push is needed to test from localhost.
