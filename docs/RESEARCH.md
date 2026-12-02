# Glimmerwing Express: Research and Design Rationale

Glimmerwing Express is a mobile-first browser game built with Astro, Svelte, and TypeScript, and deployed as a static site at `https://shubhamtatvamasi.com/glimmerwing/`. This document records source-informed decisions, not user testing, accessibility audits, performance benchmarks, or analytics. Session length and usability remain hypotheses to validate.

## Genre and core loop

Epic Games' survivor-like overview identifies auto-attacks, escalating hordes, build choices, and experience pickups that force route planning as important genre elements. Glimmerwing Express adopts that low-input, positioning-first structure rather than copying a twin-stick shooter. Movement is the only continuous input: pollen automatically fires at the nearest enemy, while an optional dash provides escape and contact damage without adding an aiming stick.

The delivery loop creates a greed-versus-safety choice. Enemies drop Light; eight unlocks a delivery, but briefly holding inside a bloom banks **all** carried Light at the current Radiance multiplier. Carrying more also boosts fire rate, while a hit spills half into the arena for recovery. Players can make a safe minimum delivery or extend a dangerous route for score. Delivery emits a defensive pulse and offers one of three upgrades, making arrival a combat release valve.

## Theme, name, and run scope

The working title **Void Vector** was rejected after a preliminary name search found existing games using it, including a Google Play listing. **Glimmerwing Express** communicates the design's two pillars: a luminous moth courier and deliveries. The haunted midnight garden, living ink, and glowing blooms give mechanics narrative roles without cutscenes or licensed assets. This search was not trademark clearance or proof of global uniqueness.

The target run is **2–4 minutes**, not a measured average. Three deliveries summon the boss after the accompanying upgrade choice; a 180-second fallback summons it even if deliveries are incomplete. The short structure favors eight run upgrades spanning firing, movement, pickup, and delivery over long-form content. Permanent progression and additional routes are outside the initial scope.

## Enemies and boss readability

The enemy set assigns each silhouette a distinct positional problem:

- **Smudge:** a direct pursuer that establishes baseline movement pressure.
- **Kite:** stops and shows a dashed aim line before charging, creating a telegraphed dodge.
- **Inkpot:** maintains range and fires a three-shot fan, discouraging stationary play.
- **Siphon:** seeks loose Light, consumes it, and grows, directly contesting the delivery economy.
- **The Hollow Lamp:** the boss uses radial barrages; below half health, the pattern intensifies and it summons Smudges.

Shape, movement, aim lines, and warning rings reinforce color cues. This small roster favors combinable, learnable behaviors over more numerous enemies.

## Mobile input and safe areas

MDN's Pointer Events guidance supports using one event model for touch, pen, and mouse. The touch joystick tracks a single `pointerId` and calls `setPointerCapture()` on `pointerdown`, so dragging continues when the finger leaves the original target. `pointerup`, `pointercancel`, and lost capture reset movement, preventing a stuck input. `touch-action: none` is scoped to the canvas and active controls; menu screens retain vertical panning rather than disabling browser gestures globally.

The layout uses `100dvh`, `viewport-fit=cover`, and `env(safe-area-inset-*)` values combined with minimum padding. HUD elements, the dynamic joystick, and Dash remain clear of notches, rounded corners, and home indicators. Keyboard controls provide a non-pointer alternative on desktop.

## Accessibility choices

Menus, HUD, settings, upgrades, and results use DOM elements rather than Canvas text. Native buttons, labels, named dialogs, and status messaging preserve semantics, although this is not a WCAG conformance claim. WCAG 2.2's 24-by-24-CSS-pixel AA target-size minimum informs a larger roughly 44-pixel design target for primary controls and an 88-pixel Dash button.

Reduced motion initializes from `prefers-reduced-motion` and has a manual setting. It suppresses screen shake, reduces particles, and minimizes decorative animation. Haptics can be switched off, and vibration never carries unique information. Left-handed controls swap the joystick and Dash positions. Assist mode explicitly marks the result and provides five hearts instead of three, slower enemies and hostile shots, and longer spawn intervals. These options address different needs without presenting the real-time Canvas gameplay as fully screen-reader equivalent.

