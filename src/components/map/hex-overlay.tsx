import { GeoJSONSource, Layer } from "@maplibre/maplibre-react-native";
import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";

import type { Condition, SampleCache } from "@/lib/conditions";
import type { Bounds } from "@/lib/geo";
import { buildHexes, EMPTY_HEXES } from "@/lib/hex-geojson";
import type { MapViewStore } from "@/lib/map-view-store";

import type { WindStyle } from "./map-helper";
import { WindParticles } from "./wind-particles";

// The condition grid is drawn by MapLibre itself, on the GPU, as part of the
// map: colored hexes, their numbers, and wind strokes are all features of one
// GeoJSON source. They move with the map in the same frame, with no
// JavaScript while panning. Only the animated wind particles are a separate
// (Skia) overlay, which hides while the map moves.

/** Layers go under the fire layers, like the raster conditions. */
const BELOW = "wildfire-perimeter-fill";
/** Numbers stay readable but let the map show through. */
const LABEL_OPACITY = 0.6;

type HexMapLayersProps = {
  condition: Condition | null;
  samples: SampleCache | undefined;
  /** Settled view; the grid is rebuilt when these change. */
  bounds: Bounds;
  zoom: number;
  windStyle: WindStyle;
  /** Numbers in each hex. */
  showLabels: boolean;
  fillOpacity: number;
  labelColor: string;
  haloColor: string;
};

/**
 * Condition grid as map layers. Render inside <Map>. Stays mounted (empty when
 * no grid condition is on) so its layers keep their place under the fires.
 */
export function HexMapLayers({
  condition,
  samples,
  bounds,
  zoom,
  windStyle,
  showLabels,
  fillOpacity,
  labelColor,
  haloColor,
}: HexMapLayersProps) {
  const data = useMemo(
    () =>
      condition?.kind === "grid"
        ? buildHexes(condition, samples, bounds, zoom, windStyle === "strokes")
        : EMPTY_HEXES,
    [condition, samples, bounds, zoom, windStyle],
  );

  return (
    <GeoJSONSource id="condition-grid" data={data}>
      <Layer
        id="condition-grid-fill"
        type="fill"
        beforeId={BELOW}
        filter={["==", ["get", "kind"], "hex"]}
        paint={{
          "fill-color": ["get", "color"],
          "fill-opacity": fillOpacity,
          // Antialiasing outlines each hex; off, the cells meet without seams.
          "fill-antialias": false,
        }}
      />
      <Layer
        id="condition-grid-wind-halo"
        type="line"
        beforeId={BELOW}
        filter={["==", ["get", "kind"], "wind"]}
        paint={{
          "line-color": haloColor,
          "line-width": 1.5,
          "line-opacity": ["*", ["get", "opacity"], 0.7],
        }}
      />
      <Layer
        id="condition-grid-wind"
        type="fill"
        beforeId={BELOW}
        filter={["==", ["get", "kind"], "wind"]}
        paint={{
          "fill-color": labelColor,
          "fill-opacity": ["get", "opacity"],
        }}
      />
      <Layer
        id="condition-grid-labels"
        type="symbol"
        beforeId={BELOW}
        filter={["==", ["get", "kind"], "label"]}
        layout={{
          visibility: showLabels ? "visible" : "none",
          "text-field": ["get", "label"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
        }}
        paint={{
          "text-color": labelColor,
          "text-opacity": LABEL_OPACITY,
          "text-halo-color": haloColor,
          "text-halo-width": 1,
        }}
      />
    </GeoJSONSource>
  );
}

type WindParticleLayerProps = {
  condition: Condition | null;
  samples: SampleCache | undefined;
  view: MapViewStore;
  windStyle: WindStyle;
  color: string;
};

/** Animated wind particles over the map, when wind is on in particle style. Render outside <Map>. */
export function WindParticleLayer({
  condition,
  samples,
  view,
  windStyle,
  color,
}: WindParticleLayerProps) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const on =
    condition?.kind === "grid" &&
    condition.display === "arrows" &&
    windStyle === "particles";
  if (!on) return null;
  return (
    <View
      style={styles.overlay}
      onLayout={(event) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== size.width || height !== size.height)
          setSize({ width, height });
      }}
    >
      {size.width > 0 && (
        <WindParticles
          condition={condition}
          samples={samples}
          view={view}
          width={size.width}
          height={size.height}
          color={color}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    pointerEvents: "none",
  },
});
