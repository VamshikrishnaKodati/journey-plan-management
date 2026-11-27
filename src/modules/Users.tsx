import { RecordActions, RecordDetails } from "./RecordActions";
import { useState } from "react";
import { api, messageOf, type User } from "../data";
import { useResource, Feedback, PageHeading, Modal, Empty } from "./common";
import type { Catalog, Employee } from "./models";

export function Users({ user }: { user: User }) {
  const { data, error, setError, reload } =
    useResource<Catalog>("/admin/catalog");
  const [editing, setEditing] = useState<Partial<Employee> | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState<Employee | null>(null);
  const [busy, setBusy] = useState(false);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError("");
    try {
      await api("/admin/users", {
        ...values,
        id: editing?.id,
        active: editing?.id ? !!editing.active : values.active === "on",
        employee_role_id: Number(values.employee_role_id) || null,
      });
      setEditing(null);
      setNotice("User saved");
      await reload();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  const rows =
    data?.users.filter((person) =>
      `${person.name} ${person.username}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) || [];
  return (
    <>
      <PageHeading
        title="Users"
        description="Manage accounts, access, and route assignment roles"
      >
        <button
          className="primary"
          onClick={() => {
            setError("");
            setEditing({ role: "sales", active: 1 });
          }}
        >
          Add user
        </button>
      </PageHeading>
      <Feedback error={!editing ? error : ""} notice={notice} />
      <label className="module-search">
        Search users
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name or username"
        />
      </label>
      {rows.length ? (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Username</th>
                <th>Access</th>
                <th>Employee role</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((person) => (
                <tr key={person.id}>
                  <td>
                    {person.name}
                    {person.id === user.id && (
                      <span className="subtle small"> · You</span>
                    )}
                  </td>
                  <td>{person.username}</td>
                  <td>
                    {person.role === "admin" ? "Administrator" : "Van sales"}
                  </td>
                  <td>{person.employee_role || "—"}</td>
                  <td>
                    <span
                      className={`status ${person.active ? "active" : "missed"}`}
                    >
                      {person.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <RecordActions
                      kind="users"
                      id={person.id}
                      name={person.name}
                      active={!!person.active}
                      onView={() => setViewing(person)}
                      onEdit={() => {
                        setError("");
                        setEditing(person);
                      }}
                      canChangeStatus={person.id !== user.id}
                      onChanged={async (message) => {
                        setNotice(message);
                        await reload();
                      }}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty />
      )}
      {viewing && (
        <RecordDetails
          title="User details"
          onClose={() => setViewing(null)}
          fields={[
            ["Name", viewing.name],
            ["Username", viewing.username],
            [
              "Access role",
              viewing.role === "admin" ? "Administrator" : "Van sales",
            ],
            ["Employee role", viewing.employee_role],
            ["Status", viewing.active ? "Active" : "Inactive"],
          ]}
        />
      )}
      {editing && (
        <Modal
          title={editing.id ? "Edit user" : "Add user"}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={save}>
            <Feedback error={error} />
            <div className="form-grid">
              <label>
                Full name
                <input
                  name="name"
                  defaultValue={editing.name}
                  required
                  maxLength={100}
                />
              </label>
              <label>
                Username
                <input
                  name="username"
                  defaultValue={editing.username}
                  required
                  pattern="[A-Za-z0-9_.-]{3,100}"
                  minLength={3}
                  maxLength={100}
                  autoComplete="off"
                />
              </label>
              <label>
                Access role
                <select
                  name="role"
                  value={editing.role}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      role: event.target.value as Employee["role"],
                    })
                  }
                >
                  <option value="sales">Van sales</option>
                  <option value="admin">Administrator</option>
                </select>
              </label>
              {editing.role === "sales" && (
                <label>
                  Employee role
                  <select
                    name="employee_role_id"
                    defaultValue={editing.employee_role_id || ""}
                    required
                  >
                    <option value="">Select role</option>
                    {data?.masters
                      .filter(
                        (master) => master.kind === "role" && master.active,
                      )
                      .map((master) => (
                        <option key={master.id} value={master.id}>
                          {master.name}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              <label>
                {editing.id ? "New password (leave blank to keep)" : "Password"}
                <input
                  type="password"
                  name="password"
                  autoComplete="new-password"
                  minLength={10}
                  maxLength={200}
                  required={!editing.id}
                />
              </label>
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                name="active"
                defaultChecked={!!editing.active}
                disabled={!!editing.id}
              />
              Active account
            </label>
            {editing.id && (
              <p className="subtle small">
                Change status from the listing's Actions menu.
              </p>
            )}
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : "Save user"}
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}
