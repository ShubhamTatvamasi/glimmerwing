import { afterEach, describe, expect, it, vi } from 'vitest';
import { GameEngine } from '../src/game/engine';
import type { GameCallbacks, GamePhase, PlayerStats, RunResult, UpgradeDefinition } from '../src/game/types';

interface TestInternals {
  player: {
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    carried: number;
    invulnerable: number;
    dashTime: number;
    dashCooldown: number;
    stats: PlayerStats;
  };
  bloom: { x: number; y: number; active: boolean; charge: number };
  enemies: Array<{ kind: string; hp: number; maxHp: number; dead: boolean }>;
  motes: Array<{ value: number; spilled: boolean }>;
  deliveries: number;
  score: number;
  bossSpawned: boolean;
  offeredUpgrades: UpgradeDefinition[];
  updateDelivery: (dt: number) => void;
  damagePlayer: (x: number, y: number) => void;
  spawnBoss: () => void;
  damageEnemy: (enemy: TestInternals['enemies'][number], damage: number) => void;
}

const engines: GameEngine[] = [];

function createHarness() {
  const context = new Proxy(
    { createPattern: () => ({}) },
    {
      get: (target, property) => property in target ? target[property as keyof typeof target] : vi.fn(),
      set: () => true,
    },
  );
  const canvas = {
    getContext: () => context,
    getBoundingClientRect: () => ({ width: 800, height: 600 }),
  } as unknown as HTMLCanvasElement;

  vi.stubGlobal('window', { devicePixelRatio: 1, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1));
  vi.stubGlobal('cancelAnimationFrame', vi.fn());

  const callbacks: GameCallbacks = {
    onPhase: vi.fn(),
    onHud: vi.fn(),
    onUpgrades: vi.fn(),
    onResult: vi.fn(),
    onNotice: vi.fn(),
    onSound: vi.fn(),
  };
  const engine = new GameEngine(canvas, callbacks, () => 0);
  engines.push(engine);
  return { engine, callbacks, internals: engine as unknown as TestInternals };
}

function deliver(internals: TestInternals, carried: number): void {
  internals.player.carried = carried;
  internals.bloom.x = internals.player.x;
  internals.bloom.y = internals.player.y;
  internals.bloom.active = true;
  internals.updateDelivery(0.8);
}

afterEach(() => {
  for (const engine of engines.splice(0)) engine.destroy();
  vi.unstubAllGlobals();
});

describe('game simulation', () => {
  it('banks carried Light with the Radiance multiplier and offers upgrades', () => {
    const { engine, callbacks, internals } = createHarness();
    engine.start();
    deliver(internals, 30);

    expect(internals.score).toBe(9000);
    expect(internals.deliveries).toBe(1);
    expect(internals.player.carried).toBe(0);
    expect(internals.offeredUpgrades).toHaveLength(3);
    expect(callbacks.onPhase).toHaveBeenLastCalledWith('upgrade');

    const selected = internals.offeredUpgrades[0].id;
    const originalStats = { ...internals.player.stats };
    engine.chooseUpgrade(selected);
    expect(internals.player.stats).not.toEqual(originalStats);
    expect(internals.bloom.active).toBe(true);
    expect(callbacks.onPhase).toHaveBeenLastCalledWith('playing');
  });

  it('spills exactly half the carried Light when hit and reports defeat', () => {
    const { engine, callbacks, internals } = createHarness();
    engine.start();
    internals.player.carried = 11;
    internals.damagePlayer(internals.player.x + 10, internals.player.y);

    expect(internals.player.hp).toBe(2);
    expect(internals.player.carried).toBe(6);
    expect(internals.motes.filter((mote) => mote.spilled).reduce((sum, mote) => sum + mote.value, 0)).toBe(5);

    internals.player.hp = 1;
    internals.player.invulnerable = 0;
    internals.damagePlayer(internals.player.x + 10, internals.player.y);
    expect(callbacks.onPhase).toHaveBeenLastCalledWith('gameover');
    const result = vi.mocked(callbacks.onResult).mock.calls[0][0] as RunResult;
    expect(result.victory).toBe(false);
  });

  it('summons the Hollow Lamp after the third delivery upgrade', () => {
    const { engine, callbacks, internals } = createHarness();
    engine.start();
    internals.deliveries = 2;
    deliver(internals, 8);
    const selected = internals.offeredUpgrades[0].id;
    engine.chooseUpgrade(selected);

    expect(internals.deliveries).toBe(3);
    expect(internals.bossSpawned).toBe(true);
    expect(internals.enemies.some((enemy) => enemy.kind === 'boss')).toBe(true);
    expect(callbacks.onPhase).toHaveBeenLastCalledWith('playing' satisfies GamePhase);
  });

  it('reports victory and a time bonus when the boss is destroyed', () => {
    const { engine, callbacks, internals } = createHarness();
    engine.start();
    internals.spawnBoss();
    const boss = internals.enemies.find((enemy) => enemy.kind === 'boss')!;
    internals.damageEnemy(boss, boss.hp);

    expect(boss.dead).toBe(true);
    expect(internals.score).toBeGreaterThanOrEqual(2500);
    expect(callbacks.onPhase).toHaveBeenLastCalledWith('victory');
    const result = vi.mocked(callbacks.onResult).mock.calls[0][0] as RunResult;
    expect(result.victory).toBe(true);
  });

  it('starts an invulnerable dash and enforces its cooldown', () => {
    const { engine, internals } = createHarness();
    engine.start();
    engine.dash();
    const cooldown = internals.player.dashCooldown;

    expect(internals.player.dashTime).toBeGreaterThan(0);
    expect(internals.player.invulnerable).toBeGreaterThan(0);
    expect(cooldown).toBeGreaterThan(0);
    engine.dash();
    expect(internals.player.dashCooldown).toBe(cooldown);
  });
});
