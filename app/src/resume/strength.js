// app/src/resume/strength.js
// Resume full fix (flag resumeV2): "resume strength" v2 in the app: content depth + how full the one page is.
//   pageOf(resume)            the stored measurement, only while it is of this exact render (else null: measure again)
//   strengthOf(resume, page?) utils/resumeRules resumeStrengthV2 with the live page (from PageFillMeter) or the stored one
//   gated(resume)             made or edited with the gap check: "next" / "finish" wait for the minimums. Older finished
//                             resumes (no gate) keep download and share, with the checklist as advice.
//   withGate(changes)         marks content edits as gated (the app sends it with every content edit while resumeV2 is on)
//   saveLayout / profileFacts / chat*: the server calls (routes/resume.routes.js, routes/resumeCoach.routes.js)
import { resumeStrengthV2 } from "../utils/resumeRules";
import { layoutKey } from "../utils/resumeRender";

const client = () => { const m = require("../api/api"); return m.default || m; };
const data = (r) => r?.data?.data ?? null;

export function pageOf(resume) {
  const l = resume?.layout;
  if (!l || typeof l.fill !== "number" || !l.key) return null;
  try { return l.key === layoutKey(resume, resume.template, resume.customStyles || {}) ? { fill: l.fill, pages: l.pages || 1 } : null; } catch { return null; }
}
export const strengthOf = (resume, page) => resumeStrengthV2(resume || {}, page || pageOf(resume));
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
export const chatStart = async (resumeId, { topic, entryId, alt, review } = {}) => data(await client().get(`/resume/ai/chat/${resumeId}`, { params: { ...(topic ? { topic } : {}), ...(entryId ? { entryId } : {}), ...(alt ? { alt: 1 } : {}), ...(review ? { review: 1 } : {}) }, timeout: 45000 }));
export const chatSay = async (resumeId, text) => data(await client().post(`/resume/ai/chat/${resumeId}`, { text }, { timeout: 60000 }));
export const chatKeep = async (resumeId, body) => data(await client().post(`/resume/ai/chat/${resumeId}/keep`, body, { timeout: 30000 }));
export const chatNext = async (resumeId) => data(await client().post(`/resume/ai/chat/${resumeId}/next`, {}, { timeout: 60000 }));
