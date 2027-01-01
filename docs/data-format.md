# Cap data contract — schema v2

This contract is for Cap and any separately authorized tool, including ChatGPT, that reads or edits its private spreadsheet. Authorization to Cap does not grant ChatGPT access: the user must separately authorize the same file. Never make it public or request the browser’s OAuth token.

## Workspace and dates

The workspace is `{ version: 2, revision, mode, projects, tasks, sessions, planningBlocks }`. `revision` is a non-negative local optimistic-write counter, not a Sheets revision. `mode` is `personal` for active accounts; `demo` remains readable for migration and development fixtures. All records have unique UUID `id`, ISO UTC `createdAt` and `updatedAt`. IDs are unique across all four collections. References must exist.

Three independent concepts must remain separate:

| Concept       | Field                                        | Meaning                                            |
| ------------- | -------------------------------------------- | -------------------------------------------------- |
| Task deadline | `Task.dueDate`                               | Date by which the task should be finished, or `""` |
| Planned day   | `PlanningBlock.planningDate`                 | Calendar day reserved for a block                  |
| Reserved time | `PlanningBlock.startTime`, `durationMinutes` | Local start time and length of that block          |

Dates use `YYYY-MM-DD`; start times use exactly `HH:mm` in 24-hour notation. Planning uses floating local calendar time, without converting it into a UTC timestamp. A task can have no blocks, one block or several blocks on different dates. A task without a future planned block is flexible and may be started at any time without creating a block. A task’s estimate is not its scheduled duration. Never write scheduling information into task descriptions or change a deadline to represent a planned day.

## Managed Google Sheets tabs

The adapter manages exactly `Projects`, `Tasks`, `Sessions`, `Metadata`, `PlanningBlocks`. Existing v1 tabs keep their names, IDs and column order. Other tabs, including migration backups, are untouched during normal synchronization. Headers and their order below are exact; unknown columns or metadata versions block writes instead of silently dropping content.

Every non-empty data row represents a record. Completely empty rows are ignored. References use UUIDs, never spreadsheet row numbers. Nullable cells are blank; a blank nullable cell decodes to JSON `null`. Empty date fields on tasks/projects use `""`. Numbers and booleans are validated even though the app writes literal strings. JSON arrays occupy one cell.

Writes use `userEnteredValue.stringValue` or equivalent RAW/literal writes. Do not use `USER_ENTERED`: titles such as `=Notes` must remain text, and dates/times must not turn into spreadsheet serial numbers. Keep formulas and unrelated data outside managed tabs.

### Projects

```text
id, createdAt, updatedAt, name, description, category, goal, priority,
status, deadline, nextAction, lastActivityAt, blocker
```

`category`: `professional | personal | academic | community`. `priority`: integer 1–3. `status`: `considering | planned | active | paused | blocked | done | abandoned`. `deadline` is a date or empty string. Names are non-empty, at most 120 characters.

### Tasks

```text
id, createdAt, updatedAt, title, description, status, priority, estimate,
dueDate, projectId, category, focus, offline, nextAction, interruptions,
completedAt
```

`status`: `todo | active | paused | blocked | done | cancelled`. `estimate`: integer 5–1440 minutes. `focus`: `low | medium | high`. `offline`: boolean. `projectId`: existing project UUID or null. Titles are non-empty, at most 180 characters. `completedAt` is an ISO UTC timestamp or null. `dueDate` remains a deadline, never a planned date.

`interruptions` is a JSON array with `{ at, reason, completed, remaining, nextAction, condition, checkDate }`. `at` is ISO UTC; `nextAction` may be an empty string (a pause does not require a return note); `checkDate` is a date or empty string. This follow-up date is not a scheduled work slot.

### Sessions

```text
id, createdAt, updatedAt, taskId, startedAt, endedAt, segments, note
```

`taskId` references an existing task. `segments` is a non-empty JSON array of `{ start, end }` ISO UTC timestamps; `end` can be null for the currently running segment. `endedAt` is nullable. At most one session is open, and at most one segment in it is open. Segments are chronological, non-overlapping and contained in the session. Time statistics come from these actual segments, never from the duration of a planning block.

A pause may have no return note: keep the latest `Task.nextAction` empty in that case, rather than falling back to an older interruption. This field is the current editable return note; interruption records are historical. Starting another task after a pause closes the old session at its final worked segment, retaining the paused task and all its history. Only one session may be running.

