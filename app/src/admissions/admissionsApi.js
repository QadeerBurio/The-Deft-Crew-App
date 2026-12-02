// app/src/admissions/admissionsApi.js — the admissions tracker's server calls (feat/admissions, flag admissionsV1).
//   list(filters)      GET /api/admissions?…   → { items, facets, total }
//   detail(id)         GET /api/admissions/:id → { admission, related, saved }
//   savedMine()        GET /api/admissions/saved/mine → { items } (saved admissions and scholarship programmes)
//   save(kind, id) / unsave(kind, id)   the existing saved items (kind "admission" or "scholarship"); reminders
//                      14 / 7 / 1 days before the deadline come from the server
//   enabled()          is the flag on for this account
import api from "../api/api";
import { flagOn } from "../api/appFlags";
import { query } from "./logic";

export const enabled = () => flagOn("admissionsV1");
export const list = (filters) => api.get(`/admissions${query(filters)}`).then((r) => r.data);
export const detail = (id) => api.get(`/admissions/${encodeURIComponent(id)}`).then((r) => r.data);
export const savedMine = () => api.get("/admissions/saved/mine").then((r) => r.data?.items || []);
export const save = (kind, id) => api.post(`/engagement/saved/${kind}/${encodeURIComponent(id)}`).then((r) => r.data);
export const unsave = (kind, id) => api.delete(`/engagement/saved/${kind}/${encodeURIComponent(id)}`).then((r) => r.data);

export default { enabled, list, detail, savedMine, save, unsave };
