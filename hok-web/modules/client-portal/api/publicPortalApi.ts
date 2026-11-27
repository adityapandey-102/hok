/**
 * The client portal's only HTTP calls (M8). Called from the CLIENT's browser,
 * straight to hok-api's public /portal/:token endpoints: no session, no
 * cookies, no Supabase. Calling from the browser (not the Next server) means
 * the API's per-IP rate limits key on the real visitor, and the token never
 * passes through this app's server logs. Shapes mirror hok-api's openapi.yaml
 * (PortalDashboard, PortalEvent, PortalComment).
 */
const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL!;

export interface PortalStage {
  position: number;
  name: string;
}

export interface PortalEvent {
  id: string;
  title: string;
  type: string;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  location: string | null;
  state: "active" | "cancelled" | "postponed";
  stages: PortalStage[];
  currentStagePosition: number;
  stageCount: number;
  /** A request is waiting for the client's approval on this event (round 5: on every event, not just the current one). */
  awaitingYourApproval: boolean;
  /** The step that approval is for. */
  approvalStagePosition: number | null;
  /** Files shared with the client on this event. */
  fileCount: number;
  /** Shared files per step (only steps with at least one; files without a step are not listed). */
  fileStages: { position: number; count: number }[];
  /** When the newest shared file was added. */
  latestFileAt: string | null;
}

/** A link the staff chose to share with the client on one event (internal fields never come this way). */
export interface PortalAsset {
  id: string;
  title: string;
  url: string;
  type: string;
  stageName: string | null;
  stagePosition: number | null;
  createdAt: string;
}

/** A request for the client's approval of the event's current stage. No staff names ever come with it. */
export interface PortalPendingApproval {
  id: string;
  version: number;
  stageName: string;
  requestNote: string | null;
  requestLink: string | null;
  requestedAt: string;
}

export interface PortalApprovalHistoryEntry {
  stageName: string;
  status: "approved" | "changes_requested";
  decidedVia: "staff" | "portal" | null;
  decidedAt: string | null;
  decisionComment: string | null;
}

export interface PortalEventDetail extends PortalEvent {
  /** Round 6: the post caption / content the staff wrote for the client (absent when empty). */
  caption?: string | null;
  /** Round 6: the description, only when the staff chose to show it to the client. */
  description?: string | null;
  updates: { stageName: string; note: string | null; createdAt: string }[];
  pendingApproval?: PortalPendingApproval | null;
  /** Decided approvals of stages the client approves, newest first (at most 20). */
  approvalHistory?: PortalApprovalHistoryEntry[];
  /** Newest first, at most 100. */
  assets: PortalAsset[];
}

export interface PortalDashboard {
  client: { businessName: string; logoUrl: string | null; timeZone: string };
  manager: { firstName: string };
  current: PortalEvent | null;
  upcoming: PortalEvent[];
  recent: PortalEvent[];
  /** What needs the client: every approval waiting (oldest first, max 20) and files shared in the last 30 days (newest first, max 12). */
  attention: PortalAttention;
}

export interface PortalAttentionApproval {
  eventId: string;
  eventTitle: string;
  stageName: string;
  stagePosition: number;
  requestedAt: string;
}

export interface PortalAttentionFile {
  id: string;
  title: string;
  url: string;
  type: string;
  eventId: string;
  eventTitle: string;
  stageName: string | null;
  stagePosition: number | null;
  createdAt: string;
}

export interface PortalAttention {
  approvals: PortalAttentionApproval[];
  files: PortalAttentionFile[];
}

export type PortalCommentStatus = "received" | "in_progress" | "solved";

export interface PortalComment {
  id: string;
  eventId: string | null;
  eventTitle: string | null;
  body: string;
  status: PortalCommentStatus;
  reply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

/** An API failure, with the stable code to branch on (never the message). */
export class PortalApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

async function call<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}/portal/${encodeURIComponent(token)}${path}`, {
      ...init,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new PortalApiError("We couldn't reach the server. Check your connection and try again.", 0, null);
  }
  const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
  if (!res.ok) throw new PortalApiError(body?.error ?? "Something went wrong.", res.status, body?.code ?? null);
  return body as T;
}

export const publicPortalApi = {
  dashboard: (token: string) => call<PortalDashboard>(token, ""),
  events: (token: string, from: string, to: string) =>
    call<{ events: PortalEvent[]; timeZone: string }>(token, `/events?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`),
  event: (token: string, eventId: string) => call<{ event: PortalEventDetail }>(token, `/events/${encodeURIComponent(eventId)}`),
  /** The client's comments, newest first; `eventId` limits them to one event (404 EVENT_NOT_FOUND when it is not theirs). */
  comments: (token: string, limit = 20, offset = 0, eventId?: string) =>
    call<{ comments: PortalComment[]; total: number }>(token, `/comments?limit=${limit}&offset=${offset}${eventId ? `&eventId=${encodeURIComponent(eventId)}` : ""}`),
  /** The client's decision on a pending approval. Changes need a comment (the API refuses otherwise). */
  decideApproval: (token: string, approvalId: string, payload: { version: number; decision: "approve" | "changes"; comment?: string }) =>
    call<{ ok: true }>(token, `/approvals/${encodeURIComponent(approvalId)}`, { method: "POST", body: JSON.stringify(payload) }),
  postComment: (token: string, body: string, eventId: string | null) =>
    call<{ comment: PortalComment }>(token, "/comments", { method: "POST", body: JSON.stringify(eventId ? { body, eventId } : { body }) }),
};

/** The portal link's own error code: unknown, replaced, switched off, or the client was archived. */
export const LINK_INVALID = "PORTAL_LINK_INVALID";
