import { pgTable, uuid, text, integer, smallint, boolean, timestamp } from "drizzle-orm/pg-core";
import type { ApproverToken } from "../../../domain";
import type { EventState, EventType } from "../domain/event.entity";

/**
 * The Events module owns `events`, `event_stages`, `event_stage_history`.
 * Mirrors supabase/migrations/20261013000004_stage_templates_events.sql for
 * typed queries only (the composite current-stage FK, CHECKs, indexes and
 * RLS live there).
 */
export const events = pgTable("events", {
  id: uuid("id").primaryKey().defaultRandom(),
  clientId: uuid("client_id").notNull(),
  title: text("title").notNull(),
  type: text("type").notNull().$type<EventType>(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  timeZone: text("time_zone").notNull(),
  location: text("location"),
  description: text("description"),
  /** Round 6 (20261127000001): "Caption / content", always shown to the client in the portal (<= 5000 chars). */
  caption: text("caption"),
  /** Round 6: the client sees the description in the portal only while this is true. */
  descriptionVisibleToClient: boolean("description_visible_to_client").notNull().default(false),
  assignedTeam: uuid("assigned_team").array().notNull().default([]),
  templateId: uuid("template_id"),
  templateName: text("template_name").notNull(),
  currentStageId: uuid("current_stage_id"),
  stageCount: integer("stage_count").notNull(),
  state: text("state").notNull().$type<EventState>().default("active"),
  /** When the 2-hour start reminder went out; cleared when starts_at changes (Phase 2 reminders). */
  remindedAt: timestamp("reminded_at", { withTimezone: true }),
  /**
   * Round 4 (20261105000001): the parent this event is a part of -- at most one of the two -- and the parent's stage it hangs on
   * (the pair is kept together by the API). `depth` 1 = top level; goes stale harmlessly if a parent task is deleted.
   */
  parentEventId: uuid("parent_event_id"),
  parentTaskId: uuid("parent_task_id"),
  parentEventStageId: uuid("parent_event_stage_id"),
  parentTaskStageId: uuid("parent_task_stage_id"),
  depth: smallint("depth").notNull().default(1),
  version: integer("version").notNull().default(1),
  createdBy: uuid("created_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const eventStages = pgTable("event_stages", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull(),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  /** Round 3: copied from the template's stage at creation (20261104000001); empty = no approval needed. */
  approvers: text("approvers").array().notNull().$type<ApproverToken[]>().default([]),
});

export const eventStageHistory = pgTable("event_stage_history", {
  id: uuid("id").primaryKey().defaultRandom(),
  eventId: uuid("event_id").notNull(),
  fromStageId: uuid("from_stage_id"),
  toStageId: uuid("to_stage_id").notNull(),
  note: text("note"),
  visibleToClient: boolean("visible_to_client").notNull().default(false),
  changedBy: uuid("changed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
