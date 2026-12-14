// app/src/api/audiencePromptApi.js
// Push targeting phase 1 (flag pushTargeting, students): "where are you?" for pushes about your campus and city.
// The server decides when to ask (routes/meAudiencePrompt.routes.js): only while the city or the matched university
// is missing; after "not now", once more 30 days later, then never. Flag off: 404 (the app shows nothing).
//   status()                → { ask, missing: { city, university } }
//   save({ universityId, city }) → the same, after saving (the city comes from the university when it is missing)
//   dismiss()               → { ask: false }
import api from "./api";

const data = (r) => r?.data?.data ?? null;
export const audiencePromptApi = {
  status: async () => data(await api.get("/me/audience-prompt", { timeout: 10000 })),
  save: async (body) => data(await api.post("/me/audience-prompt", body, { timeout: 10000 })),
  dismiss: async () => data(await api.post("/me/audience-prompt", { dismiss: true }, { timeout: 10000 })),
};
export default audiencePromptApi;
