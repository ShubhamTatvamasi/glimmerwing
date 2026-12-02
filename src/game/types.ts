export type GamePhase = 'menu' | 'playing' | 'paused' | 'upgrade' | 'gameover' | 'victory';

export type UpgradeId =
  | 'rapid'
  | 'power'
  | 'split'
  | 'pierce'
  | 'thrusters'
  | 'phase'
  | 'magnet'
  | 'pulse';

export interface PlayerStats {
  fireRate: number;
  damage: number;
  projectiles: number;
  pierce: number;
  speed: number;
  dashCooldown: number;
  dashDamage: number;
  pickupRadius: number;
  pulsePower: number;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  glyph: string;
  description: string;
  detail: string;
  maxLevel: number;
}

export interface HudState {
  hp: number;
  maxHp: number;
  carried: number;
  tier: number;
  multiplier: number;
  score: number;
  deliveries: number;
  dashCooldown: number;
  dashCooldownMax: number;
  elapsed: number;
  kills: number;
  deliveryCharge: number;
  hasBoss: boolean;
  bossHp: number;
  bossMaxHp: number;
  objective: string;
  assist: boolean;
}

export interface RunResult {
  score: number;
  elapsed: number;
  kills: number;
  deliveries: number;
  victory: boolean;
  assist: boolean;
}

export type SoundName =
  | 'shoot'
  | 'pickup'
  | 'hit'
  | 'dash'
  | 'deliver'
  | 'upgrade'
  | 'boss'
  | 'win'
  | 'lose';

export interface GameCallbacks {
  onPhase: (phase: GamePhase) => void;
  onHud: (hud: HudState) => void;
  onUpgrades: (options: UpgradeDefinition[]) => void;
  onResult: (result: RunResult) => void;
  onNotice: (message: string) => void;
  onSound: (sound: SoundName) => void;
}

export interface StartOptions {
  assist?: boolean;
  reducedMotion?: boolean;
}
