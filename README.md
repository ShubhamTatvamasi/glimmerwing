# Glimmerwing Express

A mobile-first action game about a tiny moth courier delivering starlight through a haunted midnight garden. Built with **Astro**, **Svelte**, and **TypeScript**; rendered with procedural Canvas graphics and Web Audio. No accounts, ads, tracking, backend, or external art downloads.

**Production URL:** <https://shubhamtatvamasi.com/glimmerwing/>  
**Suggested repository name:** `glimmerwing`

## Play

- **Move:** drag the floating joystick on touch devices, or use WASD / arrow keys.
- **Dash:** tap **Dash**, or press Space. Dashing grants brief invulnerability and damages enemies.
- **Pause:** use the pause button, or press P / Escape.
- **Sound:** press M or use the sound button.
- **Retry:** press R on the results screen.

Pollen automatically targets the nearest enemy. Defeat ink creatures and collect the Light they drop. Once you carry at least **8 Light**, hold inside the delivery bloom to bank everything you carry.

Carrying more Light is risky but rewarding:

| Carried Light | Radiance | Delivery score multiplier |
| --- | --- | --- |
| 0–4 | Dim | 1× |
| 5–11 | Flicker | 1.25× |
| 12–19 | Glow | 1.6× |
| 20–29 | Bright | 2× |
| 30+ | Radiant | 3× |

Radiance also increases fire rate. A hit costs one heart and spills half your carried Light back into the arena. Each delivery releases a defensive pulse and offers three upgrade choices. Complete three deliveries to summon **The Hollow Lamp**, or survive for three minutes to trigger the fallback boss encounter. Defeat the boss to finish the route.

### Enemy roster

- **Smudges** pursue directly.
- **Kites** telegraph a line before charging.
- **Inkpots** keep their distance and fire three-shot fans.
- **Siphons** consume loose Light and grow stronger.
- **The Hollow Lamp** fires radial barrages and summons Smudges below half health.

### Accessibility and device options

Settings include sound, optional haptics, reduced motion, left-handed touch controls, and assist mode. Assist mode starts the next run with five hearts, slower enemies and hostile shots, and longer spawn intervals. The game respects `prefers-reduced-motion`, pauses on focus/visibility loss, accounts for display safe areas, and keeps menus/HUD in semantic DOM rather than Canvas text.

## Local development

Use Node.js 24 (also used by deployment):

```sh
nvm use
npm ci
npm run dev
```

Open the local URL printed by Astro, normally `http://localhost:4321/glimmerwing/`.

### Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Build the static site into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run check` | Run strict Astro, Svelte, and TypeScript diagnostics |
| `npm test` | Run math, upgrade, and game-simulation unit tests |
| `npm run test:e2e` | Run desktop and mobile Chromium browser tests |
| `npm run verify` | Run checks, unit tests, and the production build; used by deployment |

For the first browser-test run:

```sh
npx playwright install chromium
npm run test:e2e
```

The browser suite checks settings persistence, assist mode, keyboard controls, pause/resume, the mobile joystick, Dash cooldown, runtime errors, and the high-DPI rendering cap.

## Deploy with GitHub Actions

The workflow in [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) uses Astro's official GitHub Pages action. It installs the locked dependencies, runs `npm run verify`, uploads `dist/`, and deploys on every push to `main` or a manual workflow dispatch.

1. Create a GitHub repository named **`glimmerwing`**.
2. Push this project to its `main` branch:

   ```sh
   git add .
   git commit -m "Launch Glimmerwing Express"
   git remote add origin https://github.com/shubhamtatvamasi/glimmerwing.git
   git push -u origin main
   ```

   If the remote already exists, add it before committing or substitute your repository URL.
3. In GitHub, open **Settings → Pages**.
4. Under **Build and deployment → Source**, select **GitHub Actions**.
5. Open the **Actions** tab and wait for **Deploy Glimmerwing Express** to finish.

### Custom domain and subpath

Astro is configured with:

```js
site: 'https://shubhamtatvamasi.com',
base: '/glimmerwing',
```

The `base` is required even with a custom domain because the game lives at `/glimmerwing/`, not at the domain root. Configure `shubhamtatvamasi.com` on the account's root GitHub Pages site and verify its DNS in GitHub. Project sites then inherit that custom domain.

**Do not add a `CNAME` file to this project** when the apex domain is already assigned to the root user site; doing so can create a custom-domain conflict. No `CNAME` file is included here for that reason.

If you rename the repository/path, update `base` in `astro.config.mjs`, the canonical social URL in `src/pages/index.astro`, and the URLs in this README and `docs/RESEARCH.md`.

## Project structure

```text
src/
  components/
    Game.svelte       DOM interface, HUD, menus, and touch/keyboard input
    Icon.svelte       Inline interface icons
    MothLogo.svelte   Procedural moth mark
  game/
    engine.ts         Fixed-step simulation and Canvas renderer
    audio.ts          User-gesture-unlocked procedural sound effects
    math.ts           Collision, direction, Radiance, and timing helpers
    upgrades.ts       Upgrade definitions and build effects
    types.ts          Shared game contracts
  pages/index.astro   Metadata and client-only Svelte island
  styles/global.css   Global theme and document behavior
tests/                Vitest unit and simulation tests
e2e/                  Playwright desktop/mobile tests
docs/RESEARCH.md      Research, sources, scope, and tradeoffs
.github/workflows/    GitHub Pages deployment
```

## Implementation notes

- Fixed 60 Hz simulation with bounded catch-up work.
- `requestAnimationFrame` rendering and device pixel ratio capped at 2.
- Enemy, projectile, mote, and particle budgets for predictable rendering cost.
- Pointer Events with pointer capture and cancellation handling.
- Local storage is limited to preferences and a personal best score; it is not a secure global leaderboard.
- Multiplayer, online rankings, accounts, and offline/PWA support are intentionally deferred.

See [the research document](docs/RESEARCH.md) for the design rationale and authoritative sources.
