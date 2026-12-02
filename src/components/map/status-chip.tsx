import { SymbolView } from "expo-symbols";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";

import { MapSurface } from "@/constants/theme";
import { useMapTheme } from "@/hooks/use-map-theme";

type Props = {
  top: number;
  hotspots: number;
  perimeters: number;
  /** Time range label, e.g. "24h". */
  range: string;
  showFires: boolean;
  loading: boolean;
  error: string;
  /** Opens the layers panel, where fires and the time range are set. */
  onPress: () => void;
  onRefresh: () => void;
};

/**
 * Small pill, top-left over the map: what fire data is showing, with a
 * refresh button that spins while loading. Data also refreshes on its own.
 */
export function StatusChip({
  top,
  hotspots,
  perimeters,
  range,
  showFires,
  loading,
  error,
  onPress,
  onRefresh,
}: Props) {
  const map = useMapTheme();

  const summary = loading
    ? "Loading fires…"
    : showFires
      ? `${hotspots.toLocaleString()} hotspots · ${perimeters.toLocaleString()} perimeters · ${range}`
      : `Fires hidden · ${perimeters.toLocaleString()} perimeters`;

  return (
    <View style={[styles.root, { top }]} pointerEvents="box-none">
      <View
        style={[styles.chip, { backgroundColor: map.panel, borderColor: map.border }]}
      >
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={`${summary}. Open map layers`}
          hitSlop={6}
          style={({ pressed }) => [styles.summary, pressed && styles.pressed]}
        >
          <SymbolView
            name={{
              ios: "flame.fill",
              android: "local_fire_department",
              web: "local_fire_department",
            }}
            size={16}
            tintColor={showFires ? map.fire : map.textSubtle}
          />
          <Text numberOfLines={1} style={[styles.text, { color: map.text }]}>
            {summary}
          </Text>
        </Pressable>

        <View style={[styles.divider, { backgroundColor: map.divider }]} />

        <Pressable
          onPress={onRefresh}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Refresh fire data"
          hitSlop={6}
          style={({ pressed }) => [styles.refresh, pressed && styles.pressed]}
        >
          {loading ? (
            <ActivityIndicator size="small" color={map.spinner} />
          ) : (
            <SymbolView
              name={{ ios: "arrow.clockwise", android: "refresh", web: "refresh" }}
              size={18}
              tintColor={map.textMuted}
            />
          )}
        </Pressable>
      </View>

      {!!error && !loading && (
        <Text
          numberOfLines={2}
          style={[
            styles.error,
            { color: map.error, backgroundColor: map.panel, borderColor: map.border },
          ]}
        >
          {error}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    left: MapSurface.inset,
    right: MapSurface.inset,
    alignItems: "flex-start",
    gap: 6,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    borderRadius: 999,
    borderWidth: MapSurface.borderWidth,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 3,
  },
  summary: {
    flexShrink: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingLeft: 12,
    paddingRight: 10,
    paddingVertical: 8,
  },
  text: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: "600",
  },
  divider: {
    width: 1,
    height: 18,
  },
  refresh: {
    width: 38,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  error: {
    fontSize: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: MapSurface.radius,
    borderWidth: MapSurface.borderWidth,
    overflow: "hidden",
  },
  pressed: {
    opacity: 0.6,
  },
});
