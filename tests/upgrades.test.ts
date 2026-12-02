import { describe, expect, it } from 'vitest';
import { applyUpgrade, BASE_STATS, getUpgradeOptions, UPGRADES } from '../src/game/upgrades';
import type { UpgradeId } from '../src/game/types';

describe('upgrades', () => {
  it('applies upgrades without mutating the previous build', () => {
    const upgraded = applyUpgrade(BASE_STATS, 'rapid');
    expect(upgraded.fireRate).toBeCloseTo(BASE_STATS.fireRate * 1.22);
    expect(BASE_STATS.fireRate).toBe(1);
    expect(upgraded).not.toBe(BASE_STATS);
  });

  it('stacks multiplicative and additive upgrades correctly', () => {
    let stats = BASE_STATS;
    stats = applyUpgrade(stats, 'split');
    stats = applyUpgrade(stats, 'split');
    stats = applyUpgrade(stats, 'phase');
    expect(stats.projectiles).toBe(3);
    expect(stats.dashCooldown).toBeCloseTo(BASE_STATS.dashCooldown * 0.82);
    expect(stats.dashDamage).toBe(BASE_STATS.dashDamage + 12);
  });

  it('offers three unique upgrades with deterministic random input', () => {
    const options = getUpgradeOptions({}, () => 0);
    expect(options).toHaveLength(3);
    expect(new Set(options.map((option) => option.id)).size).toBe(3);
    expect(options.map((option) => option.id)).toEqual(UPGRADES.slice(0, 3).map((option) => option.id));
  });

  it('does not offer upgrades that reached their level cap', () => {
    const levels = Object.fromEntries(UPGRADES.map((upgrade) => [upgrade.id, upgrade.maxLevel])) as Record<UpgradeId, number>;
    expect(getUpgradeOptions(levels)).toEqual([]);
    expect(getUpgradeOptions({ ...levels, rapid: 2 }, () => 0)).toEqual([UPGRADES[0]]);
  });

  it('covers every upgrade with a reachable gameplay effect', () => {
    for (const upgrade of UPGRADES) {
      const upgraded = applyUpgrade(BASE_STATS, upgrade.id);
      expect(upgraded).not.toEqual(BASE_STATS);
    }
  });
});
