import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const rawUrl = process.env.PAGES_URL || process.argv[2];
const fixturesDir = process.env.FIXTURE_DIR || process.argv[3];
if (!rawUrl || !fixturesDir) {
  throw new Error('Usage: PAGES_URL=https://… FIXTURE_DIR=/path/to/audio node scripts/pages-smoke.mjs');
}

const pagesUrl = new URL(rawUrl);
if (pagesUrl.protocol !== 'https:') throw new Error(`Expected HTTPS Pages URL, received ${pagesUrl.href}`);
if (!pagesUrl.pathname.endsWith('/')) pagesUrl.pathname += '/';

const requiredFailures = [];
const testResults = [];
let browser;

function workflowCommandEscape(value) {
  return String(value).replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
}

function workflowPropertyEscape(value) {
  return workflowCommandEscape(value).replaceAll(':', '%3A').replaceAll(',', '%2C');
}

function report(status, label, detail = '') {
  const result = { status, label, detail };
  testResults.push(result);
  console.log(`[${status}] ${label}${detail ? ` — ${detail}` : ''}`);
  if (status === 'FAIL') {
    console.log(`::error title=${workflowPropertyEscape(label)}::${workflowCommandEscape(detail || label)}`);
  } else if (status === 'NOT VERIFIED') {
    console.log(`::warning title=${workflowPropertyEscape(label)}::${workflowCommandEscape(detail || label)}`);
  }
}

function writeWorkflowSummary() {
  const counts = Object.fromEntries(['PASS', 'FAIL', 'NOT VERIFIED', 'SKIP'].map((status) => [
    status,
    testResults.filter((result) => result.status === status).length,
  ]));
  const unresolved = testResults.filter((result) => result.status === 'NOT VERIFIED').map((result) => result.label);
  if (process.env.GITHUB_ACTIONS === 'true') {
    const details = unresolved.length ? `; not verified: ${unresolved.join(', ')}` : '; not verified: none';
    console.log(`::notice title=Pages browser check summary::PASS=${counts.PASS}, FAIL=${counts.FAIL}, NOT_VERIFIED=${counts['NOT VERIFIED']}, SKIP=${counts.SKIP}${details}`);
  }
  const summaryPath = process.env.GITHUB_STEP_SUMMARY;
  if (!summaryPath) return;
  const cell = (value) => String(value || '').replaceAll('|', '\\|').replaceAll('\n', ' ');
  const rows = testResults.map(({ status, label, detail }) => `| ${cell(status)} | ${cell(label)} | ${cell(detail)} |`).join('\n');
  fs.appendFileSync(summaryPath, `## ONYX deployed Pages browser checks\n\n| Status | Check | Detail |\n|---|---|---|\n${rows}\n`);
}

function requireCheck(condition, label, detail = '') {
  if (!condition) {
    report('FAIL', label, detail);
    throw new Error(`${label}${detail ? `: ${detail}` : ''}`);
  }
  report('PASS', label, detail);
}

async function runRequired(label, work) {
  try {
    await work();
  } catch (error) {
    requiredFailures.push(`${label}: ${error?.message || error}`);
    report('FAIL', label, error?.stack || error?.message || String(error));
  }
}

async function readState(page) {
  return page.evaluate(() => {
    const app = window.__ONYX__;
    const state = app?.store?.getState?.();
    return state ? {
      status: state.status,
      transport: state.transport,
      current: state.current ? {
        id: state.current.id,
        title: state.current.title,
        local: !!state.current.local,
        duration: state.current.duration,
      } : null,
      index: state.index,
      queueLength: state.queue?.length || 0,
      itemCount: state.items?.length || 0,
      searching: !!state.searching,
      repeatMode: state.repeatMode,
      error: state.error || null,
    } : null;
  });
}

async function readPosition(page) {
  return page.evaluate(() => {
    try { return window.__ONYX__?.player?.getPosition?.() || { t: 0, d: 0 }; }
    catch { return { t: 0, d: 0 }; }
  });
}

async function waitForState(page, predicate, timeout = 20000, description = 'player state', argument = undefined) {
  try {
    await page.waitForFunction(predicate, argument, { timeout, polling: 150 });
  } catch (error) {
    const state = await readState(page);
    throw new Error(`Timed out waiting for ${description}; observed state=${JSON.stringify(state)}; ${error?.message || error}`);
  }
  return readState(page);
}

async function waitForPosition(page, predicate, timeout = 12000, argument = undefined, description = 'playback position') {
  try {
    await page.waitForFunction(predicate, argument, { timeout, polling: 150 });
  } catch (error) {
    const [state, position] = await Promise.all([readState(page), readPosition(page)]);
    throw new Error(`Timed out waiting for ${description}; state=${JSON.stringify(state)}; position=${JSON.stringify(position)}; ${error?.message || error}`);
  }
  return readPosition(page);
}