When the user explicitly corrects forgotten time, Cap reduces the total duration by trimming worked segments from the end. Earlier pause gaps remain gaps. Zero minutes is valid, but `segments` must still contain a zero-length closed segment. A corrected running session is paused; a finished session and its task keep their completion status. Update `Sessions.updatedAt` and retain an audit line in `note`; changes synchronize normally. Do not invent extra work or infer that the user stopped working because the tab was hidden.

Task lists prioritize current/paused work and recent session timestamps. Project lists use the latest project activity or linked work segment. Reminder preferences, push subscriptions and acknowledgement receipts are account-scoped; they are not additional Sheets columns. The optional Web Push backend stores only the reminders uploaded by each device and can send them without a page open. It does not read Sheets independently; externally changed tasks or slots affect a device's reminders after that device has synchronized. See [push activation and limits](push-notifications.md).

### PlanningBlocks

```text
id, createdAt, updatedAt, title, kind, taskId, planningDate, startTime,
durationMinutes, status
```

| Field                    | Contract                                                                |
| ------------------------ | ----------------------------------------------------------------------- |
| `id`                     | Unique UUID, stable when editing/moving a block                         |
| `createdAt`, `updatedAt` | ISO UTC timestamps; preserve creation time and update modification time |
| `title`                  | Non-empty text, at most 180 characters                                  |
| `kind`                   | `work                                                                   | break | leisure     | commitment` |
| `taskId`                 | Existing task UUID or null; non-work blocks must use null               |
| `planningDate`           | Required `YYYY-MM-DD`, independent of task deadlines                    |
| `startTime`              | Required `HH:mm`, from `00:00` to `23:59`                               |
| `durationMinutes`        | Integer 5–1440; the block must end by 24:00 on the same day             |
| `status`                 | `planned                                                                | done  | interrupted | cancelled`  |

Example of an independent commitment (illustrative UUID):

```json
{
  "id": "5d5c21c6-efdc-47b2-a7bb-290d69ff4dd9",
  "createdAt": "2026-12-24T08:00:00.000Z",
  "updatedAt": "2026-12-24T08:00:00.000Z",
  "title": "Rendez-vous",
  "kind": "commitment",
  "taskId": null,
  "planningDate": "2026-12-28",
  "startTime": "14:30",
  "durationMinutes": 45,
  "status": "planned"
}
```

#### Scheduling invariants

- `planned` and `done` blocks reserve their interval `[start, start + duration)`. They must not overlap on the same `planningDate`, regardless of kind or task. Touching endpoints are allowed: 09:00–09:30 and 09:30–10:00 are valid.
- `interrupted` and `cancelled` blocks remain historical records and do not reserve time. Completing a block does not automatically complete its task or create work-session statistics.
- Reordering is encoded by changing start times, not by row order or an extra rank field. Cap’s reorder operation preserves durations, the day’s overall time window and existing gaps, reassigning times in the requested sequence. It does not move completed blocks implicitly. Moving an individual block can also change its date and start time, subject to the same collision checks.
- Replanning an interrupted block creates a **new UUID** for the new slot and retains the original slot as `interrupted`. Keep its task association and kind, and preserve the task’s deadline, description, estimate and interruption history. Replanning does not by itself resume an actual work session.
- Pausing a work session marks a matching planned block interrupted when the session began inside that block’s day/time interval. Cap does not invent a connection for a session started outside a reserved slot.
- Deleting only a block leaves its task and sessions intact. Deleting a task removes its work sessions, detaches its planning blocks (`taskId: null`) and changes still-planned blocks to `cancelled`; historical blocks remain available.

### Metadata

```text
key, value
app, cap
schemaVersion, 2
syncRevision, <fresh opaque revision string>
mode, personal
updatedAt, <ISO UTC timestamp>
```

Keys are exact, unique and limited to this set. Cap additionally compares actual content, so forgetting to update `syncRevision` does not bypass stale-write detection.

## Non-destructive migration from v1

V1 JSON/export imports are accepted only when valid. They become v2 with `planningBlocks: []`, keeping every existing project, task, session, UUID, timestamp, deadline and local revision. No blocks are inferred from deadlines or descriptions. Unsupported versions, corrupted references and v1 objects unexpectedly carrying planning data are rejected.

Browser storage keeps the established key `cap.workspace.v1:<Google sub>` for continuity, even though its content becomes version 2. Before the first local conversion, Cap stores the exact original JSON bytes at `<workspace key>.backup-v1`. That backup is never overwritten. If backup creation fails, the v1 workspace is left untouched and migration stops. Legacy merge bases in `cap.google.v1:<Google sub>` are read through the same v1-to-v2 schema conversion, preserving their contents.

