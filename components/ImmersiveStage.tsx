"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  memo,
  type CSSProperties,
  type RefObject,
} from "react";
import { INVESTORS, getInvestor, type Investor } from "@/lib/investors";
import type { InvestorAgent } from "@/lib/beyond";
import type { ImmersivePitchInsights } from "@/lib/types";
import { BEYOND_CHAT_ORIGIN } from "@/lib/beyond-help";
import {
  HEAD_YAW_FULL_SPAN_DEG,
  createFaceLandmarker,
  estimateHeadYawDegFromLandmarks,
  installMediapipeConsoleNoiseFilter,
  yawDegToInvestorIndex,
} from "@/lib/immersive-head-track";
import {
  ensurePanelRoom,
  isBenignLiveKitPublicationCancelError,
  isPanelLiveKitAbortError,
  primePanelAudioPlayback,
  setPanelAudioMuted,
  subscribePanelAudioActivity,
  subscribePanelVideo,
} from "@/lib/panel-livekit-pool";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { startVAD, type VADHandle } from "@/lib/vad";

type Props = {
  agents: Record<string, InvestorAgent>;
  activeSpeakerId: string;
  pendingNextInvestorId: string | null;
  briefingInvestorId: string | null;
  lastBriefingText: string | null;
  sending: boolean;
  onSelectSpeaker: (id: string) => void;
  /** Resolve when TTS + publish finished so we don't reopen the mic mid-send. */
  onSendPitchText: (text: string) => void | Promise<void>;
  onError: (msg: string) => void;
  onExit: () => void;
  /** Groq-powered briefing rail (updated after each pitch from PanelStage). */
  immersiveInsights: ImmersivePitchInsights | null;
  immersiveInsightsLoading: boolean;
  immersiveInsightsError: string | null;
};

/* -------------------------------------------------------------------------
 * Panoramic layout math
 *
 * Tiles live in a horizontal flex strip. The strip translates so the
 * active tile sits at the viewport center. Each tile additionally has its
 * own transform — peripheral tiles scale down, fade, blur, and rotateY
 * toward the camera so they read as "off to your side, slightly turned".
 *
 * This is the same illusion used by Meta Horizon Workrooms / Apple Vision
 * Pro Persona panels — a 1-axis swivel with a depth cue (translateZ +
 * scale) does most of the heavy lifting; no real 3D scene is required.
 * ------------------------------------------------------------------------ */

const TILE_W = 520;
const TILE_H = 700;
const GAP = 28;

/** Require gaze to hold on a shark before auto-switching (ms). */
const HEAD_SWITCH_STABLE_MS = 520;
/** FaceLandmarker throttle — balances responsiveness vs main-thread smoothness. */
const HEAD_DETECT_INTERVAL_MS = 88;

type Pose = {
  scale: number;
  rotateY: number;
  opacity: number;
  blur: number;
  translateZ: number;
};

/** Side for yaw: -1 = strip index left of active, +1 = right of active.
 *  With `rotateY: -side * θ`, left tiles get +θ and right tiles get −θ — both
 *  turn their face toward the viewer at center (CSS Y-axis / perspective). */
function poseFor(distance: number, side: -1 | 0 | 1): Pose {
  if (distance === 0) {
    return { scale: 1, rotateY: 0, opacity: 1, blur: 0, translateZ: 0 };
  }
  if (distance === 1) {
    return {
      scale: 0.72,
      rotateY: -side * 22,
      opacity: 0.6,
      blur: 0.4,
      translateZ: -160,
    };
  }
  if (distance === 2) {
    return {
      scale: 0.5,
      rotateY: -side * 30,
      opacity: 0.28,
      blur: 1.1,
      translateZ: -320,
    };
  }
  return {
    scale: 0.34,
    rotateY: -side * 38,
    opacity: 0.1,
    blur: 2.4,
    translateZ: -520,
  };
}

function pickMimeType(): string {
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
  ];
  for (const t of candidates) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return "";
}

/* ------------------------------------------------------------------------- */

type MicState =
  | "starting"
  | "listening"
  | "recording"
  | "transcribing"
  | "blocked"
  | "muted";

function InsightScoreBar({ label, value }: { label: string; value: number }) {
  const v = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[9px] uppercase tracking-[0.14em] text-slate-500">
        <span>{label}</span>
        <span className="font-mono text-cyan-200/90">{v}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07] ring-1 ring-white/10">
        <div
          className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-500 to-indigo-500 transition-[width] duration-700 ease-out"
          style={{ width: `${v}%` }}
        />
      </div>
    </div>
  );
}

