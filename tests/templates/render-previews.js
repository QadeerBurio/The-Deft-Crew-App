// tests/templates/render-previews.js — PNG previews of every template in the registry (resume full fix: all 50), each
// filled with the same SAMPLE resume (tests/templates/sample.js: a made-up student), from the app's own renderer with
// the fonts the phone embeds (tests/templates/fonts-node.js), and one contact sheet. Written to
// tdc-upgrade-v2/template-previews/. In the app the gallery draws each card live from the student's own resume
// (studio/TemplateThumb.js); these are for review, never shipped as images.
//   node tests/templates/render-previews.js
const fs = require("fs");
const path = require("path");
const H = require("../app/harness");
const { launch, executable } = require("./browser");
const { FRESHER_SAMPLE } = require("./sample");
const F = require("./fonts-node");

const APP = H.APP;
const OUT = path.join(APP, "tdc-upgrade-v2", "template-previews");
const R = require(path.join(H.SRC, "utils", "resumeRender.js"));

(async () => {
  if (!executable()) { console.log("no Chrome / Edge found: set PUPPETEER_EXECUTABLE_PATH"); process.exit(1); }
  fs.mkdirSync(OUT, { recursive: true });
  for (const f of fs.readdirSync(OUT)) if (/\.png$/.test(f)) fs.unlinkSync(path.join(OUT, f)); // regenerated in full
  const browser = await launch();
  const page = await browser.newPage();
  await page.setViewport({ width: 900, height: 1200, deviceScaleFactor: 1 });
  const made = [];
  for (const t of R.REGISTRY) {
    await page.setContent(F.htmlWithFonts(FRESHER_SAMPLE, t.id), { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => { delete window.__tdcPage; });
    await page.evaluate(R.measureScript(R.pageBox(t.id, {}, FRESHER_SAMPLE)));
    const m = await page.waitForFunction(() => window.__tdcPage, { timeout: 5000 }).then((x) => x.jsonValue());
    // the page box exactly as it prints (the measuring script laid it out at the PDF's size)
    const file = `${String(made.length + 1).padStart(2, "0")}-${t.id}.png`;
    await (await page.$("main.page")).screenshot({ path: path.join(OUT, file) });
    made.push({ ...t, file, fill: m.fill, pages: m.pages });
    console.log(`${file}  ${t.name} (${R.COLLECTIONS[t.collection]}, ${t.ats})  fills ${Math.round(m.fill * 100)}% of ${m.pages} page${m.pages > 1 ? "s" : ""}`);
  }
  const css = F.fontCssFor({ head: "'Outfit'", body: "'DM Sans'" });
  const cell = (m) => `<figure><img src="data:image/png;base64,${fs.readFileSync(path.join(OUT, m.file)).toString("base64")}"><figcaption><b>${m.name}</b><span>${R.COLLECTIONS[m.collection]} · ${m.ats === "safe" ? "ATS-safe" : "design"}${m.pages > 1 ? " · over one page with this sample" : ""}</span></figcaption></figure>`;
  const sheet = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${css}
    body { margin: 0; padding: 28px; background: #F5F2EA; font-family: 'DM Sans', Arial, sans-serif; }
    h1 { font-family: 'Outfit', sans-serif; font-size: 30px; margin: 0 0 4px; } p { margin: 0 0 22px; color: #6B675E; font-size: 15px; }
    .grid { display: grid; grid-template-columns: repeat(10, 1fr); gap: 16px; }
    figure { margin: 0; } img { width: 100%; display: block; border-radius: 4px; box-shadow: 0 3px 12px rgba(0,0,0,0.18); background: #fff; }
    figcaption { margin-top: 6px; font-size: 13px; display: flex; flex-direction: column; } figcaption span { color: #6B675E; font-size: 11px; }
  </style></head><body><h1>tdc resume templates: all ${made.length}</h1><p>every template filled with the same SAMPLE resume (a made-up student, "Sara Example"), the fonts the phone embeds. ${Object.keys(R.COLLECTIONS).length} collections.</p><div class="grid">${made.map(cell).join("")}</div></body></html>`;
  await page.setViewport({ width: 2600, height: 1400, deviceScaleFactor: 1 });
  await page.setContent(sheet, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(OUT, "00-contact-sheet.png"), fullPage: true });
  fs.writeFileSync(path.join(OUT, "README.md"), [
    "# Template previews (all 50)",
    "",
    "Made by `node tests/templates/render-previews.js` from the app's own renderer (`utils/resumeRender.js`, the registry)",
    "with the fonts the phone embeds. Every preview uses the same **sample** resume (`tests/templates/sample.js`): a made-up",
    "student, not a real person. In the app the gallery draws each card live from the student's own resume.",
    "",
    "| # | Template | Collection | Badge | Page fill (sample) |",
    "|---|---|---|---|---|",
    ...made.map((m, i) => `| ${i + 1} | ${m.name} (\`${m.id}\`): ${m.description} | ${R.COLLECTIONS[m.collection]} | ${m.ats === "safe" ? "ATS-safe" : "design"} | ${Math.round(m.fill * 100)}%${m.pages > 1 ? ` (${m.pages} pages${m.older ? ": an older template; \"fit on one page\" makes it one" : ""})` : ""} |`),
    "",
    "`00-contact-sheet.png` shows all of them side by side.",
    "",
  ].join("\n"));
  await browser.close();
  console.log(`\nwrote ${made.length} previews + 00-contact-sheet.png + README.md to ${path.relative(APP, OUT)}`);
})().catch((e) => { console.error(e); process.exit(1); });
