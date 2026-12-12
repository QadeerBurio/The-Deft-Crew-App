# Welcome to your Expo app 👋

This is an [Expo](https://expo.dev) project created with [`create-expo-app`](https://www.npmjs.com/package/create-expo-app).

## Get started

1. Install dependencies

   ```bash
   npm install
   ```

2. Start the app

   ```bash
   npx expo start
   ```

In the output, you'll find options to open the app in a

- [development build](https://docs.expo.dev/develop/development-builds/introduction/)
- [Android emulator](https://docs.expo.dev/workflow/android-studio-emulator/)
- [iOS simulator](https://docs.expo.dev/workflow/ios-simulator/)
- [Expo Go](https://expo.dev/go), a limited sandbox for trying out app development with Expo

You can start developing by editing the files inside the **app** directory. This project uses [file-based routing](https://docs.expo.dev/router/introduction).

## Get a fresh project

When you're ready, run:

```bash
npm run reset-project
```

This command will move the starter code to the **app-example** directory and create a blank **app** directory where you can start developing.

## Expo project: never edit app.json for it

`app.json` always points at the app's own Expo project: owner `aqkhan621`, slug `tdc`, `extra.eas.projectId` `d14cdf3a-2494-4d4f-bee0-90f862bf3389`. The store builds get their updates from that project. A commit that changes any of the three is blocked by the pre-commit hook ("app.json points to another Expo project, revert it before committing"), and `tests/app/eas-project.test.js` (first step of `npm test`) fails. The hook is installed by `npm install` / `npm ci`.

To test on another Expo account, create `app.config.local.js` (git-ignored, never committed) and put the other project in it, for example from `EAS_PROJECT_ID`:

```js
// app.config.local.js: local only
module.exports = (config) => ({
  ...config,
  owner: "your-expo-account",
  slug: "your-slug",
  extra: { ...config.extra, eas: { ...config.extra?.eas, projectId: process.env.EAS_PROJECT_ID } },
  updates: { ...config.updates, url: `https://u.expo.dev/${process.env.EAS_PROJECT_ID}` },
});
```

`app.config.js` applies it on top of `app.json` only when you run with `EXPO_LOCAL_OVERRIDE=1` (for example `EXPO_LOCAL_OVERRIDE=1 EAS_PROJECT_ID=<id> npx expo start`). Without that variable the file is ignored and a one-line warning is printed, so a forgotten file can't move a build to another project. Delete it when you're done.

## Learn more

To learn more about developing your project with Expo, look at the following resources:

- [Expo documentation](https://docs.expo.dev/): Learn fundamentals, or go into advanced topics with our [guides](https://docs.expo.dev/guides).
- [Learn Expo tutorial](https://docs.expo.dev/tutorial/introduction/): Follow a step-by-step tutorial where you'll create a project that runs on Android, iOS, and the web.

## Join the community

Join our community of developers creating universal apps.

- [Expo on GitHub](https://github.com/expo/expo): View our open source platform and contribute.
- [Discord community](https://chat.expo.dev): Chat with Expo users and ask questions.
"# The-Deft-Crew-App" 
