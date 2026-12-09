# OSHO REFRAMED ECOSYSTEM — Project Guide

> Handover document. A developer or AI assistant should be able to understand, run, change and deploy this project from this file alone.
> **No passwords, tokens or secrets are stored in this repo or this file — ever.** Accounts are only named, with where they live.

---

## 1. What the app does

A free web app that turns a reel's **audio** into an **animated 9:16 storytelling video**. It features an original wise-master character inspired by the spiritual-talk genre (bald, white beard, cream robe, terracotta shawl), disciples, and story characters (king, villagers, woman, child, thief). It produces **three platform cuts** from one click:

| Output | Length | Ending |
|---|---|---|
| Instagram Reel | full audio (trailing silence trimmed) | fade + "Follow @username" end card (2.5 s) |
| YouTube Shorts | max slider (default 55 s, range 30–170) | cut at the last **sentence end** before the limit, then fade + end card |
| Facebook Reel | max slider (default 45 s, range 20–90) | same smart sentence-end cut + end card |

All outputs are 1080×1920, 30 fps, H.264 (fallback HEVC/VP9/AV1) at 7 Mbps, with AAC (fallback Opus) audio at 192 kbps. Each one has a **Download** button, a **Cover PNG**, and a **caption + hashtags** text box.

Everything heavy (transcription, animation, encoding) runs **in the user's browser**. The only server code is `/api/director` (the optional Auto AI Director).

Owner / brand: Instagram page **@osho.reframed** (owner: Rohan Kumar). The default watermark/logo is the page DP, at `public/brand/dp.png` (original file `dp.webp`).

---

## 2. Accounts (names only — no credentials here)

| Service | Account | Used for |
|---|---|---|
| GitHub | user **paneermasala43** | repo `osho-reframed-ecosystem` (main branch). Commits use the no-reply email `paneermasala43@users.noreply.github.com`. |
| Netlify | owner's Netlify account (signed in via GitHub) | hosting; auto-deploys on every push to `main` |
| Google AI Studio (optional) | owner's Google account | free `GEMINI_API_KEY`, stored only in Netlify env vars |

The earlier project `reel-guru-studio` (same GitHub user) is the predecessor and can be archived.

---

## 3. Tech stack

- **Next.js 16.5.1** (App Router, Turbopack, `cacheComponents: true`, `partialPrefetching: true`).
  - ⚠ Route segment config `export const runtime` / `export const dynamic` **breaks the build** with cacheComponents. `maxDuration` is fine.
  - `AGENTS.md` asks to check `node_modules/next/dist/docs/` for API changes.
- **React 19.3**, **TypeScript**, **Tailwind CSS 4.3** (via the `@tailwindcss/turbopack` loader in `next.config.ts`), **zustand 5** (state).
- **mediabunny 1.66** for MP4 muxing over WebCodecs and audio decode fallback. Always import it statically; a dynamic import gives a "loaded twice" warning.
- **@breezystack/lamejs** for MP3 encoding (256 kbps) of uploads that aren't MP3.
- **transformers.js 4.3.2** (Whisper), loaded from jsDelivr inside a module worker `public/whisper-worker.js`.
  - Models: `Xenova/whisper-small` (better Hindi, ~250 MB) or `Xenova/whisper-base` (~80 MB).
  - Settings: wasm, q8, 30 s chunks, 5 s stride.
- **Canvas 2D** procedural engine: no image assets except the logo.
- Fonts (next/font/google):
  - Inter for UI.
  - Noto Sans Devanagari for canvas captions (Hindi).
  - **Doto** (dot-matrix, Nothing-phone style) for the footer.

---

## 4. File map

