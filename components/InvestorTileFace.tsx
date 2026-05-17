"use client";

import { getInvestor } from "@/lib/investors";

type Props = {
  investorId: string;
  amplitude?: number;
  isSpeaking?: boolean;
  className?: string;
};

/** Visual face when Bey iframe is suspended (panel owns audio). */
export function InvestorTileFace({
  investorId,
  amplitude = 0,
  isSpeaking = false,
  className = "",
}: Props) {
  const inv = getInvestor(investorId);
  if (!inv) return null;

  const mouthScale = 1 + Math.min(1.4, amplitude * 3.5);
  const initials = inv.name
    .split(" ")
    .map((n) => n[0])
    .join("");

  return (
    <div
      className={`absolute inset-0 flex flex-col items-center justify-end bg-gradient-to-b from-slate-800 to-black pb-8 ${className}`}
    >
      <div
        className={`relative flex h-20 w-20 items-center justify-center rounded-full bg-gradient-to-br sm:h-24 sm:w-24 ${inv.color.gradient} text-2xl font-bold text-slate-950 shadow-lg`}
        style={{
          transform: isSpeaking ? `scale(${1 + amplitude * 0.06})` : undefined,
        }}
      >
        {initials}
        {isSpeaking && (
          <span
            className="absolute bottom-5 rounded-full bg-slate-950/90"
            style={{
              width: `${14 + amplitude * 12}px`,
              height: `${3 + amplitude * 6}px`,
              transform: `scaleY(${mouthScale})`,
            }}
          />
        )}
      </div>
    </div>
  );
}
