const admin = require("firebase-admin");

let initError = null;

function parseServiceAccount() {
  const raw =
    typeof process.env.FIREBASE_SERVICE_ACCOUNT_KEY === "string"
      ? process.env.FIREBASE_SERVICE_ACCOUNT_KEY.trim()
      : "";
  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_KEY is not configured in environment variables.",
    );
  }
  try {
    return JSON.parse(raw);
  } catch {
    // Allow base64-encoded service account JSON for easier env var pasting
    try {
      const decoded = Buffer.from(raw, "base64").toString("utf8");
      return JSON.parse(decoded);
    } catch {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_KEY is not valid JSON (or base64-encoded JSON).",
      );
    }
  }
}

function getFirebaseAdmin() {
  if (admin.apps.length > 0) {
    return admin.app();
  }
  if (initError) {
    throw initError;
  }
  try {
    const serviceAccount = parseServiceAccount();
    return admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
    });
  } catch (err) {
    initError = err;
    throw err;
  }
}

function isFirebaseAdminConfigured() {
  return Boolean(
    typeof process.env.FIREBASE_SERVICE_ACCOUNT_KEY === "string" &&
      process.env.FIREBASE_SERVICE_ACCOUNT_KEY.trim(),
  );
}

async function upsertDiscordFirebaseUser(discordUser) {
  const app = getFirebaseAdmin();
  const auth = app.auth();
  const db = app.firestore();

  const uid = discordUser.uid;
  const displayName = discordUser.displayName || "Discord User";
  const photoURL = discordUser.photoURL || undefined;
  const email = discordUser.email || undefined;
  const emailVerified = Boolean(discordUser.emailVerified);

  try {
    await auth.getUser(uid);
    const updates = { displayName };
    if (photoURL) updates.photoURL = photoURL;
    await auth.updateUser(uid, updates);
  } catch (err) {
    if (err && err.code === "auth/user-not-found") {
      try {
        await auth.createUser({
          uid,
          displayName,
          ...(photoURL ? { photoURL } : {}),
          ...(email ? { email, emailVerified } : {}),
        });
      } catch (createErr) {
        if (createErr && createErr.code === "auth/email-already-exists") {
          await auth.createUser({
            uid,
            displayName,
            ...(photoURL ? { photoURL } : {}),
          });
        } else {
          throw createErr;
        }
      }
    } else {
      throw err;
    }
  }

  // Upsert profile document in Firestore so Discord users appear in /admin immediately
  await db
    .collection("users")
    .doc(uid)
    .set(
      {
        uid,
        discordId: discordUser.discordId,
        provider: "discord",
        email: discordUser.email || "",
        displayName,
        photoURL: discordUser.photoURL || "",
        lastLogin: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true },
    );

  const customToken = await auth.createCustomToken(uid, {
    provider: "discord",
    discordId: discordUser.discordId,
  });

  return customToken;
}

module.exports = {
  isFirebaseAdminConfigured,
  upsertDiscordFirebaseUser,
};
