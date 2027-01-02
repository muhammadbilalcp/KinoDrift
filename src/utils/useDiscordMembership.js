import { useState, useEffect, useCallback, useRef } from "react";
import { checkDiscordMembership } from "./discordAuth";

/**
 * Real-time Discord server membership check.
 * Only enforced for users who signed in with Continue with Discord (enabled === true).
 * Fails closed on any error, missing token, or enabled transition until a live check returns true.
 */
export function useDiscordMembership(enabled) {
  const reqIdRef = useRef(0);
  const [state, setState] = useState({
    checking: Boolean(enabled),
    isMember: false,
    verifiedEnabled: false,
    needsReauth: false,
    error: null,
  });

  const verify = useCallback(async () => {
    const reqId = (reqIdRef.current += 1);
    if (!enabled) {
      setState({
        checking: false,
        isMember: false,
        verifiedEnabled: false,
        needsReauth: false,
        error: null,
      });
      return true;
    }

    setState((prev) => ({
      ...prev,
      checking: true,
      error: null,
    }));
    const res = await checkDiscordMembership();
    if (reqId !== reqIdRef.current) return false;
    setState({
      checking: false,
      isMember: Boolean(res.isMember),
      verifiedEnabled: true,
      needsReauth: Boolean(res.needsReauth),
      error: res.error,
    });
    return Boolean(res.isMember);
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
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") verify();
    }, 15000);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      clearInterval(interval);
    };
  }, [enabled, verify]);

  // Never allow a single render frame of isMember=true when enabled=true before live verification completes
  const isMember = enabled ? state.verifiedEnabled && state.isMember : true;

  return {
    checking: enabled ? state.checking || !state.verifiedEnabled : false,
    isMember,
    needsReauth: enabled ? state.needsReauth : false,
    error: enabled ? state.error : null,
    verify,
  };
}
