import {
  normalizeVisitSchedule,
  scheduleSummary,
} from "../../shared/visit-schedule";
import { RecordActions, RecordDetails } from "./RecordActions";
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
  const [viewing, setViewing] = useState<RouteRecord | null>(null);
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
                  <td>
                    {[
                      ...new Set(
                        route.customers.length
                          ? route.customers.map(
                              (stop) => stop.frequency || route.frequency,
                            )
                          : [route.frequency],
                      ),
                    ]
                      .map(
                        (frequency) =>
                          frequency[0].toUpperCase() + frequency.slice(1),
                      )
                      .join(", ")}
                  </td>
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
                    <RecordActions
                      kind="routes"
                      id={route.id!}
                      name={route.name}
                      active={!!route.active}
                      onView={() => setViewing(route)}
                      onEdit={() => setEditing(route)}
                      onDelete={() => setRemove(route)}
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
        <Empty text="No routes found" />
      )}
      {viewing && (
        <RecordDetails
          title="Route details"
          onClose={() => setViewing(null)}
          fields={[
            ["Route name", viewing.name],
            ["Route code", viewing.code],
            ["Company", viewing.company_name],
            ["Warehouse", viewing.warehouse_name],
            ["Vehicle", viewing.vehicle_name],
            ["Assignment role", viewing.role_name],
            ["Employee", viewing.assignee],
            ["Valid from", viewing.valid_from],
            ["Valid to", viewing.valid_to],
            ["Country", viewing.country || "Not provided"],
            ["State", viewing.state || "Not provided"],
            ["City", viewing.city || "Not provided"],
            [
              "Frequencies",
              ["daily", "weekly", "monthly"]
                .map((frequency) => {
                  const count = viewing.customers.filter(
                    (stop) =>
                      (stop.frequency || viewing.frequency) === frequency,
                  ).length;
                  return `${frequency[0].toUpperCase() + frequency.slice(1)}: ${count}`;
                })
                .join(" · "),
            ],
            ["First visit time", viewing.start_time],
            ["Status", viewing.active ? "Active" : "Inactive"],
          ]}
        >
          <h3>Customers and schedule</h3>
          {viewing.customers.length ? (
            <ol>
              {viewing.customers.map((stop) => (
                <li key={stop.customer_id}>
                  {catalog?.customers.find(
                    (customer) => customer.id === stop.customer_id,
                  )?.name || `Customer ${stop.customer_id}`}{" "}
                  - {scheduleSummary(normalizeVisitSchedule(stop, viewing))} -{" "}
                  {stop.duration} minutes, {stop.priority} priority
                </li>
              ))}
            </ol>
          ) : (
            <p>No customers assigned</p>
          )}
        </RecordDetails>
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
