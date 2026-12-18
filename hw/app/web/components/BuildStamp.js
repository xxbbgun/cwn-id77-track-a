"use client";
import { useEffect, useState } from "react";

// STUDENT_TAG · AI_MODE · short commit · server UTC time (ticking) · GPU box instance id in GPU mode (Modal sandbox id)
export default function BuildStamp() {
  const [s, setS] = useState(null);
  const [now, setNow] = useState(null);

  useEffect(() => {
    let offset = 0;
    fetch("/api/stamp", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        offset = new Date(d.utc).getTime() - Date.now();
        setS(d);
        setNow(new Date(Date.now() + offset));
      })
      .catch(() => {});
    const t = setInterval(() => setNow(new Date(Date.now() + offset)), 1000);
    return () => clearInterval(t);
  }, []);

  const utc = now ? now.toISOString().replace("T", " ").slice(0, 19) + " UTC" : "…";
  return (
    <div className="build-stamp" data-testid="build-stamp">
      RoadCount · tag={s?.tag ?? "…"} · AI_MODE={s?.aiMode ?? "…"} · commit={s?.commit ?? "…"} · {utc}
      {s?.instanceId ? ` · instance=${s.instanceId}` : ""}
    </div>
  );
}
