import { INVESTORS } from "@/lib/investors";
import type { InvestorVerdict } from "@/lib/types";

export type PanelCardMode =
  | "idle"
  | "listening"
  | "deliberating"
  | "speaking"
  | "verdict";

type Props = {
  activeInvestorIds?: string[];
  verdicts?: InvestorVerdict[];
  /** When true, all investors show "Listening" (founder pitching). */
  panelListening?: boolean;
  /** When true, all investors show "Deliberating" (panel thinking). */
  panelDeliberating?: boolean;
  compact?: boolean;
  onInvestorSelect?: (investorId: string) => void;
  selectedInvestorId?: string;
};

function cardMode(
  invId: string,
  activeSet: Set<string>,
  panelListening: boolean,
  panelDeliberating: boolean,
  hasVerdict: boolean
): PanelCardMode {
  if (hasVerdict) return "verdict";
  if (activeSet.has(invId)) return "speaking";
  if (panelListening) return "listening";
  if (panelDeliberating) return "deliberating";
  return "idle";
}

const MODE_LABEL: Record<Exclude<PanelCardMode, "verdict" | "idle">, string> = {
  listening: "Listening",
  deliberating: "Deliberating",
  speaking: "Responding",
};

export function InvestorCards({
  activeInvestorIds = [],
  verdicts,
  panelListening = false,
  panelDeliberating = false,
  compact = false,
  onInvestorSelect,
  selectedInvestorId,
}: Props) {
  const verdictById = new Map(
    (verdicts ?? []).map((v) => [v.investorId, v])
  );
  const activeSet = new Set(activeInvestorIds);

  return (
    <div
      className={
        compact
          ? "grid grid-cols-5 gap-2"
          : "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      }
    >
      {INVESTORS.map((inv) => {
        const verdict = verdictById.get(inv.id);
        const mode = cardMode(
          inv.id,
          activeSet,
          panelListening,
          panelDeliberating,
          Boolean(verdict)
        );
        const isIn = verdict?.decision === "in";
        const isSpeaking = mode === "speaking";
        const isListening = mode === "listening";
        const isDeliberating = mode === "deliberating";
        const isSelected =
          selectedInvestorId === inv.id && !isSpeaking && !panelListening;
        const CardTag = onInvestorSelect ? "button" : "div";

        return (
          <CardTag
            key={inv.id}
            type={onInvestorSelect ? "button" : undefined}
            onClick={
              onInvestorSelect ? () => onInvestorSelect(inv.id) : undefined
            }
            className={`relative flex flex-col rounded-xl border transition-all duration-300 text-left ${
              compact ? "p-2" : "p-3"
            } ${
              isSpeaking
                ? `${inv.color.border} ${inv.color.bg} ring-2 ${inv.color.ring} shadow-lg scale-[1.02]`
                : isListening
                ? "border-cyan-400/40 bg-cyan-500/10 ring-1 ring-cyan-400/30 panel-listen-pulse"
                : isDeliberating
                ? "border-amber-400/30 bg-amber-500/5 ring-1 ring-amber-400/20"
                : isSelected
                ? `${inv.color.border} ${inv.color.bg} ring-1 ${inv.color.ring}`
                : inv.isMain
                ? "border-cyan-400/40 bg-cyan-500/5"
                : "border-white/10 bg-white/5"
            } ${onInvestorSelect ? "cursor-pointer hover:border-white/25" : ""}`}
          >
            {isListening && (
              <span className="absolute -top-1 right-2 flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-cyan-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-cyan-400" />
              </span>
            )}

            <div
              className={`mb-1 flex items-center justify-center rounded-full font-bold bg-gradient-to-br ${inv.color.gradient} text-slate-950 ${
                compact ? "mx-auto h-8 w-8 text-[10px]" : "mb-2 h-10 w-10 text-sm"
              }`}
            >
              {inv.name
                .split(" ")
                .map((n) => n[0])
                .join("")}
            </div>

            {!compact && (
              <>
                <p className="text-sm font-semibold text-white">{inv.name}</p>
                <p className="text-xs text-slate-400">{inv.title}</p>
              </>
            )}
            {compact && (
              <p className="truncate text-center text-[10px] font-medium text-white">
                {inv.short}
              </p>
            )}

            {mode !== "idle" && mode !== "verdict" && (
              <span
                className={`mt-1.5 inline-block w-fit rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                  isSpeaking
                    ? `${inv.color.bg} ${inv.color.text}`
                    : isListening
                    ? "bg-cyan-500/20 text-cyan-300"
                    : "bg-amber-500/15 text-amber-300"
                } ${isSpeaking || isListening ? "animate-pulse" : ""}`}
              >
                {MODE_LABEL[mode]}
              </span>
            )}

            {verdict && compact && (
              <span
                className={`mx-auto mt-1 block rounded px-1.5 py-0.5 text-[8px] font-bold uppercase ${
                  isIn
                    ? "bg-emerald-500/25 text-emerald-300"
                    : "bg-rose-500/25 text-rose-300"
                }`}
              >
                {isIn ? "In" : "Out"}
              </span>
            )}

            {verdict && !compact && (
              <div className="mt-2 space-y-1">
                <span
                  className={`inline-block rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-widest ${
                    isIn
                      ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/40"
                      : "bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/40"
                  }`}
                >
                  {isIn ? "I'm In" : "I'm Out"}
                </span>
                <p className="text-[11px] leading-snug text-slate-300">
                  {verdict.reasoning}
                </p>
              </div>
            )}
          </CardTag>
        );
      })}
    </div>
  );
}
