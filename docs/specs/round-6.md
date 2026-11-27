# Round 6 spec: delete an event, completed vs cancelled, client-visible description, caption field

Everything up to `df20013` is committed and live. **User requests (2026-11-27):**
1. **Delete event.** Who: the **Admin** and the **event's creator** only. What: a **permanent** delete (the user's choice; no restore).
2. **Completed and cancelled events look the same** (both struck through). Make them clearly different.
3. **The event description** is internal today. Add a switch so it's **visible to the client** in the portal when they open the event.
4. **A new field "Caption / content"** on events. The client **always** sees it in the portal.

**Helpers (in parallel):**
- **API**: §2.
- **Web**: §3. Code against the §2 contract; run the e2e only after `docs/specs/round-6-progress-api.md` says "done".

The main session runs the final gates, the screenshots and the cleanup.

## 0. Rules

- **All of** [round-5.md §0](round-5.md): the same limits, test budget, Edit tool for code, `NEXT_DIST_DIR=.next-r6` for web builds, the `hok-practices` skill. Progress files: `docs/specs/round-6-progress-<api|web>.md`. Scratch folders: `<scratchpad>/round-6-<api|web>/`.
- **Local API and web dev servers:**
  - If 4100 or 3400 isn't answering, you may start the dev server yourself (`npm run dev` in that app, in the background). Don't kill a server you didn't start.
  - The API helper restarts the API by touching `src/index.ts` (it runs in watch mode).
- **Test logins:** the seed accounts (`admin@hok.test`, `rohan.smm@hok.test`, …, password `Hok@2026`) are present. Don't delete any data; the main session cleans up. For the RBAC matrix, set `SEED_ADMIN_PASSWORD=Hok@2026`.

## 2. API

**Migration** `supabase/migrations/20261127000001_event_caption_visibility.sql` (additive):

```sql
alter table public.events add column caption text;
alter table public.events add column description_visible_to_client boolean not null default false;
```

- Add a length check on `caption` (≤ 5000), matching how `description` is limited (look at the existing migration).
- Update `events.schema.ts`, the entity, the create/update DTOs (zod: `caption` optional, nullable, trimmed, ≤ 5000; `descriptionVisibleToClient` optional boolean, default false), the repository and the presenter.
- The staff event detail and the list items return `caption`, `descriptionVisibleToClient`, `createdById` and **`canDelete`** (computed on the server with the rule below).

**Delete:** `DELETE /api/v1/events/:id`.
- **Who:** the Admin, or the event's creator (`created_by = caller`) **while they can still see the event** (else 404 `EVENT_NOT_FOUND`, the same as other reads). Anyone else who can see it gets 403 `EVENT_FORBIDDEN` (or the module's existing forbidden code). Task-only roles get 403 at the route (no capability).
- **Refusals:**
  - **an archived client** gives 409 `CLIENT_ARCHIVED` (the existing read-only rule);
  - **an event that has parts** (child events, or child tasks via `parent_event_id`) gives 409 `EVENT_HAS_PARTS`: "This event has parts. Delete or finish them first, then delete the event." This keeps the 3-level nesting and the `depth` values consistent.
- **Effect:** one transaction.
  - The database already cascades `event_stages`, `event_stage_history` and `stage_approvals`, and sets `event_id` to null on `assets`, `client_comments`, `client_todos` and `staff_tasks`. Keep that.
  - Write an **activity/audit entry** `event.deleted` with the title and the client (find the existing audit pattern, e.g. `staff_task` deletes).
  - If this event is itself a part, its parent's open-parts count simply drops (it's derived). Check that a parent waiting on it can then move on, and that the "Parts finished" notification fires if this was the last open part, the same as when a part finishes. If that's complicated, at least make sure nothing breaks.
- Returns 204.
- Add it to the OpenAPI, README and RBAC matrix (every role: admin 204 on its own throwaway event; the creator SMM 204; another team manager 403; task-only 403; unknown id 404; with parts 409).

**Portal:**
- The portal event **detail** returns `caption` (when not empty) and `description` **only when** `descriptionVisibleToClient` is true; otherwise the field is absent or null. Never send the flag's hidden text.
- Presenters copy fields explicitly. The dashboard lists don't need them.

**Tests:**
- unit rules: `canDeleteEvent`;
- integration:
  - delete by the Admin, by the creator, and refused for another manager;
  - assets, comments and tasks are kept, with `event_id` null;
  - history and approvals are gone;
  - parts give 409; an archived client gives 409;
  - the portal hides the description until the flag is on and always shows the caption;
  - the create/update round-trip of the new fields;
