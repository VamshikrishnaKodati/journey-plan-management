import { RecordActions, RecordDetails } from "./RecordActions";
import { useState } from "react";
import { api, messageOf } from "../data";
import {
  useResource,
  Feedback,
  PageHeading,
  Modal,
  Empty,
  downloadText,
} from "./common";
import type { Catalog, Customer } from "./models";

const fields = [
  ["name", "Customer name"],
  ["code", "Customer code"],
  ["address", "Address"],
  ["phone", "Contact number"],
  ["zone", "Zone"],
  ["route", "Route / area"],
  ["sector", "Sector"],
  ["town", "Town"],
  ["dealer_category", "Dealer category"],
  ["shop_category", "Shop category"],
  ["visit_frequency", "Visit frequency"],
  ["latitude", "Latitude"],
  ["longitude", "Longitude"],
] as const;
type ImportResult = {
  valid: boolean;
  total: number;
  imported: number;
  errors: { row: number; message: string }[];
};
export function Customers() {
  const { data, error, setError, reload } =
    useResource<Catalog>("/admin/catalog");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Partial<Customer> | null>(null);
  const [notice, setNotice] = useState("");
  const [viewing, setViewing] = useState<Customer | null>(null);
  const [busy, setBusy] = useState(false);
  const [csv, setCsv] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      await api(`/admin/customers${editing?.id ? `/${editing.id}` : ""}`, {
        ...values,
        active: editing?.id ? !!editing.active : values.active === "on",
      });
      setEditing(null);
      setNotice("Customer saved");
      await reload();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  async function importCsv(commit = false) {
    setBusy(true);
    setError("");
    try {
      const value = await api<ImportResult>("/admin/customers/import", {
        csv,
        commit,
      });
      setResult(value);
      if (value.imported) {
        setNotice(`${value.imported} customers imported`);
        await reload();
      }
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  async function exportCsv() {
    setError("");
    try {
      const response = await fetch("/api/admin/customers/export");
      if (!response.ok) throw new Error("Unable to export customers");
      downloadText("customers.csv", await response.text());
    } catch (error) {
      setError(messageOf(error));
    }
  }
  const filtered =
    data?.customers.filter((customer) =>
      `${customer.name} ${customer.code} ${customer.address}`
        .toLowerCase()
        .includes(search.toLowerCase()),
    ) || [];
  return (
    <>
      <PageHeading
        title="Customers"
        description={`${data?.customers.length || 0} customer records`}
      >
        <button
          className="secondary"
          onClick={() => {
            setCsv("");
            setResult(null);
          }}
        >
          Import CSV
        </button>
        <button className="secondary" onClick={exportCsv}>
          Export CSV
        </button>
        <button
          className="primary"
          onClick={() => {
            setError("");
            setEditing({ active: 1, visit_frequency: "Daily" });
          }}
        >
          Add customer
        </button>
      </PageHeading>
      <Feedback error={!editing && csv === null ? error : ""} notice={notice} />
      <label className="module-search">
        Search customers
        <input
          type="search"
          placeholder="Name, code, or address"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      {filtered.length ? (
        <div className="table-wrap panel">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Location</th>
                <th>Contact</th>
                <th>Route / area</th>
                <th>Company</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((customer) => (
                <tr key={customer.id}>
                  <td>{customer.name}</td>
                  <td className="mono">{customer.code}</td>
                  <td>{customer.address}</td>
                  <td>{customer.phone}</td>
                  <td>{customer.route}</td>
                  <td>{customer.company_name || "Unassigned"}</td>
                  <td>
                    <span
                      className={`status ${customer.active ? "active" : "missed"}`}
                    >
                      {customer.active ? "Active" : "Inactive"}
                    </span>
                  </td>
                  <td>
                    <RecordActions
                      kind="customers"
                      id={customer.id}
                      name={customer.name}
                      active={!!customer.active}
                      onView={() => setViewing(customer)}
                      onEdit={() => {
                        setError("");
                        setEditing(customer);
                      }}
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
          title="Customer details"
          onClose={() => setViewing(null)}
          fields={[
            ...fields.map(
              ([key, label]) =>
                [label, viewing[key]] as [string, React.ReactNode],
            ),
            ["Company", viewing.company_name],
            ["Stockist", viewing.stockist_name],
            ["Status", viewing.active ? "Active" : "Inactive"],
          ]}
        />
      )}
      {editing && (
        <Modal
          title={editing.id ? "Edit customer" : "Add customer"}
          onClose={() => setEditing(null)}
        >
          <form onSubmit={save}>
            <Feedback error={error} />
            <div className="form-grid">
              {fields.map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    name={name}
                    defaultValue={editing[name] ?? ""}
                    required={["name", "code", "address", "phone"].includes(
                      name,
                    )}
                    maxLength={name === "address" ? 500 : 150}
                    inputMode={
                      ["latitude", "longitude"].includes(name)
                        ? "decimal"
                        : name === "phone"
                          ? "tel"
                          : undefined
                    }
                  />
                </label>
              ))}
              <label>
                Company
                <select
                  name="company_id"
                  value={editing.company_id || ""}
                  onChange={(event) =>
                    setEditing({
                      ...editing,
                      company_id: Number(event.target.value) || null,
                      stockist_id: null,
                    })
                  }
                  required
                >
                  <option value="">Select company</option>
                  {data?.masters
                    .filter(
                      (master) => master.kind === "company" && master.active,
                    )
                    .map((master) => (
                      <option value={master.id} key={master.id}>
                        {master.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Stockist
                <select
                  name="stockist_id"
                  defaultValue={editing.stockist_id || ""}
                  key={editing.company_id}
                >
                  <option value="">No stockist</option>
                  {data?.masters
                    .filter(
                      (master) =>
                        master.kind === "stockist" &&
                        master.active &&
                        master.company_id === editing.company_id,
                    )
                    .map((master) => (
                      <option value={master.id} key={master.id}>
                        {master.name}
                      </option>
                    ))}
                </select>
              </label>
            </div>
            <label className="check-label">
              <input
                type="checkbox"
                name="active"
                defaultChecked={!!editing.active}
                disabled={!!editing.id}
              />
              Active customer
            </label>
            {editing.id && (
              <p className="subtle small">
                Change status from the listing's Actions menu.
              </p>
            )}
            <button className="primary full" disabled={busy}>
              {busy ? "Saving…" : "Save customer"}
            </button>
          </form>
        </Modal>
      )}
      {csv !== null && (
        <Modal title="Import customers from CSV" onClose={() => setCsv(null)}>
          <Feedback error={error} />
          <p className="subtle">
            Preview all rows before importing. A file with errors is not
            imported.
          </p>
          <button
            type="button"
            className="secondary"
            onClick={() =>
              downloadText(
                "customer-template.csv",
                "name,code,address,phone,zone,route,company_name,stockist_name,sector,town,dealer_category,shop_category,visit_frequency,latitude,longitude,active\r\n",
              )
            }
          >
            Download CSV template
          </button>
          <label>
            CSV file
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={async (event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (file.size > 1000000) {
                  setError("Choose a CSV file up to 1 MB");
                  return;
                }
                setCsv(await file.text());
                setResult(null);
                setError("");
              }}
            />
          </label>
          <button
            type="button"
            className="primary"
            disabled={busy || !csv}
            onClick={() => importCsv()}
          >
            Validate CSV
          </button>
          {result && (
            <section className="import-result" aria-live="polite">
              <h3>
                {result.imported
                  ? `${result.imported} customers imported`
                  : result.valid
                    ? `${result.total} rows ready to import`
                    : "Correct these rows before importing"}
              </h3>
              {result.errors.map((error) => (
                <p key={`${error.row}-${error.message}`}>
                  Row {error.row}: {error.message}
                </p>
              ))}
              {result.valid && !result.imported && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => importCsv(true)}
                >
                  Confirm import
                </button>
              )}
            </section>
          )}
        </Modal>
      )}
    </>
  );
}
