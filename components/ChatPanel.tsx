"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ChatMessage,
  InvestorReply,
  InvestorVerdict,
  PitchPhase,
} from "@/lib/types";
import { unlockPanelAudio } from "@/lib/audio-unlock";
import { getInvestor } from "@/lib/investors";
import { PhaseLabel } from "./PhaseLabel";
import { PitchMic } from "./PitchMic";

type VoicePayload =
  | { ok: true; audioBase64: string; mimeType: string }
  | { ok: false; reason: string };

const SPEAKER_SWITCH_MS = 120;

type Props = {
  onReply?: (text: string) => void;
  onSpeakingChange: (speaking: boolean) => void;
  /** Drives avatar mouth/glow from ElevenLabs audio level (0–1). */
  onAmplitude?: (amplitude: number) => void;
  /** Investor ids currently "speaking" — drives card highlight. */
  onActiveInvestorsChange?: (ids: string[]) => void;
  /** The single investor currently producing voice. */
  onActiveSpeakerChange?: (investorId: string | undefined) => void;
  onPhaseChange?: (phase: PitchPhase) => void;
  onVerdicts?: (verdicts: InvestorVerdict[] | null) => void;
  onPitchRecordingChange?: (recording: boolean) => void;
  onPanelBusyChange?: (busy: boolean) => void;
  onQuoteChange?: (quote: string | undefined) => void;
  hidePitchMic?: boolean;
  onRegisterSubmit?: (submit: (text: string) => void) => void;
};

const noop = () => {};

/** Short beat before speaking — overlaps with voice prefetch. */
const PANEL_BEAT_MS = 450;

