# Cosmic Archivist — Automated Animated Series (code-only, free)

A complete, $0 pipeline for making an animated series you can upload to YouTube
(US audience, YouTube Shorts first), built from the **AI Video Generator — Technical
Specification** you uploaded, with its gaps fixed:

| Spec requirement | What was built |
|---|---|
| Client-side rendering, no paid APIs | Browser studio (`index.html`, Canvas 2D) + Python renderer — no keys, no paid services |
| American voices: Christopher / Jenny | Locked per character in `characters.json` (`en-US-ChristopherNeural`, `en-US-JennyNeural`, `en-US-GuyNeural`) via free `edge-tts` |
| Audio-reactive lip-sync (AnalyserNode, FFT 64–128) | Real in the studio: load any mp3/wav and mouths follow FFT amplitude; preview TTS uses word-boundary pulses (documented honestly in-page) |
| Fictional 3D scene: core + 3 rings + fog + cyan/purple | The rotating-core-and-rings backdrop is drawn procedurally in both the studio and the Python slides |
| `MediaRecorder` YouTube-ready download | Studio records timed episodes (WebM/MP4 where supported); Python renders MP4 + SRT |
| Python GitHub deploy snippet | `deploy_github_pages.py` — same idea, but the token comes **only** from an environment variable and placeholders are rejected |
| Character consistency | One cast bible: fixed voice + pitch/rate + fixed drawing parameters per character. Same code draws them every episode → they cannot drift |

## The best automated voice setup (answer to “every character having specific voices and consistency”)

1. **Lock one Microsoft Edge Neural voice per character forever** — in `characters.json`, not in any browser.
   Browser `speechSynthesis` voices differ on every phone/laptop, and browsers physically cannot record their
   own TTS audio into a video file. The preview page is for timing/acting only.
2. **Render voices offline with `edge-tts`** (free, US voices). `render.py` generates one mp3 per line with that
   character's voice + fixed rate/pitch offsets, measures the real durations, and lays captions to match.
3. **Never change a voice mid-season.** A new voice = a new season, announced in the episode. Viewers subscribe
   to voices as much as faces.
4. Keep captions burned in + an `.srt` sidecar: most Shorts are watched muted, and YouTube uses captions for US discovery.

> Honest limitation: the Edge endpoint is unofficial. If Microsoft changes it, `render.py` fails loudly and
> substitutes nothing — run `python render.py --self-test`, then either retry or render `--silent` while fixing.
> It works on your own machine and on GitHub Actions; sandboxed CI may block `speech.platform.bing.com`.

## Quick start

### In the browser (preview + record an animatic)

Open `index.html` (or the live preview). Edit lines as `MAYA: …`, preview voices, adjust per-character
preview pitch/pace, then **Record timed episode** for a silent-but-captioned animatic, or load real audio
(mp3/wav) and let the AnalyserNode drive mouths. Download `.srt` captions and episode JSON from the page.

### The real voiced render (your computer)

```bash
cd animated-series
pip install -r requirements.txt        # edge-tts + Pillow (+ system ffmpeg, or: pip install imageio-ffmpeg)
python render.py --self-test           # validate cast + episode (no network)
python render.py --dry-run             # manifest + captions.srt with estimated timings
python render.py --silent              # full 1080x1920 MP4, no voices (timing test)
python render.py                       # final voiced MP4 + captions.srt in out/
python render.py --landscape           # 1920x1080 for regular videos instead of Shorts
```

Output: `out/ep001-voiced.mp4`, `out/captions.srt`, `out/episode-manifest.json`, per-line audio in `out/audio/`.

## Cast bible (`characters.json`) — do not casually edit

| Character | Locked voice | Rate/Pitch | Look anchors |
|---|---|---|---|
| NARRATOR “The Archivist” | `en-US-ChristopherNeural` | −4% / −6 Hz | hood, crystal prop, cyan |
| MAYA | `en-US-JennyNeural` | +4% / +4 Hz | bun, notebook, clay outfit |
| LEO | `en-US-GuyNeural` | +8% / −2 Hz | cap, flashlight, felt-green outfit |

Add a character = new entry with a *new unused* voice, a unique `hair_style`, and palette. `render.py --self-test`
enforces unique voices and known speakers.

## Writing episodes that retain a US Shorts audience

- **Hook in the first 1–2 seconds** (“Room nine has no door…”), title text on screen, payoff + cliffhanger at the end.
- **30–58 seconds** per Short; ~150 spoken words/minute; short sentences; US spelling and references (Route 66, Phoenix).
- One mystery per episode, resolved just enough to earn the next click; end on an open loop (“knocks back — in Maya's voice”).
- Upload checklist: title with the hook, description with the series premise + next-episode tease, max 3 hashtags (`#shorts`), playlist for the series, upload `captions.srt` in YouTube Studio.
- Policy notes: YouTube monetisation dislikes mass-produced, repetitive AI content — keep scripts original, add your own
  creative direction (story, edits, thumbnails), vary episode premises, and check YouTube's current synthetic-content
  disclosure rules before publishing. Fictional animated characters like these are far safer than realistic voice clones of real people.

## Publishing the studio to GitHub Pages

```bash
export GITHUB_TOKEN=...    # fine-grained token, ONE repo, Contents: write. Env only — never commit it.
python deploy_github_pages.py --repo YOUR_USERNAME/cosmic-archivist-studio --enable-pages
# -> https://YOUR_USERNAME.github.io/cosmic-archivist-studio/
```

Or simply push this folder's `index.html` as the root of a Pages repo with git — no token-in-code needed at all.
Tell Arena the repo name you want and it can be created/pushed for you.

## File map

```
animated-series/
  index.html               Browser studio: script -> preview -> timed record -> SRT/JSON exports
  characters.json          Cast bible (locked voices + looks)
  episodes/episode-001-test.json   "The Signal in Room 9" (3 scenes, 9 lines, ~47s)
  render.py                Offline voiced MP4 renderer (--self-test / --dry-run / --silent / --landscape)
  deploy_github_pages.py   Safe Pages deployer (env-var token only)
  requirements.txt
  out/                     Generated video/audio/captions (git-ignored)
```

## What the uploaded spec got wrong (fixed here)

- Its template had **no TTS, no AnalyserNode, no particles, no inner crystal** despite promising them — all present now.
- Its HUD caption was HTML overlay, so the recorded `.webm` would have had **no captions** — captions are now drawn into the picture itself.
- Its Python snippet hard-coded a token placeholder meant to be replaced in code — replaced with env-var-only loading and validation.
- Browser voice recording is silent, so “preview” and “final render” are deliberately separate steps.
- Three.js r128 (2021) via CDN was swapped for dependency-free procedural drawing in the studio (works offline, fits GitHub Pages, and the Python slides use the identical design language).

## Roadmap (say the word)

Per-scene locations in the Python renderer, character expressions (surprised/scared), slow zoom (Ken Burns) in ffmpeg,
batch-render a season, thumbnail generator, and a Blender port of the same cast if you ever want true 3D —
the cast bible transfers 1:1.
