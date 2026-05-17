"use client";

import { useEffect, useMemo, useState } from "react";
import { INVESTORS, MARCUS_ID, getInvestor } from "@/lib/investors";
import type { InvestorAgent } from "@/lib/beyond";
import { BeyLiveVideo, useBeyAgents } from "./BeyLiveVideo";

type AvatarStatus =
  | { mode: "mock"; message: string; agents: Record<string, InvestorAgent> }
  | {
      mode: "live";
      message: string;
      agents: Record<string, InvestorAgent>;
    };

type Props = {
  /** Investor currently speaking (animates their stylized avatar). */
  activeInvestorId?: string;
  /** ElevenLabs amplitude (0–1) to drive lip/glow. */
  amplitude: number;
  /** Whether ElevenLabs is currently producing audio. */
  isSpeaking: boolean;
};

type ViewMode = "stylized" | "iframe";

export function InvestorAvatar({
  activeInvestorId,
  amplitude,
  isSpeaking,
}: Props) {
  const { status, loading, isLive, agents, message } = useBeyAgents();
  const [view, setView] = useState<ViewMode>("iframe");
  const [callTarget, setCallTarget] = useState<string>(MARCUS_ID);

  useEffect(() => {
    if (!isLive) setView("stylized");
  }, [isLive]);

  const hasAnyAgent = Object.keys(agents).length > 0;

  const shown = useMemo(
    () => getInvestor(activeInvestorId ?? MARCUS_ID) ?? INVESTORS[0],
    [activeInvestorId]
  );

  const callInvestor = getInvestor(callTarget) ?? INVESTORS[0];

  return (
    <div className="flex flex-col gap-3">
      {isLive && hasAnyAgent && (
        <div className="flex gap-1 rounded-lg border border-white/10 bg-black/40 p-1">
          <button
            type="button"
            onClick={() => setView("stylized")}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              view === "stylized"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Text + Voice
          </button>
          <button
            type="button"
            onClick={() => setView("iframe")}
            className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              view === "iframe"
                ? "bg-cyan-500/20 text-cyan-300"
                : "text-slate-400 hover:text-white"
            }`}
          >
            Live Video Call
          </button>
        </div>
      )}

      <div
        className="relative overflow-hidden rounded-2xl border bg-gradient-to-b from-slate-800/80 to-slate-950 transition"
        style={{
          borderColor: isSpeaking
            ? `rgba(34,211,238,${0.3 + amplitude * 0.5})`
            : "rgba(255,255,255,0.1)",
          boxShadow: isSpeaking
            ? `0 0 ${20 + amplitude * 50}px rgba(34,211,238,${amplitude * 0.6})`
            : "none",
        }}
      >
        {isLive && view === "iframe" ? (
          <BeyLiveVideo
            investorId={callTarget}
            isSpeaking={isSpeaking}
            amplitude={amplitude}
            height={460}
            agents={agents}
            isLive={isLive}
            loading={loading}
            statusMessage={message}
          />
        ) : (
          <StylizedAvatar
            initials={shown.name
              .split(" ")
              .map((n) => n[0])
              .join("")}
            name={shown.name}
            title={shown.title}
            gradient={shown.color.gradient}
            isSpeaking={isSpeaking}
            amplitude={amplitude}
            isLive={isLive}
          />
        )}
      </div>

      {isLive && view === "iframe" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <p className="text-[11px] font-medium uppercase tracking-widest text-slate-500">
              Call who?
            </p>
            <span className="text-[10px] text-slate-500">Use Reload in video</span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {INVESTORS.map((inv) => {
              const enabled = !!agents[inv.id];
              const selected = callTarget === inv.id;
              return (
                <button
                  key={inv.id}
                  type="button"
                  disabled={!enabled}
                  onClick={() => setCallTarget(inv.id)}
                  title={enabled ? inv.name : "No agent available"}
                  className={`flex flex-col items-center gap-1 rounded-lg border p-2 transition ${
                    selected
                      ? `${inv.color.border} ${inv.color.bg} ring-2 ${inv.color.ring}`
                      : "border-white/10 bg-white/5 hover:border-white/30"
                  } ${enabled ? "" : "opacity-40"}`}
                >
                  <span
                    className={`flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br ${inv.color.gradient} text-[10px] font-bold text-slate-950`}
                  >
                    {inv.name
                      .split(" ")
                      .map((n) => n[0])
                      .join("")}
                  </span>
                  <span className="truncate text-[10px] text-slate-300">
                    {inv.short}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="flex items-start justify-between gap-2">
        <p className="text-xs text-slate-500">
          {loading ? "Checking avatar service…" : message || "Avatar unavailable."}
        </p>
        {!loading && (
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase ${
              isLive
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-slate-700/50 text-slate-400"
            }`}
          >
            {isLive ? "Beyond Presence" : "Static fallback"}
          </span>
        )}
      </div>

      {isLive && view === "stylized" && (
        <p className="text-[11px] leading-relaxed text-slate-500">
          Text + Voice mode uses ElevenLabs — each investor speaks in their own
          voice. The avatar above is whoever is talking. Switch to Live Video
          Call to talk to a specific investor with full lip-synced video.
        </p>
      )}
      {isLive && view === "iframe" && (
        <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-[11px] leading-relaxed text-slate-300">
          <p className="font-semibold text-rose-200">Loud room or music?</p>
          <p className="mt-1 text-slate-400">
            Live Video uses Bey&apos;s mic — weak in noise. Switch to{" "}
            <span className="font-semibold text-white">Text + Voice</span> and
            hold the <span className="font-semibold text-white">mic button</span>{" "}
            under chat (noise suppression + Groq Whisper).
          </p>
        </div>
      )}
      {isLive && view === "iframe" && (
        <div className="space-y-2 rounded-lg border border-amber-400/20 bg-amber-500/5 p-3 text-[11px] leading-relaxed text-slate-300">
          <p className="font-semibold text-amber-200">
            How to talk to {callInvestor.short}:
          </p>
          <ol className="list-decimal space-y-1 pl-4 text-slate-400">
            <li>
              Click the <span className="text-white">green call button</span>{" "}
              inside the video above.
            </li>
            <li>
              When the browser asks, <span className="text-white">allow microphone</span> for{" "}
              <code className="rounded bg-black/40 px-1">bey.chat</code>.
            </li>
            <li>
              Wait ~3 s for the avatar to connect, then speak normally.{" "}
              {callInvestor.short} answers with their own voice + lip sync (this
              is Bey&apos;s pipeline, not ElevenLabs).
            </li>
            <li>
              If audio doesn&apos;t flow, click{" "}
              <span className="text-white">Reload call</span>.
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}

function StylizedAvatar({
  initials,
  name,
  title,
  gradient,
  isSpeaking,
  amplitude,
  isLive,
}: {
  initials: string;
  name: string;
  title: string;
  gradient: string;
  isSpeaking: boolean;
  amplitude: number;
  isLive: boolean;
}) {
  const mouthScale = 1 + Math.min(1.6, amplitude * 4);
  return (
    <div className="flex h-[420px] flex-col items-center justify-center p-6">
      <div
        className={`relative mb-4 flex h-40 w-40 items-center justify-center rounded-full bg-gradient-to-br ${gradient} text-5xl font-bold text-slate-950 shadow-2xl`}
        style={{
          transform: isSpeaking ? `scale(${1 + amplitude * 0.08})` : "scale(1)",
          transition: "transform 60ms linear",
        }}
      >
        {initials}
        {isSpeaking && (
          <>
            <span
              className="absolute -inset-3 rounded-full border-2 border-white/60"
              style={{
                opacity: 0.2 + amplitude * 0.8,
                transform: `scale(${1 + amplitude * 0.15})`,
                transition: "opacity 60ms linear, transform 60ms linear",
              }}
            />
            <span
              className="absolute -inset-6 rounded-full border border-white/40"
              style={{
                opacity: amplitude * 0.6,
                transform: `scale(${1 + amplitude * 0.25})`,
                transition: "opacity 60ms linear, transform 60ms linear",
              }}
            />
          </>
        )}

        <span
          className="absolute bottom-9 rounded-full bg-slate-950/90"
          style={{
            width: `${20 + amplitude * 18}px`,
            height: `${4 + amplitude * 10}px`,
            transform: `scaleY(${mouthScale})`,
            transition: "all 50ms linear",
          }}
          aria-hidden
        />
      </div>
      <p className="text-xl font-semibold text-white">{name}</p>
      <p className="text-sm text-slate-400">{title}</p>
      {!isLive && (
        <p className="mt-3 text-[11px] text-amber-400/80">
          Static fallback — set BEYOND_PRESENCE_API_KEY for live avatars.
        </p>
      )}
    </div>
  );
}
