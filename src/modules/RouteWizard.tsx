import "./route-editor.css";
import { useState } from "react";
import { api, messageOf } from "../data";
import { Feedback, Modal } from "./common";
import { RouteScheduleTable, JourneyPlanPreview } from "./RouteScheduleTable";
import {
  normalizeVisitSchedule,
  isVisitDue,
  scheduleSummary,
  visitFrequencies,
  weekdayNames,
  representativeDates,
  buildVisitTimeline,
  normalizeVisitTimes,
  visitTimeKey,
  type VisitFrequency,
  type VisitSchedule,
} from "../../shared/visit-schedule";
import type { Catalog, Customer, RouteRecord, RouteStop } from "./models";

const steps = [
  "Basic information",
  "Frequency and customers",
  "Schedule",
  "Review",
];
const frequencyLabels: Record<VisitFrequency, string> = {
  daily: "Daily",
  weekly: "Weekly",
  monthly: "Monthly",
};
const frequencyOrder: Record<VisitFrequency, number> = {
  daily: 0,
  weekly: 1,
  monthly: 2,
};
const allWeekdays = [0, 1, 2, 3, 4, 5, 6];
const orderedWeekdays = [1, 2, 3, 4, 5, 6, 0];
const timeOf = (minute: number) =>
  `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const minuteOf = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const plural = (count: number, word: string) =>
  `${count} ${word}${count === 1 ? "" : "s"}`;

type PickerTarget =
  { mode: "weekday"; day: number } | { mode: "monthdate"; date: number };

function materializeStops(initial: RouteRecord): RouteStop[] {
  const base: VisitSchedule = {
    frequency: initial.frequency,
    weekdays: initial.weekdays || [],
    month_dates: initial.month_dates || [],
  };
  return initial.customers
    .map((stop) => {
      const frequency = (stop.frequency || base.frequency) as VisitFrequency;
      return {
        ...stop,
        visit_times: stop.visit_times || {},
        frequency,
        weekdays:
          frequency === "daily"
            ? allWeekdays
            : frequency === "weekly"
              ? [
                  ...(stop.weekdays?.length ? stop.weekdays : base.weekdays),
                ].sort((a, b) => a - b)
              : [],
        month_dates:
          frequency === "monthly"
            ? [
                ...(stop.month_dates?.length
                  ? stop.month_dates
                  : base.month_dates),
              ].sort((a, b) => a - b)
            : [],
      };
    })
    .sort(
      (a, b) =>
        frequencyOrder[a.frequency || "daily"] -
        frequencyOrder[b.frequency || "daily"],
    );
}

function scheduleFor(
  stop: RouteStop,
  baseFrequency: VisitFrequency,
): VisitSchedule {
  const frequency = (stop.frequency || baseFrequency) as VisitFrequency;
  return {
    frequency,
    weekdays: frequency === "daily" ? allWeekdays : stop.weekdays || [],
    month_dates: frequency === "monthly" ? stop.month_dates || [] : [],
  };
}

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
  const [draft, setDraft] = useState<RouteRecord>(() =>
    initial
      ? {
          ...initial,
          active: !!initial.active,
          country: initial.country || "",
          state: initial.state || "",
          city: initial.city || "",
          customers: materializeStops(initial),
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
          country: "",
          state: "",
          city: "",
          active: true,
          frequency: "daily",
          weekdays: allWeekdays,
          month_dates: [],
          start_time: "09:00",
          version: 0,
          customers: [],
        },
  );
  const [step, setStep] = useState(0);
  const [customerSearch, setCustomerSearch] = useState("");
  const [assignmentFilter, setAssignmentFilter] = useState("all");
  const [selectedWeekday, setSelectedWeekday] = useState(1);
  const [timingEdit, setTimingEdit] = useState<{
    customerId: number;
    key: string;
    automatic: boolean;
    time: string;
    duration: number;
    priority: RouteStop["priority"];
  } | null>(null);
  const [timingError, setTimingError] = useState("");
  const [notice, setNotice] = useState("");
  const [customerFrequency, setCustomerFrequency] =
    useState<VisitFrequency>("daily");
  const [scheduleFrequency, setScheduleFrequency] =
    useState<VisitFrequency>("daily");
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [pickerSearch, setPickerSearch] = useState("");
  const [pickerSelected, setPickerSelected] = useState<number[]>([]);
  const [bulkTime, setBulkTime] = useState(draft.start_time);
  const [selectedMonthDate, setSelectedMonthDate] = useState(1);
  const [previewDate, setPreviewDate] = useState(date);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof RouteRecord>(key: K, value: RouteRecord[K]) =>
    setDraft((previous) => ({ ...previous, [key]: value }));
  const master = (kind: string) =>
    catalog.masters.filter(
      (item) =>
        item.kind === kind &&
        item.active &&
        (!["warehouse", "vehicle"].includes(kind) ||
          item.company_id === draft.company_id),
    );
  const customers = catalog.customers.filter(
    (customer) => customer.active && customer.company_id === draft.company_id,
  );
  const baseSchedule: VisitSchedule = {
    frequency: draft.frequency,
    weekdays: draft.weekdays || [],
    month_dates: draft.month_dates || [],
  };
  const effectiveDate =
    previewDate < draft.valid_from
      ? draft.valid_from
      : previewDate > draft.valid_to
        ? draft.valid_to
        : previewDate;
  const stopFrequency = (stop: RouteStop): VisitFrequency =>
    (stop.frequency || draft.frequency) as VisitFrequency;
  const scheduleForStop = (stop: RouteStop) =>
    scheduleFor(stop, draft.frequency);
  const grouped: Record<VisitFrequency, RouteStop[]> = {
    daily: draft.customers.filter((stop) => stopFrequency(stop) === "daily"),
    weekly: draft.customers.filter((stop) => stopFrequency(stop) === "weekly"),
    monthly: draft.customers.filter(
      (stop) => stopFrequency(stop) === "monthly",
    ),
  };
  const customerName = (id: number) =>
    catalog.customers.find((customer) => customer.id === id)?.name ||
    `Customer ${id}`;
  const customerCode = (id: number) =>
    catalog.customers.find((customer) => customer.id === id)?.code || "";
  const scheduledStops = draft.customers.map((stop) => ({
    ...stop,
    ...scheduleForStop(stop),
    name: customerName(stop.customer_id),
  }));
  const timeline = buildVisitTimeline(
    scheduledStops,
    effectiveDate,
    draft.start_time,
  );
  const minute = timeline.finishMinute;
  const schedule = scheduledStops.map((stop, index) => ({
    ...stop,
    sequence: index + 1,
    due: isVisitDue(stop, effectiveDate),
    time:
      timeline.visits.find((visit) => visit.customer_id === stop.customer_id)
        ?.time || "Not scheduled",
  }));
  const timingFor = (customerId: number, value = effectiveDate) =>
    buildVisitTimeline(scheduledStops, value, draft.start_time).visits.find(
      (stop) => stop.customer_id === customerId,
    );
  function contextDate(
    frequency: VisitFrequency,
    occurrence = frequency === "weekly" ? selectedWeekday : selectedMonthDate,
  ) {
    const matches = (value: string) =>
      frequency === "weekly"
        ? new Date(`${value}T12:00:00Z`).getUTCDay() === occurrence
        : Number(value.slice(8, 10)) === occurrence;
    return frequency === "daily" || matches(effectiveDate)
      ? effectiveDate
      : [...representativeDates(draft.valid_from, draft.valid_to)].find(
          matches,
        ) || effectiveDate;
  }
  const visibleCustomers = customers.filter((customer) => {
    const assigned = draft.customers.find(
      (stop) => stop.customer_id === customer.id,
    );
    return (
      `${customer.name} ${customer.code} ${customer.address}`
        .toLowerCase()
        .includes(customerSearch.toLowerCase()) &&
      (assignmentFilter === "all" ||
        (assignmentFilter === "unassigned"
          ? !assigned
          : assigned && stopFrequency(assigned) === assignmentFilter))
    );
  });
  function assignCustomers(ids: number[], selected: boolean) {
    setDraft((previous) => {
      const remaining = previous.customers.filter(
        (stop) =>
          !ids.includes(stop.customer_id) ||
          (!selected &&
            (stop.frequency || previous.frequency) !== customerFrequency),
      );
      const assigned = selected
        ? ids.map((id) => {
            const existing = previous.customers.find(
              (stop) => stop.customer_id === id,
            );
            return existing &&
              (existing.frequency || previous.frequency) === customerFrequency
              ? existing
              : {
                  customer_id: id,
                  duration: existing?.duration || 30,
                  priority: existing?.priority || ("normal" as const),
                  frequency: customerFrequency,
                  weekdays: customerFrequency === "daily" ? allWeekdays : [],
                  month_dates: [],
                  visit_times: {},
                };
          })
        : [];
      return {
        ...previous,
        customers: [...remaining, ...assigned].sort(
          (a, b) =>
            frequencyOrder[a.frequency || previous.frequency] -
            frequencyOrder[b.frequency || previous.frequency],
        ),
      };
    });
  }
  function frequencyTabs(
    active: VisitFrequency,
    onChange: (value: VisitFrequency) => void,
    label: string,
  ) {
    return (
      <div className="frequency-choices" role="tablist" aria-label={label}>
        {visitFrequencies.map((frequency, index) => (
          <button
            type="button"
            role="tab"
            key={frequency}
            tabIndex={active === frequency ? 0 : -1}
            aria-selected={active === frequency}
            onClick={() => onChange(frequency)}
            onKeyDown={(event) => {
              if (
                !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)
              )
                return;
              event.preventDefault();
              const next =
                event.key === "Home"
                  ? 0
                  : event.key === "End"
                    ? 2
                    : (index + (event.key === "ArrowRight" ? 1 : -1) + 3) % 3;
              onChange(visitFrequencies[next]);
              (
                event.currentTarget.parentElement?.children[
                  next
                ] as HTMLButtonElement
              )?.focus();
            }}
          >
            <strong>{frequencyLabels[frequency]}</strong>
            <span>{plural(grouped[frequency].length, "customer")}</span>
          </button>
        ))}
      </div>
    );
  }
  const frequencyCounts = (
    <div
      className="frequency-counts"
      role="group"
      aria-label="Customer frequency counts"
    >
      {visitFrequencies.map((frequency) => (
        <span key={frequency}>
          {frequencyLabels[frequency]}:{" "}
          {plural(grouped[frequency].length, "customer")}
        </span>
      ))}
    </div>
  );
  function openPicker(target: PickerTarget) {
    setPicker(target);
    setPickerSearch("");
    setPickerSelected([]);
  }
  const pickerOptions = (): Customer[] => {
    if (!picker) return [];
    const list = picker.mode === "weekday" ? grouped.weekly : grouped.monthly;
    return list
      .filter((stop) =>
        picker.mode === "weekday"
          ? !(stop.weekdays || []).includes(picker.day)
          : !(stop.month_dates || []).includes(picker.date),
      )
      .map((stop) =>
        customers.find((customer) => customer.id === stop.customer_id),
      )
      .filter((customer): customer is Customer => Boolean(customer));
  };
  const pickerResults = pickerOptions().filter((customer) =>
    `${customer.name} ${customer.code} ${customer.address}`
      .toLowerCase()
      .includes(pickerSearch.toLowerCase()),
  );
  const pickerTitle = picker
    ? picker.mode === "weekday"
      ? `Add customers to ${weekdayNames[picker.day]}`
      : `Add customers to date ${picker.date}`
    : "";
  function applyPicker() {
    if (!picker || !pickerSelected.length) return;
    if (picker.mode === "weekday") {
      const day = picker.day;
      setDraft((previous) => ({
        ...previous,
        customers: previous.customers.map((stop) =>
          pickerSelected.includes(stop.customer_id)
            ? {
                ...stop,
                weekdays: [...new Set([...(stop.weekdays || []), day])].sort(
                  (a, b) => a - b,
                ),
              }
            : stop,
        ),
      }));
    } else {
      const dateNumber = picker.date;
      setDraft((previous) => ({
        ...previous,
        customers: previous.customers.map((stop) =>
          pickerSelected.includes(stop.customer_id)
            ? {
                ...stop,
                month_dates: [
                  ...new Set([...(stop.month_dates || []), dateNumber]),
                ].sort((a, b) => a - b),
              }
            : stop,
        ),
      }));
    }
    setPicker(null);
  }
  function changeStop(customerId: number, patch: Partial<RouteStop>) {
    set(
      "customers",
      draft.customers.map((stop) =>
        stop.customer_id === customerId ? { ...stop, ...patch } : stop,
      ),
    );
  }
  function removeCustomer(customerId: number) {
    set(
      "customers",
      draft.customers.filter((stop) => stop.customer_id !== customerId),
    );
  }
  function removeWeekday(customerId: number, day: number) {
    setDraft((previous) => ({
      ...previous,
      customers: previous.customers.map((stop) =>
        stop.customer_id === customerId
          ? {
              ...stop,
              weekdays: (stop.weekdays || []).filter((item) => item !== day),
              visit_times: Object.fromEntries(
                Object.entries(stop.visit_times || {}).filter(
                  ([key]) => key !== String(day),
                ),
              ),
            }
          : stop,
      ),
    }));
  }
  function removeMonthDate(customerId: number, dateNumber: number) {
    setDraft((previous) => ({
      ...previous,
      customers: previous.customers.map((stop) =>
        stop.customer_id === customerId
          ? {
              ...stop,
              month_dates: (stop.month_dates || []).filter(
                (item) => item !== dateNumber,
              ),
              visit_times: Object.fromEntries(
                Object.entries(stop.visit_times || {}).filter(
                  ([key]) => key !== String(dateNumber),
                ),
              ),
            }
          : stop,
      ),
    }));
  }
  function moveCustomer(customerId: number, targetId: number) {
    setDraft((previous) => {
      const list = [...previous.customers];
      const source = list.findIndex((stop) => stop.customer_id === customerId),
        target = list.findIndex((stop) => stop.customer_id === targetId);
      if (
        source < 0 ||
        target < 0 ||
        source === target ||
        list[source].frequency !== list[target].frequency
      )
        return previous;
      const [stop] = list.splice(source, 1);
      list.splice(target, 0, stop);
      return { ...previous, customers: list };
    });
  }
  function editTiming(stop: RouteStop, value: string) {
    const key = visitTimeKey(scheduleForStop(stop), value);
    setTimingError("");
    setTimingEdit({
      customerId: stop.customer_id,
      key,
      automatic: !stop.visit_times?.[key],
      time:
        stop.visit_times?.[key] ||
        timingFor(stop.customer_id, value)?.time ||
        draft.start_time,
      duration: stop.duration,
      priority: stop.priority,
    });
  }
  function validateSchedule() {
    try {
      normalizeVisitSchedule(baseSchedule);
      for (const stop of draft.customers) {
        if (stopFrequency(stop) === "weekly" && !(stop.weekdays || []).length)
          throw new Error(
            `${customerName(stop.customer_id)} needs at least one weekly day`,
          );
        if (
          stopFrequency(stop) === "monthly" &&
          !(stop.month_dates || []).length
        )
          throw new Error(
            `${customerName(stop.customer_id)} needs at least one monthly date`,
          );
        normalizeVisitSchedule(scheduleForStop(stop));
        if (
          !Number.isInteger(stop.duration) ||
          stop.duration < 1 ||
          stop.duration > 480
        )
          throw new Error(
            "Each visit needs a duration between 1 and 480 minutes",
          );
        if (!["low", "normal", "high"].includes(stop.priority))
          throw new Error("Choose a valid visit priority");
      }
      for (const stop of draft.customers)
        normalizeVisitTimes(stop.visit_times, scheduleForStop(stop));
      for (const value of representativeDates(
        draft.valid_from,
        draft.valid_to,
      )) {
        const result = buildVisitTimeline(
          scheduledStops,
          value,
          draft.start_time,
        );
        if (result.errors.length) throw new Error(result.errors[0]);
      }
      return "";
    } catch (error) {
      return messageOf(error);
    }
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (draft.valid_to < draft.valid_from) {
      setError("Valid to must be on or after valid from");
      return;
    }
    if (step < 3) {
      if (step === 2) {
        const message = validateSchedule();
        if (message) {
          setError(message);
          return;
        }
      }
      setError("");
      setNotice("");
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/routes${draft.id ? `/${draft.id}` : ""}`, {
        ...draft,
        active: !!draft.active,
        customers: draft.customers.map((stop) => ({
          ...stop,
          ...normalizeVisitSchedule(scheduleForStop(stop)),
        })),
      });
      onSaved();
    } catch (error) {
      setError(messageOf(error));
    } finally {
      setBusy(false);
    }
  }
  function renderScheduleTable(
    stops: RouteStop[],
    empty: string,
    value = effectiveDate,
    remove = removeCustomer,
  ) {
    return (
      <RouteScheduleTable
        stops={stops}
        visits={
          buildVisitTimeline(scheduledStops, value, draft.start_time).visits
        }
        startTime={draft.start_time}
        empty={empty}
        nameOf={customerName}
        codeOf={customerCode}
        onMove={moveCustomer}
        onEdit={(stop) => editTiming(stop, value)}
        onRemove={remove}
      />
    );
  }
  const preview = (
    <JourneyPlanPreview
      date={effectiveDate}
      from={draft.valid_from}
      to={draft.valid_to}
      onDate={setPreviewDate}
      visits={timeline.visits}
      finishMinute={timeline.finishMinute}
    />
  );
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
        <Feedback error={error} notice={notice} />
        {step === 0 && (
          <section className="panel">
            <div className="section-title">
              <h2>Route information</h2>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={!!draft.active}
                  disabled={!!initial?.id}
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
            <h3 className="form-section-heading">Location</h3>
            <div className="form-grid">
              <label>
                Country
                <input
                  value={draft.country}
                  onChange={(event) => set("country", event.target.value)}
                  maxLength={100}
                  placeholder="e.g. India"
                />
              </label>
              <label>
                State
                <input
                  value={draft.state}
                  onChange={(event) => set("state", event.target.value)}
                  maxLength={100}
                  placeholder="e.g. West Bengal"
                />
              </label>
              <label>
                City
                <input
                  value={draft.city}
                  onChange={(event) => set("city", event.target.value)}
                  maxLength={100}
                  placeholder="e.g. Durgapur"
                />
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
            <h2>Visit frequency &amp; customers</h2>
            <p className="subtle">
              Select a frequency and assign customers. Selecting a customer in
              another frequency moves their assignment.
            </p>
            {frequencyTabs(
              customerFrequency,
              setCustomerFrequency,
              "Visit frequencies",
            )}
            <section
              role="tabpanel"
              aria-label={`${frequencyLabels[customerFrequency]} customers`}
              className="frequency-panel"
            >
              <h3>Select {frequencyLabels[customerFrequency]} customers</h3>
              <div className="customer-selection-tools">
                <label>
                  Search customers
                  <input
                    type="search"
                    placeholder="Name, code or address"
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                  />
                </label>
                <label>
                  Assignment filter
                  <select
                    value={assignmentFilter}
                    onChange={(event) =>
                      setAssignmentFilter(event.target.value)
                    }
                  >
                    <option value="all">All customers</option>
                    <option value="unassigned">Unassigned</option>
                    {visitFrequencies.map((frequency) => (
                      <option key={frequency} value={frequency}>
                        {frequencyLabels[frequency]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="check-label select-all-customers">
                <input
                  type="checkbox"
                  checked={
                    !!visibleCustomers.length &&
                    visibleCustomers.every((customer) =>
                      grouped[customerFrequency].some(
                        (stop) => stop.customer_id === customer.id,
                      ),
                    )
                  }
                  disabled={!visibleCustomers.length}
                  onChange={(event) =>
                    assignCustomers(
                      visibleCustomers.map((customer) => customer.id),
                      event.target.checked,
                    )
                  }
                />
                Select all matching customers
              </label>
              <div
                className="compact-customer-list"
                role="group"
                aria-label="Customer selection"
              >
                {visibleCustomers.map((customer) => {
                  const assigned = draft.customers.find(
                      (stop) => stop.customer_id === customer.id,
                    ),
                    frequency = assigned && stopFrequency(assigned);
                  return (
                    <label className="compact-customer-row" key={customer.id}>
                      <input
                        type="checkbox"
                        checked={frequency === customerFrequency}
                        onChange={(event) =>
                          assignCustomers([customer.id], event.target.checked)
                        }
                      />
                      <span>
                        <strong>{customer.name}</strong>
                        <small>{customer.code}</small>
                      </span>
                      {frequency && frequency !== customerFrequency && (
                        <span className="assignment-badge">
                          {frequencyLabels[frequency]}
                        </span>
                      )}
                    </label>
                  );
                })}
                {!visibleCustomers.length && (
                  <p>No customers match this search and filter.</p>
                )}
              </div>
            </section>
            <p className="selection-total">
              Total selected: <strong>{draft.customers.length}</strong>
            </p>
          </section>
        )}
        {step === 2 && (
          <section className="panel">
            <h2>Schedule configuration</h2>
            {frequencyTabs(
              scheduleFrequency,
              setScheduleFrequency,
              "Schedule frequencies",
            )}
            <div className="schedule-timing-bar">
              <label>
                First visit time
                <input
                  type="time"
                  value={bulkTime}
                  onChange={(event) => setBulkTime(event.target.value)}
                />
              </label>
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(bulkTime)) {
                    setError("Choose a valid first visit time");
                    return;
                  }
                  setDraft((previous) => ({
                    ...previous,
                    start_time: bulkTime,
                    customers: previous.customers.map((stop) => ({
                      ...stop,
                      visit_times: {},
                    })),
                  }));
                  setError("");
                  setNotice(
                    `Start time set to ${bulkTime}. Custom times cleared; eligible visits run sequentially across all frequencies.`,
                  );
                }}
              >
                Apply Time to All
              </button>
            </div>
            <p className="subtle small">
              Applied start: {draft.start_time}. Apply Time to All resets custom
              times and rebuilds a sequential schedule from this start, using
              each visit's duration. Edit Timing changes one recurring day/date.
              Drag a row to reorder, or use its Actions menu.
            </p>
            {scheduleFrequency === "daily" && (
              <section
                role="tabpanel"
                aria-label="Daily schedule"
                className="schedule-frequency-panel"
              >
                <h3>Daily schedule</h3>
                {renderScheduleTable(
                  grouped.daily,
                  "No daily customers selected.",
                )}
              </section>
            )}
            {scheduleFrequency === "weekly" && (
              <section
                role="tabpanel"
                aria-label="Weekly schedule"
                className="schedule-frequency-panel"
              >
                <h3>Weekly schedule</h3>
                <p className="subtle small">
                  Select a weekday to assign customers and configure their visit
                  times.
                </p>
                <div
                  className="weekday-tabs"
                  role="tablist"
                  aria-label="Weekdays"
                >
                  {orderedWeekdays.map((day) => {
                    const count = grouped.weekly.filter((stop) =>
                      stop.weekdays?.includes(day),
                    ).length;
                    return (
                      <button
                        type="button"
                        role="tab"
                        key={day}
                        aria-selected={selectedWeekday === day}
                        className={count ? "has-assignments" : ""}
                        onClick={() => setSelectedWeekday(day)}
                      >
                        {weekdayNames[day]}
                        <span>{count}</span>
                      </button>
                    );
                  })}
                </div>
                <section
                  className="day-schedule-panel"
                  role="tabpanel"
                  aria-label={`${weekdayNames[selectedWeekday]} schedule`}
                >
                  <div className="section-title">
                    <h4>{weekdayNames[selectedWeekday]} schedule</h4>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        openPicker({ mode: "weekday", day: selectedWeekday })
                      }
                    >
                      Add Customers
                    </button>
                  </div>
                  <p className="subtle small">
                    Timing example for {contextDate("weekly")}. Reordering sets
                    the shared weekly sequence; timing edits apply to{" "}
                    {weekdayNames[selectedWeekday]} only.
                  </p>
                  {renderScheduleTable(
                    grouped.weekly.filter((stop) =>
                      stop.weekdays?.includes(selectedWeekday),
                    ),
                    "No customers assigned to this weekday.",
                    contextDate("weekly"),
                    (id) => removeWeekday(id, selectedWeekday),
                  )}
                </section>
                <div className="schedule-totals">
                  <span>
                    Weekly unique customers{" "}
                    <strong>{grouped.weekly.length}</strong>
                  </span>
                  <span>
                    Total weekly visits{" "}
                    <strong>
                      {grouped.weekly.reduce(
                        (sum, stop) => sum + (stop.weekdays?.length || 0),
                        0,
                      )}
                    </strong>
                  </span>
                </div>
              </section>
            )}
            {scheduleFrequency === "monthly" && (
              <section
                role="tabpanel"
                aria-label="Monthly schedule"
                className="schedule-frequency-panel"
              >
                <h3>Monthly schedule</h3>
                <p className="subtle small">
                  Select a date and assign customers for recurring monthly
                  visits. Missing dates are skipped.
                </p>
                <div
                  className="schedule-date-grid"
                  role="group"
                  aria-label="Monthly visit dates"
                >
                  {Array.from({ length: 31 }, (_, index) => index + 1).map(
                    (day) => {
                      const count = grouped.monthly.filter((stop) =>
                        stop.month_dates?.includes(day),
                      ).length;
                      return (
                        <button
                          type="button"
                          key={day}
                          className={`date-cell ${selectedMonthDate === day ? "selected" : ""} ${count ? "has-assignments" : ""}`}
                          aria-pressed={selectedMonthDate === day}
                          aria-label={`${day} of every month, ${plural(count, "customer")}`}
                          onClick={() => setSelectedMonthDate(day)}
                        >
                          <strong>{day}</strong>
                          <small>{count} cust.</small>
                        </button>
                      );
                    },
                  )}
                </div>
                <section
                  className="day-schedule-panel"
                  aria-label={`Customers on date ${selectedMonthDate}`}
                >
                  <div className="section-title">
                    <h4>Date: {selectedMonthDate} of every month</h4>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        openPicker({
                          mode: "monthdate",
                          date: selectedMonthDate,
                        })
                      }
                    >
                      Add Customers
                    </button>
                  </div>
                  <p className="subtle small">
                    Timing example for {contextDate("monthly")}. Timing edits
                    apply to date {selectedMonthDate} of each month.
                  </p>
                  {renderScheduleTable(
                    grouped.monthly.filter((stop) =>
                      stop.month_dates?.includes(selectedMonthDate),
                    ),
                    "No customers assigned to this date.",
                    contextDate("monthly"),
                    (id) => removeMonthDate(id, selectedMonthDate),
                  )}
                </section>
                <p>
                  Scheduled monthly dates:{" "}
                  <strong>
                    {
                      new Set(
                        grouped.monthly.flatMap(
                          (stop) => stop.month_dates || [],
                        ),
                      ).size
                    }
                  </strong>
                </p>
              </section>
            )}
            {preview}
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
                ["Country", draft.country || "Not provided"],
                ["State", draft.state || "Not provided"],
                ["City", draft.city || "Not provided"],
                ["First visit time", draft.start_time],
                ["Status", draft.active ? "Active" : "Inactive"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {frequencyCounts}
            <p className="subtle small">
              Time preview: {effectiveDate}. All recurrences apply within{" "}
              {draft.valid_from} to {draft.valid_to}. Missing monthly dates are
              skipped.
            </p>
            <div className="review-schedules">
              <section>
                <h3>Daily schedule</h3>
                <p>{plural(grouped.daily.length, "customer")}</p>
                {grouped.daily.length ? (
                  <ul>
                    {grouped.daily.map((stop) => {
                      const timing = timingFor(stop.customer_id);
                      return (
                        <li key={stop.customer_id}>
                          {customerName(stop.customer_id)} - every day -{" "}
                          {timing?.time} · {stop.duration} min · {stop.priority}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="subtle small">No daily customers</p>
                )}
              </section>
              <section>
                <h3>Weekly schedule</h3>
                <p>{plural(grouped.weekly.length, "customer")}</p>
                {orderedWeekdays
                  .filter((day) =>
                    grouped.weekly.some((stop) => stop.weekdays?.includes(day)),
                  )
                  .map((day) => {
                    const dayStops = grouped.weekly.filter((stop) =>
                      (stop.weekdays || []).includes(day),
                    );
                    return (
                      <div className="review-day" key={day}>
                        <h4>
                          {weekdayNames[day]}{" "}
                          <span className="subtle">
                            {plural(dayStops.length, "customer")}
                          </span>
                        </h4>
                        {dayStops.length ? (
                          <ul>
                            {dayStops.map((stop) => {
                              const timing = timingFor(
                                stop.customer_id,
                                contextDate("weekly", day),
                              );
                              return (
                                <li key={stop.customer_id}>
                                  {customerName(stop.customer_id)} -{" "}
                                  {timing?.time} · {stop.duration} min ·{" "}
                                  {stop.priority}
                                </li>
                              );
                            })}
                          </ul>
                        ) : (
                          <p className="subtle small">No customers</p>
                        )}
                      </div>
                    );
                  })}
              </section>
              <section>
                <h3>Monthly schedule</h3>
                <p>{plural(grouped.monthly.length, "customer")}</p>
                {Array.from({ length: 31 }, (_, index) => index + 1).some(
                  (day) =>
                    grouped.monthly.some((stop) =>
                      (stop.month_dates || []).includes(day),
                    ),
                ) ? (
                  Array.from({ length: 31 }, (_, index) => index + 1)
                    .filter((day) =>
                      grouped.monthly.some((stop) =>
                        (stop.month_dates || []).includes(day),
                      ),
                    )
                    .map((day) => (
                      <div className="review-day" key={day}>
                        <h4>
                          Date {day}{" "}
                          <span className="subtle">
                            {plural(
                              grouped.monthly.filter((stop) =>
                                (stop.month_dates || []).includes(day),
                              ).length,
                              "customer",
                            )}
                          </span>
                        </h4>
                        <ul>
                          {grouped.monthly
                            .filter((stop) =>
                              (stop.month_dates || []).includes(day),
                            )
                            .map((stop) => {
                              const timing = timingFor(
                                stop.customer_id,
                                contextDate("monthly", day),
                              );
                              return (
                                <li key={stop.customer_id}>
                                  {customerName(stop.customer_id)} -{" "}
                                  {timing?.time} · {stop.duration} min ·{" "}
                                  {stop.priority}
                                </li>
                              );
                            })}
                        </ul>
                      </div>
                    ))
                ) : (
                  <p className="subtle small">No monthly customers</p>
                )}
              </section>
            </div>
            <h3>Customer timing</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Sequence</th>
                    <th>Customer</th>
                    <th>Schedule</th>
                    <th>Visit time</th>
                    <th>Duration</th>
                    <th>Priority</th>
                  </tr>
                </thead>
                <tbody>
                  {schedule.map((stop) => (
                    <tr key={stop.customer_id}>
                      <td>{stop.sequence}</td>
                      <td>{stop.name}</td>
                      <td>{scheduleSummary(stop)}</td>
                      <td className="mono">
                        {stop.time}
                        <small>
                          {Object.entries(stop.visit_times || {})
                            .map(
                              ([key, time]) =>
                                `${stop.frequency === "daily" ? "Daily" : stop.frequency === "weekly" ? weekdayNames[Number(key)] : `Date ${key}`}: ${time}`,
                            )
                            .join("; ") || "Automatic timing"}
                        </small>
                      </td>
                      <td>{stop.duration} min</td>
                      <td>{stop.priority}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview}
            {draft.id && (
              <p className="notice">
                Changes apply to future daily plans. Today’s generated visits
                and historical records retain their assignment and schedule.
                Deactivation stops current and future access.
              </p>
            )}
          </section>
        )}
        <div className="wizard-actions wizard-navigation">
          <span className="wizard-step-position">Step {step + 1} of 4</span>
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
      {timingEdit && (
        <Modal
          title={`Edit timing: ${customerName(timingEdit.customerId)}`}
          onClose={() => setTimingEdit(null)}
        >
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setTimingError("");
              if (
                !timingEdit.automatic &&
                !/^([01]\d|2[0-3]):[0-5]\d$/.test(timingEdit.time)
              ) {
                setTimingError("Choose a valid visit time");
                return;
              }
              if (
                !Number.isInteger(timingEdit.duration) ||
                timingEdit.duration < 1 ||
                timingEdit.duration > 480
              ) {
                setTimingError("Choose a duration from 1 to 480 minutes");
                return;
              }
              const stop = draft.customers.find(
                (item) => item.customer_id === timingEdit.customerId,
              )!;
              const times = { ...stop.visit_times };
              delete times[timingEdit.key];
              if (!timingEdit.automatic)
                times[timingEdit.key] = timingEdit.time;
              changeStop(stop.customer_id, {
                visit_times: times,
                duration: timingEdit.duration,
                priority: timingEdit.priority,
              });
              setTimingEdit(null);
              setError("");
            }}
          >
            <Feedback error={timingError} />
            <p>
              Time applies to{" "}
              {scheduleFrequency === "daily"
                ? "every daily visit"
                : scheduleFrequency === "weekly"
                  ? weekdayNames[Number(timingEdit.key)]
                  : `date ${timingEdit.key} of every month`}
              . Duration and priority apply to this customer across its selected
              days/dates.
            </p>
            <label className="check-label">
              <input
                type="checkbox"
                checked={timingEdit.automatic}
                onChange={(event) =>
                  setTimingEdit({
                    ...timingEdit,
                    automatic: event.target.checked,
                  })
                }
              />
              Calculate time automatically
            </label>
            {!timingEdit.automatic && (
              <label>
                Visit time
                <input
                  type="time"
                  required
                  value={timingEdit.time}
                  onChange={(event) =>
                    setTimingEdit({ ...timingEdit, time: event.target.value })
                  }
                />
              </label>
            )}
            <div className="form-grid">
              <label>
                Duration (minutes)
                <input
                  type="number"
                  min={1}
                  max={480}
                  required
                  value={timingEdit.duration}
                  onChange={(event) =>
                    setTimingEdit({
                      ...timingEdit,
                      duration: Number(event.target.value),
                    })
                  }
                />
              </label>
              <label>
                Priority
                <select
                  value={timingEdit.priority}
                  onChange={(event) =>
                    setTimingEdit({
                      ...timingEdit,
                      priority: event.target.value as RouteStop["priority"],
                    })
                  }
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                </select>
              </label>
            </div>
            <div className="wizard-actions">
              <button
                type="button"
                className="secondary"
                onClick={() => setTimingEdit(null)}
              >
                Cancel
              </button>
              <button className="primary">Apply Timing</button>
            </div>
          </form>
        </Modal>
      )}
      {picker && (
        <Modal title={pickerTitle} onClose={() => setPicker(null)}>
          <label>
            Search customers
            <input
              type="search"
              value={pickerSearch}
              onChange={(event) => setPickerSearch(event.target.value)}
              placeholder="Name, code, or address"
            />
          </label>
          {pickerResults.length ? (
            <div className="route-customer-selection">
              {pickerResults.map((customer) => (
                <label className="pick-row" key={customer.id}>
                  <input
                    type="checkbox"
                    checked={pickerSelected.includes(customer.id)}
                    onChange={(event) =>
                      setPickerSelected(
                        event.target.checked
                          ? [...pickerSelected, customer.id]
                          : pickerSelected.filter((id) => id !== customer.id),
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
          ) : (
            <p className="notice">
              No eligible customers. Add more customers in the previous step or
              remove an existing assignment.
            </p>
          )}
          <div className="wizard-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => setPicker(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary"
              disabled={!pickerSelected.length}
              onClick={applyPicker}
            >
              Add selected
            </button>
          </div>
        </Modal>
      )}
    </section>
  );
}
