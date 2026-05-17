/**
 * Head yaw estimation for immersive “look at the shark” switching.
 * Uses MediaPipe Face Landmarker (478 pts) — nose vs eye midline is stable in-browser.
 */

import type { FaceLandmarker } from "@mediapipe/tasks-vision";

/** Half-range (deg, each side of center) mapped to strip ends — lower = more sensitive. */
export const HEAD_YAW_FULL_SPAN_DEG = 17;

/** Indices — MediaPipe Face Landmarker topology (same as legacy mesh). */
const NOSE_TIP = 1;
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;

export type NormalizedLm = { x: number; y: number; z?: number };

export function estimateHeadYawDegFromLandmarks(
  landmarks: NormalizedLm[]
): number | null {
  const nose = landmarks[NOSE_TIP];
  const le = landmarks[LEFT_EYE_OUTER];
  const re = landmarks[RIGHT_EYE_OUTER];
  if (!nose || !le || !re) return null;

  const eyeMidX = (le.x + re.x) / 2;
  const eyeSpan = Math.abs(re.x - le.x);
  if (eyeSpan < 1e-4) return null;

  /* Nose shifts horizontally relative to eyes when yawing. Positive ≈ looking toward camera-right in image coords. */
  const normalized = (nose.x - eyeMidX) / eyeSpan;
  const deg = normalized * 58;
  return Math.max(-55, Math.min(55, deg));
}

/**
 * Map smoothed yaw (deg) to investor strip index 0..count-1.
 * Landmark yaw sign is opposite “which shark I’m looking at” on screen — we negate so
 * turning toward screen-right selects the right-side investor (higher index).
 */
export function yawDegToInvestorIndex(
  yawDeg: number,
  investorCount: number,
  fullSpanDeg = HEAD_YAW_FULL_SPAN_DEG
): number {
  if (investorCount <= 1) return 0;
  const oriented = -yawDeg;
  const t = Math.max(-1, Math.min(1, oriented / fullSpanDeg));
  const idx = Math.round(((t + 1) / 2) * (investorCount - 1));
  return Math.max(0, Math.min(investorCount - 1, idx));
}

/**
 * MediaPipe Tasks Vision + TFLite log benign lines ("Created TensorFlow Lite XNNPACK
 * delegate…") in ways Turbopack surfaces as red errors. Install this for the whole
 * immersive session and dispose on exit.
 */
export function installMediapipeConsoleNoiseFilter(): () => void {
  const noisyLine = (args: unknown[]) => {
    const t = args.map((a) => String(a)).join(" ");
    return (
      /XNNPACK/i.test(t) ||
      /TensorFlow Lite/i.test(t) ||
      /delegate for CPU/i.test(t) ||
      /Created TensorFlow/i.test(t)
    );
  };

  const prev = {
    error: console.error,
    warn: console.warn,
    log: console.log,
    info: console.info,
  };

  console.error = (...a: unknown[]) => {
    if (!noisyLine(a)) prev.error.apply(console, a as []);
  };
  console.warn = (...a: unknown[]) => {
    if (!noisyLine(a)) prev.warn.apply(console, a as []);
  };
  console.log = (...a: unknown[]) => {
    if (!noisyLine(a)) prev.log.apply(console, a as []);
  };
  console.info = (...a: unknown[]) => {
    if (!noisyLine(a)) prev.info.apply(console, a as []);
  };

  return () => {
    console.error = prev.error;
    console.warn = prev.warn;
    console.log = prev.log;
    console.info = prev.info;
  };
}

export async function createFaceLandmarker(): Promise<FaceLandmarker | null> {
  if (typeof window === "undefined") return null;

  const wasmVer = "0.10.17";
  const wasmBase = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${wasmVer}/wasm`;
  const modelUrl =
    "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

  try {
    const { FaceLandmarker, FilesetResolver } = await import(
      "@mediapipe/tasks-vision"
    );
    const fileset = await FilesetResolver.forVisionTasks(wasmBase);

    const tryCreate = (delegate: "GPU" | "CPU") =>
      FaceLandmarker.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: modelUrl,
          delegate,
        },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: false,
        outputFacialTransformationMatrixes: false,
      });

    try {
      return await tryCreate("GPU");
    } catch {
      return await tryCreate("CPU");
    }
  } catch (e) {
    console.warn("[immersive-head-track] FaceLandmarker unavailable:", e);
    return null;
  }
}
