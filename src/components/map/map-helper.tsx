import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { MapSurface } from "@/constants/theme";
import { useMapTheme } from "@/hooks/use-map-theme";
import { CONDITIONS, type ConditionId } from "@/lib/conditions";

const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";

/** How the wind layer is drawn. */
export type WindStyle = "particles" | "strokes";

/** How far back fire detections go, in hours. */
export const FIRE_RANGES = [
  { hours: 24, label: "24h" },
  { hours: 72, label: "3 days" },
  { hours: 168, label: "7 days" },
] as const;

type Props = {
  bottom: number;
  /** The layers panel is open. Controlled, so the status chip can open it too. */
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  /** Finding the device location; the locate button shows a spinner. */
  locating: boolean;
  onLocate: () => void;
  /** Opens the fire search list. */
  onFindFire: () => void;
  /** Opens followed fires and notification settings. */
  onFollowing: () => void;
  followingCount: number;
  showPlanes: boolean;
  showFires: boolean;
  fireHours: number;
  onFireHoursChange: (hours: number) => void;
  condition: ConditionId | null;
  windStyle: WindStyle;
  showLabels: boolean;
  /** Colored hex cells (the model grid) for hex overlays. */
  showCells: boolean;
  onToggleCells: () => void;
  /** AirNow monitoring stations, with the Air quality layer. */
  showStations: boolean;
  onToggleStations: () => void;
  onTogglePlanes: () => void;
  onToggleLabels: () => void;
  onToggleFires: () => void;
  onSelectCondition: (id: ConditionId | null) => void;
  onWindStyleChange: (style: WindStyle) => void;
};

const WIND_STYLES: { id: WindStyle; label: string }[] = [
  { id: "particles", label: "Particles" },
  { id: "strokes", label: "Strokes" },
];

/**
 * Floating map controls, bottom-right just above the tab bar: find a fire,
 * followed fires, your location, and the layers button with the panel it
 * opens (fires and their time range, overlays, wind style, aircraft).
 */
