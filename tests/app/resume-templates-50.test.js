// Resume full fix: all 50 templates × 3 content sizes (tests/templates/sizes.js: SHORT, NORMAL, FULL), in a real browser
// (Chrome / Edge; skipped with a note when there is none) with the fonts the phone embeds (tests/templates/fonts-node):
//   the measurement (utils/resumeRender pageBox + measureScript: the app's page meter) agrees with the real PDF's page
//   count, every time: the preview IS the PDF
//   the 45 library templates: one page for SHORT, NORMAL and FULL; FULL never leaves the page more than half empty
//   the five older templates (frozen, byte for byte): their page count reported; "fit on one page" (ResumeGapCheck
//   FIT_STEPS: spacing only) brings NORMAL and FULL to exactly one page
//   nothing cut off: no text wider than its box, in any template or size
//   switching template never changes the text: the words of every section (all but the headings a template may name
//   itself) are the same in all 50
//   the PDF: selectable text (pdftotext reads the name, e-mail and every entry title), the template's own fonts embedded
//   node tests/app/resume-templates-50.test.js
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");
const H = require("./harness");
const { ok, done } = H.counter();

const pdftotext = (() => { for (const c of [process.env.PDFTOTEXT, "pdftotext", "C:/Program Files/Git/mingw64/bin/pdftotext.exe", "/usr/bin/pdftotext", "/opt/homebrew/bin/pdftotext"]) { if (!c) continue; try { execFileSync(c, ["-v"], { stdio: "pipe" }); return c; } catch (e) { if (/pdftotext version/i.test(String(e.stderr || "") + String(e.stdout || ""))) return c; } } return null; })();

