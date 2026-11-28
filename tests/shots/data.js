// tests/shots/data.js — the screenshot scenes (made-up people, sample data): what each shows, its resume, the chat's
// conversation. Read by shoot.js (Node) and scenes.js (the browser bundle).
const THIN = { // the bug as reported: the old score says 100%, the page is half empty
  _id: "bug1", template: "modern_ats", settings: { track: "experienced", gate: true },
  personalInfo: { firstName: "Ayesha", lastName: "Example", email: "ayesha.example@example.com", phone: "0300 1234567", city: "Lahore", title: "HR Intern" },
  professionalSummary: { summary: "Motivated BBA student looking for an HR role." },
  workExperience: [{ _id: "w1", company: "Sample Company", position: "Intern", startDate: "2025-06-01T00:00:00.000Z", description: "Helped HR team." }],
  education: [{ _id: "e1", institution: "Sample University", degree: "BBA", startDate: "2022-09-01T00:00:00.000Z", endDate: "2026-06-01T00:00:00.000Z" }],
  projects: [{ _id: "p1", name: "FYP", description: "HR survey app" }],
  skills: ["Excel", "Word", "Teamwork", "Communication", "HR"].map((name) => ({ name })),
  languages: [{ name: "Urdu" }], activities: [], volunteering: [], awards: [], certifications: [],
};
const STRONG = { // a fresher with no work experience, every minimum met
  _id: "ok1", template: "campus", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Sara", lastName: "Example", email: "sara.example@example.com", phone: "+92 300 7654321", city: "Karachi", linkedin: "linkedin.com/in/sara-example" },
  professionalSummary: { summary: "Final-year BBA student at Sample University who ran the marketing society's Instagram and built two class projects in Excel and Canva. Looking for a marketing internship." },
  targetJob: { jobTitle: "Marketing intern" },
  education: [{ _id: "e1", institution: "Sample University", degree: "BBA", fieldOfStudy: "Marketing", startDate: "2022-09-01T00:00:00.000Z", endDate: "2026-06-01T00:00:00.000Z", grade: "3.5/4", description: "- Dean's list in 2 semesters" }],
  coursework: ["Digital Marketing", "Consumer Behaviour", "Business Statistics"],
  projects: [
    { _id: "p1", name: "Cafe business plan", technologies: ["Excel"], description: "A class business plan for a campus cafe: researched demand from 120 students and wrote the pricing section; graded A." },
    { _id: "p2", name: "Society Instagram page", technologies: ["Canva"], description: "Designed weekly posts for the marketing society page; followers grew from 300 to 900 in one semester." },
  ],
  skills: [{ name: "Excel", group: "tools" }, { name: "Canva", group: "tools" }, { name: "Google Analytics", group: "tools" }, { name: "Market research", group: "technical" }, { name: "Copywriting", group: "technical" }, { name: "Teamwork", group: "soft" }, { name: "Presenting", group: "soft" }],
  activities: [{ _id: "a1", organisation: "Marketing Society", role: "Social media lead", startDate: "2023-09-01T00:00:00.000Z", current: true, bullets: ["Ran the society's Instagram with 900 followers", "Organised welcome week for 300 students", "Led a team of 4 designers for weekly posts"] }],
  volunteering: [{ _id: "v1", organisation: "Sample Food Drive", role: "Volunteer", startDate: "2024-03-01T00:00:00.000Z", endDate: "2024-04-01T00:00:00.000Z", bullets: ["Packed and delivered 200 food boxes during Ramadan"] }],
  awards: [{ title: "Best business plan", issuer: "Sample University", date: "2024-05-01T00:00:00.000Z" }],
  certifications: [{ name: "Google Digital Marketing", organization: "Coursera", issueDate: "2024-02-01T00:00:00.000Z" }],
  languages: [{ name: "English", proficiency: "Fluent" }, { name: "Urdu", proficiency: "Native" }],
  workExperience: [],
};
const UPLOADED = {
  _id: "up1", template: "modern_ats", settings: { track: "experienced", gate: true },
  personalInfo: { firstName: "Hamza", lastName: "Ali Example", email: "hamza.example@example.com", phone: "0301 2223334", city: "Lahore" },
  professionalSummary: { summary: "Computer science student who builds web apps." },
  workExperience: [{ _id: "w1", company: "Sample Labs", position: "", startDate: "2024-01-01T00:00:00.000Z", endDate: "2024-01-01T00:00:00.000Z", achievements: ["Wrote tests for the billing page"] }],
  education: [{ _id: "e1", institution: "Sample University", degree: "BS Computer Science", startDate: "2021-01-01T00:00:00.000Z", endDate: "2025-01-01T00:00:00.000Z", description: "- Data Structures" }],
  skills: [{ name: "React" }, { name: "Node.js" }], languages: [{ name: "English", proficiency: "" }],
  activities: [{ _id: "a1", organisation: "ACM Chapter", role: "Events lead", bullets: ["Organised a coding contest"] }],
  volunteering: [], awards: [{ title: "Dean's Honour List", issuer: "Sample University" }], projects: [], certifications: [],
  importReport: { status: "ok", uncertain: [{ section: "experience", index: 0, field: "position", reason: "no job title was found for this role" }, { section: "experience", index: 0, field: "dates", reason: "only the year was in your file: check the month" }, { section: "personal", index: null, field: "name", reason: "we split your name from one line: check first and last name" }] },
};
const PROFILE = {
  _id: "pr1", template: "modern_ats", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Sara", lastName: "Example", email: "sara.example@example.com", phone: "+92 300 7654321", city: "", title: "Marketing student", linkedin: "https://linkedin.com/in/sara-example" },
  professionalSummary: { summary: "BBA student who runs the marketing society page." },
  education: [{ _id: "e1", institution: "Sample University", degree: "BBA", fieldOfStudy: "Marketing", startDate: "2022-01-01T00:00:00.000Z", endDate: "2026-01-01T00:00:00.000Z" }],
  workExperience: [{ _id: "w1", company: "Sample Mart", position: "Sales intern", achievements: [] }],
  skills: [{ name: "Canva" }, { name: "Excel" }], projects: [], activities: [], volunteering: [], awards: [], certifications: [], languages: [],
};
const FRESH = { ...JSON.parse(JSON.stringify(STRONG)), _id: "fr1", projects: [STRONG.projects[0]] };
const CHAT = {
  _id: "ch1", template: "modern_ats", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Bilal", lastName: "Example", email: "bilal.example@example.com", phone: "+92 321 0000003", city: "Karachi" },
  education: [{ _id: "e1", institution: "Sample University", degree: "BS Computer Science" }],
  projects: [{ _id: "p1", name: "Quiz app", technologies: ["React Native"], description: "" }], skills: [], workExperience: [], activities: [], volunteering: [], awards: [], certifications: [], languages: [],
};
const CHAT_ALL = [
  { from: "tdc", text: "hi! let's build your resume together, one question at a time. what are you studying, and where? (e.g. \"BBA at IBA Karachi\")" },
  { from: "me", text: "BS CS kar raha hun Sample University se" },
  { from: "tdc", text: "added to education ✓", card: { section: "education", field: "education", entryId: "e1", title: "BS Computer Science, Sample University", lines: [] } },
  { from: "tdc", text: "when did you start, and when do you finish (or expect to)? e.g. 2022 – 2026" },
  { from: "me", text: "skip" },
  { from: "tdc", text: "tell me about a project: a class, final-year or personal one. what was it called, and what did it do?" },
  { from: "me", text: "ek quiz app banai thi class ke liye" },
  { from: "tdc", text: "added to projects ✓", card: { section: "projects", field: "projects", entryId: "p1", title: "Quiz app", lines: [] } },
  { from: "tdc", text: "what did you build or do in it, and what does it do?" },
  { from: "me", text: "maine scoring aur login banaya" },
  { from: "tdc", text: "which tools, languages or software did you use? (e.g. Excel, Canva, React)" },
  { from: "me", text: "React Native" },
  { from: "tdc", text: "any result or number? e.g. \"120 users\", \"grade A\", \"3 events\" (or say skip)" },
  { from: "me", text: "class ke 40 students ne use kiya" },
  { from: "tdc", text: "here's how i'd write it. keep what's right:" },
];
const CHAT_SUGGESTIONS = { kind: "bullets", section: "projects", field: "projects", entryId: "p1", items: ["Built the scoring and login for a class quiz app in React Native", "Launched the app to 40 classmates, who used it for weekly quizzes"] };