async function visibleToggle(page) {
  const button = page.locator('footer button[class*="bg-black/50"]:visible').first();
  await button.waitFor({ state: 'visible', timeout: 8000 });
  return button;
}

async function uploadFiles(page, paths) {
  const button = page.locator('button[title^="Play local"]:visible').first();
  await button.waitFor({ state: 'visible', timeout: 8000 });
  const chooserPromise = page.waitForEvent('filechooser', { timeout: 10000 });
  await button.click();
  const chooser = await chooserPromise;
  await chooser.setFiles(paths);
}

async function startLocalQueue(page, files) {
  await uploadFiles(page, files);
  await waitForState(page, (expectedCount) => {
    const state = window.__ONYX__?.store?.getState?.();
    return !!state?.current && state.queue?.length === expectedCount &&
      ['playing', 'error', 'paused'].includes(state.status);
  }, 20000, 'local file selection', files.length);
  const state = await readState(page);
  if (state.status !== 'playing') {
    if (state.status === 'paused') await (await visibleToggle(page)).click();
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.status === 'playing' || state?.status === 'error';
    }, 12000, 'local playback start');
  }
  const playing = await readState(page);
  if (playing.status !== 'playing') throw new Error(`local playback entered ${playing.status}: ${playing.error || 'no error text'}`);
  await waitForPosition(page, () => {
    const position = window.__ONYX__?.player?.getPosition?.();
    return position?.d > 5 && position?.t > 0.35;
  }, 12000);
  return readState(page);
}

function visibleTrackTitle(title) {
  const maxLength = 46;
  return title.length > maxLength ? `${title.slice(0, maxLength - 1)}…` : title;
}

function seekSlider(page) {
  // ONYX renders a compact seek rail above the full transport on small screens.
  // Scope to the footer transport so Playwright never chooses the wrong slider.
  return page.locator('footer').getByRole('slider', { name: 'Seek playback' });
}

async function showYoutubeResults(page) {
  // Desktop uses an <aside>; the mobile layout renders the same controls in a div.
  const youtubeTab = page.getByRole('button', { name: /^YouTube(?: · \d+)?$/ });
  if (await youtubeTab.count()) await youtubeTab.click();
  await page.getByRole('button', { name: /^Results/ }).click();
}

async function findAndClickResult(page, expectedId = null) {
  await page.waitForFunction((id) => {
    const state = window.__ONYX__?.store?.getState?.();
    return state && !state.searching && state.items?.length &&
      (!id || state.items.some((item) => item.id === id));
  }, expectedId, { timeout: 15000, polling: 200 });
  await showYoutubeResults(page);
  const item = await page.evaluate((id) => {
    const state = window.__ONYX__.store.getState();
    return state.items.find((entry) => !id || entry.id === id) || null;
  }, expectedId);
  if (!item) throw new Error('Search returned no selectable YouTube track');
  const result = page.getByText(visibleTrackTitle(item.title), { exact: true }).first();
  await result.waitFor({ state: 'visible', timeout: 8000 });
  await result.click();
  return item;
}

async function playDirectId(page, id) {
  const input = page.getByPlaceholder('Search songs, artists, moods…');
  await input.fill(id);
  await input.press('Enter');
  const item = await findAndClickResult(page, id);
  await page.waitForFunction((videoId) => {
    const state = window.__ONYX__?.store?.getState?.();
    return state?.current?.id === videoId &&
      ['playing', 'error', 'loading', 'paused'].includes(state.status);
  }, id, { timeout: 15000, polling: 150 });
  return item;
}

