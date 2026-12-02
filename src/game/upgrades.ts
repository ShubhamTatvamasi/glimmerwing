import type { PlayerStats, UpgradeDefinition, UpgradeId } from './types';

export const BASE_STATS: PlayerStats = {
  fireRate: 1,
  damage: 20,
  projectiles: 1,
  pierce: 0,
  speed: 230,
  dashCooldown: 1.8,
  dashDamage: 10,
  pickupRadius: 105,
  pulsePower: 0,
};

export const UPGRADES: UpgradeDefinition[] = [
  {
    id: 'rapid',
    name: 'Quickwing',
    glyph: '≫',
    description: 'Fire 22% faster.',
    detail: 'More pollen. Less ink.',
    maxLevel: 5,
  },
  {
    id: 'power',
    name: 'Sunshot',
    glyph: '✦',
    description: '+35% pollen damage.',
    detail: 'Small light. Sharp edges.',
    maxLevel: 5,
  },
  {
    id: 'split',
    name: 'Twin Bloom',
    glyph: '⋔',
    description: '+1 pollen projectile.',
    detail: 'A wider path through the dark.',
    maxLevel: 3,
  },
  {
    id: 'pierce',
    name: 'Thornlight',
    glyph: '↟',
    description: 'Shots pierce +1 enemy.',
    detail: 'One shot, two problems solved.',
    maxLevel: 3,
  },
  {
    id: 'thrusters',
    name: 'Silk Current',
    glyph: '⌁',
    description: '+14% flight speed.',
    detail: 'Become hard to catch.',
    maxLevel: 4,
  },
  {
    id: 'phase',
    name: 'Comet Dash',
    glyph: '↯',
    description: 'Dash recharges 18% faster and deals +12 damage.',
    detail: 'The shortest route is through.',
    maxLevel: 4,
  },
  {
    id: 'magnet',
    name: 'Lantern Heart',
    glyph: '◎',
    description: '+55 Light pickup range.',
    detail: 'Let the little lights come home.',
    maxLevel: 4,
  },
  {
    id: 'pulse',
    name: 'Petal Guard',
    glyph: '⊹',
    description: '+45 delivery pulse damage.',
    detail: 'Every arrival makes an entrance.',
    maxLevel: 4,
  },
];

export function applyUpgrade(stats: PlayerStats, id: UpgradeId): PlayerStats {
  const next = { ...stats };
  switch (id) {
    case 'rapid':
      next.fireRate *= 1.22;
      break;
    case 'power':
      next.damage *= 1.35;
      break;
    case 'split':
      next.projectiles += 1;
      break;
    case 'pierce':
      next.pierce += 1;
      break;
    case 'thrusters':
      next.speed *= 1.14;
      break;
    case 'phase':
      next.dashCooldown *= 0.82;
      next.dashDamage += 12;
      break;
    case 'magnet':
      next.pickupRadius += 55;
      break;
    case 'pulse':
      next.pulsePower += 45;
      break;
  }
  return next;
}

export function getUpgradeOptions(
  levels: Partial<Record<UpgradeId, number>>,
  random: () => number = Math.random,
  count = 3,
): UpgradeDefinition[] {
  const available = UPGRADES.filter((upgrade) => (levels[upgrade.id] ?? 0) < upgrade.maxLevel);
  const pool = [...available];
  const options: UpgradeDefinition[] = [];

  while (pool.length > 0 && options.length < count) {
    const index = Math.min(pool.length - 1, Math.floor(random() * pool.length));
    options.push(pool.splice(index, 1)[0]);
  }

  return options;
}
