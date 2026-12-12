// app/src/resume/strength.js
// Resume full fix (flag resumeV2): "resume strength" v2 in the app: content depth + how full the one page is.
//   pageOf(resume)            the stored measurement, only while it is of this exact render (else null: measure again)
//   strengthOf(resume, page?, { v3, spelling }?) utils/resumeRules resumeStrengthV2 with the live page (from PageFillMeter)
//                             or the stored one; with v3 (resumeCoachV3 on; coach v3 round 2) the V3 score in the same
//                             shape (utils/resumeQualityV3 resumeStrengthV3, the server's file byte for byte), so the
//                             ring, the missing list and the gate show one score everywhere. spelling: the cached AI
//                             spelling of the resume text (from /quality); without it the offline list is used.
//   useScoreOpts(resume)      { v3, spelling } for a screen that shows the score: reads the flag, asks /quality for the
//                             spelling when the text changes (after a short pause) and re-renders when it arrives
//   fetchQuality(resumeId)    GET /resume/ai/quality/:id (the V3 score and the spelling list)
//   gated(resume)             made or edited with the gap check: "next" / "finish" wait for the minimums. Older finished
//                             resumes (no gate) keep download and share, with the checklist as advice.
//   withGate(changes)         marks content edits as gated (the app sends it with every content edit while resumeV2 is on)
//   saveLayout / profileFacts / chat*: the server calls (routes/resume.routes.js, routes/resumeCoach.routes.js)
import { useEffect, useMemo, useState } from "react";
import { resumeStrengthV2 } from "../utils/resumeRules";
import { resumeStrengthV3, spellingText } from "../utils/resumeQualityV3";
import { layoutKey } from "../utils/resumeRender";
import useFlag from "../hooks/useFlag";

const client = () => { const m = require("../api/api"); return m.default || m; };
const data = (r) => r?.data?.data ?? null;

export function pageOf(resume) {
  const l = resume?.layout;
  if (!l || typeof l.fill !== "number" || !l.key) return null;
  try { return l.key === layoutKey(resume, resume.template, resume.customStyles || {}) ? { fill: l.fill, pages: l.pages || 1 } : null; } catch { return null; }
}
// the cached AI spelling per resume: { text, words } (the text it was checked for). Only the words still in the current
// text count (a fixed word drops out at once; a new one waits for the next /quality answer, the offline list meanwhile)
const spellStore = new Map();
const spellListeners = new Set();
export function spellingFor(resume) {
  const e = resume && resume._id ? spellStore.get(resume._id) : null;
  if (!e || !e.words.length) return [];
  const text = spellingText(resume).toLowerCase();
  return e.words.filter((w) => w && typeof w.word === "string" && w.word && hasWord(text, w.word.toLowerCase()));
}
function hasWord(text, word) {
  const isL = (c) => !!c && /[a-z0-9]/.test(c);
  for (let i = text.indexOf(word); i !== -1; i = text.indexOf(word, i + 1)) {
    if (!isL(text[i - 1]) && !isL(text[i + word.length])) return true;
  }
  return false;
}
export function strengthOf(resume, page, opts) {
  const o = opts || {};
  if (o.v3) return resumeStrengthV3(resume || {}, page || pageOf(resume), { spelling: o.spelling || spellingFor(resume) });
  return resumeStrengthV2(resume || {}, page || pageOf(resume));
}
export function useScoreOpts(resume) {
  const v3 = useFlag("resumeCoachV3") === true;
  const [tick, setTick] = useState(0);
  const id = resume?._id || null;
  const text = v3 && resume ? spellingText(resume) : "";
  useEffect(() => { const f = () => setTick((n) => n + 1); spellListeners.add(f); return () => { spellListeners.delete(f); }; }, []);
  useEffect(() => {
    if (!v3 || !id) return undefined;
    const e = spellStore.get(id);
    if (e && e.text === text) return undefined;
    const timer = setTimeout(() => {
      fetchQuality(id).then((d) => {
        spellStore.set(id, { text, words: Array.isArray(d?.spelling) ? d.spelling : [] });
        spellListeners.forEach((f) => f());
      }).catch(() => {}); // offline / AI down / over the limit: the offline list
    }, 1500);
    return () => clearTimeout(timer);
  }, [v3, id, text]);
  return useMemo(() => ({ v3, spelling: v3 && resume ? spellingFor(resume) : [] }), [v3, resume, text, tick]);
}
export const gated = (resume) => resume?.settings?.gate === true;

// the fields whose change is an edit of the resume's content (a template or colour change isn't)
const CONTENT = ["personalInfo", "professionalSummary", "education", "skills", "workExperience", "certifications", "projects", "languages", "achievements", "activities", "volunteering", "awards", "coursework", "targetJob", "targetJobs"];
export function withGate(changes, latest) {
  if (!changes || typeof changes !== "object" || !Object.keys(changes).some((k) => CONTENT.includes(k))) return changes;
  if (latest?.settings?.gate === true && !changes.settings) return changes;
  return { ...changes, settings: { ...(changes.settings || {}), gate: true } };
}

export const saveLayout = async (resumeId, m) => data(await client().post(`/resume/${resumeId}/layout`, m, { timeout: 15000 }));
export const profileFacts = async () => data(await client().get("/resume/profile-facts", { timeout: 15000 }));
// coach v3 round 2: this build can show the v3 chat (before / after cards, the V3 score), so it says so; the server uses
// v3 only when resumeCoachV3 is also on for the student (older builds don't send it and stay on V2)
export const V3_CLIENT_HEADERS = Object.freeze({ "X-Resume-Client": "coach-v3" });
export const chatStart = async (resumeId, { topic, entryId, alt, review } = {}) => data(await client().get(`/resume/ai/chat/${resumeId}`, { params: { ...(topic ? { topic } : {}), ...(entryId ? { entryId } : {}), ...(alt ? { alt: 1 } : {}), ...(review ? { review: 1 } : {}) }, headers: V3_CLIENT_HEADERS, timeout: 45000 }));
export const chatSay = async (resumeId, text) => data(await client().post(`/resume/ai/chat/${resumeId}`, { text }, { headers: V3_CLIENT_HEADERS, timeout: 60000 }));
export const chatKeep = async (resumeId, body) => data(await client().post(`/resume/ai/chat/${resumeId}/keep`, body, { headers: V3_CLIENT_HEADERS, timeout: 30000 }));
export const chatNext = async (resumeId) => data(await client().post(`/resume/ai/chat/${resumeId}/next`, {}, { headers: V3_CLIENT_HEADERS, timeout: 60000 }));
export const fetchQuality = async (resumeId) => data(await client().get(`/resume/ai/quality/${resumeId}`, { headers: V3_CLIENT_HEADERS, timeout: 20000 }));
