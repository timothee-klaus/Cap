# Cap data contract

## Workspace JSON, v1

The local/exported workspace contains `version: 1`, integer `revision`, `mode` (`demo` or `personal`), and arrays `projects`, `tasks`, `sessions`. The executable contract is `src/shared/model.ts`. All records have UUID `id`, ISO 8601 UTC `createdAt` and `updatedAt`. Date-only fields use `YYYY-MM-DD` or an empty string. Nullable fields use JSON `null`. Estimates are minutes; session intervals use timestamps, never elapsed counters.

Imports and remote reads reject invalid schema versions, duplicate IDs, missing project/task references, multiple open sessions, and invalid segment chronology. Statistics are derived, not stored. Project progress counts completed non-cancelled tasks. Local `revision` is an optimistic browser write counter and is not a cloud revision.

Active accounts always use `personal`; imports and legacy recovery normalize the old mode. Demo fixtures are test data only. Local records use `cap.workspace.v1:<Google sub>`; connection metadata uses `cap.google.v1:<Google sub>`. The old unscoped workspace remains untouched during recovery. Google identity and tokens are never persisted.

## Google Sheets, schema v1

The real adapter manages exactly `Projects`, `Tasks`, `Sessions` and `Metadata`. Other tabs are untouched. Headers, their order, and field names are exact. Unknown columns or incompatible metadata block writes rather than being silently discarded. Each nonempty data row represents one record; fully empty rows are ignored. UUIDs identify records, never row numbers.

Values are written as **literal strings**, not `USER_ENTERED` formulas. Empty strings are preserved; blank nullable fields decode to null; number and Boolean fields are validated. Nested arrays are JSON in one cell. Other authorized tools should use RAW/literal writes and keep date/timestamp columns as plain text to avoid Sheets converting them into serial numbers.

### Projects columns

```text
id, createdAt, updatedAt, name, description, category, goal, priority,
status, deadline, nextAction, lastActivityAt, blocker
```

- `priority`: integer 1–3.
- `category`: `professional`, `personal`, `academic`, `community`.
- `status`: `considering`, `planned`, `active`, `paused`, `blocked`, `done`, `abandoned`.
- `deadline`: date-only or empty; `lastActivityAt`: ISO timestamp of recorded work activity.

### Tasks columns

```text
id, createdAt, updatedAt, title, description, status, priority, estimate,
dueDate, projectId, category, focus, offline, nextAction, interruptions, completedAt
```

- `status`: `todo`, `active`, `paused`, `blocked`, `done`, `cancelled`.
- `priority`: integer 1–3; `estimate`: integer minutes, 5–1440.
- `dueDate`: date-only or empty; `projectId`: project UUID or blank for null.
- `focus`: `low`, `medium`, `high`; `offline`: literal `true` or `false`.
- `completedAt`: ISO timestamp or blank for null.
- `interruptions`: JSON array, including empty `[]` when there are no notes. Each entry has `at`, `reason`, `completed`, `remaining`, `nextAction`, `condition`, `checkDate`. `nextAction` must be nonempty; `at` is ISO; `checkDate` is date-only or empty.

### Sessions columns

```text
id, createdAt, updatedAt, taskId, startedAt, endedAt, segments, note
```

- `taskId`: known task UUID; `startedAt`: ISO timestamp.
- `endedAt`: ISO timestamp or blank for an open session.
- `segments`: nonempty JSON array of `{ "start": "ISO timestamp", "end": "ISO timestamp or null" }`. Only an open session can have an open segment. Segments cannot overlap. Pauses have no open segment; a blocked interruption closes its session.
- At most one session may be open in the whole workspace. An external tool must preserve this invariant.

### Metadata

Headers: `key`, `value`. Required rows:

| key           | value                                                                      |
| ------------- | -------------------------------------------------------------------------- |
| app           | `cap`                                                                      |
| schemaVersion | `1`                                                                        |
| syncRevision  | A nonempty revision string; Cap generates a new UUID on every cloud write. |
| mode          | `personal` for real synchronization.                                       |
| updatedAt     | ISO 8601 UTC timestamp of the cloud write.                                 |

Duplicate/unknown metadata keys are rejected in schema v1. No access token, OAuth secret, derived metric, or local browser revision is stored here.

## Instructions for another authorized tool, including ChatGPT

1. Read all managed collections and validate the references before editing. Keep headers and UUIDs unchanged.
2. Preserve untouched records and fields. Never replace a whole tab with an incomplete query result.
3. Update each changed record's `updatedAt`. Update the related project's `lastActivityAt` when recording work, not when merely reading it.
4. Keep nested arrays as valid JSON; date-only values and ISO timestamps must stay plain text. Literal text starting with `=` must not become a formula.
5. Renew `Metadata.syncRevision` and `updatedAt` when possible. Cap additionally compares actual row content, so forgotten revision updates do not bypass its preflight check.
6. Coordinate with the user before writing while Cap is confirming synchronization. Sheets offers no compare-and-swap lock for this adapter.

## Synchronization behavior

`cap.google.v1:<Google sub>` in browser storage retains the last verified remote snapshot as the merge base. Identical changes collapse; independent record changes merge. When both sides changed one record differently, the UI requires an explicit whole-record local/remote choice. A deletion versus an edit is a conflict. On first pairing there is no known deletion history, so an absent local record is not automatically treated as a remote deletion.

Before writing, Cap rechecks local state and rereads Google, comparing content and revision with the preview. All four managed tabs are written in one `spreadsheets.batchUpdate`; `userEnteredValue` is the only updated cell field. Surplus old managed rows are cleared without deleting formatting or other tabs. Cap rereads and validates the result before replacing local data and advancing its merge base.

This protects against observed stale edits but is not a concurrent transaction: another writer can still race between the final read and batch write. Post-write verification can detect a mismatch, but cannot promise to recover an edit already overwritten in that interval. Use one writer while confirming sync. Failed/uncertain writes require a fresh read, not an automatic POST retry.

Limits in this release: 10,000 records per managed collection and 45,000 characters per encoded cell. Unknown versions/layouts are refused. No background sync, field-level conflict merge, arbitrary-file Picker flow, Calendar, learning/mentoring entities, or milestones are included in this contract.
