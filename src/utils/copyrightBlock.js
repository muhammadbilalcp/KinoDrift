const COPYRIGHT_BLOCKED_IDS = new Set([
  "tt21357150", // Avengers: Doomsday (IMDb)
  "1003596", // Avengers: Doomsday (TMDB)
]);

const AVENGERS_DOOMSDAY_NOTE =
  "Note From Da Goat Bilal - Sorry Avengers DoomsDay Have been Shut down For Copyright issues";

function normalizeTitle(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function getCopyrightNotice(item) {
  if (!item) return null;
  const rawId = String(item.id || "").trim();
  const rawImdb = String(item.imdb_id || "").trim();
  if (COPYRIGHT_BLOCKED_IDS.has(rawId) || COPYRIGHT_BLOCKED_IDS.has(rawImdb)) {
    return AVENGERS_DOOMSDAY_NOTE;
  }
  const title = normalizeTitle(item.title || item.name || item.original_title);
  if (
    title.includes("avengers") &&
    (title.includes("doomsday") || title.includes("dooms day"))
  ) {
    return AVENGERS_DOOMSDAY_NOTE;
  }
  return null;
}
