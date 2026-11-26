import { useState } from "react";
import { api, messageOf } from "../data";
import { useResource, Feedback, PageHeading, Modal, Empty } from "./common";
import type { Catalog, Master } from "./models";

const kinds = [
  ["company", "Companies"],
  ["warehouse", "Warehouses"],
  ["vehicle", "Vehicles"],
  ["role", "Employee roles"],
  ["stockist", "Stockists"],
] as const;
export function Masters() {
  const { data, error, setError, reload } =
    useResource<Catalog>("/admin/catalog");
  const [kind, setKind] = useState<Master["kind"]>("company");
  const [editing, setEditing] = useState<Partial<Master> | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await api("/admin/masters", {
        ...values,
        id: editing?.id,
        kind: editing?.kind,
        company_id: Number(values.company_id) || null,
        active: values.active === "on",
      });
      setEditing(null);
      setNotice("Master record saved");
      await reload();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  const rows = data?.masters.filter((master) => master.kind === kind) || [];
  return (
    <>
      <PageHeading
        title="Master data"
        description="Maintain the records used by customers and routes"
      >
        <button
          className="primary"
          onClick={() => {
            setError("");
            setEditing({ kind, active: 1 });
          }}
        >
          Add record
        </button>
      </PageHeading>
      <Feedback error={!editing ? error : ""} notice={notice} />
      <nav className="visit-tabs" aria-label="Master types">
        {kinds.map(([value, label]) => (
          <button
            key={value}
            className={kind === value ? "selected" : ""}
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
          >
            {label}
          </button>
        ))}
      </nav>
      {rows.length ? (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Company</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((master) => (
                <tr key={master.id}>
                  <td>{master.name}</td>
                  <td>{master.company_name || "—"}</td>
                  <td>
                    <span
                      className={`status ${master.active ? "active" : "missed"}`}
                    >
                      {master.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <button
                      className="secondary"
                      onClick={() => {
                        setError("");
                        setEditing(master);
                      }}
                    >
                      Edit record
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty />
      )}
      {editing && (
        <Modal
          title={`${editing.id ? "Edit" : "Add"} ${editing.kind}`}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={save}>
            <Feedback error={error} />
            <label>
              Name
              <input
                name="name"
                defaultValue={editing.name}
                required
                maxLength={100}
              />
            </label>
            {["warehouse", "vehicle", "stockist"].includes(
              editing.kind || "",
            ) && (
              <label>
                Company
                <select
                  name="company_id"
                  defaultValue={editing.company_id || ""}
                  required
                  disabled={!!editing.id}
                >
                  <option value="">Select company</option>
                  {data?.masters
                    .filter(
                      (master) => master.kind === "company" && master.active,
                    )
                    .map((master) => (
                      <option key={master.id} value={master.id}>
                        {master.name}
                      </option>
                    ))}
                </select>
                {editing.id && (
                  <input
                    type="hidden"
                    name="company_id"
                    value={editing.company_id || ""}
                  />
                )}
              </label>
            )}
            <label className="check-label">
              <input
                name="active"
                type="checkbox"
                defaultChecked={!!editing.active}
              />
              Active record
            </label>
            <p className="subtle small">
              Company and type stay fixed after creation. Referenced records are
              deactivated only when their dependents are safe.
            </p>
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : "Save record"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
