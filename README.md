# WinLab

An offline course that teaches Windows 11, PowerShell, the terminal, Windows internals, administration and security. It runs in the browser and installs on an iPad. A simulated Windows PC is built in, so you can practise without owning one.

## Put it online

1. In this repository, open **Settings → Pages**.
2. Under **Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.
3. After a minute the site is at `https://<your-name>.github.io/<repository>/`.

## Install on an iPad

1. Open that address in Safari.
2. Tap **Share → Add to Home Screen**.
3. Open WinLab from the Home Screen once while online. Settings shows when it is ready for offline use.

## Change the course

Lessons are plain text in `content/`. The format is described at the top of `js/content.js`. Checks for hands-on tasks are in `js/checks.js`, and missions are in `js/missions.js`.

```bash
npm run stamp
```

```bash
npm test
```

Run `stamp` after every change, or installed copies will not update. `test` runs every example, model answer and mission in the simulator. Neither needs any packages.

## Limits

The lab PC is a simulation. It covers the commands in the course and many of their options, not all of PowerShell.

The Cascadia Code font is included under the SIL Open Font License (`fonts/OFL.txt`).
