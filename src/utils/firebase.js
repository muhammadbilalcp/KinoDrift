import { initializeApp } from "firebase/app";
import { getAnalytics, isSupported as isAnalyticsSupported } from "firebase/analytics";
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithCustomToken,
  updateProfile,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
} from "firebase/auth";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBX6x-1rzNJkEzvnUgYPzw6uhO9PmFqO5E",
  authDomain: "kinodrift8.firebaseapp.com",
  projectId: "kinodrift8",
  storageBucket: "kinodrift8.firebasestorage.app",
  messagingSenderId: "598160389291",
  appId: "1:598160389291:web:57a0f26d26976d922973ee",
  measurementId: "G-CEYV1JEC4T",
};

// Admin access gate for the secret /admin dashboard and /official management panel
export const ADMIN_UID = "PASTE_YOUR_UID_HERE";
export const OWNER_ADMIN_EMAIL = "mongolance080@gmail.com";
export const SCOPED_ADMIN_EMAIL = "offscreenstudios87@gmail.com";
export const ADMIN_EMAILS = [OWNER_ADMIN_EMAIL, SCOPED_ADMIN_EMAIL];
export const ADMIN_EMAIL = OWNER_ADMIN_EMAIL;

// Scoped admin (offscreenstudios87@gmail.com) sees ONLY users who sign up from this moment onwards.
export const SCOPED_ADMIN_SINCE_ISO = "2026-12-29T11:17:38.000Z";
export const SCOPED_ADMIN_SINCE_MS = 1798543058000;

export function isOwnerAdmin(user) {
  if (!user || user.provider === "discord") return false;
  if (ADMIN_UID && ADMIN_UID !== "PASTE_YOUR_UID_HERE" && user.uid === ADMIN_UID) {
    return true;
  }
  if (user.uid && user.uid.startsWith("discord_")) {
    return false;
  }
  return (
    Boolean(user.email) &&
    user.email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase()
  );
}

export function isScopedAdmin(user) {
  if (!user || user.provider === "discord") return false;
  if (user.uid && user.uid.startsWith("discord_")) return false;
  return (
    Boolean(user.email) &&
    user.email.toLowerCase() === SCOPED_ADMIN_EMAIL.toLowerCase()
  );
}

export function isAdminUser(user) {
  return isOwnerAdmin(user) || isScopedAdmin(user);
}

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

// Initialize Analytics safely in supported browser environments only
export let analytics = null;
if (typeof window !== "undefined") {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported) analytics = getAnalytics(app);
    })
    .catch(() => {});
}

// Automatically save or update user profile metadata in Firestore `users/{uid}`
export async function syncUserProfile(user, { isNewUser = false } = {}) {
  if (!user?.uid) return;
  try {
    const payload = {
      uid: user.uid,
      email: user.email || "",
      displayName: user.displayName || "",
      photoURL: user.photoURL || "",
      lastLogin: serverTimestamp(),
    };
    const metaCreatedMs = Date.parse(user.metadata?.creationTime || "");
    if (isNewUser || (!Number.isNaN(metaCreatedMs) && metaCreatedMs >= SCOPED_ADMIN_SINCE_MS)) {
      payload.createdAtMs = !Number.isNaN(metaCreatedMs)
        ? metaCreatedMs
        : Date.now();
      payload.createdAt = new Date(payload.createdAtMs).toISOString();
    }
    await setDoc(doc(db, "users", user.uid), payload, { merge: true });
  } catch {
    // Ignore silently if Firestore rules/network temporarily prevent writing
  }
}

export async function checkRedirectSignIn() {
  try {
    const result = await getRedirectResult(auth);
    if (result?.user) {
      await syncUserProfile(result.user);
      return result.user;
    }
    return null;
  } catch (err) {
    throw err;
  }
}

