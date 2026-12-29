import {
  doc,
  getDoc,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";

export const OFFICIAL_CONFIG_PATH = ["official", "config"];
export const ANNOUNCEMENTS_COLLECTION = "official_announcements";
export const SUBMISSIONS_COLLECTION = "official_submissions";

export const ANNOUNCEMENT_CATEGORIES = [
  "Platform Update",
  "Domain Notice",
  "Maintenance",
  "Security",
  "Community",
  "General Notice",
];

export const ENQUIRY_CATEGORIES = [
  "General enquiries",
  "Technical support",
  "Legal enquiries",
  "Copyright complaints",
  "Security reports",
  "Business partnerships",
  "Media enquiries",
];

export const REPORT_CATEGORIES = [
  "Fake KinoDrift website",
  "Brand impersonation",
  "Unauthorised logo usage",
  "Fraudulent activity",
  "Copyright infringement",
];

export const DEFAULT_OFFICIAL_CONFIG = {
  officialDomain: "https://kinodrift.vercel.app",
  discordUrl: "https://discord.gg/KjMvJYnnM8",
  telegramUrl: "https://t.me/Malabyte",
  contactEmail: "",
  contactNote: "",
  domainHistory: [
    {
      id: "initial-domain",
      domain: "https://kinodrift.vercel.app",
      status: "Current Official",
      changedAt: "2026-01-01",
      note: "Primary verified KinoDrift website address.",
    },
  ],
};

/**
 * Allows only absolute http/https URLs (rejects javascript:, data:, vbscript:, etc.).
 * Returns normalized string or "" if empty/invalid.
 */
export function sanitizeExternalUrl(raw) {
  if (typeof raw !== "string") return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  try {
    const candidate = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : trimmed.includes(".") && !trimmed.includes(" ")
        ? `https://${trimmed}`
        : "";
    if (!candidate) return "";
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "";
    return parsed.href.replace(/\/$/, "") === parsed.origin
      ? parsed.origin
      : parsed.href;
  } catch {
    return "";
  }
}

export function isValidEmail(raw) {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(trimmed);
}

export function formatFirestoreError(err, fallback = "Operation failed.") {
  const code = err?.code || "";
  if (code === "permission-denied") {
    return "Firestore blocked this action. Make sure your updated firestore.rules are published in Firebase Console and you are signed in with the authorized admin account.";
  }
  if (code === "unavailable") {
    return "Unable to reach the database right now. Please check your connection and try again.";
  }
  return err?.message || fallback;
}

function normalizeConfig(data) {
  if (!data || typeof data !== "object") {
    return { ...DEFAULT_OFFICIAL_CONFIG };
  }
  const safeDomain =
    sanitizeExternalUrl(data.officialDomain) ||
    DEFAULT_OFFICIAL_CONFIG.officialDomain;
  const safeHistory = Array.isArray(data.domainHistory)
    ? data.domainHistory
        .filter((entry) => entry && typeof entry === "object")
        .map((entry, idx) => ({
          id:
            typeof entry.id === "string" && entry.id.trim()
              ? entry.id.trim()
              : `domain-${idx}`,
          domain: sanitizeExternalUrl(entry.domain) || String(entry.domain || "").trim(),
          status: String(entry.status || "Historical").trim().slice(0, 48),
          changedAt: String(entry.changedAt || "").trim().slice(0, 32),
          note: String(entry.note || "").trim().slice(0, 280),
        }))
        .filter((entry) => entry.domain)
    : DEFAULT_OFFICIAL_CONFIG.domainHistory;

  const safeEmail =
    typeof data.contactEmail === "string" && isValidEmail(data.contactEmail)
      ? data.contactEmail.trim()
      : "";

  return {
    officialDomain: safeDomain,
    discordUrl:
      sanitizeExternalUrl(data.discordUrl) || DEFAULT_OFFICIAL_CONFIG.discordUrl,
    telegramUrl:
      sanitizeExternalUrl(data.telegramUrl) || DEFAULT_OFFICIAL_CONFIG.telegramUrl,
    contactEmail: safeEmail,
    contactNote:
      typeof data.contactNote === "string"
        ? data.contactNote.trim().slice(0, 360)
        : "",
    domainHistory:
      safeHistory.length > 0
        ? safeHistory
        : DEFAULT_OFFICIAL_CONFIG.domainHistory,
  };
}

export async function fetchOfficialConfig() {
  try {
    const ref = doc(db, OFFICIAL_CONFIG_PATH[0], OFFICIAL_CONFIG_PATH[1]);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      return { config: { ...DEFAULT_OFFICIAL_CONFIG }, exists: false, error: null };
    }
    return { config: normalizeConfig(snap.data()), exists: true, error: null };
  } catch (err) {
    return {
      config: { ...DEFAULT_OFFICIAL_CONFIG },
      exists: false,
      error: formatFirestoreError(err, "Could not load official configuration."),
    };
  }
}

