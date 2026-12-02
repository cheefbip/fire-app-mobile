import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { clampBounds, type Bounds } from "@/lib/geo";

// Air quality monitoring stations from the EPA's AirNow API: official
// regulatory monitors (mostly US), reporting hourly. Each station shows its
// AQI, which is the highest AQI among the pollutants it measures, the same
// rule AirNow uses for its own maps.
//
// AirNow allows 500 requests per hour per key, so requests are spared:
// - Only when the map has settled, after a short pause.
// - The area fetched reaches past the view, and an area already fetched in
//   the last REFETCH_MS isn't asked for again.
// - Stations are cached across moves, so panning back costs nothing.

const API_KEY = process.env.EXPO_PUBLIC_AIRNOW_API_KEY;
const DATA_URL = "https://www.airnowapi.org/aq/data/";

/** Pollutants that make up the AQI. */
const PARAMETERS = "OZONE,PM25,PM10,CO,NO2,SO2";
/** Ask for this many recent hours, since the newest hour is often still coming in. */
const LOOKBACK_HOURS = 3;
/** Fetch past each edge of the view by this fraction of it. */
const MARGIN = 0.25;
/** Don't re-ask for an area fetched within this long. AirNow updates hourly. */
const REFETCH_MS = 30 * 60 * 1000;
/** Wait for the map to sit still this long before fetching. */
const SETTLE_MS = 700;
/** Stations older than this are dropped from the map. */
const MAX_AGE_MS = 6 * 60 * 60 * 1000;

// US EPA AQI categories, as AirNow numbers them.
const CATEGORIES: Record<
  number,
  { name: string; color: string; text: string }
> = {
  1: { name: "Good", color: "#00e400", text: "#0f172a" },
  2: { name: "Moderate", color: "#ffff00", text: "#0f172a" },
  3: {
    name: "Unhealthy for sensitive groups",
    color: "#ff7e00",
    text: "#0f172a",
  },
  4: { name: "Unhealthy", color: "#ff0000", text: "#ffffff" },
  5: { name: "Very unhealthy", color: "#8f3f97", text: "#ffffff" },
  6: { name: "Hazardous", color: "#7e0023", text: "#ffffff" },
};

/** AQI category for a value, by the EPA's breakpoints. */
function categoryFor(aqi: number) {
  if (aqi <= 50) return 1;
  if (aqi <= 100) return 2;
  if (aqi <= 150) return 3;
  if (aqi <= 200) return 4;
  if (aqi <= 300) return 5;
  return 6;
}

const POLLUTANT_NAMES: Record<string, string> = {
  OZONE: "Ozone",
  "PM2.5": "PM2.5 (fine particles)",
  PM10: "PM10 (coarse particles)",
  CO: "Carbon monoxide",
  NO2: "Nitrogen dioxide",
  SO2: "Sulfur dioxide",
};

export type StationProps = {
  id: string;
  name: string;
  agency: string;
  aqi: number;
  category: string;
  color: string;
  /** Text color that reads on `color`. */
  textColor: string;
  /** The pollutant that set the AQI. */
  pollutant: string;
  /** Every pollutant measured, e.g. "PM2.5 (fine particles): 42". */
  readings: string[];
  /** Measurement hour, ISO UTC. */
  time: string;
  label: string;
};

export type StationCollection = GeoJSON.FeatureCollection<
  GeoJSON.Point,
  StationProps
>;
export type Station = StationCollection["features"][number];

const EMPTY: StationCollection = { type: "FeatureCollection", features: [] };

type Rect = { w: number; s: number; e: number; n: number };

type Row = {
  Latitude?: number;
  Longitude?: number;
  UTC?: string;
  Parameter?: string;
  AQI?: number;
  Category?: number;
  SiteName?: string;
  AgencyName?: string;
  FullAQSCode?: string;
  IntlAQSCode?: string;
};

/** "2026-12-02T15" for an hour in UTC, the format AirNow takes. */
function hourString(ms: number) {
  return new Date(ms).toISOString().slice(0, 13);
}

