import { SymbolView } from "expo-symbols";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { MapSurface } from "@/constants/theme";
import { useMapTheme } from "@/hooks/use-map-theme";
import {
  formatValue,
  type Condition,
  type GridCondition,
} from "@/lib/conditions";

type Props = {
  bottom: number;
  condition: Condition | null;
  conditionLoading: boolean;
  conditionError: string;
  /** A second source line for the overlay, e.g. stations shown on top of it. */
  extraSource?: string;
  /** False when the overlay's own data (e.g. hex cells) is hidden, so its source isn't shown. */
  showSource?: boolean;
  planeCount: number | null;
  planeError: string;
};

/** Width of the gradient bar; the card is sized around it. */
const BAR_WIDTH = 188;
const BAR_HEIGHT = 6;
/** Ticks closer than this (fraction of the bar) to the previous one are skipped. */
const MIN_TICK_GAP = 0.12;

/**
 * Compact key, bottom-left: the active overlay's scale as a gradient bar
 * (or category swatches), its data source, and the aircraft count.
 */
export function MapLegend({
  bottom,
  condition,
  conditionLoading,
  conditionError,
  extraSource,
  showSource = true,
  planeCount,
  planeError,
}: Props) {
  const map = useMapTheme();
  if (!condition && planeCount === null) return null;

  const scale =
    condition?.kind === "grid" && condition.display !== "arrows"
      ? condition
      : null;

  return (
    <View
      style={[
        styles.card,
        { bottom, backgroundColor: map.panelSolid, borderColor: map.border },
      ]}
      pointerEvents="none"
    >
      {condition && (
        <View style={styles.section}>
          <View style={styles.titleRow}>
            <Text numberOfLines={1} style={[styles.title, { color: map.text }]}>
              {condition.label}
            </Text>
            {conditionLoading && (
              <ActivityIndicator size="small" color={map.spinner} />
            )}
          </View>

          {scale &&
            (scale.categories ? (
              <CategoryScale condition={scale} />
            ) : (
              <GradientScale condition={scale} />
            ))}

          {!scale && !!condition.legend?.length && (
            <View style={styles.swatches}>
              {condition.legend.map((item) => (
                <View key={item.label} style={styles.swatchItem}>
                  <View
                    style={[styles.swatch, { backgroundColor: item.color }]}
                  />
                  <Text style={[styles.small, { color: map.textBody }]}>
                    {item.label}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {showSource && (
            <Text
              numberOfLines={1}
              style={[styles.source, { color: map.textSubtle }]}
            >
              {condition.source}
            </Text>
          )}
          {!!extraSource && (
            <Text
              numberOfLines={1}
              style={[styles.source, { color: map.textSubtle }]}
            >
              {extraSource}
            </Text>
          )}
          {!!conditionError && (
            <Text
              numberOfLines={2}
              style={[styles.source, { color: map.error }]}
            >
              {conditionError}
            </Text>
          )}
        </View>
      )}

      {planeCount !== null && (
        <View style={styles.section}>
          <View style={styles.titleRow}>
            <SymbolView
              name={{ ios: "airplane", android: "flight", web: "flight" }}
              size={13}
              tintColor={map.text}
            />
            <Text
              numberOfLines={1}
              style={[styles.small, styles.bold, { color: map.text }]}
            >
              {planeCount.toLocaleString()} aircraft in view
            </Text>
          </View>
          <Text style={[styles.source, { color: map.textSubtle }]}>
            adsb.fi
          </Text>
          {!!planeError && (
            <Text
              numberOfLines={2}
              style={[styles.source, { color: map.error }]}
            >
              {planeError}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/**
 * One equal-width segment per color, like the official AQI chart, with the
 * value where each category starts under each boundary: 0, 50, 100, ...
 */
function CategoryScale({ condition }: { condition: GridCondition }) {
  const map = useMapTheme();
  const { stops } = condition;

  // Collapse each run of same-colored stops (AQI has 0 and 50 both green).
  const bands: { color: string; from: number; to: number }[] = [];
  for (const [value, color] of stops) {
    const last = bands[bands.length - 1];
    if (last && last.color === color) last.to = value;
    else bands.push({ color, from: value, to: value });
  }

  const gap = 2;
  const width = (BAR_WIDTH - gap * (bands.length - 1)) / bands.length;
  return (
    <View>
      <View style={styles.segments}>
        {bands.map((band, i) => (
          <View
            key={i}
            style={[
              styles.segment,
              {
                width,
                backgroundColor: band.color,
                borderTopLeftRadius: i === 0 ? BAR_HEIGHT / 2 : 1,
                borderBottomLeftRadius: i === 0 ? BAR_HEIGHT / 2 : 1,
                borderTopRightRadius:
                  i === bands.length - 1 ? BAR_HEIGHT / 2 : 1,
                borderBottomRightRadius:
                  i === bands.length - 1 ? BAR_HEIGHT / 2 : 1,
              },
            ]}
          />
        ))}
      </View>
      <View style={styles.ticks}>
        {bands.map((band, i) => {
          // Boundary label: where the previous category ends (50, 100, ...).
          const label = formatValue(
            condition.id,
            i === 0 ? band.from : bands[i - 1].to,
          );
          const x = i * (width + gap) - gap / 2;
          return (
            <Text
              key={i}
              numberOfLines={1}
              style={[
                styles.small,
                styles.tick,
                { color: map.textBody },
                i === 0
                  ? { left: 0, textAlign: "left" }
                  : { left: x - TICK_WIDTH / 2, textAlign: "center" },
              ]}
            >
              {label}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

/** The condition's color stops as one gradient bar, with values (and end words) under it. */
function GradientScale({ condition }: { condition: GridCondition }) {
  const map = useMapTheme();
  const { stops } = condition;
  const min = stops[0][0];
  const max = stops[stops.length - 1][0];
  const at = (value: number) => (max > min ? (value - min) / (max - min) : 0);

  // Smooth blend for the bar: a run of stops with the same color (AQI's hard
  // category steps, e.g. green at 0 and 50) becomes one stop in its middle, so
  // each color fades into the next. The ends stay pinned to the bar's edges.
  const blend: { offset: number; color: string }[] = [];
  for (let i = 0; i < stops.length;) {
    let j = i;
    while (j + 1 < stops.length && stops[j + 1][1] === stops[i][1]) j++;
    const offset =
      i === 0
        ? 0
        : j === stops.length - 1
          ? 1
          : at((stops[i][0] + stops[j][0]) / 2);
    blend.push({ offset, color: stops[i][1] });
    i = j + 1;
  }

  // One tick per stop, skipping any crowded against the previous one (AQI has
  // stops at 50 and 51 for its hard color steps). The top value reads "N+",
  // and end words (Dry / Wet) replace the end values when the layer has them.
  let ticks: { pos: number; label: string }[] = [];
  for (const [value] of stops) {
    const pos = at(value);
    if (ticks.length && pos - ticks[ticks.length - 1].pos < MIN_TICK_GAP)
      continue;
    ticks.push({ pos, label: formatValue(condition.id, value) });
  }
  ticks[ticks.length - 1].label += "+";
  if (condition.ends) {
    ticks[0].label = condition.ends[0];
    ticks[ticks.length - 1].label = condition.ends[1];
  }

  // Drop middle values that would run into the end labels.
  const width = (label: string) => label.length * CHAR_WIDTH;
  const leftEdge = width(ticks[0].label) + TICK_GAP;
  const rightEdge = BAR_WIDTH - width(ticks[ticks.length - 1].label) - TICK_GAP;
  ticks = ticks.filter((tick, i) => {
    if (i === 0 || i === ticks.length - 1) return true;
    const x = tick.pos * BAR_WIDTH;
    const half = width(tick.label) / 2;
    return x - half >= leftEdge && x + half <= rightEdge;
  });

  const id = `legend-${condition.id}`;
  return (
    <View>
      <Svg width={BAR_WIDTH} height={BAR_HEIGHT}>
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
            {blend.map(({ offset, color }, i) => (
              <Stop key={i} offset={offset} stopColor={color} />
            ))}
          </LinearGradient>
        </Defs>
        <Rect
          width={BAR_WIDTH}
          height={BAR_HEIGHT}
          rx={BAR_HEIGHT / 2}
          fill={`url(#${id})`}
        />
      </Svg>
      <View style={styles.ticks}>
        {ticks.map((tick, i) => {
          const first = i === 0;
          const lastTick = i === ticks.length - 1;
          return (
            <Text
              key={i}
              numberOfLines={1}
              style={[
                styles.small,
                styles.tick,
                { color: map.textBody },
                first
                  ? { left: 0, textAlign: "left" }
                  : lastTick
                    ? { right: 0, textAlign: "right" }
                    : {
                        left: tick.pos * BAR_WIDTH - TICK_WIDTH / 2,
                        textAlign: "center",
                      },
              ]}
            >
              {tick.label}
            </Text>
          );
        })}
      </View>
    </View>
  );
}

const TICK_WIDTH = 64;
/** Rough width of one 11 pt character, for spacing tick labels. */
const CHAR_WIDTH = 6;
/** Minimum space between tick labels. */
const TICK_GAP = 4;

const styles = StyleSheet.create({
  card: {
    position: "absolute",
    left: MapSurface.inset,
    borderRadius: MapSurface.radius,
    borderWidth: MapSurface.borderWidth,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
    // Above the map's own logo, which Android draws raised.
    elevation: 8,
  },
  section: {
    width: BAR_WIDTH,
    gap: 5,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  title: {
    flexShrink: 1,
    fontWeight: "700",
    fontSize: 13,
  },
  bold: {
    fontWeight: "600",
  },
  segments: {
    flexDirection: "row",
    gap: 2,
  },
  segment: {
    height: BAR_HEIGHT,
  },
  ticks: {
    height: 14,
    marginTop: 3,
  },
  tick: {
    position: "absolute",
    top: 0,
    width: TICK_WIDTH,
  },
  swatches: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: 10,
    rowGap: 4,
  },
  swatchItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 3,
  },
  small: {
    fontSize: 11,
  },
  source: {
    fontSize: 10,
  },
});
