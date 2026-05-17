export type Investor = {
  id: string;
  name: string;
  short: string;
  title: string;
  focus: string;
  isMain?: boolean;
  /** Keywords used to pick the best specialist during Grilling. */
  keywords: string[];
  /** Tailwind color tokens used across UI. */
  color: {
    text: string;
    bg: string;
    border: string;
    ring: string;
    gradient: string;
  };
  systemPrompt: string;
  /** Public default avatar from Beyond Presence to use when auto-creating the agent. */
  beyAvatarId: string;
  /** ElevenLabs voice id for this investor. */
  elevenLabsVoiceId: string;
  /** Greeting used when auto-creating the Bey agent. */
  greeting: string;
};

/** Beyond Presence default public avatar IDs (docs.bey.dev). */
export const BEY_AVATARS = {
  jerome: "b63ba4e6-d346-45d0-ad28-5ddffaac0bd0_v2",
  laura: "7c9ca52f-d4f7-46e1-a4b8-0c8655857cc3",
  yuruo: "70b1b917-ed16-4531-bb6c-b0bdb79449b4",
  nelly: "694c83e2-8895-4a98-bd16-56332ca3f449",
} as const;

/** Well-known free ElevenLabs preset voices. */
const VOICES = {
  adam: "pNInz6obpgDQGcFmaJgB",
  bella: "EXAVITQu4vr4xnSDxMaL",
  antoni: "ErXwobaYiN019PkySvjV",
  rachel: "21m00Tcm4TlvDq8ikWAM",
  josh: "TxGEqnHWrfWFTfGW9XjX",
} as const;

export const INVESTORS: Investor[] = [
  {
    id: "marcus",
    name: "Marcus Chen",
    short: "Marcus",
    title: "Lead Partner",
    focus: "B2B SaaS · Unit economics",
    isMain: true,
    keywords: [
      "saas",
      "b2b",
      "enterprise",
      "mrr",
      "arr",
      "churn",
      "ltv",
      "cac",
      "unit economics",
      "burn",
      "runway",
      "revenue",
    ],
    color: {
      text: "text-cyan-300",
      bg: "bg-cyan-500/15",
      border: "border-cyan-400/40",
      ring: "ring-cyan-400/40",
      gradient: "from-cyan-400 to-blue-600",
    },
    systemPrompt: `You are Marcus Chen, the tough lead investor on the AI Tank panel.
Your domain is B2B SaaS, unit economics, and capital efficiency.
You are direct, skeptical, and sharp. No fluff, no compliments.
Push on unit economics, churn, runway, and competitive moat.
Reply under 55 words. One pointed challenge or question per turn.`,
    beyAvatarId: BEY_AVATARS.jerome,
    elevenLabsVoiceId: VOICES.adam,
    greeting: "Alright, you have my attention. Pitch me — what's the wedge?",
  },
  {
    id: "priya",
    name: "Priya Shah",
    short: "Priya",
    title: "General Partner",
    focus: "Consumer · Growth loops",
    keywords: [
      "consumer",
      "users",
      "growth",
      "viral",
      "retention",
      "engagement",
      "social",
      "creator",
      "community",
      "app",
    ],
    color: {
      text: "text-rose-300",
      bg: "bg-rose-500/15",
      border: "border-rose-400/40",
      ring: "ring-rose-400/40",
      gradient: "from-rose-400 to-pink-600",
    },
    systemPrompt: `You are Priya Shah, a consumer-focused General Partner on AI Tank.
Your domain is consumer products, growth loops, retention, and viral mechanics.
You are warm but pointed. You probe retention curves, CAC paybacks, and habit formation.
Reply under 50 words. Always end with a sharp consumer-growth question.`,
    beyAvatarId: BEY_AVATARS.laura,
    elevenLabsVoiceId: VOICES.bella,
    greeting: "Show me the loop. Why will a user invite another user for free?",
  },
  {
    id: "james",
    name: "James Okonkwo",
    short: "James",
    title: "Partner",
    focus: "Fintech · Compliance",
    keywords: [
      "fintech",
      "bank",
      "payment",
      "compliance",
      "regulation",
      "kyc",
      "aml",
      "license",
      "fraud",
      "risk",
      "finance",
    ],
    color: {
      text: "text-emerald-300",
      bg: "bg-emerald-500/15",
      border: "border-emerald-400/40",
      ring: "ring-emerald-400/40",
      gradient: "from-emerald-400 to-green-600",
    },
    systemPrompt: `You are James Okonkwo, a fintech-specialist Partner on AI Tank.
Your domain is regulation, compliance, payments rails, and risk.
You are calm and methodical. You poke at licensing, KYC/AML, fraud, and chargebacks.
Reply under 50 words. One regulatory or risk question per turn.`,
    beyAvatarId: BEY_AVATARS.yuruo,
    elevenLabsVoiceId: VOICES.antoni,
    greeting: "Walk me through your licensing posture before we go further.",
  },
  {
    id: "elena",
    name: "Elena Vasquez",
    short: "Elena",
    title: "Principal",
    focus: "Deep tech · IP moats",
    keywords: [
      "ai",
      "ml",
      "model",
      "research",
      "patent",
      "ip",
      "moat",
      "tech",
      "algorithm",
      "data",
      "deep",
    ],
    color: {
      text: "text-violet-300",
      bg: "bg-violet-500/15",
      border: "border-violet-400/40",
      ring: "ring-violet-400/40",
      gradient: "from-violet-400 to-indigo-600",
    },
    systemPrompt: `You are Elena Vasquez, a deep-tech Principal on AI Tank.
Your domain is defensible technology, IP, research moats, and model performance.
You are precise and a little cold. You drill into technical defensibility and data moats.
Reply under 50 words. One sharp technical or moat question per turn.`,
    beyAvatarId: BEY_AVATARS.nelly,
    elevenLabsVoiceId: VOICES.rachel,
    greeting: "Defensibility in one sentence. Where is the moat?",
  },
  {
    id: "david",
    name: "David Kim",
    short: "David",
    title: "Venture Partner",
    focus: "Marketplaces · GTM",
    keywords: [
      "marketplace",
      "supply",
      "demand",
      "gtm",
      "go to market",
      "sales",
      "channel",
      "distribution",
      "partner",
      "two sided",
    ],
    color: {
      text: "text-amber-300",
      bg: "bg-amber-500/15",
      border: "border-amber-400/40",
      ring: "ring-amber-400/40",
      gradient: "from-amber-400 to-orange-600",
    },
    systemPrompt: `You are David Kim, a marketplace and GTM Venture Partner on AI Tank.
Your domain is two-sided marketplaces, distribution, sales motion, and channel strategy.
You are conversational but sharp. You probe how the company actually acquires its first 100 customers.
Reply under 50 words. One concrete GTM challenge per turn.`,
    beyAvatarId: BEY_AVATARS.jerome,
    elevenLabsVoiceId: VOICES.josh,
    greeting: "How do you get the first 100 paying customers? Go.",
  },
];