- query budget unchanged.
- Progress lines, then "done".

## 3. Web

**One shared rule for how an event's status looks:** `lib/domain/utils/eventLook.ts`, with unit tests:

```ts
export type EventLook = "active" | "completed" | "cancelled" | "postponed";
// completed = state "active" and on its last stage (currentStagePosition === stageCount), or the calendar item's `done`.
export function eventLook(e: { state: "active" | "cancelled" | "postponed"; currentStagePosition?: number; stageCount?: number; done?: boolean }): EventLook;
```

| Look | Title | Pill | Calendar chip |
|---|---|---|---|
| **completed** | **no strike-through** | green "Completed" with a check icon (success tokens) | a small check icon before the title; normal colour, slightly softer (`opacity-80`) |
| **cancelled** | strike-through, muted | red "Cancelled" | strike-through and `opacity-60` (as today) |
| **postponed** | no strike-through | amber "Postponed" | a dashed border |

- **Use it everywhere an event's state shows:**
  - `CalendarChip` (today `done` and cancelled are both struck);
  - `DayModal`;
  - the calendar legend (add "Completed" with a check icon next to "Cancelled", and "Postponed");
  - `EventsTab` rows;
  - the dashboard `widgets.tsx`;
  - portal `PortalApp` rows, `PortalCalendar` and the event sheet;
  - any other place that grep for `line-through` / `state === "cancelled"` finds.
- **Tasks and to-dos keep their own done style;** this is events only.

**Delete event (staff event page):**
- In "Manage event", a danger button "Delete event", shown only when `canDelete`.
- **Confirm dialog** ("Delete this event permanently?"), explaining:
  - its stages, history and approvals are erased;
  - shared files, client comments, to-dos and tasks are kept but no longer linked to it;
  - "This can't be undone."
  - Buttons: "Delete permanently" (danger) and "Cancel".
- **On success:** a toast "Event deleted", then go to the client's Events tab.
- **On `EVENT_HAS_PARTS`:** show the API's message in the dialog.

**Event form (`EventForm.tsx`, create and edit):**
- **Description:** keep the textarea, and add under it a switch/checkbox "Show the description to the client". Hint: "Off: only your team sees it."
- **New "Caption / content"** textarea (5000 limit, with a counter near the limit). Hint: "The client sees this in the portal, for example the post caption."
- **Event page:** show the caption and description in the details with a small tag, "Visible to client" (green) or "Internal" (gray). Use `LinkifiedText` for both (links clickable).

**Portal event sheet (`PortalEventModal`):**
- **Order:** after the header and "Your action":
  1. **"Caption"** (if any): the text in a soft card, preserving line breaks, links clickable, with a **Copy** button ("Copied" for 2 s);
  2. **"About this event"**: the description, if visible;
  3. then "Shared with you", progress, updates, history and comments as now.

**Tests:**
- unit tests for `eventLook`;
- component tests: the confirm dialog text, and the form's switch and caption field;
- **e2e** (extend `e2e/events.spec.ts` or a new `e2e/event-delete.spec.ts`; one spec at a time):
  - the creator deletes their event: it's gone from the list, and its URL shows not-found;
  - another manager on the team doesn't see "Delete event";
  - in the portal, the caption shows and the description shows only after the switch is turned on;
  - a completed event shows the green "Completed" pill and no strike-through, while a cancelled one is struck with "Cancelled".

## 4. Done

- **API:** lint, typecheck, unit, integration (the full suite once), RBAC matrix, openapi.
- **Web:** lint, typecheck, unit, the build plus `check:bundle` (report `/app/clients/[clientId]`, which was 299/300, and `/app/events/[eventId]`, `/p/[token]`), and the touched e2e specs.
- **Visual check** (web), at 390 and 1280:
  - the calendar month with a completed, a cancelled and a postponed event;
  - the events list;
  - the event page with the delete dialog open;
  - the portal sheet with a caption and a description.
- **Docs:** REQUIREMENTS (FR-EVT delete, caption, the description switch; FR-POR the portal shows them), DECISIONS (a permanent delete by the Admin or the creator, the user's choice; refused while it has parts).
- **Report (10 lines or fewer):** the files changed, the checks with counts, the bundle sizes, deviations, anything undone, and the screenshot paths.
