// app/src/admissions/logic.js — the admissions tracker's plain helpers (feat/admissions, flag admissionsV1). No React.
//   query(filters)            the server's list filters (country, level, open, noFee, noIelts, dsu, q)
//   cgpaFit(card, mine)       "meets" | "below" | "other_scale" | "none" for "my CGPA" (filtered on the phone only)
//   filterByCgpa(list, mine)  keeps what my CGPA meets, plus rows with no requirement or one on another scale
//   statusText(card)          "closes in 3 days", "opens in 5 days", "expected: not confirmed yet", …
//   feeText / englishText / stepText
//   parseCgpa(text, scale)    "3.1" → { value: 3.1, scale: 4 } | null
// The CGPA never leaves the phone (owner): it's kept with AsyncStorage (MY_CGPA_KEY) and never sent to the server.
export const MY_CGPA_KEY = "tdc.admissions.myCgpa";
export const LEVELS = [["", "all levels"], ["bachelor", "bachelor"], ["master", "master"], ["single_cycle", "single-cycle"], ["phd", "phd"], ["foundation", "foundation"]];
export const STEP_LABEL = { universitaly: "Universitaly pre-enrolment", dsu: "DSU regional scholarship", cimea: "CIMEA comparability", visa: "study visa", other: "extra step" };

export function query(f = {}) {
  const p = [];
  if (f.country) p.push(`country=${encodeURIComponent(f.country)}`);
  if (f.level) p.push(`level=${encodeURIComponent(f.level)}`);
  for (const k of ["open", "noFee", "noIelts", "dsu"]) if (f[k]) p.push(`${k}=1`);
  if (f.q && String(f.q).trim()) p.push(`q=${encodeURIComponent(String(f.q).trim().slice(0, 100))}`);
  return p.length ? `?${p.join("&")}` : "";
}

export function parseCgpa(text, scale = 4) {
  const v = Number(String(text ?? "").replace(",", ".").trim());
  const s = Number(scale);
  if (!String(text ?? "").trim() || !Number.isFinite(v) || v <= 0 || !Number.isFinite(s) || v > s) return null;
  return { value: v, scale: s };
}

/** the requirements that apply to a student from Pakistan */
const forMe = (card) => (card?.cgpa || []).filter((c) => !c.appliesTo || c.appliesTo === "all" || c.appliesTo === "PK");

export function cgpaFit(card, mine) {
  const reqs = forMe(card);
  if (!reqs.length) return "none";
  if (!mine) return "none";
  const same = reqs.filter((c) => Number(c.scale) === Number(mine.scale));
  if (!same.length) return "other_scale";
  return same.every((c) => mine.value >= Number(c.min)) ? "meets" : "below";
}

export function filterByCgpa(list, mine) {
  if (!mine) return list;
  return (list || []).filter((c) => cgpaFit(c, mine) !== "below");
}

const days = (n) => (n === 1 ? "1 day" : `${n} days`);
export function statusText(card) {
  const s = card?.status || {};
  if (card?.isEstimate || s.code === "expected") return "expected: last cycle's dates, not confirmed yet";
  if (s.code === "closed") return "closed";
  if (s.code === "upcoming") return s.opensIn ? `opens in ${days(s.opensIn)}` : "opens soon";
  if (s.daysLeft == null) return "open: no deadline listed";
  if (s.daysLeft <= 0) return "closes today";
  if (s.daysLeft === 1) return "closes tomorrow";
  return `closes in ${days(s.daysLeft)}`;
}

export const STATUS_TONE = { open: "open", closing_soon: "soon", upcoming: "upcoming", expected: "expected", closed: "closed" };

export function feeText(card) {
  if (card?.fee?.none) return "no application fee";
  if (card?.fee?.amount == null) return "";
  return `application fee ${card.fee.amount} ${card.fee.currency}`.trim();
}

export function englishText(card) {
  const tests = (card?.english?.tests || []).map((t) => `${t.test.replace("_", " ")} ${t.min}`);
  const moi = card?.english?.moiAccepted;
  const parts = [];
  if (tests.length) parts.push(tests.join(" · "));
  if (moi === "yes") parts.push("MOI / English letter accepted");
  if (moi === "no") parts.push("MOI letter not accepted");
  return parts.join(" · ") || "English requirement not stated";
}

export const stepText = (kind) => STEP_LABEL[kind] || kind;

export function cgpaText(card) {
  const reqs = forMe(card);
  if (!reqs.length) return "";
  return reqs.map((c) => `min CGPA ${c.min}/${c.scale}${c.appliesTo === "PK" ? " (students from Pakistan)" : ""}`).join(" · ");
}

/** "15 Mar 2027" from "2027-03-15" */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function dayText(d) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : "";
}

/** only official https links are opened (the server already refuses others) */
export const safeUrl = (u) => (/^https:\/\/[^\s]+$/i.test(String(u || "")) ? String(u) : null);
