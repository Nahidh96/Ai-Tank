"use client";

import { useEffect, useMemo, useState } from "react";
import { INVESTORS, MARCUS_ID, getInvestor } from "@/lib/investors";
import { BEYOND_CHAT_ORIGIN } from "@/lib/beyond-help";
import type { InvestorAgent } from "@/lib/beyond";

type AvatarStatus =
  | { mode: "mock"; message: string; agents: Record<string, InvestorAgent> }
  | { mode: "live"; message: string; agents: Record<string, InvestorAgent> };

const IFRAME_ALLOW =
  "camera *; microphone *; fullscreen *; autoplay *; display-capture *; clipboard-write *";

type PoolProps = {
  activeInvestorId: string;
  agents: Record<string, InvestorAgent>;
  height?: number;
  className?: string;
  isSpeaking?: boolean;
  amplitude?: number;
  /** Fades inactive investors in the live pitch room. */
  panelBackdrop?: boolean;
};

/** All investor iframes stay mounted — switching only changes visibility (keeps Bey sessions alive). */
export function BeyVideoPool({
  activeInvestorId,
  agents,
  height = 440,
  className = "",
  isSpeaking = false,
  amplitude = 0,
  panelBackdrop = false,
}: PoolProps) {
  const [reloadNonce, setReloadNonce] = useState<Record<string, number>>({});
  const activeInvestor = getInvestor(activeInvestorId) ?? INVESTORS[0];

  const readyIds = useMemo(
    () => INVESTORS.map((i) => i.id).filter((id) => agents[id]),
    [agents]
  );

  const reloadActive = () => {
    setReloadNonce((n) => ({
      ...n,
      [activeInvestorId]: (n[activeInvestorId] ?? 0) + 1,
    }));
  };

  return (
    <div
      className={`relative overflow-hidden bg-black ${className}`}
      style={{
        height,
        borderColor: isSpeaking
          ? `rgba(34,211,238,${0.25 + amplitude * 0.4})`
          : undefined,
        boxShadow: isSpeaking
          ? `0 0 ${24 + amplitude * 32}px rgba(34,211,238,${amplitude * 0.35})`
          : undefined,
      }}
    >
      {readyIds.map((id) => {
        const agent = agents[id]!;
        const active = id === activeInvestorId;
        const nonce = reloadNonce[id] ?? 0;
        return (
          <iframe
            key={`${agent.agentId}-${nonce}`}
            src={agent.embedUrl}
            title={`${getInvestor(id)?.name ?? id} — Beyond Presence`}
            className="absolute inset-0 h-full w-full border-0 transition-opacity duration-500 ease-out"
            style={{
              opacity: active ? 1 : panelBackdrop ? 0 : 0,
              pointerEvents: active ? "auto" : "none",
              zIndex: active ? 2 : 1,
            }}
            allow={IFRAME_ALLOW}
            allowFullScreen
          />
        );
      })}

      <div className="pointer-events-none absolute left-3 top-3 z-10 flex items-center gap-2">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        <span className="rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
          Live video
        </span>
      </div>
      <button
        type="button"
        onClick={reloadActive}
        className="absolute right-3 top-3 z-10 rounded-md border border-white/20 bg-black/70 px-2 py-1 text-[10px] font-semibold text-slate-200 hover:bg-black/90"
      >
        Reload
      </button>
      <div className="pointer-events-none absolute bottom-0 left-0 right-0 z-10 bg-gradient-to-t from-black/90 via-black/50 to-transparent px-4 pb-3 pt-8">
        <p className="text-sm font-semibold text-white">{activeInvestor.name}</p>
        <p className="text-xs text-slate-400">{activeInvestor.title}</p>
      </div>
    </div>
  );
}

type Props = {
  investorId?: string;
  isSpeaking?: boolean;
  amplitude?: number;
  className?: string;
  height?: number;
  onStatus?: (live: boolean, message: string) => void;
  agents?: Record<string, InvestorAgent>;
  isLive?: boolean;
  loading?: boolean;
  statusMessage?: string;
};

