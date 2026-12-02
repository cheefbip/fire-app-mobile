import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { useMapTheme } from "@/hooks/use-map-theme";
import { CONDITIONS, type ConditionId } from "@/lib/conditions";

/** How the wind layer is drawn. */
export type WindStyle = "particles" | "strokes";

type Props = {
  bottom: number;
  showPlanes: boolean;
  showFires: boolean;
  condition: ConditionId | null;
  windStyle: WindStyle;
  showLabels: boolean;
  onTogglePlanes: () => void;
  onToggleLabels: () => void;
  onToggleFires: () => void;
  onSelectCondition: (id: ConditionId | null) => void;
  onWindStyleChange: (style: WindStyle) => void;
  /** Lets the screen hide other overlays while the layers panel is open. */
  onExpandedChange?: (expanded: boolean) => void;
};

const WIND_STYLES: { id: WindStyle; label: string; hint: string }[] = [
  { id: "particles", label: "Particles", hint: "Animated flow" },
  { id: "strokes", label: "Strokes", hint: "Still, lighter on battery" },
];

/**
 * Floating map controls, bottom-right just above the tab bar: fires on/off,
 * and a layers button that opens a panel with every other map layer
 * (overlays, wind style, aircraft).
 */
export function MapHelper({
  bottom,
  showPlanes,
  showFires,
  condition,
  windStyle,
  showLabels,
  onTogglePlanes,
  onToggleLabels,
  onToggleFires,
  onSelectCondition,
  onWindStyleChange,
  onExpandedChange,
}: Props) {
  const map = useMapTheme();
  const [expanded, setExpandedState] = useState(false);

  const setExpanded = (value: boolean) => {
    setExpandedState(value);
    onExpandedChange?.(value);
  };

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
                hint={c.source}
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
                    icon={{ ios: "number", android: "pin", web: "pin" }}
                    label="Numbers"
                    hint="Value in each hex"
                    value={showLabels}
                    onValueChange={onToggleLabels}
                  />
                </>
              )}

            {condition === "wind" && (
              <>
                <SectionTitle>Wind style</SectionTitle>
                <View style={[styles.segment, { backgroundColor: map.button }]}>
                  {WIND_STYLES.map((s) => {
                    const active = windStyle === s.id;
                    return (
                      <Pressable
                        key={s.id}
                        onPress={() => onWindStyleChange(s.id)}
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
                          {s.label}
                        </Text>
                        <Text
                          style={[
                            styles.segmentHint,
                            { color: active ? map.onActive : map.textSubtle },
                          ]}
                        >
                          {s.hint}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}

            <SectionTitle>Traffic</SectionTitle>
            <SwitchRow
              icon={{ ios: "airplane", android: "flight", web: "flight" }}
              label="Aircraft"
              hint="Live positions from adsb.fi"
              value={showPlanes}
              onValueChange={onTogglePlanes}
            />
          </ScrollView>
        </View>
      )}

      <View style={styles.stack}>
        <HelperButton
          label="Toggle fires"
          icon={{
            ios: "flame.fill",
            android: "local_fire_department",
            web: "local_fire_department",
          }}
          active={showFires}
          onPress={onToggleFires}
        />
        <HelperButton
          label="Map layers"
          icon={{ ios: "square.3.layers.3d", android: "layers", web: "layers" }}
          active={expanded || condition !== null || showPlanes}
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
  onPress,
}: {
  label: string;
  icon: SymbolViewProps["name"];
  active: boolean;
  onPress: () => void;
}) {
  const map = useMapTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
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
      <SymbolView
        name={icon}
        size={22}
        tintColor={active ? map.onActive : map.text}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    position: "absolute",
    right: 12,
    left: 12,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "flex-end",
    gap: 8,
  },
  stack: {
    gap: 10,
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
    borderRadius: 16,
    borderWidth: 1,
    overflow: "hidden",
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
    gap: 3,
  },
  segmentItem: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 7,
    borderRadius: 8,
  },
  segmentLabel: {
    fontSize: 14,
    fontWeight: "600",
  },
  segmentHint: {
    fontSize: 10,
    marginTop: 1,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  pressed: {
    opacity: 0.7,
  },
});
