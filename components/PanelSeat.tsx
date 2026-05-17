"use client";

import type { Investor } from "@/lib/investors";

export type SeatMode = "idle" | "listening" | "deliberating" | "speaking";

type Props = {
  investor: Investor;
  mode: SeatMode;
  /** 0–1, only for the seat that is speaking */
  amplitude?: number;
};

export function PanelSeat({ investor, mode, amplitude = 0 }: Props) {
  const speaking = mode === "speaking";
  const listening = mode === "listening";
  const deliberating = mode === "deliberating";
  const mouthScale = 1 + Math.min(1.6, amplitude * 4);
  const initials = investor.name
    .split(" ")
    .map((n) => n[0])
    .join("");

  return (
    <div
      className={`relative flex flex-col items-center rounded-xl border p-3 transition-all duration-300 ${
        speaking
          ? `${investor.color.border} ${investor.color.bg} ring-2 ${investor.color.ring} scale-[1.03] shadow-lg`
          : listening
          ? "border-cyan-400/40 bg-cyan-500/10 ring-1 ring-cyan-400/30 panel-listen-pulse"
          : deliberating
          ? "border-amber-400/30 bg-amber-500/5 ring-1 ring-amber-400/20"
          : "border-white/10 bg-black/40 opacity-90"
      }`}
    >
      {listening && (
        <span className="absolute right-2 top-2 flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-400" />
        </span>
      )}

      <div
        className={`relative mb-2 flex items-center justify-center rounded-full bg-gradient-to-br font-bold text-slate-950 ${investor.color.gradient} ${
          speaking ? "h-20 w-20 text-2xl" : "h-16 w-16 text-lg"
        }`}
        style={{
          transform: speaking ? `scale(${1 + amplitude * 0.1})` : undefined,
          transition: "transform 60ms linear",
          boxShadow: speaking
            ? `0 0 ${20 + amplitude * 30}px rgba(34,211,238,${0.2 + amplitude * 0.5})`
            : undefined,
        }}
      >
        {initials}
        {speaking && (
          <>
            <span
              className="absolute bottom-4 rounded-full bg-slate-950/90"
              style={{
                width: `${14 + amplitude * 14}px`,
                height: `${3 + amplitude * 7}px`,
                transform: `scaleY(${mouthScale})`,
              }}
            />
            <span
              className="absolute -inset-2 rounded-full border border-white/40"
              style={{ opacity: 0.2 + amplitude * 0.6 }}
            />
          </>
        )}
      </div>

      <p className="truncate text-center text-xs font-semibold text-white">
        {investor.short}
      </p>
      <p className="line-clamp-1 text-center text-[10px] text-slate-500">
        {investor.title}
      </p>

      {mode !== "idle" && (
        <span
          className={`mt-2 rounded-full px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide ${
            speaking
              ? `${investor.color.bg} ${investor.color.text}`
              : listening
              ? "bg-cyan-500/20 text-cyan-300"
              : "bg-amber-500/15 text-amber-300"
          } ${speaking || listening ? "animate-pulse" : ""}`}
        >
          {speaking ? "Speaking" : listening ? "Listening" : "Thinking"}
        </span>
      )}
    </div>
  );
}