export function ChatPanel({
  onReply,
  onSpeakingChange,
  onAmplitude,
  onActiveInvestorsChange,
  onActiveSpeakerChange,
  onPhaseChange,
  onVerdicts,
  onPitchRecordingChange,
  onPanelBusyChange,
  onQuoteChange,
  hidePitchMic = false,
  onRegisterSubmit,
}: Props) {
  const [input, setInput] = useState("");
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [phase, setPhase] = useState<PitchPhase>("Pitch");
  const [loading, setLoading] = useState(false);
  const [verdictLoading, setVerdictLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const [playingReplies, setPlayingReplies] = useState(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const historyEndRef = useRef<HTMLDivElement | null>(null);
  const historyRef = useRef<ChatMessage[]>([]);

  const onAmplitudeRef = useRef(onAmplitude ?? noop);
  const onSpeakingChangeRef = useRef(onSpeakingChange);
  const onActiveInvestorsRef = useRef<(ids: string[]) => void>(
    onActiveInvestorsChange ?? noop
  );
  const onActiveSpeakerRef = useRef<(id: string | undefined) => void>(
    onActiveSpeakerChange ?? noop
  );
  const onPhaseChangeRef = useRef<(p: PitchPhase) => void>(
    onPhaseChange ?? noop
  );
  const onVerdictsRef = useRef<(v: InvestorVerdict[] | null) => void>(
    onVerdicts ?? noop
  );

  useEffect(() => {
    onAmplitudeRef.current = onAmplitude ?? noop;
  }, [onAmplitude]);
  useEffect(() => {
    onSpeakingChangeRef.current = onSpeakingChange;
  }, [onSpeakingChange]);
  useEffect(() => {
    onActiveInvestorsRef.current = onActiveInvestorsChange ?? noop;
  }, [onActiveInvestorsChange]);
  useEffect(() => {
    onActiveSpeakerRef.current = onActiveSpeakerChange ?? noop;
  }, [onActiveSpeakerChange]);
  useEffect(() => {
    onPhaseChangeRef.current = onPhaseChange ?? noop;
  }, [onPhaseChange]);
  useEffect(() => {
    onVerdictsRef.current = onVerdicts ?? noop;
  }, [onVerdicts]);

  const setAmplitude = useCallback((value: number) => {
    onAmplitudeRef.current(value);
  }, []);
  const setSpeaking = useCallback((value: boolean) => {
    onSpeakingChangeRef.current(value);
  }, []);
  const setActiveInvestors = useCallback((ids: string[]) => {
    onActiveInvestorsRef.current(ids);
  }, []);
  const setActiveSpeaker = useCallback((id: string | undefined) => {
    onActiveSpeakerRef.current(id);
  }, []);

  useEffect(() => {
    historyRef.current = history;
  }, [history]);

  useEffect(() => {
    historyEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history, loading, verdictLoading]);

  useEffect(() => {
    onPanelBusyChange?.(loading || verdictLoading || playingReplies);
  }, [loading, verdictLoading, playingReplies, onPanelBusyChange]);

  const stopActiveSource = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (activeSourceRef.current) {
      try {
        activeSourceRef.current.onended = null;
        activeSourceRef.current.stop();
      } catch {}
      try {
        activeSourceRef.current.disconnect();
      } catch {}
      activeSourceRef.current = null;
    }
    setAmplitude(0);
  }, [setAmplitude]);

  useEffect(() => () => stopActiveSource(), [stopActiveSource]);

  const getOrCreateContext = useCallback(async (): Promise<{
    ctx: AudioContext;
    analyser: AnalyserNode;
  }> => {
    const ctx = await unlockPanelAudio();
    audioCtxRef.current = ctx;
    if (!analyserRef.current) {
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.5;
      analyser.connect(ctx.destination);
      analyserRef.current = analyser;
    }
    return { ctx, analyser: analyserRef.current! };
  }, []);

  const fetchVoice = useCallback(
    async (text: string, investorId: string): Promise<VoicePayload> => {
      const res = await fetch("/api/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, investorId }),
      });
      return res.json() as Promise<VoicePayload>;
    },
    []
  );

  const playVoicePayload = useCallback(
    async (text: string, investorId: string, data: VoicePayload) => {
      stopActiveSource();

      if (!data.ok) {
        const inv = getInvestor(investorId);
        setVoiceNote(
          data.reason ??
            `Voice unavailable for ${inv?.short ?? investorId} — text only.`
        );
        setSpeaking(false);
        setAmplitude(0);
        setActiveSpeaker(undefined);
        return;
      }

      setVoiceNote(null);

      try {
        await unlockPanelAudio();

        const binary = atob(data.audioBase64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const arrayBuffer = bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength
        ) as ArrayBuffer;

        const { ctx, analyser } = await getOrCreateContext();

        const audioBuffer = await new Promise<AudioBuffer>(
          (resolve, reject) => {
            ctx.decodeAudioData(arrayBuffer.slice(0), resolve, reject);
          }
        );

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;
        source.connect(analyser);
        activeSourceRef.current = source;

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          if (activeSourceRef.current !== source) {
            rafRef.current = null;
            return;
          }
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length / 255;
          setAmplitude(avg);
          rafRef.current = requestAnimationFrame(tick);
        };

        onQuoteChange?.(text);
        setSpeaking(true);
        rafRef.current = requestAnimationFrame(tick);

        await new Promise<void>((resolve) => {
          let resolved = false;
          const finish = () => {
            if (resolved) return;
            resolved = true;
            if (activeSourceRef.current === source) {
              activeSourceRef.current = null;
            }
            setSpeaking(false);
            setAmplitude(0);
            setActiveSpeaker(undefined);
            onQuoteChange?.(undefined);
            if (rafRef.current !== null) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            try {
              source.disconnect();
            } catch {}
            resolve();
          };
          source.onended = finish;
          try {
            source.start(0);
          } catch (err) {
            console.error("BufferSource start failed:", err);
            setVoiceNote("Voice playback blocked by browser.");
            finish();
          }
        });
      } catch (e) {
        console.error("Voice playback error:", e);
        setVoiceNote(
          e instanceof Error && e.message
            ? `Voice error: ${e.message}`
            : "Voice unavailable — text only."
        );
        setSpeaking(false);
        setAmplitude(0);
        setActiveSpeaker(undefined);
      }
    },
    [
      getOrCreateContext,
      stopActiveSource,
      setActiveSpeaker,
      setAmplitude,
      setSpeaking,
      onQuoteChange,
    ]
  );

  const playPanelReply = useCallback(
    async (text: string, investorId: string, prefetched?: VoicePayload) => {
      setActiveSpeaker(investorId);
      setActiveInvestors([investorId]);
      await new Promise((r) => setTimeout(r, SPEAKER_SWITCH_MS));

      const data = prefetched ?? (await fetchVoice(text, investorId));
      await playVoicePayload(text, investorId, data);
    },
    [
      fetchVoice,
      playVoicePayload,
      setActiveInvestors,
      setActiveSpeaker,
    ]
  );

  const sendRef = useRef<(text?: string) => void>(() => {});

  const advancePhase = useCallback(
    (next: PitchPhase) => {
      setPhase(next);
      onPhaseChangeRef.current(next);
    },
    []
  );

  const demandVerdict = useCallback(async () => {
    if (verdictLoading || history.length === 0) return;
    setError(null);
    setVerdictLoading(true);
    setActiveInvestors(["marcus", "priya", "james", "elena", "david"]);

    try {
      const res = await fetch("/api/verdict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ history }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Verdict failed");
      }
      const data = (await res.json()) as { verdicts: InvestorVerdict[] };
      onVerdictsRef.current(data.verdicts);
      advancePhase("Verdict");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verdict failed");
    } finally {
      setVerdictLoading(false);
      setTimeout(() => setActiveInvestors([]), 600);
    }
  }, [history, verdictLoading, advancePhase, setActiveInvestors]);

  const send = useCallback(async (messageOverride?: string) => {
    const message = (messageOverride ?? input).trim();
    if (!message || loading || verdictLoading) return;

    const historySnapshot = historyRef.current;

    setError(null);
    setLoading(true);
    setInput("");
    onVerdictsRef.current(null);
    const userMsg: ChatMessage = { role: "user", content: message };
    setHistory((h) => [...h, userMsg]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history: historySnapshot }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Chat request failed");
      }

      const data = (await res.json()) as {
        replies: InvestorReply[];
        phase: PitchPhase;
      };

      const newMessages: ChatMessage[] = data.replies.map((r) => ({
        role: "assistant",
        content: r.content,
        investorId: r.investorId,
      }));
      setHistory((h) => [...h, ...newMessages]);
      advancePhase(data.phase ?? "Pitch");
      setActiveInvestors(data.replies.map((r) => r.investorId));

      if (data.replies[0]) onReply?.(data.replies[0].content);

      void (async () => {
        setPlayingReplies(true);
        try {
          await unlockPanelAudio();

          const voicedPromise = Promise.all(
            data.replies.map(async (reply) => ({
              reply,
              audio: await fetchVoice(reply.content, reply.investorId),
            }))
          );

          const [, voiced] = await Promise.all([
            new Promise((r) => setTimeout(r, PANEL_BEAT_MS)),
            voicedPromise,
          ]);

          for (let i = 0; i < voiced.length; i++) {
            const { reply, audio } = voiced[i]!;
            if (i > 0) {
              await new Promise((r) => setTimeout(r, SPEAKER_SWITCH_MS));
            }
            setActiveSpeaker(reply.investorId);
            setActiveInvestors([reply.investorId]);
            onQuoteChange?.(reply.content);
            await playVoicePayload(reply.content, reply.investorId, audio);
          }
          onQuoteChange?.(undefined);
          setActiveInvestors([]);
        } finally {
          setPlayingReplies(false);
        }
      })();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }, [
    input,
    loading,
    verdictLoading,
    advancePhase,
    onReply,
    fetchVoice,
    playVoicePayload,
    setActiveInvestors,
    setActiveSpeaker,
    onQuoteChange,
  ]);

  sendRef.current = send;

  useEffect(() => {
    onRegisterSubmit?.((text: string) => {
      void sendRef.current(text);
    });
  }, [onRegisterSubmit, send]);

  const restart = () => {
    stopActiveSource();
    setHistory([]);
    advancePhase("Pitch");
    setActiveInvestors([]);
    setActiveSpeaker(undefined);
    onVerdictsRef.current(null);
    setError(null);
    setVoiceNote(null);
  };

  const canDemandVerdict = history.length > 0 && !loading && !verdictLoading;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <PhaseLabel phase={phase} />
        <div className="flex gap-2">
          <button
            type="button"
            onClick={demandVerdict}
            disabled={!canDemandVerdict}
            className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25 disabled:opacity-40"
          >
            {verdictLoading ? "Collecting verdicts…" : "Demand verdict"}
          </button>
          <button
            type="button"
            onClick={restart}
            className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10"
          >
            Restart
          </button>
        </div>
      </div>

      <div className="min-h-[260px] max-h-[420px] overflow-y-auto rounded-xl border border-white/10 bg-black/30 p-4">
        {history.length === 0 ? (
          <p className="text-sm text-slate-500">
            Pitch the panel. Marcus opens — specialists jump in based on what
            you say (mention SaaS, consumer, fintech, AI, marketplace…).
          </p>
        ) : (
          <ul className="space-y-3">
            {history.map((msg, i) => {
              if (msg.role === "user") {
                return (
                  <li key={i} className="text-sm text-slate-300">
                    <span className="mr-2 text-[10px] font-bold uppercase tracking-wide text-slate-500">
                      You
                    </span>
                    {msg.content}
                  </li>
                );
              }
              const inv = msg.investorId
                ? getInvestor(msg.investorId)
                : undefined;
              return (
                <li key={i} className="text-sm">
                  <span
                    className={`mr-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                      inv ? `${inv.color.bg} ${inv.color.text}` : "text-slate-500"
                    }`}
                  >
                    {inv?.short ?? "Investor"}
                  </span>
                  <span className={inv?.color.text ?? "text-slate-200"}>
                    {msg.content}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {loading && (
          <p className="mt-2 text-xs text-cyan-400/80 animate-pulse">
            Panel deliberating…
          </p>
        )}
        {verdictLoading && (
          <p className="mt-2 text-xs text-rose-300/80 animate-pulse">
            Panel preparing verdicts…
          </p>
        )}
        <div ref={historyEndRef} />
      </div>

      {error && (
        <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">
          {error}
        </p>
      )}
      {voiceNote && <p className="text-xs text-amber-400/90">{voiceNote}</p>}

      {!hidePitchMic && (
        <PitchMic
          disabled={loading || verdictLoading}
          onTranscript={(text) => {
            setInput(text);
            void send(text);
          }}
          onError={(msg) => setVoiceNote(msg)}
          onRecordingChange={onPitchRecordingChange}
          onBeforeRecord={() => void unlockPanelAudio()}
        />
      )}

      <div className="flex gap-2">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && void send()}
          placeholder="Make your case…"
          disabled={loading || verdictLoading}
          className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white placeholder:text-slate-500 focus:border-cyan-500/50 focus:outline-none focus:ring-1 focus:ring-cyan-500/30 disabled:opacity-50"
        />
        <button
          type="button"
          onClick={() => void send()}
          disabled={loading || verdictLoading || !input.trim()}
          className="rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 px-5 py-3 text-sm font-semibold text-slate-950 transition hover:opacity-90 disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}
