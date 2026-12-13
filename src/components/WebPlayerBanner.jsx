import { useState } from "react";
import { isElectron } from "../utils/storage";

function isInNestedFrame() {
  if (typeof window === "undefined") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export default function WebPlayerBanner({ playerUrl }) {
  const [dismissed, setDismissed] = useState(false);

  if (isElectron || dismissed || !isInNestedFrame()) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: 12,
        right: 12,
        bottom: 12,
        zIndex: 25,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        flexWrap: "wrap",
        padding: "10px 14px",
        borderRadius: 10,
        background: "rgba(15, 15, 20, 0.92)",
        border: "1px solid rgba(255, 255, 255, 0.14)",
        backdropFilter: "blur(10px)",
        color: "#e8e8ee",
        fontSize: 12,
        lineHeight: 1.4,
        boxShadow: "0 8px 24px rgba(0, 0, 0, 0.55)",
      }}
    >
      <span style={{ flex: "1 1 240px" }}>
        Preview mode runs inside a sandboxed frame, which some players block.
        Open this app in a full browser tab (or host on Vercel) for unrestricted
        playback.
      </span>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <a
          href={typeof window !== "undefined" ? window.location.href : "#"}
          target="_blank"
          rel="noopener noreferrer"
          style={{
            padding: "5px 11px",
            borderRadius: 6,
            background: "var(--red, #e50914)",
            color: "#fff",
            fontWeight: 600,
            textDecoration: "none",
            whiteSpace: "nowrap",
          }}
        >
          Open App in New Tab
        </a>
        {playerUrl && playerUrl !== "about:blank" && (
          <a
            href={playerUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              padding: "5px 11px",
              borderRadius: 6,
              background: "rgba(255,255,255,0.1)",
              border: "1px solid rgba(255,255,255,0.18)",
              color: "#fff",
              fontWeight: 500,
              textDecoration: "none",
              whiteSpace: "nowrap",
            }}
          >
            Open Player
          </a>
        )}
        <button
          onClick={() => setDismissed(true)}
          aria-label="Dismiss notice"
          style={{
            background: "transparent",
            border: "none",
            color: "rgba(255,255,255,0.65)",
            fontSize: 16,
            cursor: "pointer",
            padding: "0 4px",
            lineHeight: 1,
          }}
        >
          ×
        </button>
      </div>
    </div>
  );
}
