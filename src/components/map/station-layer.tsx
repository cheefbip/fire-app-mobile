import { GeoJSONSource, Layer } from "@maplibre/maplibre-react-native";

import type { Station, StationCollection } from "@/lib/airnow";

type Props = {
  stations: StationCollection;
  visible: boolean;
  haloColor: string;
  onSelect: (station: Station) => void;
};

/**
 * AirNow monitoring stations as map layers: a dot in the station's AQI
 * category color, with its AQI inside once zoomed in far enough to read.
 * Render inside <Map>, after the fire layers (it sits just under the hotspots).
 */
export function StationLayer({
  stations,
  visible,
  haloColor,
  onSelect,
}: Props) {
  const visibility = visible ? "visible" : "none";
  return (
    <GeoJSONSource
      id="air-stations"
      data={stations}
      onPress={(event) => {
        const pressed = event.nativeEvent.features[0];
        const id = pressed?.properties?.id;
        if (id == null) return;
        event.stopPropagation();
        const station = stations.features.find(
          (feature) => feature.properties.id === String(id),
        );
        if (station) onSelect(station);
      }}
    >
      <Layer
        id="air-station-dots"
        type="circle"
        beforeId="fire-hotspot-circles"
        layout={{ visibility }}
        paint={{
          "circle-color": ["get", "color"],
          // Small dots zoomed out, big enough for a number zoomed in.
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["zoom"],
            3,
            3.5,
            6,
            6,
            7,
            11,
          ],
          "circle-stroke-color": haloColor,
          "circle-stroke-width": 1.5,
        }}
      />
      <Layer
        id="air-station-labels"
        type="symbol"
        beforeId="fire-hotspot-circles"
        minzoom={7}
        layout={{
          visibility,
          "text-field": ["get", "label"],
          "text-font": ["Noto Sans Regular"],
          "text-size": 10,
          "text-allow-overlap": true,
        }}
        paint={{ "text-color": ["get", "textColor"] }}
      />
    </GeoJSONSource>
  );
}
