<script lang="ts">
  import { onMount } from 'svelte';
  import { GameEngine } from '../game/engine';
  import { Soundscape } from '../game/audio';
  import { formatTime } from '../game/math';
  import type { GamePhase, HudState, RunResult, SoundName, UpgradeDefinition, UpgradeId } from '../game/types';
  import Icon from './Icon.svelte';
  import MothLogo from './MothLogo.svelte';

  interface Settings {
    sound: boolean;
    haptics: boolean;
    reducedMotion: boolean;
    leftHanded: boolean;
    assist: boolean;
  }

  const SETTINGS_KEY = 'glimmerwing:settings:v1';
  const BEST_KEY = 'glimmerwing:best:v1';
  const defaultHud: HudState = {
    hp: 3,
    maxHp: 3,
    carried: 0,
    tier: 0,
    multiplier: 1,
    score: 0,
    deliveries: 0,
    dashCooldown: 0,
    dashCooldownMax: 1.8,
    elapsed: 0,
    kills: 0,
    deliveryCharge: 0,
    hasBoss: false,
    bossHp: 0,
    bossMaxHp: 0,
    objective: 'Collect 8 Light, then find the bloom',
    assist: false,
  };

  let canvas: HTMLCanvasElement;
  let engine: GameEngine;
  let audio: Soundscape;
  let phase: GamePhase = 'menu';
  let hud: HudState = defaultHud;
  let upgradeOptions: UpgradeDefinition[] = [];
  let result: RunResult | null = null;
  let bestScore = 0;
  let isNewBest = false;
  let isTouch = false;
  let showSettings = false;
  let notice = '';
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let settings: Settings = {
    sound: true,
    haptics: true,
    reducedMotion: false,
    leftHanded: false,
    assist: false,
  };

  let joystickPointer: number | null = null;
  let joystickActive = false;
  let joystickOrigin = { x: 0, y: 0 };
  let joystickKnob = { x: 0, y: 0 };
  let dashPressed = false;
  const keys = new Set<string>();

  $: cooldownPercent = hud.dashCooldownMax > 0 ? Math.min(100, (hud.dashCooldown / hud.dashCooldownMax) * 100) : 0;
  $: radianceProgress = Math.min(100, (hud.carried / 30) * 100);
  $: bossPercent = hud.bossMaxHp > 0 ? Math.max(0, (hud.bossHp / hud.bossMaxHp) * 100) : 0;

  onMount(() => {
    isTouch = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
    settings.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try {
      const saved = localStorage.getItem(SETTINGS_KEY);
      if (saved) settings = { ...settings, ...JSON.parse(saved) };
      bestScore = Number(localStorage.getItem(BEST_KEY)) || 0;
    } catch {
      // The game still works when storage is blocked.
    }

    audio = new Soundscape();
    audio.setEnabled(settings.sound);
    engine = new GameEngine(canvas, {
      onPhase: (nextPhase) => {
        phase = nextPhase;
        if (nextPhase !== 'playing') {
          resetJoystick();
          keys.clear();
        }
      },
      onHud: (nextHud) => (hud = nextHud),
      onUpgrades: (options) => (upgradeOptions = options),
      onResult: (runResult) => {
        result = runResult;
        isNewBest = runResult.score > bestScore;
        if (isNewBest) {
          bestScore = runResult.score;
          try {
            localStorage.setItem(BEST_KEY, String(bestScore));
          } catch {
            // Ignore storage restrictions.
          }
        }
      },
      onNotice: showNotice,
      onSound: handleSound,
    });
    engine.setReducedMotion(settings.reducedMotion);

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', autoPause);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      engine.destroy();
      audio.destroy();
      if (noticeTimer) clearTimeout(noticeTimer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', autoPause);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  });

  function showNotice(message: string): void {
    notice = message;
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (notice = ''), 3200);
  }

  function handleSound(sound: SoundName): void {
    audio?.play(sound);
    if (!settings.haptics || !('vibrate' in navigator)) return;
    const patterns: Partial<Record<SoundName, number | number[]>> = {
      hit: 45,
      dash: 12,
      deliver: [18, 35, 28],
      boss: [35, 45, 35],
      win: [20, 35, 20, 35, 50],
    };
    const pattern = patterns[sound];
    if (pattern) navigator.vibrate(pattern);
  }

  function startGame(): void {
    void audio?.unlock().catch(() => undefined);
    (document.activeElement as HTMLElement | null)?.blur();
    result = null;
    isNewBest = false;
    upgradeOptions = [];
    showSettings = false;
    engine.start({ assist: settings.assist, reducedMotion: settings.reducedMotion });
    showNotice(isTouch ? 'Drag to fly · Tap DASH to phase through danger' : 'WASD / arrows to fly · Space to dash');
  }

  function returnToMenu(): void {
    showSettings = false;
    result = null;
    engine.returnToMenu();
  }

  function togglePause(): void {
    if (phase === 'playing') engine.pause();
    else if (phase === 'paused' && !showSettings) {
      void audio?.unlock().catch(() => undefined);
      engine.resume();
    }
  }

  function chooseUpgrade(id: UpgradeId): void {
    engine.chooseUpgrade(id);
    upgradeOptions = [];
  }

  function updateSetting(key: keyof Settings, value: boolean): void {
    settings = { ...settings, [key]: value };
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage restrictions.
    }
    if (key === 'sound') {
      audio.setEnabled(value);
      if (value) void audio.unlock().catch(() => undefined);
    }
    if (key === 'reducedMotion') engine?.setReducedMotion(value);
  }

  function openSettings(): void {
    if (phase === 'playing') engine.pause();
    showSettings = true;
  }

  function autoPause(): void {
    if (phase === 'playing') engine.pause();
  }

  function handleVisibility(): void {
    if (document.hidden) autoPause();
  }

  function handleKeyDown(event: KeyboardEvent): void {
    const key = event.key.toLowerCase();
    if (event.target instanceof HTMLButtonElement && (key === 'enter' || key === ' ')) return;
    const gameKeys = ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '];
    if (phase === 'playing' && gameKeys.includes(key)) event.preventDefault();

    if (key === 'escape' || key === 'p') {
      event.preventDefault();
      if (showSettings) showSettings = false;
      else togglePause();
      return;
    }
    if (key === 'm') {
      updateSetting('sound', !settings.sound);
      return;
    }
    if (key === ' ' && phase === 'playing' && !event.repeat) {
      engine.dash();
      return;
    }
    if (key === 'enter' && phase === 'menu' && !showSettings) {
      startGame();
      return;
    }
    if (key === 'r' && (phase === 'gameover' || phase === 'victory')) {
      startGame();
      return;
    }
    keys.add(key);
    updateKeyboardMove();
  }

  function handleKeyUp(event: KeyboardEvent): void {
    keys.delete(event.key.toLowerCase());
    updateKeyboardMove();
  }

  function updateKeyboardMove(): void {
    if (!engine || phase !== 'playing') return;
    const x = Number(keys.has('d') || keys.has('arrowright')) - Number(keys.has('a') || keys.has('arrowleft'));
    const y = Number(keys.has('s') || keys.has('arrowdown')) - Number(keys.has('w') || keys.has('arrowup'));
    engine.setMove(x, y);
  }

  function startJoystick(event: PointerEvent): void {
    if (phase !== 'playing' || joystickPointer !== null) return;
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    joystickPointer = event.pointerId;
    joystickOrigin = { x: event.clientX, y: event.clientY };
    joystickKnob = { ...joystickOrigin };
    joystickActive = true;
  }

  function moveJoystick(event: PointerEvent): void {
    if (event.pointerId !== joystickPointer) return;
    event.preventDefault();
    const dx = event.clientX - joystickOrigin.x;
    const dy = event.clientY - joystickOrigin.y;
    const distance = Math.hypot(dx, dy);
    const radius = 48;
    const scale = distance > radius ? radius / distance : 1;
    joystickKnob = { x: joystickOrigin.x + dx * scale, y: joystickOrigin.y + dy * scale };
    engine.setMove(dx / radius, dy / radius);
  }

  function endJoystick(event: PointerEvent): void {
    if (event.pointerId !== joystickPointer) return;
    resetJoystick();
  }

  function resetJoystick(): void {
    joystickPointer = null;
    joystickActive = false;
    engine?.setMove(0, 0);
  }

  function handleDash(event: PointerEvent): void {
    event.preventDefault();
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    dashPressed = true;
    engine.dash();
    setTimeout(() => (dashPressed = false), 140);
  }
</script>

<div
  class="game-shell"
  class:left-handed={settings.leftHanded}
  class:reduced-motion={settings.reducedMotion}
  data-phase={phase}
>
  <canvas
    bind:this={canvas}
    aria-label="Glimmerwing Express game arena. Fly a moth, gather Light, avoid living ink, and deliver Light to glowing blooms."
    oncontextmenu={(event) => event.preventDefault()}
  >
    Glimmerwing Express requires a browser with Canvas support.
  </canvas>

  {#if phase !== 'menu'}
    <div class="game-hud" aria-label="Game status">
      <div class="hud-top">
        <div class="hud-cluster hud-left">
          <div class="hud-brand"><MothLogo className="mini-moth" /><span>GLIMMERWING</span></div>
          <div class="hearts" aria-label={`${hud.hp} of ${hud.maxHp} health`}>
            {#each Array(hud.maxHp) as _, index}
              <span class:empty={index >= hud.hp}>♥</span>
            {/each}
          </div>
        </div>

        <div class="score-block">
          <span>SCORE</span>
          <strong>{hud.score.toLocaleString()}</strong>
          <small>{formatTime(hud.elapsed)}</small>
        </div>

        <div class="hud-cluster hud-right">
          <button class="icon-button" aria-label={settings.sound ? 'Mute sound' : 'Enable sound'} aria-pressed={settings.sound} onclick={() => updateSetting('sound', !settings.sound)}>
            <Icon name={settings.sound ? 'sound' : 'mute'} />
          </button>
          {#if phase === 'playing' || phase === 'paused'}
            <button class="icon-button" aria-label={phase === 'paused' ? 'Resume game' : 'Pause game'} onclick={togglePause}>
              <Icon name={phase === 'paused' ? 'play' : 'pause'} />
            </button>
          {/if}
        </div>
      </div>

      <div class="route-status">
        <div class="route-label"><span>DELIVERIES</span><strong>{hud.deliveries}<i>/3</i></strong></div>
        <div class="route-stamps" aria-hidden="true">
          {#each Array(3) as _, index}<span class:stamped={index < hud.deliveries}>✦</span>{/each}
        </div>
        <div class="light-status">
          <div><span>LIGHT</span><strong>{hud.carried}</strong></div>
          <div class="light-meter"><span style={`width: ${radianceProgress}%`}></span></div>
          <small>RADIANCE <b>{hud.multiplier}×</b></small>
        </div>
      </div>

      {#if hud.hasBoss}
        <div class="boss-bar">
          <div><span>THE HOLLOW LAMP</span><small>{Math.ceil(hud.bossHp)} HP</small></div>
          <div class="boss-track"><span style={`width: ${bossPercent}%`}></span></div>
        </div>
      {/if}

      <div class="objective" class:charging={hud.deliveryCharge > 0}>
        {#if hud.deliveryCharge > 0}
          <span class="objective-progress" style={`width: ${hud.deliveryCharge * 100}%`}></span>
        {/if}
        <span class="objective-dot"></span>{hud.objective}
      </div>
    </div>
  {/if}

  {#if phase === 'playing' && isTouch}
    <div class="touch-controls">
      <button
        type="button"
        class="joystick-zone"
        aria-label="Movement joystick. Drag in any direction to fly."
        onpointerdown={startJoystick}
        onpointermove={moveJoystick}
        onpointerup={endJoystick}
        onpointercancel={endJoystick}
        onlostpointercapture={endJoystick}
      >
        {#if !joystickActive}<span class="joystick-idle"><i></i><small>DRAG TO FLY</small></span>{/if}
      </button>
      {#if joystickActive}
        <div class="joystick-base" style={`left: ${joystickOrigin.x}px; top: ${joystickOrigin.y}px`} aria-hidden="true">
          <span style={`left: ${joystickKnob.x - joystickOrigin.x}px; top: ${joystickKnob.y - joystickOrigin.y}px`}></span>
        </div>
      {/if}
      <button
        type="button"
        class="dash-button"
        class:pressed={dashPressed}
        style={`--cooldown: ${cooldownPercent}%`}
        disabled={hud.dashCooldown > 0}
        aria-label={hud.dashCooldown > 0 ? `Dash recharging, ${hud.dashCooldown.toFixed(1)} seconds` : 'Dash'}
        onpointerdown={handleDash}
      >
        <span class="dash-fill"></span>
        <Icon name="dash" size={27} />
        <strong>{hud.dashCooldown > 0 ? hud.dashCooldown.toFixed(1) : 'DASH'}</strong>
      </button>
    </div>
  {:else if phase === 'playing'}
    <div class="desktop-controls" aria-hidden="true"><span><kbd>WASD</kbd> FLY</span><span><kbd>SPACE</kbd> DASH</span><span><kbd>P</kbd> PAUSE</span></div>
  {/if}

  {#if notice && phase === 'playing'}
    <div class="toast" role="status">{notice}</div>
  {/if}

  {#if phase === 'menu'}
    <div class="screen menu-screen" aria-labelledby="game-title">
      <div class="menu-content">
        <div class="eyebrow"><span></span> THE NIGHT ROUTE IS OPEN <span></span></div>
        <MothLogo className="hero-moth" />
        <h1 id="game-title"><span>GLIMMERWING</span><em>EXPRESS</em></h1>
        <p class="tagline">A tiny courier. A haunted garden.<br /><strong>Deliver the last light.</strong></p>

        <div class="menu-actions">
          <button class="primary-button" onclick={startGame}>BEGIN ROUTE <Icon name="arrow" /></button>
          <button class="secondary-button" onclick={openSettings}><Icon name="settings" /> SETTINGS</button>
        </div>

        {#if bestScore > 0}
          <div class="best-chip"><span>PERSONAL BEST</span><strong>{bestScore.toLocaleString()}</strong></div>
        {/if}

        <div class="how-to">
          <div><span class="step-number">01</span><p><strong>Fly & fight</strong><small>Move to aim. Pollen fires itself.</small></p></div>
          <div><span class="step-number">02</span><p><strong>Risk the glow</strong><small>Carry more Light for a bigger multiplier.</small></p></div>
          <div><span class="step-number">03</span><p><strong>Make the delivery</strong><small>Bank 8+ Light at each bloom. Three summons the boss.</small></p></div>
        </div>
        <p class="menu-footnote">FREE TO PLAY · NO ADS · TOUCH + KEYBOARD</p>
      </div>
    </div>
  {/if}

  {#if phase === 'paused' && !showSettings}
    <div class="screen modal-screen" role="dialog" aria-modal="true" aria-labelledby="pause-title">
      <div class="modal-card pause-card">
        <div class="eyebrow">ROUTE ON HOLD</div>
        <h2 id="pause-title">Catch your breath.</h2>
        <p>The ink can wait. Your current run is safe.</p>
        <button class="primary-button" onclick={togglePause}><Icon name="play" /> RESUME ROUTE</button>
        <div class="button-row">
          <button class="secondary-button" onclick={openSettings}><Icon name="settings" /> SETTINGS</button>
          <button class="secondary-button" onclick={returnToMenu}>END RUN</button>
        </div>
        <div class="pause-stats"><span>SCORE <strong>{hud.score.toLocaleString()}</strong></span><span>DELIVERIES <strong>{hud.deliveries}/3</strong></span><span>TIME <strong>{formatTime(hud.elapsed)}</strong></span></div>
      </div>
    </div>
  {/if}

  {#if phase === 'upgrade'}
    <div class="screen modal-screen upgrade-screen" role="dialog" aria-modal="true" aria-labelledby="upgrade-title">
      <div class="upgrade-content">
        <div class="delivery-seal">✦</div>
        <div class="eyebrow">DELIVERY {hud.deliveries} OF 3 COMPLETE</div>
        <h2 id="upgrade-title">Choose your wings.</h2>
        <p>One upgrade. Every choice changes this run.</p>
        <div class="upgrade-grid">
          {#each upgradeOptions as option (option.id)}
            <button class="upgrade-card" onclick={() => chooseUpgrade(option.id)}>
              <span class="upgrade-glyph">{option.glyph}</span>
              <span class="upgrade-name">{option.name}</span>
              <strong>{option.description}</strong>
              <small>{option.detail}</small>
              <span class="upgrade-pick">CHOOSE <Icon name="arrow" size={16} /></span>
            </button>
          {/each}
        </div>
        {#if hud.deliveries >= 3}<p class="boss-warning">Something ancient is waiting beyond this bloom…</p>{/if}
      </div>
    </div>
  {/if}

  {#if (phase === 'gameover' || phase === 'victory') && result}
    <div class="screen modal-screen" role="dialog" aria-modal="true" aria-labelledby="result-title">
      <div class="modal-card result-card" class:won={phase === 'victory'}>
        <MothLogo className="result-moth" />
        <div class="eyebrow">{phase === 'victory' ? 'ROUTE COMPLETE' : 'SIGNAL LOST'}</div>
        <h2 id="result-title">{phase === 'victory' ? 'The garden glows again.' : 'The light goes on.'}</h2>
        <p>{phase === 'victory' ? 'The Hollow Lamp is dark. Your deliveries made it home.' : 'Even the smallest courier can try another route.'}</p>
        {#if isNewBest}<div class="new-best">✦ NEW PERSONAL BEST ✦</div>{/if}
        <div class="final-score"><span>FINAL SCORE</span><strong>{result.score.toLocaleString()}</strong><small>BEST {bestScore.toLocaleString()}</small></div>
        <div class="result-stats">
          <div><strong>{formatTime(result.elapsed)}</strong><span>FLIGHT TIME</span></div>
          <div><strong>{result.deliveries}/3</strong><span>DELIVERIES</span></div>
          <div><strong>{result.kills}</strong><span>INK CLEARED</span></div>
        </div>
        {#if result.assist}<div class="assist-note">ASSIST MODE · {result.assist ? 'ON' : 'OFF'}</div>{/if}
        <button class="primary-button" onclick={startGame}>FLY AGAIN <Icon name="arrow" /></button>
        <button class="text-button" onclick={returnToMenu}>BACK TO TITLE</button>
        <small class="shortcut">Press R to retry</small>
      </div>
    </div>
  {/if}

  {#if showSettings}
    <div class="screen modal-screen settings-screen" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div class="modal-card settings-card">
        <button class="icon-button close-button" aria-label="Close settings" onclick={() => (showSettings = false)}><Icon name="close" /></button>
        <div class="eyebrow">MAKE IT YOUR FLIGHT</div>
        <h2 id="settings-title">Settings</h2>
        <div class="settings-list">
          <label class="setting-row">
            <span><strong>Sound</strong><small>Procedural pollen, pulses & warnings</small></span>
            <input type="checkbox" checked={settings.sound} onchange={(event) => updateSetting('sound', event.currentTarget.checked)} /><span class="switch"></span>
          </label>
          <label class="setting-row">
            <span><strong>Haptics</strong><small>Vibration on supported devices</small></span>
            <input type="checkbox" checked={settings.haptics} onchange={(event) => updateSetting('haptics', event.currentTarget.checked)} /><span class="switch"></span>
          </label>
          <label class="setting-row">
            <span><strong>Reduced motion</strong><small>Fewer particles and no screen shake</small></span>
            <input type="checkbox" checked={settings.reducedMotion} onchange={(event) => updateSetting('reducedMotion', event.currentTarget.checked)} /><span class="switch"></span>
          </label>
          <label class="setting-row">
            <span><strong>Left-handed controls</strong><small>Swap the joystick and dash positions</small></span>
            <input type="checkbox" checked={settings.leftHanded} onchange={(event) => updateSetting('leftHanded', event.currentTarget.checked)} /><span class="switch"></span>
          </label>
          <label class="setting-row">
            <span><strong>Assist mode</strong><small>Five hearts and slower enemies · next run</small></span>
            <input type="checkbox" checked={settings.assist} onchange={(event) => updateSetting('assist', event.currentTarget.checked)} /><span class="switch"></span>
          </label>
        </div>
        <div class="controls-guide">
          <strong>CONTROLS</strong>
          <p><span>Touch</span> Drag to fly · Tap Dash</p>
          <p><span>Keyboard</span> WASD / arrows · Space · P</p>
          <p><span>Quick keys</span> M mute · R retry</p>
        </div>
        <button class="primary-button" onclick={() => (showSettings = false)}>DONE <Icon name="arrow" /></button>
      </div>
    </div>
  {/if}
</div>

<style>
  .game-shell {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100dvh;
    overflow: hidden;
    isolation: isolate;
    color: var(--cream);
    background: var(--ink);
  }

  canvas {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
  }

  button { color: inherit; }
  button:disabled { cursor: default; }

  .game-hud {
    position: absolute;
    z-index: 8;
    inset: 0;
    padding: max(16px, env(safe-area-inset-top)) max(18px, env(safe-area-inset-right)) max(16px, env(safe-area-inset-bottom)) max(18px, env(safe-area-inset-left));
    pointer-events: none;
  }

  .hud-top { display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 16px; }
  .hud-cluster { display: flex; align-items: center; gap: 10px; }
  .hud-right { justify-content: flex-end; pointer-events: auto; }
  .hud-left { flex-wrap: wrap; }
  .hud-brand { display: flex; align-items: center; gap: 7px; color: var(--mint); font-size: 10px; font-weight: 750; letter-spacing: .15em; }
  :global(.mini-moth) { width: 28px; height: 28px; }
  .hearts { display: flex; gap: 5px; font-size: 19px; color: var(--pink); filter: drop-shadow(0 0 7px rgba(255, 100, 157, .25)); }
  .hearts .empty { color: rgba(191, 213, 201, .2); filter: none; }

  .score-block { display: flex; flex-direction: column; align-items: center; line-height: 1; }
  .score-block > span, .route-label span, .light-status span { color: var(--muted); font-size: 9px; font-weight: 700; letter-spacing: .18em; }
  .score-block strong { margin-top: 5px; font-size: clamp(25px, 3vw, 36px); font-variant-numeric: tabular-nums; letter-spacing: -.04em; }
  .score-block small { margin-top: 6px; color: var(--mint); font-size: 11px; font-variant-numeric: tabular-nums; letter-spacing: .1em; }

  .icon-button {
    display: inline-grid;
    place-items: center;
    width: 44px;
    height: 44px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 50%;
    color: var(--mint);
    background: rgba(7, 22, 18, .72);
    backdrop-filter: blur(8px);
    cursor: pointer;
    transition: border-color .2s, background .2s, transform .2s;
  }
  .icon-button:hover { border-color: var(--mint); background: rgba(26, 55, 44, .85); transform: translateY(-1px); }

  .route-status { position: absolute; top: max(86px, calc(env(safe-area-inset-top) + 72px)); left: max(18px, env(safe-area-inset-left)); display: flex; flex-direction: column; gap: 10px; }
  .route-label { display: flex; align-items: baseline; gap: 10px; }
  .route-label strong { font-size: 20px; }
  .route-label i { color: var(--muted); font-size: 12px; font-style: normal; }
  .route-stamps { display: flex; gap: 6px; }
  .route-stamps span { display: grid; place-items: center; width: 25px; height: 25px; border: 1px dashed rgba(185, 231, 203, .28); border-radius: 50%; color: transparent; font-size: 11px; transform: rotate(-8deg); }
  .route-stamps .stamped { border: 1px solid var(--gold); color: var(--gold); background: rgba(255, 233, 154, .09); }
  .light-status { width: 132px; margin-top: 4px; }
  .light-status > div:first-child { display: flex; align-items: baseline; justify-content: space-between; }
  .light-status strong { color: var(--gold); font-size: 23px; line-height: 1; }
  .light-meter { height: 4px; margin: 7px 0; overflow: hidden; background: rgba(219, 239, 222, .13); }
  .light-meter span { display: block; height: 100%; background: linear-gradient(90deg, var(--mint), var(--gold), var(--pink)); transition: width .2s; }
  .light-status small { color: var(--muted); font-size: 8px; letter-spacing: .12em; }
  .light-status b { color: var(--gold); font-size: 10px; }

  .boss-bar { position: absolute; top: max(102px, calc(env(safe-area-inset-top) + 88px)); left: 50%; width: min(420px, 46vw); transform: translateX(-50%); }
  .boss-bar > div:first-child { display: flex; justify-content: space-between; margin-bottom: 7px; color: #ffacc8; font-size: 10px; font-weight: 750; letter-spacing: .15em; }
  .boss-bar small { font-size: 9px; letter-spacing: .04em; }
  .boss-track { height: 7px; padding: 2px; border: 1px solid rgba(255, 122, 169, .35); background: rgba(16, 5, 17, .6); }
  .boss-track span { display: block; height: 100%; background: linear-gradient(90deg, #a83471, #ff7aa9); transition: width .1s linear; }

  .objective { position: absolute; left: 50%; bottom: max(25px, calc(env(safe-area-inset-bottom) + 14px)); display: flex; align-items: center; gap: 8px; max-width: calc(100vw - 32px); padding: 10px 16px; overflow: hidden; transform: translateX(-50%); border: 1px solid var(--line); border-radius: 30px; color: #d7e9de; background: rgba(7, 22, 18, .76); backdrop-filter: blur(8px); font-size: 11px; font-weight: 600; letter-spacing: .02em; white-space: nowrap; }
  .objective-dot { z-index: 1; flex: 0 0 auto; width: 6px; height: 6px; border-radius: 50%; background: var(--gold); box-shadow: 0 0 10px var(--gold); }
  .objective > span:last-child, .objective { isolation: isolate; }
  .objective-progress { position: absolute; z-index: -1; inset: 0 auto 0 0; background: rgba(255, 233, 154, .13); }

  .desktop-controls { position: absolute; z-index: 7; right: max(20px, env(safe-area-inset-right)); bottom: max(25px, calc(env(safe-area-inset-bottom) + 14px)); display: flex; gap: 16px; color: var(--muted); font-size: 9px; letter-spacing: .1em; pointer-events: none; }
  .desktop-controls span { display: flex; align-items: center; gap: 5px; }
  kbd { padding: 4px 6px; border: 1px solid var(--line); border-radius: 3px; color: #dbe9df; background: rgba(9, 25, 21, .7); font: 9px inherit; }

  .toast { position: absolute; z-index: 15; top: 24%; left: 50%; width: max-content; max-width: calc(100vw - 36px); padding: 10px 17px; transform: translateX(-50%); border: 1px solid rgba(255, 233, 154, .25); border-radius: 3px; color: var(--gold); background: rgba(7, 22, 18, .88); box-shadow: 0 12px 40px rgba(0, 0, 0, .2); font-size: 11px; font-weight: 650; text-align: center; letter-spacing: .03em; animation: toast-in .25s ease-out; pointer-events: none; }
  @keyframes toast-in { from { opacity: 0; transform: translate(-50%, -8px); } }

  .screen { position: absolute; z-index: 20; inset: 0; display: flex; overflow-x: hidden; overflow-y: auto; padding: max(24px, env(safe-area-inset-top)) max(20px, env(safe-area-inset-right)) max(24px, env(safe-area-inset-bottom)) max(20px, env(safe-area-inset-left)); touch-action: pan-y; }
  .menu-screen { justify-content: center; text-align: center; background: radial-gradient(circle at 50% 42%, rgba(8, 28, 23, .16), rgba(3, 12, 10, .72) 80%); }
  .menu-content { width: min(780px, 100%); margin: auto; }
  .eyebrow { display: flex; align-items: center; justify-content: center; gap: 12px; color: var(--mint); font-size: 9px; font-weight: 700; letter-spacing: .24em; }
  .eyebrow > span { width: 28px; height: 1px; background: currentColor; opacity: .5; }
  :global(.hero-moth) { width: 112px; height: 112px; margin: 18px auto -6px; color: #88d9bd; filter: drop-shadow(0 0 28px rgba(156, 244, 197, .16)); animation: hover 4s ease-in-out infinite; }
  @keyframes hover { 50% { transform: translateY(-7px) rotate(2deg); } }
  h1 { margin: 0; line-height: .8; }
  h1 > span { display: block; color: var(--cream); font-size: clamp(42px, 7.2vw, 88px); font-weight: 780; letter-spacing: -.065em; text-shadow: 0 3px 30px rgba(228, 255, 228, .08); }
  h1 > em { display: inline-block; margin-top: 16px; padding: 7px 15px 6px; transform: rotate(-2deg); color: var(--ink); background: var(--gold); font-size: clamp(15px, 2vw, 24px); font-style: normal; font-weight: 800; letter-spacing: .42em; line-height: 1; }
  .tagline { margin: 23px 0 20px; color: #a9bdb1; font-size: clamp(13px, 1.8vw, 17px); line-height: 1.55; }
  .tagline strong { color: #e4eddf; font-weight: 550; }

  .menu-actions { display: flex; align-items: center; justify-content: center; gap: 10px; }
  .primary-button, .secondary-button, .text-button { border: 0; cursor: pointer; }
  .primary-button { display: inline-flex; align-items: center; justify-content: center; gap: 12px; min-height: 52px; padding: 0 24px; border: 1px solid var(--gold); border-radius: 2px; color: #142017 !important; background: var(--gold); box-shadow: 0 7px 25px rgba(255, 224, 130, .08); font-size: 11px; font-weight: 800; letter-spacing: .14em; transition: transform .18s, box-shadow .18s, background .18s; }
  .primary-button:hover { transform: translateY(-2px); background: #fff2bd; box-shadow: 0 10px 30px rgba(255, 224, 130, .16); }
  .primary-button:active { transform: translateY(1px); }
  .secondary-button { display: inline-flex; align-items: center; justify-content: center; gap: 9px; min-height: 52px; padding: 0 19px; border: 1px solid var(--line); border-radius: 2px; color: #c1d3c7; background: rgba(11, 28, 23, .64); font-size: 10px; font-weight: 700; letter-spacing: .12em; transition: border-color .18s, background .18s; }
  .secondary-button:hover { border-color: var(--mint); background: rgba(27, 54, 43, .75); }
  .best-chip { display: inline-flex; align-items: center; gap: 10px; margin-top: 15px; color: var(--muted); font-size: 8px; letter-spacing: .16em; }
  .best-chip strong { color: var(--gold); font-size: 12px; letter-spacing: .04em; }

  .how-to { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1px; max-width: 720px; margin: 26px auto 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); background: var(--line); }
  .how-to > div { display: flex; align-items: flex-start; gap: 12px; padding: 18px 17px; text-align: left; background: rgba(6, 20, 16, .82); }
  .step-number { padding-top: 2px; color: var(--gold); font: 9px ui-monospace, monospace; }
  .how-to p { margin: 0; }
  .how-to strong { display: block; margin-bottom: 5px; color: #dbe8df; font-size: 11px; font-weight: 650; }
  .how-to small { display: block; color: #829b8e; font-size: 10px; line-height: 1.45; }
  .menu-footnote { margin: 15px 0 0; color: #5f796b; font-size: 8px; font-weight: 600; letter-spacing: .17em; }

  .modal-screen { align-items: center; justify-content: center; background: rgba(2, 10, 8, .68); backdrop-filter: blur(9px); }
  .modal-card { position: relative; width: min(460px, 100%); margin: auto; padding: 35px; border: 1px solid var(--line); border-radius: 4px; background: linear-gradient(145deg, rgba(15, 37, 30, .98), rgba(6, 20, 17, .98)); box-shadow: 0 30px 100px rgba(0, 0, 0, .45); text-align: center; }
  .modal-card::before { position: absolute; top: 7px; right: 7px; bottom: 7px; left: 7px; border: 1px solid rgba(185, 231, 203, .06); content: ''; pointer-events: none; }
  h2 { margin: 12px 0 9px; color: var(--cream); font-size: clamp(28px, 5vw, 38px); font-weight: 680; letter-spacing: -.045em; line-height: 1.08; }
  .modal-card > p, .upgrade-content > p { margin: 0 0 24px; color: var(--muted); font-size: 13px; line-height: 1.5; }
  .modal-card > .primary-button { width: 100%; position: relative; }
  .button-row { display: grid; grid-template-columns: 1fr 1fr; gap: 9px; margin-top: 9px; }
  .pause-stats { display: flex; justify-content: space-between; gap: 10px; margin-top: 24px; padding-top: 18px; border-top: 1px solid var(--line); color: var(--muted); font-size: 8px; letter-spacing: .1em; }
  .pause-stats strong { display: block; margin-top: 5px; color: var(--cream); font-size: 13px; letter-spacing: 0; }

  .upgrade-content { width: min(960px, 100%); margin: auto; text-align: center; }
  .delivery-seal { display: grid; place-items: center; width: 47px; height: 47px; margin: 0 auto 14px; transform: rotate(-6deg); border: 1px solid var(--gold); border-radius: 50%; color: var(--gold); background: rgba(255, 233, 154, .07); font-size: 19px; }
  .upgrade-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 13px; }
  .upgrade-card { position: relative; display: flex; flex-direction: column; align-items: flex-start; min-height: 275px; padding: 25px; overflow: hidden; border: 1px solid var(--line); border-radius: 3px; color: var(--cream); background: linear-gradient(150deg, rgba(17, 42, 34, .98), rgba(7, 22, 18, .98)); text-align: left; cursor: pointer; transition: transform .2s, border-color .2s, background .2s; }
  .upgrade-card::after { position: absolute; right: -45px; bottom: -55px; width: 140px; height: 140px; border: 1px solid rgba(154, 228, 201, .08); border-radius: 50%; content: ''; }
  .upgrade-card:hover, .upgrade-card:focus-visible { z-index: 1; transform: translateY(-5px); border-color: var(--gold); background: linear-gradient(150deg, rgba(29, 56, 42, .99), rgba(10, 27, 21, .99)); }
  .upgrade-glyph { display: grid; place-items: center; width: 47px; height: 47px; margin-bottom: 22px; border: 1px solid rgba(255, 233, 154, .3); border-radius: 50%; color: var(--gold); background: rgba(255, 233, 154, .05); font-size: 25px; }
  .upgrade-name { margin-bottom: 9px; color: var(--mint); font-size: 10px; font-weight: 700; letter-spacing: .15em; text-transform: uppercase; }
  .upgrade-card > strong { max-width: 210px; font-size: 21px; font-weight: 580; line-height: 1.22; letter-spacing: -.025em; }
  .upgrade-card > small { margin-top: 10px; color: var(--muted); font-size: 11px; }
  .upgrade-pick { display: flex; align-items: center; gap: 7px; margin-top: auto; padding-top: 23px; color: var(--gold); font-size: 9px; font-weight: 750; letter-spacing: .15em; }
  .upgrade-content .boss-warning { margin: 20px 0 0; color: #f6a3bd; font-size: 11px; letter-spacing: .06em; }

  :global(.result-moth) { width: 67px; height: 67px; margin-bottom: 12px; color: #789e8c; }
  .result-card.won :global(.result-moth) { color: var(--mint); filter: drop-shadow(0 0 20px rgba(154, 228, 201, .2)); }
  .result-card > p { margin-bottom: 17px; }
  .new-best { margin: 12px 0 -2px; color: var(--gold); font-size: 9px; font-weight: 750; letter-spacing: .16em; }
  .final-score { display: flex; flex-direction: column; margin: 19px 0; }
  .final-score > span { color: var(--muted); font-size: 9px; font-weight: 700; letter-spacing: .18em; }
  .final-score > strong { margin: 4px 0; color: var(--gold); font-size: 50px; line-height: 1; letter-spacing: -.05em; }
  .final-score > small { color: var(--muted); font-size: 9px; letter-spacing: .12em; }
  .result-stats { display: grid; grid-template-columns: repeat(3, 1fr); margin-bottom: 20px; padding: 17px 0; border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
  .result-stats > div + div { border-left: 1px solid var(--line); }
  .result-stats strong { display: block; font-size: 19px; }
  .result-stats span { display: block; margin-top: 4px; color: var(--muted); font-size: 7px; letter-spacing: .12em; }
  .assist-note { margin: -8px 0 16px; color: var(--mint); font-size: 8px; letter-spacing: .14em; }
  .text-button { margin-top: 13px; padding: 7px; color: var(--muted); background: none; font-size: 9px; font-weight: 700; letter-spacing: .14em; }
  .text-button:hover { color: var(--cream); }
  .shortcut { display: block; margin-top: 6px; color: #597466; font-size: 8px; }

  .settings-card { width: min(510px, 100%); text-align: left; }
  .settings-card .eyebrow { justify-content: flex-start; }
  .settings-card h2 { margin-bottom: 22px; }
  .close-button { position: absolute; z-index: 1; top: 18px; right: 18px; }
  .settings-list { border-top: 1px solid var(--line); }
  .setting-row { position: relative; display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 64px; border-bottom: 1px solid var(--line); cursor: pointer; }
  .setting-row > span:first-child { display: flex; flex-direction: column; gap: 3px; }
  .setting-row strong { color: #dbe8df; font-size: 12px; font-weight: 600; }
  .setting-row small { color: var(--muted); font-size: 10px; }
  .setting-row input { position: absolute; right: 0; width: 42px; height: 30px; opacity: 0; cursor: pointer; }
  .switch { position: relative; flex: 0 0 auto; width: 40px; height: 22px; pointer-events: none; border: 1px solid #486254; border-radius: 20px; background: #172a22; transition: background .2s, border-color .2s; }
  .switch::after { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: #80988a; content: ''; transition: transform .2s, background .2s; }
  .setting-row input:checked + .switch { border-color: var(--mint); background: #285c48; }
  .setting-row input:checked + .switch::after { transform: translateX(18px); background: #e6f6d8; }
  .controls-guide { margin: 20px 0; padding: 14px 16px; background: rgba(3, 14, 11, .45); }
  .controls-guide > strong { color: var(--gold); font-size: 8px; letter-spacing: .15em; }
  .controls-guide p { display: flex; gap: 12px; margin: 8px 0 0; color: #a5b9ac; font-size: 10px; }
  .controls-guide p span { min-width: 62px; color: #637f6f; }

  .touch-controls { position: absolute; z-index: 12; inset: 0; pointer-events: none; }
  .joystick-zone { position: absolute; bottom: 0; left: 0; width: 52%; height: 45%; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; touch-action: none; pointer-events: auto; }
  .left-handed .joystick-zone { right: 0; left: auto; }
  .joystick-idle { position: absolute; bottom: max(48px, calc(env(safe-area-inset-bottom) + 32px)); left: max(32px, calc(env(safe-area-inset-left) + 20px)); display: grid; place-items: center; width: 102px; height: 102px; border: 1px solid rgba(180, 227, 202, .18); border-radius: 50%; background: rgba(11, 32, 25, .17); }
  .left-handed .joystick-idle { right: max(32px, calc(env(safe-area-inset-right) + 20px)); left: auto; }
  .joystick-idle i { width: 39px; height: 39px; border: 1px solid rgba(198, 239, 217, .3); border-radius: 50%; background: rgba(150, 222, 190, .08); }
  .joystick-idle small { position: absolute; bottom: -21px; width: 100px; color: rgba(169, 202, 183, .48); font-size: 7px; font-weight: 700; letter-spacing: .14em; }
  .joystick-base { position: fixed; width: 104px; height: 104px; transform: translate(-50%, -50%); border: 1px solid rgba(190, 237, 212, .4); border-radius: 50%; background: rgba(22, 57, 43, .25); box-shadow: inset 0 0 25px rgba(154, 228, 201, .05); pointer-events: none; }
  .joystick-base > span { position: absolute; top: 0; left: 0; width: 44px; height: 44px; margin: -22px; transform: translate(52px, 52px); border: 1px solid rgba(220, 255, 234, .65); border-radius: 50%; background: rgba(154, 228, 201, .32); }
  .dash-button { position: absolute; right: max(32px, calc(env(safe-area-inset-right) + 20px)); bottom: max(51px, calc(env(safe-area-inset-bottom) + 35px)); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; width: 88px; height: 88px; padding: 0; overflow: hidden; border: 1px solid rgba(255, 233, 154, .5); border-radius: 50%; color: var(--gold); background: rgba(49, 48, 25, .38); box-shadow: 0 0 0 8px rgba(255, 233, 154, .025); touch-action: none; pointer-events: auto; }
  .left-handed .dash-button { right: auto; left: max(32px, calc(env(safe-area-inset-left) + 20px)); }
  .dash-button:disabled { color: #91a297; border-color: rgba(164, 192, 175, .2); background: rgba(20, 35, 29, .35); }
  .dash-button.pressed { transform: scale(.92); background: rgba(255, 233, 154, .23); }
  .dash-button strong { z-index: 1; font-size: 8px; letter-spacing: .1em; }
  .dash-button :global(svg) { z-index: 1; }
  .dash-fill { position: absolute; right: 0; bottom: 0; left: 0; height: var(--cooldown); background: rgba(3, 12, 10, .55); transition: height .1s linear; }

  @media (pointer: coarse), (max-width: 760px) {
    .hud-brand span { display: none; }
    .hud-left { gap: 4px; }
    .hearts { font-size: 16px; }
    .hud-top { gap: 8px; }
    .icon-button { width: 42px; height: 42px; }
    .route-status { top: max(77px, calc(env(safe-area-inset-top) + 65px)); }
    .boss-bar { top: max(91px, calc(env(safe-area-inset-top) + 77px)); width: min(330px, 48vw); }
    .objective { bottom: max(166px, calc(env(safe-area-inset-bottom) + 150px)); font-size: 10px; }
    .desktop-controls { display: none; }
  }

  @media (max-width: 650px) {
    .screen { padding-right: max(16px, env(safe-area-inset-right)); padding-left: max(16px, env(safe-area-inset-left)); }
    :global(.hero-moth) { width: 86px; height: 86px; margin-top: 13px; }
    h1 > span { font-size: clamp(37px, 12vw, 60px); }
    h1 > em { margin-top: 13px; font-size: 13px; }
    .tagline { margin: 19px 0 17px; font-size: 13px; }
    .menu-actions { flex-direction: column; }
    .menu-actions .primary-button, .menu-actions .secondary-button { width: min(290px, 100%); }
    .menu-actions .secondary-button { min-height: 43px; border-color: transparent; background: transparent; }
    .best-chip { margin-top: 9px; }
    .how-to { grid-template-columns: 1fr; max-width: 350px; margin-top: 17px; border: 1px solid var(--line); }
    .how-to > div { align-items: center; padding: 10px 13px; }
    .how-to small { font-size: 9px; }
    .menu-footnote { margin-top: 11px; }
    .modal-card { padding: 30px 23px; }
    .upgrade-grid { grid-template-columns: 1fr; gap: 9px; }
    .upgrade-card { display: grid; grid-template-columns: 44px 1fr; column-gap: 15px; min-height: 0; padding: 17px; }
    .upgrade-glyph { grid-row: 1 / 4; width: 42px; height: 42px; margin: 0; }
    .upgrade-name { margin-bottom: 5px; }
    .upgrade-card > strong { font-size: 16px; }
    .upgrade-card > small { margin-top: 5px; }
    .upgrade-pick { display: none; }
    .upgrade-content > p { margin-bottom: 17px; }
    .boss-bar { width: calc(100vw - 190px); min-width: 140px; }
    .boss-bar > div:first-child { font-size: 8px; }
    .boss-bar small { display: none; }
  }

  @media (max-height: 700px) and (min-width: 651px) {
    :global(.hero-moth) { width: 70px; height: 70px; margin-top: 7px; }
    h1 > span { font-size: 50px; }
    h1 > em { margin-top: 12px; font-size: 14px; }
    .tagline { margin: 15px 0; font-size: 12px; }
    .how-to { margin-top: 17px; }
    .how-to > div { padding: 12px 15px; }
    .menu-footnote { margin-top: 9px; }
    .upgrade-card { min-height: 235px; padding: 20px; }
    .upgrade-glyph { margin-bottom: 14px; }
    .modal-card { padding-top: 25px; padding-bottom: 25px; }
  }

  @media (max-height: 500px) and (pointer: coarse) {
    .route-status { top: max(67px, calc(env(safe-area-inset-top) + 58px)); }
    .light-status { display: none; }
    .objective { bottom: max(15px, env(safe-area-inset-bottom)); }
    .joystick-zone { height: 70%; }
    .joystick-idle { bottom: max(30px, calc(env(safe-area-inset-bottom) + 18px)); width: 82px; height: 82px; }
    .dash-button { bottom: max(36px, calc(env(safe-area-inset-bottom) + 20px)); width: 76px; height: 76px; }
    .upgrade-grid { grid-template-columns: repeat(3, 1fr); }
    .upgrade-card { display: flex; min-height: 190px; padding: 14px; }
    .upgrade-glyph { width: 35px; height: 35px; margin-bottom: 10px; }
    .upgrade-card > strong { font-size: 14px; }
    .upgrade-card > small { display: none; }
    .upgrade-pick { display: flex; padding-top: 10px; }
    .delivery-seal { display: none; }
    .upgrade-content h2 { margin: 7px 0; font-size: 26px; }
    .upgrade-content > p { margin-bottom: 10px; }
  }

  .reduced-motion *, .reduced-motion *::before, .reduced-motion *::after { scroll-behavior: auto !important; animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
  }
</style>
