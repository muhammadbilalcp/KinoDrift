import { useEffect, useState } from "react";
import { fetchImdbId, fetchKinopoiskId, fetchTmdbId, sourceIdType } from "./api";

const LABELS = { tmdb: "TMDB ID", imdb: "IMDb ID", kinopoisk: "Kinopoisk ID" };

/**
 * Returns the ID a player source expects for a title.
 *  - normal sources:      the TMDB id (or converted from IMDb id when using free no-key search)
 *  - IMDb sources:        the IMDb id (instantly if already tt..., otherwise resolved)
 *  - Kinopoisk sources:   the Kinopoisk id resolved via Wikidata
 *
 * @returns {{ id: number|string|null, loading: boolean, error: string|null, idLabel: string }}
 */
export function useSourceId(sourceId, type, tmdbId, apiKey) {
  const idType = sourceIdType(sourceId);
  const isImdbInput = /^tt\d+$/.test(String(tmdbId || ""));
  const needsImdbToTmdb = idType === "tmdb" && isImdbInput;
  const needsTmdbToImdb = idType === "imdb" && !isImdbInput;
  const needsKinopoisk = idType === "kinopoisk";
  const needsConversion = needsImdbToTmdb || needsTmdbToImdb || needsKinopoisk;

  const [state, setState] = useState({ key: null, id: null, error: null });
  const key = needsConversion ? `${idType}:${type}:${tmdbId}` : null;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const p = needsImdbToTmdb
      ? fetchTmdbId(type, tmdbId)
      : needsKinopoisk
        ? fetchKinopoiskId(type, tmdbId, apiKey)
        : fetchImdbId(type, tmdbId, apiKey);
    p.then((id) => !cancelled && setState({ key, id, error: null })).catch(
      (e) =>
        !cancelled &&
        setState(
          needsImdbToTmdb && sourceId === "vidsrc"
            ? { key, id: tmdbId, error: null }
            : { key, id: null, error: e.message },
        ),
    );
    return () => {
      cancelled = true;
    };
  }, [key, needsImdbToTmdb, needsKinopoisk, sourceId, type, tmdbId, apiKey]);

  const idLabel = LABELS[idType] ?? "ID";
  if (!needsConversion) {
    return { id: tmdbId, loading: false, error: null, idLabel };
  }
  // Ignore results that belong to a previous title / source type
  if (state.key !== key) return { id: null, loading: true, error: null, idLabel };
  return {
    id: state.id,
    loading: !state.id && !state.error,
    error: state.error,
    idLabel,
  };
}
