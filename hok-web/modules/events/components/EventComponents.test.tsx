import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { EventDetail } from "../../../lib/domain";
import { DeleteEventPanel } from "./DeleteEventDialog";
import { EventForm } from "./EventForm";

const noop = async () => null;

describe("DeleteEventPanel", () => {
  const html = renderToStaticMarkup(<DeleteEventPanel eventTitle="Brand shoot" onClose={() => {}} onConfirm={noop} />);
  it("asks, names the event and says what is erased and what is kept", () => {
    expect(html).toContain("Delete this event permanently?");
    expect(html).toContain("Brand shoot");
    expect(html).toContain("stages, history and approvals are erased");
    expect(html).toContain("Shared files, client comments, to-dos and tasks are kept, but no longer linked to it");
    expect(html).toContain("This can&#x27;t be undone.");
  });
  it("has a danger 'Delete permanently' button and a Cancel", () => {
    expect(html).toContain("Delete permanently");
    expect(html).toContain("Cancel");
    expect(html).not.toContain('role="alert"');
  });
});

const event = (over: Partial<EventDetail> = {}): EventDetail =>
  ({
    id: "e1",
    clientId: "c1",
    clientName: "Chai Point",
    ownerId: "o1",
    title: "Brand shoot",
    type: "shoot",
    startsAt: "2026-11-20T04:30:00Z",
    endsAt: "2026-11-20T06:30:00Z",
    timeZone: "Asia/Kolkata",
    location: null,
    state: "active",
    templateName: "Shoot",
    currentStageId: "s1",
    currentStageName: "Plan",
    currentStagePosition: 1,
    stageCount: 3,
    version: 1,
    description: "Internal notes",
    caption: "Fresh chai, fresh start",
    descriptionVisibleToClient: false,
    createdById: "u1",
    canDelete: true,
    assignedTeam: [],
    team: [],
    ...over,
  }) as EventDetail;

const form = (e?: EventDetail) => renderToStaticMarkup(<EventForm event={e} clientTimeZone="Asia/Kolkata" submitLabel="Save" onSubmit={noop} />);

describe("EventForm round-6 fields", () => {
  it("has the 'Show the description to the client' switch (off by default) with its hint", () => {
    const html = form();
    expect(html).toContain('role="switch"');
    expect(html).toContain("Show the description to the client");
    expect(html).toContain("Off: only your team sees it.");
    expect(html).toMatch(/role="switch"[^>]*aria-checked="false"|aria-checked="false"[^>]*role="switch"/);
  });
  it("has the Caption / content field with its hint", () => {
    const html = form();
    expect(html).toContain("Caption / content");
    expect(html).toContain('id="ev-caption"');
    expect(html).toContain('maxLength="5000"');
    expect(html).toContain("The client sees this in the portal, for example the post caption.");
  });
  it("loads the saved caption and switch when editing", () => {
    const html = form(event({ descriptionVisibleToClient: true }));
    expect(html).toContain("Fresh chai, fresh start");
    expect(html).toMatch(/aria-checked="true"/);
  });
  it("shows the counter only near the limit", () => {
    expect(form(event())).not.toContain("caption-counter");
    expect(form(event({ caption: "x".repeat(4600) }))).toContain("4600/5000");
  });
});
