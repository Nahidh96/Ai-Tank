"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  INVESTORS,
  MARCUS_ID,
  getInvestor,
  pickActiveInvestor,
} from "@/lib/investors";
import { unlockPanelAudio } from "@/lib/audio-unlock";
import {
  BEYOND_CHAT_ORIGIN,
  BEYOND_SERVER_HINT,
  BEYOND_VIDEO_HINT_PUBLIC,
} from "@/lib/beyond-help";
import type { ImmersivePitchInsights } from "@/lib/types";
import {
  isBenignLiveKitPublicationCancelError,
  primePanelAudioPlayback,
  publishAudioBufferToInvestor,
  subscribePanelAudioActivity,
  subscribePanelVideo,
  unpublishMicFromInvestor,
} from "@/lib/panel-livekit-pool";
import { useBeyAgents } from "./BeyLiveVideo";
import { PanelVideoGrid } from "./PanelVideoGrid";
import { PitchMic } from "./PitchMic";
import { ImmersiveStage } from "./ImmersiveStage";

type Props = {
  onPitchError?: (msg: string) => void;
};

const FOUNDER_VOICE_ID = "TxGEqnHWrfWFTfGW9XjX"; // Josh — neutral male

type VoicePayload =
  | { ok: true; audioBase64: string; mimeType: string }
  | { ok: false; reason: string };

type LogEntry = {
  investorId: string;
  text: string;
  at: number;
};

const MIN_TURNS_BEFORE_AUTOROUTE = 1;
const AUTOROUTE_SCORE_THRESHOLD = 1;
const BEY_REPLY_SILENCE_MS = 1500;
const BEY_REPLY_TIMEOUT_MS = 18_000;

/**
 * Resolves once the investor's Bey audio has spoken and then been silent
 * for SILENCE_MS, or after a hard timeout. Used to know when an investor's
 * reply is finished so we can hand off to the next shark cleanly.
 */
function waitForBeyReplyToFinish(
  investorId: string,
  timeoutMs = BEY_REPLY_TIMEOUT_MS,
  silenceMs = BEY_REPLY_SILENCE_MS
): Promise<void> {
  return new Promise((resolve) => {
    let hasSpoken = false;
    let lastActiveAt = 0;
    let settled = false;

    const settle = () => {
      if (settled) return;
      settled = true;
      unsubscribe();
      clearInterval(poll);
      clearTimeout(hardTimeout);
      resolve();
    };

    const unsubscribe = subscribePanelAudioActivity(
      investorId,
      (_level, active) => {
        if (active) {
          hasSpoken = true;
          lastActiveAt = Date.now();
        }
      }
    );

    const poll = setInterval(() => {
      if (hasSpoken && Date.now() - lastActiveAt > silenceMs) {
        settle();
      }
    }, 250);

    const hardTimeout = setTimeout(settle, timeoutMs);
  });
}

async function ttsToAudioBuffer(
  text: string,
  ctx: AudioContext
): Promise<AudioBuffer> {
  const res = await fetch("/api/voice", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, voiceId: FOUNDER_VOICE_ID }),
  });
  const data = (await res.json()) as VoicePayload;
  if (!data.ok) {
    throw new Error(data.reason ?? "TTS failed");
  }
  const binary = atob(data.audioBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const arrayBuffer = bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
  return new Promise<AudioBuffer>((resolve, reject) => {
    ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
  });
}

