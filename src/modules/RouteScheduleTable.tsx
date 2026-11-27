import { useRef } from "react";
import { GripVertical } from "lucide-react";
import { ActionMenu } from "./ActionMenu";
import type { RouteStop } from "./models";
import type { VisitFrequency } from "../../shared/visit-schedule";
export const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
const durationText = (minutes: number) =>
  `${Math.floor(minutes / 60) ? `${Math.floor(minutes / 60)} hr ` : ""}${minutes % 60 || !minutes ? `${minutes % 60} min` : ""}`.trim();
type Visit = RouteStop & { time: string; endMinute: number };
export function RouteScheduleTable({
  stops,
  visits,
  startTime,
  empty,
  nameOf,
  codeOf,
  onMove,
  onEdit,
  onRemove,
}: {
  stops: RouteStop[];
  visits: Visit[];
  startTime: string;
  empty: string;
  nameOf: (id: number) => string;
  codeOf: (id: number) => string;
  onMove: (id: number, target: number) => void;
  onEdit: (stop: RouteStop) => void;
  onRemove: (id: number) => void;
}) {
  const touch = useRef<number | null>(null);
  if (!stops.length) return <p className="schedule-empty">{empty}</p>;
  const times = visits.filter((visit) =>
    stops.some((stop) => stop.customer_id === visit.customer_id),
  );
  return (
    <>
      <div className="table-wrap compact-schedule">
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Customer</th>
              <th>Time</th>
              <th>Duration</th>
              <th>Priority</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {stops.map((stop, index) => {
              const name = nameOf(stop.customer_id),
                time = times.find(
                  (visit) => visit.customer_id === stop.customer_id,
                )?.time;
              return (
                <tr
                  key={stop.customer_id}
                  data-customer-id={stop.customer_id}
                  onDragOver={(event) => event.preventDefault()}
                  onDrop={(event) => {
                    event.preventDefault();
                    onMove(
                      Number(event.dataTransfer.getData("text/plain")),
                      stop.customer_id,
                    );
                  }}
                >
                  <td>
                    <button
                      type="button"
                      className="sequence-handle"
                      draggable
                      aria-label={`Drag to reorder ${index + 1}: ${name}`}
                      onDragStart={(event) =>
                        event.dataTransfer.setData(
                          "text/plain",
                          String(stop.customer_id),
                        )
                      }
                      onPointerDown={(event) => {
                        if (event.pointerType !== "mouse") {
                          touch.current = stop.customer_id;
                          event.currentTarget.setPointerCapture(
                            event.pointerId,
                          );
                        }
                      }}
                      onPointerUp={(event) => {
                        if (touch.current !== null) {
                          const target = document
                            .elementFromPoint(event.clientX, event.clientY)
                            ?.closest<HTMLTableRowElement>(
                              "tr[data-customer-id]",
                            );
                          if (target)
                            onMove(
                              touch.current,
                              Number(target.dataset.customerId),
                            );
                          touch.current = null;
                        }
                      }}
                      onPointerCancel={() => {
                        touch.current = null;
                      }}
                    >
                      <GripVertical size={16} aria-hidden="true" />
                      {index + 1}
                    </button>
                  </td>
                  <td>
                    <strong>{name}</strong>
                    <small>{codeOf(stop.customer_id)}</small>
                  </td>
                  <td className="mono">{time || "Outside validity"}</td>
                  <td>{stop.duration} min</td>
                  <td className="schedule-priority">
                    {stop.priority[0].toUpperCase() + stop.priority.slice(1)}
                  </td>
                  <td>
                    <ActionMenu
                      name={name}
                      actions={[
                        { label: "Edit Timing", onSelect: () => onEdit(stop) },
                        ...(index > 0
                          ? [
                              {
                                label: "Move Earlier",
                                onSelect: () =>
                                  onMove(
                                    stop.customer_id,
                                    stops[index - 1].customer_id,
                                  ),
                              },
                            ]
                          : []),
                        ...(index < stops.length - 1
                          ? [
                              {
                                label: "Move Later",
                                onSelect: () =>
                                  onMove(
                                    stop.customer_id,
                                    stops[index + 1].customer_id,
                                  ),
                              },
                            ]
                          : []),
                        {
                          label: "Remove",
                          onSelect: () => onRemove(stop.customer_id),
                          danger: true,
                        },
                      ]}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="schedule-totals">
        <span>
          Total visit duration{" "}
          <strong>
            {durationText(stops.reduce((sum, stop) => sum + stop.duration, 0))}
          </strong>
        </span>
        <span>
          Expected finish time{" "}
          <strong>
            {times.length
              ? clock(Math.max(...times.map((visit) => visit.endMinute)))
              : startTime}
          </strong>
        </span>
      </div>
    </>
  );
}

export function JourneyPlanPreview({
  date,
  from,
  to,
  onDate,
  visits,
  finishMinute,
}: {
  date: string;
  from: string;
  to: string;
  onDate: (date: string) => void;
  visits: {
    customer_id: number;
    name: string;
    frequency: VisitFrequency;
    time: string;
  }[];
  finishMinute: number;
}) {
  return (
    <section className="combined-preview" aria-label="Journey Plan preview">
      <div className="section-title">
        <h3>Journey Plan preview</h3>
        <label>
          Preview date
          <input
            type="date"
            required
            min={from}
            max={to}
            value={date}
            onChange={(event) => {
              if (event.target.value) onDate(event.target.value);
            }}
          />
        </label>
      </div>
      <p className="subtle">
        {new Date(`${date}T12:00:00Z`).toLocaleDateString("en-IN", {
          weekday: "long",
          day: "numeric",
          month: "long",
          year: "numeric",
          timeZone: "UTC",
        })}
      </p>
      <div className="preview-counts">
        {(["daily", "weekly", "monthly"] as const).map((frequency) => (
          <span key={frequency}>
            {frequency[0].toUpperCase() + frequency.slice(1)}
            <strong>
              {visits.filter((visit) => visit.frequency === frequency).length}
            </strong>
          </span>
        ))}
      </div>
      {visits.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Customer</th>
                <th>Frequency</th>
                <th>Time</th>
              </tr>
            </thead>
            <tbody>
              {visits.map((visit, index) => (
                <tr key={visit.customer_id}>
                  <td>{index + 1}</td>
                  <td>{visit.name}</td>
                  <td>
                    {visit.frequency[0].toUpperCase() +
                      visit.frequency.slice(1)}
                  </td>
                  <td>{visit.time}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No customers are scheduled for this date.</p>
      )}
      <div className="schedule-totals">
        <span>
          Total scheduled visits <strong>{visits.length}</strong>
        </span>
        <span>
          Expected finish time <strong>{clock(finishMinute)}</strong>
        </span>
      </div>
    </section>
  );
}
