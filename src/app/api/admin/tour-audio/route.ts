import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { createServiceSupabase } from "@/lib/supabase/service";
import { newId } from "@/lib/hotspots";

const EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
};

/**
 * POST { complexId, cameraId, type } → a signed upload for one white circle's audio:
 * { objectPath, token, url } (url = where the tour plays it from once uploaded).
 * The circle → audio link itself is saved in hotspots.json ({ audio }) by the builder.
 */
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  const sb = createServiceSupabase();
  if (!sb) return NextResponse.json({ error: "Storage is not configured" }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { complexId?: string; cameraId?: string; type?: string };
  const ext = EXT[String(body.type || "").toLowerCase()];
  if (!ext) return NextResponse.json({ error: "Choose an audio file (MP3, M4A, WAV, OGG)" }, { status: 400 });
  const { data } = await sb.from("complexes").select("slug").eq("id", String(body.complexId || "")).maybeSingle();
  const slug = data?.slug as string | undefined;
  if (!slug) return NextResponse.json({ error: "Project not found" }, { status: 404 });
  const cam = String(body.cameraId || "").replace(/[^\w-]/g, "").slice(0, 60) || "point";
  const objectPath = `${slug}/config/audio/${cam}-${newId()}.${ext}`;
  const { data: up, error } = await sb.storage.from("media").createSignedUploadUrl(objectPath);
  if (error || !up) return NextResponse.json({ error: error?.message || "Could not start upload" }, { status: 500 });
  return NextResponse.json({ objectPath, token: up.token, url: sb.storage.from("media").getPublicUrl(objectPath).data.publicUrl });
}
