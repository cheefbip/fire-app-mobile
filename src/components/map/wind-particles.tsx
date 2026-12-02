import { Canvas, Group, Path, usePathValue } from "@shopify/react-native-skia";
import { useEffect, useMemo, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { useFrameCallback, useSharedValue } from "react-native-reanimated";

import {
  shadeHexes,
  type GridCondition,
  type MapView,
  type SampleCache,
} from "@/lib/conditions";
import type { MapViewStore } from "@/lib/map-view-store";

// Animated wind particles, drawn by Skia on the GPU. The animation loop runs
// on the UI thread (Reanimated frame callback), so JavaScript only does work
// when the map moves or new data arrives.
//
// Particles live in map coordinates (Web Mercator radians), not screen
// points, and are projected through the camera every frame, so they stay
// glued to the map while it pans and zooms. The camera comes from the map's
// region events, which reach us a frame or two after the map has drawn (they
// go through the JS thread), so the frame loop extrapolates the camera's
// recent motion to catch up with where the map actually is.
//
// Even so, an overlay can't move in the same frame as the map, so particles
// hide the moment the map starts moving and fade back in, freshly spawned,
// once it stops (the same trick most wind maps use). The wind grid is rebuilt
// once the map settles.
//
// Kept deliberately light so the map stays readable: few particles, thin
// strokes, short streaks, and a tail that fades out.

/** Spacing of the wind vector grid, in screen points. */
const FIELD_STEP = 40;
/** One particle per this many square points of screen (~130 on a phone). */
const AREA_PER_PARTICLE = 2600;
/** Screen speed per mph of wind, in points per second. */
const PX_PER_SEC_PER_MPH = 1.1;
/** Streak length = distance the particle covers in this many seconds. */
const STREAK_SECONDS = 0.6;
/** Particle lifetime range, seconds. */
const LIFE_MIN = 2.5;
const LIFE_MAX = 5;
/** Grow in / fade out over this many seconds at each end of a particle's life. */
const FADE_SECONDS = 0.6;
/** Streak is drawn in this many pieces, faint at the tail, brightest at the head. */
const SEGMENT_OPACITY = [0.12, 0.3, 0.55];
const STROKE_WIDTH = 1.5;

/** The wind grid reaches this fraction of the screen past each edge. */
const FIELD_MARGIN = 0.3;
/** Rebuild the grid once the map has been still this long (ms). */
const SETTLE_MS = 100;
/** The map counts as moving until this long (ms) after its last camera event. */
const MOVING_MS = 120;
/** Overall fade speeds (full opacity per second) when the map starts and stops moving. */
const FADE_OUT_PER_SEC = 25;
const FADE_IN_PER_SEC = 2.5;

/** Predict the camera this far past the newest event (ms), to cover event latency. */
const PREDICT_LEAD_MS = 16;
/** Never extrapolate further than this (ms) past an event. */
const PREDICT_MAX_MS = 45;
/** Events further apart than this (ms) mean the map had stopped. */
const STILL_GAP_MS = 90;

/** Per-particle slots in the flat state array: world x, world y, age, life. */
const STRIDE = 4;

/** Camera in Mercator radians: center and radians per screen point. */
type Camera = { x: number; y: number; rpp: number };

/** Latest camera event plus its velocity (per ms; `vz` is d ln(rpp)), for prediction. */
type CameraTrack = Camera & { t: number; vx: number; vy: number; vz: number };

type WindField = {
  cols: number;
  rows: number;
  /**
   * Camera and (margin-padded) frame size the grid was built for; grid point
   * (c, r) sits at (c, r) * FIELD_STEP in that frame.
   */
  cam: Camera;
  fw: number;
  fh: number;
  /** Screen velocity per grid point, points/second. NaN where there's no data. */
  u: number[];
  v: number[];
};

const EMPTY_FIELD: WindField = {
  cols: 0,
  rows: 0,
  cam: { x: 0, y: 0, rpp: 1 },
  fw: 0,
  fh: 0,
  u: [],
  v: [],
};

/** MapLibre draws the whole world 512 points wide at zoom 0, doubling each level. */
const radiansPerPoint = (zoom: number) => (2 * Math.PI) / (512 * 2 ** zoom);
const toMercY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

function toCamera(view: MapView): Camera {
  return {
    x: (view.center[0] * Math.PI) / 180,
    y: toMercY(view.center[1]),
    rpp: radiansPerPoint(view.zoom),
  };
}

function buildField(
  condition: GridCondition,
  samples: SampleCache | undefined,
  view: MapView,
  width: number,
  height: number,
): WindField {
  // Same center, bigger frame: shadeHexes then covers the margin too.
  const fw = width * (1 + 2 * FIELD_MARGIN);
  const fh = height * (1 + 2 * FIELD_MARGIN);
  const cols = Math.ceil(fw / FIELD_STEP) + 1;
  const rows = Math.ceil(fh / FIELD_STEP) + 1;
  const points = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++)
      points.push({ cx: c * FIELD_STEP, cy: r * FIELD_STEP });
  }
  const shades = shadeHexes(condition, samples, view, fw, fh, points);
  const u: number[] = [];
  const v: number[] = [];
  for (const shade of shades) {
    if (!shade || shade.direction == null) {
      u.push(NaN);
      v.push(NaN);
      continue;
    }
    // Direction is where the wind comes FROM; particles move the other way.
    // Screen y points down and north is always up.
    const to = ((shade.direction + 180) * Math.PI) / 180;
    const speed = shade.value * PX_PER_SEC_PER_MPH;
    u.push(Math.sin(to) * speed);
    v.push(-Math.cos(to) * speed);
  }
  return { cols, rows, cam: toCamera(view), fw, fh, u, v };
}

