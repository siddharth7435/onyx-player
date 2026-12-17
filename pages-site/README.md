# ONYX Web — Open Audio Experiment

Static GitHub Pages test. Put the files in this folder (including index.html) into the publishing folder of your repository and enable GitHub Pages. Paths are relative and support a project subpath. No custom backend is included.

## What changed

- Local files use the browser's ordinary HTML audio element rather than decoding the whole file into an AudioBuffer and applying the live Web Audio graph. This is intended to lower the processing/memory burden and use the browser's media playback path. **ONYX sound effects are bypassed for local files.** Browser codec support, output quality, battery rules, interruptions and background behavior vary by platform.
- When the document becomes hidden, the player uses a 250 ms timer for player housekeeping instead of relying exclusively on requestAnimationFrame. This does not move DSP into a background thread and does not override browser/operating-system background throttling. The visualizer remains unmounted when the page is hidden.
- YouTube: first race two audio-only third-party Piped sources with a three-second timeout, then wait up to seven seconds for the chosen stream to start. This sends the selected video ID to both services, may fail due to restrictions/CORS, and is not guaranteed ad-free. If unavailable, the app displays the official YouTube IFrame player; that route can show visuals and ads and can be blocked for some videos. YouTube and browser background policies still apply. Paste a YouTube URL or ID into search; text search depends on public mirrors. Both YouTube routes bypass ONYX effects.
- The seek bar previews during dragging and commits on release; keyboard arrows, Page Up/Down and Home/End work.

- **Internet Archive:** Search for an artist, title or mood, then select the **Archive** tab in Results. Results represent archive items, not necessarily individual tracks; playback selects the first compatible audio file in the item. This is a separate public catalogue, not YouTube, and may not contain your requested song. Internet Archive receives search queries and playback requests. Some items may not contain a playable file, may disappear, or may have access or licensing restrictions. The browser plays archive audio directly, bypassing ONYX effects.

## Tests and limits

A live Chromium UI test searched Internet Archive for `grfc piano`, selected an Archive result, and played the audio for over two seconds; no page errors were observed. This is one result only, not a guarantee of availability or rights for all items.

Chromium test with local generated WAV: playback, pause/resume, seek, next-track switch, repeat-one, and simulated hidden-page housekeeping passed. In the hidden test, document visibility was simulated in the browser; it does not establish behavior when Android or iOS actually backgrounds the browser or locks the screen. The playback clock advanced in the simulated test; listening tests and underrun detection were not available.

The audio-only YouTube route passed a browser test using a mocked first-source failure and second-source success with a simulated audio stream; neither live public source provided a working stream in this environment. The fallback official embedded player played one actual test video in headless Chromium and passed pause/resume/seek checks. That single successful test does not guarantee playback, no ads, audio-only operation, or background playback on other devices or videos. The build does not fix these underlying service and browser restrictions.

This is an experiment. There is no proof of zero stutter, improved subjective clarity, or working playback on any particular phone. Review third-party dependency licenses and the rights and service terms that apply before publishing. This is a compiled recovered frontend, not complete original React source.
