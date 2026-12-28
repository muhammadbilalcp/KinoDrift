import { useState, useEffect, useCallback } from "react";
import { checkDiscordMembership } from "./discordAuth";

/**
 * Real-time Discord server membership check for the video player gate.
 * Re-verifies on mount, when discordId changes, and whenever the user returns to the tab.
 */
export function useDiscordMembership(discordId) {
  const [state, setState] = useState({
    checking: Boolean(discordId),
    isMember: false,
    error: null,
    checkedOnce: false,
  });

  const verify = useCallback(async () => {
    if (!discordId) {
      setState({
        checking: false,
        isMember: false,
        error: null,
        checkedOnce: true,
      });
      return false;
    }

    setState((prev) => ({ ...prev, checking: true, error: null }));
    const res = await checkDiscordMembership(discordId);
    setState({
      checking: false,
      isMember: res.isMember,
      error: res.error,
      checkedOnce: true,
    });
    return res.isMember;
  }, [discordId]);

  useEffect(() => {
    verify();
  }, [verify]);

  // Immediately re-check when the user returns to the tab (e.g., after leaving/rejoining Discord)
  useEffect(() => {
    if (!discordId) return;
    const onFocus = () => {
      verify();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") verify();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [discordId, verify]);

  return {
    ...state,
    verify,
  };
}
