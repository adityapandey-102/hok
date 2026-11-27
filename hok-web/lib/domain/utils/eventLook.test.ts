import { describe, expect, it } from "vitest";
import { eventLook, eventLookPill, eventTitleClass } from "./eventLook";

describe("eventLook", () => {
  it("is active mid-way", () => {
    expect(eventLook({ state: "active", currentStagePosition: 2, stageCount: 5 })).toBe("active");
  });
  it("is completed on the last stage", () => {
    expect(eventLook({ state: "active", currentStagePosition: 5, stageCount: 5 })).toBe("completed");
  });
  it("is completed when the calendar item says done", () => {
    expect(eventLook({ state: "active", done: true })).toBe("completed");
  });
  it("is active when the stage numbers are missing", () => {
    expect(eventLook({ state: "active" })).toBe("active");
    expect(eventLook({ state: "active", currentStagePosition: 0, stageCount: 0 })).toBe("active");
  });
  it("cancelled and postponed win over the stage", () => {
    expect(eventLook({ state: "cancelled", currentStagePosition: 5, stageCount: 5 })).toBe("cancelled");
    expect(eventLook({ state: "postponed", currentStagePosition: 5, stageCount: 5, done: true })).toBe("postponed");
  });
});

describe("eventLookPill and eventTitleClass", () => {
  it("gives each look its pill", () => {
    expect(eventLookPill("completed")).toEqual({ label: "Completed", tone: "green" });
    expect(eventLookPill("cancelled")).toEqual({ label: "Cancelled", tone: "red" });
    expect(eventLookPill("postponed")).toEqual({ label: "Postponed", tone: "amber" });
    expect(eventLookPill("active")).toBeNull();
  });
  it("strikes only a cancelled title", () => {
    expect(eventTitleClass("cancelled")).toContain("line-through");
    expect(eventTitleClass("completed")).toBe("");
    expect(eventTitleClass("postponed")).toBe("");
    expect(eventTitleClass("active")).toBe("");
  });
});
