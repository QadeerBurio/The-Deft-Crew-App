# Over-the-air plan (EAS Update), final

How to send the app's JavaScript on `main` to phones without a store build: check the project first, then a test
channel, then production, once per live store version, and how to roll back. **Nothing here has been run by the
developer.** The owner runs it. `eas.json` was not opened (owner rule); its channel names come from the commands below.

## 0. The Expo project: d14cdf3a, the only one

**d14cdf3a (`@aqkhan621/tdc`) is the app's only Expo project** (fix/eas-project, 3 Dec 2026). The committed
`app.json` has:

| setting | value |
|---|---|
| `expo.owner` | `aqkhan621` |
| `expo.slug` | `tdc` |
| `expo.extra.eas.projectId` | `d14cdf3a-2494-4d4f-bee0-90f862bf3389` |
| `expo.updates.url` | `https://u.expo.dev/d14cdf3a-2494-4d4f-bee0-90f862bf3389` |

Builds, `eas update` and the phones' update checks all use that one project. `tests/app/eas-project.test.js` fails if
owner, projectId and updates.url ever point at different projects again, or move off these values (changing them is the
owner's decision; the test changes with it). Nothing is set up per clone any more: publish from a clean clone of `main`
as it is.

Before publishing:

1. `eas login` as **aqkhan621**; `eas whoami` must print aqkhan621 and `eas project:info` must print
   `@aqkhan621/tdc` and d14cdf3a.
2. Every store version that should take the update listens to d14cdf3a: its build commit's `app.json` has
   `updates.url` on d14cdf3a (true for 1.2.1, 1.2.2 and every build from 1.3.1 on).

History (why this section used to be longer): owner / projectId switched between d14cdf3a (aqkhan621) and 112506b0
(`@aqkhan622/Testting`) several times (408c224, c7de49e, b479402, cdf72e6, b104b4a, 377e3e5), while `updates.url` stayed on
d14cdf3a from b479402 (13 Nov) on. So builds made while projectId was 112506b0 (e.g. the iOS 1.2.1 / 1.2.2 store builds)
are listed in 112506b0 but their phones ask d14cdf3a for updates. 112506b0 is not used by the app any more; publish
nothing there.

Also in step 0:
- **Channels:** `eas channel:list` and `eas branch:list` in d14cdf3a: note the store builds' channel (normally
  `production`) and the internal / preview one (e.g. `preview`).
- **Runtime:** the policy is `appVersion`, so each store version is its own runtime (`1.2.2`, `1.2.1`, ...). An update
  reaches only phones whose installed binary has exactly that version.

### What the read-only checks found (r9, 25 Nov 2026; history, before the projects were unified)

- Logged in as `aqkhan622`; this checkout published to **112506b0** then (it publishes to d14cdf3a now).
- The iOS store builds 1.2.2 (build 69, a717165) and 1.2.1 (build 66, 707a55d) are listed in 112506b0, but the
  `updates.url` in both commits is **d14cdf3a**: iOS phones ask d14cdf3a (aqkhan621). No Android build is listed in
  112506b0: the Android store builds were made in d14cdf3a too. So **`LIVE_PROJECT` = d14cdf3a (aqkhan621)** for the
  builds the developer could see; confirm Android on the d14cdf3a dashboard.
- The iOS build record shows **no channel**. If the dashboard confirms no channel on the production builds, no
  `eas update` can reach them: a store build from 1.3.1 on (a channel in `eas.json`, the one project) is the way.
  Check this before anything in §2.

## 1. Can a runtime take this update? (native compatibility)

For each live version `V`: `git diff <V's build commit> main -- package.json`.
- Releases 1-8 add **no native module**. JS-only additions: `@tanstack/query-async-storage-persister`,
  `@react-navigation/native-stack` (uses `react-native-screens ~4.16.0`, which `V` must already have: check `V`'s
  package.json).
- If `V` lacks a native module that `main` imports, `V` gets **no** update: skip it.
- App links, install referrer, rate-us, Sentry and Proguard are not on `main`; they ship in 1.3.0.

## 2. Test channel first (per runtime)

In the clean clone (step 0), on `main`'s release commit, for each runtime `V` that passed step 1:

1. Set `"version": "V"` in the clone's `app.json` (not committed).
2. `npx expo export -p android -p ios` must succeed (the developer's release runs: OK on release/r8).
3. `eas update --channel preview --platform all --message "release r8 for runtime V (<commit>)"`
4. On a test phone with a **preview build of version V** from d14cdf3a: open the app twice (first launch
   downloads, second applies). EAS dashboard → Updates shows the group id: write it down.
5. Check: every screen students use most (Home, crew, Brands → claim, Events, Confessions, Chat, Resume) opens and goes
   back; the crew screen renders (the r8 crash fix); no crash in 20 minutes; with all flags off the app looks as before.

## 3. Production (the same group, staged)

1. `eas update:republish --group <tested group id> --destination-channel production`
   (check option names with `--help` on the CLI version used).
2. If the CLI offers a rollout percentage (`eas channel:rollout --help`): 10 %, then 50 %, then 100 %, a day apart.
   Otherwise all at once, at a quiet hour.
3. Watch 48 hours: Play Console → Android vitals, App Store Connect → Crashes, Railway logs (500s), support messages.
4. Repeat per runtime `V`.

## 4. Rollback

- To the previous update on that runtime: `eas update:republish --group <previous good group id> --destination-channel production`
- To the JavaScript inside the store build: `eas update:roll-back-to-embedded --channel production --runtime-version V`
  (check `--help`).

Phones take it on their next two launches. The server needs nothing: old app versions keep working against it (checked
in every release; since r8 by `tests/store-app-compat`).

## 5. Don't

- Publish before step 0's checks, or to production without the test channel.
- Publish from the working copy with uncommitted `app.json` edits, or to any project other than d14cdf3a.
- Publish a bundle that imports a native module the runtime lacks.
- Switch flags on in the same hour as an update (one change at a time: FLAG-ROLLOUT.md).
