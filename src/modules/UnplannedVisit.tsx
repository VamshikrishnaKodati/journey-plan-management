import { useState } from "react";
import { api, messageOf, type Snapshot } from "../data";
import { Modal, useResource, Feedback } from "./common";

type Candidate = {
  id: number;
  name: string;
  code: string;
  address: string;
  company_id: number;
};
export function UnplannedVisit({
  plans,
  onClose,
  onAdded,
}: {
  plans: Snapshot["plans"];
  onClose: () => void;
  onAdded: () => void;
}) {
  const { data, error, setError } = useResource<Candidate[]>(
    "/customer-directory",
  );
  const [planId, setPlanId] = useState(String(plans[0]?.id || ""));
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  async function add(customerId: number) {
    setBusy(true);
    setError("");
    try {
      await api("/unplanned", { planId: Number(planId), customerId });
      onAdded();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  const company = plans.find((plan) => String(plan.id) === planId)?.company_id;
  const candidates =
    data?.filter(
      (customer) =>
        customer.company_id === company &&
        `${customer.name} ${customer.code} ${customer.address}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    ) || [];
  return (
    <Modal title="Add unplanned visit" onClose={onClose}>
      <Feedback error={error} />
      <p className="subtle">
        Choose an additional customer from the route’s company. Connect to add a
        new visit; its notes and orders can then be recorded offline.
      </p>
      <label>
        Assigned plan
        <select
          value={planId}
          onChange={(event) => setPlanId(event.target.value)}
        >
          {plans.map((plan) => (
            <option key={plan.id} value={plan.id}>
              {plan.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Find customer
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name, code, or address"
        />
      </label>
      <div className="unplanned-candidates">
        {candidates.map((customer) => (
          <div className="assignment-row" key={customer.id}>
            <div>
              <strong>{customer.name}</strong>
              <p className="subtle">
                {customer.code} · {customer.address}
              </p>
            </div>
            <button
              className="primary"
              disabled={busy}
              onClick={() => add(customer.id)}
            >
              Add visit
            </button>
          </div>
        ))}
        {data && !candidates.length && (
          <p className="notice">
            No additional customers match this plan and search. Customers
            already assigned today are excluded.
          </p>
        )}
      </div>
    </Modal>
  );
}
