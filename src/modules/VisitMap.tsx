import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type { Stop } from "../data";

export default function VisitMap({
  stops,
  onOpen,
}: {
  stops: Stop[];
  onOpen: (stop: Stop) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tilesUnavailable, setTilesUnavailable] = useState(false);
  const located = stops.filter(
    (stop) =>
      typeof stop.latitude === "number" && typeof stop.longitude === "number",
  );
  useEffect(() => {
    if (!ref.current || !located.length) return;
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView(
      [located[0].latitude!, located[0].longitude!],
      13,
    );
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    })
      .on("tileerror", () => setTilesUnavailable(true))
      .addTo(map);
    const bounds: L.LatLngExpression[] = [];
    located.forEach((stop) => {
      const point: L.LatLngTuple = [stop.latitude!, stop.longitude!];
      bounds.push(point);
      const marker = L.marker(point, {
        title: stop.name,
        alt: stop.name,
        icon: L.divIcon({
          className: "visit-map-marker",
          html: `<span>${stop.position + 1}</span>`,
          iconSize: [44, 44],
          iconAnchor: [22, 22],
        }),
      }).addTo(map);
      marker.on("click", () => onOpen(stop));
    });
    if (bounds.length > 1)
      map.fitBounds(L.latLngBounds(bounds), { padding: [40, 40], maxZoom: 15 });
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(ref.current);
    return () => {
      resize.disconnect();
      map.remove();
    };
  }, [stops]);
  return (
    <section className="map-section panel" aria-label="Customer map">
      {(!navigator.onLine || tilesUnavailable) && (
        <p className="notice">
          Map tiles are unavailable. Saved customer coordinates and the visit
          list remain available.
        </p>
      )}
      {located.length ? (
        <div ref={ref} className="visit-map" aria-label="Customer locations" />
      ) : (
        <div className="empty">
          <h2>No customer locations yet</h2>
          <p>
            Your administrator can add latitude and longitude in Customers.
            Addresses are still available in the list.
          </p>
        </div>
      )}
      {located.length < stops.length && (
        <p className="subtle small">
          {stops.length - located.length} customers have no coordinates and are
          shown in the list only.
        </p>
      )}
      <div className="map-customer-list">
        {stops.map((stop) => (
          <button
            className="secondary"
            key={stop.id}
            onClick={() => onOpen(stop)}
          >
            {stop.name} · {stop.address}
          </button>
        ))}
      </div>
    </section>
  );
}