## Canvas, audio, and lifecycle

MDN's Canvas optimization guidance informs several bounded-cost decisions. Device pixel ratio is capped at **2**, trading some high-DPI sharpness for lower fill cost. Simulation uses a fixed 60 Hz timestep with bounded frame delta and catch-up work, while rendering uses `requestAnimationFrame`. Caps include 42 regular enemies, 140 Light motes, and 180 particles (60 with reduced motion); hostile projectile creation is also bounded. Short lifetimes reclaim entities, an opaque Canvas avoids unnecessary compositing, and a procedural background tile is cached as a pattern. These are preventive budgets, not claims of a measured frame rate.

Visuals are procedural Canvas geometry or inline SVG, and sound uses Web Audio oscillators; there are no external art or audio downloads. Following MDN's autoplay guidance, the `AudioContext` is created or resumed from user actions such as starting, resuming, or enabling sound. Failure leaves gameplay functional and silent, with a persistent sound control available. Page Visibility and window blur pause play and clear input; explicit resume prevents hidden-tab deaths and simulation catch-ups.

## Astro and GitHub Pages architecture

Astro provides the static document shell, while the official Svelte integration mounts the game with `client:only="svelte"`. This client-only island is appropriate because Canvas, Web Audio, storage, and browser input are runtime concerns with no useful server-rendered gameplay. TypeScript keeps simulation logic separate from Svelte's DOM interface. The tradeoff is that JavaScript is required, so a `noscript` explanation is provided.

For the subpath deployment, Astro uses `site: 'https://shubhamtatvamasi.com'` and `base: '/glimmerwing'`. Although the host is a custom domain, the game is not at its root, so the base remains necessary. Internal asset URLs use `import.meta.env.BASE_URL` instead of root-relative paths. Static output aligns with GitHub Pages; Astro's official deployment guide and Action are the reference for CI deployment.

## Deferred features and tradeoffs

Multiplayer is deferred because synchronization, authority, latency, and abuse handling would change the architecture and overwhelm the short-run scope. A backend leaderboard is also deferred: client-side scores are editable, so a static site cannot offer a trustworthy global ranking. The local personal best is intentionally only a personal record. PWA installation and offline support are deferred because service-worker caching and update invalidation add stale-build and testing complexity; mobile-friendly browser play does not imply an offline promise.

## Sources

- [Epic Games — How Vampire Survivors built its own unlikely genre, the “survivor-like”](https://store.epicgames.com/news/vampire-survivors-built-genre-autoshooter-bullet-heaven?lang=en-US) — auto-fire, pickups, routing, and builds.
- [Google Play — Void Vector](https://play.google.com/store/apps/details?id=com.creativeconsult.voidvector) — evidence for rejecting the working name.
- [Astro — Svelte integration](https://docs.astro.build/en/guides/integrations-guide/svelte/) — Svelte rendering and client-side hydration.
- [Astro — Deploy to GitHub Pages](https://docs.astro.build/en/guides/deploy/github/) — static deployment, `site`, and `base` guidance.
- [MDN — Pointer Events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events) — unified input, pointer capture, cancellation, and `touch-action`.
- [MDN — CSS `env()`](https://developer.mozilla.org/en-US/docs/Web/CSS/env) — safe-area inset behavior and fallbacks.
- [MDN — Optimizing Canvas](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas) — DPR handling, cached rendering, opaque Canvas, and animation frames.
- [MDN — Web Audio API best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices) — user-gesture unlock and user control.
- [MDN — Page Visibility API](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API) — visibility events and background-work considerations.
- [W3C — WCAG 2.2, Target Size (Minimum)](https://www.w3.org/TR/WCAG22/#target-size-minimum) — the 24-by-24-CSS-pixel AA criterion and its exceptions.
