import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { and, eq, sql } from "drizzle-orm";
import { createApp } from "../../src/app";
import { db } from "../../src/common/database/drizzle-client";
import { auditLog } from "../../src/common/audit/audit-log.schema";
import { assets } from "../../src/modules/assets/infrastructure/assets.schema";
import { stageApprovals } from "../../src/modules/approvals/infrastructure/approvals.schema";
import { clientComments } from "../../src/modules/client-comments/infrastructure/client-comments.schema";
import { clientTodos } from "../../src/modules/client-todos/infrastructure/client-todos.schema";
import { eventStageHistory, eventStages, events } from "../../src/modules/events/infrastructure/events.schema";
import { staffTasks } from "../../src/modules/staff-tasks/infrastructure/staff-tasks.schema";
import {
  bearerFor,
  closeDb,
  createFixtureUser,
  createTaskTemplateFixture,
  deleteClientsOwnedBy,
  deleteFixtureUser,
  deleteStaffTasksFor,
  deleteStageTemplates,
  finishTask,
  type FixtureUser,
} from "./helpers";

/**
 * Round 6 against the real local stack: DELETE /events/:id (the Admin or the creator; permanent; refused while the event has parts
 * or its client is archived), what the delete removes and what it keeps, and the caption + "show the description" fields
 * (staff round-trip and what the public portal reveals). Needs migration 20261127000001 applied.
 */
const app = createApp();
const stamp = Date.now();
let admin: FixtureUser, smm: FixtureUser, mm: FixtureUser, pm: FixtureUser, editor: FixtureUser;
const auth: Record<string, string> = {};
const templateIds: string[] = [];
let clientId: string;
let eventTpl: string;
let approvalTpl: string;
let taskTpl: string;

interface Item {
  id: string;
  version: number;
  clientId: string;
  caption: string | null;
  descriptionVisibleToClient: boolean;
  createdById: string | null;
  canDelete: boolean;
  stages: { id: string; position: number }[];
}
type Json = Record<string, unknown>;
const as = (role: string, req: request.Test) => req.set("Authorization", auth[role]!);
const code = (res: request.Response) => (res.body as { code?: string }).code;
const out = (res: request.Response) => [res.status, code(res)];
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

async function makeTemplate(stages: (string | { name: string; approvers: string[] })[], name: string) {
  const res = await as("admin", request(app).post("/api/v1/stage-templates")).send({ name: `${name} ${stamp}`, kind: "event", stages });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  const id = (res.body as { template: { id: string } }).template.id;
  templateIds.push(id);
  return id;
}

beforeAll(async () => {
  admin = await createFixtureUser("admin", "IT EvDel Admin");
  smm = await createFixtureUser("social_media_manager", "IT EvDel SMM");
  mm = await createFixtureUser("marketing_manager", "IT EvDel MM");
  pm = await createFixtureUser("project_manager", "IT EvDel PM");
  editor = await createFixtureUser("editor", "IT EvDel Editor");
  for (const u of [admin, smm, mm, pm, editor]) auth[u.role] = await bearerFor(u);
  eventTpl = await makeTemplate(["Plan", "Shoot", "Done"], "IT EvDel tpl");
  approvalTpl = await makeTemplate([{ name: "Review", approvers: ["admin"] }, "Done"], "IT EvDel approval tpl");
  taskTpl = (await createTaskTemplateFixture()).id;
  templateIds.push(taskTpl);

  const c = await as("social_media_manager", request(app).post("/api/v1/clients")).send({ businessName: `IT EvDel Client ${stamp}` });
  expect(c.status, JSON.stringify(c.body)).toBe(201);
  const created = (c.body as { client: { id: string; version: number } }).client;
  clientId = created.id;
  // The SMM leads; the MM is on the team too (sees the client's events but did not create them); the PM is not on it.
  const team = await as("admin", request(app).put(`/api/v1/clients/${clientId}/team`)).send({ leadId: smm.id, memberIds: [mm.id], version: created.version });
  expect(team.status, JSON.stringify(team.body)).toBe(200);
});

