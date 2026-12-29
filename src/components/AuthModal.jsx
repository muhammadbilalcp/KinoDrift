import { useState, useEffect, useRef, useCallback } from "react";
import { CloseIcon, KinoDriftLogo } from "./Icons";
import {
  signInWithGoogle,
  signUpWithEmail,
  signInWithEmail,
  resetPassword,
  logOut,
  formatAuthError,
} from "../utils/firebase";
import {
  createDiscordAuthorizeUrl,
  fetchDiscordSession,
  isTrustedOAuthOrigin,
  logoutDiscordSession,
} from "../utils/discordAuth";

function GoogleGIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 5.04c1.62 0 3.07.56 4.21 1.64l3.15-3.15C17.45 1.69 14.97.6 12 .6 7.31.6 3.25 3.29 1.28 7.21l3.66 2.84C5.8 7.45 8.65 5.04 12 5.04z"
      />
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.95 3.71-8.7z"
      />
      <path
        fill="#FBBC05"
        d="M4.94 14.55a7.17 7.17 0 0 1 0-4.5L1.28 7.21a11.4 11.4 0 0 0 0 10.18l3.66-2.84z"
      />
      <path
        fill="#34A853"
        d="M12 23.4c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.35 0-6.2-2.26-7.06-5.22l-3.66 2.84C3.25 20.31 7.31 23.4 12 23.4z"
      />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
      <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028 14.09 14.09 0 0 0 1.226-1.994.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
    </svg>
  );
}

