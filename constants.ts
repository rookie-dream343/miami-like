import { WeaponDef, WeaponType } from './types';

export const CANVAS_WIDTH = window.innerWidth;
export const CANVAS_HEIGHT = window.innerHeight;

// Reduced speeds for better control and pacing
export const PLAYER_SPEED = 3.0; // Reduced from 4.5
export const ENEMY_SPEED = 1.2; // Reduced from 2.0 (Slow patrol)
export const ENEMY_CHASE_SPEED = 2.0; // Reduced from 2.8 (Manageable chase)
export const FRICTION = 0.85; 

export const RETICLE_MAX_DIST = 250; 

export const WORLD_WIDTH = 2000;
export const WORLD_HEIGHT = 2000;

export const WEAPONS: Record<WeaponType, WeaponDef> = {
  [WeaponType.FISTS]: {
    type: WeaponType.FISTS,
    name: "FISTS",
    range: 40,
    damage: 10,
    fireRate: 400, // Slower punches
    isMelee: true,
    color: '#CCCCCC'
  },
  [WeaponType.KNIFE]: {
    type: WeaponType.KNIFE,
    name: "KNIFE",
    range: 50,
    damage: 100,
    fireRate: 500,
    isMelee: true,
    color: '#00FFFF'
  },
  [WeaponType.BAT]: {
    type: WeaponType.BAT,
    name: "BASEBALL BAT",
    range: 70,
    damage: 100,
    fireRate: 700,
    isMelee: true,
    color: '#AA88FF'
  },
  [WeaponType.PISTOL]: {
    type: WeaponType.PISTOL,
    name: "SILENCED PISTOL",
    range: 600,
    damage: 100,
    fireRate: 600, // Slower fire rate
    isMelee: false,
    ammo: 12,
    projectileSpeed: 12, // Much slower bullets (was 18)
    color: '#FFFF00'
  },
  [WeaponType.SHOTGUN]: {
    type: WeaponType.SHOTGUN,
    name: "PUMP SHOTGUN",
    range: 400,
    damage: 100,
    fireRate: 1200, // Very deliberate pump action
    isMelee: false,
    ammo: 6,
    projectileSpeed: 10, // Slow buckshot (was 15)
    spread: 0.3,
    color: '#FF0000'
  },
  [WeaponType.RIFLE]: {
    type: WeaponType.RIFLE,
    name: "ASSAULT RIFLE",
    range: 800,
    damage: 100,
    fireRate: 150,
    isMelee: false,
    ammo: 30,
    projectileSpeed: 16, // Reduced from 22
    color: '#00FF00'
  }
};

export const WALLS = [
  // Outer Box
  { x: -50, y: -50, w: WORLD_WIDTH + 100, h: 50 },
  { x: -50, y: WORLD_HEIGHT, w: WORLD_WIDTH + 100, h: 50 },
  { x: -50, y: 0, w: 50, h: WORLD_HEIGHT },
  { x: WORLD_WIDTH, y: 0, w: 50, h: WORLD_HEIGHT },
  
  // Internal Structures - More solid blocks
  { x: 400, y: 400, w: 200, h: 50 },
  { x: 400, y: 450, w: 50, h: 300 },
  
  { x: 1000, y: 200, w: 50, h: 500 },
  { x: 1200, y: 600, w: 400, h: 50 },

  { x: 200, y: 1200, w: 600, h: 50 },
  { x: 800, y: 1000, w: 50, h: 250 },
  
  { x: 1400, y: 1200, w: 200, h: 200 },
];