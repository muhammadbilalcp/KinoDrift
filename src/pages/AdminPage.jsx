import { useState, useEffect, useMemo, useCallback } from "react";
import { KinoDriftLogo, CloseIcon } from "../components/Icons";
import {
  fetchAllUsers,
  updateUserDocument,
  ensureUsersExist,
  addUserByUid,
  KNOWN_USER_UIDS,
} from "../utils/firebase";
import { imgUrl } from "../utils/api";

const CORE_FIELDS = new Set(["uid", "email", "displayName", "photoURL", "lastLogin"]);

function toMillis(val) {
  if (!val) return 0;
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const t = Date.parse(val);
    return Number.isNaN(t) ? 0 : t;
  }
  if (typeof val?.toMillis === "function") return val.toMillis();
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  return 0;
}

function formatTimestamp(val) {
  const ms = toMillis(val);
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(val);
  }
}

function serializeForEditor(docData) {
  const clean = {};
  for (const [k, v] of Object.entries(docData || {})) {
    if (v && typeof v.toDate === "function") {
      clean[k] = v.toDate().toISOString();
    } else if (
      v &&
      typeof v === "object" &&
      typeof v.seconds === "number" &&
      typeof v.nanoseconds === "number"
    ) {
      clean[k] = new Date(v.seconds * 1000).toISOString();
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

function getProgressKey(item) {
  if (!item) return "";
  if (item.media_type === "tv" && item.season != null && item.episode != null) {
    return `tv_${item.id}_s${item.season}e${item.episode}`;
  }
  return `movie_${item.id}`;
}

function formatWatchItemLabel(item) {
  const title = item.title || item.name || `#${item.id}`;
  if (item.media_type === "tv" && item.season != null && item.episode != null) {
    return `${title} (S${item.season} E${item.episode})`;
  }
  return title;
}

export default function AdminPage({ user, onExitAdmin }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState("");

  // Watch Activity modal state
  const [activityUser, setActivityUser] = useState(null);
  const [activityTab, setActivityTab] = useState("history"); // "history" | "watchlist"

  // Edit User modal state
  const [editingUser, setEditingUser] = useState(null);
  const [editTab, setEditTab] = useState("fields"); // "fields" | "json"
  const [editDisplayName, setEditDisplayName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [newFieldKey, setNewFieldKey] = useState("");
  const [newFieldVal, setNewFieldVal] = useState("");
  const [editExtras, setEditExtras] = useState({});
  const [extraDrafts, setExtraDrafts] = useState({});
  const [jsonText, setJsonText] = useState("");
  const [saveError, setSaveError] = useState(null);
  const [saving, setSaving] = useState(false);

  const [toast, setToast] = useState(null);
  const [copiedUid, setCopiedUid] = useState(null);

  // Add User by UID modal state
  const [showAddUid, setShowAddUid] = useState(false);
  const [addUidInput, setAddUidInput] = useState("");
  const [addEmailInput, setAddEmailInput] = useState("");
  const [addNameInput, setAddNameInput] = useState("");
  const [addUidError, setAddUidError] = useState(null);
  const [addingUid, setAddingUid] = useState(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const parseFieldInput = (rawVal) => {
    const trimmed = rawVal.trim();
    if (trimmed === "true") return true;
    if (trimmed === "false") return false;
    if (trimmed === "null") return null;
    if (trimmed !== "" && !Number.isNaN(Number(trimmed))) return Number(trimmed);
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        return JSON.parse(trimmed);
      } catch {
        return rawVal;
      }
    }
    return rawVal;
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await ensureUsersExist(KNOWN_USER_UIDS);
      const list = await fetchAllUsers();
      list.sort((a, b) => toMillis(b.lastLogin) - toMillis(a.lastLogin));
      setUsers(list);
    } catch (err) {
      setError(
        err?.code === "permission-denied"
          ? `Permission denied reading/writing Firestore \`users\` collection. Paste these rules in Firebase Console → Firestore Database → Rules:\n\nrules_version = '2';\nservice cloud.firestore {\n  match /databases/{database}/documents {\n    match /users/{userId} {\n      allow read, write: if request.auth != null && (request.auth.uid == userId || request.auth.uid == "${user?.uid || ""}" || request.auth.token.email == "mongolance080@gmail.com");\n    }\n  }\n}`
          : err?.message || "Failed to load users from Firestore.",
      );
    } finally {
      setLoading(false);
    }
  }, [user?.uid]);

  const handleAddUserByUid = async (e) => {
    e.preventDefault();
    setAddUidError(null);
    const uid = addUidInput.trim();
    if (!uid) {
      setAddUidError("Please enter a Firebase User UID.");
      return;
    }
    setAddingUid(true);
    try {
      await addUserByUid(uid, {
        email: addEmailInput,
        displayName: addNameInput,
      });
      setShowAddUid(false);
      setAddUidInput("");
      setAddEmailInput("");
      setAddNameInput("");
      showToast(`Added user ${uid}`);
      await loadUsers();
    } catch (err) {
      setAddUidError(err?.message || "Failed to add user.");
    } finally {
      setAddingUid(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const openEditor = (u) => {
    const serialized = serializeForEditor(u);
    setEditingUser(u);
    setEditTab("fields");
    setEditDisplayName(serialized.displayName || "");
    setEditEmail(serialized.email || "");
    const extras = {};
    const drafts = {};
    for (const [k, v] of Object.entries(serialized)) {
      if (!CORE_FIELDS.has(k)) {
        extras[k] = v;
        drafts[k] =
          typeof v === "object" && v !== null
            ? JSON.stringify(v)
            : v === null
              ? "null"
              : String(v);
      }
    }
    setEditExtras(extras);
    setExtraDrafts(drafts);
    setNewFieldKey("");
    setNewFieldVal("");
    setJsonText(JSON.stringify(serialized, null, 2));
    setSaveError(null);
  };

  const handleAddCustomField = () => {
    const key = newFieldKey.trim();
    if (!key) return;
    if (key === "uid") {
      setSaveError("Cannot overwrite document UID.");
      return;
    }
    const parsed = parseFieldInput(newFieldVal);
    const nextExtras = { ...editExtras, [key]: parsed };
    const nextDrafts = {
      ...extraDrafts,
      [key]:
        typeof parsed === "object" && parsed !== null
          ? JSON.stringify(parsed)
          : parsed === null
            ? "null"
            : String(parsed),
    };
    setEditExtras(nextExtras);
    setExtraDrafts(nextDrafts);
    setJsonText(
      JSON.stringify(
        {
          ...serializeForEditor(editingUser),
          displayName: editDisplayName,
          email: editEmail,
          ...nextExtras,
        },
        null,
        2,
      ),
    );
    setNewFieldKey("");
    setNewFieldVal("");
    setSaveError(null);
  };

  const handleUpdateExtraField = (key, rawVal) => {
    setExtraDrafts((prev) => ({ ...prev, [key]: rawVal }));
    setEditExtras((prev) => ({ ...prev, [key]: parseFieldInput(rawVal) }));
  };

  const handleRemoveExtraField = (key) => {
    setEditExtras((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    setExtraDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleSaveUser = async () => {
    if (!editingUser) return;
    setSaving(true);
    setSaveError(null);
    try {
      let payload;
      if (editTab === "json") {
        let parsed;
        try {
          parsed = JSON.parse(jsonText);
        } catch (parseErr) {
          setSaveError(`Invalid JSON: ${parseErr.message}`);
          setSaving(false);
          return;
        }
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          setSaveError("Document JSON must be an object.");
          setSaving(false);
          return;
        }
        payload = {
          ...parsed,
          uid: editingUser.uid,
          lastLogin: editingUser.lastLogin ?? parsed.lastLogin ?? null,
        };
      } else {
        payload = {
          uid: editingUser.uid,
          displayName: editDisplayName.trim(),
          email: editEmail.trim(),
          photoURL: editingUser.photoURL || "",
          lastLogin: editingUser.lastLogin ?? null,
          ...editExtras,
        };
      }

      await updateUserDocument(editingUser.uid, payload, { replace: true });
      setEditingUser(null);
      showToast(`Updated user ${payload.email || payload.uid}`);
      await loadUsers();
    } catch (err) {
      setSaveError(
        err?.code === "permission-denied"
          ? "Permission denied writing to Firestore. Make sure your Firestore rules allow your admin UID to write to /users/{userId}."
          : err?.message || "Failed to save user changes.",
      );
    } finally {
      setSaving(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((u) => {
      if (
        (u.email || "").toLowerCase().includes(q) ||
        (u.displayName || "").toLowerCase().includes(q) ||
        (u.uid || "").toLowerCase().includes(q)
      ) {
        return true;
      }
      // Also allow searching by watched movie/show title!
      if (Array.isArray(u.history)) {
        return u.history.some((h) =>
          (h.title || h.name || "").toLowerCase().includes(q),
        );
      }
      return false;
    });
  }, [users, search]);

  const stats = useMemo(() => {
    const dayAgo = Date.now() - 24 * 60 * 60 * 1000;
    let activeToday = 0;
    let totalWatched = 0;
    let totalSaved = 0;
    for (const u of users) {
      if (toMillis(u.lastLogin) >= dayAgo) activeToday += 1;
      if (Array.isArray(u.history)) totalWatched += u.history.length;
      if (u.saved && typeof u.saved === "object") {
        totalSaved += Object.keys(u.saved).length;
      }
    }
    return { total: users.length, activeToday, totalWatched, totalSaved };
  }, [users]);

  const copyUid = (uid) => {
    navigator.clipboard?.writeText(uid).catch(() => {});
    setCopiedUid(uid);
    setTimeout(() => setCopiedUid(null), 1500);
  };

  const activityHistory = useMemo(() => {
    if (!activityUser || !Array.isArray(activityUser.history)) return [];
    return [...activityUser.history].sort(
      (a, b) => (b.watchedAt || 0) - (a.watchedAt || 0),
    );
  }, [activityUser]);

  const activityWatchlist = useMemo(() => {
    if (!activityUser?.saved || typeof activityUser.saved !== "object") return [];
    return Object.values(activityUser.saved).filter(Boolean);
  }, [activityUser]);

  return (
    <div
      style={{
        height: "100vh",
        overflowY: "auto",
        background: "#090b10",
        color: "#f1f5f9",
        fontFamily: "var(--font-body, 'DM Sans', sans-serif)",
      }}
    >
      {/* Top Admin Header */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 16,
          padding: "16px 32px",
          background: "rgba(10, 12, 18, 0.94)",
          backdropFilter: "blur(12px)",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 48, height: 48, borderRadius: 12, overflow: "hidden" }}>
            <KinoDriftLogo style={{ borderRadius: 12 }} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span
                style={{
                  fontFamily: "var(--font-display, 'Bebas Neue', sans-serif)",
                  fontSize: 28,
                  letterSpacing: 2.5,
                  lineHeight: 1,
                }}
              >
                KINODRIFT ADMIN
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: "uppercase",
                  letterSpacing: 1,
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: "rgba(229, 9, 20, 0.16)",
                  color: "#ff5c66",
                  border: "1px solid rgba(229, 9, 20, 0.35)",
                }}
              >
                Restricted
              </span>
            </div>
            <div
              style={{
                fontSize: 12.5,
                color: "#94a3b8",
                marginTop: 2,
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <span>Signed in as {user?.email || user?.uid}</span>
              {user?.uid && (
                <button
                  type="button"
                  onClick={() => copyUid(user.uid)}
                  style={{
                    background: "rgba(255,255,255,0.06)",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: 5,
                    padding: "2px 7px",
                    color: copiedUid === user.uid ? "#4ade80" : "#cbd5e1",
                    fontFamily: "monospace",
                    fontSize: 11.5,
                    cursor: "pointer",
                  }}
                >
                  {copiedUid === user.uid ? "UID Copied!" : `UID: ${user.uid}`}
                </button>
              )}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <button
            type="button"
            onClick={() => {
              setAddUidError(null);
              setShowAddUid(true);
            }}
            className="btn btn-ghost"
            style={{
              padding: "9px 14px",
              border: "1px solid rgba(255,255,255,0.14)",
              fontSize: 13,
            }}
          >
            + Add UID
          </button>
          <button
            type="button"
            onClick={loadUsers}
            disabled={loading}
            className="btn btn-ghost"
            style={{
              padding: "9px 16px",
              border: "1px solid rgba(255,255,255,0.12)",
              fontSize: 13,
            }}
          >
            {loading ? "Refreshing…" : "Refresh Users"}
          </button>
          <button
            type="button"
            onClick={onExitAdmin}
            className="btn btn-primary"
            style={{ padding: "9px 16px", fontSize: 13 }}
          >
            Back to App
          </button>
        </div>
      </header>

      <main style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 32px 64px" }}>
        {/* Summary Stats */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 16,
            marginBottom: 24,
          }}
        >
          {[
            { label: "Total Registered Users", value: stats.total },
            { label: "Active (Last 24h)", value: stats.activeToday },
            { label: "Total Movies & Eps Watched", value: stats.totalWatched },
            { label: "Total Watchlist Saves", value: stats.totalSaved },
          ].map((stat) => (
            <div
              key={stat.label}
              style={{
                background: "#12151e",
                border: "1px solid rgba(255,255,255,0.08)",
                borderRadius: 14,
                padding: "18px 20px",
              }}
            >
              <div style={{ fontSize: 12.5, color: "#94a3b8", marginBottom: 6 }}>
                {stat.label}
              </div>
              <div style={{ fontSize: 30, fontWeight: 700, color: "#ffffff" }}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Search bar */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 12,
            marginBottom: 18,
          }}
        >
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, name, UID, or movie watched…"
            className="apikey-input"
            style={{
              maxWidth: 420,
              marginBottom: 0,
              padding: "10px 14px",
              fontSize: 14,
              background: "#12151e",
            }}
          />
          <div style={{ fontSize: 13, color: "#94a3b8" }}>
            Showing {filteredUsers.length} of {users.length} user
            {users.length === 1 ? "" : "s"}
          </div>
        </div>

        {/* Error banner */}
        {error && (
          <div
            style={{
              marginBottom: 20,
              padding: "14px 16px",
              borderRadius: 12,
              background: "rgba(239, 68, 68, 0.12)",
              border: "1px solid rgba(239, 68, 68, 0.35)",
              color: "#fca5a5",
              fontSize: 13,
              lineHeight: 1.55,
              whiteSpace: "pre-wrap",
              fontFamily: error.includes("rules_version") ? "monospace" : "inherit",
            }}
          >
            {error}
          </div>
        )}

        {/* Users table */}
        {loading ? (
          <div style={{ padding: 64, display: "flex", justifyContent: "center" }}>
            <div className="spinner" />
          </div>
        ) : filteredUsers.length === 0 ? (
          <div
            style={{
              background: "#12151e",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 14,
              padding: 48,
              textAlign: "center",
              color: "#94a3b8",
            }}
          >
            {users.length === 0
              ? "No user documents found in Firestore `users` collection yet."
              : "No users match your search filter."}
          </div>
        ) : (
          <div
            style={{
              background: "#12151e",
              border: "1px solid rgba(255,255,255,0.08)",
              borderRadius: 14,
              overflow: "hidden",
            }}
          >
            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: 13.5,
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr
                    style={{
                      background: "rgba(255,255,255,0.03)",
                      borderBottom: "1px solid rgba(255,255,255,0.08)",
                      color: "#94a3b8",
                      fontSize: 12,
                      textTransform: "uppercase",
                      letterSpacing: 0.7,
                    }}
                  >
                    <th style={{ padding: "14px 18px" }}>User</th>
                    <th style={{ padding: "14px 18px" }}>UID</th>
                    <th style={{ padding: "14px 18px" }}>Last Login</th>
                    <th style={{ padding: "14px 18px" }}>Recently Watched</th>
                    <th style={{ padding: "14px 18px", textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => {
                    const historyList = Array.isArray(u.history)
                      ? [...u.history].sort(
                          (a, b) => (b.watchedAt || 0) - (a.watchedAt || 0),
                        )
                      : [];
                    const savedCount =
                      u.saved && typeof u.saved === "object"
                        ? Object.keys(u.saved).length
                        : 0;

                    return (
                      <tr
                        key={u.uid}
                        style={{
                          borderBottom: "1px solid rgba(255,255,255,0.06)",
                          verticalAlign: "top",
                        }}
                      >
                        <td style={{ padding: "15px 18px", minWidth: 210 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt=""
                                referrerPolicy="no-referrer"
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: "50%",
                                  objectFit: "cover",
                                  flexShrink: 0,
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: "50%",
                                  background: "#232838",
                                  color: "#e2e8f0",
                                  fontWeight: 700,
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  flexShrink: 0,
                                }}
                              >
                                {(u.displayName || u.email || "?")[0].toUpperCase()}
                              </div>
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div
                                style={{
                                  fontWeight: 600,
                                  color: "#ffffff",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  maxWidth: 190,
                                }}
                              >
                                {u.displayName || "(No display name)"}
                              </div>
                              <div
                                style={{
                                  fontSize: 12.5,
                                  color: "#94a3b8",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                  maxWidth: 210,
                                }}
                              >
                                {u.email || "—"}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td style={{ padding: "15px 18px", whiteSpace: "nowrap" }}>
                          <button
                            type="button"
                            onClick={() => copyUid(u.uid)}
                            title="Click to copy UID"
                            style={{
                              background: "rgba(255,255,255,0.05)",
                              border: "1px solid rgba(255,255,255,0.1)",
                              borderRadius: 6,
                              padding: "4px 8px",
                              color: copiedUid === u.uid ? "#4ade80" : "#cbd5e1",
                              fontFamily: "monospace",
                              fontSize: 12,
                              cursor: "pointer",
                            }}
                          >
                            {copiedUid === u.uid ? "Copied!" : u.uid}
                          </button>
                        </td>

                        <td
                          style={{
                            padding: "15px 18px",
                            color: "#cbd5e1",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {formatTimestamp(u.lastLogin)}
                        </td>

                        <td style={{ padding: "15px 18px", minWidth: 260, maxWidth: 380 }}>
                          {historyList.length === 0 ? (
                            <span style={{ color: "#64748b", fontSize: 12.5 }}>
                              Nothing watched yet
                              {savedCount > 0 ? ` · ${savedCount} in watchlist` : ""}
                            </span>
                          ) : (
                            <div>
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: 6,
                                  marginBottom: 6,
                                }}
                              >
                                {historyList.slice(0, 3).map((item, idx) => (
                                  <span
                                    key={`${item.media_type}_${item.id}_${item.season}_${item.episode}_${idx}`}
                                    style={{
                                      fontSize: 12,
                                      padding: "3px 8px",
                                      borderRadius: 6,
                                      background: "rgba(255,255,255,0.06)",
                                      border: "1px solid rgba(255,255,255,0.1)",
                                      color: "#f1f5f9",
                                      maxWidth: 220,
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                      whiteSpace: "nowrap",
                                    }}
                                    title={formatWatchItemLabel(item)}
                                  >
                                    {formatWatchItemLabel(item)}
                                  </span>
                                ))}
                              </div>
                              <div style={{ fontSize: 11.5, color: "#94a3b8" }}>
                                {historyList.length} watched total
                                {savedCount > 0 ? ` · ${savedCount} saved` : ""}
                              </div>
                            </div>
                          )}
                        </td>

                        <td
                          style={{
                            padding: "15px 18px",
                            textAlign: "right",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 8,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setActivityUser(u);
                                setActivityTab("history");
                              }}
                              className="btn btn-ghost"
                              style={{
                                padding: "7px 12px",
                                fontSize: 12.5,
                                fontWeight: 600,
                                border: "1px solid rgba(56, 189, 248, 0.35)",
                                color: "#7dd3fc",
                                background: "rgba(56, 189, 248, 0.08)",
                              }}
                            >
                              Watched ({historyList.length})
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditor(u)}
                              className="btn btn-ghost"
                              style={{
                                padding: "7px 14px",
                                fontSize: 12.5,
                                fontWeight: 600,
                                border: "1px solid rgba(255,255,255,0.15)",
                                color: "#ffffff",
                              }}
                            >
                              Edit
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* User Watch Activity Modal */}
      {activityUser && (
        <div
          className="modal-overlay"
          onClick={(e) => e.target === e.currentTarget && setActivityUser(null)}
          style={{ zIndex: 10000 }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 720,
              maxHeight: "88vh",
              margin: "0 16px",
              background: "#131620",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 24px 70px rgba(0,0,0,0.75)",
            }}
          >
            {/* Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "18px 22px",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "#fff" }}>
                  Watch Activity — {activityUser.displayName || activityUser.email || activityUser.uid}
                </h2>
                <div style={{ fontSize: 12.5, color: "#94a3b8", marginTop: 3 }}>
                  {activityUser.email || activityUser.uid}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActivityUser(null)}
                aria-label="Close"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CloseIcon />
              </button>
            </div>

            {/* Tabs */}
            <div
              style={{
                display: "flex",
                gap: 10,
                padding: "10px 22px 0",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              {[
                { id: "history", label: `Watched History (${activityHistory.length})` },
                { id: "watchlist", label: `Saved Watchlist (${activityWatchlist.length})` },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivityTab(tab.id)}
                  style={{
                    background: "none",
                    border: "none",
                    borderBottom:
                      activityTab === tab.id
                        ? "2px solid var(--red, #e50914)"
                        : "2px solid transparent",
                    padding: "8px 4px 10px",
                    color: activityTab === tab.id ? "#fff" : "#94a3b8",
                    fontWeight: 600,
                    fontSize: 13.5,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Body */}
            <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>
              {activityTab === "history" ? (
                activityHistory.length === 0 ? (
                  <div
                    style={{
                      padding: 40,
                      textAlign: "center",
                      color: "#94a3b8",
                      fontSize: 14,
                    }}
                  >
                    This user hasn't watched any movies or shows yet.
                  </div>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {activityHistory.map((item, idx) => {
                      const pk = getProgressKey(item);
                      const pct =
                        activityUser.progress && typeof activityUser.progress === "object"
                          ? activityUser.progress[pk]
                          : null;
                      const isDone =
                        Boolean(activityUser.watched?.[pk]) || (pct != null && pct >= 95);
                      const posterSrc = item.poster_path
                        ? imgUrl(item.poster_path, "w185")
                        : null;

                      return (
                        <div
                          key={`${pk}_${idx}`}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 14,
                            padding: 12,
                            borderRadius: 12,
                            background: "rgba(255,255,255,0.03)",
                            border: "1px solid rgba(255,255,255,0.07)",
                          }}
                        >
                          {posterSrc ? (
                            <img
                              src={posterSrc}
                              alt=""
                              style={{
                                width: 46,
                                height: 68,
                                borderRadius: 7,
                                objectFit: "cover",
                                flexShrink: 0,
                                background: "#1e2230",
                              }}
                            />
                          ) : (
                            <div
                              style={{
                                width: 46,
                                height: 68,
                                borderRadius: 7,
                                background: "#1e2230",
                                color: "#64748b",
                                fontSize: 11,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                flexShrink: 0,
                              }}
                            >
                              {item.media_type === "tv" ? "TV" : "FILM"}
                            </div>
                          )}

                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 8,
                                flexWrap: "wrap",
                              }}
                            >
                              <span
                                style={{
                                  fontWeight: 600,
                                  fontSize: 15,
                                  color: "#ffffff",
                                }}
                              >
                                {item.title || item.name || `#${item.id}`}
                              </span>
                              <span
                                style={{
                                  fontSize: 10.5,
                                  fontWeight: 700,
                                  textTransform: "uppercase",
                                  padding: "2px 6px",
                                  borderRadius: 5,
                                  background:
                                    item.media_type === "tv"
                                      ? "rgba(56, 189, 248, 0.14)"
                                      : "rgba(229, 9, 20, 0.15)",
                                  color: item.media_type === "tv" ? "#7dd3fc" : "#ff6b73",
                                }}
                              >
                                {item.media_type === "tv" ? "TV Show" : "Movie"}
                              </span>
                              {item.media_type === "tv" &&
                                item.season != null &&
                                item.episode != null && (
                                  <span
                                    style={{
                                      fontSize: 12,
                                      color: "#cbd5e1",
                                      background: "rgba(255,255,255,0.06)",
                                      padding: "2px 7px",
                                      borderRadius: 5,
                                    }}
                                  >
                                    S{item.season} · E{item.episode}
                                    {item.episodeName ? ` — ${item.episodeName}` : ""}
                                  </span>
                                )}
                            </div>

                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 12,
                                marginTop: 6,
                                fontSize: 12,
                                color: "#94a3b8",
                                flexWrap: "wrap",
                              }}
                            >
                              <span>Watched: {formatTimestamp(item.watchedAt)}</span>
                              {isDone ? (
                                <span style={{ color: "#4ade80", fontWeight: 600 }}>
                                  ✓ Completed
                                </span>
                              ) : pct != null ? (
                                <span style={{ color: "#fbbf24", fontWeight: 600 }}>
                                  {Math.round(pct)}% watched
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : activityWatchlist.length === 0 ? (
                <div
                  style={{
                    padding: 40,
                    textAlign: "center",
                    color: "#94a3b8",
                    fontSize: 14,
                  }}
                >
                  This user has no saved titles in their watchlist.
                </div>
              ) : (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: 12,
                  }}
                >
                  {activityWatchlist.map((item, idx) => {
                    const posterSrc = item.poster_path
                      ? imgUrl(item.poster_path, "w185")
                      : null;
                    return (
                      <div
                        key={`${item.media_type}_${item.id}_${idx}`}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 11,
                          padding: 10,
                          borderRadius: 10,
                          background: "rgba(255,255,255,0.03)",
                          border: "1px solid rgba(255,255,255,0.07)",
                        }}
                      >
                        {posterSrc ? (
                          <img
                            src={posterSrc}
                            alt=""
                            style={{
                              width: 40,
                              height: 58,
                              borderRadius: 6,
                              objectFit: "cover",
                              flexShrink: 0,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 40,
                              height: 58,
                              borderRadius: 6,
                              background: "#1e2230",
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontWeight: 600,
                              fontSize: 13.5,
                              color: "#fff",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                            }}
                          >
                            {item.title || item.name}
                          </div>
                          <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                            {item.media_type === "tv" ? "TV Show" : "Movie"}
                            {item.year ? ` · ${item.year}` : ""}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="modal-overlay"
          onClick={(e) => e.target === e.currentTarget && !saving && setEditingUser(null)}
          style={{ zIndex: 10000 }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 640,
              maxHeight: "88vh",
              margin: "0 16px",
              background: "#131620",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 16,
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
              boxShadow: "0 24px 70px rgba(0,0,0,0.75)",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                padding: "18px 22px",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <div>
                <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: "#fff" }}>
                  Edit User Data
                </h2>
                <div
                  style={{
                    fontSize: 12,
                    color: "#94a3b8",
                    fontFamily: "monospace",
                    marginTop: 3,
                  }}
                >
                  UID: {editingUser.uid}
                </div>
              </div>
              <button
                type="button"
                onClick={() => !saving && setEditingUser(null)}
                aria-label="Close"
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 8,
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CloseIcon />
              </button>
            </div>

            {/* Mode tabs */}
            <div
              style={{
                display: "flex",
                gap: 8,
                padding: "12px 22px 0",
                borderBottom: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              {[
                { id: "fields", label: "Fields Editor" },
                { id: "json", label: "Raw JSON Document" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === "json") {
                      setJsonText(
                        JSON.stringify(
                          {
                            ...serializeForEditor(editingUser),
                            displayName: editDisplayName,
                            email: editEmail,
                            ...editExtras,
                          },
                          null,
                          2,
                        ),
                      );
                    }
                    setEditTab(tab.id);
                    setSaveError(null);
                  }}
                  style={{
                    background: "none",
                    border: "none",
                    borderBottom:
                      editTab === tab.id
                        ? "2px solid var(--red, #e50914)"
                        : "2px solid transparent",
                    padding: "8px 4px 10px",
                    marginRight: 10,
                    color: editTab === tab.id ? "#fff" : "#94a3b8",
                    fontWeight: 600,
                    fontSize: 13.5,
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Modal Body */}
            <div style={{ padding: 22, overflowY: "auto", flex: 1 }}>
              {editTab === "fields" ? (
                <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: 12,
                    }}
                  >
                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: 12,
                          color: "#94a3b8",
                          marginBottom: 6,
                        }}
                      >
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={editDisplayName}
                        onChange={(e) => setEditDisplayName(e.target.value)}
                        className="apikey-input"
                        style={{ marginBottom: 0, padding: "10px 12px", fontSize: 13.5 }}
                      />
                    </div>
                    <div>
                      <label
                        style={{
                          display: "block",
                          fontSize: 12,
                          color: "#94a3b8",
                          marginBottom: 6,
                        }}
                      >
                        Email
                      </label>
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        className="apikey-input"
                        style={{ marginBottom: 0, padding: "10px 12px", fontSize: 13.5 }}
                      />
                    </div>
                  </div>

                  <div>
                    <div
                      style={{
                        fontSize: 12.5,
                        fontWeight: 600,
                        color: "#cbd5e1",
                        marginBottom: 10,
                      }}
                    >
                      Document Fields ({Object.keys(editExtras).length})
                    </div>

                    {Object.keys(editExtras).length === 0 ? (
                      <div style={{ fontSize: 12.5, color: "#64748b", marginBottom: 8 }}>
                        No additional fields stored on this user document.
                      </div>
                    ) : (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {Object.entries(editExtras).map(([key, val]) => {
                          const isComplex = typeof val === "object" && val !== null;
                          return (
                            <div
                              key={key}
                              style={{
                                display: "grid",
                                gridTemplateColumns: "140px 1fr auto",
                                gap: 8,
                                alignItems: "center",
                              }}
                            >
                              <div
                                style={{
                                  fontSize: 12.5,
                                  fontFamily: "monospace",
                                  color: "#cbd5e1",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                                title={key}
                              >
                                {key}
                              </div>
                              <input
                                type="text"
                                value={extraDrafts[key] ?? ""}
                                onChange={(e) => handleUpdateExtraField(key, e.target.value)}
                                className="apikey-input"
                                style={{
                                  marginBottom: 0,
                                  padding: "8px 10px",
                                  fontSize: 12.5,
                                  fontFamily: isComplex ? "monospace" : "inherit",
                                }}
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveExtraField(key)}
                                style={{
                                  background: "rgba(239, 68, 68, 0.12)",
                                  border: "1px solid rgba(239, 68, 68, 0.3)",
                                  color: "#f87171",
                                  borderRadius: 6,
                                  padding: "6px 10px",
                                  fontSize: 12,
                                  cursor: "pointer",
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Add new field */}
                  <div
                    style={{
                      paddingTop: 12,
                      borderTop: "1px solid rgba(255,255,255,0.08)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        color: "#94a3b8",
                        marginBottom: 8,
                      }}
                    >
                      Add New Field (strings, numbers, booleans, or JSON)
                    </div>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "140px 1fr auto",
                        gap: 8,
                      }}
                    >
                      <input
                        type="text"
                        placeholder="fieldName"
                        value={newFieldKey}
                        onChange={(e) => setNewFieldKey(e.target.value)}
                        className="apikey-input"
                        style={{ marginBottom: 0, padding: "8px 10px", fontSize: 12.5 }}
                      />
                      <input
                        type="text"
                        placeholder="value (e.g. pro, true, 42)"
                        value={newFieldVal}
                        onChange={(e) => setNewFieldVal(e.target.value)}
                        className="apikey-input"
                        style={{ marginBottom: 0, padding: "8px 10px", fontSize: 12.5 }}
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomField}
                        className="btn btn-ghost"
                        style={{
                          padding: "8px 12px",
                          fontSize: 12.5,
                          border: "1px solid rgba(255,255,255,0.16)",
                        }}
                      >
                        + Add
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div>
                  <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 8 }}>
                    Edit the raw Firestore JSON for <code>users/{editingUser.uid}</code>:
                  </div>
                  <textarea
                    value={jsonText}
                    onChange={(e) => setJsonText(e.target.value)}
                    spellCheck={false}
                    style={{
                      width: "100%",
                      minHeight: 320,
                      background: "#0b0d14",
                      color: "#e2e8f0",
                      border: "1px solid rgba(255,255,255,0.14)",
                      borderRadius: 10,
                      padding: 14,
                      fontFamily: "monospace",
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      resize: "vertical",
                    }}
                  />
                </div>
              )}

              {saveError && (
                <div
                  style={{
                    marginTop: 14,
                    padding: "10px 12px",
                    borderRadius: 8,
                    background: "rgba(239, 68, 68, 0.12)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#fca5a5",
                    fontSize: 12.5,
                  }}
                >
                  {saveError}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 10,
                padding: "14px 22px",
                borderTop: "1px solid rgba(255,255,255,0.08)",
              }}
            >
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                disabled={saving}
                className="btn btn-ghost"
                style={{ padding: "9px 16px", fontSize: 13.5 }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveUser}
                disabled={saving}
                className="btn btn-primary"
                style={{ padding: "9px 20px", fontSize: 13.5, fontWeight: 600 }}
              >
                {saving ? "Saving…" : "Save Changes"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add User by UID Modal */}
      {showAddUid && (
        <div
          className="modal-overlay"
          onClick={(e) => e.target === e.currentTarget && !addingUid && setShowAddUid(false)}
          style={{ zIndex: 10000 }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: 440,
              margin: "0 16px",
              background: "#131620",
              border: "1px solid rgba(255,255,255,0.12)",
              borderRadius: 16,
              padding: 22,
              boxShadow: "0 24px 70px rgba(0,0,0,0.75)",
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: 16,
              }}
            >
              <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: "#fff" }}>
                Add User by UID
              </h2>
              <button
                type="button"
                onClick={() => !addingUid && setShowAddUid(false)}
                aria-label="Close"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  border: "none",
                  background: "transparent",
                  color: "#94a3b8",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <CloseIcon />
              </button>
            </div>
            <form
              onSubmit={handleAddUserByUid}
              style={{ display: "flex", flexDirection: "column", gap: 11 }}
            >
              <input
                type="text"
                placeholder="Firebase User UID (required)"
                value={addUidInput}
                onChange={(e) => setAddUidInput(e.target.value)}
                required
                className="apikey-input"
                style={{ marginBottom: 0, padding: "10px 12px", fontSize: 13.5 }}
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={addEmailInput}
                onChange={(e) => setAddEmailInput(e.target.value)}
                className="apikey-input"
                style={{ marginBottom: 0, padding: "10px 12px", fontSize: 13.5 }}
              />
              <input
                type="text"
                placeholder="Display Name (optional)"
                value={addNameInput}
                onChange={(e) => setAddNameInput(e.target.value)}
                className="apikey-input"
                style={{ marginBottom: 0, padding: "10px 12px", fontSize: 13.5 }}
              />
              {addUidError && (
                <div style={{ fontSize: 12.5, color: "#fca5a5" }}>{addUidError}</div>
              )}
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
                <button
                  type="button"
                  onClick={() => setShowAddUid(false)}
                  disabled={addingUid}
                  className="btn btn-ghost"
                  style={{ padding: "8px 14px", fontSize: 13 }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={addingUid}
                  className="btn btn-primary"
                  style={{ padding: "8px 16px", fontSize: 13, fontWeight: 600 }}
                >
                  {addingUid ? "Adding…" : "Add User"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
