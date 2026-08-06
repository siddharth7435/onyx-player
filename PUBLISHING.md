# 🚀 ONYX Publishing Guide (beginner-proof)

Two missions. That's it. At the end you have a public repo whose **Releases**
tab automatically serves `onyx-setup.exe` (Windows) and `onyx-android.apk`
(Android) — built in the cloud every time you tag a version.

> 💰 Cost: **₹0 forever** — GitHub Actions are free for public repos.

---

## Mission A — Get the code onto GitHub (one time)

1. **Create the repo.** Go to <https://github.com/new>
   - Repository name: `onyx-player`
   - **Visibility: ✅ Public** *(required for free unlimited Actions minutes)*
   - Do **not** tick "Add a README" — the project already has one.
   - Click **Create repository**.

2. **Push the code** (PowerShell, inside your `onyx-player` folder):

   ```powershell
   git init
   git add .
   git commit -m "ONYX audio deck"
   git branch -M main
   git remote add origin https://github.com/YOUR-USERNAME/onyx-player.git
   git push -u origin main
   ```

   > Sign in when the GitHub window pops up. Later updates are just
   > `git add . && git commit -m "…" && git push`.

3. **Sanity check:** refresh the repo page — you should see `src/`,
   `android/`, `electron/`, `.github/workflows/release.yml`, etc.
   The **Actions** tab may already show a *Release* run if you pushed a tag
   before — ignore it for now.

---

## Mission B — Ship the apps (every release)

GitHub builds the `.exe` and `.apk` for you — **you never build on your own
machine.** All you do is create a *tag*.

**The 60-second way (web UI, no commands):**

1. Repo → **Releases** (right sidebar) → **Draft a new release**.
2. **Choose a tag** → type `v1.2.0` → **Create new tag: v1.2.0 on publish**.
3. Target: `main`. Title: `ONYX v1.2.0`. Click **Generate release notes**.
4. Click **Publish release**.
5. Go to the **Actions** tab → watch the **Release** workflow (Windows job
   ~10–15 min, Android job ~15–25 min — first Android build downloads the
   Gradle + extractor toolchain, later ones are cached).
6. When both jobs are ✅ green, reopen the release page — the assets are
   attached automatically:
   - `onyx-setup.exe` — Windows installer
   - `onyx-android.apk` — Android (enable *Install unknown apps* on the phone)

**Same thing from PowerShell, if you prefer:**

```powershell
git tag v1.2.0
git push origin v1.2.0
```

> Tag numbers must keep rising (`v1.2.0` → `v1.2.1` → …) and match the
> `version` field in `package.json`. Never reuse an old tag.

**Made a mistake?** Releases → the release → **Delete**, then repo → **Tags**
→ delete the tag, fix the code, push, and tag again fresh.

---

## Keep it healthy forever

| Thing breaks | The fix |
| --- | --- |
| Desktop playback after a YouTube change | Already self-heals — yt-dlp updates itself on every app launch |
| Android playback after a YouTube change | Bump the version in `capacitor-plugin-onyx-ytextractor/android/build.gradle` (`NewPipeExtractor:vX.Y.Z` → latest tag from <https://github.com/TeamNewPipe/NewPipeExtractor/tags>), push, tag a new release |

---

## ❓ FAQ

- **Do I upload the exe/apk myself?** No — the workflow attaches them to the
  release. (You *can* also drag-drop extra files manually on the release
  page: open the release → **Edit** (pencil) → drop files into the assets box.)
- **Red ❌ run?** Actions tab → click the run → click the failed job → copy
  the red error text → bring it here and I'll fix it with you.
- **Repo must stay public?** Yes — free unlimited Actions minutes require
  public. The app collects zero data, so public is safe.
- **Why not Play Store?** On-device extraction violates YouTube's ToS; stores
  remove such apps. GitHub Releases + sideloading keeps ONYX free forever.