afterAll(async () => {
  const people = [admin, smm, mm, pm, editor].filter(Boolean).map((u) => u.id);
  await deleteStaffTasksFor(people);
  await deleteClientsOwnedBy(people);
  await deleteStageTemplates(templateIds);
  for (const id of people) await deleteFixtureUser(id);
  await closeDb();
});

async function createEvent(role = "social_media_manager", extra: Json = {}): Promise<Item> {
  const res = await as(role, request(app).post("/api/v1/events")).send({
    clientId,
    templateId: eventTpl,
    title: `IT EvDel ${stamp}`,
    type: "shoot",
    startsAt: "2031-04-02T10:00:00Z",
    endsAt: "2031-04-02T12:00:00Z",
    ...extra,
  });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return (res.body as { event: Item }).event;
}
const getEvent = async (role: string, id: string) => (await as(role, request(app).get(`/api/v1/events/${id}`))).body as { event: Item };
const del = (role: string, id: string) => as(role, request(app).delete(`/api/v1/events/${id}`));
const exists = async (id: string) => (await db.select({ id: events.id }).from(events).where(eq(events.id, id))).length === 1;

describe("DELETE /events/:id", () => {
  it("the creator deletes their own event: 204, gone from the detail and the list, and an audit entry stays", async () => {
    const e = await createEvent("social_media_manager", { title: `IT EvDel creator ${stamp}` });
    expect(e).toMatchObject({ canDelete: true, createdById: smm.id });
    const res = await del("social_media_manager", e.id);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(out(await as("social_media_manager", request(app).get(`/api/v1/events/${e.id}`)))).toEqual([404, "EVENT_NOT_FOUND"]);
    const list = await as("social_media_manager", request(app).get(`/api/v1/events?clientId=${clientId}&search=${encodeURIComponent(`IT EvDel creator ${stamp}`)}`));
    expect((list.body as { total: number }).total).toBe(0);
    const [audit] = await db.select().from(auditLog).where(and(eq(auditLog.action, "event.deleted"), eq(auditLog.entityId, e.id)));
    expect(audit).toMatchObject({ actorId: smm.id, entityType: "event", metadata: { title: `IT EvDel creator ${stamp}`, clientId } });
    // A second delete is a 404, not a 204.
    expect(out(await del("social_media_manager", e.id))).toEqual([404, "EVENT_NOT_FOUND"]);
  });

  it("the Admin can delete an event they did not create", async () => {
    const e = await createEvent();
    expect((await getEvent("admin", e.id)).event.canDelete).toBe(true);
    expect((await del("admin", e.id)).status).toBe(204);
    expect(await exists(e.id)).toBe(false);
  });

  it("another team manager sees it but gets 403 EVENT_FORBIDDEN; a manager not on the team gets 404; task-only staff 403; an unknown id 404", async () => {
    const e = await createEvent();
    expect((await getEvent("marketing_manager", e.id)).event.canDelete).toBe(false);
    expect(out(await del("marketing_manager", e.id))).toEqual([403, "EVENT_FORBIDDEN"]);
    expect(out(await del("project_manager", e.id))).toEqual([404, "EVENT_NOT_FOUND"]);
    expect(await del("editor", e.id).then((r) => r.status)).toBe(403);
    expect(out(await del("admin", UNKNOWN))).toEqual([404, "EVENT_NOT_FOUND"]);
    expect((await del("admin", "not-a-uuid")).status).toBe(404);
    expect(await exists(e.id)).toBe(true);
    // The list carries the same flag, per caller.
    const row = async (role: string) => ((await as(role, request(app).get(`/api/v1/events?clientId=${clientId}&limit=100`))).body as { events: { id: string; canDelete: boolean }[] }).events.find((x) => x.id === e.id);
    expect((await row("social_media_manager"))?.canDelete).toBe(true);
    expect((await row("marketing_manager"))?.canDelete).toBe(false);
    expect((await row("admin"))?.canDelete).toBe(true);
  });

  it("a creator who is no longer on the client's team no longer sees the event: 404, not 403", async () => {
    const e = await createEvent("marketing_manager");
    expect(e.canDelete).toBe(true);
    const c = (await as("admin", request(app).get(`/api/v1/clients/${clientId}`))).body as { client: { version: number } };
    const away = await as("admin", request(app).put(`/api/v1/clients/${clientId}/team`)).send({ leadId: smm.id, memberIds: [], version: c.client.version });
    expect(away.status, JSON.stringify(away.body)).toBe(200);
    expect(out(await del("marketing_manager", e.id))).toEqual([404, "EVENT_NOT_FOUND"]);
    // Put the MM back on the team for the other tests; the Admin still deletes it.
    const c2 = (await as("admin", request(app).get(`/api/v1/clients/${clientId}`))).body as { client: { version: number } };
    await as("admin", request(app).put(`/api/v1/clients/${clientId}/team`)).send({ leadId: smm.id, memberIds: [mm.id], version: c2.client.version });
    expect((await del("admin", e.id)).status).toBe(204);
  });

  it("deletes its stages, history and approvals, and keeps shared files, comments, to-dos and tasks with event_id null", async () => {
    const e = await createEvent("social_media_manager", { templateId: approvalTpl });
    const stageId = e.stages[0]!.id;
    const ask = await as("admin", request(app).post("/api/v1/approvals")).send({ subject: "event", subjectId: e.id });
    expect(ask.status, JSON.stringify(ask.body)).toBe(201);

    const asset = await as("social_media_manager", request(app).post("/api/v1/assets")).send({
      clientId, eventId: e.id, eventStageId: stageId, title: "Kept file", url: "https://example.test/kept", type: "photo", visibleToClient: true,
    });
    expect(asset.status, JSON.stringify(asset.body)).toBe(201);
    const assetId = (asset.body as { asset: { id: string } }).asset.id;
    const todo = await as("social_media_manager", request(app).post(`/api/v1/clients/${clientId}/todos`)).send({ title: "Kept to-do", eventId: e.id });
    expect(todo.status, JSON.stringify(todo.body)).toBe(201);
    const todoId = (todo.body as { todo: { id: string } }).todo.id;
    const task = await as("admin", request(app).post("/api/v1/staff-tasks")).send({ title: "Kept task", templateId: taskTpl, assigneeId: editor.id, clientId, eventId: e.id });
    expect(task.status, JSON.stringify(task.body)).toBe(201);
    const taskId = (task.body as { task: { id: string } }).task.id;
    const link = await as("social_media_manager", request(app).post(`/api/v1/portal-links/${clientId}`));
    expect([200, 201]).toContain(link.status);
    const token = (link.body as { token: string }).token;
    const comment = await request(app).post(`/api/v1/portal/${token}/comments`).send({ body: "Kept comment", eventId: e.id });
    expect(comment.status, JSON.stringify(comment.body)).toBe(201);
    const commentId = (comment.body as { comment: { id: string } }).comment.id;

    expect((await db.select().from(eventStageHistory).where(eq(eventStageHistory.eventId, e.id))).length).toBeGreaterThan(0);
    expect((await db.select().from(stageApprovals).where(eq(stageApprovals.eventId, e.id))).length).toBe(1);

    expect((await del("social_media_manager", e.id)).status).toBe(204);

    expect(await db.select().from(eventStages).where(eq(eventStages.eventId, e.id))).toHaveLength(0);
    expect(await db.select().from(eventStageHistory).where(eq(eventStageHistory.eventId, e.id))).toHaveLength(0);
    expect(await db.select().from(stageApprovals).where(eq(stageApprovals.eventId, e.id))).toHaveLength(0);
    const [a] = await db.select({ eventId: assets.eventId, stage: assets.eventStageId, deletedAt: assets.deletedAt }).from(assets).where(eq(assets.id, assetId));
    expect(a).toMatchObject({ eventId: null, deletedAt: null });
    const [t] = await db.select({ eventId: clientTodos.eventId }).from(clientTodos).where(eq(clientTodos.id, todoId));
    expect(t).toEqual({ eventId: null });
    const [k] = await db.select({ eventId: staffTasks.eventId }).from(staffTasks).where(eq(staffTasks.id, taskId));
    expect(k).toEqual({ eventId: null });
    const [m] = await db.select({ eventId: clientComments.eventId }).from(clientComments).where(eq(clientComments.id, commentId));
    expect(m).toEqual({ eventId: null });
    // The portal no longer knows the event.
    expect((await request(app).get(`/api/v1/portal/${token}/events/${e.id}`)).status).toBe(404);
  });

  it("refuses while it has parts (child events or tasks, finished or not): 409 EVENT_HAS_PARTS; once they are gone it deletes", async () => {
    const parent = await createEvent();
    const ref = { kind: "event", id: parent.id, stageId: parent.stages[0]!.id };
    const childEvent = await createEvent("social_media_manager", { title: `IT EvDel part ${stamp}`, parent: ref });
    const childTask = await as("admin", request(app).post("/api/v1/staff-tasks")).send({ title: "IT EvDel part task", templateId: taskTpl, assigneeId: editor.id, clientId, parent: ref });
    expect(childTask.status, JSON.stringify(childTask.body)).toBe(201);
    const childTaskId = (childTask.body as { task: { id: string } }).task.id;

    expect(out(await del("admin", parent.id))).toEqual([409, "EVENT_HAS_PARTS"]);
    expect((await del("admin", childEvent.id)).status).toBe(204);
    // A task part alone still blocks, even a finished one.
    expect(out(await del("admin", parent.id))).toEqual([409, "EVENT_HAS_PARTS"]);
    expect(await finishTask(app, auth.editor!, childTaskId)).toBe(200);
    expect(out(await del("admin", parent.id))).toEqual([409, "EVENT_HAS_PARTS"]);
    expect((await as("admin", request(app).delete(`/api/v1/staff-tasks/${childTaskId}`))).status).toBe(204);
    expect((await del("admin", parent.id)).status).toBe(204);
  });

  it("deleting the last open part lets its parent move on", async () => {
    const parent = await createEvent();
    const ref = { kind: "event", id: parent.id, stageId: parent.stages[0]!.id };
    const part = await createEvent("social_media_manager", { title: `IT EvDel blocker ${stamp}`, parent: ref });
    const blocked = await as("social_media_manager", request(app).post(`/api/v1/events/${parent.id}/stage`)).send({ stageId: parent.stages[1]!.id, version: parent.version });
    expect(out(blocked)).toEqual([409, "STAGE_CHILDREN_OPEN"]);
    expect((await del("social_media_manager", part.id)).status).toBe(204);
    const moved = await as("social_media_manager", request(app).post(`/api/v1/events/${parent.id}/stage`)).send({ stageId: parent.stages[1]!.id, version: parent.version });
    expect(moved.status, JSON.stringify(moved.body)).toBe(200);
    expect((await del("social_media_manager", parent.id)).status).toBe(204);
  });

  it("an archived client's event can't be deleted (409 CLIENT_ARCHIVED)", async () => {
    const c = await as("social_media_manager", request(app).post("/api/v1/clients")).send({ businessName: `IT EvDel Archived ${stamp}` });
    const other = (c.body as { client: { id: string } }).client.id;
    const e = await createEvent("social_media_manager", { clientId: other });
    expect((await as("admin", request(app).post(`/api/v1/clients/${other}/archive`)).send({})).status).toBe(200);
    expect(out(await del("social_media_manager", e.id))).toEqual([409, "CLIENT_ARCHIVED"]);
    expect(out(await del("admin", e.id))).toEqual([409, "CLIENT_ARCHIVED"]);
    expect(await exists(e.id)).toBe(true);
  });
});

