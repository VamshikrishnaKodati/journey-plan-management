import { useState } from "react";
import { api, messageOf } from "../data";
import { Feedback } from "./common";
import type { Catalog, RouteRecord } from "./models";

const steps = ["Basic information", "Customers", "Schedule", "Review"];
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const timeOf = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
export function RouteWizard({
  catalog,
  initial,
  date,
  onClose,
  onSaved,
}: {
  catalog: Catalog;
  initial?: RouteRecord;
  date: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<RouteRecord>(
    initial
      ? {
          ...initial,
          active: !!initial.active,
          customers: initial.customers.map((stop) => ({ ...stop })),
        }
      : {
          name: "",
          code: "",
          company_id: 0,
          warehouse_id: null,
          vehicle_id: null,
          role_id: 0,
          user_id: 0,
          valid_from: date,
          valid_to: `${Number(date.slice(0, 4)) + 1}${date.slice(4)}`,
          active: true,
          frequency: "daily",
          weekdays: [0, 1, 2, 3, 4, 5, 6],
          start_time: "09:00",
          version: 0,
          customers: [],
        },
  );
  const [step, setStep] = useState(0);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RouteRecord>(key: K, value: RouteRecord[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const master = (kind: string) =>
    catalog.masters.filter(
      (master) =>
        master.kind === kind &&
        master.active &&
        (!["warehouse", "vehicle"].includes(kind) ||
          master.company_id === draft.company_id),
    );
  const customers = catalog.customers.filter(
    (customer) => customer.active && customer.company_id === draft.company_id,
  );
  let minute =
    Number(draft.start_time.slice(0, 2)) * 60 +
    Number(draft.start_time.slice(3));
  const schedule = draft.customers.map((stop) => {
    const time = timeOf(minute);
    minute += stop.duration;
    return {
      ...stop,
      time,
      name:
        catalog.customers.find((customer) => customer.id === stop.customer_id)
          ?.name || "Unavailable customer",
    };
  });
  function changePosition(index: number, offset: number) {
    const list = [...draft.customers];
    [list[index], list[index + offset]] = [list[index + offset], list[index]];
    set("customers", list);
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (draft.valid_to < draft.valid_from) {
      setError("Valid to must be on or after valid from");
      return;
    }
    if (step < 3) {
      if (
        step === 2 &&
        (minute > 1440 ||
          (draft.frequency === "weekly" && !draft.weekdays.length))
      ) {
        setError(
          "Choose weekdays and a schedule that finishes before midnight",
        );
        return;
      }
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/routes${draft.id ? `/${draft.id}` : ""}`, {
        ...draft,
        active: !!draft.active,
      });
      onSaved();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="route-wizard">
      <button className="text-button" onClick={onClose}>
        Back to routes
      </button>
      <h1>{draft.id ? "Edit route" : "Create route"}</h1>
      <ol className="wizard-steps" aria-label="Route setup steps">
        {steps.map((label, index) => (
          <li
            key={label}
            className={
              index === step ? "current" : index < step ? "complete" : ""
            }
            aria-current={index === step ? "step" : undefined}
          >
            <span>{index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <form onSubmit={submit}>
        <Feedback error={error} />
        {step === 0 && (
          <section className="panel">
            <div className="section-title">
              <h2>Route information</h2>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={!!draft.active}
                  onChange={(event) => set("active", event.target.checked)}
                />
                Active route
              </label>
            </div>
            <div className="form-grid">
              <label>
                Route name
                <input
                  value={draft.name}
                  onChange={(event) => set("name", event.target.value)}
                  required
                  maxLength={100}
                  placeholder="e.g. Durgapur morning route"
                />
              </label>
              <label>
                Route code
                <input
                  value={draft.code}
                  onChange={(event) => set("code", event.target.value)}
                  required
                  maxLength={50}
                  placeholder="e.g. DGP-001"
                />
              </label>
              <label>
                Valid from
                <input
                  type="date"
                  value={draft.valid_from}
                  onChange={(event) => set("valid_from", event.target.value)}
                  required
                />
              </label>
              <label>
                Valid to
                <input
                  type="date"
                  value={draft.valid_to}
                  min={draft.valid_from}
                  onChange={(event) => set("valid_to", event.target.value)}
                  required
                />
              </label>
              <label>
                Company
                <select
                  value={draft.company_id || ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      company_id: Number(event.target.value),
                      warehouse_id: null,
                      vehicle_id: null,
                      customers: [],
                    })
                  }
                  required
                >
                  <option value="">Select company</option>
                  {master("company").map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Warehouse
                <select
                  value={draft.warehouse_id || ""}
                  onChange={(event) =>
                    set("warehouse_id", Number(event.target.value) || null)
                  }
                  disabled={!draft.company_id}
                >
                  <option value="">
                    {draft.company_id ? "No warehouse" : "Select company first"}
                  </option>
                  {master("warehouse").map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Vehicle
                <select
                  value={draft.vehicle_id || ""}
                  onChange={(event) =>
                    set("vehicle_id", Number(event.target.value) || null)
                  }
                  disabled={!draft.company_id}
                >
                  <option value="">
                    {draft.company_id ? "No vehicle" : "Select company first"}
                  </option>
                  {master("vehicle").map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <h3 className="form-section-heading">Assignment</h3>
            <div className="form-grid">
              <label>
                Assignment role
                <select
                  value={draft.role_id || ""}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      role_id: Number(event.target.value),
                      user_id: 0,
                    })
                  }
                  required
                >
                  <option value="">Select role</option>
                  {master("role").map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Primary employee
                <select
                  value={draft.user_id || ""}
                  onChange={(event) =>
                    set("user_id", Number(event.target.value))
                  }
                  disabled={!draft.role_id}
                  required
                >
                  <option value="">
                    {draft.role_id ? "Select employee" : "Select role first"}
                  </option>
                  {catalog.users
                    .filter(
                      (person) =>
                        person.active &&
                        person.role === "sales" &&
                        person.employee_role_id === draft.role_id,
                    )
                    .map((person) => (
                      <option key={person.id} value={person.id}>
                        {person.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
          </section>
        )}
        {step === 1 && (
          <section className="panel">
            <div className="section-title">
              <h2>Choose customers</h2>
              <span>{draft.customers.length} selected</span>
            </div>
            <label>
              Search route customers
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name, code, or address"
              />
            </label>
            <div className="route-customer-selection">
              {customers
                .filter((customer) =>
                  `${customer.name} ${customer.code} ${customer.address}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((customer) => (
                  <label className="pick-row" key={customer.id}>
                    <input
                      type="checkbox"
                      checked={draft.customers.some(
                        (stop) => stop.customer_id === customer.id,
                      )}
                      onChange={(event) =>
                        set(
                          "customers",
                          event.target.checked
                            ? [
                                ...draft.customers,
                                {
                                  customer_id: customer.id,
                                  duration: 30,
                                  priority: "normal",
                                },
                              ]
                            : draft.customers.filter(
                                (stop) => stop.customer_id !== customer.id,
                              ),
                        )
                      }
                    />
                    <span>
                      {customer.name}
                      <small>
                        {customer.code} · {customer.address}
                      </small>
                    </span>
                  </label>
                ))}
            </div>
            {!customers.length && (
              <p className="notice">
                No active customers for this company. Add customers before
                configuring visits, or save an empty route.
              </p>
            )}
          </section>
        )}
        {step === 2 && (
          <section className="panel">
            <h2>Schedule configuration</h2>
            <div className="form-grid schedule-settings">
              <label>
                Frequency
                <select
                  value={draft.frequency}
                  onChange={(event) =>
                    set(
                      "frequency",
                      event.target.value as RouteRecord["frequency"],
                    )
                  }
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </label>
              <label>
                Start time
                <input
                  type="time"
                  value={draft.start_time}
                  onChange={(event) => set("start_time", event.target.value)}
                  required
                />
              </label>
            </div>
            {draft.frequency === "weekly" && (
              <fieldset className="weekdays">
                <legend>Visit days</legend>
                {weekdays.map((day, index) => (
                  <label className="check-label" key={day}>
                    <input
                      type="checkbox"
                      checked={draft.weekdays.includes(index)}
                      onChange={(event) =>
                        set(
                          "weekdays",
                          event.target.checked
                            ? [...draft.weekdays, index]
                            : draft.weekdays.filter((value) => value !== index),
                        )
                      }
                    />
                    {day}
                  </label>
                ))}
              </fieldset>
            )}
            <h3 className="form-section-heading">Customer schedule</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sequence</th>
                    <th>Customer</th>
                    <th>Duration</th>
                    <th>Scheduled time</th>
                    <th>Priority</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.map((stop, index) => (
                    <tr key={stop.customer_id}>
                      <td>{index + 1}</td>
                      <td>{stop.name}</td>
                      <td>
                        <label
                          className="sr-only"
                          htmlFor={`duration-${stop.customer_id}`}
                        >
                          Duration for {stop.name}
                        </label>
                        <input
                          id={`duration-${stop.customer_id}`}
                          className="short-input"
                          type="number"
                          min={1}
                          max={480}
                          value={stop.duration}
                          required
                          onChange={(event) =>
                            set(
                              "customers",
                              draft.customers.map((item) =>
                                item.customer_id === stop.customer_id
                                  ? {
                                      ...item,
                                      duration: Number(event.target.value),
                                    }
                                  : item,
                              ),
                            )
                          }
                        />
                        <span className="small subtle"> minutes</span>
                      </td>
                      <td className="mono">{stop.time}</td>
                      <td>
                        <select
                          aria-label={`Priority for ${stop.name}`}
                          value={stop.priority}
                          onChange={(event) =>
                            set(
                              "customers",
                              draft.customers.map((item) =>
                                item.customer_id === stop.customer_id
                                  ? {
                                      ...item,
                                      priority: event.target.value as
                                        "low" | "normal" | "high",
                                    }
                                  : item,
                              ),
                            )
                          }
                        >
                          <option value="low">Low</option>
                          <option value="normal">Normal</option>
                          <option value="high">High</option>
                        </select>
                      </td>
                      <td>
                        <div className="row-actions">
                          <button
                            type="button"
                            className="secondary"
                            disabled={index === 0}
                            onClick={() => changePosition(index, -1)}
                          >
                            Move earlier
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            disabled={index === schedule.length - 1}
                            onClick={() => changePosition(index, 1)}
                          >
                            Move later
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() =>
                              set(
                                "customers",
                                draft.customers.filter(
                                  (item) =>
                                    item.customer_id !== stop.customer_id,
                                ),
                              )
                            }
                          >
                            Remove
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="subtle small">
              Visit times follow the selected sequence and durations. Travel
              time is not estimated. Finish: {timeOf(minute)}.
            </p>
          </section>
        )}
        {step === 3 && (
          <section className="panel review-panel">
            <h2>Review route</h2>
            <dl className="review-details">
              {[
                ["Route", draft.name],
                ["Code", draft.code],
                [
                  "Company",
                  catalog.masters.find((item) => item.id === draft.company_id)
                    ?.name,
                ],
                [
                  "Warehouse",
                  catalog.masters.find((item) => item.id === draft.warehouse_id)
                    ?.name || "None",
                ],
                [
                  "Vehicle",
                  catalog.masters.find((item) => item.id === draft.vehicle_id)
                    ?.name || "None",
                ],
                [
                  "Employee",
                  catalog.users.find((item) => item.id === draft.user_id)?.name,
                ],
                ["Validity", `${draft.valid_from} to ${draft.valid_to}`],
                [
                  "Assignment role",
                  catalog.masters.find((item) => item.id === draft.role_id)
                    ?.name,
                ],
                [
                  "Frequency",
                  draft.frequency === "daily"
                    ? "Daily"
                    : draft.weekdays.map((day) => weekdays[day]).join(", "),
                ],
                ["Status", draft.active ? "Active" : "Inactive"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            <h3>{schedule.length} customer visits</h3>
            {schedule.map((stop, index) => (
              <div className="assignment-row" key={stop.customer_id}>
                <span>
                  {index + 1}. {stop.name}
                </span>
                <span>
                  {stop.time} · {stop.duration} min · {stop.priority}
                </span>
              </div>
            ))}
            {draft.id && (
              <p className="notice">
                Changes apply to future daily plans. Today’s generated visits
                and historical records retain their assignment and schedule.
                Deactivation stops current and future access.
              </p>
            )}
          </section>
        )}
        <div className="wizard-actions">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => (step === 0 ? onClose() : setStep(step - 1))}
          >
            {step === 0 ? "Cancel" : "Back"}
          </button>
          <button className="primary" disabled={busy}>
            {busy ? "Saving…" : step === 3 ? "Save route" : "Next"}
          </button>
        </div>
      </form>
    </section>
  );
}
