<div align="center">
  <img src="docs/assets/avatar.png" alt="" width="96" />
  <h1>Showrunner</h1>
  <p>Turn a JSON storyboard into an animated MP4, GIF, or interactive HTML preview.</p>
  <p>
    <a href="#install-the-github-copilot-plugin"><strong>Install the Copilot plugin</strong></a> &nbsp;·&nbsp;
    <a href="docs/scene-catalog.md">Browse the scene catalog</a> &nbsp;·&nbsp;
    <a href="fixtures/sample-storyboard.json">See a sample storyboard</a>
  </p>
  <a href="docs/assets/orbital-echo.mp4?raw=true">
    <img src="docs/assets/orbital-echo.webp" width="768" alt="Orbital Echo: a flight past a ringed planet, over ice ridges, and into a glowing orbital array" />
  </a>
  <p><a href="docs/assets/orbital-echo.mp4?raw=true"><strong>Watch Orbital Echo with sound</strong></a> &nbsp;·&nbsp; 40 seconds &nbsp;·&nbsp; 720p MP4</p>
</div>

*Orbital Echo* pairs Showrunner’s titles, charts, and counters with custom WebGL scenes and an original score. For a video you can make with the built-in templates alone, see the [template showcase](docs/assets/showrunner-showcase.mp4?raw=true) and [example storyboard](fixtures/showcase-storyboard.json).

## Install the GitHub Copilot plugin

The **Showrunner** plugin includes the `showrunner-video` skill, its reference guides, and a local MCP server. You need **Git** and **Node.js 20+ with npm** on the machine running Copilot. You don't need a GitHub Packages token, a global npm install, or a separate MCP entry.

### What gets installed

The plugin runs code from this repository **as your local user**. Review the [launcher](scripts/start-mcp.mjs), [direct dependencies](package.json), and [full dependency lockfile](package-lock.json) before enabling it.

| When | What Showrunner installs |
|---|---|
| First launch | Server and validation libraries (MCP SDK, Express, Zod), rendering libraries (Handlebars, GSAP, D3, Playwright), and their npm dependencies. |
| First launch | The development dependencies used by this source checkout: TypeScript, type definitions, `tsx`, and Vitest. Setup compiles the server locally; it doesn't run the test suite. |
| First launch, optional | The Azure Speech SDK is installed by default. Narration requires separate credentials. |
| First MP4 or GIF render | If missing, Playwright downloads its matching Chromium headless shell and supporting binaries into its browser cache. Set `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` to prevent automatic downloads. |