function ImmersiveInsightsRail({
  insights,
  loading,
  error,
  activeInvestorShort,
}: {
  insights: ImmersivePitchInsights | null;
  loading: boolean;
  error: string | null;
  activeInvestorShort: string;
}) {
  const [open, setOpen] = useState(true);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="pointer-events-auto fixed left-3 top-1/2 z-[32] flex -translate-y-1/2 flex-col items-center gap-1 rounded-r-xl border border-cyan-500/30 bg-black/70 px-2 py-4 text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-200/90 shadow-lg backdrop-blur-md transition hover:bg-black/85"
        aria-expanded={false}
      >
        <span className="block -rotate-90 whitespace-nowrap py-2 text-[10px] font-bold uppercase tracking-[0.22em]">
          Insights
        </span>
      </button>
    );
  }

  return (
    <aside
      className="pointer-events-auto fixed left-3 top-28 z-[32] flex max-h-[calc(100vh-14rem)] w-[min(22rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-cyan-500/25 bg-gradient-to-b from-black/75 via-slate-950/80 to-black/85 shadow-[0_20px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10 backdrop-blur-xl"
      aria-label="AI pitch insights"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-cyan-500/[0.07] px-3 py-2.5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.22em] text-cyan-200/95">
            Live briefing deck
          </p>
          <p className="text-[9px] text-slate-500">
            After each pitch · {activeInvestorShort}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="rounded-lg border border-white/10 bg-black/40 px-2 py-1 text-[10px] font-semibold text-slate-300 transition hover:bg-white/10"
          aria-label="Collapse insights panel"
        >
          Hide
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/15">
        {loading && (
          <div className="flex flex-col items-center justify-center gap-3 py-10">
            <span className="relative flex h-10 w-10">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400/40" />
              <span className="relative m-auto h-6 w-6 rounded-full bg-gradient-to-br from-cyan-400 to-indigo-500 opacity-90" />
            </span>
            <p className="text-center text-xs font-medium text-slate-300">
              Synthesizing traction, risks, and scores…
            </p>
            <p className="text-center text-[10px] text-slate-500">
              Modeling {activeInvestorShort}&apos;s likely reply for context
              (not a live transcript).
            </p>
          </div>
        )}

        {!loading && error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] px-3 py-3 text-xs text-rose-100/90">
            <p className="font-semibold text-rose-200">Insights paused</p>
            <p className="mt-1 text-[11px] text-rose-100/75">{error}</p>
          </div>
        )}

        {!loading && !error && !insights && (
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-6 text-center">
            <p className="text-xs font-medium text-slate-300">
              Send a pitch to populate your briefing deck.
            </p>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              Summary, traction signals, risks, key metrics, and scores refresh
              automatically — including a modeled take on how this investor may
              be reacting.
            </p>
          </div>
        )}

        {!loading && insights && (
          <div className="space-y-4 pb-2">
            <section>
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-indigo-300/90">
                Product snapshot
              </h3>
              <p className="text-[13px] leading-snug text-slate-100/95">
                {insights.productAbout}
              </p>
            </section>

            <section>
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-cyan-300/90">
                Summary
              </h3>
              <p className="text-[13px] leading-snug text-slate-200/95">
                {insights.summary}
              </p>
            </section>

            {insights.investorEchoSnippet ? (
              <section className="rounded-xl border border-amber-400/20 bg-amber-400/[0.06] px-3 py-2.5">
                <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-amber-200/90">
                  Investor reply · modeled
                </h3>
                <p className="text-[12px] italic leading-relaxed text-amber-50/90">
                  &ldquo;{insights.investorEchoSnippet}
                  {insights.investorEchoSnippet.length >= 480 ? "…" : ""}
                  &rdquo;
                </p>
                <p className="mt-1.5 text-[9px] leading-relaxed text-amber-100/50">
                  AI stand-in for Beyond audio — use for coaching, not as a
                  verbatim transcript.
                </p>
              </section>
            ) : null}

            <section>
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300/90">
                Traction signals
              </h3>
              <ul className="space-y-1.5">
                {insights.traction.map((line, i) => (
                  <li
                    key={i}
                    className="flex gap-2 text-[12px] leading-snug text-slate-200/90"
                  >
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-emerald-400/80" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-rose-300/90">
                Risks & gaps
              </h3>
              <ul className="space-y-1.5">
                {insights.risks.map((line, i) => (
                  <li
                    key={i}
                    className="flex gap-2 text-[12px] leading-snug text-slate-200/90"
                  >
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-rose-400/80" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-sky-300/90">
                Key metrics
              </h3>
              <div className="space-y-2">
                {insights.keyMetrics.map((row, i) => (
                  <div
                    key={i}
                    className="rounded-lg border border-white/[0.06] bg-black/30 px-2.5 py-2"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-300">
                        {row.label}
                      </span>
                      <span className="font-mono text-[12px] font-bold text-cyan-200/95">
                        {row.value}
                      </span>
                    </div>
                    {row.note ? (
                      <p className="mt-1 text-[10px] leading-relaxed text-slate-500">
                        {row.note}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-300/90">
                Session scores
              </h3>
              <div className="space-y-2.5 rounded-xl border border-white/[0.06] bg-black/25 p-3">
                <InsightScoreBar label="Clarity" value={insights.scores.clarity} />
                <InsightScoreBar label="Market" value={insights.scores.market} />
                <InsightScoreBar
                  label="Traction"
                  value={insights.scores.traction}
                />
                <InsightScoreBar
                  label="Defensibility"
                  value={insights.scores.defensibility}
                />
              </div>
            </section>

            <section className="rounded-xl border border-violet-400/20 bg-violet-500/[0.06] px-3 py-2.5">
              <h3 className="mb-1 text-[10px] font-bold uppercase tracking-[0.18em] text-violet-200/90">
                {activeInvestorShort} · lens
              </h3>
              <p className="text-[12px] leading-relaxed text-violet-50/90">
                {insights.investorTakeaway}
              </p>
            </section>
          </div>
        )}
      </div>
    </aside>
  );
}

export function ImmersiveStage(props: Props) {
  const {
    agents,
    activeSpeakerId,
    pendingNextInvestorId,
    briefingInvestorId,
    lastBriefingText,
    sending,
    onSelectSpeaker,
    onSendPitchText,
    onError,
    onExit,
    immersiveInsights,
    immersiveInsightsLoading,
    immersiveInsightsError,
  } = props;

  const investors = useMemo(
    () => INVESTORS.filter((i) => agents[i.id]),
    [agents]
  );
  const activeIndex = Math.max(
    0,
    investors.findIndex((i) => i.id === activeSpeakerId)
  );

  /* ---------------- Mic + VAD ---------------- */

  const [micState, setMicState] = useState<MicState>("starting");
  const [micLevel, setMicLevel] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  /** Mic-only stream — MediaRecorder + VAD must use this; recording video+audio together often yields silent/invalid audio in Chrome. */
  const audioStreamRef = useRef<MediaStream | null>(null);
  const vadRef = useRef<VADHandle | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const sendingRef = useRef(sending);
  const beySpeakingRef = useRef(false);
  const micStateRef = useRef<MicState>("starting");

  const camVideoRef = useRef<HTMLVideoElement>(null);
  const pipVideoRef = useRef<HTMLVideoElement>(null);
  const landmarkerRef = useRef<FaceLandmarker | null>(null);
  const smoothYawRef = useRef(0);
  const headPendingIdxRef = useRef<number | null>(null);
  const headStableSinceRef = useRef(0);
  const activeIndexRef = useRef(activeIndex);
  const investorsRef = useRef(investors);
  const onSelectSpeakerRef = useRef(onSelectSpeaker);
  const briefingActiveRef = useRef(false);

  const [cameraLive, setCameraLive] = useState(false);
  const headGlancePuckRef = useRef<HTMLDivElement>(null);
  const micLevelFlushRef = useRef(0);
  const micLevelRafRef = useRef(0);
  const [headTrackingOn, setHeadTrackingOn] = useState(false);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);
  useEffect(() => {
    investorsRef.current = investors;
  }, [investors]);
  useEffect(() => {
    onSelectSpeakerRef.current = onSelectSpeaker;
  }, [onSelectSpeaker]);
  useEffect(() => {
    briefingActiveRef.current = briefingInvestorId !== null;
  }, [briefingInvestorId]);

  /** LiveKit may reject in-flight publish promises — Next still logs unhandled rejections. */
  useEffect(() => {
    const onRejection = (ev: PromiseRejectionEvent) => {
      if (isBenignLiveKitPublicationCancelError(ev.reason)) {
        ev.preventDefault();
      }
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);

  useEffect(() => {
    sendingRef.current = sending;
    if (sending) {
      vadRef.current?.pause();
      // If we were mid-record when sending kicked in, drop the in-flight
      // utterance so we don't double-send.
      const rec = recorderRef.current;
      if (rec && rec.state !== "inactive") {
        try {
          rec.ondataavailable = null;
          rec.onstop = null;
          rec.stop();
        } catch {}
      }
      recorderRef.current = null;
      chunksRef.current = [];
      if (micStateRef.current === "recording") setMicState("listening");
    } else if (!beySpeakingRef.current) {
      vadRef.current?.resume();
    }
  }, [sending]);

  useEffect(() => {
    micStateRef.current = micState;
  }, [micState]);

  // Pause VAD while the active Bey is talking — echo-cancellation rarely
  // catches loud TTS, so we explicitly gate VAD on the avatar's audio
  // activity stream we already publish from the LiveKit pool.
  useEffect(() => {
    let trailingTimer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribePanelAudioActivity(
      activeSpeakerId,
      (_lvl, active) => {
        if (active) {
          if (trailingTimer) {
            clearTimeout(trailingTimer);
            trailingTimer = null;
          }
          beySpeakingRef.current = true;
          vadRef.current?.pause();
        } else {
          // Wait a moment before unmuting VAD so the tail of the avatar's
          // last sentence doesn't immediately retrigger speech detection.
          if (trailingTimer) clearTimeout(trailingTimer);
          trailingTimer = setTimeout(() => {
            beySpeakingRef.current = false;
            if (!sendingRef.current) vadRef.current?.resume();
          }, 700);
        }
      }
    );
    return () => {
      unsub();
      if (trailingTimer) clearTimeout(trailingTimer);
    };
  }, [activeSpeakerId]);

  const handleSpeechStart = useCallback(() => {
    if (sendingRef.current || beySpeakingRef.current) return;
    const stream = streamRef.current;
    if (!stream) return;

    const audioOnly = audioStreamRef.current;
    const recordStream = audioOnly ?? stream;
    const mimeType = pickMimeType();
    const rec = mimeType
      ? new MediaRecorder(recordStream, { mimeType, audioBitsPerSecond: 128000 })
      : new MediaRecorder(recordStream);
    chunksRef.current = [];
    rec.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorderRef.current = rec;
    try {
      rec.start(200);
      setMicState("recording");
    } catch {
      recorderRef.current = null;
    }
  }, []);

  const handleSpeechEnd = useCallback(() => {
    const rec = recorderRef.current;
    if (!rec) return;
    rec.onstop = async () => {
      const type = rec.mimeType || "audio/webm";
      const blob = new Blob(chunksRef.current, { type });
      chunksRef.current = [];
      recorderRef.current = null;

      if (blob.size < 900) {
        setMicState("listening");
        return;
      }

      setMicState("transcribing");
      try {
        const form = new FormData();
        form.append("audio", blob, "pitch.webm");
        const res = await fetch("/api/transcribe", {
          method: "POST",
          body: form,
        });
        const data = (await res.json()) as {
          ok: boolean;
          text?: string;
          reason?: string;
        };
        const spoken = data.text?.trim() ?? "";
        if (data.ok && spoken) {
          primePanelAudioPlayback();
          await onSendPitchText(spoken);
        } else if (!data.ok) {
          onError(data.reason ?? "Could not transcribe");
        } else {
          onError(
            "Couldn't pick up what you said — speak a bit longer or closer to the mic."
          );
        }
      } catch (e) {
        console.error("Immersive transcribe failed:", e);
        onError("Transcription request failed");
      } finally {
        setMicState("listening");
      }
    };
    try {
      rec.stop();
    } catch {
      recorderRef.current = null;
      setMicState("listening");
    }
  }, [onSendPitchText, onError]);

  // Camera + mic + head-track loop (MediaPipe runs only while immersive is open).
  useEffect(() => {
    let cancelled = false;
    let rafId = 0;
    let lastDetect = 0;
    const restoreConsoleNoiseFilter = installMediapipeConsoleNoiseFilter();

    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: "user",
            width: { ideal: 720 },
            height: { ideal: 540 },
            frameRate: { ideal: 24, max: 30 },
          },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
            sampleRate: 48000,
          },
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const audioTracks = stream.getAudioTracks();
        if (audioTracks.length === 0) {
          stream.getTracks().forEach((t) => t.stop());
          throw new Error("No microphone track — allow mic with camera.");
        }
        audioStreamRef.current = new MediaStream([...audioTracks]);

        const attachVideo = async (el: HTMLVideoElement | null) => {
          if (!el) return;
          el.srcObject = stream;
          el.muted = true;
          try {
            await el.play();
          } catch {
            /* autoplay policies — FaceLandmarker still gets frames once playing */
          }
        };

        await new Promise<void>((r) => requestAnimationFrame(() => r()));
        await attachVideo(camVideoRef.current);
        await attachVideo(pipVideoRef.current);

        const vad = startVAD(
          audioStreamRef.current,
          {
            onLevel: (rms) => {
              micLevelFlushRef.current = rms;
              if (micLevelRafRef.current !== 0) return;
              micLevelRafRef.current = requestAnimationFrame(() => {
                micLevelRafRef.current = 0;
                setMicLevel(micLevelFlushRef.current);
              });
            },
            onSpeechStart: handleSpeechStart,
            onSpeechEnd: handleSpeechEnd,
          },
          { threshold: 0.04, silenceMs: 1100, minSpeechMs: 350 }
        );
        vadRef.current = vad;
        setMicState("listening");
        setCameraLive(true);

        const lm = await createFaceLandmarker();
        if (cancelled) {
          lm?.close();
          return;
        }
        landmarkerRef.current = lm;
        setHeadTrackingOn(Boolean(lm));

        const tick = (now: number) => {
          if (cancelled) return;
          rafId = requestAnimationFrame(tick);

          const pauseHead =
            sendingRef.current ||
            briefingActiveRef.current ||
            beySpeakingRef.current ||
            micStateRef.current === "recording" ||
            micStateRef.current === "transcribing";

          const vid = camVideoRef.current;
          const marker = landmarkerRef.current;
          const invs = investorsRef.current;
          const n = invs.length;

          if (
            !pauseHead &&
            marker &&
            vid &&
            vid.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            n >= 2
          ) {
            if (now - lastDetect >= HEAD_DETECT_INTERVAL_MS) {
              lastDetect = now;
              try {
                const res = marker.detectForVideo(vid, now);
                const faceLm = res.faceLandmarks[0];
                if (faceLm) {
                  const yaw = estimateHeadYawDegFromLandmarks(faceLm);
                  if (yaw != null) {
                    smoothYawRef.current =
                      smoothYawRef.current * 0.82 + yaw * 0.18;
                    const yawSm = smoothYawRef.current;
                    /* HUD puck matches yawDegToInvestorIndex (negated landmark yaw). */
                    const hud = Math.max(
                      -1,
                      Math.min(1, (-yawSm) / HEAD_YAW_FULL_SPAN_DEG)
                    );
                    const puckEl = headGlancePuckRef.current;
                    if (puckEl) {
                      puckEl.style.left = `${Math.max(
                        0,
                        Math.min(100, ((hud + 1) / 2) * 100)
                      )}%`;
                    }

                    const idx = yawDegToInvestorIndex(
                      yawSm,
                      n,
                      HEAD_YAW_FULL_SPAN_DEG
                    );
                    const cur = activeIndexRef.current;
                    if (idx !== cur) {
                      if (headPendingIdxRef.current !== idx) {
                        headPendingIdxRef.current = idx;
                        headStableSinceRef.current = now;
                      } else if (
                        now - headStableSinceRef.current >=
                        HEAD_SWITCH_STABLE_MS
                      ) {
                        const id = invs[idx]?.id;
                        if (id) {
                          primePanelAudioPlayback();
                          onSelectSpeakerRef.current(id);
                        }
                        headPendingIdxRef.current = null;
                      }
                    } else {
                      headPendingIdxRef.current = null;
                    }
                  }
                }
              } catch {
                /* single-frame ML hiccup */
              }
            }
          }
        };

        rafId = requestAnimationFrame(tick);
      } catch (e) {
        console.error("Immersive camera/mic denied:", e);
        if (!cancelled) {
          setMicState("blocked");
          setCameraLive(false);
          setHeadTrackingOn(false);
          onError(
            "Camera & microphone required for immersive mode — allow access and try again."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (micLevelRafRef.current !== 0) {
        cancelAnimationFrame(micLevelRafRef.current);
        micLevelRafRef.current = 0;
      }
      restoreConsoleNoiseFilter();
      headPendingIdxRef.current = null;
      try {
        landmarkerRef.current?.close();
      } catch {
        /* noop */
      }
      landmarkerRef.current = null;
      vadRef.current?.stop();
      vadRef.current = null;
      if (recorderRef.current) {
        try {
          recorderRef.current.stop();
        } catch {
          /* noop */
        }
        recorderRef.current = null;
      }
      if (streamRef.current) {
        for (const t of streamRef.current.getTracks()) t.stop();
        streamRef.current = null;
      }
      audioStreamRef.current = null;
      if (camVideoRef.current) camVideoRef.current.srcObject = null;
      if (pipVideoRef.current) pipVideoRef.current.srcObject = null;
      setCameraLive(false);
      setHeadTrackingOn(false);
    };
  }, [handleSpeechStart, handleSpeechEnd, onError]);

  /* ---------------- Keyboard shortcuts ---------------- */

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onExit();
      } else if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        if (investors.length === 0) return;
        e.preventDefault();
        const delta = e.key === "ArrowLeft" ? -1 : 1;
        const nextIdx =
          (activeIndex + delta + investors.length) % investors.length;
        primePanelAudioPlayback();
        onSelectSpeaker(investors[nextIdx].id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activeIndex, investors, onExit, onSelectSpeaker]);

  /* ---------------- Render ---------------- */

  const activeInvestor = getInvestor(activeSpeakerId);
  const pendingNext = pendingNextInvestorId
    ? getInvestor(pendingNextInvestorId)
    : null;
  const briefing = briefingInvestorId !== null;

  const selectInvestorWithPrime = useCallback(
    (id: string) => {
      primePanelAudioPlayback();
      onSelectSpeaker(id);
    },
    [onSelectSpeaker]
  );

  const stripStyle: CSSProperties = {
    height: TILE_H,
    transformStyle: "preserve-3d",
    transform: `translateY(-50%) translateX(calc(50vw - ${TILE_W / 2}px - ${
      activeIndex * (TILE_W + GAP)
    }px))`,
    transition:
      "transform 920ms cubic-bezier(0.33, 1, 0.28, 1)",
    willChange: "transform",
  };

  const overlayLabel = sending
    ? `Sending to ${activeInvestor?.short ?? "the panel"}…`
    : briefing
    ? `Briefing ${getInvestor(briefingInvestorId!)?.short ?? "the next shark"}…`
    : pendingNext
    ? `${activeInvestor?.short ?? "Investor"} replying — ${pendingNext.short} on deck`
    : activeInvestor
    ? `${activeInvestor.name} · ${activeInvestor.title}`
    : "";

  return (
    <div
      className="fixed inset-0 z-[60] flex h-screen w-screen flex-col bg-black"
      onPointerDownCapture={() => primePanelAudioPlayback()}
    >
      {/* Backdrop — soft room lighting & vignette so it doesn't read as a video call grid */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_25%,rgba(180,220,255,0.07),transparent_50%),radial-gradient(ellipse_at_50%_115%,rgba(120,90,220,0.12),transparent_58%)]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(8,12,24,0.75),transparent_18%,transparent_72%,rgba(0,0,0,0.92))]"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_42%,rgba(0,0,0,0.88)_100%)]"
      />
      {/* Subtle film grain — reads less “flat webinar”, more physical space */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.04] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 256 256' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='4' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
        }}
      />

      <ImmersiveInsightsRail
        insights={immersiveInsights}
        loading={immersiveInsightsLoading}
        error={immersiveInsightsError}
        activeInvestorShort={activeInvestor?.short ?? "Investor"}
      />

      {/* Analysis frame (not mirrored — stable yaw). PiP below is mirrored for you. */}
      <video
        ref={camVideoRef}
        width={640}
        height={480}
        className="pointer-events-none fixed left-0 top-0 h-px w-px opacity-[0.02]"
        playsInline
        muted
        autoPlay
      />
      {/* Your camera — mirror feels natural like a real room mirror */}
      <div className="pointer-events-none fixed bottom-40 right-6 z-[35] overflow-hidden rounded-2xl border border-white/20 bg-black shadow-[0_16px_56px_rgba(0,0,0,0.75)] ring-1 ring-cyan-400/25">
        <video
          ref={pipVideoRef}
          className="h-44 w-[13.5rem] scale-x-[-1] object-cover object-top"
          playsInline
          muted
          autoPlay
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 py-1.5">
          <p className="text-[9px] font-semibold uppercase tracking-widest text-cyan-100/90">
            You · live
          </p>
          {!headTrackingOn && cameraLive && (
            <p className="text-[8px] text-amber-200/90">
              Head glance unavailable — use arrows or tap a shark
            </p>
          )}
        </div>
      </div>

      {/* Top HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-start justify-between p-5">
        <div className="pointer-events-none rounded-full border border-white/10 bg-black/50 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.2em] text-slate-200 backdrop-blur">
          <span className="mr-2 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
          Immersive · {investors.length} sharks ·{" "}
          {cameraLive ? "camera on" : "camera …"}
          {headTrackingOn ? " · glance to switch" : ""}
        </div>
        <button
          type="button"
          onClick={onExit}
          className="pointer-events-auto rounded-full border border-white/15 bg-black/60 px-4 py-1.5 text-xs font-semibold text-slate-100 backdrop-blur transition hover:bg-black/80"
        >
          Exit immersive (Esc)
        </button>
      </div>

      {/* Active speaker caption */}
      {overlayLabel && (
        <div className="pointer-events-none absolute left-1/2 top-16 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/45 px-4 py-1.5 text-xs font-medium text-slate-200 backdrop-blur">
          {overlayLabel}
        </div>
      )}

      {/* Briefing card — overlays the room so user can read what their
          surrogate voice is saying to the new shark. */}
      {briefing && lastBriefingText && (
        <div className="pointer-events-none absolute left-1/2 top-28 z-20 max-w-xl -translate-x-1/2 rounded-2xl border border-cyan-400/30 bg-cyan-500/[0.08] px-5 py-3 backdrop-blur-md">
          <p className="text-[10px] font-bold uppercase tracking-widest text-cyan-300/80">
            Briefing in your voice
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-100">
            &ldquo;{lastBriefingText}&rdquo;
          </p>
        </div>
      )}

      {/* The room — panoramic strip of avatars */}
      <div
        className="relative flex-1 overflow-hidden"
        style={{ perspective: 2200, perspectiveOrigin: "50% 42%" }}
      >
        <div className="absolute top-1/2 left-0 flex items-center" style={stripStyle}>
          {investors.map((inv, idx) => {
            const distance = Math.abs(idx - activeIndex);
            const side: -1 | 0 | 1 =
              idx < activeIndex ? -1 : idx > activeIndex ? 1 : 0;
            const pose = poseFor(distance, side);

            const tileStyle: CSSProperties = {
              width: TILE_W,
              height: TILE_H,
              marginRight: idx === investors.length - 1 ? 0 : GAP,
              transform: `rotateY(${pose.rotateY}deg) translateZ(${pose.translateZ}px) scale(${pose.scale})`,
              opacity: pose.opacity,
              filter: pose.blur > 0 ? `blur(${pose.blur}px)` : undefined,
              transition:
                "transform 920ms cubic-bezier(0.33, 1, 0.28, 1), opacity 720ms ease, filter 720ms ease",
              flexShrink: 0,
              transformStyle: "preserve-3d",
              contain: "layout style paint",
            };

            return (
              <div key={inv.id} style={tileStyle}>
                <ImmersiveTile
                  investorId={inv.id}
                  isActive={idx === activeIndex}
                  isOnDeck={pendingNextInvestorId === inv.id}
                  onSelectInvestor={selectInvestorWithPrime}
                />
              </div>
            );
          })}
        </div>
      </div>

      {investors.length >= 2 && cameraLive && (
        <HeadGlanceHud
          investors={investors}
          activeIndex={activeIndex}
          tracking={headTrackingOn}
          puckRef={headGlancePuckRef}
        />
      )}

      {/* Bottom HUD: mic */}
      <MicHud
        state={
          sending
            ? "muted"
            : briefing
            ? "muted"
            : micState
        }
        level={micLevel}
        sending={sending}
        briefing={briefing}
        activeShort={activeInvestor?.short ?? "the panel"}
      />
    </div>
  );
}

/* ========================================================================
 *  Single avatar tile inside the immersive strip
 * ====================================================================== */

type TileProps = {
  investorId: string;
  isActive: boolean;
  isOnDeck: boolean;
  onSelectInvestor: (id: string) => void;
};

const ImmersiveTile = memo(function ImmersiveTile({
  investorId,
  isActive,
  isOnDeck,
  onSelectInvestor,
}: TileProps) {
  const investor = getInvestor(investorId);
  const videoHostRef = useRef<HTMLDivElement>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [audioActive, setAudioActive] = useState(false);
  const [connectError, setConnectError] = useState(false);

  // Make sure the room is connected (no-op if it already is).
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        await ensurePanelRoom(investorId);
      } catch (e) {
        if (cancelled || isPanelLiveKitAbortError(e)) return;
        setConnectError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [investorId]);

  // Subscribe to the avatar's video track.
  useEffect(() => {
    let currentTrack: unknown = null;
    const unsub = subscribePanelVideo(investorId, (track) => {
      const host = videoHostRef.current;
      if (!host) return;
      if (!track) {
        if (currentTrack) {
          try {
            (
              currentTrack as { detach: () => HTMLMediaElement[] }
            )
              .detach()
              .forEach((el) => el.remove());
          } catch {}
          currentTrack = null;
        }
        host.innerHTML = "";
        setHasVideo(false);
        return;
      }
      if (currentTrack === track) return;
      if (currentTrack) {
        try {
          (currentTrack as { detach: () => HTMLMediaElement[] })
            .detach()
            .forEach((el) => el.remove());
        } catch {}
      }
      host.innerHTML = "";
      const el = (track as unknown as { attach: () => HTMLMediaElement })
        .attach();
      el.className = "h-full w-full object-cover";
      (el as HTMLVideoElement).autoplay = true;
      (el as HTMLVideoElement).playsInline = true;
      (el as HTMLVideoElement).muted = true;
      host.appendChild(el);
      currentTrack = track;
      setHasVideo(true);
    });
    return () => {
      unsub();
      if (currentTrack) {
        try {
          (currentTrack as { detach: () => HTMLMediaElement[] })
            .detach()
            .forEach((el) => el.remove());
        } catch {}
      }
      const host = videoHostRef.current;
      if (host) host.innerHTML = "";
    };
  }, [investorId]);

  const connectAudioRafRef = useRef(0);
  const pendingAudioRef = useRef({ level: 0, active: false });

  // Audio activity meter & speaking indicator.
  useEffect(() => {
    const unsub = subscribePanelAudioActivity(
      investorId,
      (level, active) => {
        pendingAudioRef.current = { level, active };
        if (connectAudioRafRef.current !== 0) return;
        connectAudioRafRef.current = requestAnimationFrame(() => {
          connectAudioRafRef.current = 0;
          const p = pendingAudioRef.current;
          setAudioLevel(p.level);
          setAudioActive(p.active);
        });
      }
    );
    return () => {
      unsub();
      if (connectAudioRafRef.current !== 0) {
        cancelAnimationFrame(connectAudioRafRef.current);
        connectAudioRafRef.current = 0;
      }
    };
  }, [investorId]);

  // Active speaker is unmuted; everyone else stays muted.
  useEffect(() => {
    setPanelAudioMuted(investorId, !isActive);
  }, [investorId, isActive]);

  if (!investor) return null;

  const ring = isActive
    ? `border-2 ${investor.color.border} shadow-[0_0_60px_-10px_rgba(255,255,255,0.4)]`
    : isOnDeck
    ? `border ${investor.color.border} animate-pulse`
    : "border border-white/10";

  const glowOpacity = 0.2 + audioLevel * 0.6;

  return (
    <button
      type="button"
      onClick={() => onSelectInvestor(investorId)}
      className={`relative h-full w-full overflow-hidden rounded-3xl bg-slate-950 text-left transition-shadow ${ring}`}
      style={
        isActive && audioActive
          ? {
              boxShadow: `inset 0 0 ${40 + audioLevel * 80}px rgba(34,211,238,${glowOpacity}), 0 0 80px -20px rgba(34,211,238,0.45)`,
            }
          : undefined
      }
    >
      <div ref={videoHostRef} className="absolute inset-0" />

      {!hasVideo && !connectError && (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950">
          <p className="animate-pulse text-[11px] uppercase tracking-widest text-cyan-300/70">
            {investor.short} joining…
          </p>
        </div>
      )}

      {connectError && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/95 px-4 py-6 text-center">
          <p className="text-[11px] font-medium text-rose-200">
            Can&apos;t reach {investor.short}&apos;s live stream
          </p>
          <p className="text-[10px] leading-relaxed text-slate-400">
            Sign in to Beyond Presence on this device, then reload.
          </p>
          <span
            role="button"
            tabIndex={0}
            className="cursor-pointer text-[10px] font-semibold text-cyan-400 underline underline-offset-2 outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-cyan-400/60"
            onClick={(e) => {
              e.stopPropagation();
              window.open(BEYOND_CHAT_ORIGIN, "_blank", "noopener,noreferrer");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                window.open(BEYOND_CHAT_ORIGIN, "_blank", "noopener,noreferrer");
              }
            }}
          >
            Open bey.chat
          </span>
        </div>
      )}

      {/* Bottom name plate — diegetic, like a chyron */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black via-black/70 to-transparent px-5 pb-4 pt-10">
        <p className="text-sm font-semibold text-white">{investor.name}</p>
        <p className="text-[11px] text-slate-400">{investor.focus}</p>
      </div>

      {isOnDeck && !isActive && (
        <div className="absolute top-3 right-3 rounded-full bg-amber-500/30 px-2.5 py-1 text-[9px] font-bold uppercase tracking-widest text-amber-100 backdrop-blur">
          On deck
        </div>
      )}

      {isActive && audioActive && (
        <div className="absolute top-3 left-3 flex items-end gap-0.5">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`block w-1 rounded-full ${investor.color.bg}`}
              style={{
                height: `${6 + audioLevel * 22 + i * 2}px`,
                opacity: 0.5 + audioLevel * 0.5,
              }}
            />
          ))}
        </div>
      )}
    </button>
  );
});

