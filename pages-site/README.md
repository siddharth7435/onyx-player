# ONYX Web — static GitHub Pages test

This is an experimental static web build using the ONYX player interface. No application server, build step, secret, or Android APK is required.

## Publish
This repository keeps the existing ONYX application source at the root and stores this static site in `pages-site/`. The `Deploy GitHub Pages` workflow uploads the **contents** of `pages-site/` as the root Pages artifact; no Node, Python, extractor service, build step, token, or APK runs on Pages. The site is served at the repository's HTTPS Pages URL, including under its `/repository-name/` subpath. Keep asset references relative to `index.html` so that subpath continues to work.

To preview locally, run `python3 -m http.server 8080 --directory pages-site` from the repository root and open `http://localhost:8080/`. Opening `index.html` directly as a file is not supported. The deployed site is served over HTTPS.

## Playback and limitations
- Local playback runs in the browser. Format support varies by browser/device; some iPhones may not support all audio formats. Local files are decoded in memory, so very large files may be slow or use significant RAM.
- YouTube playback uses the official visible YouTube IFrame player. Paste a YouTube URL or video ID into search to bypass third-party search; text searches still depend on public Piped mirrors. Some videos disallow embedding, playback may need a tap, and ad/background behavior is controlled by YouTube and the browser. **YouTube audio cannot pass through ONYX effects**. API integration passed mocked browser tests but the live sandbox iframe failed to start, so successful real-world YouTube playback is not verified. Public mirrors can be unavailable and receive search queries.
- Static hosting does not provide offline audio streaming, a native Android service, or Android's extractor. Browser background throttling, codecs and output behavior vary. The fixed sound profile adds effects but cannot restore lost audio information. Some remote sources may bypass effects where cross-origin access is blocked.
- The seek bar previews while dragging and commits when released, so sound jumps to the selected position on release. Keyboard: arrows ±5 seconds, Page Up/Down ±15, Home/End. For network streams seek availability and delays depend on the remote source and browser.
- No claim of gapless or stutter-free playback, bit-perfect output, universal codec compatibility, or a subjective clarity improvement has been verified.

## Notes
This is based on a recovered compiled bundle; the full original frontend source is not included here. The included LICENSE is from the reconstructed ONYX project. Review third-party dependency licenses, rights to music, branding, and service terms before public release.

## YouTube test status
The YouTube integration uses the official iframe API, not mirror audio extraction. The deploy workflow runs a real-browser attempt against the final HTTPS Pages URL. Treat playback as verified only when the latest workflow log reports a playing iframe with an advancing clock; video owners and YouTube can still block individual embeds. Videos with disabled embedding must be opened on YouTube.
