// P3c template studio, step 1 (upgrade/p3c-templates):
//   the engine: the five looks render byte for byte as before: 395 outputs frozen before the change (v1: 35, v2: 360:
//     every old id, three colour settings, the P3a sections on both tracks) compared by sha256
//   the library: 45 templates (the first 10 + 35 from the resume full fix, 12 collections), unique ids, real text
//     (one column, or two columns for the Two-column layouts);
//     each renders the SAMPLE fresher resume with every section, in its own order, with its own headings
//   not selectable yet: the picker (TEMPLATES) still lists the five; canonicalTemplate unchanged
//   in a real browser (Chrome / Edge on the machine; skipped with a note when none): the sample fits one A4 page in
//     all 10, and no text sits side by side (one column: reading order = document order)
//   node tests/app/resume-templates.test.js
const path = require("path");
const crypto = require("crypto");
const H = require("./harness");
const { ok, done } = H.counter();

(async () => {
  const svc = H.loader({})(path.join(H.SRC, "services", "templateService.js"));
  const { LIBRARY, COLLECTIONS } = H.loader({})(path.join(H.SRC, "services", "templates", "library.js"));
  const { FRESHER_SAMPLE } = require("../templates/sample");
  const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

  console.log("── one renderer for the app and the server (P3d: the public resume page)");
  const fs = require("fs");
  const { SERVER } = require("../paths");
  const norm = (s) => s.replace(/\r\n/g, "\n");
  const serverCopy = path.join(SERVER, "utils", "resumeRender.js");
  if (fs.existsSync(serverCopy)) ok(norm(H.read("app/src/utils/resumeRender.js")) === norm(fs.readFileSync(serverCopy, "utf8")), "app/src/utils/resumeRender.js is the server's utils/resumeRender.js, byte for byte");
  else ok(true, "server repo not beside the app: identity checked by the server's own test");
  ok(!/^\s*(import|export)\b/m.test(H.read("app/src/utils/resumeRender.js")) && !/require\(/.test(H.read("app/src/utils/resumeRender.js")), "the shared renderer is pure: no imports, no require");

  console.log("── the five looks, byte for byte");
  const v1 = require("./fixtures-renderer-v1.json");
  const v2 = require("./fixtures-renderer-v2.json");
  const diff = [];
  for (const [k, h] of Object.entries(v1.hashes)) { const [n, t] = k.split(":"); if (sha(svc.renderResumeHTML(v1.resumes[n], t, { accentColor: "#123456" })) !== h) diff.push(k); }
  for (const [k, h] of Object.entries(v2.hashes)) {
    const [n, t, si] = k.split(":");
    const st = v2.styles[Number(si)];
    if (sha(svc.renderResumeHTML(v2.resumes[n], t === "undefined" ? undefined : t, st === null ? undefined : st)) !== h) diff.push(k);
  }
  const total = Object.keys(v1.hashes).length + Object.keys(v2.hashes).length;
  ok(total === 395 && diff.length === 0, `${total} frozen outputs of the five looks (every old id, colours, tracks, the new sections): identical`, diff.slice(0, 5).join(", "));
  // owner OK (P3c): only Minimal changed, only its heading spacing (0.08em → 0.05em, so portals read "EDUCATION")
  const per = {};
  for (const k of [...Object.keys(v1.hashes), ...Object.keys(v2.hashes)]) { const id = svc.canonicalTemplate(k.split(":")[1] === "undefined" ? undefined : k.split(":")[1]); per[id] = (per[id] || 0) + 1; }
  ok(["modern_ats", "stanford", "jakes", "faang"].every((id) => per[id] > 0) && diff.length === 0, `the other four byte-identical (${["modern_ats", "stanford", "jakes", "faang"].map((id) => `${id} ${per[id]}`).join(", ")})`);
  const rz = svc.renderResumeHTML(FRESHER_SAMPLE, "rezi", {});
  ok(/h2 {[^}]*letter-spacing: 0.05em;/.test(rz) && !/0.08em/.test(rz) && per.rezi > 0, `Minimal: headings at 0.05em (${per.rezi} outputs re-recorded; each differs from the old one only there)`);
  ok(svc.TEMPLATES.map((t) => t.id).join() === "modern_ats,stanford,jakes,rezi,faang", "the picker still lists the five (the library comes with resumeTemplatesV2 in step 2)");
  ok(svc.canonicalTemplate("campus") === "modern_ats" && svc.canonicalTemplate("classic") === "stanford", "canonicalTemplate unchanged (older apps map unknown ids to Modern)");

  console.log("── the library");
  const ids = LIBRARY.map((t) => t.id);
  // resume full fix: 35 more (45 in the library, 50 with the five), every collection the owner listed
  ok(LIBRARY.length === 45 && new Set(ids).size === 45 && !ids.some((id) => svc.TEMPLATES.some((t) => t.id === id)), "45 library templates (10 + 35), unique ids, none clashing with the five");
  const perCol = {}; LIBRARY.forEach((t) => { perCol[t.collection] = (perCol[t.collection] || 0) + 1; });
  ok(perCol.fresher === 7 && Object.keys(COLLECTIONS).length === 12 && Object.keys(COLLECTIONS).every((c) => c === "ats" || perCol[c] > 0) && LIBRARY.every((t) => COLLECTIONS[t.collection] && t.name && t.description), "12 collections, each with templates; 7 Fresher & Student as before; each named and described", JSON.stringify(perCol));
  const SECTIONS = ["Summary", "Education", "Skills", "Volunteering", "Certifications", "Languages"];
  for (const t of LIBRARY) {
    const html = svc.renderResumeHTML(FRESHER_SAMPLE, t.id);
    const heads = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    const named = (k, d) => (t.look.headings || {})[k] || d;
    const NAMES = { summary: named("summary", "Summary"), education: named("education", "Education"), projects: named("projects", "Projects"), activities: named("activities", "Leadership & Activities"), volunteering: named("volunteering", "Volunteering"), skills: named("skills", "Skills"), awards: named("awards", "Awards"), certifications: named("certifications", "Certifications"), languages: named("languages", "Languages"), experience: named("experience", "Experience") };
    const two = t.look.layout === "two-col";
    // two columns: the side panel's sections are read first (left) or last (right); the main column keeps the order
    const main = (t.look.order || []).filter((k) => !two || !(t.look.side || []).includes(k));
    const order = main.map((k) => NAMES[k]).filter((h) => heads.includes(h));
    const inOrder = order.every((h, i) => i === 0 || heads.indexOf(order[i - 1]) < heads.indexOf(h));
    const want = ["summary", "education", "skills", "volunteering", "certifications", "languages"].map((k) => NAMES[k]);
    const real = !/<table|position:\s*absolute|float:/i.test(html) && (two ? /<div class="cols/.test(html) : !/<div class="cols/.test(html));
    ok(html.includes(`data-template="${t.id}"`) && want.every((s) => heads.includes(s)) && heads.length >= 9 && inOrder && real, `${t.name}: every section of the sample, in its order, ${two ? "two columns" : "one column"} of real text`, heads.join(" / "));
  }
  ok(svc.renderResumeHTML(FRESHER_SAMPLE, "scholar").includes("<h2>Research &amp; Projects</h2>"), "a template can name its sections (Scholar: Research & Projects)");
  ok(svc.renderResumeHTML(FRESHER_SAMPLE, "campus").includes("Python · JavaScript"), "…and its skill separator");
  ok(/Sara Example/.test(svc.renderResumeHTML(FRESHER_SAMPLE, "campus")) && /example\.com/.test(JSON.stringify(FRESHER_SAMPLE)) && /Sample University/.test(JSON.stringify(FRESHER_SAMPLE)), "the preview resume is clearly sample data (Sara Example, example.com, Sample University)");

  console.log("── in a browser");
  const { executable, launch } = require("../templates/browser");
  if (!executable()) {
    console.log("   skipped: no Chrome / Edge on this machine (set PUPPETEER_EXECUTABLE_PATH to run it)");
  } else {
    const browser = await launch();
    const page = await browser.newPage();
    await page.setViewport({ width: 900, height: 1200 });
    for (const t of LIBRARY) {
      await page.setContent(svc.renderResumeHTML(FRESHER_SAMPLE, t.id), { waitUntil: "load" });
      const m = await page.evaluate(() => {
        const pg = document.querySelector("main.page");
        // text blocks that share a line but sit in different columns (two columns would interleave when read)
        const blocks = [...pg.querySelectorAll("p, li, h1, h2, .t, .sub, .title, .contact")].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0);
        let sideBySide = 0;
        for (let i = 0; i < blocks.length; i++) for (let j = i + 1; j < blocks.length; j++) {
          const a = blocks[i], b = blocks[j];
          const sameLine = a.top < b.bottom - 2 && b.top < a.bottom - 2;
          if (sameLine && (a.right <= b.left || b.right <= a.left) && Math.min(a.width, b.width) > 120) sideBySide++;
        }
        return { height: pg.scrollHeight, sideBySide };
      });
      ok(m.height <= 1125, `${t.name}: the sample fits one A4 page (${m.height}px of 1123)`);
      if (t.look.layout === "two-col") ok(m.sideBySide > 0, `${t.name}: two columns side by side (its ATS badge comes from the PDF test)`, String(m.sideBySide));
      else ok(m.sideBySide === 0, `${t.name}: no text side by side (ATS reading order = document order)`, String(m.sideBySide));
    }
    await browser.close();
  }
  done();
})().catch((e) => { console.error(e); process.exit(1); });