**Install [FFmpeg](https://ffmpeg.org/download.html) separately** for MP4/GIF encoding and narration. Showrunner runs the executable directly, without an npm wrapper. Check `ffmpeg -version` on your `PATH`, or set `FFMPEG_PATH` to the full path of a trusted executable. Use a build with `libx264` for MP4 and `libmp3lame` and AAC for narration. Playwright's helper binary doesn't replace it. Listing, validation, and HTML previews need neither Chromium nor FFmpeg.

The launcher uses `npm ci --ignore-scripts` to install locked packages without running their install scripts, then runs Showrunner's build. It stores the result in `.cache/showrunner` under your home directory, not in your project. Unchanged installations can restart offline. [How dependency updates are checked](#dependency-checks).

### Add the plugin

**Copilot app:** Open **Customize** and select marketplace settings next to the marketplace dropdown. Add `https://github.com/JinLee794/Showrunner.git`, then search for **Showrunner** and click **Install**.

**Copilot CLI:** Run these commands in a terminal:

```sh
copilot plugin marketplace add JinLee794/Showrunner
copilot plugin install showrunner@showrunner-plugins
```

If you previously added a `showrunner` server manually, disable that entry so it doesn't shadow the plugin. Start a new Copilot session and try:

> Use Showrunner's `list_scene_types` tool and tell me which themes are installed.

### Slow networks and troubleshooting

If the client times out during setup, run the relevant command in a terminal as the same user, then restart the MCP server. Replace `<plugin-root>` with the `PLUGIN_ROOT` path from `copilot mcp get showrunner --json` or use a checkout of the same revision.

```sh
# Prepare the server without starting it
node "<plugin-root>/scripts/start-mcp.mjs" --setup

# Optional: download Chromium ahead of the first render
node "<plugin-root>/scripts/start-mcp.mjs" --install-browser
```

| Symptom | What to check |
|---|---|
| Server missing or `node` / `npm` not found | Check **Customize → Installed** or `copilot plugin list`. Run `node -v` and `npm -v` and restart the app after changing `PATH`. |
| `401` from `npm.pkg.github.com` or `Cannot find module .../dist/server.js` | Remove the old `npx` or `dist/server.js` entry from your client's MCP settings. The plugin runs `scripts/start-mcp.mjs` instead. |
| Dependency or build failure | Run `--setup` to see npm or compiler errors. Check your npm registry/proxy and write access to the cache. Failed installs can be retried. |
| Chromium download blocked | Check your [Playwright proxy or download mirror](https://playwright.dev/docs/browsers#install-behind-a-firewall-or-a-proxy), run `--install-browser`, then retry the render. Use the same `PLAYWRIGHT_BROWSERS_PATH` as the server if you set one. |

To update from GitHub, run `copilot plugin update showrunner@showrunner-plugins` and start a new session.

## How It Works

<p align="center">
  <img src="docs/assets/signal-field.jpg" width="32%" alt="A gold and blue particle field traces a signal" />
  <img src="docs/assets/orbital-array.jpg" width="32%" alt="Interlocking metal rings orbit a luminous core above an ice field" />
  <img src="docs/assets/glass-ribbon.jpg" width="32%" alt="A cyan and magenta glass ribbon twists into a knot" />
</p>

These custom graphics are examples, not built-in scene types. They use the same timing rule as the templates: draw the scene at a specific point in time so the renderer can capture each frame in order.

```
AI Agent ──▶ storyboard JSON ──▶ Showrunner MCP Server
                                        │
                                   Zod validate
                                   ├── invalid → errors array
                                   └── valid ──▶ Assemble page per scene
                                                  ├── Theme CSS
                                                  ├── Scene HTML (Handlebars)
                                                  ├── GSAP bundle
                                                  └── D3 bundle
                                                         │
                                               Playwright (headless Chromium)
                                                         │
                                                    Scene type?
                                               ┌─────────┴─────────┐
                                          chart scenes        other scenes
                                          D3 builds SVG     Static HTML layout
                                               └─────────┬─────────┘
                                                  GSAP timeline (paused)
                                                         │
                                                  seek(0..1) per frame
                                                  Frame capture loop
                                                         │
                                                    ffmpeg encode
                                                         │
                                                   Output target
                                               ┌─────────┴─────────┐
                                             local              Azure
                                           File path          Blob URL
```

Each scene template builds a paused GSAP timeline. Chart scenes (`chart-bar`, `chart-line`, `chart-donut`) use D3 to construct SVG elements (scales, axes, paths, arcs) then hand off to GSAP for animation. The renderer scrubs `.progress(0..1)` for every frame, screenshots, and encodes. Deterministic — same input always produces the same frames.

## Other clients and local development

### Local MCP over stdio

For a client without plugin support, clone the repository:

```sh
git clone https://github.com/JinLee794/Showrunner.git
cd Showrunner
```

VS Code can use the included [workspace configuration](.vscode/mcp.json) when you open this folder. For clients using `mcpServers`, replace the example path below with the absolute path to your clone. The launcher handles installation and starts stdio; you don't need to run it separately.

```json
{
  "mcpServers": {
    "showrunner": {
      "command": "node",
      "args": ["/absolute/path/to/Showrunner/scripts/start-mcp.mjs"]
    }
  }
}
```

### CLI from source

Run these in the cloned repository to build a local `dist/` instead of using the plugin cache:

```sh
node scripts/check-dependencies.mjs
npm ci --ignore-scripts
npm run build
node dist/cli.js scenes
node dist/cli.js validate fixtures/demo-storyboard.json
node dist/cli.js render fixtures/demo-storyboard.json --quality high --output output/final.mp4
node dist/cli.js render fixtures/demo-storyboard.json --gif
```

### HTTP (remote / Azure)

After building from source, start the HTTP server instead of the stdio launcher:

```bash
TRANSPORT=http PORT=8080 node dist/server.js
```

Agent config:

```json
{
  "mcpServers": {
    "showrunner": {
      "url": "https://<your-host>/mcp",
      "transport": "http"
    }
  }
}
```

## Tools

| Tool | Description | Returns |
|---|---|---|
| `render_video` | Render a full storyboard to MP4 (with optional muxed voice-over + VTT transcript) | `{ path, duration, frames, fileSize, transcriptPath?, narration? }` |
| `render_gif` | Render a storyboard to animated GIF with speed/size control | `{ path, duration, frames, fileSize }` |
| `render_scene` | Render a single scene to MP4/GIF | `{ path }` |
| `preview_storyboard` | Generate interactive HTML preview (no Playwright/ffmpeg) | `{ path }` |
| `validate_storyboard` | Dry-run validation with error reporting | `{ valid, errors?, summary? }` |
| `list_scene_types` | Dynamically list available scene types + themes from the current install | `{ sceneTypes: Array<{ type, description, dataSchema }>, themes: string[] }` |
| `synthesize_narration` | Azure Speech TTS → MP3 + VTT/SRT transcript (no video) | `{ audioPath, transcriptPath, durationSec, scenes[] }` |

## Scene Types

> **[See the full Scene Catalog →](https://github.com/JinLee794/Showrunner/blob/main/docs/scene-catalog.md)** for animated GIF previews, detailed data schemas, and copy-paste sample JSON for every scene type.

| Type | Description |
|---|---|
| `title-card` | Full-screen branded intro with logo, title, subtitle |
| `section-header` | Transition slide between sections |
| `pipeline-funnel` | Horizontal bars with staggered spring animation + count-up values |
| `milestone-timeline` | Vertical timeline with status dots and owner labels |
| `risk-callout` | Cards with severity stripes and context text |
| `action-items` | Numbered checklist with priority indicators |
| `deal-team` | Avatar grid with role labels |
| `kpi-scorecard` | 2×2 / 3×2 KPI cards with count-up and trend arrows |
| `chart-bar` | Animated bar chart with staggered spring |
| `chart-line` | SVG path draw-on line chart |
| `chart-donut` | Clockwise-fill donut with center count-up |
| `table` | Animated row-by-row table |
| `quote-highlight` | Quote with word-by-word reveal and sentiment accent |
| `comparison` | Side-by-side comparison with alternating slide-in |
| `closing` | Branded outro with tagline and CTA |
| `code-terminal` | Typing terminal with prompt/output/success lines |
| `image-card` | Full-bleed image with caption overlay and Ken Burns effects |
| `bullet-list` | Animated bullet list with icons, sub-text, and highlights |
| `stat-counter` | Big count-up numbers with progress bars and change indicators |
| `text-reveal` | Cinematic text with typewriter, word-reveal, and highlight effects |

## Storyboard Schema

```json
{
  "title": "Q2 Pipeline Review",
  "theme": "corporate-dark",
  "fps": 30,
  "resolution": [1920, 1080],
  "scenes": [
    {
      "type": "title-card",
      "duration": 4,
      "transition": "fade",
      "data": {
        "title": "Q2 Pipeline Review",
        "subtitle": "Enterprise Accounts",
        "date": "April 2026"
      }
    },
    {
      "type": "kpi-scorecard",
      "duration": 6,
      "transition": "fade",
      "data": {
        "kpis": [
          { "label": "Pipeline", "value": 28400000, "unit": "$", "trend": "up", "animateCount": true },
          { "label": "Win Rate", "value": 34, "unit": "%", "trend": "up", "animateCount": true }
        ]
      }
    },
    {
      "type": "closing",
      "duration": 3,
      "transition": "fade",
      "data": { "tagline": "Generated by AI" }
    }
  ]
}
```

See [`fixtures/sample-storyboard.json`](https://github.com/JinLee794/Showrunner/blob/main/fixtures/sample-storyboard.json) and [`fixtures/demo-storyboard.json`](https://github.com/JinLee794/Showrunner/blob/main/fixtures/demo-storyboard.json) for full examples.

## Voice-over & Transcripts (Azure Speech)

### Announcement: Azure Speech Narration Is Live

Showrunner now ships with first-class speech support. You can add narration directly in storyboard JSON, render MP4 with baked-in voice-over, and automatically generate synced transcript files.

- Azure Speech neural voices (per-scene text or raw SSML)
- Automatic scene timing extension when narration runs longer
- Transcript sidecars in `vtt`, `srt`, or both
- Works in CLI and MCP tools (`render_video` and `synthesize_narration`)

This is opt-in and environment-authenticated by design: credentials stay in local/server environment variables, never in storyboard payloads.

Opt-in narration. Add a `voiceover` field to any scene and (optionally) a top-level `narration` config; Showrunner synthesizes per-scene audio with **Azure Speech**, concatenates it onto the video timeline, muxes it into the MP4, and writes a synced `.vtt` transcript sidecar (word-boundary accurate).

**Auth is passthrough.** The MCP server only reads credentials from its local process environment — never from the storyboard JSON. This keeps keys out of agent context and lets you bring either a subscription key or a short-lived Entra/STS bearer token.

```bash
# Option A: subscription key
export AZURE_SPEECH_REGION=eastus
export AZURE_SPEECH_KEY=<your-key>

# Option B: Entra / STS bearer token (10-minute lifetime — refresh on your side)
export AZURE_SPEECH_REGION=eastus
export AZURE_SPEECH_TOKEN=<your-token>

# Optional — custom endpoint (sovereign / private cloud)
export AZURE_SPEECH_ENDPOINT=https://<region>.tts.speech.microsoft.com/
```

The Speech SDK is an optional npm dependency installed by default. Set the credentials in the environment that starts the server, not in the plugin manifest.

### Storyboard schema additions

```json
{
  "title": "Q2 Pipeline Review",
  "narration": {
    "voice": "en-US-JennyNeural",
    "language": "en-US",
    "style": "newscast",
    "autoExtendScenes": true,
    "gapMs": 150,
    "transcriptFormat": "vtt"
  },
  "scenes": [
    {
      "type": "title-card",
      "duration": 4,
      "data": { "title": "Q2 Pipeline Review" },
      "voiceover": {
        "text": "Here's your Q2 pipeline review — enterprise accounts edition.",
        "style": "cheerful",
        "rate": "+5%"
      }
    },
    {
      "type": "closing",
      "duration": 3,
      "data": { "tagline": "Generated by AI" },
      "voiceover": {
        "ssml": "<speak version=\"1.0\" xml:lang=\"en-US\" xmlns:mstts=\"https://www.w3.org/2001/mstts\"><voice name=\"en-US-GuyNeural\"><mstts:express-as style=\"calm\">Thanks for watching.</mstts:express-as></voice></speak>"
      }
    }
  ]
}
```

| Field | Purpose |
|---|---|
| `narration.voice` | Default Azure Neural voice (e.g. `en-US-JennyNeural`, `en-US-AriaNeural`) |
| `narration.language` | BCP-47 locale used when wrapping plain text in SSML |
| `narration.style` | Default expressive style (`newscast`, `cheerful`, `chat`, …) |
| `narration.autoExtendScenes` | When narration is longer than `scene.duration`, extend the scene automatically (default `true`) |
| `narration.gapMs` | Silence padding between scenes (default `150`) |
| `narration.transcriptFormat` | `vtt` (default), `srt`, `both`, or `none` |
| `narration.region` / `narration.endpoint` | Override env `AZURE_SPEECH_REGION` / `AZURE_SPEECH_ENDPOINT` |
| `scene.voiceover.text` | Plain text — auto-wrapped in SSML |
| `scene.voiceover.ssml` | Raw SSML — used verbatim, overrides all other voiceover fields |
| `scene.voiceover.voice` / `style` / `styleDegree` / `rate` / `pitch` | Per-scene overrides |

### CLI

```bash
# Render video with baked-in voice-over + transcript sidecar
AZURE_SPEECH_REGION=eastus AZURE_SPEECH_KEY=... \
  node dist/cli.js render storyboard.json --output out/brief.mp4
# → out/brief.mp4  +  out/brief.vtt
```

### MCP

```text
tool: synthesize_narration
args: { "storyboard": { ... }, "audioOutputPath": "/tmp/brief.mp3" }
→ { audioPath, transcriptPath, durationSec, voice, scenes: [{ sceneStartMs, wordCount, ... }] }
```

Call `synthesize_narration` first to preview/validate voices, or just call `render_video` on a storyboard that has voiceover fields — narration is added automatically.

## Themes

| Theme | Description |
|---|---|
| `corporate-dark` | Dark navy, white text, gold accent (default) |
| `corporate-light` | White background, dark text, blue accent |
| `minimal` | Near-white, subtle grays |
| `microsoft` | Microsoft brand guidelines |
| `custom` | Uses `branding` overrides from storyboard |

## Transitions

Applied between consecutive scenes with a 0.5s overlap:

| Type | Effect |
|---|---|
| `cut` | Hard cut, no overlap |
| `fade` | Cross-fade (default) |
| `slide-left` | Outgoing slides left, incoming slides from right |
| `slide-up` | Outgoing slides up, incoming slides from below |
| `zoom` | Outgoing zooms + fades, incoming scales in |

## Render Quality

| Quality | Frame format | CRF | Best for |
|---|---|---|---|
| `high` | PNG | 18 | Final output |
| `medium` | JPEG 90% | 23 | Default / preview |
| `fast` | JPEG 70% | 28 | Iteration |

## Technology Stack

| Layer | Technology | Role |
|---|---|---|
| **Data visualization** | [D3.js](https://d3js.org/) v7 | SVG chart construction — scales, axes, bars, arcs, line paths |
| **Animation** | [GSAP](https://gsap.com/) v3 | Timeline-based motion — springs, staggers, easing, count-up |
| **Templating** | [Handlebars](https://handlebarsjs.com/) | Scene HTML generation from storyboard data |
| **Browser** | [Playwright](https://playwright.dev/) | Headless Chromium for deterministic frame capture |
| **Encoding** | [ffmpeg](https://ffmpeg.org/) | H.264 MP4 and GIF output |
| **Validation** | [Zod](https://zod.dev/) | Storyboard schema validation |
| **Server** | [MCP SDK](https://modelcontextprotocol.io/) | stdio + HTTP tool server for AI agents |

## Animation System

GSAP (GreenSock) drives all motion. Each scene template builds a paused `gsap.timeline()` with springs, staggers, easing, and count-up animations. The renderer calls `window.__seek(progress)` per frame — fully deterministic, no requestAnimationFrame, no timing jitter.

Key GSAP features used: `stagger`, `back.out` / `elastic.out` / `power3.out` easing, `snap: { textContent: 1 }` for count-up, nested timeline composition.

### D3 + GSAP: How Charts Work

Chart scenes use a **two-library pattern** — D3 for construction, GSAP for animation:

```
Renderer ──▶ Playwright Page: setContent(base.html + scene.html)
                 │                  (Page loads GSAP + D3 bundles)
                 │
                 ├──▶ D3: Parse embedded JSON data block
                 │    D3: Build scales (scaleLinear, scaleBand, scaleOrdinal)
                 │    D3: Generate geometry (rects, arcs, line paths)
                 │    D3: Append SVG elements to DOM
                 │         (D3 is done — no further re-renders)
                 │
                 ├──▶ GSAP: __buildTimeline() returns paused gsap.timeline()
                 │    GSAP: Target D3-generated SVG elements
                 │          (scaleY, strokeDashoffset, opacity, textContent snap)
                 │
                 └──▶ Loop: every frame (30 fps × duration)
                        Renderer → Page: window.__seek(progress)
                        Page → GSAP: timeline.progress(n)
                        GSAP → Page: Update SVG attributes
                        Renderer: Screenshot to frame buffer
                                    │
                              Pipe frames to ffmpeg
```

This separation keeps D3 doing what it's best at (data → geometry mapping) and GSAP doing what it's best at (timeline-scrubbed animation), with no runtime conflicts.

| Chart type | D3 handles | GSAP animates |
|---|---|---|
| `chart-bar` | x/y scales, axis ticks, bar rects | Staggered scaleY grow + value count-up |
| `chart-line` | Line generator, area fill, x/y axes | strokeDashoffset draw-on + dot pop-in |
| `chart-donut` | Arc generator, pie layout, slices | Clockwise stroke draw + center count-up |

## Project Structure

```
src/
├── server.ts ──▶ tools/ ──▶ renderer/
│                               ├── index.ts
│                               ├── frame-capture.ts ──▶ browser-pool.ts
│                               ├── encoder.ts
│                               ├── transitions.ts
│                               └── preview.ts
├── motion/
│   ├── gsap-bundle.ts
│   ├── d3-bundle.ts
│   └── presets.ts
├── templates/
│   ├── base.html ──▶ scenes/ (21 templates)
│   └── themes/
└── schema/
    └── storyboard.ts (Zod)
```

<details>
<summary>Flat file tree</summary>

```
src/
├── server.ts                # Showrunner MCP server — stdio + HTTP transports
├── ffmpeg.ts                # Shared FFmpeg process runner for encoding and narration
├── tools/                   # MCP tool handlers
├── renderer/
│   ├── index.ts             # Main render pipeline
│   ├── frame-capture.ts     # Playwright frame loop
│   ├── encoder.ts           # ffmpeg encoding
│   ├── transitions.ts       # Scene transition compositing
│   ├── browser-pool.ts      # Warm browser management
│   └── preview.ts           # HTML preview generator
├── output/
│   ├── local.ts             # File path output
│   └── blob.ts              # Azure Blob Storage output
├── motion/
│   ├── gsap-bundle.ts       # GSAP core for page injection
│   ├── d3-bundle.ts         # D3.js for page injection (chart scenes)
│   └── presets.ts           # Reusable animation presets
├── templates/
│   ├── base.html            # Common layout with theme + GSAP + D3 injection
│   └── scenes/              # Per-scene-type HTML templates
├── themes/                  # CSS custom property theme files
├── schema/
│   └── storyboard.ts        # Zod schemas
└── types/
    └── index.ts
```

</details>

## Scripts

```bash
npm run build    # tsc + copy templates/themes to dist/
npm run dev      # tsc --watch
npm start        # node dist/server.js
npm test         # Vitest 4 (Node 20.19+, 22.12+, or 24+ LTS)
```

## Dependency checks

All direct npm versions are exact. The plugin and [CI](.github/workflows/dependencies.yml) reject direct dependency ranges, missing SHA-512 integrity metadata, and lockfile sources outside the public npm registry before installation. npm verifies downloaded tarballs against the lockfile; a configured registry mirror must serve the same bytes. The repository lockfile covers plugin and source installs, not transitive resolution by consumers of the separate npm package.

GitHub Actions checks installed npm signatures and available provenance, and compares the lockfile (including development and optional packages) with published npm advisories. These checks run on pull requests, pushes to `main`, daily, and before publishing or generating the catalog. Verification errors or **high/critical** advisories fail the check. Online checks run in CI, not on every plugin launch. They don't cover separately downloaded browser binaries or system ffmpeg.

[Dependabot](.github/dependabot.yml) proposes weekly npm and GitHub Actions updates for review. Review version, source, integrity and permission changes together. Commit `package.json` and `package-lock.json` together for dependency changes, and pin external Actions to full commit SHAs. To repeat the checks from a checkout with access to the public npm registry:

```sh
node scripts/check-dependencies.mjs
npm ci --ignore-scripts --no-audit
npm audit signatures
npm audit --package-lock-only --include=dev --include=optional --audit-level=high
```

## Publishing

The plugin marketplace reads this repository directly. The separate **GitHub Packages** release workflow runs when maintainers push a version tag; it isn't required for plugin installation.

```bash
# 1. Bump version (updates package.json and creates a git tag)
npm version patch   # or minor / major

# 2. Push the commit and tag — CI publishes to GitHub Packages and creates a GitHub Release
git push --follow-tags
```

No extra secrets needed — the workflow uses the built-in `GITHUB_TOKEN`.

## License

MIT

---

<div align="center">
  <sub>Built with 🎬 by the Showrunner crew</sub>
</div>
