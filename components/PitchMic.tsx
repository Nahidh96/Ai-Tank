"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Props = {
  disabled?: boolean;
  onTranscript: (text: string) => void;
  onError?: (message: string) => void;
  onRecordingChange?: (recording: boolean) => void;
  onProcessingChange?: (processing: boolean) => void;
  onBeforeRecord?: () => void;
  /** Fired once the mic MediaStream is live, before recording starts.
   *  Receivers can publish the stream's audio track to a LiveKit room. */
  onMicStream?: (stream: MediaStream) => void;
  /** Fired when mic stream ends (recording stopped/cancelled). */
  onMicStreamEnd?: () => void;
  /** Larger controls for live pitch stage. */
  variant?: "default" | "stage";
  /** Hide transcript path entirely — used when consumer only wants live audio. */
  skipTranscribe?: boolean;
};

type MicState = "idle" | "recording" | "processing";

/** Don't allow stop before this — avoids accidental instant cut-off. */
const MIN_RECORD_MS = 600;
/** Max pitch length. */
const MAX_RECORD_MS = 90_000;

const NOISY_ROOM_HINT =
  "Noise-cancelled mic + Groq Whisper. Better than Live Video in loud rooms.";

export function PitchMic({
  disabled,
  onTranscript,
  onError,
  onRecordingChange,
  onProcessingChange,
  onBeforeRecord,
  onMicStream,
  onMicStreamEnd,
  variant = "default",
  skipTranscribe = false,
}: Props) {
  const [state, setState] = useState<MicState>("idle");
  const [level, setLevel] = useState(0);
  const [elapsedSec, setElapsedSec] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const rafRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const recordingRef = useRef(false);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const maxTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const stopMeter = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    setLevel(0);
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (maxTimerRef.current) {
      clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    setElapsedSec(0);
  }, []);

  const releaseStream = useCallback(() => {
    stopMeter();
    clearTimers();
    if (analyserRef.current) {
      try {
        analyserRef.current.disconnect();
      } catch {}
      analyserRef.current = null;
    }
    if (streamRef.current) {
      for (const t of streamRef.current.getTracks()) t.stop();
      streamRef.current = null;
      onMicStreamEnd?.();
    }
    recordingRef.current = false;
  }, [stopMeter, clearTimers, onMicStreamEnd]);

  useEffect(() => () => releaseStream(), [releaseStream]);

  const startMeter = useCallback((stream: MediaStream) => {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = audioCtxRef.current ?? new AC();
    audioCtxRef.current = ctx;
    void ctx.resume();

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.8;
    source.connect(analyser);
    analyserRef.current = analyser;

    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteFrequencyData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i];
      setLevel(sum / data.length / 255);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, []);

  const getMicStream = useCallback(async (): Promise<MediaStream> => {
    return navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
        sampleRate: 48000,
      },
      video: false,
    });
  }, []);

  const pickMimeType = (): string => {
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
  };

  const stopRecording = useCallback(async () => {
    if (!recordingRef.current) return;

    if (skipTranscribe) {
      recordingRef.current = false;
      onRecordingChange?.(false);
      setState("idle");
      releaseStream();
      return;
    }

    const elapsed = Date.now() - startedAtRef.current;
    if (elapsed < MIN_RECORD_MS) {
      onError?.(`Keep recording at least ${MIN_RECORD_MS / 1000}s…`);
      return;
    }

    const recorder = recorderRef.current;
    if (!recorder) return;

    recordingRef.current = false;
    onRecordingChange?.(false);
    setState("processing");
    onProcessingChange?.(true);

    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => {
        const type = recorder.mimeType || "audio/webm";
        resolve(new Blob(chunksRef.current, { type }));
      };
      recorder.onerror = () => reject(new Error("Recording failed"));
      try {
        recorder.stop();
      } catch (e) {
        reject(e);
      }
    });

    recorderRef.current = null;
    releaseStream();

    try {
      const form = new FormData();
      form.append("audio", blob, "pitch.webm");

      const res = await fetch("/api/transcribe", {
        method: "POST",
        body: form,
      });
      const data = await res.json();

      if (!data.ok) {
        onError?.(data.reason ?? "Could not transcribe");
        setState("idle");
        onProcessingChange?.(false);
        return;
      }

      onTranscript(data.text as string);
      setState("idle");
      onProcessingChange?.(false);
    } catch (e) {
      console.error("Transcribe request failed:", e);
      onError?.("Transcription request failed");
      setState("idle");
      onProcessingChange?.(false);
    }
  }, [
    releaseStream,
    onTranscript,
    onError,
    onProcessingChange,
    onRecordingChange,
    skipTranscribe,
  ]);

  const startRecording = useCallback(async () => {
    if (disabled || recordingRef.current || state === "processing") return;

    try {
      onBeforeRecord?.();
      const stream = await getMicStream();
      streamRef.current = stream;
      startMeter(stream);
      onMicStream?.(stream);

      if (!skipTranscribe) {
        const mimeType = pickMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 128000 })
          : new MediaRecorder(stream);
        chunksRef.current = [];

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorderRef.current = recorder;
        recorder.start(250);
      }

      recordingRef.current = true;
      startedAtRef.current = Date.now();
      setState("recording");
      onRecordingChange?.(true);

      timerRef.current = setInterval(() => {
        setElapsedSec(
          Math.floor((Date.now() - startedAtRef.current) / 1000)
        );
      }, 500);

      maxTimerRef.current = setTimeout(() => {
        void stopRecording();
      }, MAX_RECORD_MS);
    } catch (e) {
      console.error("Mic start failed:", e);
      releaseStream();
      setState("idle");
      onError?.(
        "Microphone blocked. Allow mic access for this site in browser settings."
      );
    }
  }, [
    disabled,
    state,
    getMicStream,
    startMeter,
    releaseStream,
    onError,
    stopRecording,
    onBeforeRecord,
    onMicStream,
    onRecordingChange,
    skipTranscribe,
  ]);

  const cancelRecording = useCallback(() => {
    if (!recordingRef.current) return;
    const recorder = recorderRef.current;
    recordingRef.current = false;
    if (recorder) {
      try {
        recorder.stop();
      } catch {}
      recorderRef.current = null;
    }
    releaseStream();
    onRecordingChange?.(false);
    setState("idle");
  }, [releaseStream, onRecordingChange]);

  const isRecording = state === "recording";
  const isStage = variant === "stage";
  const isProcessing = state === "processing";

  return (
    <div className={`flex flex-col gap-2 ${isStage ? "items-center" : ""}`}>
      <div
        className={`flex flex-wrap items-center gap-2 ${isStage ? "justify-center" : ""}`}
      >
        {!isRecording ? (
          <button
            type="button"
            disabled={disabled || isProcessing}
            onClick={() => void startRecording()}
            className={`flex shrink-0 items-center justify-center gap-2 rounded-xl border transition ${
              isStage ? "h-14 px-8" : "h-12 px-4"
            } ${
              isProcessing
                ? "border-amber-400/40 bg-amber-500/15 text-amber-200"
                : "border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
            } disabled:opacity-40`}
          >
            {isProcessing ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-amber-300 border-t-transparent" />
            ) : (
              <MicIcon />
            )}
            <span className={isStage ? "text-sm font-semibold" : "text-xs font-semibold"}>
              {isProcessing ? "Transcribing…" : "Start your pitch"}
            </span>
          </button>
        ) : (
          <>
            <button
              type="button"
              onClick={() => void stopRecording()}
              className={`flex shrink-0 items-center justify-center gap-2 rounded-xl border border-emerald-400/50 bg-emerald-500/20 text-emerald-100 ring-2 ring-emerald-400/30 transition hover:bg-emerald-500/30 ${
                isStage ? "h-14 px-8" : "h-12 px-4"
              }`}
            >
              <StopIcon />
              <span className="text-xs font-semibold">Stop & send</span>
            </button>
            <button
              type="button"
              onClick={cancelRecording}
              className="h-12 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-400 hover:bg-white/10"
            >
              Cancel
            </button>
            <span
              className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-rose-400/60 bg-rose-500/20 text-rose-200"
              aria-hidden
            >
              <MicIcon />
              <span
                className="absolute inset-0 rounded-xl border-2 border-rose-400/50"
                style={{
                  transform: `scale(${1 + level * 0.2})`,
                  opacity: 0.4 + level * 0.6,
                }}
              />
            </span>
          </>
        )}

        {!isStage && (
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium text-slate-300">
              {isRecording
                ? `Recording… ${elapsedSec}s — click Stop & send when finished`
                : isProcessing
                ? "Transcribing with Groq Whisper…"
                : "Click Start speaking, then Stop & send when done"}
            </p>
            <p className="text-[10px] leading-snug text-slate-500">
              {NOISY_ROOM_HINT}
            </p>
          </div>
        )}
      </div>
      {isStage && (
        <p className="text-center text-sm text-slate-400">
          {isRecording
            ? `Recording ${elapsedSec}s — the full panel is listening`
            : isProcessing
            ? "Sending your pitch to the panel…"
            : "The investors are ready. Start when you are."}
        </p>
      )}
    </div>
  );
}

function MicIcon() {
  return (
    <svg className="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-2.08A7 7 0 0 0 19 11h-2z" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
      <rect x="6" y="6" width="12" height="12" rx="1" />
    </svg>
  );
}
