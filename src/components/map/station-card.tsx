import { StyleSheet, Text, View } from "react-native";

import { MapSurface } from "@/constants/theme";
import { useMapTheme } from "@/hooks/use-map-theme";
import type { Station } from "@/lib/airnow";

type Props = {
  station: Station;
  bottom: number;
};

function measuredAt(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  const minutes = Math.round((Date.now() - date.getTime()) / 60000);
  const time = date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
  if (minutes < 90) return `${time} (${Math.max(minutes, 0)} min ago)`;
  return `${time} (${Math.round(minutes / 60)} h ago)`;
}

/** Details for a tapped AirNow station. Tap the map to close, like the fire cards. */
export function StationCard({ station, bottom }: Props) {
  const map = useMapTheme();
  const p = station.properties;
  return (
    <View
      style={[
        styles.card,
        { bottom, backgroundColor: map.panelSolid, borderColor: map.border },
      ]}
    >
      <View style={styles.header}>
        <View style={[styles.badge, { backgroundColor: p.color }]}>
          <Text style={[styles.badgeText, { color: p.textColor }]}>
            {p.aqi}
          </Text>
        </View>
        <View style={styles.headerText}>
          <Text numberOfLines={2} style={[styles.name, { color: map.text }]}>
            {p.name}
          </Text>
          <Text style={[styles.category, { color: map.textBody }]}>
            AQI {p.aqi} · {p.category}
          </Text>
        </View>
      </View>

      <Text style={[styles.line, { color: map.textBody }]}>
        Main pollutant: {p.pollutant}
      </Text>
      {p.readings.length > 1 && (
        <Text style={[styles.line, { color: map.textMuted }]}>
          {p.readings.join("\n")}
        </Text>
      )}
      <Text style={[styles.line, { color: map.textBody }]}>
        Measured: {measuredAt(p.time)}
      </Text>
      <Text style={[styles.source, { color: map.textSubtle }]}>
        {p.agency ? `${p.agency} · ` : ""}EPA AirNow monitoring station. Hourly
        readings; preliminary data.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: MapSurface.inset,
    right: MapSurface.inset + 56,
    borderRadius: MapSurface.radius,
    borderWidth: MapSurface.borderWidth,
    padding: 16,
    gap: 8,
    elevation: 8,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  badge: {
    minWidth: 44,
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 16,
    fontWeight: "700",
  },
  headerText: {
    flex: 1,
    gap: 2,
  },
  name: {
    fontSize: 17,
    fontWeight: "700",
  },
  category: {
    fontSize: 13,
  },
  line: {
    fontSize: 13,
    lineHeight: 18,
  },
  source: {
    fontSize: 11,
    marginTop: 2,
  },
});
