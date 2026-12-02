import { TAU, circlesOverlap, clamp, distanceSquared, normalize, radianceTier, scoreMultiplier } from './math';
import { BASE_STATS, applyUpgrade, getUpgradeOptions } from './upgrades';
import type {
  GameCallbacks,
  GamePhase,
  HudState,
  PlayerStats,
  StartOptions,
  UpgradeDefinition,
  UpgradeId,
} from './types';

const WORLD_SIZE = 1800;
const FIXED_STEP = 1 / 60;
const DELIVERY_COST = 8;
const MAX_ENEMIES = 42;
const MAX_MOTES = 140;

type EnemyKind = 'smudge' | 'kite' | 'inkpot' | 'siphon' | 'boss';
type EnemyState = 'move' | 'aim' | 'charge';

interface Player {
  x: number;
  y: number;
  radius: number;
  angle: number;
  hp: number;
  maxHp: number;
  invulnerable: number;
  dashTime: number;
  dashCooldown: number;
  dashX: number;
  dashY: number;
  fireCooldown: number;
  carried: number;
  stats: PlayerStats;
}

interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  angle: number;
  state: EnemyState;
  stateTime: number;
  attackCooldown: number;
  summonCooldown: number;
  targetX: number;
  targetY: number;
  hitFlash: number;
  dead: boolean;
}

interface Projectile {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  friendly: boolean;
  pierce: number;
  color: string;
  hits: Set<number>;
}

interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  value: number;
  life: number;
  spilled: boolean;
  phase: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  drag: number;
}

interface Bloom {
  x: number;
  y: number;
  radius: number;
  charge: number;
  active: boolean;
}

