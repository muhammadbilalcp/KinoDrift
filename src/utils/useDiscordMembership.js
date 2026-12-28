import { useState, useEffect, useCallback } from "react";
import { checkDiscordMembership } from "./discordAuth";

/**
 * Real-time Discord server membership check.
 * Only enforced for users who signed in with Continue with Discord (enabled === true).
 * Re-verifies on mount, Play click, tab focus, and Verify Membership click.
 */
export function useDiscordMembership(enabled) {
  const [state, setState] = useState({
    checking: Boolean(enabled),
    isMember: !enabled,
    needsReauth: false,
    error: null,
  });

  const verify = useCallback(async () => {
    if (!enabled) {
      setState({
        checking: false,
        isMember: true,
        needsReauth: false,
        error: null,
      });
      return true;
    }

    setState((prev) => ({ ...prev, checking: true, error: null }));
    const res = await checkDiscordMembership();
    setState({
      checking: false,
      isMember: res.isMember,
      needsReauth: Boolean(res.needsReauth),
      error: res.error,
    });
    return res.isMember;
  }, [enabled]);

  useEffect(() => {
    verify();
  }, [verify]);

  // Immediately re-check when the user returns to the tab (e.g., after leaving/rejoining the server)
  useEffect(() => {
    if (!enabled) return;
    const onFocus = () => verify();
    const onVisibility = () => {
      if (document.visibilityState === "visible") verify();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [enabled, verify]);

  return {
    ...state,
    verify,
  };
}
