import type {
  ChatMessage,
  ImmersivePitchInsights,
  InvestorVerdict,
  PitchPhase,
  ScorecardScores,
} from "./types";
import { getInvestor } from "./investors";

const MARCUS_LINES = [
  "You lost me at slide two. What's the one metric that proves this isn't a science project?",
  "I've seen this movie. Convince me why you win when incumbents wake up tomorrow.",
  "Your TAM slide is fiction. Give me bottoms-up revenue for year one — real customers, real checks.",
  "Stop pitching features. Tell me the wedge, the churn, and why you won't run out of runway in nine months.",
];

const PRIYA_LINES = [
  "Cute idea. What does week-4 retention look like on your closest analog?",
  "Where's the loop? I need to see a user inviting another user without you paying for it.",
  "CAC payback under 6 months — or this is a content business, not a venture business.",
];

const JAMES_LINES = [
  "Who holds the license? Without it, the rest of this deck is fiction.",
  "What's your fraud loss assumption per transaction, and have you stress-tested chargebacks?",
  "Walk me through your KYC flow. Where does an attacker break it first?",
];

const ELENA_LINES = [
  "A wrapper around a foundation model is not a moat. Where is your proprietary data flywheel?",
  "What's your eval suite? If you can't measure quality, you can't defend it.",
  "Patent strategy in 30 seconds — go.",
];

const DAVID_LINES = [
  "How do you get the first 100 paying customers without burning marketing dollars?",
  "Pick one channel that will deliver 60% of revenue in year one. Defend it.",
  "On a marketplace this thin, why does the supply side wake up tomorrow and post?",
];

const LINES_BY_ID: Record<string, string[]> = {
  marcus: MARCUS_LINES,
  priya: PRIYA_LINES,
  james: JAMES_LINES,
  elena: ELENA_LINES,
  david: DAVID_LINES,
};

const lineCursors: Record<string, number> = {};

export function mockInvestorReply(
  investorId: string,
  message: string
): string {
  const lower = message.toLowerCase();

  if (investorId === "marcus") {
    if (lower.includes("revenue") || lower.includes("arr"))
      return "Revenue talk is cheap at pre-seed. Show me contracted pilots or paid design partners — not LOIs.";
    if (lower.includes("team") || lower.includes("founder"))
      return "Teams win deals, not decks. Why is your founding trio the unfair advantage — in one sentence?";
  }

  const pool = LINES_BY_ID[investorId] ?? MARCUS_LINES;
  const idx = lineCursors[investorId] ?? 0;
  lineCursors[investorId] = idx + 1;
  return pool[idx % pool.length];
}

export function inferPhase(history: ChatMessage[]): PitchPhase {
  const userTurns = history.filter((m) => m.role === "user").length;
  if (userTurns <= 1) return "Pitch";
  if (userTurns <= 5) return "Grilling";
  return "Verdict";
}

export function mockVerdicts(history: ChatMessage[]): InvestorVerdict[] {
  const turns = history.filter((m) => m.role === "user").length;
  const positive = turns >= 4;
  return [
    {
      investorId: "marcus",
      decision: positive ? "in" : "out",
      reasoning: positive
        ? "Numbers held up under pressure. I'll take a small check to see the next milestone."
        : "Unit economics are still unproven. Come back with paid pilots.",
    },
    {
      investorId: "priya",
      decision: turns >= 3 ? "in" : "out",
      reasoning:
        turns >= 3
          ? "Habit loop is plausible and the team has range. I'm in for a follow-on slot."
          : "Retention story is too thin for a consumer thesis right now.",
    },
    {
      investorId: "james",
      decision: "out",
      reasoning:
        "Regulatory exposure isn't quantified. I need a real compliance plan before I commit capital.",
    },
    {
      investorId: "elena",
      decision: positive ? "in" : "out",
      reasoning: positive
        ? "Defensibility from the data moat is credible enough. I'm in."
        : "No technical moat I can underwrite — pass for now.",
    },
    {
      investorId: "david",
      decision: turns >= 3 ? "in" : "out",
      reasoning:
        turns >= 3
          ? "Channel strategy is sharp. I'll lead a piece if Marcus prices it right."
          : "GTM is hand-wavy. Show me one channel hitting a real conversion rate.",
    },
  ];
}

export function mockScorecard(transcript: string): ScorecardScores {
  const length = transcript.trim().length;
  const base = length > 200 ? 72 : length > 80 ? 58 : 45;
  return {
    pitchClarity: Math.min(95, base + 8),
    marketCredibility: Math.min(90, base + 2),
    financialDefensibility: Math.min(88, base - 5),
    founderConviction: Math.min(92, base + 12),
    summary:
      "Mock scorecard — add GROQ_API_KEY for live analysis. Marcus would call the narrative ambitious but under-proven on unit economics and competitive moat.",
  };
}

export function mockImmersivePitchInsights(
  lastPitch: string,
  investorId: string,
  modeledEcho: string | null
): ImmersivePitchInsights {
  const inv = getInvestor(investorId);
  const short = inv?.short ?? "Investor";
  const snippet =
    modeledEcho?.trim().slice(0, 220) ||
    `${short} (live Bey reply not transcribed — showing modeled angle only in mock mode.)`;

  return {
    productAbout:
      "Mock insights — set GROQ_API_KEY for structured traction, risks, and scores after each pitch.",
    summary: `Latest pitch (${short}): ${lastPitch.slice(0, 140)}${lastPitch.length > 140 ? "…" : ""}`,
    traction: [
      "Early customer interest mentioned",
      "Iteration speed / shipping cadence implied",
    ],
    risks: [
      "Competitive differentiation needs sharper proof",
      "Economics and scaling assumptions not stress-tested",
    ],
    keyMetrics: [
      { label: "ARR / revenue", value: "Not stated", note: "Pull numbers forward next turn." },
      { label: "Burn / runway", value: "Not stated", note: "Investors will anchor here." },
      { label: "Core KPI", value: "Not stated", note: "Name one north-star metric." },
    ],
    scores: {
      clarity: 62,
      market: 58,
      traction: 55,
      defensibility: 52,
    },
    investorTakeaway: `${short}'s lens (${inv?.focus ?? "general"}): probe proof points and downside cases — keep answers tight and numeric where possible.`,
    investorEchoSnippet: snippet,
  };
}
