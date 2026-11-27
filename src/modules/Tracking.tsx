import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, messageOf, money } from "../data";
import { statuses } from "../ui";
import {
  useResource,
  Feedback,
  PageHeading,
  Modal,
  Empty,
  downloadText,
} from "./common";
import { ActionMenu } from "./ActionMenu";
import type { Catalog, TrackingData, ProgressStop } from "./models";

type Filters = {
  fromDate: string;
  toDate: string;
  search: string;
  routeId: string;
  userId: string;
  planId: string;
  frequency: string;
  status: string;
};
type SortKey =
  | "name"
  | "plan_name"
  | "assignee"
  | "scheduled_date"
  | "frequency"
  | "status"
  | "sales_cents"
  | "updated_at";
const dateTime = (value: string | null) =>
  value ? new Date(value).toLocaleString("en-IN") : "Not recorded";
const outcome = (value: string) =>
  statuses.find((item) => item.value === value)?.label || value;

export function Tracking({ today }: { today: string }) {
  const defaults: Filters = {
    fromDate: today,
    toDate: today,
    search: "",
    routeId: "",
    userId: "",
    planId: "",
    frequency: "",
    status: "",
  };
  const [draft, setDraft] = useState(defaults);
  const [applied, setApplied] = useState(defaults);
  const [revision, setRevision] = useState(0);
  const [data, setData] = useState<TrackingData | null>(null);
  const [error, setError] = useState("");
  const [validation, setValidation] = useState("");
  const [busy, setBusy] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [selected, setSelected] = useState<{
    id: number;
    mode: "visit" | "orders" | "notes";
  } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>(
    { key: "scheduled_date", direction: "desc" },
  );
  const { data: catalog, error: catalogError } =
    useResource<Catalog>("/admin/catalog");
  const query = new URLSearchParams(applied).toString();
  useEffect(() => {
    let live = true;
    setBusy(true);
    api<TrackingData>(`/admin/progress?${query}`)
      .then((value) => {
        if (live) {
          setData(value);
          setError("");
        }
      })
      .catch((reason) => {
        if (live) setError(messageOf(reason));
      })
      .finally(() => {
        if (live) setBusy(false);
      });
    return () => {
      live = false;
    };
  }, [query, revision]);
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible")
        setRevision((value) => value + 1);
    };
    const timer = window.setInterval(refresh, 30000);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  const rows = useMemo(
    () =>
      [...(data?.stops || [])].sort((a, b) => {
        const value = (stop: ProgressStop) =>
          sort.key === "plan_name"
            ? `${stop.route_name || "One-day assignment"} ${stop.plan_name}`
            : sort.key === "scheduled_date"
              ? `${stop.scheduled_date} ${stop.scheduled_time}`
              : (stop[sort.key] ?? "");
        const left = value(a),
          right = value(b);
        const compared =
          typeof left === "number" && typeof right === "number"
            ? left - right
            : String(left).localeCompare(String(right), "en", {
                numeric: true,
                sensitivity: "base",
              });
        return (sort.direction === "asc" ? compared : -compared) || a.id - b.id;
      }),
    [data, sort],
  );
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const currentPage = Math.min(page, pages);
  const visibleRows = rows.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );
  const detail = data?.stops.find((stop) => stop.id === selected?.id);
  const routes = [
    ...new Map(
      (data?.planOptions || [])
        .filter((plan) => plan.route_id)
        .map((plan) => [
          plan.route_id,
          {
            id: plan.route_id!,
            name: plan.route_name!,
            code: plan.route_code!,
          },
        ]),
    ).values(),
  ];
  function change(key: keyof Filters, value: string) {
    setDraft((previous) => ({
      ...previous,
      [key]: value,
      ...(["fromDate", "toDate"].includes(key)
        ? { planId: "", routeId: "" }
        : {}),
      ...(["routeId", "userId"].includes(key) ? { planId: "" } : {}),
    }));
  }
  function search(event: FormEvent) {
    event.preventDefault();
    if (!draft.fromDate || !draft.toDate || draft.fromDate > draft.toDate) {
      setValidation("Choose From Date on or before To Date");
      return;
    }
    setValidation("");
    setSelected(null);
    setPage(1);
    setApplied({ ...draft, search: draft.search.trim() });
    setRevision((value) => value + 1);
  }
  function reset() {
    setDraft(defaults);
    setApplied(defaults);
    setPage(1);
    setSelected(null);
    setValidation("");
    setRevision((value) => value + 1);
  }
  function sortColumn(key: SortKey) {
    setSort((previous) => ({
      key,
      direction:
        previous.key === key && previous.direction === "asc" ? "desc" : "asc",
    }));
    setPage(1);
  }
  async function exportRows() {
    setExporting(true);
    try {
      const { default: Papa } = await import("papaparse");
      downloadText(
        `visit-progress-${applied.fromDate}-to-${applied.toDate}.csv`,
        Papa.unparse(
          rows.map((stop) => ({
            visit_id: stop.id,
            visit_date: stop.scheduled_date,
            name: stop.name,
            code: stop.code,
            route: stop.route_name || "One-day assignment",
            route_code: stop.route_code || "",
            plan_name: stop.plan_name,
            assignee: stop.assignee,
            frequency: stop.visit_frequency,
            status: stop.status,
            unplanned: !!stop.unplanned,
            scheduled_time: stop.scheduled_time,
            updated_at: stop.updated_at || "",
            notes: stop.notes,
            sales_inr: (stop.sales_cents / 100).toFixed(2),
            order_details: stop.orders
              .map(
                (order) =>
                  `#${order.id}: ${order.description}; ${order.quantity} x INR ${(order.unit_price_cents / 100).toFixed(2)}`,
              )
              .join(" | "),
          })),
          { escapeFormulae: true },
        ),
      );
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setExporting(false);
    }
  }
  const summary = data?.summary;
  const headings: [SortKey, string][] = [
    ["name", "Customer"],
    ["plan_name", "Route / plan"],
    ["assignee", "Employee"],
    ["scheduled_date", "Visit date / time"],
    ["frequency", "Visit frequency"],
    ["status", "Outcome"],
    ["sales_cents", "Sales"],
    ["updated_at", "Last updated"],
  ];
  return (
    <>
      <PageHeading
        title="Track Progress"
        description="Monitor customer visits and sales across your team"
      >
        <button
          className="secondary"
          disabled={busy}
          onClick={() => setRevision((value) => value + 1)}
        >
          Refresh progress
        </button>
        <button
          className="secondary"
          disabled={busy || exporting || !!error || !rows.length}
          onClick={exportRows}
        >
          {exporting ? "Exporting..." : "Export progress CSV"}
        </button>
      </PageHeading>
      <Feedback error={validation || error || catalogError} />
      <form className="filter-bar panel progress-filters" onSubmit={search}>
        <label>
          From Date
          <input
            type="date"
            required
            value={draft.fromDate}
            onChange={(event) => change("fromDate", event.target.value)}
          />
        </label>
        <label>
          To Date
          <input
            type="date"
            required
            value={draft.toDate}
            onChange={(event) => change("toDate", event.target.value)}
          />
        </label>
        <label className="progress-customer-search">
          Customer search
          <input
            type="search"
            maxLength={150}
            placeholder="Customer name or code"
            value={draft.search}
            onChange={(event) => change("search", event.target.value)}
          />
        </label>
        <label>
          Route
          <select
            value={draft.routeId}
            onChange={(event) => change("routeId", event.target.value)}
          >
            <option value="">All routes</option>
            {routes.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name} ({route.code})
              </option>
            ))}
          </select>
        </label>
        <label>
          Salesperson
          <select
            value={draft.userId}
            onChange={(event) => change("userId", event.target.value)}
          >
            <option value="">All salespeople</option>
            {catalog?.users
              .filter((user) => user.role === "sales")
              .map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                  {user.active ? "" : " (inactive)"}
                </option>
              ))}
          </select>
        </label>
        <label>
          Journey Plan
          <select
            value={draft.planId}
            onChange={(event) => change("planId", event.target.value)}
          >
            <option value="">All plans</option>
            {data?.planOptions.map((plan) => (
              <option key={plan.id} value={plan.id}>
                {plan.name} - {plan.scheduled_date} - {plan.assignee}
              </option>
            ))}
          </select>
        </label>
        <label>
          Visit Frequency
          <select
            value={draft.frequency}
            onChange={(event) => change("frequency", event.target.value)}
          >
            <option value="">All frequencies</option>
            {["daily", "weekly", "monthly"].map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Visit outcome
          <select
            value={draft.status}
            onChange={(event) => change("status", event.target.value)}
          >
            {statuses.map((item) => (
              <option
                key={item.value}
                value={item.value === "all" ? "" : item.value}
              >
                {item.label}
              </option>
            ))}
            <option value="unplanned">Unplanned</option>
          </select>
        </label>
        <div className="progress-filter-actions">
          <button className="primary" type="submit" disabled={busy}>
            Search
          </button>
          <button className="secondary" type="button" onClick={reset}>
            Reset
          </button>
        </div>
      </form>
      <p className="subtle progress-range">
        Report: {applied.fromDate} to {applied.toDate}. Updates every 30 seconds
        while visible; refresh after a visit synchronizes.
      </p>
      {busy && (
        <p role="status">
          {data ? "Refreshing progress..." : "Loading progress..."}
        </p>
      )}
      {!error && summary && (
        <>
          <section
            className="progress-summary panel"
            aria-label="Progress summary"
            aria-busy={busy}
          >
            <dl className="progress-metrics">
              {[
                ["Total Visits", summary.total],
                ["Visited", summary.visited],
                ["Pending", summary.pending],
                ["Missed", summary.missed],
                ["Zero Sales", summary.zero_sales],
                ["Total Sales", money(summary.sales_cents)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <div className="progress-completion">
              <div>
                <strong>Visit Completion</strong>
                <strong>{summary.completion_percent}%</strong>
              </div>
              <progress
                value={summary.completed}
                max={Math.max(1, summary.total)}
                aria-label="Visit completion"
              />
              <p>
                {summary.completed} completed visits out of {summary.total}{" "}
                scheduled visits, including Zero Sales visits.
              </p>
            </div>
          </section>
          <details className="panel progress-route-summary">
            <summary>Journey Plan breakdown ({data.plans.length})</summary>
            <section className="tracking-plans" aria-label="Plan progress">
              {data.plans.map((plan) => (
                <article key={plan.id}>
                  <h3>{plan.name}</h3>
                  <p className="subtle">
                    {plan.scheduled_date} - {plan.assignee}
                  </p>
                  <progress
                    value={plan.visited + plan.zero_sales}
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
          </details>
          {rows.length ? (
            <>
              <div className="table-wrap panel" aria-busy={busy}>
                <table>
                  <thead>
                    <tr>
                      {headings.map(([key, label]) => (
                        <th
                          key={key}
                          aria-sort={
                            sort.key === key
                              ? sort.direction === "asc"
                                ? "ascending"
                                : "descending"
                              : "none"
                          }
                        >
                          <button
                            className="progress-sort"
                            onClick={() => sortColumn(key)}
                          >
                            {label}
                            <span aria-hidden="true">
                              {sort.key === key
                                ? sort.direction === "asc"
                                  ? " ↑"
                                  : " ↓"
                                : " ↕"}
                            </span>
                          </button>
                        </th>
                      ))}
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleRows.map((stop) => (
                      <tr key={stop.id}>
                        <td>
                          {stop.name}
                          <small>
                            {stop.code}
                            {stop.unplanned ? " - Unplanned" : ""}
                          </small>
                        </td>
                        <td>
                          {stop.route_name || "One-day assignment"}
                          <small>{stop.plan_name}</small>
                        </td>
                        <td>{stop.assignee}</td>
                        <td>
                          {stop.scheduled_date}
                          <small>{stop.scheduled_time || "Unscheduled"}</small>
                        </td>
                        <td>
                          {stop.frequency[0]?.toUpperCase() +
                            stop.frequency.slice(1)}
                        </td>
                        <td>
                          <span className={`status ${stop.status}`}>
                            {outcome(stop.status)}
                          </span>
                        </td>
                        <td>{money(stop.sales_cents)}</td>
                        <td>{dateTime(stop.updated_at)}</td>
                        <td>
                          <ActionMenu
                            name={`${stop.name}, ${stop.scheduled_date}`}
                            actions={[
                              {
                                label: "View Visit",
                                onSelect: () =>
                                  setSelected({ id: stop.id, mode: "visit" }),
                              },
                              {
                                label: "View Sales Order",
                                onSelect: () =>
                                  setSelected({ id: stop.id, mode: "orders" }),
                              },
                              {
                                label: "View Visit Notes",
                                onSelect: () =>
                                  setSelected({ id: stop.id, mode: "notes" }),
                              },
                            ]}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <nav
                className="progress-pagination"
                aria-label="Progress pagination"
              >
                <label>
                  Rows per page
                  <select
                    value={pageSize}
                    onChange={(event) => {
                      setPageSize(Number(event.target.value));
                      setPage(1);
                    }}
                  >
                    {[10, 25, 50].map((size) => (
                      <option key={size} value={size}>
                        {size}
                      </option>
                    ))}
                  </select>
                </label>
                <p>
                  {(currentPage - 1) * pageSize + 1}-
                  {Math.min(currentPage * pageSize, rows.length)} of{" "}
                  {rows.length} visits
                </p>
                <button
                  className="secondary"
                  disabled={currentPage === 1}
                  onClick={() => setPage(currentPage - 1)}
                >
                  Previous
                </button>
                <span>
                  Page {currentPage} of {pages}
                </span>
                <button
                  className="secondary"
                  disabled={currentPage === pages}
                  onClick={() => setPage(currentPage + 1)}
                >
                  Next
                </button>
              </nav>
            </>
          ) : (
            !busy && (
              <Empty
                text="No visits match these filters"
                description="Adjust the date range or filters, or refresh after a visit synchronizes."
              />
            )
          )}
        </>
      )}
      {selected && detail && (
        <Modal
          title={`${selected.mode === "orders" ? "Sales orders" : selected.mode === "notes" ? "Visit notes" : "Visit details"}: ${detail.name}`}
          onClose={() => setSelected(null)}
        >
          <p className="subtle">
            {detail.code} - {detail.scheduled_date} - {detail.assignee}
          </p>
          {selected.mode === "visit" && (
            <dl className="review-details">
              {[
                ["Customer code", detail.code],
                ["Address", detail.address],
                ["Contact", detail.phone],
                ["Route", detail.route_name || "One-day assignment"],
                ["Plan", detail.plan_name],
                ["Salesperson", detail.assignee],
                ["Visit date", detail.scheduled_date],
                ["Visit frequency", detail.visit_frequency],
                ["Scheduled time", detail.scheduled_time || "Unscheduled"],
                ["Duration", `${detail.duration} minutes`],
                ["Priority", detail.priority],
                ["Outcome", outcome(detail.status)],
                ["Last updated", dateTime(detail.updated_at)],
                ["Sales", money(detail.sales_cents)],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
          )}
          {selected.mode !== "orders" && (
            <section>
              <h3>Visit notes</h3>
              <p className="progress-notes">
                {detail.notes || "No notes recorded"}
              </p>
            </section>
          )}
          {selected.mode === "notes" && (
            <p>Last updated: {dateTime(detail.updated_at)}</p>
          )}
          {selected.mode !== "notes" && (
            <section>
              <h3>Sales orders</h3>
              {detail.orders.length ? (
                <>
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Order</th>
                          <th>Description</th>
                          <th>Quantity</th>
                          <th>Unit price</th>
                          <th>Total</th>
                          <th>Created</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.orders.map((order) => (
                          <tr key={order.id}>
                            <td>#{order.id}</td>
                            <td>{order.description}</td>
                            <td>{order.quantity}</td>
                            <td>{money(order.unit_price_cents)}</td>
                            <td>
                              {money(order.quantity * order.unit_price_cents)}
                            </td>
                            <td>{dateTime(order.created_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>Total sales: {money(detail.sales_cents)}</p>
                </>
              ) : (
                <p>No sales orders recorded</p>
              )}
            </section>
          )}
        </Modal>
      )}
    </>
  );
}
