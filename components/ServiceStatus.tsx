"use client";

import { useEffect, useState } from "react";

type Status = {
  groq: boolean;
  elevenlabs: boolean;
  beyondPresence: boolean;
};

export function ServiceStatus() {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    fetch("/api/status", { cache: "no-store" })
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus(null));
  }, []);

  if (!status) return null;

  const items = [
    { label: "Groq", on: status.groq },
    { label: "Voice", on: status.elevenlabs },
    { label: "Avatar", on: status.beyondPresence },
  ];

  return (
    <div className="flex flex-wrap gap-2">
      {items.map((item) => (
        <span
          key={item.label}
          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide ${
            item.on
              ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
              : "border-amber-500/30 bg-amber-500/10 text-amber-300"
          }`}
        >
          {item.label}: {item.on ? "live" : "mock"}
        </span>
      ))}
    </div>
  );
}