/* ========================================================================
 *  Head-glance HUD — shows where your estimated gaze sits along the row
 * ======================================================================
 */

function HeadGlanceHud({
  investors,
  activeIndex,
  tracking,
  puckRef,
}: {
  investors: Investor[];
  activeIndex: number;
  tracking: boolean;
  puckRef: RefObject<HTMLDivElement | null>;
}) {
  const n = investors.length;
  const span = Math.max(1, n - 1);
  return (
    <div className="pointer-events-none absolute bottom-32 left-1/2 z-[28] w-[min(92vw,440px)] -translate-x-1/2 px-3">
      <div className="relative mx-auto h-2.5 w-full max-w-sm rounded-full bg-black/55 ring-1 ring-white/15 backdrop-blur-md">
        {investors.map((inv, i) => (
          <div
            key={inv.id}
            className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full transition-colors duration-300 ${
              i === activeIndex
                ? "bg-cyan-400 shadow-[0_0_14px_rgba(34,211,238,0.65)]"
                : "bg-white/20"
            }`}
            style={{ left: `${(i / span) * 100}%` }}
          />
        ))}
        <div
          ref={puckRef}
          className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-cyan-500 shadow-md transition-[left] duration-150 ease-out"
          style={{ left: "50%" }}
        />
      </div>
      <p className="mt-2 text-center text-[10px] font-medium uppercase tracking-[0.22em] text-slate-400">
        {tracking
          ? "Turn your head toward who you want next — hold briefly"
          : "Head glance off — tap a shark or use arrow keys"}
      </p>
    </div>
  );
}

/* ========================================================================
 *  Mic HUD (bottom centre)
 * ======================================================================
 */

type MicHudProps = {
  state: MicState;
  level: number;
  sending: boolean;
  briefing: boolean;
  activeShort: string;
};

function MicHud({ state, level, sending, briefing, activeShort }: MicHudProps) {
  const ringScale = 1 + Math.min(level * 5, 1.6);
  const isRecording = state === "recording";
  const isTranscribing = state === "transcribing";
  const isBlocked = state === "blocked";

  const label = sending
    ? `Sending your pitch to ${activeShort}…`
    : briefing
    ? "Briefing the next shark in your voice…"
    : isTranscribing
    ? "Heard you. Transcribing…"
    : isRecording
    ? "Listening — pause when you're done"
    : isBlocked
    ? "Mic blocked. Enable mic in your browser."
    : state === "muted"
    ? "Mic paused — investor is replying"
    : state === "starting"
    ? "Starting mic…"
    : `Speak or glance at another shark — ${activeShort} is on`;

  const dotColor = isBlocked
    ? "bg-rose-500"
    : isRecording
    ? "bg-rose-500"
    : isTranscribing
    ? "bg-amber-400"
    : state === "muted"
    ? "bg-slate-500"
    : "bg-emerald-400";

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-8 z-20 flex flex-col items-center gap-3">
      <div className="relative flex h-20 w-20 items-center justify-center">
        <span
          className={`absolute inset-0 rounded-full ${
            isRecording
              ? "bg-rose-500/30"
              : isTranscribing
              ? "bg-amber-400/25"
              : "bg-cyan-500/20"
          }`}
          style={{
            transform: `scale(${isRecording ? ringScale : 1.05})`,
            transition: isRecording
              ? "transform 80ms linear"
              : "transform 400ms ease",
          }}
        />
        <span
          className={`relative flex h-14 w-14 items-center justify-center rounded-full text-white ${
            isBlocked
              ? "bg-rose-600"
              : isRecording
              ? "bg-rose-500"
              : isTranscribing
              ? "bg-amber-500"
              : state === "muted"
              ? "bg-slate-700"
              : "bg-cyan-500"
          }`}
        >
          <svg
            className="h-7 w-7"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
          >
            <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 11h-2z" />
          </svg>
        </span>
      </div>
      <div className="flex items-center gap-2 rounded-full border border-white/10 bg-black/60 px-4 py-1.5 text-xs font-medium text-slate-100 backdrop-blur">
        <span className={`inline-block h-1.5 w-1.5 rounded-full ${dotColor}`} />
        {label}
      </div>
    </div>
  );
}
