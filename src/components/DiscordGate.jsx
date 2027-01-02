import { useState, useEffect, useRef, useCallback } from "react";
import {
  DISCORD_INVITE_URL,
  createDiscordAuthorizeUrl,
  isTrustedOAuthOrigin,
} from "../utils/discordAuth";

function DiscordMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export default function DiscordGate({
  checking,
  needsReauth,
  error,
  onVerify,
}) {
  const [opening, setOpening] = useState(false);
  const [localError, setLocalError] = useState(null);
  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const onMessage = async (event) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (
        event.data?.type === "DISCORD_VERIFY_SUCCESS" ||
        event.data?.type === "OAUTH_AUTH_SUCCESS"
      ) {
        stopPolling();
        popupRef.current = null;
        setOpening(false);
        setLocalError(null);
        await onVerify?.();
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setOpening(false);
        setLocalError(event.data?.error || "Discord verification failed.");
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      stopPolling();
    };
  }, [onVerify, stopPolling]);

  const handleReverifyOAuth = () => {
    setLocalError(null);
    setOpening(true);
    stopPolling();
    try {
      const url = createDiscordAuthorizeUrl("verify");
      const popup = window.open(
        url,
        "discord_verify_popup",
        "width=600,height=700",
      );
      if (!popup) {
        setOpening(false);
        setLocalError(
          "Popup was blocked by your browser. Allow popups for this site and try again.",
        );
        return;
      }
      popupRef.current = popup;
      pollTimerRef.current = setInterval(async () => {
        if (!popupRef.current || popupRef.current.closed) {
          stopPolling();
          popupRef.current = null;
          setOpening(false);
          await onVerify?.();
        }
      }, 500);
    } catch (err) {
      setLocalError(err?.message || "Could not open Discord verification.");
      setOpening(false);
    }
  };

  const displayError = localError || error;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        aspectRatio: "16 / 9",
        minHeight: 340,
        borderRadius: 16,
        background:
          "radial-gradient(circle at top, rgba(88, 101, 242, 0.2), rgba(10, 12, 18, 0.96) 65%)",
        border: "1px solid rgba(255, 255, 255, 0.12)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        textAlign: "center",
        boxShadow: "0 20px 60px rgba(0,0,0,0.65)",
      }}
    >
      <div
        style={{
          maxWidth: 480,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
        }}
      >
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 16,
            background: "rgba(88, 101, 242, 0.18)",
            border: "1px solid rgba(88, 101, 242, 0.45)",
            color: "#8ea1ff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <DiscordMark />
        </div>

        <h2
          style={{
            margin: 0,
            fontSize: 22,
            fontWeight: 700,
            color: "#ffffff",
            letterSpacing: 0.2,
          }}
        >
          {checking
            ? "Checking Discord Membership…"
            : needsReauth
              ? "Verify Your Discord Account"
              : "Join Our Discord Server to Watch"}
        </h2>

        <p
          style={{
            margin: 0,
            fontSize: 14,
            lineHeight: 1.55,
            color: "rgba(255, 255, 255, 0.76)",
          }}
        >
          {checking
            ? "Checking that your Discord account is currently inside the KinoDrift Discord server."
            : needsReauth
              ? "First join our Discord server, then tap Re-verify with Discord to confirm your membership and unlock watching."
              : "Discord sign-in users must be inside our Discord server before watching. Join the server below, then come back and tap Verify Membership."}
        </p>

        {displayError && (
          <div
            style={{
              width: "100%",
              fontSize: 12.5,
              lineHeight: 1.45,
              color: "#fca5a5",
              background: "rgba(239, 68, 68, 0.14)",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              borderRadius: 10,
              padding: "10px 14px",
            }}
          >
            {displayError}
          </div>
        )}

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 10,
            justifyContent: "center",
            marginTop: 6,
          }}
        >
          <a
            href={DISCORD_INVITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 9,
              padding: "12px 20px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.12)",
              background: "#5865F2",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 700,
              textDecoration: "none",
              cursor: "pointer",
            }}
          >
            <DiscordMark />
            Join Discord Server
          </a>

          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onVerify?.();
            }}
            disabled={checking || opening}
            className="btn btn-ghost"
            style={{
              padding: "12px 20px",
              borderRadius: 10,
              border: "1px solid rgba(255,255,255,0.22)",
              color: "#ffffff",
              fontSize: 14,
              fontWeight: 600,
              cursor: checking || opening ? "not-allowed" : "pointer",
            }}
          >
            {checking ? "Checking…" : "Verify Membership"}
          </button>

          {needsReauth && (
            <button
              type="button"
              onClick={handleReverifyOAuth}
              disabled={opening || checking}
              className="btn btn-ghost"
              style={{
                padding: "10px 16px",
                borderRadius: 10,
                border: "1px solid rgba(88, 101, 242, 0.45)",
                background: "rgba(88, 101, 242, 0.14)",
                color: "#c7d2fe",
                fontSize: 13.5,
                fontWeight: 600,
                cursor: opening || checking ? "not-allowed" : "pointer",
              }}
            >
              {opening ? "Opening Discord…" : "Re-verify with Discord"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
