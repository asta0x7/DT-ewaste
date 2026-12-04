"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";

export type Coordinates = [number, number];

export type RecyclingCenter = {
  id: string;
  name: string;
  address: string;
  city: string;
  coordinates: Coordinates;
  distance: string;
  hours: string;
  isOpen: boolean;
  categories: string[];
  phone: string;
};

export const demoCenters: RecyclingCenter[] = [
  {
    id: "greenloop",
    name: "GreenLoop Recycling",
    address: "Second Avenue, Anna Nagar",
    city: "Chennai, Tamil Nadu 600040",
    coordinates: [13.0853, 80.2101],
    distance: "1.2 km",
    hours: "Mon–Sat: 9:00 AM–6:00 PM",
    isOpen: true,
    categories: ["Electronics", "Computers", "Batteries"],
    phone: "+91 44 5550 0142",
  },
  {
    id: "circuit-renew",
    name: "Circuit Renew Hub",
    address: "Lattice Bridge Road, Adyar",
    city: "Chennai, Tamil Nadu 600020",
    coordinates: [13.0067, 80.2570],
    distance: "3.4 km",
    hours: "Mon–Sat: 10:00 AM–7:00 PM",
    isOpen: true,
    categories: ["Computers", "Batteries"],
    phone: "+91 44 5550 0228",
  },
  {
    id: "ecocycle",
    name: "EcoCycle Collection",
    address: "North Usman Road, T. Nagar",
    city: "Chennai, Tamil Nadu 600017",
    coordinates: [13.0418, 80.2337],
    distance: "5.1 km",
    hours: "Tue–Sun: 8:00 AM–5:00 PM",
    isOpen: false,
    categories: ["Electronics", "Small appliances"],
    phone: "+91 44 5550 0316",
  },
];

type InteractiveMapProps = {
  className?: string;
  centers?: RecyclingCenter[];
  selectedCenterId?: string;
  onSelectCenter?: (id: string) => void;
  selectionMode?: boolean;
  selectedPosition?: Coordinates;
  onChoosePosition?: (coordinates: Coordinates) => void;
  initialCenter?: Coordinates;
  initialZoom?: number;
};

const defaultCenter: Coordinates = [13.0685, 80.2209];

function centerIcon(L: typeof Leaflet, selected: boolean) {
  return L.divIcon({
    className: "nexus-leaflet-icon",
    html: `<span class="nexus-map-pin${selected ? " is-selected" : ""}"><span>♻</span></span>`,
    iconSize: [38, 48],
    iconAnchor: [19, 46],
    popupAnchor: [0, -42],
  });
}

function pickupIcon(L: typeof Leaflet) {
  return L.divIcon({
    className: "nexus-leaflet-icon",
    html: '<span class="nexus-pickup-pin"><span>⌖</span></span>',
    iconSize: [38, 48],
    iconAnchor: [19, 46],
  });
}

function createPopup(center: RecyclingCenter) {
  const root = document.createElement("div");
  root.className = "nexus-map-popup";
  const title = document.createElement("strong");
  title.textContent = center.name;
  const address = document.createElement("span");
  address.textContent = `${center.address}, ${center.city}`;
  const status = document.createElement("em");
  status.textContent = center.isOpen ? "Open now · Sample hours" : "Closed · Sample hours";
  root.append(title, address, status);
  return root;
}

export default function InteractiveMap({
  className = "",
  centers = [],
  selectedCenterId,
  onSelectCenter,
  selectionMode = false,
  selectedPosition,
  onChoosePosition,
  initialCenter = defaultCenter,
  initialZoom = 12,
}: InteractiveMapProps) {
  const mapElement = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Leaflet.Map | null>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const centerMarkers = useRef<Map<string, Leaflet.Marker>>(new Map());
  const positionMarker = useRef<Leaflet.Marker | null>(null);
  const selectCenterRef = useRef(onSelectCenter);
  const choosePositionRef = useRef(onChoosePosition);
  const initialView = useRef({ center: initialCenter, zoom: initialZoom });
  const [ready, setReady] = useState(false);

  selectCenterRef.current = onSelectCenter;
  choosePositionRef.current = onChoosePosition;

  useEffect(() => {
    let disposed = false;
    const host = mapElement.current;

    void import("leaflet").then((L) => {
      if (disposed || !host) return;

      const map = L.map(host, {
        center: initialView.current.center,
        zoom: initialView.current.zoom,
        zoomControl: true,
        scrollWheelZoom: false,
      });
      const tileUrl = process.env.NEXT_PUBLIC_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";

      L.tileLayer(tileUrl, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      }).addTo(map);

      map.on("click", (event: Leaflet.LeafletMouseEvent) => {
        choosePositionRef.current?.([event.latlng.lat, event.latlng.lng]);
      });

      mapRef.current = map;
      leafletRef.current = L;
      setReady(true);
    });

    return () => {
      disposed = true;
      centerMarkers.current.clear();
      positionMarker.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
      leafletRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const L = leafletRef.current;
    if (!ready || !map || !L) return;

    centerMarkers.current.forEach((marker) => marker.remove());
    centerMarkers.current.clear();
    centers.forEach((center) => {
      const marker = L.marker(center.coordinates, { icon: centerIcon(L, center.id === selectedCenterId) })
        .addTo(map)
        .bindPopup(createPopup(center));
      marker.on("click", () => selectCenterRef.current?.(center.id));
      centerMarkers.current.set(center.id, marker);
    });

    positionMarker.current?.remove();
    positionMarker.current = null;

    if (selectionMode && selectedPosition) {
      const marker = L.marker(selectedPosition, {
        icon: pickupIcon(L),
        draggable: true,
        autoPan: true,
      }).addTo(map);
      marker.bindPopup("Pickup address pin · Drag or click the map to adjust");
      marker.on("dragend", () => {
        const point = marker.getLatLng();
        choosePositionRef.current?.([point.lat, point.lng]);
      });
      positionMarker.current = marker;
    }
  }, [centers, ready, selectedPosition, selectionMode]);

  useEffect(() => {
    const L = leafletRef.current;
    if (!ready || !L) return;
    centers.forEach((center) => centerMarkers.current.get(center.id)?.setIcon(centerIcon(L, center.id === selectedCenterId)));
  }, [centers, ready, selectedCenterId]);

  useEffect(() => {
    if (!ready || !mapRef.current || !selectedCenterId) return;
    const selected = centers.find((center) => center.id === selectedCenterId);
    if (selected) mapRef.current.flyTo(selected.coordinates, Math.max(mapRef.current.getZoom(), 14), { duration: 0.45 });
  }, [centers, ready, selectedCenterId]);

  useEffect(() => {
    if (!ready || !mapRef.current || !selectedPosition || !selectionMode) return;
    mapRef.current.panTo(selectedPosition, { animate: true });
  }, [ready, selectedPosition, selectionMode]);

  return <div className={`nexus-map ${className}`}>
    <div ref={mapElement} className="nexus-map-canvas" role="application" aria-label={selectionMode ? "Interactive pickup location map" : "Interactive recycling centers map"} />
    <span className="nexus-map-hint">{selectionMode ? "Click or drag the pin to set your pickup point" : "Drag to explore · Click a marker for center details"}</span>
  </div>;
}
