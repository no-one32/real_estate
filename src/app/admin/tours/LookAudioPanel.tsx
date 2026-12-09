"use client";

import { useEffect, useRef, useState } from "react";
import type { Visite360Engine } from "@/viewer/Visite360Engine";
import { createBrowserSupabase } from "@/lib/supabase/browser";
import type { TourHotspots } from "@/lib/hotspots";
import { isNeutralTourLook, LOOK_PRESETS, LOOK_SLIDERS, lookFor, sameLook, type Look, type LookKey, type TourLook } from "@/lib/tour-look";
import { AiTrash, AiUpload } from "../AdminIcons";

type Props = {
  projectId: string;
  engine: () => Visite360Engine | null;
  /** the walk-through is on screen (the engine can take the look) */
  loaded: boolean;
  /** camera id of the white circle the admin stands on */
  here: string;
  pointName: (id: string) => string;
  onGo: (id: string) => void;
  /** shown; closed, it stays mounted so the saved look still shows and unsaved edits are kept */
  open: boolean;
  onClose: () => void;
};

/**
 * 360 Tour Builder → Customize: the walk-through's light / colour (whole tour or this view only)
 * and an audio clip per white circle (played when a visitor arrives there).
 * Saved in the project's hotspots.json ({ look, audio }); nothing saved → the tour is unchanged.
 */
