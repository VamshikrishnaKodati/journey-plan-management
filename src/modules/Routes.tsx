import { useState } from "react";
import { api, messageOf } from "../data";
import { useResource, Feedback, PageHeading, Modal, Empty } from "./common";
import { RouteWizard } from "./RouteWizard";
import type { Catalog, RouteRecord } from "./models";

export function Routes({ date }: { date: string }) {
  const {
    data: routes,
    error,
    setError,
    reload,
  } = useResource<RouteRecord[]>("/admin/routes");
  const { data: catalog, error: catalogError } =
    useResource<Catalog>("/admin/catalog");
  const [editing, setEditing] = useState<RouteRecord | null | undefined>(
    undefined,
  );
  const [remove, setRemove] = useState<RouteRecord | null>(null);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  async function deleteRoute() {
    if (!remove) return;
    setBusy(true);
    try {
      await api(`/admin/routes/${remove.id}/delete`, {});
      setRemove(null);
      setNotice("Route removed. Visit history is preserved.");
      await reload();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  if (editing !== undefined && catalog)
    return (
      <RouteWizard
        initial={editing || undefined}
        catalog={catalog}
        date={date}
        onClose={() => setEditing(undefined)}
        onSaved={() => {
          setEditing(undefined);
          setNotice("Route saved");
          reload();
        }}
      />
    );
  const filtered =
    routes?.filter((route) =>
      `${route.name} ${route.code} ${route.assignee}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) || [];
  return (
    <>
      <PageHeading
        title="Routes"
        description={`${routes?.length || 0} reusable routes`}
      >
        <button
          className="primary"
          disabled={!catalog}
          onClick={() => setEditing(null)}
        >
          Create route
        </button>
      </PageHeading>
      <Feedback error={error || catalogError} notice={notice} />
      <label className="module-search">
        Search routes
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name, code, or employee"
        />
      </label>
      {filtered.length ? (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Route name</th>
                <th>Code</th>
                <th>Company</th>
                <th>Valid period</th>
                <th>Frequency</th>
                <th>Status</th>
                <th>Assigned to</th>
                <th>Customers</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((route) => (
                <tr key={route.id}>
                  <td>{route.name}</td>
                  <td className="mono">{route.code}</td>
                  <td>{route.company_name}</td>
                  <td>
                    {route.valid_from} – {route.valid_to}
                  </td>
                  <td>{route.frequency === "daily" ? "Daily" : "Weekly"}</td>
                  <td>
                    <span
                      className={`status ${route.active ? "active" : "missed"}`}
                    >
                      {route.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>{route.assignee}</td>
                  <td>{route.customer_count}</td>
                  <td>
                    <div className="row-actions">
                      <button
                        className="secondary"
                        onClick={() => setEditing(route)}
                      >
                        Edit route
                      </button>
                      <button
                        className="danger"
                        onClick={() => setRemove(route)}
                      >
                        Delete route
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="No routes found" />
      )}
      {remove && (
        <Modal title="Delete route" onClose={() => setRemove(null)}>
          <Feedback error={error} />
          <p>
            Remove <strong>{remove.name}</strong> from active routes? Current
            and future assignments will be cancelled. Recorded visits remain
            available in Track Progress.
          </p>
          <div className="wizard-actions">
            <button className="secondary" onClick={() => setRemove(null)}>
              Keep route
            </button>
            <button className="danger" onClick={deleteRoute} disabled={busy}>
              Confirm delete
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
