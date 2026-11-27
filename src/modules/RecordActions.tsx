import { useState, type ReactNode } from "react";
import { ActionMenu } from "./ActionMenu";
import { api, messageOf } from "../data";
import { Feedback, Modal } from "./common";

export function RecordDetails({
  title,
  fields,
  children,
  onClose,
}: {
  title: string;
  fields: [string, ReactNode][];
  children?: ReactNode;
  onClose: () => void;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <dl className="record-details">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value === null || value === undefined || value === ""
                ? "—"
                : value}
            </dd>
          </div>
        ))}
      </dl>
      {children}
    </Modal>
  );
}

export function RecordActions({
  kind,
  id,
  name,
  active,
  onView,
  onEdit,
  onChanged,
  canChangeStatus = true,
  onDelete,
}: {
  kind: "routes" | "customers" | "users" | "masters" | "plans";
  id: number;
  name: string;
  active: boolean;
  onView: () => void;
  onEdit?: () => void;
  onChanged: (message: string) => void | Promise<void>;
  canChangeStatus?: boolean;
  onDelete?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const verb = active ? "Deactivate" : "Activate";
  async function changeStatus() {
    setBusy(true);
    setError("");
    try {
      await api(`/admin/records/${kind}/${id}/status`, { active: !active });
      await onChanged(`${name} ${active ? "deactivated" : "activated"}`);
      setConfirm(false);
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <ActionMenu
        name={name}
        actions={[
          { label: "View", onSelect: onView },
          ...(onEdit ? [{ label: "Edit", onSelect: onEdit }] : []),
          ...(canChangeStatus
            ? [
                {
                  label: verb,
                  onSelect: () => {
                    setError("");
                    setConfirm(true);
                  },
                },
              ]
            : []),
          ...(onDelete
            ? [{ label: "Delete", onSelect: onDelete, danger: true }]
            : []),
        ]}
      />
      {confirm && (
        <Modal
          title={`${verb} record`}
          onClose={() => {
            if (!busy) setConfirm(false);
          }}
        >
          <Feedback error={error} />
          <p>
            {verb} <strong>{name}</strong>?
          </p>
          <p className="subtle">
            {active
              ? "New use of this record will be paused. Existing visit and order history will be preserved."
              : "This record will be available for eligible assignments again. Existing history will be preserved."}
          </p>
          <div className="wizard-actions">
            <button
              type="button"
              className="secondary"
              disabled={busy}
              onClick={() => setConfirm(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={active ? "danger" : "primary"}
              disabled={busy}
              onClick={changeStatus}
            >
              {busy ? "Updating…" : `Confirm ${verb.toLowerCase()}`}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