export class GameEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly context: CanvasRenderingContext2D;
  private readonly callbacks: GameCallbacks;
  private readonly random: () => number;
  private phase: GamePhase = 'menu';
  private player: Player = this.createPlayer(false);
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private motes: Mote[] = [];
  private particles: Particle[] = [];
  private bloom: Bloom = { x: 1140, y: 740, radius: 58, charge: 0, active: true };
  private moveInput = { x: 0, y: 0 };
  private upgradeLevels: Partial<Record<UpgradeId, number>> = {};
  private offeredUpgrades: UpgradeDefinition[] = [];
  private dashHits = new Set<number>();
  private width = 800;
  private height = 600;
  private dpr = 1;
  private elapsed = 0;
  private score = 0;
  private kills = 0;
  private deliveries = 0;
  private spawnTimer = 0.7;
  private nextEnemyId = 1;
  private bossSpawned = false;
  private assist = false;
  private reducedMotion = false;
  private shake = 0;
  private visualTime = 0;
  private lastFrame = performance.now();
  private accumulator = 0;
  private hudTimer = 0;
  private animationFrame = 0;
  private backgroundPattern: CanvasPattern | null = null;

  constructor(canvas: HTMLCanvasElement, callbacks: GameCallbacks, random: () => number = Math.random) {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Canvas 2D is not supported by this browser.');
    this.canvas = canvas;
    this.context = context;
    this.callbacks = callbacks;
    this.random = random;
    this.createBackgroundPattern();
    this.resize();
    window.addEventListener('resize', this.resize);
    this.animationFrame = requestAnimationFrame(this.frame);
    this.emitHud();
  }

  start(options: StartOptions = {}): void {
    this.assist = options.assist ?? false;
    this.reducedMotion = options.reducedMotion ?? false;
    this.player = this.createPlayer(this.assist);
    this.enemies = [];
    this.projectiles = [];
    this.motes = [];
    this.particles = [];
    this.moveInput = { x: 0, y: 0 };
    this.upgradeLevels = {};
    this.offeredUpgrades = [];
    this.dashHits.clear();
    this.elapsed = 0;
    this.score = 0;
    this.kills = 0;
    this.deliveries = 0;
    this.spawnTimer = 0.65;
    this.nextEnemyId = 1;
    this.bossSpawned = false;
    this.shake = 0;
    this.accumulator = 0;
    this.bloom = { x: 1140, y: 740, radius: 58, charge: 0, active: true };
    this.setPhase('playing');
    this.callbacks.onNotice('Collect 8 Light, then deliver it at the glowing bloom.');
  }

  returnToMenu(): void {
    this.moveInput = { x: 0, y: 0 };
    this.player = this.createPlayer(false);
    this.enemies = [];
    this.projectiles = [];
    this.motes = [];
    this.particles = [];
    this.bloom = { x: 1140, y: 740, radius: 58, charge: 0, active: true };
    this.setPhase('menu');
  }

  pause(): void {
    if (this.phase !== 'playing') return;
    this.moveInput = { x: 0, y: 0 };
    this.setPhase('paused');
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.accumulator = 0;
    this.setPhase('playing');
  }

  setMove(x: number, y: number): void {
    const direction = normalize(x, y);
    this.moveInput = direction;
  }

  dash(): void {
    if (this.phase !== 'playing' || this.player.dashCooldown > 0) return;
    const moving = Math.hypot(this.moveInput.x, this.moveInput.y) > 0.1;
    const x = moving ? this.moveInput.x : Math.cos(this.player.angle);
    const y = moving ? this.moveInput.y : Math.sin(this.player.angle);
    this.player.dashX = x;
    this.player.dashY = y;
    this.player.dashTime = 0.22;
    this.player.dashCooldown = this.player.stats.dashCooldown;
    this.player.invulnerable = Math.max(this.player.invulnerable, 0.3);
    this.dashHits.clear();
    this.burst(this.player.x, this.player.y, '#a9fff1', 10, 150);
    this.callbacks.onSound('dash');
    this.emitHud();
  }

  chooseUpgrade(id: UpgradeId): void {
    if (this.phase !== 'upgrade' || !this.offeredUpgrades.some((upgrade) => upgrade.id === id)) return;
    this.player.stats = applyUpgrade(this.player.stats, id);
    this.upgradeLevels[id] = (this.upgradeLevels[id] ?? 0) + 1;
    this.offeredUpgrades = [];
    this.callbacks.onSound('upgrade');

    if (this.deliveries >= 3 || this.elapsed >= 180) {
      this.spawnBoss();
    } else {
      this.relocateBloom();
      this.callbacks.onNotice('Route updated. The next bloom is waiting.');
    }
    this.setPhase('playing');
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
    if (reducedMotion) this.shake = 0;
  }

  destroy(): void {
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener('resize', this.resize);
  }

  private createPlayer(assist: boolean): Player {
    return {
      x: WORLD_SIZE / 2,
      y: WORLD_SIZE / 2,
      radius: 15,
      angle: -Math.PI / 2,
      hp: assist ? 5 : 3,
      maxHp: assist ? 5 : 3,
      invulnerable: 0,
      dashTime: 0,
      dashCooldown: 0,
      dashX: 0,
      dashY: -1,
      fireCooldown: 0,
      carried: 0,
      stats: { ...BASE_STATS },
    };
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.callbacks.onPhase(phase);
    this.emitHud();
  }

  private readonly resize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.width = Math.max(1, rect.width);
    this.height = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  };

  private readonly frame = (time: number): void => {
    const delta = Math.min(0.1, Math.max(0, (time - this.lastFrame) / 1000));
    this.lastFrame = time;
    this.visualTime += delta;

    if (this.phase === 'playing') {
      this.accumulator += delta;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < 5 && this.phase === 'playing') {
        this.update(FIXED_STEP);
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
      this.hudTimer += delta;
      if (this.hudTimer >= 0.1) {
        this.hudTimer = 0;
        this.emitHud();
      }
    }

    this.render();
    this.animationFrame = requestAnimationFrame(this.frame);
  };

  private update(dt: number): void {
    this.elapsed += dt;
    this.shake = Math.max(0, this.shake - dt * 24);

    if (this.elapsed >= 180 && !this.bossSpawned) {
      this.spawnBoss();
    }

    this.updatePlayer(dt);
    if (this.phase !== 'playing') return;
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    if (this.phase !== 'playing') return;
    this.updateProjectiles(dt);
    if (this.phase !== 'playing') return;
    this.updateMotes(dt);
    this.updateDelivery(dt);
    if (this.phase !== 'playing') return;
    this.updateParticles(dt);
    this.enemies = this.enemies.filter((enemy) => !enemy.dead);
    this.projectiles = this.projectiles.filter((projectile) => projectile.life > 0);
    this.motes = this.motes.filter((mote) => mote.life > 0);
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  private updatePlayer(dt: number): void {
    const player = this.player;
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.dashCooldown = Math.max(0, player.dashCooldown - dt);
    player.fireCooldown -= dt;

    if (player.dashTime > 0) {
      player.dashTime -= dt;
      player.x += player.dashX * 690 * dt;
      player.y += player.dashY * 690 * dt;
      if (!this.reducedMotion && this.random() < 0.75) {
        this.addParticle(player.x, player.y, -player.dashX * 45, -player.dashY * 45, 0.28, 5, '#8cf7df', 4);
      }
    } else {
      const moving = Math.hypot(this.moveInput.x, this.moveInput.y) > 0.05;
      if (moving) {
        player.angle = Math.atan2(this.moveInput.y, this.moveInput.x);
      }
      player.x += this.moveInput.x * player.stats.speed * dt;
      player.y += this.moveInput.y * player.stats.speed * dt;
    }

    player.x = clamp(player.x, 28, WORLD_SIZE - 28);
    player.y = clamp(player.y, 28, WORLD_SIZE - 28);

    if (player.fireCooldown <= 0 && this.enemies.length > 0) {
      let target: Enemy | null = null;
      let nearest = 620 * 620;
      for (const enemy of this.enemies) {
        if (enemy.dead) continue;
        const distance = distanceSquared(player, enemy);
        if (distance < nearest) {
          nearest = distance;
          target = enemy;
        }
      }
      if (target) {
        this.fireAt(target);
        const tierBoost = 1 + radianceTier(player.carried) * 0.09;
        player.fireCooldown = 0.46 / (player.stats.fireRate * tierBoost);
      }
    }

    if (player.dashTime > 0) {
      for (const enemy of this.enemies) {
        if (enemy.dead || this.dashHits.has(enemy.id) || !circlesOverlap(player, enemy)) continue;
        this.dashHits.add(enemy.id);
        this.damageEnemy(enemy, player.stats.dashDamage);
        const away = normalize(enemy.x - player.x, enemy.y - player.y);
        enemy.x += away.x * 24;
        enemy.y += away.y * 24;
      }
    }
  }

  private fireAt(target: Enemy): void {
    const player = this.player;
    const baseAngle = Math.atan2(target.y - player.y, target.x - player.x);
    const count = player.stats.projectiles;
    for (let index = 0; index < count; index += 1) {
      const angle = baseAngle + (index - (count - 1) / 2) * 0.145;
      const x = Math.cos(angle);
      const y = Math.sin(angle);
      this.projectiles.push({
        x: player.x + x * 20,
        y: player.y + y * 20,
        vx: x * 570,
        vy: y * 570,
        radius: 4,
        damage: player.stats.damage,
        life: 1.3,
        friendly: true,
        pierce: player.stats.pierce,
        color: '#ffe99a',
        hits: new Set<number>(),
      });
    }
    this.callbacks.onSound('shoot');
  }

  private updateSpawning(dt: number): void {
    this.spawnTimer -= dt;
    const cap = this.bossSpawned ? 28 : MAX_ENEMIES;
    if (this.spawnTimer > 0 || this.enemies.length >= cap) return;

    const pressure = Math.min(1, this.elapsed / 160);
    const interval = Math.max(0.38, 1.02 - pressure * 0.5 - this.deliveries * 0.055);
    this.spawnTimer = interval * (this.assist ? 1.25 : 1) * (this.bossSpawned ? 1.6 : 1);

    const roll = this.random();
    let kind: EnemyKind = 'smudge';
    if (this.elapsed > 55 && roll < 0.15) kind = 'siphon';
    else if (this.elapsed > 35 && roll < 0.34) kind = 'inkpot';
    else if (this.elapsed > 15 && roll < 0.58) kind = 'kite';
    this.spawnEnemy(kind);
  }

  private spawnEnemy(kind: EnemyKind, near?: { x: number; y: number }): void {
    const position = near ?? this.spawnPosition();
    const scale = 1 + Math.min(1.1, this.elapsed / 170) + this.deliveries * 0.08;
    const stats: Record<EnemyKind, { radius: number; hp: number; speed: number }> = {
      smudge: { radius: 14, hp: 26 * scale, speed: 70 + this.elapsed * 0.12 },
      kite: { radius: 16, hp: 40 * scale, speed: 88 + this.elapsed * 0.08 },
      inkpot: { radius: 18, hp: 58 * scale, speed: 66 },
      siphon: { radius: 15, hp: 48 * scale, speed: 82 },
      boss: { radius: 56, hp: 1050, speed: 48 },
    };
    const base = stats[kind];
    this.enemies.push({
      id: this.nextEnemyId++,
      kind,
      x: position.x,
      y: position.y,
      vx: 0,
      vy: 0,
      radius: base.radius,
      hp: base.hp,
      maxHp: base.hp,
      speed: base.speed,
      angle: this.random() * TAU,
      state: 'move',
      stateTime: 0,
      attackCooldown: kind === 'boss' ? 1.6 : 1 + this.random() * 1.5,
      summonCooldown: 5,
      targetX: 0,
      targetY: 0,
      hitFlash: 0,
      dead: false,
    });
  }

  private spawnPosition(): { x: number; y: number } {
    const side = Math.floor(this.random() * 4);
    const horizontal = this.width / 2 + 75;
    const vertical = this.height / 2 + 75;
    let x = this.player.x;
    let y = this.player.y;
    if (side === 0 || side === 1) {
      x += side === 0 ? -horizontal : horizontal;
      y += (this.random() - 0.5) * (this.height + 100);
    } else {
      y += side === 2 ? -vertical : vertical;
      x += (this.random() - 0.5) * (this.width + 100);
    }
    return {
      x: clamp(x, 35, WORLD_SIZE - 35),
      y: clamp(y, 35, WORLD_SIZE - 35),
    };
  }

  private updateEnemies(dt: number): void {
    const speedAssist = this.assist ? 0.78 : 1;
    for (const enemy of this.enemies) {
      if (enemy.dead) continue;
      enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 5);
      enemy.attackCooldown -= dt;
      const dx = this.player.x - enemy.x;
      const dy = this.player.y - enemy.y;
      const distance = Math.max(0.001, Math.hypot(dx, dy));
      const toward = { x: dx / distance, y: dy / distance };
      enemy.angle = Math.atan2(dy, dx);

      if (enemy.kind === 'smudge') {
        enemy.vx = toward.x * enemy.speed * speedAssist;
        enemy.vy = toward.y * enemy.speed * speedAssist;
      } else if (enemy.kind === 'kite') {
        this.updateKite(enemy, toward, distance, dt, speedAssist);
      } else if (enemy.kind === 'inkpot') {
        const direction = distance > 310 ? 1 : distance < 215 ? -1 : 0;
        enemy.vx = (toward.x * direction - toward.y * 0.45) * enemy.speed * speedAssist;
        enemy.vy = (toward.y * direction + toward.x * 0.45) * enemy.speed * speedAssist;
        if (enemy.attackCooldown <= 0) {
          this.fireFan(enemy, Math.atan2(dy, dx));
          enemy.attackCooldown = 2.65;
        }
      } else if (enemy.kind === 'siphon') {
        this.updateSiphon(enemy, toward, dt, speedAssist);
      } else {
        this.updateBoss(enemy, toward, distance, dt, speedAssist);
      }

      if (enemy.state !== 'aim') {
        enemy.x += enemy.vx * dt;
        enemy.y += enemy.vy * dt;
      }
      enemy.x = clamp(enemy.x, enemy.radius, WORLD_SIZE - enemy.radius);
      enemy.y = clamp(enemy.y, enemy.radius, WORLD_SIZE - enemy.radius);

      if (circlesOverlap(this.player, enemy)) {
        this.damagePlayer(enemy.x, enemy.y);
        const push = normalize(enemy.x - this.player.x, enemy.y - this.player.y);
        enemy.x += push.x * 28;
        enemy.y += push.y * 28;
      }
    }
  }

  private updateKite(
    enemy: Enemy,
    toward: { x: number; y: number },
    distance: number,
    dt: number,
    speedAssist: number,
  ): void {
    if (enemy.state === 'move') {
      enemy.vx = toward.x * enemy.speed * speedAssist;
      enemy.vy = toward.y * enemy.speed * speedAssist;
      if (enemy.attackCooldown <= 0 && distance < 520) {
        enemy.state = 'aim';
        enemy.stateTime = 0.75;
        enemy.targetX = toward.x;
        enemy.targetY = toward.y;
        enemy.attackCooldown = 2.8;
      }
    } else if (enemy.state === 'aim') {
      enemy.stateTime -= dt;
      enemy.vx = 0;
      enemy.vy = 0;
      if (enemy.stateTime <= 0) {
        enemy.state = 'charge';
        enemy.stateTime = 0.46;
        enemy.vx = enemy.targetX * 480 * speedAssist;
        enemy.vy = enemy.targetY * 480 * speedAssist;
      }
    } else {
      enemy.stateTime -= dt;
      if (enemy.stateTime <= 0) enemy.state = 'move';
    }
  }

  private updateSiphon(
    enemy: Enemy,
    towardPlayer: { x: number; y: number },
    _dt: number,
    speedAssist: number,
  ): void {
    let target: Mote | null = null;
    let nearest = 430 * 430;
    for (const mote of this.motes) {
      if (mote.life <= 0) continue;
      const distance = distanceSquared(enemy, mote);
      if (distance < nearest) {
        nearest = distance;
        target = mote;
      }
    }
    const direction = target ? normalize(target.x - enemy.x, target.y - enemy.y) : towardPlayer;
    enemy.vx = direction.x * enemy.speed * speedAssist;
    enemy.vy = direction.y * enemy.speed * speedAssist;
    if (target && nearest < (enemy.radius + 10) ** 2) {
      target.life = 0;
      enemy.maxHp += 7 * target.value;
      enemy.hp += 7 * target.value;
      enemy.radius = Math.min(28, enemy.radius + target.value * 0.8);
      this.burst(enemy.x, enemy.y, '#e068b5', 4, 55);
    }
  }

  private updateBoss(
    enemy: Enemy,
    toward: { x: number; y: number },
    distance: number,
    dt: number,
    speedAssist: number,
  ): void {
    const direction = distance > 350 ? 1 : distance < 250 ? -0.5 : 0;
    enemy.vx = (toward.x * direction - toward.y * 0.35) * enemy.speed * speedAssist;
    enemy.vy = (toward.y * direction + toward.x * 0.35) * enemy.speed * speedAssist;
    if (enemy.attackCooldown <= 0) {
      const bullets = enemy.hp < enemy.maxHp / 2 ? 18 : 12;
      const offset = this.visualTime * 0.4;
      for (let index = 0; index < bullets; index += 1) {
        const angle = offset + (index / bullets) * TAU;
        this.enemyShot(enemy.x, enemy.y, angle, 150, 7);
      }
      enemy.attackCooldown = enemy.hp < enemy.maxHp / 2 ? 1.85 : 2.4;
      this.shake = Math.max(this.shake, 5);
    }
    if (enemy.hp < enemy.maxHp / 2) {
      enemy.summonCooldown -= dt;
      if (enemy.summonCooldown <= 0 && this.enemies.length < 30) {
        for (let index = 0; index < 3; index += 1) {
          const angle = (index / 3) * TAU;
          this.spawnEnemy('smudge', {
            x: enemy.x + Math.cos(angle) * 85,
            y: enemy.y + Math.sin(angle) * 85,
          });
        }
        enemy.summonCooldown = 5.5;
      }
    }
  }

  private fireFan(enemy: Enemy, angle: number): void {
    for (const offset of [-0.22, 0, 0.22]) {
      this.enemyShot(enemy.x, enemy.y, angle + offset, 145, 5);
    }
  }

  private enemyShot(x: number, y: number, angle: number, speed: number, radius: number): void {
    if (this.projectiles.length > 150) return;
    const assistedSpeed = speed * (this.assist ? 0.8 : 1);
    this.projectiles.push({
      x,
      y,
      vx: Math.cos(angle) * assistedSpeed,
      vy: Math.sin(angle) * assistedSpeed,
      radius,
      damage: 1,
      life: 6,
      friendly: false,
      pierce: 0,
      color: '#ff6b9f',
      hits: new Set<number>(),
    });
  }

  private updateProjectiles(dt: number): void {
    for (const projectile of this.projectiles) {
      if (projectile.life <= 0) continue;
      projectile.life -= dt;
      projectile.x += projectile.vx * dt;
      projectile.y += projectile.vy * dt;
      if (projectile.x < -30 || projectile.y < -30 || projectile.x > WORLD_SIZE + 30 || projectile.y > WORLD_SIZE + 30) {
        projectile.life = 0;
        continue;
      }

      if (projectile.friendly) {
        for (const enemy of this.enemies) {
          if (enemy.dead || projectile.hits.has(enemy.id) || !circlesOverlap(projectile, enemy)) continue;
          projectile.hits.add(enemy.id);
          this.damageEnemy(enemy, projectile.damage);
          this.burst(projectile.x, projectile.y, '#ffe9a3', 3, 55);
          if (projectile.pierce > 0) projectile.pierce -= 1;
          else {
            projectile.life = 0;
            break;
          }
        }
      } else if (circlesOverlap(projectile, this.player)) {
        if (this.player.invulnerable <= 0) {
          projectile.life = 0;
          this.damagePlayer(projectile.x, projectile.y);
        }
      }
      if (this.phase !== 'playing') return;
    }
  }

  private damageEnemy(enemy: Enemy, damage: number): void {
    if (enemy.dead) return;
    enemy.hp -= damage;
    enemy.hitFlash = 1;
    if (enemy.hp > 0) return;
    enemy.dead = true;
    this.kills += 1;
    this.burst(enemy.x, enemy.y, enemy.kind === 'boss' ? '#ffe6a1' : '#dd69b0', enemy.kind === 'boss' ? 48 : 12, enemy.kind === 'boss' ? 280 : 130);
    if (enemy.kind === 'boss') {
      this.score += 2500 + Math.max(0, Math.round((240 - this.elapsed) * 15));
      this.finish(true);
      return;
    }
    if (this.motes.length < MAX_MOTES) {
      this.spawnMote(enemy.x, enemy.y, this.random() < 0.12 ? 2 : 1, false);
    }
  }

  private damagePlayer(sourceX: number, sourceY: number): void {
    const player = this.player;
    if (player.invulnerable > 0 || this.phase !== 'playing') return;
    player.hp -= 1;
    player.invulnerable = 1.35;
    const away = normalize(player.x - sourceX, player.y - sourceY);
    player.x = clamp(player.x + away.x * 42, 28, WORLD_SIZE - 28);
    player.y = clamp(player.y + away.y * 42, 28, WORLD_SIZE - 28);
    const spilled = Math.floor(player.carried / 2);
    player.carried -= spilled;
    if (spilled > 0) this.spillLight(spilled);
    this.shake = this.reducedMotion ? 0 : 13;
    this.burst(player.x, player.y, '#ff7aa9', 20, 210);
    this.callbacks.onSound('hit');
    if (spilled >= 3) this.callbacks.onNotice('Light spilled! Loop back to recover it.');
    this.emitHud();
    if (player.hp <= 0) this.finish(false);
  }

  private spillLight(amount: number): void {
    const count = Math.min(amount, 16);
    const baseValue = Math.floor(amount / count);
    const remainder = amount % count;
    for (let index = 0; index < count && this.motes.length < MAX_MOTES; index += 1) {
      const mote = this.spawnMote(this.player.x, this.player.y, baseValue + (index < remainder ? 1 : 0), true);
      const angle = (index / count) * TAU + this.random() * 0.3;
      const speed = 90 + this.random() * 130;
      mote.vx = Math.cos(angle) * speed;
      mote.vy = Math.sin(angle) * speed;
    }
  }

  private spawnMote(x: number, y: number, value: number, spilled: boolean): Mote {
    const mote: Mote = {
      x,
      y,
      vx: (this.random() - 0.5) * 70,
      vy: (this.random() - 0.5) * 70,
      radius: value > 1 ? 7 : 5,
      value,
      life: spilled ? 14 : 28,
      spilled,
      phase: this.random() * TAU,
    };
    this.motes.push(mote);
    return mote;
  }

  private updateMotes(dt: number): void {
    const player = this.player;
    const pickupRadiusSquared = player.stats.pickupRadius ** 2;
    for (const mote of this.motes) {
      if (mote.life <= 0) continue;
      mote.life -= dt;
      mote.phase += dt * 3;
      const dx = player.x - mote.x;
      const dy = player.y - mote.y;
      const distanceSquaredToPlayer = dx * dx + dy * dy;
      if (distanceSquaredToPlayer < pickupRadiusSquared) {
        const direction = normalize(dx, dy);
        const pull = 420 + (1 - Math.sqrt(distanceSquaredToPlayer) / player.stats.pickupRadius) * 450;
        mote.vx += direction.x * pull * dt;
        mote.vy += direction.y * pull * dt;
      }
      const drag = Math.exp(-3.2 * dt);
      mote.vx *= drag;
      mote.vy *= drag;
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      if (distanceSquaredToPlayer < (player.radius + mote.radius + 5) ** 2) {
        player.carried += mote.value;
        mote.life = 0;
        this.callbacks.onSound('pickup');
        this.burst(mote.x, mote.y, '#fff0a6', 3, 45);
      }
    }
  }

  private updateDelivery(dt: number): void {
    if (!this.bloom.active || this.bossSpawned) return;
    const inBloom = distanceSquared(this.player, this.bloom) < (this.bloom.radius - 5) ** 2;
    if (inBloom && this.player.carried >= DELIVERY_COST) {
      this.bloom.charge = Math.min(1, this.bloom.charge + dt / 0.7);
      if (this.bloom.charge >= 1) this.completeDelivery();
    } else {
      this.bloom.charge = Math.max(0, this.bloom.charge - dt * 2.5);
    }
  }

  private completeDelivery(): void {
    const carried = this.player.carried;
    const multiplier = scoreMultiplier(carried);
    this.score += Math.round(carried * 100 * multiplier);
    this.deliveries += 1;
    this.player.carried = 0;
    this.bloom.active = false;
    this.bloom.charge = 0;
    const pulseRadius = 200;
    for (const enemy of this.enemies) {
      const distance = Math.sqrt(distanceSquared(enemy, this.bloom));
      if (distance > pulseRadius) continue;
      this.damageEnemy(enemy, 65 + this.player.stats.pulsePower);
      const away = normalize(enemy.x - this.bloom.x, enemy.y - this.bloom.y);
      enemy.x += away.x * 65;
      enemy.y += away.y * 65;
    }
    this.burst(this.bloom.x, this.bloom.y, '#fff0a8', 34, 260);
    this.shake = this.reducedMotion ? 0 : 9;
    this.callbacks.onSound('deliver');
    this.offeredUpgrades = getUpgradeOptions(this.upgradeLevels, this.random);
    this.callbacks.onUpgrades(this.offeredUpgrades);
    this.callbacks.onNotice(`Delivery ${this.deliveries}/3 complete · ${multiplier}× Radiance bonus`);
    this.setPhase('upgrade');
  }

  private relocateBloom(): void {
    let x = this.player.x;
    let y = this.player.y;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = this.random() * TAU;
      const distance = 300 + this.random() * 170;
      x = clamp(this.player.x + Math.cos(angle) * distance, 100, WORLD_SIZE - 100);
      y = clamp(this.player.y + Math.sin(angle) * distance, 100, WORLD_SIZE - 100);
      if (distanceSquared({ x, y }, this.player) > 230 * 230) break;
    }
    this.bloom = { x, y, radius: 58, charge: 0, active: true };
  }

  private spawnBoss(): void {
    if (this.bossSpawned) return;
    this.bossSpawned = true;
    this.bloom.active = false;
    this.projectiles = this.projectiles.filter((projectile) => projectile.friendly);
    const direction = normalize(this.player.x - WORLD_SIZE / 2, this.player.y - WORLD_SIZE / 2);
    const x = clamp(this.player.x + (direction.x || 1) * 360, 80, WORLD_SIZE - 80);
    const y = clamp(this.player.y + direction.y * 360, 80, WORLD_SIZE - 80);
    this.spawnEnemy('boss', { x, y });
    this.callbacks.onNotice('THE HOLLOW LAMP has found your trail.');
    this.callbacks.onSound('boss');
  }

  private finish(victory: boolean): void {
    if (this.phase !== 'playing') return;
    this.moveInput = { x: 0, y: 0 };
    this.callbacks.onResult({
      score: this.score,
      elapsed: this.elapsed,
      kills: this.kills,
      deliveries: this.deliveries,
      victory,
      assist: this.assist,
    });
    this.callbacks.onSound(victory ? 'win' : 'lose');
    this.setPhase(victory ? 'victory' : 'gameover');
  }

  private addParticle(x: number, y: number, vx: number, vy: number, life: number, size: number, color: string, drag = 2): void {
    const cap = this.reducedMotion ? 60 : 180;
    if (this.particles.length >= cap) return;
    this.particles.push({ x, y, vx, vy, life, maxLife: life, size, color, drag });
  }

  private burst(x: number, y: number, color: string, count: number, speed: number): void {
    const adjustedCount = this.reducedMotion ? Math.ceil(count * 0.3) : count;
    for (let index = 0; index < adjustedCount; index += 1) {
      const angle = this.random() * TAU;
      const velocity = speed * (0.25 + this.random() * 0.75);
      this.addParticle(x, y, Math.cos(angle) * velocity, Math.sin(angle) * velocity, 0.25 + this.random() * 0.45, 2 + this.random() * 4, color);
    }
  }

  private updateParticles(dt: number): void {
    for (const particle of this.particles) {
      particle.life -= dt;
      const drag = Math.exp(-particle.drag * dt);
      particle.vx *= drag;
      particle.vy *= drag;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
    }
  }

  private emitHud(): void {
    const boss = this.enemies.find((enemy) => enemy.kind === 'boss' && !enemy.dead);
    let objective = 'Collect 8 Light, then find the bloom';
    if (boss) objective = 'Defeat the Hollow Lamp';
    else if (this.bloom.charge > 0) objective = 'Hold inside the delivery bloom';
    else if (this.player.carried >= DELIVERY_COST) objective = 'Reach the delivery bloom';
    else if (this.player.carried > 0) objective = `Collect ${DELIVERY_COST - this.player.carried} more Light`;

    const hud: HudState = {
      hp: Math.max(0, this.player.hp),
      maxHp: this.player.maxHp,
      carried: this.player.carried,
      tier: radianceTier(this.player.carried),
      multiplier: scoreMultiplier(this.player.carried),
      score: this.score,
      deliveries: this.deliveries,
      dashCooldown: this.player.dashCooldown,
      dashCooldownMax: this.player.stats.dashCooldown,
      elapsed: this.elapsed,
      kills: this.kills,
      deliveryCharge: this.bloom.charge,
      hasBoss: Boolean(boss),
      bossHp: Math.max(0, boss?.hp ?? 0),
      bossMaxHp: boss?.maxHp ?? 0,
      objective,
      assist: this.assist,
    };
    this.callbacks.onHud(hud);
  }

  private createBackgroundPattern(): void {
    const tile = document.createElement('canvas');
    tile.width = 180;
    tile.height = 180;
    const context = tile.getContext('2d');
    if (!context) return;
    context.fillStyle = '#071310';
    context.fillRect(0, 0, 180, 180);
    context.strokeStyle = 'rgba(86, 143, 113, 0.11)';
    context.lineWidth = 1;
    for (let index = 0; index < 7; index += 1) {
      const x = (index * 47 + 23) % 180;
      const y = (index * 79 + 31) % 180;
      context.beginPath();
      context.moveTo(x, y + 22);
      context.quadraticCurveTo(x - 9, y + 4, x + 4, y - 16);
      context.stroke();
      context.fillStyle = 'rgba(83, 142, 107, 0.09)';
      context.beginPath();
      context.ellipse(x - 5, y + 2, 8, 3, -0.6, 0, TAU);
      context.fill();
      context.beginPath();
      context.ellipse(x + 6, y - 7, 7, 3, 0.65, 0, TAU);
      context.fill();
    }
    context.fillStyle = 'rgba(255, 235, 164, 0.18)';
    for (let index = 0; index < 12; index += 1) {
      const x = (index * 67 + 13) % 180;
      const y = (index * 41 + 29) % 180;
      context.fillRect(x, y, 1, 1);
    }
    this.backgroundPattern = this.context.createPattern(tile, 'repeat');
  }

  private render(): void {
    const ctx = this.context;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.fillStyle = '#071310';
    ctx.fillRect(0, 0, this.width, this.height);

    const cameraX = clamp(this.player.x - this.width / 2, 0, Math.max(0, WORLD_SIZE - this.width));
    const cameraY = clamp(this.player.y - this.height / 2, 0, Math.max(0, WORLD_SIZE - this.height));
    const shakeX = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;
    const shakeY = this.shake > 0 ? (Math.random() - 0.5) * this.shake : 0;

    ctx.save();
    ctx.translate(-cameraX + shakeX, -cameraY + shakeY);
    if (this.backgroundPattern) {
      ctx.fillStyle = this.backgroundPattern;
      ctx.fillRect(cameraX - 20, cameraY - 20, this.width + 40, this.height + 40);
    }
    this.drawWorldBorder(ctx);
    if (this.bloom.active && this.phase !== 'menu') this.drawBloom(ctx, this.bloom);
    for (const mote of this.motes) this.drawMote(ctx, mote);
    for (const particle of this.particles) this.drawParticle(ctx, particle);
    for (const projectile of this.projectiles) this.drawProjectile(ctx, projectile);
    for (const enemy of this.enemies) this.drawEnemy(ctx, enemy);
    if (this.phase !== 'menu') this.drawPlayer(ctx);
    ctx.restore();

    if (this.phase === 'playing') {
      if (this.bloom.active && this.player.carried >= DELIVERY_COST) {
        this.drawOffscreenIndicator(this.bloom, cameraX, cameraY, '#ffe99a');
      }
      const boss = this.enemies.find((enemy) => enemy.kind === 'boss' && !enemy.dead);
      if (boss) this.drawOffscreenIndicator(boss, cameraX, cameraY, '#ff6b9f');
    }

    const vignette = ctx.createRadialGradient(this.width / 2, this.height / 2, Math.min(this.width, this.height) * 0.25, this.width / 2, this.height / 2, Math.max(this.width, this.height) * 0.7);
    vignette.addColorStop(0, 'rgba(1, 8, 7, 0)');
    vignette.addColorStop(1, 'rgba(1, 6, 6, 0.5)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, this.width, this.height);
  }

  private drawWorldBorder(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(137, 239, 190, 0.16)';
    ctx.lineWidth = 4;
    ctx.strokeRect(4, 4, WORLD_SIZE - 8, WORLD_SIZE - 8);
  }

  private drawBloom(ctx: CanvasRenderingContext2D, bloom: Bloom): void {
    const pulse = 1 + Math.sin(this.visualTime * 3) * 0.06;
    const ready = this.player.carried >= DELIVERY_COST;
    ctx.save();
    ctx.translate(bloom.x, bloom.y);
    ctx.scale(pulse, pulse);
    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 95);
    glow.addColorStop(0, ready ? 'rgba(255, 235, 151, 0.3)' : 'rgba(127, 226, 192, 0.18)');
    glow.addColorStop(1, 'rgba(108, 228, 186, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 95, 0, TAU);
    ctx.fill();
    ctx.rotate(this.visualTime * 0.16);
    for (let index = 0; index < 6; index += 1) {
      ctx.rotate(TAU / 6);
      ctx.fillStyle = ready ? 'rgba(255, 230, 143, 0.28)' : 'rgba(112, 218, 180, 0.18)';
      ctx.strokeStyle = ready ? '#f7dc8a' : '#75cbae';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(0, -33, 13, 28, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
    ctx.rotate(-this.visualTime * 0.16);
    ctx.fillStyle = ready ? '#fff0ae' : '#9ae4c9';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = ready ? '#ffe99a' : 'rgba(141, 224, 195, 0.55)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, bloom.radius, -Math.PI / 2, -Math.PI / 2 + TAU * (bloom.charge || 1));
    ctx.globalAlpha = bloom.charge > 0 ? 1 : 0.25;
    ctx.stroke();
    ctx.restore();
  }

  private drawMote(ctx: CanvasRenderingContext2D, mote: Mote): void {
    const pulse = 1 + Math.sin(mote.phase) * 0.2;
    ctx.save();
    ctx.translate(mote.x, mote.y);
    ctx.rotate(mote.phase * 0.4);
    ctx.globalAlpha = mote.life < 3 ? Math.max(0.2, mote.life / 3) : 1;
    ctx.fillStyle = mote.spilled ? '#b8fff1' : '#ffe99a';
    ctx.beginPath();
    ctx.moveTo(0, -mote.radius * 1.7 * pulse);
    ctx.lineTo(mote.radius * 0.75 * pulse, 0);
    ctx.lineTo(0, mote.radius * 1.7 * pulse);
    ctx.lineTo(-mote.radius * 0.75 * pulse, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawParticle(ctx: CanvasRenderingContext2D, particle: Particle): void {
    ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size * (particle.life / particle.maxLife), 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, projectile: Projectile): void {
    ctx.save();
    ctx.translate(projectile.x, projectile.y);
    ctx.fillStyle = projectile.color;
    ctx.globalAlpha = 0.18;
    ctx.beginPath();
    ctx.arc(0, 0, projectile.radius * 2.5, 0, TAU);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(0, 0, projectile.radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy): void {
    if (enemy.dead) return;
    ctx.save();
    ctx.translate(enemy.x, enemy.y);
    ctx.rotate(enemy.angle);
    const flash = enemy.hitFlash > 0.4;
    const health = enemy.hp / enemy.maxHp;

    if (enemy.kind === 'kite' && enemy.state === 'aim') {
      ctx.strokeStyle = `rgba(255, 158, 91, ${0.25 + (1 - enemy.stateTime / 0.75) * 0.65})`;
      ctx.lineWidth = 2;
      ctx.setLineDash([9, 8]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.max(100, Math.hypot(this.player.x - enemy.x, this.player.y - enemy.y)), 0);
      ctx.setLineDash([]);
      ctx.stroke();
    }
    if ((enemy.kind === 'inkpot' || enemy.kind === 'boss') && enemy.attackCooldown < 0.7) {
      ctx.strokeStyle = '#ff8cac';
      ctx.globalAlpha = 0.45 + Math.sin(this.visualTime * 22) * 0.25;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius + 12, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    if (enemy.kind === 'smudge') {
      ctx.fillStyle = flash ? '#fff2d4' : '#7e285c';
      ctx.strokeStyle = '#ef65ac';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let index = 0; index < 9; index += 1) {
        const angle = (index / 9) * TAU;
        const radius = enemy.radius * (0.85 + Math.sin(index * 4.7 + enemy.id) * 0.18);
        const x = Math.cos(angle) * radius;
        const y = Math.sin(angle) * radius;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#ffacd1';
      ctx.beginPath();
      ctx.arc(5, -3, 2.5, 0, TAU);
      ctx.fill();
    } else if (enemy.kind === 'kite') {
      ctx.fillStyle = flash ? '#fff2d4' : '#8b3e38';
      ctx.strokeStyle = '#ff9e5b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(enemy.radius * 1.3, 0);
      ctx.lineTo(-enemy.radius * 0.6, -enemy.radius * 0.8);
      ctx.lineTo(-enemy.radius * 0.2, 0);
      ctx.lineTo(-enemy.radius * 0.6, enemy.radius * 0.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (enemy.kind === 'inkpot') {
      ctx.rotate(this.visualTime * 0.6);
      ctx.fillStyle = flash ? '#fff2d4' : '#402b71';
      ctx.strokeStyle = '#ad83ff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(enemy.radius, 0);
      ctx.lineTo(0, enemy.radius);
      ctx.lineTo(-enemy.radius, 0);
      ctx.lineTo(0, -enemy.radius);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e2d2ff';
      ctx.fillRect(-3, -3, 6, 6);
    } else if (enemy.kind === 'siphon') {
      ctx.strokeStyle = flash ? '#fff2d4' : '#f06aba';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, enemy.radius - 3, 0, TAU);
      ctx.stroke();
      ctx.rotate(-this.visualTime * 2);
      ctx.lineWidth = 2;
      for (let index = 0; index < 3; index += 1) {
        ctx.rotate(TAU / 3);
        ctx.beginPath();
        ctx.moveTo(enemy.radius - 2, 0);
        ctx.lineTo(enemy.radius + 7, 0);
        ctx.stroke();
      }
    } else {
      ctx.rotate(this.visualTime * 0.2);
      ctx.strokeStyle = flash ? '#fff4ce' : '#ff6c9f';
      ctx.fillStyle = '#2a132d';
      ctx.lineWidth = 4;
      for (let index = 0; index < 8; index += 1) {
        ctx.rotate(TAU / 8);
        ctx.beginPath();
        ctx.ellipse(0, -39, 15, 29, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = '#09080e';
      ctx.beginPath();
      ctx.arc(0, 0, 32, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = '#ffc0d4';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, TAU);
      ctx.stroke();
    }
    ctx.restore();

    if (enemy.kind !== 'boss' && health < 1) {
      ctx.fillStyle = 'rgba(4, 10, 10, 0.7)';
      ctx.fillRect(enemy.x - enemy.radius, enemy.y - enemy.radius - 10, enemy.radius * 2, 3);
      ctx.fillStyle = '#ff9bbd';
      ctx.fillRect(enemy.x - enemy.radius, enemy.y - enemy.radius - 10, enemy.radius * 2 * health, 3);
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const player = this.player;
    if (player.invulnerable > 0 && Math.floor(this.visualTime * 16) % 2 === 0) ctx.globalAlpha = 0.38;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle + Math.PI / 2);
    const flap = this.reducedMotion ? 0 : Math.sin(this.visualTime * 18) * 3;

    ctx.fillStyle = 'rgba(255, 233, 154, 0.12)';
    ctx.beginPath();
    ctx.arc(0, 0, 31 + radianceTier(player.carried) * 3, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#88d9bd';
    ctx.strokeStyle = '#d8ffe9';
    ctx.lineWidth = 1.4;
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.scale(side, 1);
      ctx.beginPath();
      ctx.ellipse(11 + flap * 0.3, -4, 12 + flap, 17, -0.45, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#d8bd6c';
      ctx.beginPath();
      ctx.ellipse(9, 10, 8 + flap * 0.4, 11, 0.55, 0, TAU);
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#88d9bd';
    }
    ctx.fillStyle = '#fff0b0';
    ctx.beginPath();
    ctx.ellipse(0, 2, 4, 15, 0, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#fff0b0';
    ctx.beginPath();
    ctx.moveTo(-2, -11);
    ctx.quadraticCurveTo(-9, -20, -11, -16);
    ctx.moveTo(2, -11);
    ctx.quadraticCurveTo(9, -20, 11, -16);
    ctx.stroke();
    ctx.restore();
    ctx.globalAlpha = 1;

    const tier = radianceTier(player.carried);
    if (tier > 0) {
      ctx.strokeStyle = ['#8ed7bd', '#d5dd86', '#ffe38a', '#ffb876', '#ff91c8'][tier];
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.65;
      ctx.beginPath();
      ctx.arc(player.x, player.y, 24 + tier * 2, 0, TAU);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  }

  private drawOffscreenIndicator(
    target: { x: number; y: number },
    cameraX: number,
    cameraY: number,
    color: string,
  ): void {
    const screenX = target.x - cameraX;
    const screenY = target.y - cameraY;
    const margin = 58;
    if (screenX > margin && screenX < this.width - margin && screenY > margin && screenY < this.height - margin) return;
    const dx = screenX - this.width / 2;
    const dy = screenY - this.height / 2;
    const angle = Math.atan2(dy, dx);
    const scale = Math.min(
      Math.abs((this.width / 2 - margin) / (Math.cos(angle) || 0.0001)),
      Math.abs((this.height / 2 - margin) / (Math.sin(angle) || 0.0001)),
    );
    const x = this.width / 2 + Math.cos(angle) * scale;
    const y = this.height / 2 + Math.sin(angle) * scale;
    const ctx = this.context;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.9;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-7, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}
