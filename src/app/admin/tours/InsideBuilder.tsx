"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Visite360Engine, type TourData } from "@/viewer/Visite360Engine";
import { arabizeTour } from "@/components/Visite360Viewer";
import { floorHint, withRoomBar } from "@/lib/layama";
import { AiCamera, AiEye, AiPencil, AiSliders } from "../AdminIcons";
import LookAudioPanel from "./LookAudioPanel";

/** Where the walk-through files are: the built-in one (Villas Ajyad) or one imported in the admin. */
export type WalkthroughSource = { tourUrl: string; base: string; imageBase: string; imported: boolean };

type Props = {
  projectId: string;
  source: WalkthroughSource;
  /** imported walk-throughs: saves tour.json with the room names */
  onSaveTour?: (tour: TourData) => Promise<boolean>;
  saving: boolean;
};

/**
 * The villa walk-through: walk with the white circles, name the floors and the rooms (the tour's rooms bar)
 * and choose the view each room opens on.
 */
export default function InsideBuilder({ projectId, source, onSaveTour, saving }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Visite360Engine | null>(null);
  const [tour, setTour] = useState<TourData | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [here, setHere] = useState("");

  // imported walk-throughs: the admin names the points (المجلس، المطبخ…); named ones make the rooms bar
  const [names, setNames] = useState<Record<string, string>>({});
  const [namesDirty, setNamesDirty] = useState(false);
  const [floorNames, setFloorNames] = useState<Record<string, string>>({});
  // imported walk-throughs: the name written on each white circle — typed by the admin, separate from the room name
  const [circleNames, setCircleNames] = useState<Record<string, string>>({});
  const [editingCircle, setEditingCircle] = useState(false);
  // imported walk-throughs: the points the admin made rooms (with "+ Add room"), in the order added
  const [added, setAdded] = useState<string[]>([]);
  // the view each room opens on (where the admin was looking when adding it / "Use this view")
  const [looks, setLooks] = useState<Record<string, [number, number, number]>>({});
  // Customize panel: light / colour look and an audio per white circle
  const [customize, setCustomize] = useState(false);

  // the walk-through, same files as the public tour
  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    let disposed = false;
    let engine: Visite360Engine | null = null;
    (async () => {
      try {
        const res = await fetch(source.tourUrl, { cache: "no-store" });
        if (!res.ok) throw new Error(`tour.json ${res.status}`);
        const raw = (await res.json()) as TourData;
        const data = source.imported ? raw : arabizeTour(raw);
        if (disposed) return;
        if (!source.imported) data.startCamera = "10000";
        setNames(Object.fromEntries(raw.cameras.map((c) => [c.n, c.lb ?? ""])));
        // a circle shows only the name typed for it — never the room name
        if (source.imported) {
          // saved before circles had their own names: Save is on so the room names come off the circles
          if (data.cameras.some((c) => c.rl === undefined && c.lb?.trim())) setNamesDirty(true);
          data.cameras = data.cameras.map((c) => ({ ...c, rl: c.rl ?? "" }));
        }
        setCircleNames(Object.fromEntries(raw.cameras.map((c) => [c.n, c.rl ?? ""])));
        setAdded(raw.cameras.filter((c) => c.lb?.trim()).map((c) => c.n));
        data.hotspots = [];
        setTour(data);
        setHere(data.startCamera ?? data.cameras[0]?.n ?? "");
        engine = new Visite360Engine({
          canvas,
          overlay: host,
          baseUrl: source.base,
          imageBaseUrl: source.imageBase,
          tour: data,
          onArrive: (id) => !disposed && setHere(id),
          onFirstFrame: () => !disposed && setLoaded(true),
          onError: (m) => !disposed && setError(m),
        });
        engineRef.current = engine;
        await engine.start();
      } catch (e) {
        if (!disposed) setError(e instanceof Error ? e.message : "Could not load the walk-through");
      }
    })();
    return () => {
      disposed = true;
      engineRef.current = null;
      engine?.dispose();
    };
    // the engine is built once; later edits go through setHotspots
  }, []); // eslint-disable-line react-hooks/exhaustive-deps


  const cams = useMemo(() => new Map((tour?.cameras ?? []).map((c) => [c.n, c])), [tour]);
  const pointNo = useMemo(() => new Map((tour?.cameras ?? []).map((c, i) => [c.n, i + 1])), [tour]);
  const roomName = (id?: string) => {
    if (!id) return "—";
    const n = source.imported ? names[id]?.trim() : cams.get(id)?.lb;
    return n || `Point ${pointNo.get(id) ?? id}`;
  };
  // the rooms of each floor: built-in → its rooms list; imported → the points the admin added as rooms
  const floorPoints = (f: { id: string; rooms: string[] }) => (source.imported ? added.filter((id) => cams.get(id)?.floor === f.id) : f.rooms);
  const keepView = (id: string) => {
    const look = engineRef.current?.currentLook();
    if (!look) return;
    engineRef.current?.setView(id, look);
    setLooks((all) => ({ ...all, [id]: look }));
    setNamesDirty(true);
  };
  // 📷 on a room: its best view is what you see now — even from another spot (the room moves there,
  // with its name and the hotspots that lead to it)
  const takeViewFor = (id: string) => {
    if (!here) return;
    if (here !== id) {
      if (added.includes(here)) return;
      setAdded((all) => all.map((x) => (x === id ? here : x)));
      setNames((all) => ({ ...all, [here]: all[id] ?? "", [id]: "" }));
      setLooks((all) => {
        const next = { ...all };
        delete next[id];
        return next;
      });
    }
    keepView(here);
  };
  // "+" next to a floor: the room is where you stand (with the view you see);
  // on another floor → jump to a free spot of that floor and add it there
  const addRoom = (floorId: string) => {
    let id = here;
    if (!id) return;
    if (cams.get(id)?.floor === floorId) {
      if (!added.includes(id)) {
        setAdded((all) => [...all, id]);
        keepView(id);
      }
    } else {
      const spots = (tour?.cameras ?? []).filter((c) => c.floor === floorId).map((c) => c.n);
      id = spots.find((x) => !added.includes(x)) ?? spots[0];
      if (!id) return;
      engineRef.current?.teleportTo(id);
      if (!added.includes(id)) setAdded((all) => [...all, id]);
      setNamesDirty(true);
    }
    setTimeout(() => hostRef.current?.closest(".axa-builder")?.querySelector<HTMLInputElement>(`input[data-room="${id}"]`)?.focus(), 0);
  };
  const removeRoom = (id: string) => {
    setAdded((all) => all.filter((x) => x !== id));
    setNames((all) => ({ ...all, [id]: "" }));
    setNamesDirty(true);
  };

  return (
    <div className={`axa-builder${customize ? " with-look" : ""}`}>
      {/* rooms */}
      <aside className="axa-builder-scenes">
        <h3 className="axa-builder-h">Rooms</h3>
        {source.imported && <p className="muted axa-room-tip">Stand in the room, face the view, click <b>+</b>. Found a better view? Click 📷 on the room.</p>}
        <ul className="axa-room-list">
          {(tour?.floors ?? []).map((f, fi) => (
            <li key={f.id}>
              {source.imported ? (
                <div className="axa-floor-row">
                <input
                  className="axa-floor-name"
                  dir="auto"
                  size={Math.max(12, (floorNames[f.id] ?? f.label).length + 1)}
                  value={floorNames[f.id] ?? f.label}
                  placeholder={`Name this floor (${floorHint(fi)})`}
                  title="The floor button shows in the tour once it has a name and a room"
                  maxLength={30}
                  aria-label="Floor name"
                  onChange={(e) => {
                    setFloorNames((all) => ({ ...all, [f.id]: e.target.value }));
                    setNamesDirty(true);
                  }}
                />
                <button type="button" className="axa-floor-add" title="Add a room on this floor" aria-label="Add a room on this floor" disabled={!loaded} onClick={() => addRoom(f.id)}>+</button>
                </div>
              ) : (
                <small>{f.label}</small>
              )}
              {floorPoints(f).map((id) =>
                source.imported ? (
                  <div key={id} className={`axa-room-edit${id === here ? " on" : ""}`}>
                    <button type="button" title="Go there" onClick={() => engineRef.current?.teleportTo(id)}>{pointNo.get(id)}</button>
                    <input
                      dir="auto"
                      data-room={id}
                      value={names[id] ?? ""}
                      maxLength={40}
                      placeholder="Name this room…"
                      onFocus={() => id !== here && engineRef.current?.teleportTo(id)}
                      onChange={(e) => {
                        setNames((all) => ({ ...all, [id]: e.target.value }));
                        setNamesDirty(true);
                      }}
                    />
                    <button type="button" className="axa-room-view" title={id !== here && added.includes(here) ? "You are standing in another room" : "Use the view you see now for this room"} aria-label="Use this view" disabled={!loaded || (id !== here && added.includes(here))} onClick={() => takeViewFor(id)}><AiCamera size={15} /></button>
                    <button type="button" className="axa-room-del" title="Remove this room" aria-label="Remove this room" onClick={() => removeRoom(id)}>−</button>
                  </div>
                ) : (
                  <button key={id} type="button" className={id === here ? "on" : ""} onClick={() => engineRef.current?.teleportTo(id)}>
                    {roomName(id)}
                  </button>
                ),
              )}
            </li>
          ))}
        </ul>
        {!tour && !error && <p className="muted">Loading the villa…</p>}
      </aside>

      {/* walk-through */}
      <section className="axa-builder-view">
        <div className="visite360 axa-inside-view" ref={hostRef}>
          <canvas ref={canvasRef} className="visite360-canvas" />
          {!loaded && !error && (
            <div className="visite360-loading">
              <span className="visite360-spinner" />
              <span>Loading the walk-through…</span>
            </div>
          )}
          {error && <div className="visite360-error">{error}</div>}
        </div>
        <div className="axa-inside-bar">
          <span className="axa-editor-hint">{`You are in: ${roomName(here)} · click a white circle to walk, drag to look`}</span>
          {source.imported && here && (editingCircle ? (
            <input
              className="axa-circle-name"
              dir="auto"
              autoFocus
              value={circleNames[here] ?? ""}
              maxLength={40}
              placeholder="Name of this white circle…"
              aria-label="Name of this white circle"
              onChange={(e) => {
                const v = e.target.value;
                setCircleNames((all) => ({ ...all, [here]: v }));
                engineRef.current?.setCircleLabel(here, v);
                setNamesDirty(true);
              }}
              onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && setEditingCircle(false)}
              onBlur={() => setEditingCircle(false)}
            />
          ) : (
            <button
              type="button"
              className="axa-circle-btn"
              title="Name the white circle where you stand (seen from the other circles)"
              onClick={() => setEditingCircle(true)}
            >
              <AiPencil size={15} />
              <span dir="auto">{circleNames[here]?.trim() || "Name this circle"}</span>
            </button>
          ))}
          <button type="button" className={`btn ghost${customize ? " on" : ""}`} aria-pressed={customize} onClick={() => setCustomize((v) => !v)}>
            <AiSliders size={16} />Look & audio
          </button>
          <a className="btn ghost" href={`/admin/tours/preview?id=${projectId}`} target="_blank" rel="noreferrer"><AiEye size={16} />Preview</a>
          <button
            type="button"
            className="btn"
            disabled={saving || !namesDirty || !onSaveTour}
            onClick={() =>
              void (async () => {
                if (namesDirty && tour && onSaveTour) {
                  const named = withRoomBar({
                    ...tour,
                    // an emptied name hides the floor's button in the tour
                    floors: tour.floors.map((f) => ({ ...f, label: floorNames[f.id] !== undefined ? floorNames[f.id].trim() : f.label })),
                    cameras: tour.cameras.map((c) => {
                      const lb = names[c.n]?.trim() || undefined;
                      // "" keeps the circle blank instead of falling back to the room name
                      const rl = circleNames[c.n]?.trim() ?? "";
                      return { ...c, lb, rl, ...(looks[c.n] ? { l: looks[c.n] } : {}) };
                    }),
                  });
                  if (!(await onSaveTour(named))) return;
                  setNamesDirty(false);
                }
              })()
            }
          >
            {saving ? "Saving…" : namesDirty ? "Save" : "Saved"}
          </button>
        </div>
      </section>

      <LookAudioPanel
        projectId={projectId}
        engine={() => engineRef.current}
        loaded={loaded}
        here={here}
        pointName={roomName}
        onGo={(id) => engineRef.current?.teleportTo(id)}
        open={customize}
        onClose={() => setCustomize(false)}
      />
    </div>
  );
}
