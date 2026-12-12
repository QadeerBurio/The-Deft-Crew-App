// app/src/resume/missing.js
// The "missing" list, easy to read (owner, 29 Nov): the gaps of resume strength v2 (utils/resumeRules) grouped by
// section with a count each, required first, the suggestions after under "nice to have"; one card per entry (all of
// "Portfolio Website"'s gaps on one card: "Portfolio Website: add tools and a result"); the why and the example only
// once per kind (behind "see example") and only the student's own track's example.
//   missingView(report, { track }) → { count, required: [section], niceToHave: [section] }
//     section: { key, label, count, cards: [card] }
//     card: { id, key, label, entry, gaps, why, example, showExample, waivable, remove, fit, help }
//   topItem(report) → the first required card's label (the block message names it)
// coach v3 round 2: the V3 report (resumeStrengthV3) uses the same shape; its items (g.v3) can also be about an
// activity or the language (spelling, "I" lines), and an empty entry's card carries remove { field, entryId } for the
// one-tap "remove this empty entry". V2's items group exactly as before (an activity suggestion stays under extras).
export const SECTIONS = Object.freeze([
  ["personal", "contact"], ["summary", "summary"], ["experience", "experience"], ["projects", "projects"],
  ["activities", "activities"], ["skills", "skills"], ["education", "education"], ["language", "language"],
  ["extras", "extras"], ["page", "the page"],
]);
const KNOWN = new Set(SECTIONS.map(([k]) => k));
const V3_ONLY = new Set(["activities", "language"]);
const sectionOf = (g) => (KNOWN.has(g.section) && (!V3_ONLY.has(g.section) || g.v3) ? g.section : "extras");

// "add 1 more line", "add a result or a number", "add dates" → "add 1 more line, a result or a number and dates"
function joinShorts(shorts) {
  const xs = [...new Set(shorts.filter(Boolean))];
  if (!xs.length) return "";
  if (xs.every((x) => /^add /.test(x))) {
    const rest = xs.map((x) => x.replace(/^add /, ""));
    return `add ${rest.length > 1 ? `${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}` : rest[0]}`;
  }
  return xs.join("; ");
}

function cardsOf(gaps, track, seenKinds) {
  const byId = new Map();
  for (const g of gaps) {
    const sec = sectionOf(g);
    const id = g.entry ? `${sec}:entry:${g.entryId || g.entry}` : `${sec}:${g.key}:${g.text}`;
    if (!byId.has(id)) byId.set(id, { id, section: sec, entry: g.entry || null, gaps: [] });
    byId.get(id).gaps.push(g);
  }
  return [...byId.values()].map((c) => {
    const first = c.gaps[0];
    const label = c.entry ? `${c.entry}: ${joinShorts(c.gaps.map((g) => g.short || g.text))}` : first.text;
    const example = (first.example && first.example[track === "fresher" ? "fresher" : "experienced"]) || "";
    const showExample = !seenKinds.has(first.key) && !!(first.why || example);
    seenKinds.add(first.key);
    return {
      id: c.id, key: first.key, keys: c.gaps.map((g) => g.key), label, entry: c.entry, gaps: c.gaps,
      why: first.why || "", example, showExample,
      waivable: c.gaps.find((g) => g.waivable) || null,
      remove: (c.gaps.find((g) => g.removable && g.remove) || {}).remove || null,
      fit: c.gaps.some((g) => g.fit),
      help: c.section !== "page" ? first.key : null,
    };
  });
}

function sectionsOf(gaps, track, seenKinds) {
  return SECTIONS.map(([key, label]) => {
    const own = gaps.filter((g) => sectionOf(g) === key);
    return own.length ? { key, label, count: own.length, cards: cardsOf(own, track, seenKinds) } : null;
  }).filter(Boolean);
}

export function missingView(report, { track = "experienced", withPage = true } = {}) {
  const keep = (g) => withPage || g.section !== "page";
  const gaps = (report?.gaps || []).filter(keep);
  const sugg = (report?.suggestions || []).filter(keep);
  const seen = new Set();
  return { count: gaps.length, required: sectionsOf(gaps, track, seen), niceToHave: sectionsOf(sugg, track, seen) };
}

export function topItem(report, opts) {
  const v = missingView(report, opts);
  const first = v.required[0]?.cards[0];
  return first ? first.label : "";
}