describe("caption and the description switch", () => {
  it("round-trips on create, edit and read; the description is internal by default", async () => {
    const plain = await createEvent();
    expect(plain).toMatchObject({ caption: null, descriptionVisibleToClient: false });

    const e = await createEvent("social_media_manager", { description: "Internal brief", caption: "  Hello #diwali  ", descriptionVisibleToClient: true });
    expect(e).toMatchObject({ caption: "Hello #diwali", descriptionVisibleToClient: true });
    expect((await getEvent("social_media_manager", e.id)).event).toMatchObject({ caption: "Hello #diwali", descriptionVisibleToClient: true });

    const patched = await as("social_media_manager", request(app).patch(`/api/v1/events/${e.id}`)).send({ caption: "New caption", descriptionVisibleToClient: false, version: e.version });
    expect(patched.status, JSON.stringify(patched.body)).toBe(200);
    expect((patched.body as { event: Item }).event).toMatchObject({ caption: "New caption", descriptionVisibleToClient: false });
    const cleared = await as("social_media_manager", request(app).patch(`/api/v1/events/${e.id}`)).send({ caption: "", version: e.version + 1 });
    expect((cleared.body as { event: Item }).event.caption).toBeNull();
  });

  it("is validated: a caption over 5000 characters is a 400, a non-boolean switch too", async () => {
    const bad = (extra: Json) => as("social_media_manager", request(app).post("/api/v1/events")).send({ clientId, templateId: eventTpl, title: "x", type: "other", startsAt: "2031-04-02T10:00:00Z", endsAt: "2031-04-02T11:00:00Z", ...extra });
    expect(out(await bad({ caption: "x".repeat(5001) }))).toEqual([400, "VALIDATION_ERROR"]);
    expect((await bad({ caption: "x".repeat(5000) })).status).toBe(201);
    expect(out(await bad({ descriptionVisibleToClient: "yes" }))).toEqual([400, "VALIDATION_ERROR"]);
    await expect(db.update(events).set({ caption: "x".repeat(5001) }).where(eq(events.clientId, clientId))).rejects.toThrow();
  });

  it("the portal always shows the caption and the description only after staff switch it on", async () => {
    const SECRET = `INTERNAL-DESC-${stamp}`;
    const e = await createEvent("social_media_manager", { description: SECRET, caption: "Caption for the client" });
    const link = await as("social_media_manager", request(app).post(`/api/v1/portal-links/${clientId}`));
    const token = (link.body as { token: string }).token;
    const portalEvent = async () => (await request(app).get(`/api/v1/portal/${token}/events/${e.id}`)).body as { event: { caption: string | null; description: string | null } };

    const before = await request(app).get(`/api/v1/portal/${token}/events/${e.id}`);
    expect(before.status).toBe(200);
    expect((before.body as { event: Json }).event).toMatchObject({ caption: "Caption for the client", description: null });
    expect(JSON.stringify(before.body)).not.toContain(SECRET);
    // Not on the dashboard or the calendar lists either.
    expect(JSON.stringify((await request(app).get(`/api/v1/portal/${token}`)).body)).not.toContain(SECRET);
    expect(JSON.stringify((await request(app).get(`/api/v1/portal/${token}/events?from=2031-03-25T00:00:00Z&to=2031-04-20T00:00:00Z`)).body)).not.toContain(SECRET);

    const on = await as("social_media_manager", request(app).patch(`/api/v1/events/${e.id}`)).send({ descriptionVisibleToClient: true, version: e.version });
    expect(on.status).toBe(200);
    expect((await portalEvent()).event).toMatchObject({ caption: "Caption for the client", description: SECRET });
    expect(JSON.stringify((await request(app).get(`/api/v1/portal/${token}/events?from=2031-03-25T00:00:00Z&to=2031-04-20T00:00:00Z`)).body)).not.toContain(SECRET);

    const off = await as("social_media_manager", request(app).patch(`/api/v1/events/${e.id}`)).send({ descriptionVisibleToClient: false, caption: "", version: e.version + 1 });
    expect(off.status).toBe(200);
    expect((await portalEvent()).event).toEqual(expect.objectContaining({ caption: null, description: null }));
  });
});

// A quick guard that the new columns exist the way the schema mirror says (the migration was applied).
describe("schema", () => {
  it("events has caption and description_visible_to_client", async () => {
    const r = await db.execute(sql`select column_name from information_schema.columns where table_schema = 'public' and table_name = 'events' and column_name in ('caption', 'description_visible_to_client')`);
    expect(r.rows).toHaveLength(2);
  });
});