```
app/
  layout.tsx            fonts, metadata
  page.tsx              renders <Studio/>
  globals.css           theme tokens (gold accent #f2c14e), glitch + marquee CSS
  icon.png, apple-icon.png   favicons from the DP
  api/director/route.ts Auto AI Director, Gemini only (browser falls back to Pollinations)
  api/extract/route.ts  reel link → media URL (engines: instagram session / cobalt / public)
  api/media/route.ts    streaming CDN proxy (allowlisted hosts)
  api/transcribe/route.ts Groq Whisper cloud transcription (GROQ_API_KEY)
components/
  Studio.tsx            header (DP + name), 3-step nav (locked while rendering), footer
  StepUpload.tsx        Step 1: link box (top) + file upload fallback → MP3 → Media Tray
  LinkToMp3.tsx         reel link → /api/extract → /api/media → MP3; engine dropdown + "not working?" remover
  WatermarkCard.tsx     saved DP + @username preview; Edit → upload/text → Save
  ProjectsPanel.tsx     saved projects (open/delete)
  StepScenes.tsx        Step 2: Whisper, subtitle editor, hook line, scene list, live preview, project save
  AiDirector.tsx        two modes: "AI khud karega" (server) / "Apne AI se" (copy-paste prompt)
  Preview.tsx           540×960 canvas synced to an <audio> element
  StepRender.tsx        Step 3: options, platform cards + sliders, render loop, outputs
  MediaTray.tsx         IndexedDB file tray (play/use/download/delete)
  Footer.tsx            "made in INDIA with love ❤️", glitch "ROHAN KUMAR", LinkedIn, red warning marquee
  hooks.ts              useLogo(src) → HTMLImageElement
  ui.tsx                Button, Card, Progress, Notice, Waveform
lib/
  types.ts              Scene kinds (24) + SCENE_INFO meanings, cameras, gestures, RenderProject
  store.ts              zustand: step, audio, segments, scenes, ai plan, settings (persisted), outputs, rendering
  audio.ts              decode, MP3 encode, resample, 16 kHz Whisper input, peaks, loudness envelope
  transcribe.ts         worker wrapper for Whisper
  planner.ts            keyword (Hindi/Hinglish/English) → scene kind; 3–5 s cuts at sentence ends/pauses; anti-repetition
  director.ts           builds the AI prompt, tolerant JSON parser/applier, offline fallback captions
  platforms.ts          platform list, default limits, findCutPoint (sentence end → chunk end → quiet point)
  project.ts            buildProject(): RenderProject for one output (duration = contentEnd + end card)
  soundtrack.ts         OfflineAudioContext mix: voice (cut + fade) + generated tanpura drone, ducked under voice
  exporter.ts           exportMp4() (WebCodecs via mediabunny) + renderCover() PNG
  branding.ts           username/logo persistence helpers (localStorage)
  projects.ts           saved projects in localStorage
  server/extract.ts     Instagram/Cobalt resolvers, DASH audio picker, proxy allowlist
  mediaStore.ts         IndexedDB "osho-reframed-ecosystem" / store "media"; quota check → falls back to download
  fonts.ts              next/font setup, CAPTION_FONT, ensureCaptionFont()
  engine/
    util.ts             W=1080, H=1920, easing, noise, glow, ellipse
    characters.ts       drawGuru (IK arms, anatomical hands: open/point/mudra/flat/bless), drawDisciple, drawThief
    people.ts           drawPerson (walk cycle, heads: bald/hair/turban/crown/veil/sage), drawChild, heart
    scenes.ts           all 24 scene painters + parallax layer() + camera bases
    render.ts           Renderer: transitions, vignette, grain, subtitles, hook, watermark, end card, progress bar
public/
  whisper-worker.js     transformers.js worker
  brand/dp.png, dp.webp default logo
netlify.toml            build config + env var notes
```

---

## 5. Data flow

1. **Upload** (`StepUpload`): `decodeToAudioBuffer`. Non-MP3 files go through `encodeMp3`. Then `saveMedia` (IndexedDB), then `store.loadAudio`, which computes the waveform peaks and the 30 fps loudness envelope used for lip-sync, pauses and ducking.
2. **Transcribe** (`StepScenes`): 16 kHz mono goes to the Whisper worker, which returns `Segment[]` with timestamps. `planScenes()` then gives `Scene[]`:
   - Cut points prefer sentence boundaries, then pauses, else every 4 s.
   - Scene kind comes from a keyword match; it never repeats any of the last 3 scenes.
   - The rotation includes story/nature scenes, plus a metaphor scene after every 3 master shots.
