import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

/** Google hosts a short Maps link may lead to. Nothing else is fetched. */
const SHORT = /^(maps\.app\.goo\.gl|goo\.gl)$/i;
const GOOGLE = /^(www\.)?google\.[a-z.]{2,6}$|^maps\.google\.[a-z.]{2,6}$|^consent\.google\.[a-z.]{2,6}$/i;

/** GET ?url=<short Google Maps link> → { url: the full link (with the coordinates in it) }. Admin only. */
export async function GET(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;
  let next: URL;
  try {
    next = new URL(new URL(req.url).searchParams.get("url") || "");
  } catch {
    return NextResponse.json({ error: "Not a link" }, { status: 400 });
  }
  if (next.protocol !== "https:" || !SHORT.test(next.hostname)) {
    return NextResponse.json({ error: "Only Google Maps share links" }, { status: 400 });
  }
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(next, { redirect: "manual", signal: AbortSignal.timeout(5000) }).catch(() => null);
    const to = res?.headers.get("location");
    if (!to) break;
    const url = new URL(to, next);
    if (url.protocol !== "https:" || !(SHORT.test(url.hostname) || GOOGLE.test(url.hostname))) break;
    // consent pages carry the real link in ?continue=
    let cont: URL | null = null;
    try {
      cont = url.searchParams.get("continue") ? new URL(url.searchParams.get("continue")!) : null;
    } catch {
      cont = null;
    }
    next = cont && cont.protocol === "https:" && GOOGLE.test(cont.hostname) ? cont : url;
    if (/[@!]3?d?-?\d{1,2}\.\d+/.test(next.href) || !SHORT.test(next.hostname)) break;
  }
  return NextResponse.json({ url: SHORT.test(next.hostname) ? null : next.href });
}