(async () => {
  const { executable, launch } = require("../templates/browser");
  if (!executable()) { console.log("   skipped: no Chrome / Edge on this machine"); ok(true, "50-template test skipped on this machine (not a pass mark)"); return done(); }
  const R = require(path.join(H.SRC, "utils", "resumeRender.js"));
  const F = require("../templates/fonts-node");
  const SIZES = require("../templates/sizes");
  // the gap check's "fit on one page" steps, read from the screen itself (no second copy)
  const FIT_STEPS = new Function(`return ${/export const FIT_STEPS = Object\.freeze\((\[[\s\S]*?\])\);/.exec(H.read("app/src/screens/Resume/ResumeGapCheck.js"))[1]};`)(); // a plain literal
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tdc-50-"));
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 1200 });

  const measure = async (resume, id, styles = {}) => {
    await page.setContent(F.htmlWithFonts(resume, id, styles), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const words = await page.evaluate(() => {
      const out = [];
      const walk = (n) => { if (n.nodeType === 3) { if (!n.parentElement.closest("h2")) out.push(...n.textContent.split(/[\s,·|:()]+/).filter(Boolean)); return; } for (const c of n.childNodes) walk(c); };
      walk(document.querySelector("main.page"));
      return out.map((w) => w.toLowerCase()).sort();
    });
    const file = path.join(tmp, `${id}-${Math.random().toString(16).slice(2)}.pdf`);
    await page.pdf({ path: file, format: "A4", printBackground: true, preferCSSPageSize: true });
    await page.evaluate(() => { delete window.__tdcPage; }); // setContent keeps the window: no stale measurement
    await page.evaluate(R.measureScript(R.pageBox(id, styles, resume)));
    const m = await page.waitForFunction(() => window.__tdcPage, { timeout: 5000 }).then((h) => h.jsonValue());
    const bytes = fs.readFileSync(file);
    const pdfPages = (bytes.toString("latin1").match(/\/Type\s*\/Page(?![s\w])/g) || []).length;
    const fonts = [...new Set((bytes.toString("latin1").match(/\/BaseFont\s*\/[A-Z]{6}\+([A-Za-z0-9-]+)/g) || []).map((x) => x.replace(/.*\+/, "")))];
    const text = pdftotext ? execFileSync(pdftotext, ["-enc", "UTF-8", file, "-"]).toString("utf8").replace(/\s+/g, " ").toLowerCase() : "";
    return { ...m, pdfPages, fonts, text, words };
  };

  const edge = [];
  const disagree = []; const libNotOne = []; const halfEmpty = []; const over = []; const textDiff = []; const noText = []; const fontMiss = [];
  const older = {};
  const base = {};
  for (const t of R.REGISTRY) {
    for (const [size, resume] of Object.entries(SIZES)) {
      const m = await measure(resume, t.id);
      // the meter and the PDF: one page exactly when the meter says it fits (a 1% band either side for rounding)
      // within 1% of a full page the PDF may go either way; the app counts that band as over (rules FILL_MAX), so the
      // promise is: the meter under 0.99 → one page; over 1.01 → two or more
      if ((m.fill < 0.99 && m.pdfPages !== 1) || (m.fill > 1.01 && m.pdfPages < 2) || (m.fill < 0.99 && m.pages !== 1)) disagree.push(`${t.id}/${size}: meter ${m.fill} (${m.pages}p) vs PDF ${m.pdfPages}p`);
      if (m.fill >= 0.99 && m.fill <= 1.01) edge.push(`${t.id}/${size} ${m.fill}→${m.pdfPages}p`);
      if (!t.older && m.pdfPages !== 1) libNotOne.push(`${t.id}/${size}: ${m.pdfPages} pages`);
      if (!t.older && size === "FULL" && m.fill < 0.6) halfEmpty.push(`${t.id}: ${Math.round(m.fill * 100)}%`);
      if (t.older) older[`${t.id}/${size}`] = m.pdfPages;
      if (m.overflow) over.push(`${t.id}/${size}: ${m.overflow}`);
      const key = size;
      if (!base[key]) base[key] = m.words.join(" ");
      else if (m.words.join(" ") !== base[key]) textDiff.push(`${t.id}/${size}`);
      if (pdftotext) {
        const pi = resume.personalInfo;
        const titles = [...(resume.workExperience || []).map((w) => w.position), ...(resume.projects || []).map((p) => p.name), ...(resume.education || []).map((e) => e.institution)].filter(Boolean);
        if (![pi.firstName, pi.email, ...titles].every((x) => m.text.includes(String(x).toLowerCase()))) noText.push(`${t.id}/${size}`);
      }
      if (size === "NORMAL") {
        const look = F.lookOf(t.id, {}, resume);
        const want = [look.head, look.body].map((st) => (/^\s*'([^']+)'/.exec(st || "") || [])[1]).filter((f) => f && F.FILES[f]).map((f) => f.replace(/\s+/g, ""));
        const got = m.fonts.map((f) => f.replace(/-.*/, ""));
        const missing = want.filter((w) => !got.some((g) => g.toLowerCase().startsWith(w.toLowerCase().slice(0, 6))));
        if (missing.length) fontMiss.push(`${t.id}: ${missing.join("+")} not in ${got.join(",")}`);
      }
    }
  }
  console.log(`── ${R.REGISTRY.length} templates × 3 sizes = ${R.REGISTRY.length * 3} PDFs`);
  ok(R.REGISTRY.length === 50, "50 templates in the registry (the five + 45)");
  ok(disagree.length === 0, "the page meter (the app's measurement) agrees with the real PDF: under 99% of a page → one page, over 101% → more, all 150", disagree.slice(0, 6).join(" | "));
  const rules = require(path.join(H.SRC, "utils", "resumeRules.js"));
  ok(edge.every((x) => { const f = Number(x.split(" ")[1].split("→")[0]); return rules.resumeStrengthV2(SIZES.FULL, { fill: f, pages: 1 }).gaps.some((g) => g.key === "page_over"); }), `the 1% edge band (${edge.length}: ${edge.join(", ") || "none"}) counts as over in the strength rules: never "one page" when the PDF could spill`);
  ok(libNotOne.length === 0, "the 45 library templates: SHORT, NORMAL and FULL each print on exactly one A4 page", libNotOne.join(", "));
  ok(halfEmpty.length === 0, "…and FULL never leaves the page more than half empty", halfEmpty.join(", "));
  ok(over.length === 0, "nothing cut off: no text wider than its box, in any template or size", over.slice(0, 8).join(", "));
  ok(textDiff.length === 0, "switching template never changes the text: the same words (all but headings) in all 50, for each size", textDiff.slice(0, 8).join(", "));
  ok(!pdftotext || noText.length === 0, pdftotext ? "the PDF's text is selectable: name, e-mail and every entry title come out of every PDF" : "pdftotext missing: text extraction not checked here", noText.slice(0, 6).join(", "));
  ok(fontMiss.length === 0, "the template's own fonts are embedded in its PDF (the same files the phone embeds)", fontMiss.slice(0, 6).join(" | "));
  console.log(`   the five older templates (frozen; reported): ${Object.entries(older).map(([k, v]) => `${k} ${v}p`).join(", ")}`);

  console.log("── \"fit on one page\" (spacing only) for the five older templates");
  const fitFail = [];
  for (const t of R.REGISTRY.filter((x) => x.older)) {
    for (const size of ["NORMAL", "FULL"]) {
      let fitted = null;
      for (const st of [{}, ...FIT_STEPS]) { const m = await measure(SIZES[size], t.id, st); if (m.pdfPages === 1) { fitted = { st, m }; break; } }
      if (!fitted) fitFail.push(`${t.id}/${size}`);
      else if (fitted.m.words.join(" ") !== base[size]) fitFail.push(`${t.id}/${size}: text changed`);
    }
  }
  ok(fitFail.length === 0, "'fit on one page' brings NORMAL and FULL to exactly one page in each older template, text unchanged", fitFail.join(", "));
  await browser.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  done();
})().catch((e) => { console.error("CRASH", e); process.exit(1); });