3. **AI Director** (optional): `buildDirectorPrompt(scenes, segments, username)` describes every scene kind in words, then lists every shot with its time and text. It asks for strict JSON `{hook, scenes[{shot,kind,gesture,camera}], captions{instagram,youtube_title,youtube_description,facebook}, hashtags[]}`.
   - `applyDirectorJson` strips code fences and trailing commas, and ignores invalid kinds.
   - **Auto mode** POSTs `{prompt}` to `/api/director`. It tries Gemini (`GEMINI_API_KEY`, model `GEMINI_MODEL` or `gemini-2.5-flash`, JSON response mode) first, then `https://text.pollinations.ai/openai` (free, no key). Only transcript text is sent, never audio.
4. **Render** (`StepRender`), for each selected platform:
   1. `findCutPoint` gives `contentEnd`.
   2. `buildProject`: duration = contentEnd + 2.5 s end card.
   3. `buildSoundtrack`: voice faded out at contentEnd, plus a drone ducked by the envelope and raised during the end card.
   4. `exportMp4` produces the MP4.
   5. `renderCover` produces the PNG.
   6. The MP4 is saved to the Media Tray.

   Identical cuts (e.g. a short audio where YT/FB limits exceed the length) are rendered **once** and reused. Navigation is locked while rendering, and outputs live in the store, so switching steps afterwards doesn't lose them.

---

## 6. Visual rules (keep these when changing the engine)

- Logical canvas is always 1080×1920. `Renderer.draw` scales to any 9:16 canvas.
- **Safe zones** (Reels/Shorts UI):
  - Watermark at top-left: `x=52, y=190`, 34 px radius round DP, then `@username` in 34 px bold white with a shadow. This keeps it clear of the right-side like/comment buttons.
  - Subtitles centred at `y=1470`: 62 px bold, rounded dark plate (55% black), current word in gold `#f2c14e`, spoken words white, upcoming 78% white. Max 28 chars / 6 words per group.
  - Hook: first 2.8 s, 76 px extra-bold, centred at `y=560`; first line gold, the rest white, with a dark gradient band.
  - Optional progress bar: 8 px at the very top.
- End card: background darkened 84%, a large DP with a gentle pulse, `@username`, then "Follow for daily wisdom". The watermark is hidden during it.
- Transitions: 0.35 s (cut / fade / flash / zoom). The video fades in from black over 0.6 s.
- Scene kinds and what they mean are in `SCENE_INFO` (`lib/types.ts`). **Adding a scene:**
  1. Add the id to `SCENE_KINDS`.
  2. Add an entry to `SCENE_INFO`.
  3. Write a painter in `scenes.ts`.
  4. Add a `case` to `drawSceneKind`.
  5. (Optional) Add keywords to `planner.ts` and a camera base to `sceneBase`.

---

## 7. Persistence (all per-browser)

| Key / store | Content |
|---|---|
| IndexedDB `osho-reframed-ecosystem` → `media` | audio + rendered videos (Media Tray) |
| localStorage `ore.settings` | username, showWatermark, captions, progressBar, music, musicVolume |
| localStorage `ore.logo` | custom watermark logo (320×320 PNG data URL); absent = default DP |
| localStorage `ore.projects` | saved projects (max 30): segments, scenes, AI plan, mediaId of the audio |
| localStorage `ore.hiddenEngines`, `ore.lastEngine` | link engine dropdown state |

Clearing site data in the browser wipes all of this. Nothing is on a server.

---

## 8. Link → MP3 (Step 1, inside the app)

Flow:
1. `components/LinkToMp3.tsx` posts `{url, engine}` to `/api/extract`.
2. `lib/server/extract.ts` finds the reel's media URL.
3. The browser streams it through `/api/media` (CDN proxy with a host allowlist), keeps it in memory, converts it to MP3 (`StepUpload.processBlob`) and stores **only the MP3** in the Media Tray. No external site opens and no MP4 lands on the device.

