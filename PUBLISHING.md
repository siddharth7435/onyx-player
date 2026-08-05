# 🚀 ONYX — Complete Publishing Guide (beginner-proof)

Three missions, zero prior GitHub knowledge required:

1. **Mission A** — put the code on GitHub (public repo)
2. **Mission B** — publish Releases with `onyx-setup.exe` + `onyx-android.apk` + `dist.zip` (built automatically in the cloud — you don't even need Node on your PC)
3. **Mission C** — turn it into a live website with GitHub Pages

> ⏱ Total time: ~20 minutes of clicking + ~15 minutes of waiting for cloud builds.
> 💰 Cost: **₹0 forever** — GitHub Actions and Pages are free for public repos.

---

## Mission A — Put the code on GitHub

### A1. Create the repo (website only, nothing to install)

1. Go to **https://github.com** and sign in.
2. Top-right **+** → **New repository**.
3. Fill in:
   - **Repository name:** `onyx-player`
   - **Visibility:** ✅ **Public** *(required for free unlimited Actions & Pages)*
   - ❌ Do **NOT** tick "Add a README" / ".gitignore" / "License" *(the project already has all three — adding them causes conflicts)*
4. Click **Create repository**. You'll land on an empty repo page.

### A2. Upload the code — pick ONE way

#### 🖱 Way 1 — drag & drop in the browser (easiest)

1. On the empty repo page, click the **"uploading an existing file"** link.
2. Open your `onyx-player` folder in Explorer/Finder **in another window**.
3. Select **everything EXCEPT** these folders/files:
   - ❌ `node_modules/` (huge — GitHub rejects it, and it's auto-generated)
   - ❌ `dist/`, `dist.zip`, `release/` (build outputs — the cloud rebuilds these for you)
   - ✅ **DO include** the `.github/` folder (holds the release magic) and `.gitignore` (if hidden, enable "show hidden files")
4. Drag the selection into the GitHub page. Wait for the upload bar to finish.
5. Scroll down → click the green **Commit changes** button.
6. ✅ Done — your repo now shows the full project.

#### ⌨ Way 2 — git commands (better long-term)

Install Git once (`winget install Git.Git` in PowerShell), then:

```powershell
cd path\to\onyx-player
git init
git add .
git commit -m "ONYX v1.0.0 — initial release"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/onyx-player.git
git push -u origin main
```

*(Sign in via the popup browser window the first time.)*

**Checkpoint:** refresh the repo page — you should see `package.json`, `src/`, `electron/`, `.github/` and the README rendered at the bottom.

---

## Mission B — Release with .exe + .apk + dist.zip

The repo already contains `.github/workflows/release.yml`. It activates when you create a **tagged release** and builds everything in the cloud on real Windows/Linux machines.

### B1. One-time settings check (30 seconds)

1. Repo → **Settings** → left sidebar **Actions** → **General**.
2. **Actions permissions:** *"Allow all actions and reusable workflows"* → Save.
3. **Workflow permissions:** select **"Read and write permissions"** → Save.
   *(This lets the workflow attach files to your release automatically.)*

### B2. Create your first release

1. Repo main page → right sidebar → **Releases** → **"Create a new release"**.
2. Click **"Choose a tag"** → type **`v1.0.0`** exactly → click **"+ Create new tag: v1.0.0 on publish"**.
   > ⚠️ The tag **must start with `v`** (v1.0.0, v1.1.0, v2.0.0…) or the pipeline won't trigger.
3. Title: `ONYX v1.0.0`. Description: anything (or click **Generate release notes**).
4. Click the green **"Publish release"** button.

### B3. Watch the robots work

1. Go to the **Actions** tab. You'll see the **Release** workflow running with 3 jobs:
   - `web` → builds & zips the website bundle
   - `windows` → fetches yt-dlp.exe, packs the NSIS installer
   - `android` → spins up Android SDK, compiles the APK
2. Wait **8–20 minutes** until all three show ✅ green.
3. Go back to **Releases** → your `v1.0.0` release now has these attached automatically:

| File | Who downloads it |
|---|---|
| `onyx-setup.exe` | Windows users — one-click installer |
| `onyx-android.apk` | Android users — direct install |
| `dist.zip` | Anyone who wants to self-host the web version |

**Checkpoint:** send the exe/apk link to a friend — it downloads straight from the release page. 🎉

### B3-Troubleshooting

| Problem | Fix |
|---|---|
| No workflow running after publish | Tag didn't start with `v` → delete the release, redo B2 with `v1.0.0` |
| Job shows red ❌ | Open it → click the failed step → read the last 30 lines of log. Fix, then top-right **"Re-run failed jobs"** |
| "Resource not accessible by integration" | B1 step 3 wasn't saved — set workflow permissions to Read/write and re-run |
| Need to redo a botched release | Releases → delete it; Tags → delete the tag; start B2 again |

### B4. Installing the APK on a phone (what your users do)

1. Download `onyx-android.apk` on the phone.
2. Android asks to allow installs from this source → **Allow**.
3. Play Protect may warn "unknown app" → **Install anyway**.
   *(Normal: the CI APK is debug-signed. Submit proper signing later if you ever go to the Play Store — notes are at the bottom of `release.yml`.)*

---

## Mission C — Turn it into a live website (GitHub Pages)

The repo ships a ready-made `pages.yml` workflow. The web version searches & plays music on its own (via public, keyless Piped API instances with automatic failover — the desktop app still uses its local yt-dlp engine and stays the premium experience).

### C1. The 30-second setup

1. Repo → **Settings** → left sidebar **Pages**.
2. Under **Build and deployment → Source**, choose **GitHub Actions** (not "Deploy from a branch").
3. Done. There is no step 3.

### C2. Trigger a build

- If you pushed Mission A **after** adding `pages.yml`, it may have already run — check the **Actions** tab for a green **Pages** workflow.
- If not, make any tiny commit (edit README on GitHub → pencil icon → change a word → **Commit changes**). The push triggers it.

### C3. Your site is live 🌐

- URL: **https://YOUR-USERNAME.github.io/onyx-player/**
- First deploy takes 2–10 minutes to appear. (404 before that is normal — refresh later.)
- Every future push to `main` redeploys automatically. Your site literally cannot go stale.

### C4. Verify it works

1. Open the URL → dark ONYX UI loads, orb animating.
2. Search `kesariya` → results stream in with infinite scroll.
3. Hit play. If the CDN blocks browser access you'll see an amber **DIRECT** chip — that's the CORS fallback working as designed; audio still plays clean.
4. Lyrics button → Hindi/Hinglish/English tabs. Local **files** play with the full DSP chain even on the web.

### C5 (optional). Custom domain

Own `onyxmusic.in`? Settings → Pages → **Custom domain** → enter it → add a `CNAME` DNS record at your registrar pointing to `YOUR-USERNAME.github.io` → tick **Enforce HTTPS** after ~15 min.

### C6 (alternative). Manual hosting of an existing dist.zip

Don't want Actions? Create a second public repo `onyx-web` → upload the **contents** of `dist.zip` (just `index.html` + the `assets/` folder — 3 files) → Settings → Pages → **Deploy from a branch** → `main` / `/ (root)` → Save → live at `https://YOUR-USERNAME.github.io/onyx-web/`.
> Method C1 is better — it rebuilds from source every push so the site never diverges from the app.

---

## 🔄 Releasing updates forever after

Changed some code? Ship a new version in 60 seconds:

```powershell
git add .
git commit -m "faster orb shader"
git push
# then on GitHub: Releases → Draft new release → tag v1.0.1 → Publish
```

The cloud rebuilds and re-attaches all three files to the new release. The old releases stay downloadable. You never need to build the exe/apk on your own PC.

---

## 🆘 Panic FAQ

- **"'main' branch doesn't exist"** → your repo is empty; finish Mission A2 first.
- **Push asks for a password** → GitHub removed password auth; use the browser sign-in popup (Git Credential Manager handles it) or a Personal Access Token.
- **Repo must stay public?** Yes — free unlimited Actions minutes + Pages require public. (The app collects no data, so public is safe.)
- **Someone reported the exe as a virus** → unsigned-Electron false positive; it happens to every indie app. Tell them to click "More info → Run anyway", or release notes can link to a VirusTotal scan.
- **yt-dlp goes stale months from now** → users run `npm run yt:update` locally; for releases just cut a new tag — CI always fetches the *latest* yt-dlp at build time. 🎯
