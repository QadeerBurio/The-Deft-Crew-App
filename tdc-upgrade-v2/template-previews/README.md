# Template previews (all 50)

Made by `node tests/templates/render-previews.js` from the app's own renderer (`utils/resumeRender.js`, the registry)
with the fonts the phone embeds. Every preview uses the same **sample** resume (`tests/templates/sample.js`): a made-up
student, not a real person. In the app the gallery draws each card live from the student's own resume.

| # | Template | Collection | Badge | Page fill (sample) |
|---|---|---|---|---|
| 1 | Modern (`modern_ats`): clean sans-serif, coloured headings | ATS Pro | ATS-safe | 109% (2 pages: an older template; "fit on one page" makes it one) |
| 2 | Classic (`stanford`): serif, centred name, ruled headings | ATS Pro | ATS-safe | 107% (2 pages: an older template; "fit on one page" makes it one) |
| 3 | Compact (`jakes`): tight spacing, fits more on one page | ATS Pro | ATS-safe | 89% |
| 4 | Minimal (`rezi`): black and white, no colour at all | ATS Pro | ATS-safe | 107% (2 pages: an older template; "fit on one page" makes it one) |
| 5 | Executive (`faang`): serif headings, bold name bar | ATS Pro | ATS-safe | 110% (2 pages: an older template; "fit on one page" makes it one) |
| 6 | Campus (`campus`): a colour band for your name, clean sections | Fresher & Student | ATS-safe | 98% |
| 7 | First Step (`first_step`): centred and calm, serif headings | Fresher & Student | ATS-safe | 99% |
| 8 | Fresh Start (`fresh_start`): bold name, a coloured bar on each heading | Fresher & Student | ATS-safe | 97% |
| 9 | Society Leader (`society_leader`): leadership and activities right after education | Fresher & Student | ATS-safe | 98% |
| 10 | Project First (`project_first`): projects on top, for builders and makers | Fresher & Student | ATS-safe | 99% |
| 11 | Internship Ready (`internship_ready`): compact, education and skills up front | Fresher & Student | ATS-safe | 89% |
| 12 | Scholar (`scholar`): academic: education, awards and research first | Fresher & Student | ATS-safe | 98% |
| 13 | Harvard (`harvard`): the classic: serif, centred, ruled headings | ATS Pro | ATS-safe | 96% |
| 14 | Clean Line (`clean_line`): minimal sans, thin lines, lots of air | ATS Pro | ATS-safe | 98% |
| 15 | Two-tone (`two_tone`): name and headings in two calm colours | ATS Pro | ATS-safe | 99% |
| 16 | ATS Plain (`ats_plain`): the plainest layout portals read: one column, black text | ATS Pro | ATS-safe | 98% |
| 17 | Dev Stack (`dev_stack`): projects and skills up top, for software roles | Tech / IT | ATS-safe | 98% |
| 18 | Code Clean (`code_clean`): quiet sans, thin rules, built to scan | Tech / IT | ATS-safe | 98% |
| 19 | Data Lens (`data_lens`): skills first, teal headings, for data and analytics | Tech / IT | ATS-safe | 98% |
| 20 | Cloud Side (`cloud_side`): two columns: skills and tools in a side panel | Tech / IT | design | 72% |
| 21 | Banker (`banker`): serif, small capitals, the look banks expect | Business & Finance | ATS-safe | 96% |
| 22 | Analyst (`analyst`): navy headings, numbers easy to find | Business & Finance | ATS-safe | 98% |
| 23 | Consulting (`consulting`): serif headings with a burgundy rule | Business & Finance | ATS-safe | 98% |
| 24 | Ledger (`ledger`): two columns: numbers-first layout with a side panel | Business & Finance | design | 70% |
| 25 | Portfolio (`portfolio`): two columns, a coloured side panel and room for a photo | Design / Creative | design | 72% |
| 26 | Studio (`studio`): a bold name and a coloured bar on each heading | Design / Creative | ATS-safe | 98% |
| 27 | Canvas (`canvas`): two columns in berry, photo on by default | Design / Creative | ATS-safe | 70% |
| 28 | Gallery (`gallery`): centred, spaced headings, calm teal | Design / Creative | ATS-safe | 95% |
| 29 | Blueprint (`blueprint`): royal blue rules, projects right after experience | Engineering | ATS-safe | 98% |
| 30 | Workshop (`mechanic`): compact and practical, green headings | Engineering | ATS-safe | 90% |
| 31 | Circuit (`circuit`): two columns: tools and certificates on the side | Engineering | design | 70% |
| 32 | Clinical (`clinical`): clean teal, education and licences up front | Medical / Healthcare | ATS-safe | 98% |
| 33 | Care (`care`): centred and warm, a short green line under each heading | Medical / Healthcare | ATS-safe | 98% |
| 34 | Rounds (`medic_side`): two columns: licences and skills on the side | Medical / Healthcare | design | 70% |
| 35 | Classroom (`classroom`): friendly olive headings, activities near the top | Teaching | ATS-safe | 97% |
| 36 | Lecturer (`lecturer`): serif, centred, ruled headings | Teaching | ATS-safe | 97% |
| 37 | Mentor (`mentor`): a plum bar on each heading | Teaching | ATS-safe | 97% |
| 38 | Pitch (`pitch`): your name on a colour band, results up front | Sales & Marketing | ATS-safe | 98% |
| 39 | Growth (`growth`): berry name and spaced headings, for marketing | Sales & Marketing | ATS-safe | 95% |
| 40 | Brand Side (`brand_side`): two columns: skills and tools beside your campaigns | Sales & Marketing | design | 70% |
| 41 | Mono (`mono`): black and white, nothing else | Minimal | ATS-safe | 97% |
| 42 | Whitespace (`whitespace`): airy spacing, slate lines | Minimal | ATS-safe | 98% |
| 43 | Paper (`paper`): serif and quiet: no rules, no colour | Minimal | ATS-safe | 94% |
| 44 | Split (`split`): two columns: contact skills on the left, story on the right | Two-column | design | 72% |
| 45 | Sidebar Right (`sidebar_right`): two columns with the side panel on the right | Two-column | design | 70% |
| 46 | Modern Split (`modern_split`): two columns, ocean blue headings | Two-column | design | 70% |
| 47 | Compact Split (`compact_split`): two columns, tighter: fits more | Two-column | design | 66% |
| 48 | Boardroom (`boardroom`): serif headings, a bold bar under your name | Executive | ATS-safe | 99% |
| 49 | Director (`director`): centred serif, small capitals | Executive | ATS-safe | 98% |
| 50 | Executive Side (`executive_side`): two columns in burgundy, achievements on the right | Executive | design | 70% |

`00-contact-sheet.png` shows all of them side by side.