async function clickYoutubePlayIfNeeded(page) {
  const state = await readState(page);
  if (state?.status === 'playing') return true;
  const frame = page.frames().find((candidate) => /youtube\.com\/embed\//.test(candidate.url()));
  if (!frame) return false;
  for (const selector of ['button.ytp-large-play-button', 'button.ytp-play-button']) {
    try {
      const control = frame.locator(selector).first();
      if (await control.isVisible({ timeout: 1500 })) {
        await control.click({ timeout: 4000 });
        return true;
      }
    } catch { /* Player may be playing already, blocked, or showing an error. */ }
  }
  return false;
}

async function waitForYoutubeOutcome(page, timeout = 22000) {
  await page.waitForFunction(() => {
    const state = window.__ONYX__?.store?.getState?.();
    return state?.transport === 'youtube' &&
      (state.status === 'playing' || state.status === 'error' || state.status === 'paused');
  }, undefined, { timeout, polling: 200 });
  return readState(page);
}

async function checkYoutubeGeometry(page, label) {
  const geometry = await page.evaluate(() => {
    const player = document.querySelector('.onyx-youtube-player');
    const footer = document.querySelector('footer');
    if (!player || !footer || player.hidden) return null;
    const p = player.getBoundingClientRect();
    const f = footer.getBoundingClientRect();
    const iframe = player.querySelector('iframe');
    const i = iframe?.getBoundingClientRect();
    return {
      player: { top: p.top, bottom: p.bottom, left: p.left, right: p.right, width: p.width, height: p.height },
      footer: { top: f.top, bottom: f.bottom, left: f.left, right: f.right, width: f.width, height: f.height },
      iframe: i ? { width: i.width, height: i.height } : null,
      overlap: Math.max(0, Math.min(p.bottom, f.bottom) - Math.max(p.top, f.top)) > 0 &&
        Math.max(0, Math.min(p.right, f.right) - Math.max(p.left, f.left)) > 0,
      documentWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    };
  });
  requireCheck(!!geometry, `${label}: YouTube player is visible`);
  requireCheck(!geometry.overlap, `${label}: YouTube player does not cover transport controls`, JSON.stringify(geometry));
  requireCheck(geometry.documentWidth <= geometry.viewportWidth, `${label}: no horizontal overflow`, `${geometry.documentWidth}px / ${geometry.viewportWidth}px`);
  return geometry;
}

async function testSeekByDrag(page, label) {
  const slider = seekSlider(page);
  await slider.waitFor({ state: 'visible', timeout: 8000 });
  const box = await slider.boundingBox();
  const duration = Number(await slider.getAttribute('aria-valuemax'));
  requireCheck(box && box.width > 100 && duration > 5, `${label}: seek slider is usable`, `${Math.round(box?.width || 0)}px, ${duration}s`);
  const target = Math.min(duration - 2, Math.max(5, duration * 0.65));
  await page.mouse.move(box.x + box.width * 0.12, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * (target / duration), box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await waitForPosition(page, (targetTime) => {
    const position = window.__ONYX__?.player?.getPosition?.();
    return position && Math.abs(position.t - targetTime) < 3;
  }, 10000, target, `${label} pointer-drag seek to ${target.toFixed(1)}s`);
  report('PASS', `${label}: pointer drag seeks playback`, `target ${target.toFixed(1)}s`);
}

async function testKeyboardSeek(page, label) {
  const slider = seekSlider(page);
  await slider.waitFor({ state: 'visible', timeout: 8000 });
  const duration = Number(await slider.getAttribute('aria-valuemax'));
  requireCheck(duration > 8, `${label}: keyboard seek has a known duration`, `${duration}s`);
  await slider.focus();
  await slider.press('Home');
  await waitForPosition(page, () => window.__ONYX__?.player?.getPosition?.().t < 2, 8000, undefined, `${label} Home seek to the beginning`);
  // Wait until the component has committed the new seek position before sending
  // PageUp; otherwise the keyboard handler can use the previous render's time.
  await page.waitForFunction(() => {
    const control = document.querySelector('footer [role="slider"][aria-label="Seek playback"]');
    return control && Number(control.getAttribute('aria-valuenow')) < 2;
  }, undefined, { timeout: 5000, polling: 50 });
  await slider.press('PageUp');
  await waitForPosition(page, (totalDuration) => {
    const position = window.__ONYX__?.player?.getPosition?.();
    return position?.t >= 10 && position.t <= Math.min(totalDuration, 20) + 2;
  }, 10000, duration, `${label} PageUp keyboard seek`);
  report('PASS', `${label}: Home/PageUp keyboard seek`);
}

try {
  browser = await chromium.launch({ headless: true });
  const desktop = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await desktop.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  const networkFailures = [];
  const sameOriginFailures = [];
  const externalHttpErrors = [];
  const ytApiResponses = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(message.text());
  });
  page.on('requestfailed', (request) => {
    const detail = `${request.url()} ${request.failure()?.errorText || ''}`;
    networkFailures.push(detail);
    try {
      if (new URL(request.url()).origin === pagesUrl.origin) sameOriginFailures.push(detail);
    } catch { /* Ignore malformed request URLs. */ }
  });
  page.on('response', (response) => {
    if (response.url().includes('youtube.com/iframe_api')) ytApiResponses.push(response.status());
    if (response.status() >= 400 && !response.url().startsWith(pagesUrl.origin)) {
      externalHttpErrors.push(`${response.status()} ${response.url()}`);
    }
  });

  await runRequired('HTTPS Pages root, assets, and reload', async () => {
    let response;
    let lastError;
    for (let attempt = 0; attempt < 8; attempt++) {
      try {
        response = await page.goto(pagesUrl.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
        if (response?.status() === 200) break;
      } catch (error) { lastError = error; }
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
    requireCheck(response?.status() === 200, 'Pages HTTPS response is 200', lastError?.message || `HTTP ${response?.status()}`);
    await page.waitForFunction(() => !!window.__ONYX__?.store?.getState, undefined, { timeout: 30000 });
    await page.locator('footer').waitFor({ state: 'visible', timeout: 15000 });
    await page.getByPlaceholder('Search songs, artists, moods…').waitFor({ state: 'visible', timeout: 15000 });
    requireCheck((await page.title()).includes('ONYX'), 'ONYX app booted on the deployed site', await page.title());
    const paths = await page.evaluate(() => ({
      pathname: location.pathname,
      rootPath: document.querySelector('#root')?.children.length || 0,
      assets: [...document.querySelectorAll('script[src],link[rel="stylesheet"][href],link[rel="manifest"][href]')]
        .map((element) => element.src || element.href)
        .filter((url) => url.startsWith(location.origin))
        .map((url) => new URL(url).pathname),
    }));
    requireCheck(paths.pathname.startsWith(pagesUrl.pathname), 'Repository Pages subpath is retained', paths.pathname);
    requireCheck(paths.rootPath > 0, 'React root rendered');
    requireCheck(paths.assets.length >= 4 && paths.assets.every((asset) => asset.startsWith(pagesUrl.pathname)), 'App and manifest assets resolve under the repository subpath', paths.assets.join(', '));

    for (const relative of [
      'assets/index-Bq-cAkWY.js',
      'assets/index-CNqKny7w.css',
      'onyx-bridge.js',
      'onyx-web.css',
      'youtube-player.js',
      'manifest.webmanifest',
      'icons/icon-192.png',
    ]) {
      const asset = await page.request.get(new URL(relative, pagesUrl).href, { timeout: 20000 });
      requireCheck(asset.status() === 200, `Static asset ${relative} is served`, `HTTP ${asset.status()}`);
    }

    const footer = page.locator('footer');
    await footer.waitFor({ state: 'visible', timeout: 10000 });
    requireCheck(await page.getByPlaceholder('Search songs, artists, moods…').isVisible(), 'Desktop search is visible');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForFunction(() => !!window.__ONYX__?.store?.getState, undefined, { timeout: 30000 });
    requireCheck(new URL(page.url()).pathname.startsWith(pagesUrl.pathname), 'Reload stays on the repository Pages subpath', page.url());
    requireCheck(sameOriginFailures.length === 0, 'No failed same-origin static requests', sameOriginFailures.join('; '));
  });

  let formats = { wav: '', mp3: '', flac: '' };
  await runRequired('Local audio, transport controls, repeat, and desktop seeking', async () => {
    formats = await page.evaluate(() => {
      const audio = document.createElement('audio');
      return {
        wav: audio.canPlayType('audio/wav'),
        mp3: audio.canPlayType('audio/mpeg'),
        flac: audio.canPlayType('audio/flac'),
      };
    });
    report('INFO', 'Browser codec declarations', JSON.stringify(formats));
    requireCheck(!!formats.wav, 'Browser reports WAV support');
    requireCheck(!!formats.mp3, 'Browser reports MP3 support');

    const wav = path.join(fixturesDir, 'onyx-e2e-wav.wav');
    const mp3 = path.join(fixturesDir, 'onyx-e2e-mp3.mp3');
    const flac = path.join(fixturesDir, 'onyx-e2e-flac.flac');
    for (const file of [wav, mp3]) requireCheck(fs.existsSync(file), `Audio fixture exists: ${path.basename(file)}`);
    const files = [wav, mp3];
    if (formats.flac) {
      requireCheck(fs.existsSync(flac), `Audio fixture exists: ${path.basename(flac)}`);
      files.push(flac);
    } else report('SKIP', 'FLAC playback', 'Chromium did not report FLAC support');

    await startLocalQueue(page, files);
    const first = await readState(page);
    requireCheck(first.current?.title === 'onyx-e2e-wav', 'WAV file loaded and played', `${first.current?.title}; ${first.status}; ${first.transport}`);
    const wavPosition = await readPosition(page);
    requireCheck(wavPosition.d >= 18 && wavPosition.t > 0.35, 'WAV decoded with a progressing playback clock', `${wavPosition.t.toFixed(2)}s / ${wavPosition.d.toFixed(2)}s`);

    const toggle = await visibleToggle(page);
    await toggle.click();
    await waitForState(page, () => window.__ONYX__?.store?.getState?.().status === 'paused', 8000, 'pause');
    const pausedAt = await readPosition(page);
    await page.waitForTimeout(900);
    const pausedLater = await readPosition(page);
    requireCheck(Math.abs(pausedLater.t - pausedAt.t) < 0.45, 'Pause stops the local playback clock', `${pausedAt.t.toFixed(2)}s → ${pausedLater.t.toFixed(2)}s`);
    await (await visibleToggle(page)).click();
    await waitForState(page, () => window.__ONYX__?.store?.getState?.().status === 'playing', 8000, 'resume');
    await waitForPosition(page, (pausedTime) => window.__ONYX__?.player?.getPosition?.().t > pausedTime + 0.35, 8000, pausedLater.t);
    report('PASS', 'Resume continues local playback');

    await testSeekByDrag(page, 'Desktop local audio');
    await testKeyboardSeek(page, 'Desktop local audio');

    await page.getByRole('button', { name: 'Repeat off' }).click();
    await page.getByRole('button', { name: 'Repeat queue' }).waitFor({ state: 'visible', timeout: 5000 });
    requireCheck((await readState(page)).repeatMode === 'all', 'Repeat queue mode toggles on');
    await page.getByRole('button', { name: 'Repeat queue' }).click();
    await page.getByRole('button', { name: 'Repeat one' }).waitFor({ state: 'visible', timeout: 5000 });
    requireCheck((await readState(page)).repeatMode === 'one', 'Repeat one mode toggles on');
    await page.getByRole('button', { name: 'Repeat one' }).click();
    await page.getByRole('button', { name: 'Repeat off' }).waitFor({ state: 'visible', timeout: 5000 });
    requireCheck((await readState(page)).repeatMode === 'off', 'Repeat mode cycles back off');

    await page.getByRole('button', { name: 'Repeat off' }).click();
    const wavEnd = await readPosition(page);
    requireCheck(wavEnd.d > 5, 'Repeat queue has a playable local duration', `${wavEnd.d.toFixed(1)}s`);
    await page.evaluate((duration) => window.__ONYX__.player.seek(Math.max(0, duration - 0.8)), wavEnd.d);
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.current?.title === 'onyx-e2e-mp3' && ['playing', 'error'].includes(state.status);
    }, 12000, 'repeat queue advance');
    const queueRepeatState = await readState(page);
    requireCheck(queueRepeatState.current?.title === 'onyx-e2e-mp3' && queueRepeatState.status === 'playing', 'Repeat queue advances to the next local track at end', `${queueRepeatState.current?.title}; ${queueRepeatState.status}`);

    await page.getByRole('button', { name: 'Repeat queue' }).click();
    const mp3End = await readPosition(page);
    requireCheck(mp3End.d > 5, 'Repeat one has a playable local duration', `${mp3End.d.toFixed(1)}s`);
    await page.evaluate((duration) => window.__ONYX__.player.seek(Math.max(0, duration - 0.8)), mp3End.d);
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      const position = window.__ONYX__?.player?.getPosition?.();
      return state?.current?.title === 'onyx-e2e-mp3' && state.repeatMode === 'one' &&
        state.status === 'playing' && position?.t < 2.5;
    }, 12000, 'repeat one restart');
    requireCheck((await readState(page)).repeatMode === 'one', 'Repeat one restarts the current local track');
    await page.getByRole('button', { name: 'Repeat one' }).click();
    await page.getByRole('button', { name: 'Repeat off' }).waitFor({ state: 'visible', timeout: 5000 });

    await page.evaluate(() => window.__ONYX__.store.getState().playAt(0));
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.current?.title === 'onyx-e2e-wav' && ['playing', 'error'].includes(state.status);
    }, 12000, 'switch back to WAV');
    await page.evaluate(() => window.__ONYX__.store.getState().next());
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.current?.title === 'onyx-e2e-mp3' && ['playing', 'error'].includes(state.status);
    }, 15000, 'local track switch');
    const mp3State = await readState(page);
    requireCheck(mp3State.current?.title === 'onyx-e2e-mp3' && mp3State.status === 'playing', 'Switch from WAV to MP3 starts the next local track', `${mp3State.current?.title}; ${mp3State.status}`);
    await waitForPosition(page, () => window.__ONYX__?.player?.getPosition?.().d > 5 && window.__ONYX__?.player?.getPosition?.().t > 0.3, 12000);
    const mp3Position = await readPosition(page);
    requireCheck(mp3Position.d >= 18, 'MP3 decoded and playback time advances', `${mp3Position.t.toFixed(2)}s / ${mp3Position.d.toFixed(2)}s`);

    if (formats.flac) {
      await page.evaluate(() => window.__ONYX__.store.getState().next());
      await waitForState(page, () => {
        const state = window.__ONYX__?.store?.getState?.();
        return state?.current?.title === 'onyx-e2e-flac' && ['playing', 'error'].includes(state.status);
      }, 15000, 'FLAC track switch');
      const flacState = await readState(page);
      requireCheck(flacState.current?.title === 'onyx-e2e-flac' && flacState.status === 'playing', 'FLAC playback works in this browser', `${flacState.current?.title}; ${flacState.status}`);
      await waitForPosition(page, () => window.__ONYX__?.player?.getPosition?.().d > 5 && window.__ONYX__?.player?.getPosition?.().t > 0.3, 12000);
      report('PASS', 'FLAC decoded with a progressing playback clock');
    }
  });

  let directYoutubeReady = false;
  let nonEmbeddableHandled = false;
  await runRequired('Direct YouTube ID and official visible iframe', async () => {
    const candidates = ['M7lc1UVf-VE', 'aqz-KE-bpKQ'];
    let chosen = null;
    let lastOutcome = null;
    for (const id of candidates) {
      try {
        await playDirectId(page, id);
        const box = page.locator('.onyx-youtube-player');
        await box.waitFor({ state: 'visible', timeout: 8000 });
        const iframe = box.locator('iframe');
        await iframe.waitFor({ state: 'visible', timeout: 18000 });
        const selected = await readState(page);
        requireCheck(selected.current?.id === id && selected.transport === 'youtube', 'Direct video ID is selected for the official YouTube transport', `${selected.current?.id}; ${selected.transport}`);
        const bounds = await iframe.boundingBox();
        requireCheck(!!bounds && bounds.width >= 200 && bounds.height >= 100, 'Official YouTube iframe is visible at a useful size', JSON.stringify(bounds));
        const iframePermissions = await iframe.evaluate((element) => ({
          title: element.title,
          allow: element.getAttribute('allow') || '',
          fullscreen: element.hasAttribute('allowfullscreen'),
        }));
        requireCheck(iframePermissions.fullscreen, 'YouTube iframe retains fullscreen permission', JSON.stringify(iframePermissions));
        await page.waitForTimeout(1500);
        await clickYoutubePlayIfNeeded(page);
        lastOutcome = await waitForYoutubeOutcome(page, 24000);
        const position = await readPosition(page);
        if (lastOutcome.status === 'playing' && lastOutcome.transport === 'youtube' && position.t > 0) {
          chosen = { id, item: lastOutcome.current, position };
          break;
        }
        const code = Number(String(lastOutcome.error || '').match(/code (\d+)/i)?.[1]);
        if (code === 101 || code === 150) {
          nonEmbeddableHandled = true;
          report('PASS', 'YouTube reports a non-embeddable video clearly', lastOutcome.error || `IFrame error ${code}`);
        } else if (lastOutcome.status === 'error') {
          report('NOT VERIFIED', `YouTube candidate ${id} did not start`, lastOutcome.error || 'IFrame reported an error');
        } else {
          report('NOT VERIFIED', `YouTube candidate ${id} did not start`, `state=${lastOutcome.status}, time=${position.t}s`);
        }
      } catch (error) {
        report('NOT VERIFIED', `YouTube candidate ${id}`, error?.message || String(error));
        lastOutcome = await readState(page);
        const code = Number(String(lastOutcome?.error || '').match(/code (\d+)/i)?.[1]);
        if (code === 101 || code === 150) nonEmbeddableHandled = true;
      }
      if (chosen) break;
    }
    if (!chosen) {
      report('NOT VERIFIED', 'Real YouTube playback', 'The iframe API/player did not produce a PLAYING state with advancing time; see the recorded state and network errors.');
      return;
    }
    directYoutubeReady = true;
    report('PASS', 'Real YouTube playback started from a pasted video ID', `${chosen.id}; ${chosen.position.t.toFixed(1)}s`);
    await checkYoutubeGeometry(page, 'Desktop YouTube');

    await testKeyboardSeek(page, 'Desktop YouTube');
    const beforePause = await readPosition(page);
    await (await visibleToggle(page)).click();
    await waitForState(page, () => window.__ONYX__?.store?.getState?.().status === 'paused', 10000, 'YouTube pause');
    const pausedAt = await readPosition(page);
    await page.waitForTimeout(1000);
    const pausedLater = await readPosition(page);
    requireCheck(Math.abs(pausedLater.t - pausedAt.t) < 1.2, 'YouTube pause stops the playback clock', `${pausedAt.t.toFixed(1)}s → ${pausedLater.t.toFixed(1)}s`);
    await (await visibleToggle(page)).click();
    await waitForState(page, () => window.__ONYX__?.store?.getState?.().status === 'playing', 10000, 'YouTube resume');
    await waitForPosition(page, (pausedTime) => window.__ONYX__?.player?.getPosition?.().t > pausedTime + 0.5, 10000, pausedLater.t);
    requireCheck(true, 'YouTube resume continues playback', `from ${pausedLater.t.toFixed(1)}s`);
    if (!beforePause.d) report('INFO', 'YouTube duration', 'The IFrame API had not reported duration before the pause check.');
  });

  await runRequired('Switching from YouTube to local audio', async () => {
    const wav = path.join(fixturesDir, 'onyx-e2e-wav.wav');
    const mp3 = path.join(fixturesDir, 'onyx-e2e-mp3.mp3');
    await uploadFiles(page, [wav, mp3]);
    await waitForState(page, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.current?.title === 'onyx-e2e-wav' && ['playing', 'error', 'paused'].includes(state.status);
    }, 20000, 'switch from YouTube to local');
    const state = await readState(page);
    requireCheck(state.current?.local && state.current.title === 'onyx-e2e-wav' && state.status === 'playing' && state.transport === 'buffer', 'Local audio takes over the active YouTube transport', `${state.current?.title}; ${state.status}; ${state.transport}`);
    const hidden = await page.locator('.onyx-youtube-player').evaluate((element) => element.hidden);
    requireCheck(hidden, 'YouTube player is hidden after switching to local audio');
    await waitForPosition(page, () => window.__ONYX__?.player?.getPosition?.().t > 0.35, 10000);
    report('PASS', 'No active YouTube overlay remains over the local transport');
  });

  await runRequired('Ordinary text search and result playback attempt', async () => {
    const input = page.getByPlaceholder('Search songs, artists, moods…');
    await input.fill('lofi hip hop');
    await input.press('Enter');
    try {
      await page.waitForFunction(() => {
        const state = window.__ONYX__?.store?.getState?.();
        return state && !state.searching && (state.items?.length > 0 || !!state.error);
      }, undefined, { timeout: 30000, polling: 250 });
    } catch {
      report('NOT VERIFIED', 'Ordinary text search', 'Public search mirrors did not return within 30 seconds.');
      return;
    }
    const searchState = await readState(page);
    if (!searchState.itemCount) {
      report('NOT VERIFIED', 'Ordinary text search returned no result', searchState.error || 'Public mirror returned an empty result set.');
      return;
    }
    const item = await page.evaluate(() => window.__ONYX__.store.getState().items[0]);
    report('PASS', 'Ordinary text search returned a YouTube result', `${item.title} (${item.id})`);
    await showYoutubeResults(page);
    const result = page.getByText(visibleTrackTitle(item.title), { exact: true }).first();
    await result.click();
    try {
      await page.waitForFunction((id) => {
        const state = window.__ONYX__?.store?.getState?.();
        return state?.current?.id === id && (state.status === 'playing' || state.status === 'error');
      }, item.id, { timeout: 28000, polling: 200 });
      const resultState = await readState(page);
      if (resultState.status === 'playing') {
        const position = await readPosition(page);
        if (position.t > 0) {
          report('PASS', 'A result from ordinary text search played in YouTube', `${item.title}; ${position.t.toFixed(1)}s`);
          await checkYoutubeGeometry(page, 'Text-search YouTube');
          const code = Number(String(resultState.error || '').match(/code (\d+)/i)?.[1]);
          if (code === 101 || code === 150) nonEmbeddableHandled = true;
        } else report('NOT VERIFIED', 'Search result playback', 'The app state was PLAYING, but the IFrame clock did not advance.');
      } else {
        const code = Number(String(resultState.error || '').match(/code (\d+)/i)?.[1]);
        if (code === 101 || code === 150) {
          nonEmbeddableHandled = true;
          report('PASS', 'Non-embeddable YouTube error is shown clearly', resultState.error || `IFrame error ${code}`);
        } else report('NOT VERIFIED', 'Search result could not play', resultState.error || 'Player returned an error.');
      }
    } catch (error) {
      report('NOT VERIFIED', 'Play a text-search result', error?.message || String(error));
    }
  });

  if (!directYoutubeReady) report('NOT VERIFIED', 'YouTube pause/resume/seek', 'Real IFrame playback was not established, so transport controls could not be verified against a live video.');
  if (!nonEmbeddableHandled) report('NOT VERIFIED', 'Deliberately non-embeddable video', 'No stable, confirmed restricted-video fixture was available in the search results; the live error-code path was not observed.');
  if (ytApiResponses.length) report('INFO', 'YouTube IFrame API HTTP status', ytApiResponses.join(', '));

  const mobile = await browser.newContext({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  const mobilePage = await mobile.newPage();
  const mobilePageErrors = [];
  const mobileConsoleErrors = [];
  const mobileNetworkFailures = [];
  mobilePage.on('pageerror', (error) => mobilePageErrors.push(error.message));
  mobilePage.on('console', (message) => {
    if (message.type() === 'error') mobileConsoleErrors.push(message.text());
  });
  mobilePage.on('requestfailed', (request) => mobileNetworkFailures.push(`${request.url()} ${request.failure()?.errorText || ''}`));

  await runRequired('Mobile layout, touch/keyboard seek, and YouTube overlay', async () => {
    const response = await mobilePage.goto(pagesUrl.href, { waitUntil: 'domcontentloaded', timeout: 45000 });
    requireCheck(response?.status() === 200, 'Mobile viewport loads the deployed Pages URL', `HTTP ${response?.status()}`);
    await mobilePage.waitForFunction(() => !!window.__ONYX__?.store?.getState, undefined, { timeout: 30000 });
    await mobilePage.locator('footer').waitFor({ state: 'visible', timeout: 10000 });
    const initialLayout = await mobilePage.evaluate(() => ({
      width: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      footerTop: document.querySelector('footer')?.getBoundingClientRect().top,
      footerBottom: document.querySelector('footer')?.getBoundingClientRect().bottom,
    }));
    requireCheck(initialLayout.documentWidth <= initialLayout.width, 'Mobile initial layout has no horizontal overflow', JSON.stringify(initialLayout));
    requireCheck(initialLayout.footerBottom <= 845 && initialLayout.footerTop >= 0, 'Mobile transport stays inside the viewport', JSON.stringify(initialLayout));

    const wav = path.join(fixturesDir, 'onyx-e2e-wav.wav');
    const mobileState = await startLocalQueue(mobilePage, [wav]);
    requireCheck(mobileState.current?.local && mobileState.status === 'playing', 'Mobile WAV playback starts', `${mobileState.current?.title}; ${mobileState.status}`);
    const mobileSlider = seekSlider(mobilePage);
    await mobileSlider.waitFor({ state: 'visible', timeout: 8000 });
    const sliderBounds = await mobileSlider.boundingBox();
    requireCheck(sliderBounds && sliderBounds.width > 120, 'Touch seek slider is visible and wide enough on mobile', `${Math.round(sliderBounds?.width || 0)}px`);

    const duration = Number(await mobileSlider.getAttribute('aria-valuemax'));
    const targetTime = duration * 0.62;
    const targetX = sliderBounds.x + sliderBounds.width * 0.62;
    await mobilePage.touchscreen.tap(targetX, sliderBounds.y + sliderBounds.height / 2);
    await waitForPosition(mobilePage, (seekTarget) => {
      const position = window.__ONYX__?.player?.getPosition?.();
      return position && Math.abs(position.t - seekTarget) < 3;
    }, 10000, targetTime, 'mobile touch tap seek');
    report('PASS', 'Mobile touch tap seeks local playback');
    await testKeyboardSeek(mobilePage, 'Mobile local audio');

    await playDirectId(mobilePage, 'M7lc1UVf-VE');
    await mobilePage.locator('.onyx-youtube-player').waitFor({ state: 'visible', timeout: 8000 });
    const mobileYoutubeState = await readState(mobilePage);
    if (mobileYoutubeState.status !== 'playing') await clickYoutubePlayIfNeeded(mobilePage);
    await checkYoutubeGeometry(mobilePage, 'Mobile YouTube');

    await uploadFiles(mobilePage, [wav]);
    await waitForState(mobilePage, () => {
      const state = window.__ONYX__?.store?.getState?.();
      return state?.current?.title === 'onyx-e2e-wav' && ['playing', 'error', 'paused'].includes(state.status);
    }, 20000, 'mobile YouTube-to-local switch');
    const hidden = await mobilePage.locator('.onyx-youtube-player').evaluate((element) => element.hidden);
    requireCheck(hidden, 'Mobile YouTube overlay hides after switching to local audio');
    const afterSwitch = await mobilePage.evaluate(() => ({
      width: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      footerTop: document.querySelector('footer')?.getBoundingClientRect().top,
      sliderVisible: !!document.querySelector('.onyx-seek') && getComputedStyle(document.querySelector('.onyx-seek')).display !== 'none',
    }));
    requireCheck(afterSwitch.documentWidth <= afterSwitch.width, 'Mobile layout still has no horizontal overflow after switching', JSON.stringify(afterSwitch));
    requireCheck(afterSwitch.sliderVisible, 'Mobile seek control remains visible after switching transports');

    await mobilePage.setViewportSize({ width: 320, height: 640 });
    await mobilePage.waitForTimeout(200);
    const narrow = await mobilePage.evaluate(() => ({ width: innerWidth, documentWidth: document.documentElement.scrollWidth }));
    requireCheck(narrow.documentWidth <= narrow.width, 'Narrow 320px mobile layout has no horizontal overflow', JSON.stringify(narrow));
  });

  if (pageErrors.length) {
    report('FAIL', 'Desktop JavaScript runtime errors', pageErrors.join(' | '));
    requiredFailures.push(`Desktop JavaScript runtime errors: ${pageErrors.join(' | ')}`);
  } else report('PASS', 'No desktop JavaScript runtime exceptions');
  if (mobilePageErrors.length) {
    report('FAIL', 'Mobile JavaScript runtime errors', mobilePageErrors.join(' | '));
    requiredFailures.push(`Mobile JavaScript runtime errors: ${mobilePageErrors.join(' | ')}`);
  } else report('PASS', 'No mobile JavaScript runtime exceptions');
  if (mobileConsoleErrors.length) report('INFO', 'Mobile console errors observed', mobileConsoleErrors.slice(0, 12).join(' | '));
  if (mobileNetworkFailures.length) report('INFO', 'Mobile failed network requests observed', mobileNetworkFailures.slice(0, 12).join(' | '));
  if (consoleErrors.length) report('INFO', 'Browser console errors observed', consoleErrors.slice(0, 12).join(' | '));
  else report('PASS', 'No browser console error messages');
  if (networkFailures.length) report('INFO', 'Failed network requests observed', networkFailures.slice(0, 12).join(' | '));
  else report('PASS', 'No failed browser network requests');
  if (externalHttpErrors.length) report('INFO', 'External HTTP errors observed', externalHttpErrors.slice(0, 12).join(' | '));

  await mobile.close();
  await desktop.close();
} finally {
  await browser?.close();
}

writeWorkflowSummary();

if (requiredFailures.length) {
  console.error(`\n${requiredFailures.length} required check(s) failed.`);
  process.exitCode = 1;
} else {
  console.log('\nRequired Pages, local playback, layout, and transport checks passed. Live YouTube/search checks are reported separately above.');
}
