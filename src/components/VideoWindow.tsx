"use client";

import { useEffect } from "react";
import { IconClose, IconVideo } from "@/components/Icons";

/** YouTube video of the project (button under the gallery in the side rail). */
const YOUTUBE_ID = "xeLZAC8ffPw";

/** Window over the maquette (same size as the gallery) with the project's video: src null/undefined = Ajyad's YouTube video,
 *  a URL = the video uploaded in the admin, "" = no video yet (a short message). Esc, the ✕ or a click outside closes it. */
export default function VideoWindow({ src, onClose }: { src?: string | null; onClose: () => void }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [onClose]);

  return (
    <div className="vidwin-back" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="vidwin" role="dialog" aria-modal="true" aria-label="فيديو المشروع" onPointerDown={(e) => e.stopPropagation()}>
        <button type="button" className="vidwin-close" onClick={onClose} aria-label="إغلاق">
          <IconClose size={18} />
        </button>
        {src === "" ? (
          // a new project whose video has not been uploaded in the admin yet
          <div className="vidwin-empty">
            <IconVideo size={34} />
            <span>سيتم إضافة فيديو المشروع قريبًا</span>
          </div>
        ) : src ? (
          // the video uploaded in the admin for this project
          <video src={src} title="فيديو المشروع" controls autoPlay playsInline />
        ) : (
          <iframe
            src={`https://www.youtube-nocookie.com/embed/${YOUTUBE_ID}?autoplay=1&rel=0&playsinline=1`}
            title="فيديو المشروع"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        )}
      </div>
    </div>
  );
}
