"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Visite360Viewer from "@/components/Visite360Viewer";
import { COMPLEX } from "@/lib/complex";
import { insideForEngine, type TourHotspots } from "@/lib/hotspots";

type State =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | {
      kind: "ready";
      slug: string;
      name: string;
      base: string | null;
      hotspots: ReturnType<typeof insideForEngine> | null;
      look: TourHotspots["look"];
      audio: TourHotspots["audio"];
    };

/**
 * Admin preview: only the 360 walk-through of one project, full screen, in its own tab
 * (same viewer and same settings as the public tour, without the rest of the maquette).
 * Opened from the 360 Tour Builder's "Preview" button: /admin/tours/preview?id=<complexId>
 */
function Preview() {
  const id = useSearchParams().get("id") || "";
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    if (!id) {
      setState({ kind: "error", message: "No project chosen." });
      return;
    }
    let alive = true;
    void (async () => {
      try {
        const [overview, walk, spots] = await Promise.all([
          fetch("/api/admin/overview").then((r) => r.json()),
          fetch(`/api/admin/walkthrough?complexId=${id}`).then((r) => r.json()),
          fetch(`/api/admin/hotspots?complexId=${id}`).then((r) => r.json()),
        ]);
        const portal = (overview.portals ?? []).find((p: { id: string }) => p.id === id) as { slug: string; name: string } | undefined;
        if (!portal) throw new Error("Project not found.");
        const saved = spots.hotspots as TourHotspots | undefined;
        const inside = saved?.inside;
        if (!alive) return;
        const base: string | null = walk.base || null;
        setState({ kind: "ready", slug: portal.slug, name: portal.name, base, hotspots: inside ? insideForEngine(inside) : null, look: saved?.look, audio: saved?.audio });
        document.title = `${portal.name} · 360° preview`;
      } catch (e) {
        if (alive) setState({ kind: "error", message: e instanceof Error ? e.message : "Could not load the tour." });
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  if (state.kind === "loading") return <p style={msgStyle}>Loading the 360 tour…</p>;
  if (state.kind === "error") return <p style={msgStyle}>{state.message}</p>;

  return (
    <Visite360Viewer
      startId={state.base ? undefined : "10000"}
      hotspots={state.hotspots}
      base={state.base}
      bare={!state.base && state.slug !== COMPLEX.slug}
      look={state.look}
      audio={state.audio}
    />
  );
}

const msgStyle: React.CSSProperties = { color: "#cbd5e1", fontFamily: "system-ui, sans-serif", textAlign: "center", marginTop: "40vh" };

export default function TourPreviewPage() {
  return (
    <main style={{ position: "fixed", inset: 0, background: "#0b1220" }}>
      <Suspense fallback={<p style={msgStyle}>Loading…</p>}>
        <Preview />
      </Suspense>
    </main>
  );
}
