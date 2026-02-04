
export enum WeaponType {
  FISTS = 'FISTS',
  KNIFE = 'KNIFE',
  BAT = 'BAT',
  PISTOL = 'PISTOL',
  SHOTGUN = 'SHOTGUN',
  RIFLE = 'RIFLE'
}

export enum EnemyState {
  PATROL = 'PATROL',
  CHASE = 'CHASE',
  PREPARE_ATTACK = 'PREPARE_ATTACK', // New state for attack delay
  ATTACK = 'ATTACK',
  STUNNED = 'STUNNED',
  DEAD = 'DEAD'
}

export enum EntityType {
  PLAYER = 'PLAYER',
  ENEMY = 'ENEMY'
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface WeaponDef {
  type: WeaponType;
  name: string;
  range: number;
  damage: number;
  fireRate: number; // ms between shots
  isMelee: boolean;
  ammo?: number; // Infinite if undefined
  projectileSpeed?: number;
  spread?: number; // For shotguns
  color: string;
}

export interface Entity {
  id: string;
  x: number;
  y: number;
  radius: number;
  angle: number; // radians
}

export interface Player extends Entity {
  weapon: WeaponInstance;
  hp: number;
  maxHp: number;
  lastAttackTime: number;
  attackAnimTimer: number; // frames remaining for attack animation
  walkAnimTimer: number; // For leg animation
}

export interface Enemy extends Entity {
  state: EnemyState;
  weapon: WeaponInstance;
  hp: number;
  patrolPath: Vec2[];
  currentPatrolIndex: number;
  lastSeenPlayer: Vec2 | null;
  detectionRadius: number;
  attackTimer: number;
  lastAttackTime: number;
  reactionTimer: number; // Frames to wait before attacking
  stunTimer: number;
  velocity: Vec2;
  attackAnimTimer: number; // frames remaining for attack animation
  walkAnimTimer: number; // For leg animation
}

export interface WeaponInstance {
  def: WeaponDef;
  currentAmmo: number;
}

export interface DroppedWeapon extends Entity {
  weapon: WeaponInstance;
  velocity: Vec2; // Sliding after drop/throw
  rotationSpeed: number;
}

export interface Projectile extends Entity {
  vx: number;
  vy: number;
  damage: number;
  ownerId: string; // 'player' or enemy ID
  color: string;
  isThrownWeapon: boolean; // Special case for right-click throw
  weaponInstance?: WeaponInstance; // If thrown, carries the weapon data
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: string;
  size: number;
  isStain?: boolean; // If true, stays on ground forever
}

export interface Wall {
  x: number;
  y: number;
  w: number;
  h: number;
}