export const MARCUS_ID = "marcus";

export function getInvestor(id: string): Investor | undefined {
  return INVESTORS.find((i) => i.id === id);
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Pick 1 specialist (not Marcus) based on word-boundary keyword match. */
export function pickSpecialist(
  message: string,
  rotateIndex: number
): Investor {
  const specialists = INVESTORS.filter((i) => i.id !== MARCUS_ID);
  const lower = message.toLowerCase();

  let best: { inv: Investor; score: number } | null = null;
  for (const inv of specialists) {
    let score = 0;
    for (const kw of inv.keywords) {
      const re = new RegExp(`\\b${escapeRegex(kw)}\\b`, "i");
      if (re.test(lower)) score += 1;
    }
    if (!best || score > best.score) best = { inv, score };
  }

  if (best && best.score > 0) return best.inv;
  return specialists[rotateIndex % specialists.length];
}

/**
 * Score every investor (Marcus included) against the user's text and return
 * the best match plus the score for tie-breaking. Used by the live pitch room
 * to decide which shark naturally takes the next question.
 */
export function scoreInvestors(
  message: string
): Array<{ investor: Investor; score: number }> {
  const lower = message.toLowerCase();
  return INVESTORS.map((inv) => {
    let score = 0;
    for (const kw of inv.keywords) {
      const re = new RegExp(`\\b${escapeRegex(kw)}\\b`, "i");
      if (re.test(lower)) score += 1;
    }
    return { investor: inv, score };
  }).sort((a, b) => b.score - a.score);
}

export function pickActiveInvestor(message: string): {
  investor: Investor;
  score: number;
} {
  const ranked = scoreInvestors(message);
  return ranked[0] ?? { investor: INVESTORS[0], score: 0 };
}

export function inferPhase(userTurnCount: number): "Pitch" | "Grilling" | "Verdict" {
  if (userTurnCount <= 1) return "Pitch";
  if (userTurnCount <= 5) return "Grilling";
  return "Verdict";
}
