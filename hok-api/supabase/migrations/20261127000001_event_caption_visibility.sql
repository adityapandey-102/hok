-- Round 6: an event's "Caption / content" (always shown to the client in the portal) and a switch
-- that makes its description visible to the client too (the description is internal by default).
--
-- ADDITIVE ONLY: both columns are new and nullable / defaulted, so the old API runs unchanged against
-- this schema. Event DELETE needs no schema change: event_stages, event_stage_history and
-- stage_approvals already cascade, and assets, client_comments, client_todos and staff_tasks set
-- their event_id to null.

alter table public.events add column caption text check (length(caption) <= 5000);
alter table public.events add column description_visible_to_client boolean not null default false;
