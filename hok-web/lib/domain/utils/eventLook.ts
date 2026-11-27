/**
 * How an event's status looks, one rule for every screen (round 6). Completed and
 * cancelled used to look the same (both struck through); now only cancelled is struck.
 *
 *   completed  green "Completed" pill with a check, no strike-through
 *   cancelled  red "Cancelled" pill, struck through and muted
 *   postponed  amber "Postponed" pill, dashed chip border
 *   active     the plain look (the stage / upcoming pills say the rest)
 */
export type EventLook = "active" | "completed" | "cancelled" | "postponed";

/** Completed = an active event on its last stage (or a calendar item already flagged `done`). */
export function eventLook(e: { state: "active" | "cancelled" | "postponed"; currentStagePosition?: number; stageCount?: number; done?: boolean }): EventLook {
  if (e.state === "cancelled") return "cancelled";
  if (e.state === "postponed") return "postponed";
  if (e.done) return "completed";
  if (e.stageCount !== undefined && e.stageCount > 0 && e.currentStagePosition === e.stageCount) return "completed";
  return "active";
}

/** The pill wording and tone of a look; `null` for a plain active event (the callers show their own pills then). */
export function eventLookPill(look: EventLook): { label: string; tone: "green" | "red" | "amber" } | null {
  switch (look) {
    case "completed":
      return { label: "Completed", tone: "green" };
    case "cancelled":
      return { label: "Cancelled", tone: "red" };
    case "postponed":
      return { label: "Postponed", tone: "amber" };
    default:
      return null;
  }
}

/** Title classes per look: only a cancelled title is struck through. */
export function eventTitleClass(look: EventLook): string {
  return look === "cancelled" ? "line-through opacity-60" : "";
}
