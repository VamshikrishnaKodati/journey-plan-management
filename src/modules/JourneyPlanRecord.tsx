import { useEffect, useState } from "react";
import { api, messageOf } from "../data";
import { Feedback, Modal, useResource } from "./common";
import { RecordDetails } from "./RecordActions";

type Plan = {
  id: number;
  name: string;
  user_id: number;
  assignee: string;
  scheduled_date: string;
  status: string;
  route_id: number | null;
  stops: {
    id: number;
    customer_id: number;
    name: string;
    code: string;
    address: string;
    phone: string;
    status: string;
    notes: string;
    version: number;
    scheduled_time: string;
    duration: number;
    priority: string;
  }[];
  orders: {
    id: number;
    customer: string;
    description: string;
    quantity: number;
    unit_price_cents: number;
    created_at: string;
  }[];
};
export function JourneyPlanRecord({
  id,
  mode,
  users,
  customers,
  onClose,
  onSaved,
}: {
  id: number;
  mode: "view" | "edit";
  users: { id: number; name: string }[];
  customers: { id: number; name: string; code: string }[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { data, error: loadError } = useResource<Plan>(`/admin/plans/${id}`);
  const [selected, setSelected] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (data) setSelected(data.stops.map((stop) => stop.customer_id));
  }, [data]);
  if (!data)
    return (
      <Modal title="Journey Plan" onClose={onClose}>
        <Feedback error={loadError} />
        {!loadError && <p role="status">Loading plan…</p>}
      </Modal>
    );
  if (mode === "view")
    return (
      <RecordDetails
        title="Journey Plan details"
        onClose={onClose}
        fields={[
          ["Plan name", data.name],
          ["Date", data.scheduled_date],
          ["Assigned employee", data.assignee],
          ["Status", data.status === "active" ? "Active" : "Inactive (draft)"],
          [
            "Source",
            data.route_id ? `Route ${data.route_id}` : "One-day assignment",
          ],
        ]}
      >
        <h3>Customer visits</h3>
        {data.stops.length ? (
          <ol>
            {data.stops.map((stop) => (
              <li key={stop.id}>
                <strong>{stop.name}</strong> · {stop.code}
                <p>
                  {stop.address} · {stop.phone}
                </p>
                <p>
                  {stop.scheduled_time || "No fixed time"} · {stop.duration}{" "}
                  minutes · {stop.priority} priority · {stop.status}
                </p>
                {stop.notes && <p>{stop.notes}</p>}
              </li>
            ))}
          </ol>
        ) : (
          <p>No customers assigned</p>
        )}
        <h3>Recorded orders</h3>
        {data.orders.length ? (
          <ul>
            {data.orders.map((order) => (
              <li key={order.id}>
                {order.customer}: {order.description} · {order.quantity} × ₹
                {(order.unit_price_cents / 100).toFixed(2)} · {order.created_at}
              </li>
            ))}
          </ul>
        ) : (
          <p>No orders recorded</p>
        )}
      </RecordDetails>
    );
  const recorded = data.stops.some((stop) => stop.version > 0);
  const available = [
    ...customers,
    ...data.stops
      .filter(
        (stop) =>
          !customers.some((customer) => customer.id === stop.customer_id),
      )
      .map((stop) => ({
        id: stop.customer_id,
        name: stop.name,
        code: stop.code,
      })),
  ];
  const assignedUsers = users.some((user) => user.id === data.user_id)
    ? users
    : [...users, { id: data.user_id, name: `${data.assignee} (inactive)` }];
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      await api(`/admin/plans/${id}`, {
        name: values.get("name"),
        date: recorded ? data!.scheduled_date : values.get("date"),
        userId: recorded ? data!.user_id : Number(values.get("userId")),
        customerIds: selected,
      });
      await onSaved();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title="Edit Journey Plan" onClose={onClose}>
      <form onSubmit={save}>
        <Feedback error={error} />
        <label>
          Plan name
          <input
            name="name"
            defaultValue={data.name}
            maxLength={100}
            required
          />
        </label>
        {recorded && (
          <p className="notice">
            Visits have been recorded. You can rename this plan; its assignment,
            date and customer history are protected.
          </p>
        )}
        <div className="form-grid">
          <label>
            Scheduled date
            <input
              name="date"
              type="date"
              defaultValue={data.scheduled_date}
              disabled={recorded}
              required
            />
          </label>
          <label>
            Van sales user
            <select
              name="userId"
              defaultValue={data.user_id}
              disabled={recorded}
              required
            >
              {assignedUsers.map((user) => (
                <option key={user.id} value={user.id}>
                  {user.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        <fieldset disabled={recorded}>
          <legend>Assigned customers</legend>
          <div className="customer-picker">
            {available.map((customer) => (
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
                  <small>{customer.code}</small>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <button className="primary full" disabled={busy || !!data.route_id}>
          {busy ? "Saving…" : "Save changes"}
        </button>
      </form>
    </Modal>
  );
}