export async function saveOfficialConfig(updates) {
  const safeDomain = sanitizeExternalUrl(updates.officialDomain);
  if (!safeDomain) {
    throw new Error("Please enter a valid https:// or http:// official domain URL.");
  }

  const rawDiscord = (updates.discordUrl || "").trim();
  const safeDiscord = rawDiscord ? sanitizeExternalUrl(rawDiscord) : "";
  if (rawDiscord && !safeDiscord) {
    throw new Error("Discord URL must start with https:// or http://.");
  }

  const rawTelegram = (updates.telegramUrl || "").trim();
  const safeTelegram = rawTelegram ? sanitizeExternalUrl(rawTelegram) : "";
  if (rawTelegram && !safeTelegram) {
    throw new Error("Telegram URL must start with https:// or http://.");
  }

  const rawEmail = (updates.contactEmail || "").trim();
  if (rawEmail && !isValidEmail(rawEmail)) {
    throw new Error("Please enter a valid contact email address or leave it blank.");
  }

  const cleanHistory = Array.isArray(updates.domainHistory)
    ? updates.domainHistory
        .map((entry, idx) => ({
          id:
            typeof entry.id === "string" && entry.id.trim()
              ? entry.id.trim()
              : `domain-${Date.now()}-${idx}`,
          domain: sanitizeExternalUrl(entry.domain),
          status: String(entry.status || "Historical").trim().slice(0, 48),
          changedAt: String(entry.changedAt || "").trim().slice(0, 32),
          note: String(entry.note || "").trim().slice(0, 280),
        }))
        .filter((entry) => entry.domain)
    : [];

  const payload = {
    officialDomain: safeDomain,
    discordUrl: safeDiscord,
    telegramUrl: safeTelegram,
    contactEmail: rawEmail,
    contactNote: String(updates.contactNote || "").trim().slice(0, 360),
    domainHistory:
      cleanHistory.length > 0
        ? cleanHistory
        : [
            {
              id: `domain-${Date.now()}`,
              domain: safeDomain,
              status: "Current Official",
              changedAt: new Date().toISOString().slice(0, 10),
              note: "Primary verified KinoDrift website address.",
            },
          ],
    updatedAt: serverTimestamp(),
  };

  try {
    const ref = doc(db, OFFICIAL_CONFIG_PATH[0], OFFICIAL_CONFIG_PATH[1]);
    await setDoc(ref, payload, { merge: true });
    return normalizeConfig(payload);
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to save official settings."));
  }
}

export async function fetchOfficialAnnouncements() {
  try {
    const q = query(
      collection(db, ANNOUNCEMENTS_COLLECTION),
      orderBy("date", "desc"),
    );
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => ({
      id: d.id,
      ...d.data(),
    }));
    items.sort((a, b) => {
      const dateCmp = String(b.date || "").localeCompare(String(a.date || ""));
      if (dateCmp !== 0) return dateCmp;
      const aTs = a.createdAt?.seconds || 0;
      const bTs = b.createdAt?.seconds || 0;
      return bTs - aTs;
    });
    return { items, error: null };
  } catch {
    // Fallback without orderBy in case index/field isn't present yet
    try {
      const snap = await getDocs(collection(db, ANNOUNCEMENTS_COLLECTION));
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      return { items, error: null };
    } catch (err) {
      return {
        items: [],
        error: formatFirestoreError(err, "Could not load announcements."),
      };
    }
  }
}

