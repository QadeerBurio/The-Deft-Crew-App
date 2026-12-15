# Jobs city filters, search, and employer location

Implementation plan for the Testting app, employer portal, and server.

## Current behavior

| Area | What exists today |
| --- | --- |
| Mobile Jobs | The listing card shows the location supplied by the job. Search and work arrangement filters exist. The feed does not select a city from the student profile or Home location. |
| Home → Near Me | A signed-in student can grant foreground location access. Home reads coordinates for nearby deals, but the resolved city is not shared with the Jobs screen. |
| Employer portal → Jobs | The form already has a required free-text **Location** field and an **On-site / Hybrid / Remote** selector. The location example currently says New York. There is no dedicated Pakistani city picker. |
| Job data | The job model stores a location string and work arrangement. Some older or imported listings may have only a general location. |
| Mobile APIs | **All listings** supports a location query. **Easy apply** does not apply that query. The two routes need a consistent city filter before pagination. |
| Jobs website | The public web Jobs API already recognises a list of city slugs and derives a city from the existing location text. This is a useful starting point for shared city matching. |

## Student experience

- Add **All cities**, **Karachi**, **Islamabad**, and **Lahore** below the Jobs search field. Offer **More cities** through a searchable picker fed by the supported city list.
- Show the selected city on both **All listings** and **Easy apply**. Searching or switching tabs keeps the city selection. Selecting a different city or clearing it resets pagination.
- Show city and work arrangement on cards when known. Job details retain the full public location. A remote-only listing without a city displays **Remote**.
- Keep **Remote** as a work arrangement filter. Selecting a city returns postings associated with that city. Nationwide remote roles are available through **All cities → Remote**. If a city has no matches, show **See all cities** and **Browse remote jobs**.
- Use a clear search placeholder such as **Search job title, company, or skill**. Include department, category, and location in the searchable fields. Search and city are combined, so searching for Marketing with Karachi selected returns matching Karachi jobs.

### How the app chooses a city

1. An explicit choice in Jobs wins, including **All cities**. Keep it for the browsing session.
2. If Home location permission is already granted and a recent, reliable device location is available, resolve it to a supported city on the phone. For example, a device in Islamabad opens Islamabad jobs even when the profile lists Lahore. Display the selected city and let the student change it.
3. Otherwise, use a recognised city from the student profile. Prefer an explicitly provided profile value. Older profiles may contain a default Karachi value, so do not treat a generic country or unconfirmed default as a location fix.
4. Guests, students with denied permissions, and students without a reliable device or profile city can browse **All cities** immediately.

Home should publish only the resolved city to an app-level location state. Reuse the existing foreground permission and position flow. Jobs should not ask for permission again, depend on a successful nearby-deals request, send exact coordinates to the Jobs API, or silently rewrite the profile. An incoming city must never overwrite a manual selection. If permission is revoked, stop using the device-derived city and fall back to the profile or All cities.

## Employer experience

Update the existing **Post a job** and **Edit job** forms rather than adding a second location field with the same purpose.

| Work arrangement | Fields and validation |
| --- | --- |
| On-site | Require a city. Offer an optional public area or office location. |
| Hybrid | Require the city where in-person work takes place. Offer an optional public area or office location. |
| Remote | Allow a city if the job is limited to that city. Otherwise use a region label such as **Remote within Pakistan**. |
| Other or unrecognised city | Accept a public location label. Keep the listing under **All cities** until the city can be mapped confidently. |

Put **Work arrangement** before the location fields. Replace the New York placeholder with a local example such as **Gulshan-e-Iqbal, Karachi**. The preview should show exactly what students will see, such as **Karachi · Hybrid** and the optional public location below. Existing postings open with their current location intact. Update create, edit, duplicate, employer listings, and CSV import together so city is carried consistently.

## Data and search design

- Add an optional normalised job city identifier, proposed as `citySlug`, alongside the existing public `location` text. Keep `locationType` as the work arrangement. The server validates supported city slugs on writes.
- Use one city registry for the employer picker, mobile filters, and backend matching. Start with the existing web city list. Avoid merging Rawalpindi into Islamabad unless the product explicitly offers a combined area.
- On historical jobs, derive the city from known location tokens only when the result is unambiguous. Leave nationwide, unknown, and multi-city text searchable under **All cities**. Start with a dry-run report before any production backfill.
- Apply city, work arrangement, search, and existing eligibility rules in the same backend query before pagination and counts. Both mobile feeds should accept `city=karachi` and return the same location semantics. For example, `search=marketing&city=karachi&page=1` means Karachi plus a Marketing match.
- Treat search input as bounded literal text. Use the existing public web search helper where suitable, or share its city and literal-search utilities without importing web-specific policy into the mobile feeds. Keep search debounced, cancel outdated requests, and reset to page one when a filter changes.
- Keep the existing location text in responses for older app builds and for the public detail screen. Check query performance before adding a database index.

## Build order

1. Agree on the city registry, remote behavior, and how to treat old profile-city defaults.
2. Add the optional city field and common server filtering. Verify both public mobile feeds return correct totals and page boundaries.
3. Update employer create, edit, duplicate, and import. Verify a newly posted Hybrid job in Lahore appears under Lahore in the app.
4. Share the resolved Home city at app level. Add Jobs city chips and More cities, then connect search, work arrangement, and both listing tabs.
5. Run a dry-run city backfill report. Roll out with backwards-compatible responses, then verify the public web jobs feed and older app builds.

## Acceptance checks

- Karachi, Islamabad, and Lahore each select correctly from a known Home location. Permission denial, loss of signal, or geocoding failure leaves Jobs usable.
- A student with an Islamabad profile can choose Karachi or All cities, and the selection survives search, refresh, and tab changes.
- A query matches titles, companies, skills, and location text. Rapid typing or switching cities cannot display an outdated response.
- All listings and Easy apply use the same city behavior, with accurate pagination and no duplicate results.
- New and edited employer postings display the expected city and work arrangement. Duplicate and import preserve city when present.
- Remote, unknown-city, and older imported jobs remain discoverable. A city with no results offers a clear way to broaden the search.
- Verify on Android and iOS with location granted and denied, plus on the employer portal at desktop and mobile widths.