// owner's screenshot case: a fresher with 18 required items left, 51% of the page
const M18 = {
  _id: "m18", template: "campus", settings: { track: "fresher", gate: true },
  personalInfo: { firstName: "Hira", lastName: "Example", email: "hira.example@example.com", phone: "", city: "" },
  professionalSummary: { summary: "BS IT student." },
  education: [{ _id: "e1", institution: "Sample University", degree: "" }],
  workExperience: [{ _id: "w1", company: "Sample Studio", position: "Design intern", description: "Made posts." }, { _id: "w2", company: "Family shop", position: "Helper", achievements: [] }],
  projects: [{ _id: "p1", name: "Portfolio Website", description: "My personal website" }],
  skills: [{ name: "Figma" }, { name: "HTML" }], activities: [], volunteering: [], awards: [], certifications: [], languages: [],
};

const BROWSER = {
  "templates-tab": { screen: "TemplateStudio", params: { resumeId: "m18" }, resumes: [M18] },
  "missing-tab": { screen: "TemplateStudio", params: { resumeId: "m18", tab: "missing" }, resumes: [M18] },
  "blocked-download": { screen: "ViewResume", params: { resumeId: "m18" }, resumes: [M18] },
  start: { screen: "ResumeStart", params: {}, resumes: [] },
  "start-track": { screen: "ResumeStart", params: {}, resumes: [] },
  "upload-review": { screen: "ResumeImportReview", params: { resumeId: "up1", from: "upload" }, resumes: [UPLOADED] },
  "profile-review": { screen: "ResumeImportReview", params: { resumeId: "pr1", from: "profile", report: { source: "profile" } }, resumes: [PROFILE] },
  "fresh-step": { screen: "ResumeBuilder", params: { resumeId: "fr1", stepKey: "projects" }, resumes: [FRESH] },
  chat: { screen: "ResumeCoachChat", params: { resumeId: "ch1" }, resumes: [CHAT], chat: { all: CHAT_ALL, suggestions: CHAT_SUGGESTIONS } },
  "gap-thin": { screen: "ResumeGapCheck", params: { resumeId: "bug1", next: "finish" }, resumes: [THIN] },
  "gap-pass": { screen: "ResumeGapCheck", params: { resumeId: "ok1", next: "finish" }, resumes: [STRONG] },
};
const SCENES = [
  { id: "templates-tab", file: "09-templates-tab-with-banner", title: "the template step: templates always open, 'missing (18)' tab, the banner", measure: M18, height: 1300 },
  { id: "missing-tab", file: "10-missing-tab-grouped", title: "the missing tab: grouped by section, one card per entry, 'see example' once", measure: M18, height: 1700, steps: [{ click: "see example: Design intern" }] },
  { id: "blocked-download", file: "11-download-blocked", title: "download waits: the top item named, 'see what's missing' opens the tab", measure: M18, steps: [{ click: "Save to", wait: 600 }] },
  { id: "start", file: "01-start-four-ways", title: "the four ways to start (Resume → create resume)" },
  { id: "start-track", file: "02-start-track-question", title: "before every way: \"have you done an internship or job yet?\"", steps: [{ click: "upload my cv" }] },
  { id: "upload-review", file: "03-upload-what-we-found", title: "upload my cv → here's what we found (editable, uncertain values marked)", height: 1100 },
  { id: "profile-review", file: "04-profile-what-tdc-knows", title: "build from my tdc profile → what tdc already knows, then the gap check", height: 1000 },
  { id: "chat", file: "06-build-by-chatting", title: "build it by chatting: Roman Urdu in, English lines out, cards for what was added", height: 1200, scroll: 4000 },
  { id: "gap-thin", file: "07-gap-check-blocks-the-bug", title: "the bug: 100% on the old score, thin content → the gap check blocks and explains", measure: THIN, height: 1300 },
  { id: "gap-pass", file: "08-gap-check-passes", title: "a fresher with no work experience: every minimum + a full page → 100%, continue unlocked", measure: STRONG },
];
module.exports = { M18, SCENES, BROWSER, THIN, STRONG, UPLOADED, PROFILE, FRESH, CHAT };