export default function AuthModal({
  user,
  onClose,
  onAuthSuccess,
  onSignOut,
  required = false,
  initialError = null,
  onOpenOfficial,
}) {
  const [mode, setMode] = useState("signup"); // default to Sign Up for new visitors
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(initialError);
  const [notice, setNotice] = useState(null);
  const popupRef = useRef(null);
  const pollTimerRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (initialError) setError(initialError);
  }, [initialError]);

  useEffect(() => {
    const onMessage = async (event) => {
      if (!isTrustedOAuthOrigin(event.origin)) return;
      if (!popupRef.current || event.source !== popupRef.current) return;

      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        stopPolling();
        popupRef.current = null;
        try {
          const discordUser = await fetchDiscordSession();
          if (discordUser) {
            onAuthSuccess?.(discordUser);
            onClose?.();
          } else {
            setError("Discord session could not be verified. Please try again.");
          }
        } catch (err) {
          setError(err?.message || "Discord sign-in failed. Please try again.");
        } finally {
          setLoading(false);
        }
      } else if (event.data?.type === "OAUTH_AUTH_ERROR") {
        stopPolling();
        popupRef.current = null;
        setLoading(false);
        setError(
          event.data?.error || "Discord sign-in failed. Please try again.",
        );
      }
    };

    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("message", onMessage);
      stopPolling();
    };
  }, [onAuthSuccess, onClose, stopPolling]);

  useEffect(() => {
    if (required) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, required]);

  const handleGoogle = async () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const signedInUser = await signInWithGoogle();
      if (signedInUser) {
        onAuthSuccess?.(signedInUser);
        onClose?.();
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleDiscord = () => {
    setError(null);
    setNotice(null);
    setLoading(true);
    stopPolling();
    try {
      const url = createDiscordAuthorizeUrl();
      const popup = window.open(url, "oauth_popup", "width=600,height=700");
      if (!popup) {
        setLoading(false);
        setError(
          "Popup was blocked by your browser. Please allow popups for this site and try again.",
        );
        return;
      }
      popupRef.current = popup;
      pollTimerRef.current = setInterval(async () => {
        if (!popupRef.current || popupRef.current.closed) {
          stopPolling();
          popupRef.current = null;
          setLoading(false);
          const discordUser = await fetchDiscordSession();
          if (discordUser) {
            onAuthSuccess?.(discordUser);
            onClose?.();
          }
        }
      }, 500);
    } catch (err) {
      setError(err?.message || "Could not start Discord sign-in.");
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError("Please enter your email address.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "reset") {
        await resetPassword(trimmedEmail);
        setNotice("Password reset link sent! Check your email inbox.");
      } else if (mode === "signup") {
        if (password.length < 6) {
          setError("Password must be at least 6 characters.");
          setLoading(false);
          return;
        }
        const createdUser = await signUpWithEmail(
          trimmedEmail,
          password,
          displayName,
        );
        onAuthSuccess?.(createdUser);
        onClose?.();
      } else {
        const signedInUser = await signInWithEmail(trimmedEmail, password);
        onAuthSuccess?.(signedInUser);
        onClose?.();
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    setError(null);
    try {
      if (user?.provider === "discord") {
        await logoutDiscordSession();
        onSignOut?.();
      } else {
        await logOut();
      }
      onClose?.();
    } catch (err) {
      setError(
        user?.provider === "discord"
          ? err?.message || "Could not sign out of Discord."
          : formatAuthError(err),
      );
    } finally {
      setLoading(false);
    }
  };

  const handleOpenOfficial = () => {
    onClose?.();
    if (onOpenOfficial) {
      onOpenOfficial();
      return;
    }
    window.history.pushState({}, "", "/official");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  return (
    <div
      className={required ? "apikey-modal" : "modal-overlay"}
      onClick={(e) => !required && e.target === e.currentTarget && onClose?.()}
      style={{
        zIndex: 10000,
        background: required ? "#090b10" : undefined,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: required ? 450 : 420,
          margin: "0 16px",
          background: "rgba(18, 20, 28, 0.94)",
          border: "1px solid rgba(255,255,255,0.12)",
          borderRadius: 20,
          padding: required ? "36px 32px 30px" : "28px 26px 24px",
          boxShadow: "0 28px 80px rgba(0,0,0,0.75)",
          backdropFilter: "blur(16px)",
          position: "relative",
        }}
      >
        {!required && (
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: "absolute",
              top: 14,
              right: 14,
              width: 32,
              height: 32,
              borderRadius: 8,
              border: "none",
              background: "transparent",
              color: "var(--text2, #aaa)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <CloseIcon />
          </button>
        )}

        {/* BIG Brand header */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            marginBottom: 24,
            textAlign: "center",
          }}
        >
          <div
            style={{
              width: required ? 148 : 96,
              height: required ? 148 : 96,
              marginBottom: 14,
              borderRadius: 20,
              overflow: "hidden",
            }}
          >
            <KinoDriftLogo style={{ borderRadius: 20 }} />
          </div>
          <div
            style={{
              fontFamily: "var(--font-display, 'Bebas Neue', sans-serif)",
              fontSize: required ? 42 : 30,
              letterSpacing: 3,
              lineHeight: 1.05,
              color: "#ffffff",
            }}
          >
            KINODRIFT
          </div>
          <p
            style={{
              fontSize: 13.5,
              color: "var(--text2, #a0a6b5)",
              marginTop: 6,
              maxWidth: 330,
              lineHeight: 1.5,
            }}
          >
            {user
              ? "Signed in — your watchlist, history & progress are synced to your account."
              : mode === "signup"
                ? "Create your free KinoDrift account to start watching movies, TV shows & anime."
                : mode === "reset"
                  ? "Enter your email to receive a password reset link."
                  : "Welcome back! Sign in to watch and access your saved library."}
          </p>
        </div>

        {user ? (
          /* Signed-in account profile view */
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 14,
                padding: 14,
                borderRadius: 12,
                background: "rgba(255,255,255,0.04)",
                border: "1px solid rgba(255,255,255,0.1)",
              }}
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || "Profile"}
                  referrerPolicy="no-referrer"
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    objectFit: "cover",
                  }}
                />
              ) : (
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: "50%",
                    background: "linear-gradient(135deg, #00d2ff, #ff6b35)",
                    color: "#0b0d12",
                    fontWeight: 800,
                    fontSize: 22,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  {(user.displayName || user.email || "K")[0].toUpperCase()}
                </div>
              )}
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontWeight: 600,
                    fontSize: 16,
                    color: "#fff",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {user.displayName || "KinoDrift Member"}
                </div>
                <div
                  style={{
                    fontSize: 12.5,
                    color: "var(--text3, #8b92a5)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {user.email}
                </div>
              </div>
            </div>

            {error && (
              <div
                style={{
                  fontSize: 12.5,
                  color: "#ff6b6b",
                  background: "rgba(255, 107, 107, 0.1)",
                  border: "1px solid rgba(255, 107, 107, 0.25)",
                  borderRadius: 8,
                  padding: "10px 12px",
                }}
              >
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleOpenOfficial}
              style={{
                width: "100%",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 8,
                padding: "11px 16px",
                borderRadius: 10,
                border: "1px solid rgba(255,255,255,0.14)",
                background: "rgba(255,255,255,0.05)",
                color: "#f5f5f7",
                fontSize: 13.5,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              Official Information
            </button>

            <button
              onClick={handleSignOut}
              disabled={loading}
              className="btn btn-ghost"
              style={{
                width: "100%",
                justifyContent: "center",
                padding: "12px 16px",
                color: "#ff6b6b",
                border: "1px solid rgba(255, 107, 107, 0.3)",
              }}
            >
              {loading ? "Signing out…" : "Sign Out"}
            </button>
          </div>
        ) : (
          /* Signed-out auth form */
          <div>
            {/* Mode switcher tabs */}
            {mode !== "reset" && (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                  padding: 4,
                  background: "rgba(255,255,255,0.05)",
                  borderRadius: 10,
                  marginBottom: 16,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setError(null);
                    setNotice(null);
                  }}
                  style={{
                    padding: "9px 0",
                    borderRadius: 7,
                    border: "none",
                    cursor: "pointer",
                    fontSize: 13.5,
                    fontWeight: 600,
                    background:
                      mode === "signup"
                        ? "linear-gradient(135deg, rgba(0, 210, 255, 0.22), rgba(255, 107, 53, 0.22))"
                        : "transparent",
                    color: mode === "signup" ? "#ffffff" : "var(--text3, #888)",
                  }}
                >
                  Sign Up
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setNotice(null);
                  }}
                  style={{
                    padding: "9px 0",
                    borderRadius: 7,
                    border: "none",
                    cursor: "pointer",
                    fontSize: 13.5,
                    fontWeight: 600,
                    background:
                      mode === "signin"
                        ? "linear-gradient(135deg, rgba(0, 210, 255, 0.22), rgba(255, 107, 53, 0.22))"
                        : "transparent",
                    color: mode === "signin" ? "#ffffff" : "var(--text3, #888)",
                  }}
                >
                  Sign In
                </button>
              </div>
            )}

            {/* Continue with Google */}
            {mode !== "reset" && (
              <>
                <button
                  type="button"
                  onClick={handleGoogle}
                  disabled={loading}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    padding: "12px 16px",
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.18)",
                    background: "#ffffff",
                    color: "#111827",
                    fontWeight: 700,
                    fontSize: 14.5,
                    cursor: loading ? "not-allowed" : "pointer",
                    opacity: loading ? 0.7 : 1,
                  }}
                >
                  <GoogleGIcon />
                  Continue with Google
                </button>

                <button
                  type="button"
                  onClick={handleDiscord}
                  disabled={loading}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 10,
                    padding: "12px 16px",
                    marginTop: 10,
                    borderRadius: 10,
                    border: "1px solid rgba(255,255,255,0.12)",
                    background: "#5865F2",
                    color: "#ffffff",
                    fontWeight: 700,
                    fontSize: 14.5,
                    cursor: loading ? "not-allowed" : "pointer",
                    opacity: loading ? 0.7 : 1,
                  }}
                >
                  <DiscordIcon />
                  Continue with Discord
                </button>

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    margin: "16px 0",
                    color: "var(--text3, #777)",
                    fontSize: 12,
                  }}
                >
                  <div
                    style={{
                      flex: 1,
                      height: 1,
                      background: "rgba(255,255,255,0.1)",
                    }}
                  />
                  <span>or continue with email</span>
                  <div
                    style={{
                      flex: 1,
                      height: 1,
                      background: "rgba(255,255,255,0.1)",
                    }}
                  />
                </div>
              </>
            )}

            <form
              onSubmit={handleSubmit}
              style={{ display: "flex", flexDirection: "column", gap: 11 }}
            >
              {mode === "signup" && (
                <input
                  type="text"
                  placeholder="Your name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  disabled={loading}
                  className="apikey-input"
                  style={{ marginBottom: 0, padding: "12px 14px", fontSize: 14 }}
                />
              )}
              <input
                type="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                autoComplete="email"
                required
                className="apikey-input"
                style={{ marginBottom: 0, padding: "12px 14px", fontSize: 14 }}
              />
              {mode !== "reset" && (
                <input
                  type="password"
                  placeholder={
                    mode === "signup"
                      ? "Create password (min 6 characters)"
                      : "Password"
                  }
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={loading}
                  autoComplete={
                    mode === "signup" ? "new-password" : "current-password"
                  }
                  required
                  className="apikey-input"
                  style={{ marginBottom: 0, padding: "12px 14px", fontSize: 14 }}
                />
              )}

              {error && (
                <div
                  style={{
                    fontSize: 12.5,
                    color: "#ff6b6b",
                    background: "rgba(255, 107, 107, 0.12)",
                    border: "1px solid rgba(255, 107, 107, 0.3)",
                    borderRadius: 8,
                    padding: "10px 12px",
                    lineHeight: 1.45,
                  }}
                >
                  {error}
                </div>
              )}

              {notice && (
                <div
                  style={{
                    fontSize: 12.5,
                    color: "#4ade80",
                    background: "rgba(74, 222, 128, 0.12)",
                    border: "1px solid rgba(74, 222, 128, 0.3)",
                    borderRadius: 8,
                    padding: "10px 12px",
                    lineHeight: 1.45,
                  }}
                >
                  {notice}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn btn-primary"
                style={{
                  width: "100%",
                  justifyContent: "center",
                  padding: "12px 16px",
                  marginTop: 4,
                  fontSize: 14.5,
                  fontWeight: 700,
                }}
              >
                {loading
                  ? "Please wait…"
                  : mode === "signup"
                    ? "Sign Up & Start Watching"
                    : mode === "reset"
                      ? "Send Reset Link"
                      : "Sign In & Watch"}
              </button>
            </form>

            <div
              style={{
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                marginTop: 14,
                fontSize: 12.5,
              }}
            >
              {mode === "signin" ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode("reset");
                    setError(null);
                    setNotice(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text3, #9ca3af)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  Forgot password?
                </button>
              ) : mode === "reset" ? (
                <button
                  type="button"
                  onClick={() => {
                    setMode("signin");
                    setError(null);
                    setNotice(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text3, #9ca3af)",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  ← Back to Sign In
                </button>
              ) : (
                <span style={{ color: "var(--text3, #888)" }}>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("signin");
                      setError(null);
                    }}
                    style={{
                      background: "none",
                      border: "none",
                      color: "#38bdf8",
                      cursor: "pointer",
                      padding: 0,
                      fontWeight: 600,
                    }}
                  >
                    Sign In
                  </button>
                </span>
              )}
            </div>
            <div
              style={{
                marginTop: 16,
                paddingTop: 14,
                borderTop: "1px solid rgba(255,255,255,0.1)",
              }}
            >
              <button
                type="button"
                onClick={handleOpenOfficial}
                style={{
                  width: "100%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                  padding: "10px 14px",
                  borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.14)",
                  background: "rgba(255,255,255,0.04)",
                  color: "rgba(255,255,255,0.9)",
                  fontSize: 13.5,
                  fontWeight: 600,
                  cursor: "pointer",
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  aria-hidden="true"
                >
                  <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                </svg>
                Official Information
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