type Props = {
  condition: GridCondition;
  samples: SampleCache | undefined;
  view: MapViewStore;
  width: number;
  height: number;
  color: string;
};

export function WindParticles({
  condition,
  samples,
  view,
  width,
  height,
  color,
}: Props) {
  const field = useSharedValue<WindField>(EMPTY_FIELD);
  const particles = useSharedValue<number[]>([]);
  const camera = useSharedValue<CameraTrack>({
    ...toCamera(view.get()),
    t: 0,
    vx: 0,
    vy: 0,
    vz: 0,
  });
  /** The predicted camera this frame is drawn with. */
  const drawCam = useSharedValue<Camera>(toCamera(view.get()));
  const size = useSharedValue({ width, height });
  /** Overall opacity: 0 while the map moves. */
  const alpha = useSharedValue(1);
  /** Set once particles are fully hidden, so they respawn in the new view. */
  const hidden = useSharedValue(false);
  const tick = useSharedValue(0);

  const count = useMemo(
    () => Math.max(20, Math.round((width * height) / AREA_PER_PARTICLE)),
    [width, height],
  );

  useEffect(() => {
    size.set({ width, height });
  }, [width, height, size]);

  // Follow the camera on every map event, tracking its velocity. Events can
  // arrive bunched up when JS is busy, so very close ones keep the old velocity.
  useEffect(() => {
    let prev: CameraTrack | null = null;
    return view.subscribeLive((next) => {
      const cam = toCamera(next);
      const t = Date.now();
      let vx = 0;
      let vy = 0;
      let vz = 0;
      if (prev) {
        const dt = t - prev.t;
        if (dt < 4) {
          ({ vx, vy, vz } = prev);
        } else if (dt < STILL_GAP_MS) {
          // Light smoothing against uneven event spacing.
          vx = 0.6 * ((cam.x - prev.x) / dt) + 0.4 * prev.vx;
          vy = 0.6 * ((cam.y - prev.y) / dt) + 0.4 * prev.vy;
          vz = 0.6 * (Math.log(cam.rpp / prev.rpp) / dt) + 0.4 * prev.vz;
        }
      }
      prev = { ...cam, t, vx, vy, vz };
      camera.set(prev);
    });
  }, [view, camera]);

  // Rebuild the wind grid when data arrives and once the map settles.
  const samplesRef = useRef(samples);
  useEffect(() => {
    samplesRef.current = samples;
    field.set(buildField(condition, samples, view.get(), width, height));
  }, [condition, samples, view, width, height, field]);

  useEffect(() => {
    let settle: ReturnType<typeof setTimeout> | null = null;
    const unsubscribe = view.subscribe(() => {
      if (settle) clearTimeout(settle);
      settle = setTimeout(
        () =>
          field.set(
            buildField(
              condition,
              samplesRef.current,
              view.get(),
              width,
              height,
            ),
          ),
        SETTLE_MS,
      );
    });
    return () => {
      if (settle) clearTimeout(settle);
      unsubscribe();
    };
  }, [view, condition, width, height, field]);

  useFrameCallback((frame) => {
    "worklet";
    const dt = Math.min((frame.timeSincePreviousFrame ?? 16) / 1000, 0.05);
    const f = field.value;
    const { width: w, height: h } = size.value;

    // Where the map is now: the newest camera event, carried forward along
    // its velocity to cover the time the event took to get here.
    const track = camera.value;
    const since = Date.now() - track.t;
    let cam: Camera = track;
    if (since < STILL_GAP_MS) {
      const ahead = Math.min(since + PREDICT_LEAD_MS, PREDICT_MAX_MS);
      cam = {
        x: track.x + track.vx * ahead,
        y: track.y + track.vy * ahead,
        rpp: track.rpp * Math.exp(track.vz * ahead),
      };
    }
    drawCam.set(cam);

    // Hide while the map moves; fade back in once it stops.
    const moving = track.t > 0 && since < MOVING_MS;
    const a = moving
      ? Math.max(0, alpha.value - dt * FADE_OUT_PER_SEC)
      : Math.min(1, alpha.value + dt * FADE_IN_PER_SEC);
    if (a !== alpha.value) alpha.set(a);
    const wasHidden = hidden.value;
    if (moving && a === 0 && !wasHidden) hidden.set(true);
    if (!moving && wasHidden) hidden.set(false);

    /** Wind at a world point, in screen points/second (bilinear; NaN if unknown). */
    const sample = (wx: number, wy: number) => {
      const gx = ((wx - f.cam.x) / f.cam.rpp + f.fw / 2) / FIELD_STEP;
      const gy = ((f.cam.y - wy) / f.cam.rpp + f.fh / 2) / FIELD_STEP;
      const c0 = Math.floor(gx);
      const r0 = Math.floor(gy);
      if (c0 < 0 || r0 < 0 || c0 + 1 >= f.cols || r0 + 1 >= f.rows)
        return [NaN, NaN];
      const tx = gx - c0;
      const ty = gy - r0;
      const i00 = r0 * f.cols + c0;
      const i10 = i00 + 1;
      const i01 = i00 + f.cols;
      const i11 = i01 + 1;
      const lerp = (a: number[]) =>
        (a[i00] * (1 - tx) + a[i10] * tx) * (1 - ty) +
        (a[i01] * (1 - tx) + a[i11] * tx) * ty;
      return [lerp(f.u), lerp(f.v)];
    };

    const spawn = (arr: number[], i: number, randomAge: boolean) => {
      const life = LIFE_MIN + Math.random() * (LIFE_MAX - LIFE_MIN);
      arr[i] = cam.x + (Math.random() - 0.5) * w * cam.rpp;
      arr[i + 1] = cam.y - (Math.random() - 0.5) * h * cam.rpp;
      arr[i + 2] = randomAge ? Math.random() * life : 0;
      arr[i + 3] = life;
    };

    particles.modify((arr) => {
      "worklet";
      // Fully hidden: nothing to animate until the map stops.
      if (moving && a === 0) return arr;
      if (arr.length !== count * STRIDE || (!moving && wasHidden)) {
        arr.length = count * STRIDE;
        for (let i = 0; i < arr.length; i += STRIDE) spawn(arr, i, true);
        return arr;
      }
      for (let i = 0; i < arr.length; i += STRIDE) {
        const sx = (arr[i] - cam.x) / cam.rpp + w / 2;
        const sy = (cam.y - arr[i + 1]) / cam.rpp + h / 2;
        const [u, v] = sample(arr[i], arr[i + 1]);
        arr[i + 2] += dt;
        if (
          Number.isNaN(u) ||
          arr[i + 2] >= arr[i + 3] ||
          sx < 0 ||
          sx > w ||
          sy < 0 ||
          sy > h
        ) {
          spawn(arr, i, false);
          continue;
        }
        // Constant on-screen speed at any zoom.
        arr[i] += u * dt * cam.rpp;
        arr[i + 1] -= v * dt * cam.rpp;
      }
      return arr;
    });
    tick.set(tick.value + 1);
  });

  // One path per streak piece, so each can have its own opacity. The streak
  // points back along the particle's velocity; it grows in at birth and
  // shrinks away at death so particles never pop.
  const segmentPath = (piece: number) =>
    // eslint-disable-next-line react-hooks/rules-of-hooks
    usePathValue((builder) => {
      "worklet";
      // Reading tick subscribes this path to every frame.
      if (tick.value < 0) return;
      const arr = particles.value;
      const f = field.value;
      const cam = drawCam.value;
      const { width: w, height: h } = size.value;
      const pieces = SEGMENT_OPACITY.length;
      for (let i = 0; i < arr.length; i += STRIDE) {
        const age = arr[i + 2];
        const life = arr[i + 3];
        const fade = Math.min(
          1,
          age / FADE_SECONDS,
          (life - age) / FADE_SECONDS,
        );
        if (fade <= 0) continue;
        const x = (arr[i] - cam.x) / cam.rpp + w / 2;
        const y = (cam.y - arr[i + 1]) / cam.rpp + h / 2;
        // Nearest grid point is plenty for the streak's direction.
        const c = Math.round(
          ((arr[i] - f.cam.x) / f.cam.rpp + f.fw / 2) / FIELD_STEP,
        );
        const r = Math.round(
          ((f.cam.y - arr[i + 1]) / f.cam.rpp + f.fh / 2) / FIELD_STEP,
        );
        if (c < 0 || r < 0 || c >= f.cols || r >= f.rows) continue;
        const idx = r * f.cols + c;
        const u = f.u[idx];
        const v = f.v[idx];
        if (Number.isNaN(u)) continue;
        // Tail end (k = 0) to head (k = pieces).
        const lx = -u * STREAK_SECONDS * fade;
        const ly = -v * STREAK_SECONDS * fade;
        const a0 = 1 - piece / pieces;
        const a1 = 1 - (piece + 1) / pieces;
        builder.moveTo(x + lx * a0, y + ly * a0);
        builder.lineTo(x + lx * a1, y + ly * a1);
      }
    });

  const p0 = segmentPath(0);
  const p1 = segmentPath(1);
  const p2 = segmentPath(2);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Canvas style={StyleSheet.absoluteFill}>
        <Group opacity={alpha}>
          {[p0, p1, p2].map((path, i) => (
            <Path
              key={i}
              path={path}
              style="stroke"
              strokeWidth={STROKE_WIDTH}
              strokeCap="round"
              color={color}
              opacity={SEGMENT_OPACITY[i]}
            />
          ))}
        </Group>
      </Canvas>
    </View>
  );
}
