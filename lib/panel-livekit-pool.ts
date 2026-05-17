import type {
  LocalAudioTrack,
  RemoteAudioTrack,
  RemoteVideoTrack,
  Room,
} from "livekit-client";

type VideoListener = (track: RemoteVideoTrack | null) => void;
type AudioActivityListener = (level: number, isActive: boolean) => void;

type PoolEntry = {
  room: Room | null;
  promise: Promise<Room> | null;
  videoTrack: RemoteVideoTrack | null;
  audioTrack: RemoteAudioTrack | null;
  audioEl: HTMLAudioElement | null;
  videoListeners: Set<VideoListener>;
  audioActivityListeners: Set<AudioActivityListener>;
  audioMonitor: AudioMonitor | null;
  micPublished: LocalAudioTrack | null;
  audioMuted: boolean;
};

type AudioMonitor = {
  stop: () => void;
};

const entries = new Map<string, PoolEntry>();
let poolGeneration = 0;

export class PanelLiveKitAbortedError extends Error {
  constructor() {
    super("Panel LiveKit aborted");
    this.name = "PanelLiveKitAbortedError";
  }
}

export function isPanelLiveKitAbortError(err: unknown): boolean {
  return err instanceof PanelLiveKitAbortedError;
}

/**
 * When `unpublishTrack` runs while `publishTrack` is still negotiating, LiveKit
 * rejects the pending publish promise with this error (see RTCEngine.addTrack).
 * It must be caught on the publish side — not only around unpublish.
 */
export function isBenignLiveKitPublicationCancelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("Cancelled publication") && msg.includes("unpublish")
  );
}

/** LiveKit throws benign errors when unpublishing during reconnect / race. */
function benignLiveKitUnpublishMessage(msg: string): boolean {
  return (
    msg.includes("Cancelled publication") ||
    msg.includes("calling unpublish") ||
    msg.includes("Publication stopped") ||
    msg.includes("not published") ||
    msg.includes("already unpublished") ||
    msg.includes("disconnected") ||
    (msg.includes("cannot publish") && msg.includes("disconnect"))
  );
}

async function safeUnpublishLocalAudio(
  room: Room | null,
  track: LocalAudioTrack | null
): Promise<void> {
  if (!track || !room) return;
  if (room.state === "disconnected") return;
  try {
    await room.localParticipant.unpublishTrack(track, true);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!benignLiveKitUnpublishMessage(msg)) {
      console.warn("LiveKit unpublish:", e);
    }
  }
}

function ensureEntry(investorId: string): PoolEntry {
  let entry = entries.get(investorId);
  if (!entry) {
    entry = {
      room: null,
      promise: null,
      videoTrack: null,
      audioTrack: null,
      audioEl: null,
      videoListeners: new Set(),
      audioActivityListeners: new Set(),
      audioMonitor: null,
      micPublished: null,
      audioMuted: true,
    };
    entries.set(investorId, entry);
  }
  return entry;
}

function notifyVideo(entry: PoolEntry) {
  for (const cb of entry.videoListeners) {
    try {
      cb(entry.videoTrack);
    } catch {}
  }
}

function notifyAudioActivity(entry: PoolEntry, level: number, active: boolean) {
  for (const cb of entry.audioActivityListeners) {
    try {
      cb(level, active);
    } catch {}
  }
}

function startAudioMonitor(
  entry: PoolEntry,
  mediaStreamTrack: MediaStreamTrack
): AudioMonitor {
  const AC =
    typeof window !== "undefined"
      ? window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext
      : null;
  if (!AC) return { stop: () => {} };

  const ctx = new AC();
  const stream = new MediaStream([mediaStreamTrack]);
  const source = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 256;
  analyser.smoothingTimeConstant = 0.7;
  source.connect(analyser);

  const buf = new Uint8Array(analyser.frequencyBinCount);
  let raf = 0;
  let stopped = false;
  const ACTIVE_THRESHOLD = 0.06;
  let lastActive = false;

  const tick = () => {
    if (stopped) return;
    analyser.getByteFrequencyData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i];
    const level = sum / buf.length / 255;
    const active = level > ACTIVE_THRESHOLD;
    if (active !== lastActive) {
      lastActive = active;
      notifyAudioActivity(entry, level, active);
    } else if (active) {
      notifyAudioActivity(entry, level, true);
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);

  return {
    stop: () => {
      stopped = true;
      if (raf) cancelAnimationFrame(raf);
      try {
        source.disconnect();
      } catch {}
      try {
        analyser.disconnect();
      } catch {}
      void ctx.close().catch(() => {});
    },
  };
}

