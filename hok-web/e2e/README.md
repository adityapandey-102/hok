# E2E tests (Playwright)

Critical-workflow coverage only (see CLAUDE.md's testing pyramid), added
milestone by milestone. Not a full click-every-page suite.

| Spec | Covers | Needs |
| --- | --- | --- |
| `portfolio.spec.ts` (M1) | Every portfolio page answers 200 with its heading and no script error; no sideways scroll at 768 / 1280 px; no Font Awesome; the 404 page; the template CSS never reaching `/login` | Only the web app |
| `login-users.spec.ts` (M2) | Admin logs in, creates a user, finds it in the directory, logs out | HOK's local Supabase stack + hok-api (seeded) |
| `assets.spec.ts` (M6) | A manager adds an asset link (bad link refused), finds it by search/tag, edits and deletes it; the Assets page; no Assets nav for tasks-only staff | Supabase + hok-api (migration 20261014100001 applied, seeded) with `rohan.smm`, `neha.agent` and "Chai Point Cafe" |
| `events.spec.ts` (M4) | Admin creates a stage template; a manager creates an event from it and moves its stage with a client-visible note | Supabase + hok-api with the seeded `admin@hok.test`, `rohan.smm@hok.test` and the client "Chai Point Cafe" |
| `staff-tasks.spec.ts` (M7, round 2) | The Admin makes a task template for Editors; an SMM assigns a task with it (template required, stage preview, brief links); the editor blocks and unblocks it, moves it through the stages, adds a delivered link and completes it; a developer gets 404; the SMM sees it done and reopens it. The SMM shares a delivered link with the client and the portal event page shows it under "Shared with you". Only an asset marked "Show to client" appears in the portal | Supabase + hok-api (round 2 migration `20261103000001` applied, seeded) with `admin@hok.test`, `rohan.smm`, `meera.editor`, `arjun.dev` and the client "Chai Point Cafe" |
| `parts.spec.ts` (round 4) | Parent and child work. An SMM adds 3 child events at stage 2 with "How many = 3": the parent can't pass it ("Waiting for 3 parts at Production") until each part reaches its last stage; an SMM adds a child task for an editor and the parent task waits until the editor completes it; a part of a part of a part is refused with the depth message. Creates and deactivates its own event and task templates | Supabase + hok-api (round 4 migration `20261105000001` applied, seeded) with `admin@hok.test`, `rohan.smm`, `meera.editor` and the client "Chai Point Cafe" |
| `event-delete.spec.ts` (round 6) | The creator deletes their event from "Manage event" (the dialog says what is erased and kept), another manager on the team has no Delete button, and the URL then answers 404. In the portal the caption always shows (with Copy) and the description only after "Show the description to the client" is on. A completed event is a green "Completed" pill with no strike-through; a cancelled one is struck with "Cancelled". Makes its own two-stage event template and deactivates it | Supabase + hok-api (round 6 migration `20261127000001` applied, seeded) with `admin@hok.test`, `rohan.smm`, `kiran.pm` and the client "Chai Point Cafe" |
| `clients.spec.ts` (M3) | A manager creates and edits a client; another manager cannot see it; a tasks-only role has no client access | Supabase + hok-api with the seeded `rohan.smm`, `sara.smm`, `neha.agent` |

Planned: a client posts a portal
comment and the manager resolves it (M8).

## Prerequisites (for specs that need the backend)

- HOK's local Supabase stack running (`npx supabase@2.119.0 start` in `hok-api`;
  ask the user first, see `../../CLAUDE.md` §0)
- `hok-api` running (`npm run dev`, port 4100), seeded (`npm run seed`)
- `E2E_ADMIN_EMAIL` / `E2E_ADMIN_PASSWORD`: a local Admin's credentials. They
  default to the seed's `admin@hok.test` / `Hok@2026`.
- `login-users.spec.ts` creates a new `e2e.<timestamp>@hok.test` user on
  every run, and `clients.spec.ts` one "E2E Client <timestamp>" (local
  database only). `clients.spec.ts` signs in as the seeded `rohan.smm`,
  `sara.smm` and `neha.agent` with `Hok@2026` (override with `E2E_PASSWORD`).
- `events.spec.ts` signs in as `admin@hok.test` and `rohan.smm@hok.test`
  (`Hok@2026`, or `E2E_PASSWORD`) and needs the seeded client "Chai Point Cafe".

The config starts a Next.js dev server on the port in `E2E_BASE_URL` (default
3400) itself, or reuses one already running there. With parallel agents, also
set `NEXT_DIST_DIR` (your build folder) and `--output=test-results-<agent>`.

## Running

**Run one spec at a time**: specs share `test-results/`, so two runs at once
overwrite each other's results.

```
npx playwright test e2e/portfolio.spec.ts
npx playwright test e2e/login-users.spec.ts
npx playwright test e2e/clients.spec.ts
npx playwright test e2e/events.spec.ts --output=test-results-screens
npx playwright test e2e/staff-tasks.spec.ts --output=test-results-tasks
```

`npm run test:e2e` runs every spec in turn (the backend must be up).