export function MapHelper({
  bottom,
  expanded,
  onExpandedChange: setExpanded,
  locating,
  onLocate,
  onFindFire,
  onFollowing,
  followingCount,
  showPlanes,
  showFires,
  fireHours,
  onFireHoursChange,
  condition,
  windStyle,
  showLabels,
  showCells,
  onToggleCells,
  showStations,
  onToggleStations,
  onTogglePlanes,
  onToggleLabels,
  onToggleFires,
  onSelectCondition,
  onWindStyleChange,
}: Props) {
  const map = useMapTheme();

  return (
    <View style={[styles.root, { bottom }]} pointerEvents="box-none">
      {expanded && (
        <View
          style={[
            styles.panel,
            { backgroundColor: map.panelSolid, borderColor: map.border },
          ]}
        >
          <View style={styles.panelHeader}>
            <Text style={[styles.panelTitle, { color: map.text }]}>
              Map layers
            </Text>
            <Pressable
              onPress={() => setExpanded(false)}
              accessibilityRole="button"
              accessibilityLabel="Close map layers"
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <SymbolView
                name={{ ios: "xmark", android: "close", web: "close" }}
                size={20}
                tintColor={map.textMuted}
              />
            </Pressable>
          </View>

          <ScrollView
            style={styles.panelBody}
            contentContainerStyle={styles.panelContent}
          >
            <SectionTitle>Fires</SectionTitle>
            <SwitchRow
              icon={{
                ios: "flame.fill",
                android: "local_fire_department",
                web: "local_fire_department",
              }}
              label="Active fires"
              hint="NASA FIRMS, WFIGS perimeters"
              value={showFires}
              onValueChange={onToggleFires}
            />
            <Segmented
              options={FIRE_RANGES.map((r) => ({
                id: r.hours,
                label: r.label,
              }))}
              value={fireHours}
              onChange={onFireHoursChange}
            />

            <SectionTitle>Overlays</SectionTitle>
            <OptionRow
              icon={{
                ios: "circle.slash",
                android: "layers_clear",
                web: "layers_clear",
              }}
              label="None"
              active={condition === null}
              onPress={() => onSelectCondition(null)}
            />
            {CONDITIONS.map((c) => (
              <OptionRow
                key={c.id}
                icon={c.icon}
                label={c.label}
                hint={c.provider}
                active={condition === c.id}
                onPress={() => onSelectCondition(c.id)}
              />
            ))}

            {condition !== null &&
              CONDITIONS.find((c) => c.id === condition)?.kind === "grid" &&
              condition !== "wind" && (
                <>
                  <SectionTitle>Display</SectionTitle>
                  <SwitchRow
                    icon={{
                      ios: "hexagon",
                      android: "hexagon",
                      web: "hexagon",
                    }}
                    label="Hex cells"
                    hint="Open-Meteo model grid"
                    value={showCells}
                    onValueChange={onToggleCells}
                  />
                  {showCells && (
                    <SwitchRow
                      icon={{ ios: "number", android: "pin", web: "pin" }}
                      label="Numbers"
                      hint="Value in each hex"
                      value={showLabels}
                      onValueChange={onToggleLabels}
                    />
                  )}
                  {condition === "airQuality" && (
                    <SwitchRow
                      icon={{
                        ios: "sensor.fill",
                        android: "sensors",
                        web: "sensors",
                      }}
                      label="Monitoring stations"
                      hint="EPA AirNow"
                      value={showStations}
                      onValueChange={onToggleStations}
                    />
                  )}
                </>
              )}

            {condition === "wind" && (
              <>
                <SectionTitle>Wind style</SectionTitle>
                <Segmented
                  options={WIND_STYLES}
                  value={windStyle}
                  onChange={onWindStyleChange}
                />
              </>
            )}

            <SectionTitle>Traffic</SectionTitle>
            <SwitchRow
              icon={{ ios: "airplane", android: "flight", web: "flight" }}
              label="Aircraft"
              hint="adsb.fi"
              value={showPlanes}
              onValueChange={onTogglePlanes}
            />

            {/* Basemap credits (required by OpenStreetMap), in place of the map's own (i) button. */}
            <Pressable
              onPress={() => Linking.openURL(OSM_COPYRIGHT_URL)}
              accessibilityRole="link"
              accessibilityLabel="Map data credits"
              style={({ pressed }) => [
                styles.credits,
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.creditsText, { color: map.textSubtle }]}>
                Map data: OpenFreeMap · © OpenMapTiles · © OpenStreetMap
                contributors
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      )}

      <View style={styles.stack}>
        <HelperButton
          label="Find a fire"
          icon={{ ios: "magnifyingglass", android: "search", web: "search" }}
          active={false}
          onPress={onFindFire}
        />
        <HelperButton
          label={`Followed fires (${followingCount})`}
          icon={{
            ios: followingCount > 0 ? "bell.fill" : "bell",
            android: "notifications",
            web: "notifications",
          }}
          active={false}
          onPress={onFollowing}
        />
        <HelperButton
          label={
            locating ? "Finding your location" : "Center map on your location"
          }
          icon={{
            ios: "location.fill",
            android: "my_location",
            web: "my_location",
          }}
          active={false}
          loading={locating}
          onPress={onLocate}
        />
        <HelperButton
          label="Map layers"
          icon={{ ios: "square.3.layers.3d", android: "layers", web: "layers" }}
          active={expanded}
          onPress={() => setExpanded(!expanded)}
        />
      </View>
    </View>
  );
}

function SectionTitle({ children }: { children: string }) {
  const map = useMapTheme();
  return (
    <Text style={[styles.sectionTitle, { color: map.textSubtle }]}>
      {children}
    </Text>
  );
}