async function connectInvestorRoom(
  investorId: string,
  generation: number
): Promise<Room> {
  if (generation !== poolGeneration) {
    throw new PanelLiveKitAbortedError();
  }

  const res = await fetch("/api/bey/call", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ investorId }),
    cache: "no-store",
  });
  const raw = await res.text();
  let data: { ok?: boolean; reason?: string; livekitUrl?: string; livekitToken?: string };
  try {
    data = JSON.parse(raw) as typeof data;
  } catch {
    throw new Error(
      `Bey call returned non-JSON (${res.status}): ${raw.slice(0, 120)}`
    );
  }
  if (!data.ok) {
    throw new Error(data.reason ?? `Bey call failed (HTTP ${res.status})`);
  }
  if (!data.livekitUrl?.trim() || !data.livekitToken?.trim()) {
    throw new Error("Bey call missing LiveKit URL or token");
  }

  if (generation !== poolGeneration) {
    throw new PanelLiveKitAbortedError();
  }

  const { Room: LkRoom, RoomEvent, Track, setLogLevel, LogLevel } =
    await import("livekit-client");
  /* Quiet reconnect churn & aborted connects — duplicate video attaches were forcing noisy engine retries. */
  setLogLevel(LogLevel.error);
  const room = new LkRoom({ adaptiveStream: true, dynacast: true });
  const entry = ensureEntry(investorId);

  room.on(RoomEvent.TrackSubscribed, (track) => {
    if (track.kind === Track.Kind.Video) {
      entry.videoTrack = track as RemoteVideoTrack;
      notifyVideo(entry);
    }
    if (track.kind === Track.Kind.Audio) {
      const audio = track as RemoteAudioTrack;
      entry.audioTrack = audio;
      const el = audio.attach() as HTMLAudioElement;
      /* Avoid display:none — Chromium often blocks audible playback for hidden media. */
      el.style.position = "fixed";
      el.style.left = "0";
      el.style.top = "0";
      el.style.width = "1px";
      el.style.height = "1px";
      el.style.opacity = "0";
      el.style.pointerEvents = "none";
      el.setAttribute("aria-hidden", "true");
      el.autoplay = true;
      el.setAttribute("playsinline", "true");
      document.body.appendChild(el);
      entry.audioEl = el;
      syncAudioElementOutput(entry);
      void room.startAudio()
        .then(() => syncAudioElementOutput(entry))
        .catch(() => syncAudioElementOutput(entry));
      if (entry.audioMonitor) entry.audioMonitor.stop();
      entry.audioMonitor = startAudioMonitor(entry, audio.mediaStreamTrack);
    }
  });

  room.on(RoomEvent.TrackUnsubscribed, (track) => {
    if (track.kind === Track.Kind.Video && entry.videoTrack === track) {
      entry.videoTrack = null;
      notifyVideo(entry);
    }
    if (track.kind === Track.Kind.Audio && entry.audioTrack === track) {
      entry.audioTrack = null;
      if (entry.audioMonitor) {
        entry.audioMonitor.stop();
        entry.audioMonitor = null;
      }
      if (entry.audioEl) {
        try {
          entry.audioEl.remove();
        } catch {}
        entry.audioEl = null;
      }
      notifyAudioActivity(entry, 0, false);
    }
  });

  try {
    await room.connect(data.livekitUrl, data.livekitToken, {
      autoSubscribe: true,
    });
  } catch (err) {
    try {
      await room.disconnect();
    } catch {}
    throw err;
  }

  if (generation !== poolGeneration) {
    try {
      await room.disconnect();
    } catch {}
    throw new PanelLiveKitAbortedError();
  }

  await room.localParticipant.setMicrophoneEnabled(false);
  await room.localParticipant.setCameraEnabled(false);

  return room;
}

export async function ensurePanelRoom(investorId: string): Promise<Room> {
  const generation = poolGeneration;
  const entry = ensureEntry(investorId);

  if (entry.room?.state === "connected" && generation === poolGeneration) {
    return entry.room;
  }

  if (!entry.promise) {
    entry.promise = connectInvestorRoom(investorId, generation)
      .then((room) => {
        if (generation !== poolGeneration) {
          void room.disconnect().catch(() => {});
          throw new PanelLiveKitAbortedError();
        }
        entry.room = room;
        return room;
      })
      .catch((err) => {
        entry.promise = null;
        if (generation === poolGeneration) {
          entry.room = null;
        }
        throw err;
      });
  }

  return entry.promise;
}

export function subscribePanelVideo(
  investorId: string,
  listener: VideoListener
): () => void {
  const entry = ensureEntry(investorId);
  entry.videoListeners.add(listener);
  listener(entry.videoTrack);
  return () => {
    entry.videoListeners.delete(listener);
  };
}

export function subscribePanelAudioActivity(
  investorId: string,
  listener: AudioActivityListener
): () => void {
  const entry = ensureEntry(investorId);
  entry.audioActivityListeners.add(listener);
  return () => {
    entry.audioActivityListeners.delete(listener);
  };
}

/** Apply pool mute routing to the detached LiveKit <audio> element. */
function syncAudioElementOutput(entry: PoolEntry): void {
  if (!entry.audioEl) return;
  entry.audioEl.muted = entry.audioMuted;
  entry.audioEl.volume = entry.audioMuted ? 0 : 1;
  void entry.audioEl.play().catch(() => {});
}

/** Mute / unmute Bey audio for a given investor on the client side. */
export function setPanelAudioMuted(investorId: string, muted: boolean): void {
  const entry = ensureEntry(investorId);
  entry.audioMuted = muted;
  syncAudioElementOutput(entry);
}

