/**
 * "Look" of the villa walk-through (360 Tour Builder → Look): light / colour adjustments the admin sets
 * for the whole tour or for one view (white circle) only. Saved in hotspots.json (`look`).
 * Nothing saved → the walk-through renders exactly as before.
 */

export const LOOK_KEYS = ["brightness", "shadows", "highlights", "contrast", "saturation", "warmth", "tint", "vignette"] as const;
export type LookKey = (typeof LOOK_KEYS)[number];

/** Each value is −100…100 (vignette 0…100); a missing value is 0. */
export type Look = Partial<Record<LookKey, number>>;

export type TourLook = {
  /** applies to every view */
  tour?: Look;
  /** camera id → the look of that view only (replaces the whole-tour look there) */
  views?: Record<string, Look>;
};

export const LOOK_SLIDERS: { group: string; key: LookKey; label: string; min: string; max: string }[] = [
  { group: "Light", key: "brightness", label: "Brightness", min: "Darker", max: "Brighter" },
  { group: "Light", key: "shadows", label: "Shadows", min: "Deeper", max: "Lifted" },
  { group: "Light", key: "highlights", label: "Highlights", min: "Softer", max: "Stronger" },
  { group: "Light", key: "contrast", label: "Contrast", min: "Flatter", max: "Punchier" },
  { group: "Colour", key: "saturation", label: "Saturation", min: "Muted", max: "Vivid" },
  { group: "Colour", key: "warmth", label: "Warmth", min: "Cooler", max: "Warmer" },
  { group: "Colour", key: "tint", label: "Tint", min: "Magenta", max: "Green" },
  { group: "Effect", key: "vignette", label: "Vignette", min: "None", max: "Dark edges" },
];

export const LOOK_PRESETS: { name: string; look: Look }[] = [
  { name: "Original", look: {} },
  { name: "Bright & airy", look: { brightness: 18, shadows: 25, highlights: -10, contrast: -8, saturation: -5, warmth: 4 } },
  { name: "Warm", look: { warmth: 35, saturation: 8, shadows: 6 } },
  { name: "Cool daylight", look: { warmth: -25, brightness: 8, highlights: 6, tint: 3 } },
  { name: "Crisp", look: { contrast: 25, saturation: 12, highlights: 10, shadows: -8 } },
  { name: "Soft", look: { contrast: -20, highlights: -18, shadows: 15, saturation: -8 } },
  { name: "Evening", look: { brightness: -15, warmth: 30, shadows: -12, saturation: -6, vignette: 35 } },
];

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** Keep only valid, non-zero values (data comes from the browser and from storage). */
export function cleanLook(raw: unknown): Look | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const out: Look = {};
  for (const k of LOOK_KEYS) {
    const v = o[k];
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    const n = Math.round(clamp(v, k === "vignette" ? 0 : -100, 100));
    if (n) out[k] = n;
  }
  return out;
}

export function cleanTourLook(raw: unknown): TourLook | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const tour = cleanLook(o.tour);
  const views: Record<string, Look> = {};
  if (o.views && typeof o.views === "object") {
    for (const [id, l] of Object.entries(o.views as Record<string, unknown>).slice(0, 500)) {
      const look = cleanLook(l);
      if (look) views[id.slice(0, 120)] = look;
    }
  }
  return { tour: tour ?? {}, views };
}

export const sameLook = (a: Look | undefined, b: Look | undefined) => LOOK_KEYS.every((k) => (a?.[k] ?? 0) === (b?.[k] ?? 0));

/** Nothing to change anywhere → the tour renders untouched. */
export const isNeutralTourLook = (t: TourLook | null | undefined) =>
  !t || (sameLook(t.tour, {}) && Object.keys(t.views ?? {}).length === 0);

/** The look one view uses: its own one, else the whole-tour one. */
export const lookFor = (t: TourLook | null | undefined, cameraId: string): Look => t?.views?.[cameraId] ?? t?.tour ?? {};