async function fetchStations(
  rect: Rect,
  signal: AbortSignal,
): Promise<Station[]> {
  if (!API_KEY) throw new Error("Missing EXPO_PUBLIC_AIRNOW_API_KEY in .env");
  const now = Date.now();
  const query = new URLSearchParams({
    startDate: hourString(now - LOOKBACK_HOURS * 3600 * 1000),
    endDate: hourString(now),
    parameters: PARAMETERS,
    BBOX: [rect.w, rect.s, rect.e, rect.n].map((v) => v.toFixed(4)).join(","),
    dataType: "A",
    format: "application/json",
    verbose: "1",
    monitorType: "0",
    includerawconcentrations: "0",
    API_KEY,
  });
  const response = await fetch(`${DATA_URL}?${query.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(
      response.status === 401 || response.status === 403
        ? "AirNow rejected the API key"
        : `AirNow request failed (${response.status})`,
    );
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) {
    const message = (data as { WebServiceError?: { Message?: string }[] })
      ?.WebServiceError?.[0]?.Message;
    throw new Error(message || "AirNow returned an unexpected response");
  }

  // Newest reading per station and pollutant, then the station's AQI is the
  // highest of those.
  const sites = new Map<
    string,
    { row: Row; latest: Map<string, { aqi: number; time: string }> }
  >();
  for (const row of data as Row[]) {
    if (
      typeof row.Latitude !== "number" ||
      typeof row.Longitude !== "number" ||
      typeof row.AQI !== "number" ||
      row.AQI < 0 ||
      !row.Parameter ||
      !row.UTC
    )
      continue;
    const id =
      row.IntlAQSCode || row.FullAQSCode || `${row.Latitude},${row.Longitude}`;
    let site = sites.get(id);
    if (!site) {
      site = { row, latest: new Map() };
      sites.set(id, site);
    }
    const prev = site.latest.get(row.Parameter);
    if (!prev || row.UTC > prev.time)
      site.latest.set(row.Parameter, { aqi: row.AQI, time: row.UTC });
  }

  const stations: Station[] = [];
  for (const [id, { row, latest }] of sites) {
    let top: [string, { aqi: number; time: string }] | null = null;
    for (const entry of latest)
      if (!top || entry[1].aqi > top[1].aqi) top = entry;
    if (!top) continue;
    const aqi = Math.round(top[1].aqi);
    const category = CATEGORIES[categoryFor(aqi)];
    stations.push({
      type: "Feature",
      geometry: { type: "Point", coordinates: [row.Longitude!, row.Latitude!] },
      properties: {
        id,
        name: row.SiteName?.trim() || "Unnamed station",
        agency: row.AgencyName?.trim() || "",
        aqi,
        category: category.name,
        color: category.color,
        textColor: category.text,
        pollutant: POLLUTANT_NAMES[top[0]] ?? top[0],
        readings: [...latest]
          .sort((a, b) => b[1].aqi - a[1].aqi)
          .map(([p, r]) => `${POLLUTANT_NAMES[p] ?? p}: ${Math.round(r.aqi)}`),
        // AirNow gives UTC as "2026-12-02T15:00", with no zone.
        time: /T\d\d:\d\d$/.test(top[1].time) ? `${top[1].time}Z` : top[1].time,
        label: String(aqi),
      },
    });
  }
  return stations;
}

const contains = (outer: Rect, inner: Rect) =>
  outer.w <= inner.w &&
  outer.s <= inner.s &&
  outer.e >= inner.e &&
  outer.n >= inner.n;

/**
 * AirNow stations around the view while `enabled`. Fetches when the map
 * settles in an area it hasn't covered recently, and re-checks hourly.
 */
export function useAirStations(enabled: boolean, bounds: Bounds) {
  const [stations, setStations] = useState<StationCollection>(EMPTY);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const cache = useRef(
    new Map<string, { station: Station; fetchedAt: number }>(),
  );
  const covered = useRef<{ rect: Rect; at: number }[]>([]);
  const [tick, setTick] = useState(0);

  // Hourly re-check while open, since readings update every hour.
  useEffect(() => {
    if (!enabled) return;
    const timer = setInterval(() => setTick((t) => t + 1), REFETCH_MS);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setTick((t) => t + 1);
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [enabled]);

  const [w, s, e, n] = clampBounds(bounds);
  useEffect(() => {
    if (!enabled) return;
    const mx = (e - w) * MARGIN;
    const my = (n - s) * MARGIN;
    const rect: Rect = {
      w: Math.max(-180, w - mx),
      s: Math.max(-85, s - my),
      e: Math.min(180, e + mx),
      n: Math.min(85, n + my),
    };
    const now = Date.now();
    covered.current = covered.current.filter((c) => now - c.at < REFETCH_MS);
    const view: Rect = { w, s, e, n };
    if (covered.current.some((c) => contains(c.rect, view))) return;

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const found = await fetchStations(rect, controller.signal);
        const at = Date.now();
        covered.current.push({ rect, at });
        for (const station of found)
          cache.current.set(station.properties.id, { station, fetchedAt: at });
        for (const [id, entry] of cache.current)
          if (at - entry.fetchedAt > MAX_AGE_MS) cache.current.delete(id);
        setStations({
          type: "FeatureCollection",
          features: [...cache.current.values()].map((entry) => entry.station),
        });
        setError("");
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err instanceof Error ? err.message : "Couldn't load AirNow stations",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, SETTLE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [enabled, w, s, e, n, tick]);

  return {
    stations: enabled ? stations : EMPTY,
    loading: enabled && loading,
    error: enabled ? error : "",
  };
}
