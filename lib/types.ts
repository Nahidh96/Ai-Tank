export type ChatRole = "user" | "assistant";

export type ChatMessage = {
  role: ChatRole;
  content: string;
  /** Investor id for assistant messages. */
  investorId?: string;
};

export type PitchPhase = "Pitch" | "Grilling" | "Verdict";

export type InvestorReply = {
  investorId: string;
  content: string;
};

export type VerdictDecision = "in" | "out";

export type InvestorVerdict = {
  investorId: string;
  decision: VerdictDecision;
  reasoning: string;
};

export type ScorecardScores = {
  pitchClarity: number;
  marketCredibility: number;
  financialDefensibility: number;
  founderConviction: number;
  summary: string;
};

/** Curated AI Tank insights shown in immersive mode after each pitch. */
export type ImmersivePitchInsights = {
  productAbout: string;
  summary: string;
  traction: string[];
  risks: string[];
  keyMetrics: Array<{ label: string; value: string; note?: string }>;
  scores: {
    clarity: number;
    market: number;
    traction: number;
    defensibility: number;
  };
  /** Short synthesis referencing the investor angle (may use modeled reply). */
  investorTakeaway: string;
  /** Snippet of modeled or captured investor reply used as context (not a live transcript). */
  investorEchoSnippet: string | null;
};