export async function createAnnouncement(data, authorUid = "") {
  const title = String(data.title || "").trim().slice(0, 160);
  const date =
    String(data.date || "").trim().slice(0, 20) ||
    new Date().toISOString().slice(0, 10);
  const category = String(data.category || "General Notice").trim().slice(0, 48);
  const description = String(data.description || "").trim().slice(0, 2400);

  if (!title) throw new Error("Announcement title is required.");
  if (!description) throw new Error("Announcement description is required.");

  try {
    const ref = await addDoc(collection(db, ANNOUNCEMENTS_COLLECTION), {
      title,
      date,
      category,
      description,
      authorUid: authorUid || "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: ref.id,
      title,
      date,
      category,
      description,
      authorUid: authorUid || "",
    };
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to publish announcement."));
  }
}

export async function updateAnnouncement(id, data) {
  if (!id) throw new Error("Missing announcement ID.");
  const title = String(data.title || "").trim().slice(0, 160);
  const date = String(data.date || "").trim().slice(0, 20);
  const category = String(data.category || "General Notice").trim().slice(0, 48);
  const description = String(data.description || "").trim().slice(0, 2400);

  if (!title) throw new Error("Announcement title is required.");
  if (!date) throw new Error("Announcement date is required.");
  if (!description) throw new Error("Announcement description is required.");

  try {
    await updateDoc(doc(db, ANNOUNCEMENTS_COLLECTION, id), {
      title,
      date,
      category,
      description,
      updatedAt: serverTimestamp(),
    });
    return { id, title, date, category, description };
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to update announcement."));
  }
}

export async function deleteAnnouncement(id) {
  if (!id) throw new Error("Missing announcement ID.");
  try {
    await deleteDoc(doc(db, ANNOUNCEMENTS_COLLECTION, id));
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to delete announcement."));
  }
}

export async function submitOfficialForm(payload) {
  const type = payload.type === "report" ? "report" : "contact";
  const name = String(payload.name || "").trim().slice(0, 120);
  const email = String(payload.email || "").trim().slice(0, 160);
  const subject = String(payload.subject || "").trim().slice(0, 180);
  const category = String(payload.category || "").trim().slice(0, 80);
  const message = String(payload.message || "").trim().slice(0, 4000);
  const rawTarget = String(payload.targetUrl || "").trim();
  const targetUrl = rawTarget ? sanitizeExternalUrl(rawTarget) : "";

  if (name.length < 2) throw new Error("Please enter your name.");
  if (!isValidEmail(email)) throw new Error("Please enter a valid email address.");
  if (subject.length < 3) throw new Error("Please enter a brief subject.");
  if (!category) throw new Error("Please choose a category.");
  if (message.length < 10) {
    throw new Error("Please provide at least a short description in your message.");
  }
  if (rawTarget && !targetUrl) {
    throw new Error("The reported URL must start with https:// or http://.");
  }

  const docData = {
    type,
    name,
    email,
    subject,
    category,
    message,
    targetUrl,
    status: "open",
    userUid: payload.userUid ? String(payload.userUid).slice(0, 128) : "",
    createdAt: serverTimestamp(),
    submittedAtMs: Date.now(),
  };

  try {
    const ref = await addDoc(collection(db, SUBMISSIONS_COLLECTION), docData);
    return { id: ref.id };
  } catch (err) {
    throw new Error(
      formatFirestoreError(
        err,
        "Unable to submit your message right now. Please try again later.",
      ),
    );
  }
}

export async function fetchOfficialSubmissions() {
  try {
    const snap = await getDocs(collection(db, SUBMISSIONS_COLLECTION));
    const items = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => {
        const aMs =
          typeof a.submittedAtMs === "number"
            ? a.submittedAtMs
            : (a.createdAt?.seconds || 0) * 1000;
        const bMs =
          typeof b.submittedAtMs === "number"
            ? b.submittedAtMs
            : (b.createdAt?.seconds || 0) * 1000;
        return bMs - aMs;
      });
    return { items, error: null };
  } catch (err) {
    return {
      items: [],
      error: formatFirestoreError(err, "Could not load submissions."),
    };
  }
}

export async function updateSubmissionStatus(id, status) {
  if (!id) throw new Error("Missing submission ID.");
  if (!["open", "reviewed", "resolved"].includes(status)) {
    throw new Error("Invalid status.");
  }
  try {
    await updateDoc(doc(db, SUBMISSIONS_COLLECTION, id), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to update status."));
  }
}

export async function deleteSubmission(id) {
  if (!id) throw new Error("Missing submission ID.");
  try {
    await deleteDoc(doc(db, SUBMISSIONS_COLLECTION, id));
  } catch (err) {
    throw new Error(formatFirestoreError(err, "Failed to delete submission."));
  }
}
