import { getBeyondPresenceApiKey, hasBeyondPresenceKey } from "./env";
import { INVESTORS, MARCUS_ID, type Investor } from "./investors";

const BEY_BASE = "https://api.bey.dev";

/** Stable embed URL — do not append cache-busters (resets the call UI). */
export function buildBeyEmbedUrl(agentId: string): string {
  return `https://bey.chat/${agentId}`;
}

export type InvestorAgent = {
  investorId: string;
  agentId: string;
  embedUrl: string;
};

export type BeyCallCredentials = {
  callId: string;
  agentId: string;
  livekitUrl: string;
  livekitToken: string;
};

export type AvatarStatus =
  | { mode: "mock"; message: string; agents: Record<string, InvestorAgent> }
  | {
      mode: "live";
      message: string;
      agents: Record<string, InvestorAgent>;
    };

/** investorId -> agentId. Populated lazily on first /api/avatar call. */
const cachedAgents: Record<string, string> = {};

function envAgentIdFor(investorId: string): string | undefined {
  const envKey =
    investorId === MARCUS_ID
      ? "BEYOND_AGENT_ID"
      : `BEYOND_AGENT_ID_${investorId.toUpperCase()}`;
  const value = process.env[envKey];
  return value?.trim() || undefined;
}

async function listAllAgents(apiKey: string) {
  const results: { id: string; name: string }[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 5; i++) {
    const url = new URL(`${BEY_BASE}/v1/agents`);
    url.searchParams.set("limit", "50");
    if (cursor) url.searchParams.set("cursor", cursor);
    const res = await fetch(url, {
      headers: { "x-api-key": apiKey },
      cache: "no-store",
    });
    if (!res.ok) break;
    const body = (await res.json()) as {
      data?: { id: string; name?: string }[];
      has_more?: boolean;
      next_cursor?: string;
    };
    for (const a of body.data ?? []) {
      if (a.id && a.name) results.push({ id: a.id, name: a.name });
    }
    if (!body.has_more) break;
    cursor = body.next_cursor;
  }
  return results;
}

async function createAgentFor(
  apiKey: string,
  investor: Investor
): Promise<string | undefined> {
  const res = await fetch(`${BEY_BASE}/v1/agents`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      name: investor.name,
      avatar_id: investor.beyAvatarId,
      system_prompt: investor.systemPrompt,
      greeting: investor.greeting,
      language: "en-US",
      max_session_length_minutes: 60,
    }),
  });
  if (!res.ok) {
    console.error(
      `Failed to create Bey agent for ${investor.id}:`,
      res.status,
      await res.text()
    );
    return undefined;
  }
  const json = (await res.json()) as { id?: string };
  return json.id;
}

/**
 * Speech-to-video session: tells Bey worker to join an existing LiveKit room
 * with the given avatar. The worker subscribes to audio published in the room
 * and publishes a lip-synced avatar video track back.
 */
export async function createBeySpeechToVideoSession(params: {
  avatarId: string;
  livekitUrl: string;
  livekitToken: string;
}): Promise<{ sessionId: string } | null> {
  const apiKey = getBeyondPresenceApiKey();
  if (!apiKey) return null;

  const res = await fetch(`${BEY_BASE}/v1/sessions`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      transport: "livekit",
      avatar_id: params.avatarId,
      url: params.livekitUrl,
      token: params.livekitToken,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    console.error(
      "Bey speech-to-video session failed:",
      res.status,
      await res.text()
    );
    return null;
  }

  const data = (await res.json()) as { id: string };
  return { sessionId: data.id };
}

/** Programmatic room join — no iframe Start-conversation clicks. */
export async function createBeyCall(
  agentId: string,
  livekitUsername = "AI Tank Founder"
): Promise<BeyCallCredentials | null> {
  const apiKey = getBeyondPresenceApiKey();
  if (!apiKey) return null;

  const res = await fetch(`${BEY_BASE}/v1/calls`, {
    method: "POST",
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      agent_id: agentId,
      livekit_username: livekitUsername,
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    console.error("Bey create call failed:", res.status, await res.text());
    return null;
  }

  const data = (await res.json()) as {
    id: string;
    agent_id: string;
    livekit_url: string;
    livekit_token: string;
  };

  return {
    callId: data.id,
    agentId: data.agent_id,
    livekitUrl: data.livekit_url,
    livekitToken: data.livekit_token,
  };
}

export async function getAvatarStatus(): Promise<AvatarStatus> {
  if (!hasBeyondPresenceKey()) {
    return {
      mode: "mock",
      message: "Beyond Presence not configured — using static avatars.",
      agents: {},
    };
  }

  const apiKey = getBeyondPresenceApiKey()!;

  try {
    const verify = await fetch(`${BEY_BASE}/v1/auth/verify`, {
      headers: { "x-api-key": apiKey },
      cache: "no-store",
    });
    if (!verify.ok) {
      return {
        mode: "mock",
        message: "Beyond Presence key invalid — static avatars fallback.",
        agents: {},
      };
    }

    const existing = await listAllAgents(apiKey);
    const resolved: Record<string, string> = {};

    for (const investor of INVESTORS) {
      const envId = envAgentIdFor(investor.id);
      if (envId) {
        resolved[investor.id] = envId;
        cachedAgents[investor.id] = envId;
        continue;
      }
      if (cachedAgents[investor.id]) {
        resolved[investor.id] = cachedAgents[investor.id];
        continue;
      }
      const match = existing.find(
        (a) => a.name.toLowerCase() === investor.name.toLowerCase()
      );
      if (match) {
        resolved[investor.id] = match.id;
        cachedAgents[investor.id] = match.id;
        continue;
      }
      const created = await createAgentFor(apiKey, investor);
      if (created) {
        resolved[investor.id] = created;
        cachedAgents[investor.id] = created;
      }
    }

    const agents: Record<string, InvestorAgent> = {};
    for (const investor of INVESTORS) {
      const id = resolved[investor.id];
      if (id) {
        agents[investor.id] = {
          investorId: investor.id,
          agentId: id,
          embedUrl: buildBeyEmbedUrl(id),
        };
      }
    }

    const have = Object.keys(agents).length;
    return {
      mode: "live",
      message:
        have === INVESTORS.length
          ? `Beyond Presence connected — ${have} investor agents ready.`
          : `Beyond Presence connected — ${have}/${INVESTORS.length} agents available.`,
      agents,
    };
  } catch (e) {
    console.error("Beyond Presence error:", e);
    return {
      mode: "mock",
      message:
        "Beyond Presence unreachable — static avatars fallback. Confirm BEYOND_PRESENCE_API_KEY on the server; in each browser sign in at bey.chat if videos still won't load.",
      agents: {},
    };
  }
}
