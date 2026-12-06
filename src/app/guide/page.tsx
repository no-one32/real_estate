import type { Metadata } from "next";

/** The client guide video (on YouTube), played on the site: the link in the welcome email opens this page. */
const VIDEO_ID = "BB_SP2yCKdA";

export const metadata: Metadata = {
  title: "دليل استخدام بوابة العميل",
};

export default function GuidePage() {
  return (
    <main style={{ position: "fixed", inset: 0, background: "#0b1424", display: "flex", alignItems: "center", justifyContent: "center" }}>
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&modestbranding=1&playsinline=1`}
        title="دليل استخدام بوابة العميل"
        allow="autoplay; encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        style={{ width: "min(100vw, calc(100vh * 16 / 9))", aspectRatio: "16 / 9", border: 0 }}
      />
    </main>
  );
}
