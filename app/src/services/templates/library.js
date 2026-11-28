// app/src/services/templates/library.js
// P3c template studio: the library templates (config in the shared renderer) with the app-only approval gate, the
// ATS result of the five older templates and the collection names.

// resume full fix: everything here comes from the one registry in ../../utils/resumeRender.js (shared with the server:
// the allowed ids and the admin's hide list read the same list). Adding a template = one entry there.
// approved: the owner's design sign-off; only approved templates show in the app's gallery. The admin hides any single
// one later without an app update (hiddenTemplates).
import { LIBRARY as SHARED, REGISTRY, COLLECTIONS as SHARED_COLLECTIONS } from '../../utils/resumeRender';

export const LIBRARY = SHARED.map((t) => ({ ...t, approved: t.approved === true }));

// the five older templates' ATS result (tests/app/resume-ats.test.js; Minimal since its headings went 0.08em -> 0.05em)
export const OLD_BADGES = Object.freeze(Object.fromEntries(REGISTRY.filter((t) => t.older).map((t) => [t.id, t.ats])));
export const approvedLibrary = () => LIBRARY.filter((t) => t.approved === true);

export const COLLECTIONS = SHARED_COLLECTIONS;
