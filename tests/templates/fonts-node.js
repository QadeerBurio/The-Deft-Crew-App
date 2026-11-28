// tests/templates/fonts-node.js — the app's font embedding (app/src/services/templates/fonts.js) for Node: the same
// families, the same files, the same @font-face text, so Chrome renders the page exactly as the phone prints it.
// The file map is read from fonts.js itself (its require() paths), so the two can't drift.
//   fontCssFor(look, resume) → "@font-face …"   (lookOf(templateId, styles, resume) → the look the renderer uses)
const fs = require("fs");
const path = require("path");
const H = require("../app/harness");

const SRC = fs.readFileSync(path.join(H.SRC, "services", "templates", "fonts.js"), "utf8");
const FILES = {};
for (const m of SRC.matchAll(/^\s*('?)([A-Za-z0-9 ]+)\1: \{ ([^}]+) \},?$/gm)) {
  const family = m[2];
  const weights = {};
  for (const w of m[3].matchAll(/(\d{3}): require\('([^']+)'\)/g)) {
    const rel = w[2];
    weights[w[1]] = rel.startsWith(".") ? path.resolve(path.join(H.SRC, "services", "templates"), rel) : path.join(H.APP, "node_modules", rel);
  }
  if (Object.keys(weights).length) FILES[family] = weights;
}
const firstFamily = (stack) => (/^\s*'([^']+)'/.exec(String(stack || "")) || [])[1] || null;
const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
const cache = new Map();
function fontCssFor(look = {}, resume = null) {
  const fam = [firstFamily(look.head), firstFamily(look.body)].filter((f) => f && FILES[f]);
  const pi = (resume && resume.personalInfo) || {};
  if (ARABIC.test(`${pi.firstName || ""} ${pi.lastName || ""}`)) fam.push("Noto Naskh Arabic");
  const out = [];
  for (const family of [...new Set(fam)]) {
    const ws = Object.keys(FILES[family]);
    for (const w of ws) {
      const file = FILES[family][w];
      if (!cache.has(file)) cache.set(file, fs.readFileSync(file).toString("base64"));
      out.push(`@font-face { font-family: '${family}'; font-style: normal; font-weight: ${ws.length === 1 ? "400 700" : w}; src: url(data:font/ttf;base64,${cache.get(file)}) format('truetype'); }`);
    }
  }
  return out.join("\n");
}
const R = require(path.join(H.SRC, "utils", "resumeRender.js"));
function lookOf(templateId, styles, resume) {
  const base = R.templateOf(templateId);
  const library = R.LIBRARY.some((t) => t.id === base.id);
  return R.customise(base.look, styles || {}, { library, resume }).look;
}
/** the HTML the phone prints for this resume / template / customisation, fonts embedded */
const htmlWithFonts = (resume, templateId, styles = {}) => R.renderResumeHTML(resume, templateId, styles, false, { fontCss: fontCssFor(lookOf(templateId, styles, resume), resume) });

module.exports = { FILES, fontCssFor, lookOf, htmlWithFonts };