/** A row of mutually exclusive choices. */
function Segmented<T extends string | number>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  const map = useMapTheme();
  return (
    <View style={[styles.segment, { backgroundColor: map.button }]}>
      {options.map((option) => {
        const active = value === option.id;
        return (
          <Pressable
            key={option.id}
            onPress={() => onChange(option.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            style={[
              styles.segmentItem,
              active && { backgroundColor: map.active },
            ]}
          >
            <Text
              style={[
                styles.segmentLabel,
                { color: active ? map.onActive : map.text },
              ]}
            >
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** An on/off setting with an icon and a hint. */
function SwitchRow({
  icon,
  label,
  hint,
  value,
  onValueChange,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  hint: string;
  value: boolean;
  onValueChange: () => void;
}) {
  const map = useMapTheme();
  return (
    <View style={styles.switchRow}>
      <SymbolView name={icon} size={18} tintColor={map.text} />
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: map.text }]}>{label}</Text>
        <Text style={[styles.rowHint, { color: map.textSubtle }]}>{hint}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        accessibilityLabel={label}
        trackColor={{ true: map.active, false: map.buttonStrong }}
        thumbColor="#ffffff"
      />
    </View>
  );
}

/** One choice in a list where only one can be active (radio-style). */
function OptionRow({
  icon,
  label,
  hint,
  active,
  onPress,
}: {
  icon: SymbolViewProps["name"];
  label: string;
  hint?: string;
  active: boolean;
  onPress: () => void;
}) {
  const map = useMapTheme();
  const fg = active ? map.onActive : map.text;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected: active }}
      style={({ pressed }) => [
        styles.optionRow,
        active && { backgroundColor: map.active },
        pressed && styles.pressed,
      ]}
    >
      <SymbolView name={icon} size={18} tintColor={fg} />
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, { color: fg }]}>{label}</Text>
        {!!hint && (
          <Text
            numberOfLines={1}
            style={[
              styles.rowHint,
              { color: active ? map.onActive : map.textSubtle },
            ]}
          >
            {hint}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

function HelperButton({
  label,
  icon,
  active,
  loading = false,
  onPress,
}: {
  label: string;
  icon: SymbolViewProps["name"];
  active: boolean;
  loading?: boolean;
  onPress: () => void;
}) {
  const map = useMapTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={loading}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{
        selected: active,
        disabled: loading,
        busy: loading,
      }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: active ? map.active : map.panel,
          borderColor: map.border,
        },
        pressed && styles.pressed,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={map.text} />
      ) : (
        <SymbolView
          name={icon}
          size={22}
          tintColor={active ? map.onActive : map.text}
        />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    right: MapSurface.inset,
    left: MapSurface.inset,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    gap: 8,
  },
  stack: {
    gap: 8,
  },
  button: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  panel: {
    flex: 1,
    maxWidth: 320,
    maxHeight: 520,
    borderRadius: MapSurface.radius,
    borderWidth: MapSurface.borderWidth,
    overflow: "hidden",
    // Above the map's own logo and attribution, which Android draws raised.
    elevation: 8,
    shadowColor: "#000",
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  panelHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 6,
  },
  panelTitle: {
    fontSize: 17,
    fontWeight: "700",
  },
  panelBody: {
    flexGrow: 0,
  },
  panelContent: {
    paddingHorizontal: 8,
    paddingBottom: 12,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: "600",
    paddingHorizontal: 8,
    paddingTop: 12,
    paddingBottom: 6,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 10,
  },
  rowText: {
    flex: 1,
  },
  rowLabel: {
    fontSize: 15,
  },
  rowHint: {
    fontSize: 11,
    marginTop: 1,
  },
  segment: {
    flexDirection: "row",
    borderRadius: 10,
    padding: 3,
    marginHorizontal: 8,
    marginTop: 4,
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 6,
    borderRadius: 8,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  credits: {
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  creditsText: {
    fontSize: 10,
    lineHeight: 14,
  },
  pressed: {
    opacity: 0.7,
  },
});
