// app/src/screens/Social/confessionV2.js
// P4a confessions v2 (flag confessionsV2): pure helpers for the feed, the composer and the card.
//   avatarFor(handle)             a Dot face + colour for a handle (the same handle always gets the same one)
//   MAX_LENGTH                    500 characters in the v2 composer (the server takes up to 1,000 from older apps)
import { MOODS, MOOD_COLORS } from "../../engagement/utils/mood";

export const FEED_OPTIONS = Object.freeze([
  { key: "general", label: "General" },
  { key: "hot", label: "Hot" },
  { key: "new", label: "New" },
  { key: "top", label: "Top this week" },
  { key: "saved", label: "Saved" },
]);
export const MAX_LENGTH = 500;

export const RANKED_PAGE_SIZE = 50;

export function feedQuery({ audience, mode, tag }, page = 0) {
  let query = `?scope=${audience}`;
  if (mode === "saved") query += "&saved=1";
  else if (mode !== "general") query += `&sort=${mode}`;
  if (mode === "hot" || mode === "top") {
    query += `&limit=${RANKED_PAGE_SIZE}`;
    if (page > 0) query += `&page=${page}`;
  }
  if (tag) query += `&tag=${encodeURIComponent(tag)}`;
  return query;
}

export function avatarFor(handle) {
  const s = String(handle || "");
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  const mood = MOODS[h % MOODS.length];
  return { mood, color: MOOD_COLORS[mood] };
}