/**
 * Call inside a user-gesture handler (click, keypress, tap). LiveKit requires
 * Room.startAudio() after interaction or remote tracks stay silent even when
 * video plays; we then re-apply per-investor mute routing.
 */
export function primePanelAudioPlayback(): void {
  void (async () => {
    for (const [, entry] of entries) {
      const room = entry.room;
      if (room?.state === "connected") {
        try {
          await room.startAudio();
        } catch {
          /* autoplay policy — another gesture may be needed */
        }
      }
      syncAudioElementOutput(entry);
    }
  })();
}

/** Publish a live MediaStreamTrack (mic) to the investor's Bey room. */
export async function publishMicToInvestor(
  investorId: string,
  micTrack: MediaStreamTrack
): Promise<void> {
  const room = await ensurePanelRoom(investorId);
  const { LocalAudioTrack, Track } = await import("livekit-client");
  const entry = ensureEntry(investorId);

  if (entry.micPublished) {
    await safeUnpublishLocalAudio(room, entry.micPublished);
    entry.micPublished = null;
  }

  const local = new LocalAudioTrack(micTrack);
  try {
    await room.localParticipant.publishTrack(local, {
      source: Track.Source.Microphone,
      name: `founder-mic-${investorId}`,
    });
  } catch (e) {
    try {
      await local.stop();
    } catch {
      /* noop */
    }
    throw e;
  }
  entry.micPublished = local;
}

/** Stop publishing mic to investor (call when push-to-talk ends or speaker switches). */
export async function unpublishMicFromInvestor(
  investorId: string
): Promise<void> {
  const entry = entries.get(investorId);
  if (!entry?.micPublished || !entry.room) return;
  try {
    await safeUnpublishLocalAudio(entry.room, entry.micPublished);
  } finally {
    entry.micPublished = null;
  }
}

/**
 * Publish a one-shot AudioBuffer (e.g. ElevenLabs TTS of typed text) to the
 * investor's Bey room. Resolves once playback finishes and track is unpublished.
 */
export async function publishAudioBufferToInvestor(
  investorId: string,
  audioBuffer: AudioBuffer,
  audioCtx: AudioContext
): Promise<void> {
  const room = await ensurePanelRoom(investorId);
  const { LocalAudioTrack, Track } = await import("livekit-client");
  const entry = ensureEntry(investorId);

  const dest = audioCtx.createMediaStreamDestination();
  const source = audioCtx.createBufferSource();
  source.buffer = audioBuffer;
  source.connect(dest);

  const mediaTrack = dest.stream.getAudioTracks()[0];
  if (!mediaTrack) {
    throw new Error("No audio track from MediaStreamDestination");
  }

  if (entry.micPublished) {
    await safeUnpublishLocalAudio(room, entry.micPublished);
    entry.micPublished = null;
  }

  const local = new LocalAudioTrack(mediaTrack);
  try {
    await room.localParticipant.publishTrack(local, {
      source: Track.Source.Microphone,
      name: `founder-tts-${investorId}-${Date.now()}`,
    });
  } catch (e) {
    try {
      source.disconnect();
    } catch {
      /* noop */
    }
    try {
      mediaTrack.stop();
    } catch {
      /* noop */
    }
    throw e;
  }
  entry.micPublished = local;

  // Make sure the response audio element is awake for Bey's reply.
  if (entry.audioEl && !entry.audioMuted) {
    void entry.audioEl.play().catch(() => {});
  }

  const ended = new Promise<void>((resolve) => {
    source.onended = () => resolve();
  });

  try {
    source.start(0);
  } catch (err) {
    await safeUnpublishLocalAudio(room, local);
    entry.micPublished = null;
    throw err;
  }

  await ended;

  // Tiny grace so the Bey worker can ingest the audio tail before we yank
  // the track. 120ms is enough in practice without blocking the UI.
  await new Promise((r) => setTimeout(r, 120));

  try {
    source.disconnect();
  } catch {}
  try {
    mediaTrack.stop();
  } catch {}
  await safeUnpublishLocalAudio(room, local);
  if (entry.micPublished === local) entry.micPublished = null;
}

/** Release everything when leaving the live pitch view. */
export async function releasePanelLiveKitRooms(): Promise<void> {
  poolGeneration++;
  const disconnects: Promise<void>[] = [];

  for (const [, entry] of entries) {
    entry.promise = null;
    entry.videoTrack = null;
    entry.audioTrack = null;
    if (entry.audioMonitor) {
      entry.audioMonitor.stop();
      entry.audioMonitor = null;
    }
    if (entry.audioEl) {
      try {
        entry.audioEl.remove();
      } catch {}
      entry.audioEl = null;
    }
    notifyVideo(entry);
    notifyAudioActivity(entry, 0, false);
    if (entry.room) {
      const room = entry.room;
      entry.room = null;
      disconnects.push(room.disconnect().catch(() => {}));
    }
  }

  entries.clear();
  await Promise.all(disconnects);
}
