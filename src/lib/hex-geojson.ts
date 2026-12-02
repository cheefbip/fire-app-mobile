import {
	boundsRect,
	hexWidthRadians,
	HEX_WIDTH_PX,
	MERC_LIMIT_Y,
	shadeMercator,
	toLonLat,
	type GridCondition,
	type MercPoint,
	type SampleCache,
} from "@/lib/conditions";
import type { Bounds } from "@/lib/geo";

// Builds the condition grid as GeoJSON for MapLibre to draw on the GPU.
//
// The honeycomb is anchored to the map (a fixed lattice in Web Mercator), so
// the map pans and zooms it natively with no JavaScript per frame. It's only
// rebuilt when the map settles or new samples arrive. Hex size steps with the
// sample zoom level: HEX_WIDTH_PX wide at whole zoom levels, scaling with the
// map in between.

export type HexFeatureProps =
	| { kind: "hex"; color: string }
	| { kind: "label"; label: string }
	| { kind: "wind"; opacity: number };

export type HexCollection = GeoJSON.FeatureCollection<
	GeoJSON.Polygon | GeoJSON.Point,
	HexFeatureProps
>;

export const EMPTY_HEXES: HexCollection = {
	type: "FeatureCollection",
	features: [],
};

/** Build past each edge of the view by this fraction of it, so short pans show filled hexes right away. */
const MARGIN = 0.5;
/** Safety cap on hexes per build. */
const MAX_HEXES = 4000;

// Wind strokes: a tapered wedge per hex, hairline at the tail and round at
// the head, pointing the way the wind blows. Length grows with speed up to
// STROKE_FULL_MPH; head width and opacity step up in bands. Below
// STROKE_MIN_MPH the direction is noise, so nothing is drawn.
const STROKE_MIN_MPH = 1;
const STROKE_FULL_MPH = 35;
/** Upper speed limit (mph) of each band, its head width (points) and opacity. */
const STROKE_BANDS = [
	{ below: 10, width: 3, opacity: 0.55 },
	{ below: 25, width: 4.5, opacity: 0.75 },
	{ below: Infinity, width: 6, opacity: 0.95 },
];
/** Points along the round head of each stroke. */
const HEAD_SEGMENTS = 6;

const ring = (points: MercPoint[]) => {
	const coords = points.map((p) => toLonLat(p.x, p.y));
	coords.push(coords[0]);
	return [coords];
};

/** Pointy-top hex around (x, y), radius r, in Mercator. */
function hexRing(x: number, y: number, r: number) {
	const points: MercPoint[] = [];
	for (let k = 0; k < 6; k++) {
		const a = (Math.PI / 3) * k + Math.PI / 6;
		points.push({ x: x + r * Math.cos(a), y: y + r * Math.sin(a) });
	}
	return ring(points);
}

/**
 * Tapered stroke centered on (x, y), pointing where the wind blows
 * ("from" + 180°). `half` is half its length, `head` the head's radius.
 */
function strokeRing(
	x: number,
	y: number,
	fromDeg: number,
	half: number,
	head: number,
) {
	const b = ((fromDeg + 180) * Math.PI) / 180;
	// Mercator y points north.
	const ux = Math.sin(b);
	const uy = Math.cos(b);
	const px = uy;
	const py = -ux;
	const hx = x + ux * (half - head);
	const hy = y + uy * (half - head);
	const points: MercPoint[] = [{ x: x - ux * half, y: y - uy * half }];
	for (let k = 0; k <= HEAD_SEGMENTS; k++) {
		const t = (Math.PI * k) / HEAD_SEGMENTS;
		points.push({
			x: hx + head * (px * Math.cos(t) + ux * Math.sin(t)),
			y: hy + head * (py * Math.cos(t) + uy * Math.sin(t)),
		});
	}
	return ring(points);
}

/**
 * The condition grid for the view: colored hexes plus a label point per hex,
 * or, for wind, a tapered stroke per hex (`strokes: false` builds nothing for
 * wind, since particles draw it instead).
 */
export function buildHexes(
	condition: GridCondition,
	samples: SampleCache | undefined,
	bounds: Bounds,
	zoom: number,
	strokes: boolean,
): HexCollection {
	const wind = condition.display === "arrows";
	if (!samples?.size || (wind && !strokes)) return EMPTY_HEXES;

	const view = boundsRect(bounds);
	const mx = (view.x1 - view.x0) * MARGIN;
	const my = (view.y1 - view.y0) * MARGIN;
	const rect = {
		x0: Math.max(-Math.PI, view.x0 - mx),
		x1: Math.min(Math.PI, view.x1 + mx),
		y0: Math.max(-MERC_LIMIT_Y, view.y0 - my),
		y1: Math.min(MERC_LIMIT_Y, view.y1 + my),
	};

	const width = hexWidthRadians(zoom);
	const r = width / Math.sqrt(3);
	const rowStep = 1.5 * r;
	const centers: MercPoint[] = [];
	for (
		let j = Math.floor(rect.y0 / rowStep);
		j <= Math.ceil(rect.y1 / rowStep) && centers.length < MAX_HEXES;
		j++
	) {
		const offset = j % 2 === 0 ? 0 : width / 2;
		for (
			let i = Math.floor((rect.x0 - offset) / width);
			i <= Math.ceil((rect.x1 - offset) / width);
			i++
		) {
			centers.push({ x: i * width + offset, y: j * rowStep });
		}
	}

	const shades = shadeMercator(condition, samples, centers, rect);
	const features: HexCollection["features"] = [];
	/** Mercator radians per screen point at the hexes' design size. */
	const perPoint = width / HEX_WIDTH_PX;

	shades.forEach((shade, i) => {
		if (!shade) return;
		const { x, y } = centers[i];
		if (wind) {
			if (shade.direction == null || shade.value < STROKE_MIN_MPH) return;
			const scale = 0.45 + 0.55 * Math.min(shade.value / STROKE_FULL_MPH, 1);
			const band = STROKE_BANDS.find((b) => shade.value < b.below)!;
			features.push({
				type: "Feature",
				geometry: {
					type: "Polygon",
					coordinates: strokeRing(
						x,
						y,
						shade.direction,
						r * 0.8 * scale,
						(band.width / 2) * perPoint,
					),
				},
				properties: { kind: "wind", opacity: band.opacity },
			});
			return;
		}
		features.push({
			type: "Feature",
			geometry: { type: "Polygon", coordinates: hexRing(x, y, r) },
			properties: { kind: "hex", color: shade.color },
		});
		features.push({
			type: "Feature",
			geometry: { type: "Point", coordinates: toLonLat(x, y) },
			properties: { kind: "label", label: shade.label },
		});
	});

	return { type: "FeatureCollection", features };
}