export function PanelStage({ onPitchError }: Props) {
  const { isLive, agents, loading: agentsLoading, message: agentsMessage } =
    useBeyAgents();

  const [activeSpeakerId, setActiveSpeakerId] = useState<string>(MARCUS_ID);
  const [pitchText, setPitchText] = useState("");
  const [sending, setSending] = useState(false);
  const [briefingInvestorId, setBriefingInvestorId] = useState<string | null>(
    null
  );
  const [lastBriefingText, setLastBriefingText] = useState<string | null>(null);

  const conversationLogRef = useRef<LogEntry[]>([]);
  /** Maps investorId -> log length when they were last briefed. */
  const briefingMarksRef = useRef<Record<string, number>>({});
  const switchInFlightRef = useRef(false);
  const activeSpeakerIdRef = useRef(activeSpeakerId);
  /** Cancels any pending auto-route handoff (set when scheduled, cleared on cancel/run). */
  const autoRouteCancelRef = useRef<(() => void) | null>(null);
  /** Prevents concurrent sends — immersive transcribe used to race stale React `sending`. */
  const pitchSendLockRef = useRef(false);
  const [pendingNextInvestorId, setPendingNextInvestorId] = useState<
    string | null
  >(null);

  useEffect(() => {
    activeSpeakerIdRef.current = activeSpeakerId;
  }, [activeSpeakerId]);

  const cancelPendingAutoRoute = useCallback(() => {
    autoRouteCancelRef.current?.();
    autoRouteCancelRef.current = null;
    setPendingNextInvestorId(null);
  }, []);

  const briefInvestor = useCallback(
    async (newInvestorId: string) => {
      const log = conversationLogRef.current;
      const lastMark = briefingMarksRef.current[newInvestorId] ?? 0;
      const otherEntries = log.filter(
        (e, idx) => idx >= lastMark && e.investorId !== newInvestorId
      );
      if (otherEntries.length === 0) return;

      setBriefingInvestorId(newInvestorId);
      // Bump the briefing mark optimistically — even if publish takes a while,
      // any concurrent re-evaluation should treat this investor as caught up.
      briefingMarksRef.current[newInvestorId] = log.length;

      try {
        // Run the Groq fetch and the audio-context unlock in parallel.
        const [data, ctx] = await Promise.all([
          fetch("/api/panel/briefing", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              transcript: otherEntries.map((e) => ({
                investorId: e.investorId,
                text: e.text,
              })),
              newInvestorId,
            }),
          }).then(
            (r) =>
              r.json() as Promise<{
                ok: boolean;
                briefing?: string;
                reason?: string;
              }>
          ),
          unlockPanelAudio(),
        ]);

        if (!data.ok) {
          throw new Error(data.reason ?? "Briefing failed");
        }
        const briefing = data.briefing?.trim();
        if (!briefing) return;

        // Show the briefing card immediately — don't wait for TTS to finish.
        setLastBriefingText(briefing);
        const audioBuffer = await ttsToAudioBuffer(briefing, ctx);
        await publishAudioBufferToInvestor(newInvestorId, audioBuffer, ctx);
      } catch (e) {
        if (isBenignLiveKitPublicationCancelError(e)) return;
        console.error("Briefing failed:", e);
        onPitchError?.(
          e instanceof Error
            ? `Briefing failed: ${e.message}`
            : "Could not brief investor"
        );
      } finally {
        setBriefingInvestorId(null);
      }
    },
    [onPitchError]
  );

  /**
   * Core switch routine. Both the manual click and the auto-router go through
   * here so muting, briefing, and the in-flight guard stay consistent.
   */
  const performSwitch = useCallback(
    async (investorId: string) => {
      const from = activeSpeakerIdRef.current;
      if (investorId === from) return;
      if (switchInFlightRef.current) return;
      switchInFlightRef.current = true;
      try {
        primePanelAudioPlayback();
        await unpublishMicFromInvestor(from);
        setActiveSpeakerId(investorId);
        activeSpeakerIdRef.current = investorId;
        await briefInvestor(investorId);
      } finally {
        switchInFlightRef.current = false;
      }
    },
    [briefInvestor]
  );

  const handleSelectSpeaker = useCallback(
    (investorId: string) => {
      if (investorId === activeSpeakerId) return;
      // A manual click overrides any pending auto-handoff.
      cancelPendingAutoRoute();
      // Prime inside the user-gesture window for reliable audible unmute.
      primePanelAudioPlayback();
      void performSwitch(investorId);
    },
    [activeSpeakerId, cancelPendingAutoRoute, performSwitch]
  );

  /**
   * Schedule a Shark-Tank style handoff: wait for the current investor to
   * finish replying, then hand the mic to the next best-matched shark with
   * a Groq-generated catch-up briefing.
   */
  const scheduleAutoRoute = useCallback(
    (fromId: string, toId: string) => {
      cancelPendingAutoRoute();
      let cancelled = false;
      autoRouteCancelRef.current = () => {
        cancelled = true;
      };
      setPendingNextInvestorId(toId);

      void (async () => {
        await waitForBeyReplyToFinish(fromId);
        if (cancelled) return;
        if (activeSpeakerIdRef.current !== fromId) {
          // User moved the floor themselves while we were waiting.
          if (autoRouteCancelRef.current) {
            autoRouteCancelRef.current = null;
            setPendingNextInvestorId(null);
          }
          return;
        }
        autoRouteCancelRef.current = null;
        setPendingNextInvestorId(null);
        await performSwitch(toId);
      })();
    },
    [cancelPendingAutoRoute, performSwitch]
  );

  const sendPitch = useCallback(
    async (override?: string) => {
    const text = (override ?? pitchText).trim();
    if (!text) return;
    if (pitchSendLockRef.current) {
      onPitchError?.("Still sending your last pitch — wait a moment.");
      return;
    }

    pitchSendLockRef.current = true;

    // Inside the click/keydown gesture window — prime audibility so Bey's
    // reply later (which may arrive seconds after gesture expires) plays.
    primePanelAudioPlayback();
    // A new pitch invalidates any previous queued handoff.
    cancelPendingAutoRoute();
    setSending(true);
    // Clear the textarea immediately so the user can start typing the next
    // pitch while TTS + publish are still in flight.
    setPitchText("");
    const speakerAtSendTime = activeSpeakerIdRef.current;
    // Optimistically log the pitch and bump the briefing mark now — this
    // means an auto-route fired before publish completes still knows the
    // active investor heard this pitch firsthand.
    conversationLogRef.current = [
      ...conversationLogRef.current,
      { investorId: speakerAtSendTime, text, at: Date.now() },
    ];
    briefingMarksRef.current[speakerAtSendTime] =
      conversationLogRef.current.length;
    setLastBriefingText(null);

    try {
      const ctx = await unlockPanelAudio();
      const audioBuffer = await ttsToAudioBuffer(text, ctx);
      await publishAudioBufferToInvestor(speakerAtSendTime, audioBuffer, ctx);

      void (async () => {
        setImmersiveInsightsLoading(true);
        setImmersiveInsightsError(null);
        try {
          const founderTurns = conversationLogRef.current.map(
            ({ investorId, text: t }) => ({
              investorId,
              text: t,
            })
          );
          const res = await fetch("/api/panel/immersive-insights", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              founderTurns,
              lastPitch: text,
              addressedInvestorId: speakerAtSendTime,
            }),
          });
          const data = (await res.json()) as {
            ok?: boolean;
            insights?: ImmersivePitchInsights;
            reason?: string;
          };
          if (!data.ok || !data.insights) {
            throw new Error(data.reason ?? "Insights unavailable");
          }
          setImmersiveInsights(data.insights);
        } catch (err) {
          setImmersiveInsightsError(
            err instanceof Error ? err.message : "Insights failed"
          );
        } finally {
          setImmersiveInsightsLoading(false);
        }
      })();

      // Shark Tank style auto-routing: from the 2nd pitch onwards, look at
      // the user's text and let a different shark take the next question if
      // they're a much better topical fit. We wait for the current investor
      // to finish their reply before handing the mic over.
      const totalPitches = conversationLogRef.current.length;
      if (totalPitches > MIN_TURNS_BEFORE_AUTOROUTE) {
        const { investor: next, score } = pickActiveInvestor(text);
        if (
          next.id !== speakerAtSendTime &&
          score >= AUTOROUTE_SCORE_THRESHOLD
        ) {
          scheduleAutoRoute(speakerAtSendTime, next.id);
        }
      }
    } catch (e) {
      if (isBenignLiveKitPublicationCancelError(e)) {
        console.warn("Pitch publish superseded (LiveKit race)");
        return;
      }
      console.error("Send pitch failed:", e);
      onPitchError?.(
        e instanceof Error ? e.message : "Failed to send pitch to investor"
      );
    } finally {
      pitchSendLockRef.current = false;
      setSending(false);
    }
    },
    [
      pitchText,
      cancelPendingAutoRoute,
      scheduleAutoRoute,
      onPitchError,
    ]
  );

  const [micRecording, setMicRecording] = useState(false);
  const [micProcessing, setMicProcessing] = useState(false);
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [immersiveInsights, setImmersiveInsights] =
    useState<ImmersivePitchInsights | null>(null);
  const [immersiveInsightsLoading, setImmersiveInsightsLoading] =
    useState(false);
  const [immersiveInsightsError, setImmersiveInsightsError] = useState<
    string | null
  >(null);
  const [connectedIds, setConnectedIds] = useState<Set<string>>(
    () => new Set()
  );
  const [showBeyBrowserHint, setShowBeyBrowserHint] = useState(false);

  // Watch every investor's video subscription so we can show the "Enter
  // immersive room" affordance only once enough sharks have actually joined.
  useEffect(() => {
    const unsubs: Array<() => void> = [];
    for (const inv of INVESTORS) {
      const unsub = subscribePanelVideo(inv.id, (track) => {
        setConnectedIds((prev) => {
          const has = prev.has(inv.id);
          if (track && !has) {
            const next = new Set(prev);
            next.add(inv.id);
            return next;
          }
          if (!track && has) {
            const next = new Set(prev);
            next.delete(inv.id);
            return next;
          }
          return prev;
        });
      });
      unsubs.push(unsub);
    }
    return () => {
      for (const u of unsubs) u();
    };
  }, []);

  const connectedCount = connectedIds.size;

  useEffect(() => {
    if (agentsLoading || Object.keys(agents).length === 0) {
      setShowBeyBrowserHint(false);
      return;
    }
    if (connectedCount >= INVESTORS.length) {
      setShowBeyBrowserHint(false);
      return;
    }
    const t = window.setTimeout(() => setShowBeyBrowserHint(true), 7000);
    return () => window.clearTimeout(t);
  }, [agentsLoading, agents, connectedCount]);

  const canEnterImmersive = connectedCount >= 3;

  const handleMicTranscript = useCallback(
    (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      void sendPitch(trimmed);
    },
    [sendPitch]
  );

  const handleMicError = useCallback(
    (msg: string) => {
      onPitchError?.(msg);
    },
    [onPitchError]
  );

  const activeInvestor = getInvestor(activeSpeakerId);
  const pendingNextInvestor = pendingNextInvestorId
    ? getInvestor(pendingNextInvestorId)
    : null;
  const briefing = briefingInvestorId !== null;
  const busy = sending || briefing || micProcessing;
  const inputDisabled = busy || micRecording;

  const statusLine = briefing
    ? `Catching ${activeInvestor?.short ?? "the investor"} up on prior discussion…`
    : sending
    ? `Sending your pitch to ${activeInvestor?.name ?? "the panel"}…`
    : micProcessing
    ? "Transcribing your pitch…"
    : micRecording
    ? `Listening — speak your pitch to ${activeInvestor?.short ?? "the panel"}`
    : pendingNextInvestor
    ? `${activeInvestor?.short ?? "Investor"} is replying — ${pendingNextInvestor.short} will pick up next.`
    : activeInvestor
    ? `${activeInvestor.name} is ready — speak or type your pitch below.`
    : "Pick an investor to pitch";

  return (
    <>
      {immersiveMode && (
        <ImmersiveStage
          agents={agents}
          activeSpeakerId={activeSpeakerId}
          pendingNextInvestorId={pendingNextInvestorId}
          briefingInvestorId={briefingInvestorId}
          lastBriefingText={lastBriefingText}
          sending={sending}
          onSelectSpeaker={handleSelectSpeaker}
          onSendPitchText={(text) => sendPitch(text)}
          onError={(m) => onPitchError?.(m)}
          onExit={() => setImmersiveMode(false)}
          immersiveInsights={immersiveInsights}
          immersiveInsightsLoading={immersiveInsightsLoading}
          immersiveInsightsError={immersiveInsightsError}
        />
      )}
    <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-b from-slate-900 via-slate-950 to-black">
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(34,211,238,0.12),transparent_55%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_100%,rgba(99,102,241,0.08),transparent_50%)]"
        aria-hidden
      />

      <div
        className="relative z-10 space-y-6 p-6 sm:p-8"
        onPointerDownCapture={() => primePanelAudioPlayback()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2 w-2">
              <span
                className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                  busy ? "animate-ping bg-cyan-400" : "bg-emerald-400"
                }`}
              />
              <span
                className={`relative inline-flex h-2 w-2 rounded-full ${
                  busy ? "bg-cyan-400" : "bg-emerald-400"
                }`}
              />
            </span>
            <span className="text-xs font-bold uppercase tracking-[0.2em] text-slate-400">
              Live pitch room · {INVESTORS.length} investors
            </span>
          </div>
          <div className="flex items-center gap-2">
            {activeInvestor && (
              <span
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${activeInvestor.color.border} ${activeInvestor.color.text}`}
              >
                On stage: {activeInvestor.short}
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                if (!canEnterImmersive) return;
                primePanelAudioPlayback();
                setImmersiveMode(true);
              }}
              disabled={!canEnterImmersive}
              title={
                canEnterImmersive
                  ? "Step into the room — full-screen panoramic view with hands-free mic"
                  : `Waiting on more sharks to join (${connectedCount}/${INVESTORS.length})`
              }
              className={`group flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                canEnterImmersive
                  ? "border-cyan-400/50 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                  : "cursor-not-allowed border-white/10 bg-white/[0.03] text-slate-500"
              }`}
            >
              <span
                aria-hidden
                className={`h-1.5 w-1.5 rounded-full ${
                  canEnterImmersive
                    ? "animate-pulse bg-cyan-300"
                    : "bg-slate-500"
                }`}
              />
              Enter the room ({connectedCount}/{INVESTORS.length})
            </button>
          </div>
        </div>

        <p className="text-center text-sm font-medium text-slate-300">
          {statusLine}
        </p>

        {showBeyBrowserHint && !immersiveMode && (
          <div
            role="status"
            className="rounded-xl border border-amber-400/35 bg-amber-500/[0.07] px-4 py-3 text-left text-xs leading-relaxed text-amber-50/95"
          >
            <p className="font-semibold text-amber-200">
              Some live videos haven&apos;t joined in this browser yet
            </p>
            <p className="mt-1.5 text-amber-100/85">
              Beyond Presence ties streaming to your browser session.{" "}
              <a
                href={BEYOND_CHAT_ORIGIN}
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-white underline decoration-amber-400/70 underline-offset-2 hover:decoration-white"
              >
                Sign in at bey.chat
              </a>{" "}
              with the same organization as this site&apos;s API key, then reload
              this page.
            </p>
            <p className="mt-2 text-[10px] text-amber-200/60">{BEYOND_SERVER_HINT}</p>
          </div>
        )}

        {!immersiveMode && (
          <PanelVideoGrid
            agents={agents}
            agentsLoading={agentsLoading}
            isLive={isLive}
            statusMessage={agentsMessage}
            activeSpeakerId={activeSpeakerId}
            pendingNextInvestorId={pendingNextInvestorId}
            isYouTalking={busy}
            onSelectSpeaker={handleSelectSpeaker}
          />
        )}

        {briefing && lastBriefingText && (
          <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/[0.06] px-4 py-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-cyan-300/80">
              Briefing {activeInvestor?.short}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-slate-100">
              &ldquo;{lastBriefingText}&rdquo;
            </p>
          </div>
        )}

        <div
          className={`rounded-xl border border-dashed p-5 transition ${
            busy || micRecording
              ? "border-cyan-400/40 bg-cyan-500/[0.06] ring-1 ring-cyan-400/20"
              : "border-white/15 bg-white/[0.03]"
          }`}
        >
          <p className="mb-3 text-center text-[10px] font-bold uppercase tracking-widest text-slate-500">
            You · Founder · talking to {activeInvestor?.short ?? "—"}
          </p>
          <div className="flex flex-col gap-3">
            <PitchMic
              disabled={busy}
              variant="stage"
              onTranscript={handleMicTranscript}
              onError={handleMicError}
              onRecordingChange={setMicRecording}
              onProcessingChange={setMicProcessing}
            />
            <div className="flex items-center gap-2">
              <span className="h-px flex-1 bg-white/10" />
              <span className="text-[10px] font-medium uppercase tracking-widest text-slate-500">
                or type
              </span>
              <span className="h-px flex-1 bg-white/10" />
            </div>
            <div className="flex gap-2">
              <textarea
                value={pitchText}
                onChange={(e) => setPitchText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    void sendPitch();
                  }
                }}
                placeholder={`Type your pitch to ${activeInvestor?.short ?? "the panel"}… (Ctrl+Enter to send)`}
                rows={2}
                disabled={inputDisabled}
                className="min-h-[56px] flex-1 resize-none rounded-xl border border-white/10 bg-black/40 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => void sendPitch()}
                disabled={inputDisabled || !pitchText.trim()}
                className="shrink-0 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-40"
              >
                {sending ? "Sending…" : briefing ? "Briefing…" : "Pitch"}
              </button>
            </div>
          </div>
        </div>

        <details className="rounded-lg border border-white/10 bg-black/25 px-4 py-3 text-left">
          <summary className="cursor-pointer text-[11px] font-semibold text-slate-400 hover:text-slate-300">
            Beyond Presence sign-in (different browser or public link)
          </summary>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500">
            {BEYOND_VIDEO_HINT_PUBLIC}
          </p>
          <p className="mt-2 text-[10px] leading-relaxed text-slate-600">
            {BEYOND_SERVER_HINT}
          </p>
          <a
            href={BEYOND_CHAT_ORIGIN}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-2 inline-flex text-[11px] font-semibold text-cyan-400/95 underline decoration-cyan-500/50 underline-offset-2 hover:text-cyan-300"
          >
            Open bey.chat →
          </a>
        </details>

        <p className="text-center text-[11px] text-slate-500">
          Marcus opens. From your second pitch on, the shark whose domain best
          fits what you said takes the next question — they hear a quick
          briefing in your voice on what was discussed and then pick up live.
          Tap <span className="text-cyan-300">Enter the room</span> for a
          full-screen panoramic view with hands-free mic.
        </p>
      </div>
    </div>
    </>
  );
}