A v1 Sheets document is first read and validated without changing it. Its in-memory state is v2 with no blocks. On the next verified synchronization, one atomic `spreadsheets.batchUpdate`:

1. Duplicates `Projects`, `Tasks`, `Sessions` and `Metadata` into uniquely named `Cap v1 <tab> <timestamp>-<suffix>` backup tabs.
2. Adds `PlanningBlocks` if absent, choosing an unused sheet ID across **all** existing tabs.
3. Writes the five managed tables and sets `Metadata.schemaVersion` to 2.

If any request fails, Google rejects the entire batch. If an acknowledged/uncertain upload is retried, Cap rereads metadata first: a document already at v2 does not get duplicate migrations or new backup copies. Backups and unrelated tabs are excluded from subsequent managed writes. A v1 document already carrying non-empty or incompatible `PlanningBlocks` content is blocked so those cells cannot be overwritten. A v2 document missing `PlanningBlocks` is invalid and is not silently reset.

Close older Cap clients before migration; an old writer cannot understand v2. Sheets provides no compare-and-swap transaction against external writers, so do not edit concurrently while migrating or confirming a conflict.

## Instructions for ChatGPT and other authorized tools

1. Obtain the **actual document link** from Cap’s account settings and use the user’s separately connected Google Drive/Sheets access. Work on the existing private file; do not create another copy or change sharing unless explicitly requested.
2. Read spreadsheet metadata and verify `Metadata.app`, schema version and the required headers. If it is v1, let Cap perform its verified migration first; do not just change the version marker. Read bounded ranges, expanding only as necessary to find the relevant UUIDs and occupied time intervals.
3. Before creating or moving a block, read the target day’s `PlanningBlocks` rows and verify that its task exists if `taskId` is set. A deadline does not tell you when the user intends to work; obtain a planned date, start time and duration from the request or ask when missing.
4. For creation, generate a fresh UUID and timestamps, preserving task/project records. For editing, find the current row by UUID, retain the ID and creation time, and update only the intended fields plus `updatedAt`.
5. For reordering, calculate all new start times **in memory** and validate the final schedule as a whole. Never write a temporary overlapping schedule one row at a time. Keep durations unchanged unless requested. Do not implicitly shift completed blocks or convert deadlines into planned days.
6. For replanning, retain the original slot as `interrupted` and add a new slot with a new UUID. A flexible task does not need any slot at all. Do not schedule every unplanned task automatically.
7. Reread affected rows and metadata just before writing; if they changed, recompute or ask for conflict resolution. Apply all affected cells, all changed `updatedAt` values and a fresh `Metadata.syncRevision`/`updatedAt` together in **one atomic batchUpdate** using real sheet IDs obtained from metadata. Use literal strings, not evaluated formulas or auto-converted times. Do not clear whole tabs to edit a few records.
8. Reread the updated bounded ranges and verify IDs, references, times, durations and lack of overlaps. Report the actual changes. Never claim a successful write without verification.

For example, swapping a 30-minute block at 09:00 with a 60-minute block at 10:00 while retaining the 30-minute gap produces a 60-minute block at 09:00 and a 30-minute block at 10:30. Update both start-time cells and both modification timestamps in the same batch. Preserve both task deadlines.

## Synchronization and limits

The browser retains the last verified remote snapshot as its three-way merge base, including `planningBlocks`. Identical changes collapse, independent changes merge, and delete-versus-edit or same-record edits require a choice. Two individually valid schedules that overlap after merging also become explicit conflicts; no invalid combined schedule is written. User conflict choices are validated again, including task references and overlaps, before applying them.

Automatic synchronization runs while Cap is open, online and authorized. Edits are queued locally, debounced, compared with Google and verified after writing. Edits made during an upload are rebased onto its verified result before advancing the base. A missing browser cache is pulled from Google rather than interpreted as deleting every remote record. If a token expires, Google reconnection is required; work already stored locally remains intact.

All managed tables are written with `userEnteredValue` as the updated field, clearing removed trailing managed values without deleting formatting or other tabs. Stale local/remote observations stop or retry synchronization. There is no external compare-and-swap lock: another writer can still race between the final read and the batch write, so coordinate simultaneous changes. Failed/uncertain uploads require a fresh read, never a blind POST retry.

Current limits: 10,000 records per managed collection, 45,000 characters per encoded cell, imports up to 10 MB. Google Calendar event synchronization, recurring planning rules and scheduling across midnight are not part of v2. Split an overnight engagement into separate day blocks if needed.
