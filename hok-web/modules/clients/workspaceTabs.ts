/**
 * The client workspace's tab ids and the `?tab=` check. Kept out of the "use client"
 * workspace component: the server page calls isWorkspaceTab(), and a function exported
 * from a client module can't be called on the server (it made every `?tab=` link a 500).
 */
export const WORKSPACE_TAB_IDS = ["overview", "events", "calendar", "todos", "assets", "portal"] as const;
export type WorkspaceTabId = (typeof WORKSPACE_TAB_IDS)[number];

export function isWorkspaceTab(value: string): value is WorkspaceTabId {
  return (WORKSPACE_TAB_IDS as readonly string[]).includes(value);
}
