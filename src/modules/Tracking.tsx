import { useState } from "react";
import { money } from "../data";
import { statuses } from "../ui";
import {
  useResource,
  Feedback,
  PageHeading,
  Modal,
  Empty,
  downloadText,
} from "./common";
import type { Catalog, ProgressData, ProgressStop } from "./models";

export function Tracking({ today }: { today: string }) {
  const [date, setDate] = useState(today);
  const [userId, setUserId] = useState("");
  const [status, setStatus] = useState("all");
  const [planId, setPlanId] = useState("");
  const [selected, setSelected] = useState<ProgressStop | null>(null);
  const { data, error, busy, reload } = useResource<ProgressData>(
    `/admin/progress?date=${date}&userId=${userId}`,
  );
  const { data: catalog } = useResource<Catalog>("/admin/catalog");
  const rows =
    data?.stops.filter(
      (stop) =>
        (status === "all" ||
          (status === "unplanned"
            ? !!stop.unplanned
            : stop.status === status)) &&
        (!planId || String(stop.plan_id) === planId),
    ) || [];
  async function exportRows() {
    const { default: Papa } = await import("papaparse");
    downloadText(
      `visit-progress-${date}.csv`,
      Papa.unparse(
        rows.map((stop) => ({
          ...stop,
          sales_inr: (stop.sales_cents / 100).toFixed(2),
        })),
        {
          columns: [
            "name",
            "code",
            "plan_name",
            "assignee",
            "status",
            "scheduled_time",
            "updated_at",
            "notes",
            "sales_inr",
          ],
          escapeFormulae: true,
        },
      ),
    );
  }
  return (
    <>
      <PageHeading
        title="Track Progress"
        description="Review scheduled visits, recorded outcomes, and sales"
      >
        <button className="secondary" onClick={reload} disabled={busy}>
          Refresh progress
        </button>
        <button
          className="secondary"
          disabled={!rows.length}
          onClick={exportRows}
        >
          Export progress CSV
        </button>
      </PageHeading>
      <Feedback error={error} />
      <div className="filter-bar panel">
        <label>
          Visit date
          <input
            type="date"
            value={date}
            required
            onChange={(event) => {
              if (event.target.value) {
                setDate(event.target.value);
                setPlanId("");
              }
            }}
          />
        </label>
        <label>
          Salesperson
          <select
            value={userId}
            onChange={(event) => {
              setUserId(event.target.value);
              setPlanId("");
            }}
          >
            <option value="">All salespeople</option>
            {catalog?.users
              .filter((user) => user.role === "sales")
              .map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Journey Plan
          <select
            value={planId}
            onChange={(event) => setPlanId(event.target.value)}
          >
            <option value="">All plans</option>
            {data?.plans.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} · {plan.assignee}
              </option>
            ))}
          </select>
        </label>
        <label>
          Visit outcome
          <select
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            {statuses.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
            <option value="unplanned">Unplanned</option>
          </select>
        </label>
      </div>
      <section className="tracking-plans" aria-label="Plan progress">
        {data?.plans.map((plan) => (
          <article className="panel" key={plan.id}>
            <div className="section-title">
              <h2>{plan.name}</h2>
              <span className={`status ${plan.status}`}>
                {plan.status === "active" ? "Active" : "Draft / inactive"}
              </span>
            </div>
            <p className="subtle">{plan.assignee}</p>
            <progress
              value={plan.total - plan.pending}
              max={Math.max(1, plan.total)}
              aria-label={`Progress for ${plan.name}`}
            />
            <div className="tracking-numbers">
              <span>{plan.total} total</span>
              <span>{plan.visited} visited</span>
              <span>{plan.pending} pending</span>
              <span>{plan.missed} missed</span>
              <span>{plan.zero_sales} zero sales</span>
            </div>
          </article>
        ))}
      </section>
      {rows.length ? (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Customer</th>
                <th>Route / plan</th>
                <th>Employee</th>
                <th>Schedule</th>
                <th>Outcome</th>
                <th>Sales</th>
                <th>Last updated</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((stop) => (
                <tr key={stop.id}>
                  <td>
                    {stop.name}
                    <small>
                      {stop.code}
                      {stop.unplanned ? " · Unplanned" : ""}
                    </small>
                  </td>
                  <td>{stop.plan_name}</td>
                  <td>{stop.assignee}</td>
                  <td>{stop.scheduled_time || "Unscheduled"}</td>
                  <td>
                    <span className={`status ${stop.status}`}>
                      {
                        statuses.find((item) => item.value === stop.status)
                          ?.label
                      }
                    </span>
                  </td>
                  <td>{money(stop.sales_cents)}</td>
                  <td>
                    {stop.updated_at
                      ? new Date(stop.updated_at).toLocaleString("en-IN")
                      : "Not recorded"}
                  </td>
                  <td>
                    <button
                      className="secondary"
                      onClick={() => setSelected(stop)}
                    >
                      View visit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty text="No visits match these filters" />
      )}
      {selected && (
        <Modal title={selected.name} onClose={() => setSelected(null)}>
          <dl className="review-details">
            {[
              ["Customer code", selected.code],
              ["Address", selected.address],
              ["Contact", selected.phone],
              ["Plan", selected.plan_name],
              ["Salesperson", selected.assignee],
              ["Scheduled time", selected.scheduled_time || "Unscheduled"],
              ["Duration", `${selected.duration} minutes`],
              ["Priority", selected.priority],
              ["Outcome", selected.status.replace("_", " ")],
              ["Notes", selected.notes || "No notes recorded"],
              ["Sales", money(selected.sales_cents)],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Modal>
      )}
    </>
  );
}
