import { RecordActions } from "../modules/RecordActions";
import { JourneyPlanRecord } from "../modules/JourneyPlanRecord";
import React, { useEffect, useState } from "react";
import { api, messageOf, type User } from "../data";
import { dateLabel } from "../ui";

type AdminData = {
  users: { id: number; name: string; username: string }[];
  customers: { id: number; name: string; code: string; zone: string }[];
  plans: {
    id: number;
    name: string;
    scheduled_date: string;
    assignee: string;
    status: string;
    customer_count: number;
    user_id: number;
    route_id: number | null;
  }[];
};
export function Admin({ user }: { user: User }) {
  const [data, setData] = useState<AdminData | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [record, setRecord] = useState<{
    id: number;
    mode: "view" | "edit";
  } | null>(null);
  async function load() {
    setData(await api<AdminData>("/admin/data"));
  }
  useEffect(() => {
    load().catch((error) => setError(messageOf(error)));
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      await api("/plans", {
        name: values.get("name"),
        date: values.get("date"),
        userId: Number(values.get("userId")),
        customerIds: selected,
        activate: values.get("activate") === "on",
      });
      form.reset();
      setSelected([]);
      setNotice("Journey Plan saved");
      await load();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="workspace">
      <div className="page-heading">
        <div>
          <p className="eyebrow">Administration</p>
          <h1>Plan the next visit</h1>
          <p className="subtle">
            Choose the customers, the day, and the person on the route.
          </p>
        </div>
        <span className="date-label">{dateLabel(user.date)}</span>
      </div>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice success">
          {notice}
        </p>
      )}
      {!data ? (
        <p>Loading plans…</p>
      ) : (
        <div className="admin-grid">
          <form className="panel plan-form" onSubmit={submit}>
            <div className="section-title">
              <h2>Create Journey Plan</h2>
              <span className="subtle">Daily assignment</span>
            </div>
            <label>
              Plan name
              <input
                name="name"
                placeholder="e.g. Durgapur morning route"
                required
                maxLength={100}
              />
            </label>
            <div className="field-row">
              <label>
                Scheduled date
                <input
                  name="date"
                  type="date"
                  defaultValue={user.date}
                  required
                />
              </label>
              <label>
                Van sales user
                <select name="userId" required defaultValue="">
                  <option value="" disabled>
                    Select salesperson
                  </option>
                  {data.users.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="section-title">
              <h3>Customers</h3>
              <span>{selected.length} selected</span>
            </div>
            <label>
              Search customers
              <input
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Name or customer code"
              />
            </label>
            <div className="customer-picker">
              {data.customers
                .filter((customer) =>
                  `${customer.name} ${customer.code}`
                    .toLowerCase()
                    .includes(search.toLowerCase()),
                )
                .map((customer) => (
                  <label className="pick-row" key={customer.id}>
                    <input
                      type="checkbox"
                      checked={selected.includes(customer.id)}
                      onChange={(event) =>
                        setSelected(
                          event.target.checked
                            ? [...selected, customer.id]
                            : selected.filter((id) => id !== customer.id),
                        )
                      }
                    />
                    <span>
                      {customer.name}
                      <small>
                        {customer.code} · {customer.zone}
                      </small>
                    </span>
                  </label>
                ))}
            </div>
            <label className="check-label">
              <input name="activate" type="checkbox" defaultChecked />
              Activate immediately
            </label>
            <p className="subtle small">
              Active plans appear on the assigned day. Drafts stay with
              administrators.
            </p>
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : "Save Journey Plan"}
            </button>
          </form>
          <section className="plan-history">
            <div className="section-title">
              <h2>Scheduled plans</h2>
              <span className="subtle">{data.plans.length} total</span>
            </div>
            {data.plans.length === 0 ? (
              <div className="panel empty">
                <h3>No plans yet</h3>
                <p>Create the first assignment using the form.</p>
              </div>
            ) : (
              <div className="table-wrap panel">
                <table>
                  <thead>
                    <tr>
                      <th>Plan</th>
                      <th>Employee</th>
                      <th>Date</th>
                      <th>Customers</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.plans.map((plan) => (
                      <tr className="plan-card" key={plan.id}>
                        <td>
                          <h3>{plan.name}</h3>
                        </td>
                        <td>{plan.assignee}</td>
                        <td>{dateLabel(plan.scheduled_date)}</td>
                        <td>{plan.customer_count} customers</td>
                        <td>
                          <span className={`status ${plan.status}`}>
                            {plan.status === "active"
                              ? "Active"
                              : "Inactive (draft)"}
                          </span>
                        </td>
                        <td>
                          <RecordActions
                            kind="plans"
                            id={plan.id}
                            name={plan.name}
                            active={plan.status === "active"}
                            onView={() =>
                              setRecord({ id: plan.id, mode: "view" })
                            }
                            onEdit={
                              plan.route_id
                                ? undefined
                                : () => setRecord({ id: plan.id, mode: "edit" })
                            }
                            onChanged={async (message) => {
                              setNotice(message);
                              await load();
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
      {record && data && (
        <JourneyPlanRecord
          {...record}
          users={data.users}
          customers={data.customers}
          onClose={() => setRecord(null)}
          onSaved={async () => {
            setRecord(null);
            setNotice("Journey Plan updated");
            await load();
          }}
        />
      )}
    </section>
  );
}
