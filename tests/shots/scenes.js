// tests/shots/scenes.js — the browser side of the screenshots: the real screens, in a fake ResumeContext with the
// scene's resumes and a fake server (api), started by shoot.js with window.__start(sceneId).
import React from "react";
import { AppRegistry } from "react-native";
import { ResumeContext, AuthContext } from "./stubs";
import { resumeStrengthV2 } from "../../app/src/utils/resumeRules";
import ResumeStart from "../../app/src/screens/Resume/ResumeStart";
import ResumeImportReview from "../../app/src/screens/Resume/ResumeImportReview";
import ResumeBuilder from "../../app/src/screens/Resume/ResumeBuilder";
import ResumeCoachChat from "../../app/src/screens/Resume/ResumeCoachChat";
import ResumeGapCheck from "../../app/src/screens/Resume/ResumeGapCheck";
import TemplateStudio from "../../app/src/screens/Resume/studio/TemplateStudio";
import ViewResume from "../../app/src/screens/Resume/ViewResume";

const D = require("./data");
const SCREENS = { ResumeStart, ResumeImportReview, ResumeBuilder, ResumeCoachChat, ResumeGapCheck, TemplateStudio, ViewResume };
window.__errors = [];
window.addEventListener("error", (e) => window.__errors.push(String(e.message)));

function Ctx({ resumes, children }) {
  const [list, setList] = React.useState(resumes);
  const value = {
    resumes: list, currentResume: list[0] || null, creationsUsed: 0, loading: false,
    createResume: async (d) => ({ _id: "new", ...d }),
    updateResume: async (id, ch) => { let out = null; setList((l) => l.map((x) => { if (x._id !== id) return x; out = { ...x, ...(typeof ch === "function" ? ch(x) : ch) }; return out; })); return out; },
    fetchResumes: async () => list, uploadResume: async () => null, saveMeasurement: async () => null, loadResume: () => list[0],
    replaceResume: (r) => setList((l) => l.map((x) => (x._id === r._id ? r : x))),
    getResumeById: (id) => list.find((x) => x._id === id),
  };
  return (
    <AuthContext.Provider value={{ user: { name: "Sara Example", email: "sara.example@example.com" }, token: "t", isGuest: false }}>
      <ResumeContext.Provider value={value}>{children}</ResumeContext.Provider>
    </AuthContext.Provider>
  );
}

window.__start = (id) => {
  const sc = D.BROWSER[id];
  window.__scene = {
    params: sc.params,
    resumes: sc.resumes,
    page: window.__measured,
    api: async (method, url) => {
      if (/\/resume\/ai\/chat\//.test(url) && sc.chat) return { data: { data: { messages: [], all: sc.chat.all, suggestions: sc.chat.suggestions, state: {}, done: false, gaps: resumeStrengthV2(sc.resumes[0], null).gaps.filter((g) => g.section !== "page"), ...(sc.chat.extra || {}) } } }; // feat/coach-v3-ux: progress, tips, chips, finish
      return { data: { data: null } };
    },
  };
  const Screen = SCREENS[sc.screen];
  const ShotApp = () => <Ctx resumes={sc.resumes}><Screen /></Ctx>;
  ShotApp.displayName = "ShotApp";
  AppRegistry.registerComponent("App", () => ShotApp);
  AppRegistry.runApplication("App", { rootTag: document.getElementById("root") });
};
