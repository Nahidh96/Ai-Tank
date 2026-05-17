/**
 * Lightweight Voice Activity Detection (VAD) built on the Web Audio API.
 *
 * Strategy:
 *   1. Compute RMS amplitude of the mic stream every animation frame.
 *   2. Mark "speaking" when RMS crosses `threshold`.
 *   3. Mark "ended" after `silenceMs` of continuous sub-threshold audio,
 *      provided the user actually spoke for at least `minSpeechMs` (blips
 *      from a chair scrape, a cough, or a typing noise are ignored).
 *   4. Expose `pause()`/`resume()` so the caller can mute VAD while an
 *      avatar is talking (echo guard) or while a pitch is being sent.
 *
 * This is intentionally a single-file dependency-free implementation —
 * good enough for browser-based "speak naturally then pause" UX. For
 * production-grade endpointing in noisy environments you'd swap in a
 * model-based VAD (e.g. Silero / WebRTC VAD via WASM); this is the same
 * approach Zoom/Meet/Discord use for client-side "speaking now" rings.
 */

export type VADEvents = {
  onLevel?: (rms: number) => void;
  onSpeechStart?: () => void;
  onSpeechEnd?: () => void;
};

export type VADOptions = {
  /** RMS above this counts as voice (0..1). Default ~human conversation. */
  threshold: number;
  /** Sustained silence in ms required to end an utterance. */
  silenceMs: number;
  /** Below this duration we discard the utterance as noise. */
  minSpeechMs: number;
};

export type VADHandle = {
  stop: () => void;
  pause: () => void;
  resume: () => void;
  /** Currently paused? */
  isPaused: () => boolean;
};

const DEFAULTS: VADOptions = {
  threshold: 0.045,
  silenceMs: 1100,
  minSpeechMs: 350,
};

export function startVAD(
  stream: MediaStream,
  events: VADEvents = {},
  options: Partial<VADOptions> = {}
): VADHandle {
  const opts: VADOptions = { ...DEFAULTS, ...options };

  const AC: typeof AudioContext | undefined =
    typeof window !== "undefined"
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      : undefined;

  if (!AC) {
    return {
      stop: () => {},
      pause: () => {},
      resume: () => {},
      isPaused: () => true,
    };
  }

  const ctx = new AC();
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.35;
  source.connect(analyser);

  const buf = new Uint8Array(analyser.fftSize);

  let speaking = false;
  let lastAboveAt = 0;
  let speechStartedAt = 0;
  let paused = false;
  let stopped = false;
  let raf = 0;

  const tick = () => {
    if (stopped) return;
    analyser.getByteTimeDomainData(buf);

    let sumSq = 0;
    for (let i = 0; i < buf.length; i++) {
      const sample = (buf[i] - 128) / 128;
      sumSq += sample * sample;
    }
    const rms = Math.sqrt(sumSq / buf.length);
    events.onLevel?.(rms);

    if (!paused) {
      const now = performance.now();
      if (rms > opts.threshold) {
        if (!speaking) {
          speaking = true;
          speechStartedAt = now;
          events.onSpeechStart?.();
        }
        lastAboveAt = now;
      } else if (speaking && now - lastAboveAt >= opts.silenceMs) {
        const duration = now - speechStartedAt;
        speaking = false;
        if (duration >= opts.minSpeechMs) {
          events.onSpeechEnd?.();
        }
      }
    }

    raf = requestAnimationFrame(tick);
  };

  raf = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      cancelAnimationFrame(raf);
      try {
        source.disconnect();
      } catch {}
      try {
        analyser.disconnect();
      } catch {}
      void ctx.close().catch(() => {});
    },
    pause: () => {
      paused = true;
      // Forget any in-progress utterance so resume() doesn't trail-fire.
      speaking = false;
    },
    resume: () => {
      paused = false;
    },
    isPaused: () => paused,
  };
}
