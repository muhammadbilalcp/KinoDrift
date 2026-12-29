import { useState, useEffect, useCallback } from "react";
import {
  ANNOUNCEMENT_CATEGORIES,
  createAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  saveOfficialConfig,
  fetchOfficialSubmissions,
  updateSubmissionStatus,
  deleteSubmission,
  sanitizeExternalUrl,
} from "../utils/officialData";

const EMPTY_ANN = {
  title: "",
  date: new Date().toISOString().slice(0, 10),
  category: ANNOUNCEMENT_CATEGORIES[0],
  description: "",
};

const EMPTY_HISTORY_ROW = {
  domain: "",
  status: "Previous Official",
  changedAt: new Date().toISOString().slice(0, 10),
  note: "",
};

function formatDateMs(item) {
  const ms =
    typeof item?.submittedAtMs === "number"
      ? item.submittedAtMs
      : item?.createdAt?.seconds
        ? item.createdAt.seconds * 1000
        : 0;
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
    return "—";
  }
}

export default function OfficialAdminPanel({
  user,
  initialTab = "announcements",
  config,
  announcements,
  onConfigSaved,
  onAnnouncementsChanged,
  onClose,
  onToast,
}) {
  const [tab, setTab] = useState(initialTab);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // Announcements state
  const [editingAnnId, setEditingAnnId] = useState(null);
  const [annForm, setAnnForm] = useState(EMPTY_ANN);

  // Config & domain history state
  const [domainInput, setDomainInput] = useState(config.officialDomain || "");
  const [discordInput, setDiscordInput] = useState(config.discordUrl || "");
  const [telegramInput, setTelegramInput] = useState(config.telegramUrl || "");
  const [contactEmailInput, setContactEmailInput] = useState(config.contactEmail || "");
  const [contactNoteInput, setContactNoteInput] = useState(config.contactNote || "");
  const [historyRows, setHistoryRows] = useState(config.domainHistory || []);
  const [newHistoryRow, setNewHistoryRow] = useState(EMPTY_HISTORY_ROW);

  // Submissions state
  const [submissions, setSubmissions] = useState([]);
  const [subLoading, setSubLoading] = useState(false);
  const [subError, setSubError] = useState("");
  const [subFilter, setSubFilter] = useState("all"); // all | contact | report

  useEffect(() => {
    setDomainInput(config.officialDomain || "");
    setDiscordInput(config.discordUrl || "");
    setTelegramInput(config.telegramUrl || "");
    setContactEmailInput(config.contactEmail || "");
    setContactNoteInput(config.contactNote || "");
    setHistoryRows(config.domainHistory || []);
  }, [config]);

  const loadSubmissions = useCallback(async () => {
    setSubLoading(true);
    setSubError("");
    const res = await fetchOfficialSubmissions();
    setSubmissions(res.items);
    if (res.error) setSubError(res.error);
    setSubLoading(false);
  }, []);

  useEffect(() => {
    if (tab === "submissions") {
      loadSubmissions();
    }
  }, [tab, loadSubmissions]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSaveAnnouncement = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      if (editingAnnId) {
        const updated = await updateAnnouncement(editingAnnId, annForm);
        onAnnouncementsChanged(
          announcements.map((a) => (a.id === editingAnnId ? { ...a, ...updated } : a)),
        );
        onToast("Announcement updated.");
      } else {
        const created = await createAnnouncement(annForm, user?.uid || "");
        onAnnouncementsChanged([created, ...announcements]);
        onToast("Announcement published.");
      }
      setEditingAnnId(null);
      setAnnForm({
        ...EMPTY_ANN,
        date: new Date().toISOString().slice(0, 10),
      });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleEditAnnouncement = (item) => {
    setEditingAnnId(item.id);
    setError("");
    setAnnForm({
      title: item.title || "",
      date: item.date || new Date().toISOString().slice(0, 10),
      category: item.category || ANNOUNCEMENT_CATEGORIES[0],
      description: item.description || "",
    });
  };

  const handleDeleteAnnouncement = async (id) => {
    setError("");
    setSaving(true);
    try {
      await deleteAnnouncement(id);
      onAnnouncementsChanged(announcements.filter((a) => a.id !== id));
      if (editingAnnId === id) {
        setEditingAnnId(null);
        setAnnForm(EMPTY_ANN);
      }
      onToast("Announcement removed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddHistoryEntry = () => {
    setError("");
    const safeUrl = sanitizeExternalUrl(newHistoryRow.domain);
    if (!safeUrl) {
      setError("Enter a valid domain URL (starting with https:// or http://) before adding.");
      return;
    }
    const next = [
      {
        id: `domain-${Date.now()}`,
        domain: safeUrl,
        status: newHistoryRow.status.trim() || "Previous Official",
        changedAt: newHistoryRow.changedAt || new Date().toISOString().slice(0, 10),
        note: newHistoryRow.note.trim(),
      },
      ...historyRows,
    ];
    setHistoryRows(next);
    setNewHistoryRow({
      ...EMPTY_HISTORY_ROW,
      changedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleRemoveHistoryEntry = (id) => {
    setHistoryRows(historyRows.filter((row) => row.id !== id));
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setError("");
    setSaving(true);
    try {
      const normalizedDomain = sanitizeExternalUrl(domainInput);
      let nextHistory = [...historyRows];
      if (
        normalizedDomain &&
        normalizedDomain !== config.officialDomain &&
        !nextHistory.some(
          (row) =>
            sanitizeExternalUrl(row.domain) === normalizedDomain &&
            row.status.toLowerCase().includes("current"),
        )
      ) {
        nextHistory = [
          {
            id: `domain-${Date.now()}`,
            domain: normalizedDomain,
            status: "Current Official",
            changedAt: new Date().toISOString().slice(0, 10),
            note: "Updated official domain.",
          },
          ...nextHistory.map((row) =>
            row.status.toLowerCase().includes("current")
              ? { ...row, status: "Previous Official" }
              : row,
          ),
        ];
      }

      const saved = await saveOfficialConfig({
        officialDomain: domainInput,
        discordUrl: discordInput,
        telegramUrl: telegramInput,
        contactEmail: contactEmailInput,
        contactNote: contactNoteInput,
        domainHistory: nextHistory,
      });
      setHistoryRows(saved.domainHistory);
      onConfigSaved(saved);
      onToast("Official page settings saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmissionStatus = async (id, status) => {
    setSubError("");
    try {
      await updateSubmissionStatus(id, status);
      setSubmissions((prev) =>
        prev.map((item) => (item.id === id ? { ...item, status } : item)),
      );
      onToast(`Marked as ${status}.`);
    } catch (err) {
      setSubError(err.message);
    }
  };

  const handleDeleteSubmission = async (id) => {
    setSubError("");
    try {
      await deleteSubmission(id);
      setSubmissions((prev) => prev.filter((item) => item.id !== id));
      onToast("Submission deleted.");
    } catch (err) {
      setSubError(err.message);
    }
  };

  const filteredSubmissions = submissions.filter((item) => {
    if (subFilter === "all") return true;
    return item.type === subFilter;
  });

  return (
    <div
      className="kdo-admin-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Manage KinoDrift Official"
      onClick={onClose}
    >
      <div className="kdo-admin-panel" onClick={(e) => e.stopPropagation()}>
        <div className="kdo-admin-head">
          <div>
            <h2 className="kdo-admin-title">Manage Official Page</h2>
            <div style={{ fontSize: 12.5, color: "var(--kdo-text-3)" }}>
              Signed in as {user?.email || "Administrator"}
            </div>
          </div>
          <button
            type="button"
            className="kdo-btn kdo-btn-secondary kdo-btn-sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="kdo-admin-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "announcements"}
            className={`kdo-admin-tab${tab === "announcements" ? " active" : ""}`}
            onClick={() => {
              setTab("announcements");
              setError("");
            }}
          >
            Announcements
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "settings"}
            className={`kdo-admin-tab${tab === "settings" ? " active" : ""}`}
            onClick={() => {
              setTab("settings");
              setError("");
            }}
          >
            Domain & Channels
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "submissions"}
            className={`kdo-admin-tab${tab === "submissions" ? " active" : ""}`}
            onClick={() => {
              setTab("submissions");
              setError("");
            }}
          >
            Reports & Messages
          </button>
        </div>

        <div className="kdo-admin-body">
          {error && <div className="kdo-feedback kdo-feedback-error">{error}</div>}

          {tab === "announcements" && (
            <>
              <form className="kdo-admin-card" onSubmit={handleSaveAnnouncement}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {editingAnnId ? "Edit Announcement" : "Publish New Announcement"}
                </div>

                <div className="kdo-field">
                  <label htmlFor="ann-title">Title</label>
                  <input
                    id="ann-title"
                    className="kdo-input"
                    value={annForm.title}
                    onChange={(e) => setAnnForm({ ...annForm, title: e.target.value })}
                    placeholder="Official update headline"
                    maxLength={160}
                    required
                  />
                </div>

                <div className="kdo-form-row">
                  <div className="kdo-field">
                    <label htmlFor="ann-date">Date</label>
                    <input
                      id="ann-date"
                      type="date"
                      className="kdo-input"
                      value={annForm.date}
                      onChange={(e) => setAnnForm({ ...annForm, date: e.target.value })}
                      required
                    />
                  </div>
                  <div className="kdo-field">
                    <label htmlFor="ann-category">Category</label>
                    <select
                      id="ann-category"
                      className="kdo-select"
                      value={annForm.category}
                      onChange={(e) => setAnnForm({ ...annForm, category: e.target.value })}
                    >
                      {ANNOUNCEMENT_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="kdo-field">
                  <label htmlFor="ann-desc">Description</label>
                  <textarea
                    id="ann-desc"
                    className="kdo-textarea"
                    value={annForm.description}
                    onChange={(e) =>
                      setAnnForm({ ...annForm, description: e.target.value })
                    }
                    placeholder="Write the verified update details."
                    maxLength={2400}
                    required
                  />
                </div>

                <div className="kdo-admin-row-actions">
                  <button
                    type="submit"
                    className="kdo-btn kdo-btn-primary kdo-btn-sm"
                    disabled={saving}
                  >
                    {saving
                      ? "Saving..."
                      : editingAnnId
                        ? "Update Announcement"
                        : "Publish Announcement"}
                  </button>
                  {editingAnnId && (
                    <button
                      type="button"
                      className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                      onClick={() => {
                        setEditingAnnId(null);
                        setAnnForm(EMPTY_ANN);
                      }}
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>
              </form>

              <div style={{ fontSize: 12, letterSpacing: "0.12em", textTransform: "uppercase", color: "var(--kdo-text-3)" }}>
                Published ({announcements.length})
              </div>

              {announcements.length === 0 ? (
                <div className="kdo-empty-state">
                  No announcements have been published yet.
                </div>
              ) : (
                announcements.map((item) => (
                  <div key={item.id} className="kdo-admin-card">
                    <div className="kdo-admin-item-head">
                      <div>
                        <div className="kdo-meta-line">
                          <span className="kdo-announcement-cat">{item.category}</span>
                          <span>{item.date || "Undated"}</span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>
                          {item.title}
                        </div>
                      </div>
                      <div className="kdo-admin-row-actions">
                        <button
                          type="button"
                          className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                          onClick={() => handleEditAnnouncement(item)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="kdo-btn kdo-btn-danger kdo-btn-sm"
                          disabled={saving}
                          onClick={() => handleDeleteAnnouncement(item.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: 14, color: "var(--kdo-text-2)", whiteSpace: "pre-line" }}>
                      {item.description}
                    </p>
                  </div>
                ))
              )}
            </>
          )}

          {tab === "settings" && (
            <form className="kdo-admin-card" onSubmit={handleSaveSettings}>
              <div className="kdo-field">
                <label htmlFor="cfg-domain">Official Website Domain</label>
                <input
                  id="cfg-domain"
                  className="kdo-input"
                  value={domainInput}
                  onChange={(e) => setDomainInput(e.target.value)}
                  placeholder="https://kinodrift.vercel.app"
                  required
                />
                <span style={{ fontSize: 12.5, color: "var(--kdo-text-3)" }}>
                  Changing this automatically marks the previous domain as Previous Official in Domain History.
                </span>
              </div>

              <div className="kdo-form-row">
                <div className="kdo-field">
                  <label htmlFor="cfg-discord">Discord Invite URL</label>
                  <input
                    id="cfg-discord"
                    className="kdo-input"
                    value={discordInput}
                    onChange={(e) => setDiscordInput(e.target.value)}
                    placeholder="https://discord.gg/..."
                  />
                </div>
                <div className="kdo-field">
                  <label htmlFor="cfg-telegram">Telegram Channel URL</label>
                  <input
                    id="cfg-telegram"
                    className="kdo-input"
                    value={telegramInput}
                    onChange={(e) => setTelegramInput(e.target.value)}
                    placeholder="https://t.me/..."
                  />
                </div>
              </div>

              <hr className="kdo-admin-divider" />

              <div className="kdo-form-row">
                <div className="kdo-field">
                  <label htmlFor="cfg-email">Public Contact Email (Optional)</label>
                  <input
                    id="cfg-email"
                    type="email"
                    className="kdo-input"
                    value={contactEmailInput}
                    onChange={(e) => setContactEmailInput(e.target.value)}
                    placeholder="Leave blank if using form only"
                  />
                </div>
                <div className="kdo-field">
                  <label htmlFor="cfg-note">Contact Note (Optional)</label>
                  <input
                    id="cfg-note"
                    className="kdo-input"
                    value={contactNoteInput}
                    onChange={(e) => setContactNoteInput(e.target.value)}
                    placeholder="e.g. Response times or enquiry note"
                    maxLength={360}
                  />
                </div>
              </div>

              <hr className="kdo-admin-divider" />

              <div style={{ fontSize: 13.5, fontWeight: 600 }}>Domain History</div>
              {historyRows.map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 12,
                    padding: "10px 0",
                    borderBottom: "1px solid var(--kdo-border)",
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, color: "var(--kdo-text)", wordBreak: "break-all" }}>
                      {row.domain}
                    </div>
                    <div className="kdo-meta-line" style={{ marginTop: 2 }}>
                      <span>{row.status}</span>
                      {row.changedAt && <span>{row.changedAt}</span>}
                    </div>
                    {row.note && (
                      <div style={{ fontSize: 13, color: "var(--kdo-text-3)", marginTop: 2 }}>
                        {row.note}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="kdo-btn kdo-btn-danger kdo-btn-sm"
                    onClick={() => handleRemoveHistoryEntry(row.id)}
                  >
                    Remove
                  </button>
                </div>
              ))}

              <div className="kdo-form-row" style={{ marginTop: 6 }}>
                <div className="kdo-field">
                  <label htmlFor="hist-domain">Add History Domain</label>
                  <input
                    id="hist-domain"
                    className="kdo-input"
                    value={newHistoryRow.domain}
                    onChange={(e) =>
                      setNewHistoryRow({ ...newHistoryRow, domain: e.target.value })
                    }
                    placeholder="https://..."
                  />
                </div>
                <div className="kdo-field">
                  <label htmlFor="hist-status">Status Label</label>
                  <input
                    id="hist-status"
                    className="kdo-input"
                    value={newHistoryRow.status}
                    onChange={(e) =>
                      setNewHistoryRow({ ...newHistoryRow, status: e.target.value })
                    }
                    placeholder="Previous Official"
                  />
                </div>
              </div>
              <div className="kdo-form-row">
                <div className="kdo-field">
                  <label htmlFor="hist-date">Date</label>
                  <input
                    id="hist-date"
                    type="date"
                    className="kdo-input"
                    value={newHistoryRow.changedAt}
                    onChange={(e) =>
                      setNewHistoryRow({ ...newHistoryRow, changedAt: e.target.value })
                    }
                  />
                </div>
                <div className="kdo-field">
                  <label htmlFor="hist-note">Note</label>
                  <input
                    id="hist-note"
                    className="kdo-input"
                    value={newHistoryRow.note}
                    onChange={(e) =>
                      setNewHistoryRow({ ...newHistoryRow, note: e.target.value })
                    }
                    placeholder="Reason for change"
                  />
                </div>
              </div>

              <div className="kdo-admin-row-actions">
                <button
                  type="button"
                  className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                  onClick={handleAddHistoryEntry}
                >
                  Add Entry to History
                </button>
                <button
                  type="submit"
                  className="kdo-btn kdo-btn-primary kdo-btn-sm"
                  disabled={saving}
                >
                  {saving ? "Saving..." : "Save Domain & Channels"}
                </button>
              </div>
            </form>
          )}

          {tab === "submissions" && (
            <>
              <div className="kdo-admin-row-actions" style={{ justifyContent: "space-between" }}>
                <div className="kdo-admin-row-actions">
                  {[
                    ["all", "All"],
                    ["report", "Brand Reports"],
                    ["contact", "Contact Enquiries"],
                  ].map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`kdo-filter-btn${subFilter === val ? " active" : ""}`}
                      onClick={() => setSubFilter(val)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="kdo-btn kdo-btn-secondary kdo-btn-sm"
                  onClick={loadSubmissions}
                  disabled={subLoading}
                >
                  {subLoading ? "Refreshing..." : "Refresh"}
                </button>
              </div>

              {subError && <div className="kdo-feedback kdo-feedback-error">{subError}</div>}

              {subLoading ? (
                <div className="kdo-empty-state">Loading submissions…</div>
              ) : filteredSubmissions.length === 0 ? (
                <div className="kdo-empty-state">No submissions found.</div>
              ) : (
                filteredSubmissions.map((item) => (
                  <div key={item.id} className="kdo-admin-card">
                    <div className="kdo-admin-item-head">
                      <div>
                        <div className="kdo-meta-line">
                          <span className="kdo-announcement-cat">
                            {item.type === "report" ? "Brand Report" : "Contact"}
                          </span>
                          <span>{item.category}</span>
                          <span>{item.status || "open"}</span>
                          <span>{formatDateMs(item)}</span>
                        </div>
                        <div style={{ fontSize: 16, fontWeight: 600, marginTop: 4 }}>
                          {item.subject}
                        </div>
                        <div style={{ fontSize: 13, color: "var(--kdo-text-3)", marginTop: 2 }}>
                          {item.name} · {item.email}
                        </div>
                      </div>
                    </div>

                    {item.targetUrl && (
                      <div style={{ fontSize: 13.5, color: "var(--kdo-text-2)", wordBreak: "break-all" }}>
                        Reported URL:{" "}
                        <a
                          href={sanitizeExternalUrl(item.targetUrl) || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ color: "#fca5a5" }}
                        >
                          {item.targetUrl}
                        </a>
                      </div>
                    )}

                    <p
                      style={{
                        margin: 0,
                        fontSize: 14,
                        color: "var(--kdo-text-2)",
                        whiteSpace: "pre-line",
                      }}
                    >
                      {item.message}
                    </p>

                    <div className="kdo-admin-row-actions">
                      <select
                        className="kdo-select"
                        style={{ width: "auto", padding: "6px 10px", fontSize: 13 }}
                        value={item.status || "open"}
                        aria-label="Update submission status"
                        onChange={(e) => handleSubmissionStatus(item.id, e.target.value)}
                      >
                        <option value="open">Open</option>
                        <option value="reviewed">Reviewed</option>
                        <option value="resolved">Resolved</option>
                      </select>
                      <button
                        type="button"
                        className="kdo-btn kdo-btn-danger kdo-btn-sm"
                        onClick={() => handleDeleteSubmission(item.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
