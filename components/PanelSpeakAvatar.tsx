"use client";

import { getInvestor } from "@/lib/investors";

type Props = {
  investorId: string;
  amplitude: number;
  quote?: string;
  height?: number;
};

/** Lip-synced face driven by ElevenLabs — matches what you hear during panel replies. */
export function PanelSpeakAvatar({
  investorId,
  amplitude,
  quote,
  height = 440,
}: Props) {
  const investor = getInvestor(investorId);
  if (!investor) return null;

  const mouthScale = 1 + Math.min(1.6, amplitude * 4);
  const initials = investor.name
    .split(" ")
    .map((n) => n[0])
    .join("");

  return (
    <div
      className="relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-cyan-400/30 bg-gradient-to-b from-slate-900 via-slate-950 to-black"
      style={{
        height,
        boxShadow: `0 0 ${32 + amplitude * 48}px rgba(34,211,238,${0.15 + amplitude * 0.45})`,
      }}
    >
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_30%,rgba(34,211,238,0.15),transparent_60%)]"
        aria-hidden
      />
      <span className="absolute left-3 top-3 z-10 rounded-md bg-cyan-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-300">
        Speaking · {investor.short}
      </span>
      <div
        className={`relative mb-5 flex h-36 w-36 items-center justify-center rounded-full bg-gradient-to-br ${investor.color.gradient} text-5xl font-bold text-slate-950 shadow-2xl`}
        style={{
          transform: `scale(${1 + amplitude * 0.08})`,
          transition: "transform 60ms linear",
        }}
      >
        {initials}
        <span
          className="absolute bottom-8 rounded-full bg-slate-950/90"
          style={{
            width: `${22 + amplitude * 20}px`,
            height: `${5 + amplitude * 10}px`,
            transform: `scaleY(${mouthScale})`,
            transition: "all 50ms linear",
          }}
        />
        <span
          className="absolute -inset-4 rounded-full border-2 border-white/50"
          style={{
            opacity: 0.15 + amplitude * 0.7,
            transform: `scale(${1 + amplitude * 0.12})`,
          }}
        />
      </div>
      <p className="text-xl font-semibold text-white">{investor.name}</p>
      <p className="text-sm text-slate-400">{investor.title}</p>
      {quote && (
        <p
          className={`mt-5 max-w-md px-6 text-center text-sm leading-relaxed ${investor.color.text}`}
        >
          &ldquo;{quote}&rdquo;
        </p>
      )}
    </div>
  );
}
