"use client";

import { useState } from "react";
import { Modal } from "../../../components/ui/Modal";
import { Button } from "../../../components/ui/Button";
import { Icon } from "../../../components/ui/Icon";

/**
 * "Delete this event permanently?" (round 6). Not the shared ConfirmDialog because the
 * answer comes from the API (it refuses while the event has parts), and that message
 * belongs inside the dialog, which stays open. `onConfirm` returns the error text, or null once deleted.
 */
export function DeleteEventDialog({
  open,
  eventTitle,
  onClose,
  onConfirm,
}: {
  open: boolean;
  eventTitle: string;
  onClose: () => void;
  onConfirm: () => Promise<string | null>;
}) {
  return (
    <Modal open={open} onClose={onClose} labelledBy="delete-event-title" describedBy="delete-event-body" panelClassName="sm:max-w-md">
      {open && <DeleteEventPanel eventTitle={eventTitle} onClose={onClose} onConfirm={onConfirm} />}
    </Modal>
  );
}

export function DeleteEventPanel({ eventTitle, onClose, onConfirm }: { eventTitle: string; onClose: () => void; onConfirm: () => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirm() {
    setBusy(true);
    setError(null);
    const message = await onConfirm();
    if (message) {
      setError(message);
      setBusy(false);
    }
  }

  return (
    <div className="p-5 sm:p-6">
      <h2 id="delete-event-title" className="font-serif text-lg text-text-primary">
        Delete this event permanently?
      </h2>
      <div id="delete-event-body" className="mt-2 flex flex-col gap-2 text-sm text-text-secondary">
        <p className="font-medium break-words text-text-primary">{eventTitle}</p>
        <ul className="list-disc space-y-1 pl-5">
          <li>Its stages, history and approvals are erased.</li>
          <li>Shared files, client comments, to-dos and tasks are kept, but no longer linked to it.</li>
        </ul>
        <p className="font-semibold text-text-primary">This can&apos;t be undone.</p>
      </div>
      {error && (
        <p role="alert" className="mt-3 flex items-start gap-2 rounded-app border border-error/30 bg-error-bg p-3 text-sm text-error">
          <Icon name="alert" size={16} className="mt-0.5 shrink-0" /> <span>{error}</span>
        </p>
      )}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button variant="danger" disabled={busy} onClick={confirm}>
          <Icon name="trash" size={16} /> {busy ? "Deleting…" : "Delete permanently"}
        </Button>
      </div>
    </div>
  );
}