export function useBeyAgents() {
  const [status, setStatus] = useState<AvatarStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/avatar", { cache: "no-store" })
      .then(async (r) => {
        const data = (await r.json()) as AvatarStatus;
        if (!r.ok && !data.agents) {
          return {
            mode: "mock" as const,
            message: data.message ?? `Avatar API error (${r.status})`,
            agents: {},
          };
        }
        return data;
      })
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch(() => {
        if (!cancelled) {
          setStatus({
            mode: "mock",
            message: "Could not reach avatar API.",
            agents: {},
          });
        }
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    status,
    loading,
    isLive:
      status?.mode === "live" ||
      Object.keys(status?.agents ?? {}).length > 0,
    agents: status?.agents ?? {},
    message: status?.message ?? "",
    mode: status?.mode ?? "mock",
  };
}

/** Single-investor view — uses the same pool (one visible) so switching investors does not reset sessions. */
export function BeyLiveVideo({
  investorId = MARCUS_ID,
  isSpeaking = false,
  amplitude = 0,
  className = "",
  height = 420,
  onStatus,
  agents: agentsProp,
  isLive: isLiveProp,
  loading: loadingProp,
  statusMessage: statusMessageProp,
}: Props) {
  const fetched = useBeyAgents();
  const loading = loadingProp ?? fetched.loading;
  const isLive = isLiveProp ?? fetched.isLive;
  const agents = agentsProp ?? fetched.agents;
  const message = statusMessageProp ?? fetched.message;

  const investor = useMemo(
    () => getInvestor(investorId) ?? INVESTORS[0],
    [investorId]
  );

  useEffect(() => {
    onStatus?.(isLive, message);
  }, [isLive, message, onStatus]);

  if (loading) {
    return (
      <div
        className={`flex items-center justify-center bg-black/60 ${className}`}
        style={{ height }}
      >
        <p className="text-sm text-slate-400">Connecting live video…</p>
      </div>
    );
  }

  if (!isLive || Object.keys(agents).length === 0) {
    return (
      <StylizedFallback
        investor={investor}
        isSpeaking={isSpeaking}
        amplitude={amplitude}
        className={className}
        height={height}
        message={message}
      />
    );
  }

  return (
    <BeyVideoPool
      activeInvestorId={investorId}
      agents={agents}
      height={height}
      className={className}
      isSpeaking={isSpeaking}
      amplitude={amplitude}
    />
  );
}

function StylizedFallback({
  investor,
  isSpeaking,
  amplitude,
  className,
  height,
  message,
}: {
  investor: (typeof INVESTORS)[0];
  isSpeaking: boolean;
  amplitude: number;
  className: string;
  height: number;
  message: string;
}) {
  const mouthScale = 1 + Math.min(1.6, amplitude * 4);
  const initials = investor.name
    .split(" ")
    .map((n) => n[0])
    .join("");

  return (
    <div
      className={`flex flex-col items-center justify-center bg-gradient-to-b from-slate-800/80 to-slate-950 p-6 ${className}`}
      style={{ height }}
    >
      <div
        className={`relative mb-4 flex h-32 w-32 items-center justify-center rounded-full bg-gradient-to-br ${investor.color.gradient} text-4xl font-bold text-slate-950`}
        style={{
          transform: isSpeaking ? `scale(${1 + amplitude * 0.06})` : undefined,
        }}
      >
        {initials}
        {isSpeaking && (
          <span
            className="absolute bottom-6 rounded-full bg-slate-950/90"
            style={{
              width: `${18 + amplitude * 16}px`,
              height: `${4 + amplitude * 8}px`,
              transform: `scaleY(${mouthScale})`,
            }}
          />
        )}
      </div>
      <p className="text-lg font-semibold text-white">{investor.name}</p>
      <p className="text-sm text-slate-400">{investor.title}</p>
      <p className="mt-3 max-w-xs text-center text-[11px] text-slate-500">
        {message || "Set BEYOND_PRESENCE_API_KEY for live video."}
      </p>
      <a
        href={BEYOND_CHAT_ORIGIN}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 text-[10px] font-semibold text-cyan-400/90 underline underline-offset-2 hover:text-cyan-300"
      >
        Sign in at bey.chat (this browser)
      </a>
    </div>
  );
}