Engines (dropdown; the red "Website band hai? / not working?" link hides an engine, saved in localStorage `ore.hiddenEngines`):

| Engine | Needs (Netlify env vars) | Notes |
|---|---|---|
| Auto | — | tries instagram → cobalt → public |
| Instagram (login session) | `IG_SESSIONID` (+ optional `IG_DS_USER_ID`, `IG_CSRFTOKEN`) | `GET /api/v1/media/{id}/info/`. Takes the **audio-only DASH track** (small, exact reel sound); falls back to the smallest video version. |
| Cobalt (open-source) | `COBALT_API_URL` (+ `COBALT_API_KEY`) | a self-hosted [cobalt](https://github.com/imputnet/cobalt) instance; requests `downloadMode: audio`, mp3 |
| Instagram public | — | anonymous GraphQL / embed. **Since 2025 Instagram returns 401 for anonymous requests** (tested Dec 2026), so expect failure. |

**How the owner sets `IG_SESSIONID`** (use a SPARE Instagram account, never the main page account — Instagram may flag logins used from server IPs):
1. Log in to the spare account on instagram.com in Chrome.
2. Open DevTools (F12) → Application → Cookies → `https://www.instagram.com`.
3. Copy the value of `sessionid` (and optionally `ds_user_id`, `csrftoken`).
4. Netlify → Site configuration → Environment variables → add `IG_SESSIONID` = that value. Then Deploys → Trigger deploy.
5. If links start failing with "session expire", repeat with a fresh cookie.

This value is a secret: it lives only in Netlify env vars, never in the repo, chat or docs.

Upload (drag & drop) remains below the link box as the always-working fallback.

## 8b. Transcription speed

`StepScenes` probes capabilities on load (`probeCapabilities`) and picks the fastest high-quality option:

1. **Cloud Best**: Groq `whisper-large-v3` via `/api/transcribe`.
   - Needs env `GROQ_API_KEY` (free at console.groq.com; optional `GROQ_MODEL`).
   - The browser uploads a 16 kHz mono 48 kbps MP3 (~360 KB/min), and 1 min of audio takes ~2–5 s.
   - Limits: Netlify body limit 6 MB ≈ 15 min of audio; function time limit ~26 s.
2. **GPU Best**: `onnx-community/whisper-large-v3-turbo` on WebGPU (needs shader-f16).
   - ~800 MB download once, then it comes from the browser cache.
   - Much better Hindi than small.
3. **Balanced**: `Xenova/whisper-small`, on WebGPU if present, else multi-threaded WASM.
4. **Fast**: `Xenova/whisper-base`.

Multi-threaded WASM needs cross-origin isolation. `next.config.ts` sends `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: credentialless`. Any new third-party embed must be CORS-friendly or it will be blocked.

The AI Director's free fallback (Pollinations) is called **from the browser**, so it is not limited by serverless timeouts. `/api/director` only handles Gemini (when `GEMINI_API_KEY` is set).

---

## 9. Run, build, deploy

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # must pass before pushing
```

**Deploy:** push to `main` on GitHub (`paneermasala43/osho-reframed-ecosystem`). Netlify auto-builds using `netlify.toml` (`npm run build`, publish `.next`, Node 22, official Next.js runtime).

**Optional env vars** (Netlify → Site configuration → Environment variables; redeploy after changing):

| Var | Effect |
|---|---|
| `IG_SESSIONID` (+`IG_DS_USER_ID`, `IG_CSRFTOKEN`) | enables Link → MP3 (spare Instagram account cookie) |
| `GROQ_API_KEY` (+`GROQ_MODEL`) | Cloud Best transcription (~5 s/min) |
| `GEMINI_API_KEY` (+`GEMINI_MODEL`) | Auto AI Director uses Gemini |
| `COBALT_API_URL` (+`COBALT_API_KEY`) | Cobalt link engine |
| `DIRECTOR_SERVER_POLLINATIONS=1` | also try Pollinations server-side |

**Pushing from the owner's Windows PC:**
- Git is at `C:\Program Files\Git\cmd\git.exe`. Credentials are handled by Git Credential Manager; first-time login uses the GitHub device flow (github.com/login/device).
- Never commit tokens or `.env` files. `.env*` is gitignored.

---

## 10. Known limits / ideas

- Needs a desktop Chromium browser (WebCodecs) for rendering. Firefox and Safari support varies.
- Whisper in the browser is slower than a server. `whisper-small` is the better choice for Hindi accuracy.
- The Pollinations free endpoint can be slow or rate-limited. The copy-paste mode always works.
- Ideas:
  - More scene kinds.
  - Per-scene text overrides.
  - A 720p fast-preview render.
  - Font choice for subtitles.

## 8c. Content Calendar + one-click Auto video

`components/ContentCalendar.tsx` (top of Step 1):
1. Enter an Instagram username. The browser calls `/api/profile` page by page (one Instagram request per call, ~33 posts, 0.7 s apart, max 40 pages). The route uses `listProfileReels` in `lib/server/extract.ts` (`users/web_profile_info` → `feed/user/{id}`), which needs `IG_SESSIONID`. Only video posts are kept.
2. Reels are spread over days from a start date, N per day, oldest or newest first (`lib/calendar.ts`, localStorage `ore.calendar`; finished items in `ore.calendar.done` with their IG/YT/FB captions).
3. "▶ Video banao" or "Is din ke sab banao" calls `startAutopilot(codes)`. The store's `autopilot` field drives the pipeline:
   - `fetch`: `AutopilotBar` runs `fetchReelAudio` + `ingestAudio` (`lib/linkAudio.ts`).
   - `scenes`: `StepScenes` picks the best model (cloud > GPU turbo > small), transcribes, plans the scenes, then asks the AI director (`askDirector`). If the AI fails, the planned scenes are kept.
   - `render`: `StepRender.renderAll()` renders the selected platforms into the Media Tray, then `autopilotNext()` records the result and starts the next queued reel.
   - Stop: the bar's Stop button clears `autopilot`. The tab must stay open.

### Loading a page's reels by username

Instagram returns 429 when our serverless function asks for a whole profile with the session cookie. Two supported routes:

**A. Official Meta Graph API: Business Discovery (recommended, fully username-only)**

Works for any public Business/Creator account. One-time setup by the owner:
1. Make one Instagram account **Professional** (Settings → Account type → Creator or Business).
2. Create a Facebook Page and link that Instagram account to it (Page → Settings → Linked accounts → Instagram).
3. developers.facebook.com → My Apps → **Create App** (type Business).
4. Graph API Explorer (developers.facebook.com/tools/explorer):
   - Choose the app and **User Token**.
   - Add the permissions `instagram_basic`, `pages_show_list`, `pages_read_engagement`, `business_management`.
   - Click **Generate Access Token** and approve.
5. Access Token Debugger → **Extend Access Token**. This gives a long-lived token (~60 days).
6. In the Explorer run `me/accounts?fields=name,instagram_business_account` and copy `instagram_business_account.id`.
7. Netlify env vars: `META_ACCESS_TOKEN` (step 5) and `META_IG_USER_ID` (step 6). Then redeploy.

When both env vars are set, `/api/profile` uses `listViaGraph()` and the calendar's username box works directly. Limit: 200 calls per hour.

**B. 1-click bookmark (`lib/bookmarklet.ts`)**

The user opens the profile on instagram.com in their own logged-in browser and taps the "📌 OSHO Reels" bookmark. It reads that profile's reels through Instagram's own web API (same page, same session, 1.2 s between pages, max 40 pages), then opens the tool at `#ore-links=username:code1,code2,…`. `ContentCalendar` imports that list into the calendar.

The paste-links box remains as a last resort.
