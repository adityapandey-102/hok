import { describe, expect, it } from "vitest";
import { isWorkspaceTab } from "./workspaceTabs";

describe("isWorkspaceTab", () => {
  it("accepts the workspace's tabs and nothing else", () => {
    for (const id of ["overview", "events", "calendar", "todos", "assets", "portal"]) expect(isWorkspaceTab(id)).toBe(true);
    expect(isWorkspaceTab("billing")).toBe(false);
    expect(isWorkspaceTab("")).toBe(false);
  });
});