export async function signInWithGoogle() {
  try {
    const result = await signInWithPopup(auth, googleProvider);
    await syncUserProfile(result.user);
    return result.user;
  } catch (err) {
    // If browser blocks popups or environment forbids popups, fall back to redirect
    if (
      err?.code === "auth/popup-blocked" ||
      err?.code === "auth/operation-not-supported-in-this-environment"
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw err;
  }
}

export async function signUpWithEmail(email, password, displayName = "") {
  const result = await createUserWithEmailAndPassword(auth, email, password);
  if (displayName.trim()) {
    await updateProfile(result.user, { displayName: displayName.trim() });
    await result.user.reload();
  }
  const finalUser = auth.currentUser || result.user;
  await syncUserProfile(finalUser, { isNewUser: true });
  return finalUser;
}

export async function signInWithEmail(email, password) {
  const result = await signInWithEmailAndPassword(auth, email, password);
  await syncUserProfile(result.user);
  return result.user;
}

export async function resetPassword(email) {
  await sendPasswordResetEmail(auth, email);
}

export async function signInWithFirebaseCustomToken(customToken) {
  const result = await signInWithCustomToken(auth, customToken);
  await syncUserProfile(result.user);
  return result.user;
}

export async function logOut() {
  await signOut(auth);
}

export function onAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export function formatAuthError(err) {
  const code = err?.code || "";
  switch (code) {
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/user-disabled":
      return "This account has been disabled.";
    case "auth/user-not-found":
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Incorrect email or password.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Password should be at least 6 characters long.";
    case "auth/popup-closed-by-user":
      return "Sign-in popup was closed before completing.";
    case "auth/popup-blocked":
      return "Popup was blocked by your browser. Redirecting to Google Sign-In…";
    case "auth/unauthorized-domain":
      return `Domain "${typeof window !== "undefined" ? window.location.hostname : "this domain"}" is not authorized yet. Add it in Firebase Console → Authentication → Settings → Authorized domains.`;
    case "auth/operation-not-allowed":
      return "Enable Email/Password and Google providers in Firebase Console → Authentication → Sign-in method.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error. Check your internet connection and try again.";
    default:
      return err?.message || "Authentication failed. Please try again.";
  }
}

// Firestore cloud sync for Watchlist, History, Progress, Watched
export async function loadUserCloudData(uid) {
  if (!uid) return null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    return snap.exists() ? snap.data() : null;
  } catch {
    return null;
  }
}

function stripUndefined(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map(stripUndefined);
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (v !== undefined) out[k] = stripUndefined(v);
  }
  return out;
}

export async function saveUserDiscordId(uid, discordId, meta = {}) {
  if (!uid || !discordId) return;
  try {
    await setDoc(
      doc(db, "users", uid),
      stripUndefined({
        uid,
        discordId: String(discordId),
        discordUsername: meta.displayName || meta.discordUsername || "",
        discordAvatar: meta.photoURL || meta.discordAvatar || "",
        discordLinkedAt: Date.now(),
        updatedAt: Date.now(),
      }),
      { merge: true },
    );
  } catch {
    // Silently ignore if Firestore rules/network temporarily disallow write
  }
}

export async function saveUserCloudData(uid, data) {
  if (!uid) return;
  try {
    await setDoc(
      doc(db, "users", uid),
      stripUndefined({
        ...data,
        updatedAt: Date.now(),
      }),
      { merge: true },
    );
  } catch {
    // Silently ignore if Firestore isn't provisioned/rules disallow write yet
  }
}

// One-time cleanup of the 4 previously seeded placeholder docs (runs once per browser)
const REMOVED_SEED_UIDS = [
  "LHqZX8UpQRNhPoXIIjXwwxyW8uh2",
  "NMNOGc2vowMPnaN0EivpXqUlPdC3",
  "xrVWBXOq0xNFnMDzBNsdQ6DM2S63",
  "9wA9YHYo7QTQPipnv0iybjcZe0w1",
];

export async function cleanupRemovedSeedUsers() {
  if (typeof window !== "undefined" && localStorage.getItem("kd_removed_seed_4_v1")) {
    return;
  }
  await Promise.all(
    REMOVED_SEED_UIDS.map((uid) => deleteDoc(doc(db, "users", uid)).catch(() => {})),
  );
  if (typeof window !== "undefined") {
    localStorage.setItem("kd_removed_seed_4_v1", "1");
  }
}

// Admin helpers: list, update, and delete documents in `users` collection
export async function fetchAllUsers() {
  const snapshot = await getDocs(collection(db, "users"));
  return snapshot.docs.map((d) => ({
    uid: d.id,
    ...d.data(),
  }));
}

export async function fetchScopedUsers(sinceMs = SCOPED_ADMIN_SINCE_MS) {
  const q = query(
    collection(db, "users"),
    where("createdAtMs", ">=", sinceMs),
  );
  const snapshot = await getDocs(q);
  return snapshot.docs.map((d) => ({
    uid: d.id,
    ...d.data(),
  }));
}

export async function updateUserDocument(uid, data, { replace = false } = {}) {
  if (!uid) throw new Error("Missing user UID");
  const payload = {
    ...data,
    uid,
    updatedAt: Date.now(),
  };
  await setDoc(doc(db, "users", uid), payload, replace ? {} : { merge: true });
  return payload;
}

export async function deleteUserDocument(uid) {
  if (!uid) throw new Error("Missing user UID");
  await deleteDoc(doc(db, "users", uid));
}
