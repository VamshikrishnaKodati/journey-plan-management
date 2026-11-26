import React, { useEffect, useRef, useState } from "react";
import { messageOf, money, type Stop, type Snapshot } from "../data";
import { statuses } from "../ui";

export function VisitDialog({
  stop,
  orders,
  onClose,
  onSave,
}: {
  stop: Stop;
  orders: Snapshot["orders"];
  onClose: () => void;
  onSave: (stop: Stop, form: HTMLFormElement) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [includeOrder, setIncludeOrder] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onSave(stop, event.currentTarget);
    } catch (error) {
      setError(messageOf(error));
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      className="visit-dialog"
      aria-labelledby="customer-title"
      onCancel={onClose}
    >
      <div className="dialog-header">
        <div>
          <p className="eyebrow">Customer visit</p>
          <h2 id="customer-title">{stop.name}</h2>
          <span className="status active">
            {stop.unplanned ? "Unplanned" : "Planned"}
          </span>
        </div>
        <button
          className="secondary"
          onClick={onClose}
          disabled={busy}
          aria-label="Close customer details"
        >
          Close
        </button>
      </div>
      <div className="dialog-body">
        <dl className="details">
          <div>
            <dt>Customer code</dt>
            <dd>{stop.code}</dd>
          </div>
          <div>
            <dt>Address</dt>
            <dd>{stop.address}</dd>
          </div>
          <div>
            <dt>Contact number</dt>
            <dd>
              <a href={`tel:${stop.phone}`}>{stop.phone}</a>
            </dd>
          </div>
          <div>
            <dt>Location / route</dt>
            <dd>
              {stop.zone} · {stop.route}
            </dd>
          </div>
          {[
            ["Stockist", stop.stockist_name || "Not assigned"],
            ["Sector", stop.sector || stop.zone],
            ["Town", stop.town || "Not provided"],
            ["Dealer category", stop.dealer_category || "Not provided"],
            ["Shop category", stop.shop_category || "Not provided"],
            ["Visit frequency", stop.visit_frequency || "Not provided"],
            [
              "Schedule",
              stop.unplanned
                ? "Unplanned"
                : stop.scheduled_time || "Unscheduled",
            ],
            ["Priority", stop.priority || "Normal"],
            [
              "Last order",
              stop.last_order_at
                ? `${new Date(stop.last_order_at).toLocaleDateString("en-IN")} · ${money(stop.last_order_cents || 0)}`
                : "No previous orders",
            ],
            ["Average order", money(stop.average_order_cents || 0)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <form onSubmit={submit}>
          <h3>Record this visit</h3>
          <label>
            Visit status
            <select name="status" defaultValue={stop.status}>
              {statuses
                .filter((status) => status.value !== "all")
                .map((status) => (
                  <option value={status.value} key={status.value}>
                    {status.value === "visited"
                      ? "Visited · complete"
                      : status.label}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Visit notes
            <textarea
              name="notes"
              rows={4}
              defaultValue={stop.notes}
              maxLength={2000}
              placeholder="What happened during this visit?"
            />
          </label>
          <label className="check-label">
            <input
              name="includeOrder"
              type="checkbox"
              checked={includeOrder}
              onChange={(event) => setIncludeOrder(event.target.checked)}
            />
            Include sales order
          </label>
          {includeOrder && (
            <fieldset className="order-fields">
              <legend>Sales order · INR</legend>
              <label>
                Item description
                <input name="description" required maxLength={150} />
              </label>
              <div className="field-row">
                <label>
                  Quantity
                  <input
                    name="quantity"
                    type="number"
                    min="1"
                    max="10000"
                    step="1"
                    defaultValue="1"
                    required
                  />
                </label>
                <label>
                  Unit price (INR)
                  <input
                    name="unitPrice"
                    inputMode="decimal"
                    pattern="[0-9]{1,7}([.][0-9]{1,2})?"
                    title="Enter a price with at most two decimal places"
                    required
                  />
                </label>
              </div>
            </fieldset>
          )}
          {error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          <button className="primary full" disabled={busy}>
            {busy ? "Saving visit…" : "Save visit"}
          </button>
          <p className="subtle small">
            Works offline after your plan is downloaded. Pending work syncs when
            connected.
          </p>
        </form>
        {orders.length > 0 && (
          <section className="saved-orders">
            <h3>Recorded orders</h3>
            {orders.map((order) => (
              <p key={order.id}>
                {order.description} · {order.quantity} ×{" "}
                {money(order.unit_price_cents)}
                <strong>
                  {money(order.quantity * order.unit_price_cents)}
                </strong>
              </p>
            ))}
          </section>
        )}
      </div>
    </dialog>
  );
}
