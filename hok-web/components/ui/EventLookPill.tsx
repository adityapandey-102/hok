import { eventLookPill, type EventLook } from "../../lib/domain/utils/eventLook";
import { StatusPill } from "./StatusPill";

/**
 * The status pill of an event (round 6): green "Completed" with a check, red
 * "Cancelled", amber "Postponed". A plain active event draws nothing, unless the
 * staff lists pass `activeLabel` (they show a gray "Active").
 */
export function EventLookPill({ look, activeLabel }: { look: EventLook; activeLabel?: string }) {
  const pill = eventLookPill(look);
  if (!pill) return activeLabel ? <StatusPill label={activeLabel} tone="gray" /> : null;
  return <StatusPill label={pill.label} tone={pill.tone} icon={look === "completed" ? "check" : undefined} />;
}
