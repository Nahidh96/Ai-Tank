"use client";

import { useEffect, useRef, useState } from "react";
import { BEYOND_CHAT_ORIGIN } from "@/lib/beyond-help";
import { getInvestor } from "@/lib/investors";
import {
  ensurePanelRoom,
  isPanelLiveKitAbortError,
  setPanelAudioMuted,
  subscribePanelAudioActivity,
  subscribePanelVideo,
} from "@/lib/panel-livekit-pool";
import type { SeatMode } from "./PanelSeat";

type Props = {
  investorId: string;
  agentId: string;
  mode: SeatMode;
  connectDelayMs?: number;
  isActiveSpeaker: boolean;
  isOnDeck?: boolean;
  isYouTalking: boolean;
  onSelect: () => void;
};

type TileState = "idle" | "connecting" | "waiting" | "connected" | "error";

export function PanelLiveKitTile({
  investorId,
  mode,
  connectDelayMs = 0,
  isActiveSpeaker,
  isOnDeck = false,
  isYouTalking,
  onSelect,
}: Props) {
  const investor = getInvestor(investorId);
  const videoHostRef = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<TileState>("idle");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [beyAudioLevel, setBeyAudioLevel] = useState(0);
  const [beyTalking, setBeyTalking] = useState(false);

  useEffect(() => {
    setPanelAudioMuted(investorId, !isActiveSpeaker);
  }, [investorId, isActiveSpeaker]);

  useEffect(() => {
    let cancelled = false;
    let detachVideo: (() => void) | undefined;
    let detachActivity: (() => void) | undefined;
    let activeTrack: unknown = null;

    const timer = setTimeout(() => {
      void (async () => {
        setState("connecting");
        setErrorMsg(null);

        try {
          await ensurePanelRoom(investorId);
          if (cancelled) return;
          setState((s) => (s === "connecting" ? "waiting" : s));
        } catch (e) {
          if (cancelled || isPanelLiveKitAbortError(e)) return;
          setState("error");
          setErrorMsg(
            e instanceof Error ? e.message : "Could not start avatar"
          );
          return;
        }

        detachVideo = subscribePanelVideo(investorId, (track) => {
          if (cancelled) return;
          const host = videoHostRef.current;
          if (!host) return;

          if (!track) {
            if (activeTrack) {
              try {
                (
                  activeTrack as { detach: () => HTMLMediaElement[] }
                )
                  .detach()
                  .forEach((el) => el.remove());
              } catch {}
              activeTrack = null;
            }
            host.innerHTML = "";
            setState((s) => (s === "connected" ? "waiting" : s));
            return;
          }

          if (activeTrack === track) return;

          if (activeTrack) {
            try {
              (activeTrack as { detach: () => HTMLMediaElement[] })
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
          activeTrack = track;
          setState("connected");
        });

        detachActivity = subscribePanelAudioActivity(
          investorId,
          (level, active) => {
            if (cancelled) return;
            setBeyAudioLevel(level);
            setBeyTalking(active);
          }
        );
      })();
    }, connectDelayMs);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      detachVideo?.();
      detachActivity?.();
      if (activeTrack) {
        try {
          (activeTrack as { detach: () => HTMLMediaElement[] })
            .detach()
            .forEach((el) => el.remove());
        } catch {}
        activeTrack = null;
      }
      const host = videoHostRef.current;
      if (host) host.innerHTML = "";
    };
  }, [investorId, connectDelayMs]);

  if (!investor) return null;

  const isSpeaking = beyTalking || mode === "speaking";
  const showConnecting = state === "connecting" || state === "waiting";

  const ringClass = isActiveSpeaker
    ? `${investor.color.border} ring-2 ${investor.color.ring} z-10 scale-[1.04] shadow-xl`
    : isOnDeck
    ? `${investor.color.border} ring-1 ${investor.color.ring} animate-pulse`
    : mode === "listening" || isYouTalking
    ? "border-cyan-400/35 ring-1 ring-cyan-400/25"
    : mode === "deliberating"
    ? "border-amber-400/25"
    : "border-white/15 hover:border-white/30";

  const glowOpacity = 0.15 + beyAudioLevel * 0.55;

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`group relative block w-full overflow-hidden rounded-xl border bg-black text-left transition-all duration-300 ${ringClass}`}
    >
      <div
        ref={videoHostRef}
        className="relative h-[200px] w-full bg-slate-950 sm:h-[220px]"
        style={
          isActiveSpeaker && isSpeaking
            ? {
                boxShadow: `inset 0 0 ${24 + beyAudioLevel * 50}px rgba(34,211,238,${glowOpacity})`,
              }
            : undefined
        }
      />

      {showConnecting && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/70">
          <p className="animate-pulse text-[10px] text-cyan-300">
            {state === "waiting" ? "Avatar joining…" : "Connecting…"}
          </p>
        </div>
      )}

      {state === "error" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/88 p-2 text-center">
          <p className="text-[10px] leading-snug text-rose-200">{errorMsg}</p>
          <p className="text-[9px] leading-snug text-slate-400">
            New browser? Sign in at{" "}
            <span
              role="button"
              tabIndex={0}
              className="cursor-pointer text-cyan-300 underline underline-offset-2"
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
              bey.chat
            </span>{" "}
            then reload.
          </p>
        </div>
      )}

      <div className="pointer-events-none absolute inset-x-0 top-0 bg-gradient-to-b from-black/85 to-transparent px-2 py-1.5">
        <div className="flex items-center justify-between">
          <p className="truncate text-[11px] font-semibold text-white">
            {investor.short}
          </p>
          {isActiveSpeaker ? (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${investor.color.bg} ${investor.color.text}`}
            >
              On stage
            </span>
          ) : isOnDeck ? (
            <span
              className={`rounded-md px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wider ${investor.color.bg} ${investor.color.text}`}
            >
              On deck
            </span>
          ) : null}
        </div>
      </div>

      <div className="pointer-events-none absolute bottom-2 left-2 right-2 flex items-center justify-between">
        {isYouTalking && isActiveSpeaker ? (
          <span className="rounded-md bg-rose-500/30 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-rose-100">
            You are talking
          </span>
        ) : beyTalking ? (
          <span
            className={`rounded-md px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide ${investor.color.bg} ${investor.color.text}`}
          >
            Speaking
          </span>
        ) : mode === "listening" ? (
          <span className="rounded-md bg-cyan-500/30 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-cyan-200">
            Listening
          </span>
        ) : mode === "deliberating" ? (
          <span className="rounded-md bg-amber-500/30 px-1.5 py-0.5 text-[8px] font-bold uppercase tracking-wide text-amber-200">
            Thinking
          </span>
        ) : (
          <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[8px] font-medium uppercase tracking-wide text-slate-300/80 opacity-0 transition group-hover:opacity-100">
            Click to talk
          </span>
        )}
        {isActiveSpeaker && beyTalking && (
          <span className="flex gap-0.5">
            {[0, 1, 2].map((i) => (
              <span
                key={i}
                className={`block h-2 w-1 rounded-sm ${investor.color.bg}`}
                style={{
                  height: `${4 + beyAudioLevel * 16 + i * 2}px`,
                  opacity: 0.5 + beyAudioLevel * 0.5,
                }}
              />
            ))}
          </span>
        )}
      </div>
    </button>
  );
}