export default function LookAudioPanel({ projectId, engine, loaded, here, pointName, onGo, open, onClose }: Props) {
  const [tab, setTab] = useState<"look" | "audio">("look");
  const [scope, setScope] = useState<"tour" | "view">("tour");
  const [look, setLook] = useState<TourLook>({ tour: {}, views: {} });
  const [audio, setAudio] = useState<Record<string, string>>({});
  const [ready, setReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const player = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState("");

  useEffect(() => {
    let alive = true;
    void fetch(`/api/admin/hotspots?complexId=${projectId}`)
      .then((r) => r.json())
      .then((j) => {
        if (!alive) return;
        const h = j.hotspots as TourHotspots | undefined;
        setLook({ tour: h?.look?.tour ?? {}, views: h?.look?.views ?? {} });
        setAudio(h?.audio ?? {});
        setReady(true);
      })
      .catch(() => alive && setErr("Could not load the saved look and audio"));
    return () => {
      alive = false;
    };
  }, [projectId]);

  // live: every change shows in the walk-through at once
  useEffect(() => {
    if (ready && loaded) engine()?.setLook(isNeutralTourLook(look) ? null : look);
  }, [look, ready, loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => player.current?.pause(), []);

  const ownView = !!here && !!look.views?.[here];
  const shown: Look = scope === "view" ? lookFor(look, here) : look.tour ?? {};

  const change = (next: Look) => {
    setDirty(true);
    setMsg("");
    if (scope === "tour") setLook((l) => ({ ...l, tour: next }));
    else if (here) setLook((l) => ({ ...l, views: { ...l.views, [here]: next } }));
  };
  const resetView = () => {
    if (!here) return;
    setLook((l) => {
      const views = { ...l.views };
      delete views[here];
      return { ...l, views };
    });
    setDirty(true);
  };

  const stop = () => {
    player.current?.pause();
    player.current = null;
    setPlaying("");
  };
  const play = (id: string) => {
    stop();
    const url = audio[id];
    if (!url) return;
    const a = new Audio(url);
    a.onended = () => setPlaying("");
    player.current = a;
    setPlaying(id);
    void a.play().catch(() => setPlaying(""));
  };

  const upload = async (file: File) => {
    if (!here) return;
    if (file.size > 15 * 1024 * 1024) return setErr("The audio file is too large (15 MB max)");
    setErr("");
    setMsg("");
    setUploading(true);
    try {
      const res = await fetch("/api/admin/tour-audio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ complexId: projectId, cameraId: here, type: file.type }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || "Could not upload the audio");
      const sb = createBrowserSupabase();
      if (!sb) throw new Error("Storage is not configured");
      const { error } = await sb.storage.from("media").uploadToSignedUrl(j.objectPath, j.token, file, { contentType: file.type });
      if (error) throw new Error(error.message);
      stop();
      setAudio((all) => ({ ...all, [here]: j.url }));
      setDirty(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not upload the audio");
    } finally {
      setUploading(false);
    }
  };
  const removeAudio = (id: string) => {
    if (playing === id) stop();
    setAudio((all) => {
      const next = { ...all };
      delete next[id];
      return next;
    });
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    setErr("");
    const res = await fetch("/api/admin/hotspots", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ complexId: projectId, look: isNeutralTourLook(look) ? null : look, audio }),
    });
    setSaving(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error || "Could not save");
      return;
    }
    setDirty(false);
    setMsg("Saved. The tour shows it now.");
  };

  const withAudio = Object.keys(audio);
  let lastGroup = "";

  return (
    <aside className="axa-builder-look" hidden={!open}>
      <header className="axa-look-head">
        <h3 className="axa-builder-h">Customize tour</h3>
        <button type="button" className="axa-look-close" aria-label="Close" onClick={onClose}>×</button>
      </header>
      <div className="axa-look-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === "look"} className={tab === "look" ? "on" : ""} onClick={() => setTab("look")}>Look</button>
        <button type="button" role="tab" aria-selected={tab === "audio"} className={tab === "audio" ? "on" : ""} onClick={() => setTab("audio")}>Audio</button>
      </div>

      <div className="axa-look-body">
        {!ready && !err && <p className="muted">Loading…</p>}
        {ready && tab === "look" && (
          <>
            <small className="axa-look-label">Apply to</small>
            <div className="axa-look-seg">
              <button type="button" className={scope === "tour" ? "on" : ""} onClick={() => setScope("tour")}>Whole tour</button>
              <button type="button" className={scope === "view" ? "on" : ""} disabled={!here} onClick={() => setScope("view")}>This view only</button>
            </div>
            <p className="axa-look-note">
              {scope === "tour"
                ? ownView
                  ? "Every view of the tour. This view has its own look, so changes here don't show on it."
                  : "Every view of the tour."
                : `Only ${pointName(here)}. ${ownView ? "" : "It starts from the whole-tour look."}`}
            </p>
            {scope === "view" && ownView && (
              <button type="button" className="axa-look-link" onClick={resetView}>Use the whole-tour look for this view</button>
            )}

            <small className="axa-look-label">Presets</small>
            <div className="axa-look-presets">
              {LOOK_PRESETS.map((p) => (
                <button key={p.name} type="button" className={sameLook(shown, p.look) ? "on" : ""} onClick={() => change({ ...p.look })}>
                  {p.name}
                </button>
              ))}
            </div>

            {LOOK_SLIDERS.map((s) => {
              const head = s.group !== lastGroup ? <small className="axa-look-label">{s.group}</small> : null;
              lastGroup = s.group;
              const v = shown[s.key] ?? 0;
              return (
                <div key={s.key}>
                  {head}
                  <label className="axa-look-slider">
                    <span>
                      <b>{s.label}</b>
                      <em>{v}</em>
                    </span>
                    <input
                      type="range"
                      min={s.key === "vignette" ? 0 : -100}
                      max={100}
                      value={v}
                      onChange={(e) => change({ ...shown, [s.key as LookKey]: Number(e.target.value) })}
                      onDoubleClick={() => change({ ...shown, [s.key as LookKey]: 0 })}
                    />
                    <span className="axa-look-ends">
                      <small>{s.min}</small>
                      <small>{s.max}</small>
                    </span>
                  </label>
                </div>
              );
            })}
          </>
        )}

        {ready && tab === "audio" && (
          <>
            <p className="axa-look-note">Visitors hear the audio when they arrive at this white circle (e.g. “This is the living room”).</p>
            <small className="axa-look-label">This circle · {here ? pointName(here) : "—"}</small>
            {here && audio[here] ? (
              <div className="axa-audio-row">
                <button type="button" className="btn ghost" onClick={() => (playing === here ? stop() : play(here))}>{playing === here ? "■ Stop" : "▶ Play"}</button>
                <label className={`btn ghost axa-audio-pick${uploading ? " busy" : ""}`}>
                  {uploading ? "Uploading…" : "Replace"}
                  <input type="file" accept="audio/*" hidden disabled={uploading} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
                </label>
                <button type="button" className="axa-audio-del" title="Remove the audio" aria-label="Remove the audio" onClick={() => removeAudio(here)}><AiTrash size={16} /></button>
              </div>
            ) : (
              <label className={`axa-drop${uploading ? " busy" : ""}`}>
                <AiUpload size={20} />
                <b>{uploading ? "Uploading…" : "Add audio"}</b>
                <small>MP3, M4A, WAV or OGG · 15 MB max</small>
                <input type="file" accept="audio/*" hidden disabled={uploading || !here} onChange={(e) => e.target.files?.[0] && void upload(e.target.files[0])} />
              </label>
            )}

            {withAudio.length > 0 && (
              <>
                <small className="axa-look-label">Circles with audio</small>
                <ul className="axa-audio-list">
                  {withAudio.map((id) => (
                    <li key={id} className={id === here ? "on" : ""}>
                      <button type="button" className="axa-audio-go" title="Go there" onClick={() => onGo(id)}>{pointName(id)}</button>
                      <button type="button" className="axa-audio-play" aria-label={playing === id ? "Stop" : "Play"} onClick={() => (playing === id ? stop() : play(id))}>{playing === id ? "■" : "▶"}</button>
                      <button type="button" className="axa-audio-del" aria-label="Remove the audio" onClick={() => removeAudio(id)}><AiTrash size={15} /></button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </div>

      <footer className="axa-look-foot">
        {err && <p className="err">{err}</p>}
        {msg && !dirty && <p className="ok">{msg}</p>}
        <button type="button" className="btn" disabled={!ready || saving || !dirty} onClick={() => void save()}>
          {saving ? "Saving…" : dirty ? "Save now" : "Saved"}
        </button>
      </footer>
    </aside>
  );
}
