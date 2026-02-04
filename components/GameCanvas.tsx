
import React, { useEffect, useRef, useState, useCallback } from 'react';
import { 
  Player, Enemy, WeaponInstance, Projectile, 
  Particle, DroppedWeapon, Wall, EnemyState, 
  WeaponType, Entity 
} from '../types';
import { 
  CANVAS_WIDTH, CANVAS_HEIGHT, WORLD_WIDTH, WORLD_HEIGHT,
  PLAYER_SPEED, ENEMY_SPEED, ENEMY_CHASE_SPEED,
  WEAPONS, WALLS, RETICLE_MAX_DIST, FRICTION 
} from '../constants';

// --- Utility Functions ---
const dist = (a: {x: number, y: number}, b: {x: number, y: number}) => 
  Math.sqrt(Math.pow(b.x - a.x, 2) + Math.pow(b.y - a.y, 2));

// Improved Collision Logic
const resolveCollision = (entity: {x: number, y: number, radius: number}, wall: Wall) => {
    // Find the point on the rectangle closest to the circle center
    const closestX = Math.max(wall.x, Math.min(entity.x, wall.x + wall.w));
    const closestY = Math.max(wall.y, Math.min(entity.y, wall.y + wall.h));

    const dx = entity.x - closestX;
    const dy = entity.y - closestY;
    const distSq = dx * dx + dy * dy;

    // Overlap detected
    if (distSq < entity.radius * entity.radius) {
        const d = Math.sqrt(distSq);
        
        // Penetration vector direction
        let nx = dx;
        let ny = dy;
        let penetration = entity.radius - d;

        // Center is inside the rectangle
        if (d === 0) {
            // Find nearest edge to push out
            const dLeft = entity.x - wall.x;
            const dRight = (wall.x + wall.w) - entity.x;
            const dTop = entity.y - wall.y;
            const dBottom = (wall.y + wall.h) - entity.y;

            const min = Math.min(dLeft, dRight, dTop, dBottom);
            
            // Push towards the nearest edge
            if (min === dLeft) { nx = -1; ny = 0; penetration = dLeft + entity.radius; }
            else if (min === dRight) { nx = 1; ny = 0; penetration = dRight + entity.radius; }
            else if (min === dTop) { nx = 0; ny = -1; penetration = dTop + entity.radius; }
            else { nx = 0; ny = 1; penetration = dBottom + entity.radius; }
        } else {
            // Normalize
            nx /= d;
            ny /= d;
        }

        // Return the push vector
        return { x: nx * penetration, y: ny * penetration };
    }
    return null;
};

const checkCircleRectCollision = (circle: {x: number, y: number, radius: number}, rect: Wall) => {
  const closestX = Math.max(rect.x, Math.min(circle.x, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(circle.y, rect.y + rect.h));
  const distanceX = circle.x - closestX;
  const distanceY = circle.y - closestY;
  return (distanceX * distanceX) + (distanceY * distanceY) < (circle.radius * circle.radius);
};

// Check if a point is inside a cone/sector (for melee)
const isPointInSector = (point: {x: number, y: number}, origin: {x: number, y: number}, directionAngle: number, reach: number, spreadAngle: number) => {
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    const d2 = dx*dx + dy*dy;
    
    // Check distance squared against reach squared
    if (d2 > reach * reach) return false;
    
    const angleToPoint = Math.atan2(dy, dx);
    let angleDiff = angleToPoint - directionAngle;
    
    // Normalize to -PI to PI
    while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    
    return Math.abs(angleDiff) <= spreadAngle / 2;
};

const generateId = () => Math.random().toString(36).substr(2, 9);

export const GameCanvas: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  
  // Game State Refs
  const playerRef = useRef<Player>({
    id: 'player',
    x: 200,
    y: 200,
    radius: 12,
    angle: 0,
    weapon: { def: WEAPONS[WeaponType.FISTS], currentAmmo: 0 },
    hp: 1,
    maxHp: 1,
    lastAttackTime: 0,
    attackAnimTimer: 0,
    walkAnimTimer: 0
  });

  const enemiesRef = useRef<Enemy[]>([]);
  const projectilesRef = useRef<Projectile[]>([]);
  const droppedWeaponsRef = useRef<DroppedWeapon[]>([]);
  const particlesRef = useRef<Particle[]>([]);
  const bloodStainsRef = useRef<Particle[]>([]); 
  const keysRef = useRef<{ [key: string]: boolean }>({});
  const mouseRef = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
  const reticlePosRef = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
  const cameraRef = useRef<{ x: number, y: number }>({ x: 0, y: 0 });
  const gameStateRef = useRef<'PLAYING' | 'GAME_OVER' | 'VICTORY'>('PLAYING');

  const [uiState, setUiState] = useState({
    weaponName: 'FISTS',
    ammo: '∞',
    hp: 1,
    gameOver: false,
    victory: false,
    canPickup: false
  });

  const initGame = useCallback(() => {
    playerRef.current = {
      id: 'player',
      x: 200,
      y: 200,
      radius: 12,
      angle: 0,
      weapon: { def: WEAPONS[WeaponType.FISTS], currentAmmo: 0 },
      hp: 1,
      maxHp: 1,
      lastAttackTime: 0,
      attackAnimTimer: 0,
      walkAnimTimer: 0
    };

    const newEnemies: Enemy[] = [];
    const patrolRoutes = [
      [{x: 500, y: 200}, {x: 800, y: 200}],
      [{x: 400, y: 800}, {x: 400, y: 1100}],
      [{x: 1000, y: 1000}, {x: 1500, y: 1000}, {x: 1500, y: 1500}],
      [{x: 200, y: 1500}, {x: 600, y: 1500}],
      [{x: 1600, y: 200}, {x: 1600, y: 800}],
      [{x: 1200, y: 400}, {x: 1400, y: 400}],
    ];

    const enemyWeapons = [WeaponType.BAT, WeaponType.KNIFE, WeaponType.PISTOL, WeaponType.SHOTGUN];

    patrolRoutes.forEach((route, i) => {
        const start = route[0];
        const weaponType = enemyWeapons[i % enemyWeapons.length];
        const weaponDef = WEAPONS[weaponType];
        
        newEnemies.push({
            id: generateId(),
            x: start.x,
            y: start.y,
            radius: 14,
            angle: 0,
            weapon: { def: weaponDef, currentAmmo: weaponDef.ammo || 999 },
            hp: 1,
            state: EnemyState.PATROL,
            patrolPath: route,
            currentPatrolIndex: 0,
            lastSeenPlayer: null,
            detectionRadius: 400,
            attackTimer: 0,
            lastAttackTime: 0,
            reactionTimer: 0,
            stunTimer: 0,
            velocity: {x: 0, y: 0},
            attackAnimTimer: 0,
            walkAnimTimer: 0
        });
    });

    enemiesRef.current = newEnemies;
    projectilesRef.current = [];
    droppedWeaponsRef.current = [];
    particlesRef.current = [];
    bloodStainsRef.current = [];
    gameStateRef.current = 'PLAYING';
    
    droppedWeaponsRef.current.push({
      id: generateId(),
      x: 350,
      y: 250,
      radius: 10,
      angle: Math.random() * Math.PI * 2,
      weapon: { def: WEAPONS[WeaponType.KNIFE], currentAmmo: 0 },
      velocity: {x: 0, y: 0},
      rotationSpeed: 0
    });
    
    droppedWeaponsRef.current.push({
        id: generateId(),
        x: 600,
        y: 600,
        radius: 10,
        angle: Math.random() * Math.PI * 2,
        weapon: { def: WEAPONS[WeaponType.SHOTGUN], currentAmmo: 6 },
        velocity: {x: 0, y: 0},
        rotationSpeed: 0
      });

    setUiState({
        weaponName: 'FISTS',
        ammo: '∞',
        hp: 1,
        gameOver: false,
        victory: false,
        canPickup: false
    });
  }, []);

  useEffect(() => {
    initGame();
  }, [initGame]);

  const spawnBlood = (x: number, y: number, amount: number, direction: number, forceStain = false) => {
    for (let i = 0; i < amount; i++) {
        const speed = Math.random() * 4 + 1;
        const angle = direction + (Math.random() - 0.5) * 1.5;
        const isStainParticle = forceStain || Math.random() > 0.6;
        particlesRef.current.push({
            x, y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            life: 1.0, 
            maxLife: 1.0,
            color: Math.random() > 0.5 ? '#880000' : '#AA0000',
            size: Math.random() * 3 + 1,
            isStain: isStainParticle
        });
    }
  };

  const spawnImpact = (x: number, y: number) => {
      for (let i=0; i<5; i++) {
        particlesRef.current.push({
            x, y,
            vx: (Math.random() - 0.5) * 5,
            vy: (Math.random() - 0.5) * 5,
            life: 0.5,
            maxLife: 0.5,
            color: '#FFFFFF',
            size: 2,
            isStain: false
        });
      }
  }

  // --- Improved Entity Movement ---
  const moveEntityWithCollision = (entity: {x: number, y: number, radius: number}, dx: number, dy: number) => {
      // 1. Move X
      entity.x += dx;
      // Resolve Collisions after X move
      for (const wall of WALLS) {
          const push = resolveCollision(entity, wall);
          if (push) {
              entity.x += push.x;
          }
      }

      // 2. Move Y
      entity.y += dy;
      // Resolve Collisions after Y move
      for (const wall of WALLS) {
          const push = resolveCollision(entity, wall);
          if (push) {
              entity.y += push.y;
          }
      }
      
      // 3. Final safety pass
      for (const wall of WALLS) {
        const push = resolveCollision(entity, wall);
        if (push) {
            entity.x += push.x;
            entity.y += push.y;
        }
      }
  };

  // --- Input ---
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      keysRef.current[e.code] = true;
      if (e.code === 'Space') handlePickUp();
      if (e.code === 'KeyR' && gameStateRef.current !== 'PLAYING') initGame();
    };
    const handleKeyUp = (e: KeyboardEvent) => keysRef.current[e.code] = false;
    const handleMouseMove = (e: MouseEvent) => {
        const rect = canvasRef.current?.getBoundingClientRect();
        if (!rect) return;
        const centerX = rect.width / 2;
        const centerY = rect.height / 2;
        const dx = e.clientX - centerX;
        const dy = e.clientY - centerY;
        const distance = Math.sqrt(dx*dx + dy*dy);
        const clampedDistance = Math.min(distance, RETICLE_MAX_DIST);
        const angle = Math.atan2(dy, dx);
        reticlePosRef.current = {
            x: Math.cos(angle) * clampedDistance,
            y: Math.sin(angle) * clampedDistance
        };
        if (gameStateRef.current === 'PLAYING') playerRef.current.angle = angle;
        mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    const handleMouseDown = (e: MouseEvent) => {
        if (gameStateRef.current !== 'PLAYING') return;
        if (e.button === 0) attemptAttack(playerRef.current, true);
        else if (e.button === 2) { 
            e.preventDefault();
            throwWeapon(playerRef.current, true);
        }
    };
    const handleContextMenu = (e: MouseEvent) => e.preventDefault();

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('contextmenu', handleContextMenu);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [initGame]);

  // --- Game Logic ---
  const attemptAttack = (entity: Player | Enemy, isPlayer: boolean) => {
    const now = performance.now();
    if (now - entity.lastAttackTime < entity.weapon.def.fireRate) return;
    if (!entity.weapon.def.isMelee && entity.weapon.currentAmmo <= 0) return;

    entity.lastAttackTime = now;

    if (entity.weapon.def.isMelee) {
        entity.attackAnimTimer = 20; 
        const reach = entity.weapon.def.range;
        // Widen the hitbox to PI (180 degrees) to match visual swing and prevent "phantom misses"
        const spread = Math.PI; 
        
        if (isPlayer) {
            enemiesRef.current.forEach(enemy => {
                if (enemy.state === EnemyState.DEAD) return;
                // Add enemy radius to reach so we hit the "edge" of the enemy
                if (isPointInSector(enemy, entity, entity.angle, reach + enemy.radius, spread)) {
                    damageEnemy(enemy, entity.weapon.def.damage, entity.angle);
                }
            });
        } else {
            if (isPointInSector(playerRef.current, entity, entity.angle, reach + playerRef.current.radius, spread)) {
                damagePlayer(entity.weapon.def.damage);
            }
        }
    } else {
        entity.weapon.currentAmmo--;
        if (isPlayer) updateUI();
        const spawnProjectile = (angleOffset: number) => {
            const angle = entity.angle + angleOffset;
            const speed = entity.weapon.def.projectileSpeed || 15;
            projectilesRef.current.push({
                id: generateId(),
                x: entity.x + Math.cos(angle) * 25,
                y: entity.y + Math.sin(angle) * 25,
                radius: 3,
                angle: angle,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                damage: entity.weapon.def.damage,
                ownerId: entity.id,
                color: '#FFFF00',
                isThrownWeapon: false
            });
        };
        spawnProjectile(0);
        if (entity.weapon.def.spread) {
            spawnProjectile(entity.weapon.def.spread);
            spawnProjectile(-entity.weapon.def.spread);
        }
    }
  };

  const throwWeapon = (entity: Player | Enemy, isPlayer: boolean) => {
      if (entity.weapon.def.type === WeaponType.FISTS) return;
      const speed = 22; 
      projectilesRef.current.push({
          id: generateId(),
          x: entity.x,
          y: entity.y,
          radius: 12, 
          angle: entity.angle,
          vx: Math.cos(entity.angle) * speed,
          vy: Math.sin(entity.angle) * speed,
          damage: 100, 
          ownerId: entity.id,
          color: entity.weapon.def.color,
          isThrownWeapon: true,
          weaponInstance: entity.weapon
      });
      entity.weapon = { def: WEAPONS[WeaponType.FISTS], currentAmmo: 0 };
      if (isPlayer) updateUI();
  };

  const handlePickUp = () => {
    const player = playerRef.current;
    let closestIndex = -1;
    let closestDist = 45; 
    droppedWeaponsRef.current.forEach((dw, i) => {
        const d = dist(player, dw);
        if (d < closestDist) { closestDist = d; closestIndex = i; }
    });
    if (closestIndex !== -1) {
        const dropped = droppedWeaponsRef.current[closestIndex];
        const oldWeapon = player.weapon;
        player.weapon = dropped.weapon;
        droppedWeaponsRef.current.splice(closestIndex, 1);
        if (oldWeapon.def.type !== WeaponType.FISTS) {
            droppedWeaponsRef.current.push({
                id: generateId(),
                x: player.x,
                y: player.y,
                radius: 10,
                angle: Math.random() * 6.28,
                weapon: oldWeapon,
                velocity: { x: 0, y: 0},
                rotationSpeed: 0
            });
        }
        updateUI();
    }
  };

  const damageEnemy = (enemy: Enemy, damage: number, impactAngle: number) => {
      if (enemy.state === EnemyState.DEAD) return;
      spawnBlood(enemy.x, enemy.y, 10, impactAngle, true);
      enemy.hp -= damage;
      if (enemy.hp <= 0) {
          enemy.state = EnemyState.DEAD;
          // Drop weapon
          if (enemy.weapon.def.type !== WeaponType.FISTS) {
              droppedWeaponsRef.current.push({
                  id: generateId(),
                  x: enemy.x,
                  y: enemy.y,
                  radius: 10,
                  angle: enemy.angle,
                  weapon: enemy.weapon,
                  velocity: { 
                      x: Math.cos(impactAngle) * 4, 
                      y: Math.sin(impactAngle) * 4 
                  },
                  rotationSpeed: (Math.random() - 0.5) * 0.5
              });
              enemy.weapon = { def: WEAPONS[WeaponType.FISTS], currentAmmo: 0 };
          }
      }
  };

  const stunEnemy = (enemy: Enemy, impactAngle: number) => {
    if (enemy.state === EnemyState.DEAD) return;
    if (enemy.weapon.def.type !== WeaponType.FISTS) {
        droppedWeaponsRef.current.push({
            id: generateId(),
            x: enemy.x,
            y: enemy.y,
            radius: 10,
            angle: enemy.angle,
            weapon: enemy.weapon,
            velocity: { x: Math.cos(impactAngle) * 3, y: Math.sin(impactAngle) * 3 },
            rotationSpeed: (Math.random() - 0.5) * 0.5
        });
        enemy.weapon = { def: WEAPONS[WeaponType.FISTS], currentAmmo: 0 };
    }
    enemy.state = EnemyState.STUNNED;
    enemy.stunTimer = 180; 
    spawnImpact(enemy.x, enemy.y);
  };

  const damagePlayer = (damage: number) => {
      if (playerRef.current.hp <= 0) return;
      playerRef.current.hp -= damage;
      spawnBlood(playerRef.current.x, playerRef.current.y, 25, Math.random() * 6.28, true);
      if (playerRef.current.hp <= 0) {
        playerRef.current.hp = 0;
        gameStateRef.current = 'GAME_OVER';
        setUiState(s => ({...s, gameOver: true}));
      } else {
          setUiState(s => ({...s, hp: playerRef.current.hp}));
      }
  };

  const updateUI = () => {
      const w = playerRef.current.weapon;
      setUiState(s => ({...s, weaponName: w.def.name, ammo: w.def.isMelee ? '∞' : w.currentAmmo.toString()}));
  };

  // --- Rendering Helpers ---
  const drawCharacter = (
      ctx: CanvasRenderingContext2D, 
      x: number, y: number, angle: number, radius: number, 
      color: string, weapon: WeaponInstance, 
      attackTimer: number, walkTimer: number, isDead: boolean = false
    ) => {
      ctx.save();
      ctx.translate(x, y);
      
      // Swing Logic
      let renderAngle = angle;
      if (attackTimer > 0 && weapon.def.isMelee) {
          // Arc from -60deg to +60deg relative to facing
          const maxTime = 20;
          const progress = 1 - (attackTimer / maxTime);
          const sweep = Math.PI * 0.8; // Wide swing
          renderAngle = angle - (sweep/2) + (progress * sweep);
      }
      
      ctx.rotate(renderAngle);

      if (isDead) {
          // Draw Dead Body
          ctx.fillStyle = '#400';
          // Torso
          ctx.beginPath();
          ctx.ellipse(0, 0, radius, radius * 0.6, 0, 0, Math.PI * 2);
          ctx.fill();
          // Head
          ctx.beginPath();
          ctx.arc(radius * 0.8, radius * 0.3, radius * 0.5, 0, Math.PI * 2);
          ctx.fill();
          // Arm
          ctx.beginPath();
          ctx.moveTo(0, radius * 0.5);
          ctx.lineTo(radius, radius);
          ctx.strokeStyle = '#400';
          ctx.lineWidth = 6;
          ctx.stroke();
          ctx.restore();
          return;
      }

      // 1. Legs (animated by walkTimer)
      const footOffset = Math.sin(walkTimer * 0.2) * 6;
      ctx.fillStyle = '#222'; // Boots
      ctx.beginPath();
      ctx.ellipse(footOffset, -radius * 0.6, 6, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(-footOffset, radius * 0.6, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 2. Arms & Weapon
      let armExtension = 5;
      if (attackTimer > 0) {
          if (weapon.def.isMelee) {
              armExtension = 15; // Reach out for swing
          } else {
               armExtension = 5 - Math.sin(attackTimer * 0.5) * 5;
          }
      }

      const armX = armExtension;

      // Draw Weapon
      ctx.save();
      ctx.translate(armX + 15, 0); 
      if (weapon.def.type !== WeaponType.FISTS) {
        ctx.fillStyle = weapon.def.color;
        if (weapon.def.isMelee) {
            // Adjust visual length based on weapon range stats to match hitbox
            // subtract small buffer (e.g. 20) to account for arm position and body radius
            const visualLength = Math.max(20, weapon.def.range - 20);
            ctx.fillRect(0, -2, visualLength, 4); 
            ctx.fillStyle = '#654';
            ctx.fillRect(-5, -2, 10, 4);
        } else {
            ctx.fillRect(0, -3, 25, 6); // Barrel
            ctx.fillStyle = '#333';
            ctx.fillRect(-5, -2, 10, 4); // Grip
        }
      }
      ctx.restore();

      // 3. Arms 
      ctx.fillStyle = color; 
      ctx.strokeStyle = '#000'; 
      ctx.lineWidth = 1;
      
      // Right hand (Bottom)
      ctx.beginPath();
      ctx.moveTo(0, radius * 0.5); 
      ctx.lineTo(armX + 10, 5); 
      ctx.lineWidth = 6;
      ctx.strokeStyle = color; 
      ctx.stroke();

      // Left hand (Top)
      ctx.beginPath();
      ctx.moveTo(0, -radius * 0.5); 
      ctx.lineTo(armX + 10, -5); 
      ctx.stroke();

      // Hands
      const handColor = '#FCA'; 
      ctx.fillStyle = handColor;
      ctx.beginPath(); ctx.arc(armX + 10, 5, 4, 0, Math.PI*2); ctx.fill();
      ctx.beginPath(); ctx.arc(armX + 10, -5, 4, 0, Math.PI*2); ctx.fill();

      // 4. Body 
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      
      // 5. Head
      ctx.fillStyle = '#FCA'; 
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.arc(-2, 0, radius * 0.55, 0, Math.PI * 2); 
      ctx.fill();

      ctx.restore();
  };

  // --- Main Loop ---
  useEffect(() => {
    let animationFrameId: number;

    const gameLoop = () => {
        if (gameStateRef.current === 'PLAYING') update();
        draw();
        animationFrameId = requestAnimationFrame(gameLoop);
    };

    const update = () => {
        const player = playerRef.current;
        const enemies = enemiesRef.current;

        // Player Move
        let moveX = 0, moveY = 0;
        if (keysRef.current['KeyW'] || keysRef.current['ArrowUp']) moveY -= 1;
        if (keysRef.current['KeyS'] || keysRef.current['ArrowDown']) moveY += 1;
        if (keysRef.current['KeyA'] || keysRef.current['ArrowLeft']) moveX -= 1;
        if (keysRef.current['KeyD'] || keysRef.current['ArrowRight']) moveX += 1;
        if (moveX !== 0 || moveY !== 0) {
            const mag = Math.sqrt(moveX*moveX + moveY*moveY);
            moveX = (moveX / mag) * PLAYER_SPEED;
            moveY = (moveY / mag) * PLAYER_SPEED;
            player.walkAnimTimer++;
        }
        // Updated Collision Call
        moveEntityWithCollision(player, moveX, moveY);
        
        if (player.attackAnimTimer > 0) player.attackAnimTimer--;
        
        // Check Pickup
        let nearWeapon = false;
        for (const dw of droppedWeaponsRef.current) {
            if (dist(player, dw) < 40) { nearWeapon = true; break; }
        }
        if (nearWeapon !== uiState.canPickup) setUiState(s => ({...s, canPickup: nearWeapon}));

        // Projectiles
        for (let i = projectilesRef.current.length - 1; i >= 0; i--) {
            const p = projectilesRef.current[i];
            p.x += p.vx; p.y += p.vy;
            let hitWall = false;
            for(const wall of WALLS) {
                if (checkCircleRectCollision({x: p.x, y: p.y, radius: p.radius}, wall)) {
                    hitWall = true; spawnImpact(p.x, p.y);
                    if (p.isThrownWeapon && p.weaponInstance) {
                        droppedWeaponsRef.current.push({
                            id: generateId(), x: p.x - p.vx, y: p.y - p.vy,
                            radius: 10, angle: p.angle, weapon: p.weaponInstance,
                            velocity: { x: -p.vx * 0.3, y: -p.vy * 0.3}, rotationSpeed: (Math.random() - 0.5)
                        });
                    }
                    break;
                }
            }
            if (hitWall) { projectilesRef.current.splice(i, 1); continue; }

            let hitEntity = false;
            if (p.ownerId === 'player') {
                for (const enemy of enemies) {
                    if (enemy.state !== EnemyState.DEAD && dist(p, enemy) < enemy.radius + p.radius + 10) {
                        if (p.isThrownWeapon) {
                            stunEnemy(enemy, p.angle);
                             if (p.weaponInstance) {
                                droppedWeaponsRef.current.push({
                                    id: generateId(), x: enemy.x, y: enemy.y, radius: 10, angle: p.angle,
                                    weapon: p.weaponInstance, velocity: { x: -p.vx * 0.2, y: -p.vy * 0.2}, rotationSpeed: 0.2
                                });
                            }
                        } else damageEnemy(enemy, p.damage, p.angle);
                        hitEntity = true; break;
                    }
                }
            } else {
                if (dist(p, player) < player.radius + p.radius + 10) { damagePlayer(p.damage); hitEntity = true; }
            }
            if (hitEntity) projectilesRef.current.splice(i, 1);
            else if (p.x < -100 || p.x > WORLD_WIDTH + 100 || p.y < -100 || p.y > WORLD_HEIGHT + 100) projectilesRef.current.splice(i, 1);
        }

        // Enemies
        enemies.forEach(enemy => {
            if (enemy.state === EnemyState.DEAD) return;
            if (enemy.attackAnimTimer > 0) enemy.attackAnimTimer--;

            if (enemy.state === EnemyState.STUNNED) {
                enemy.stunTimer--;
                if (enemy.stunTimer <= 0) enemy.state = EnemyState.CHASE; 
                return;
            }

            const dToPlayer = dist(enemy, player);
            let canSee = false;
            let wallBlock = false;
            const midX = (enemy.x + player.x) / 2;
            const midY = (enemy.y + player.y) / 2;
            for(const wall of WALLS) { 
                // Simple raycast check for walls (sampling points)
                const samples = 5;
                for(let k=1; k<samples; k++) {
                    const tx = enemy.x + (player.x - enemy.x) * (k/samples);
                    const ty = enemy.y + (player.y - enemy.y) * (k/samples);
                    if (checkCircleRectCollision({x: tx, y: ty, radius: 2}, wall)) {
                        wallBlock = true; break;
                    }
                }
                if(wallBlock) break;
            }
            if (!wallBlock && dToPlayer < enemy.detectionRadius) canSee = true;

            if (canSee) {
                enemy.lastSeenPlayer = { x: player.x, y: player.y };
                if (enemy.state === EnemyState.PATROL) enemy.state = EnemyState.CHASE;
            }

            let eMoveX = 0, eMoveY = 0;

            if (enemy.state === EnemyState.PATROL) {
                const target = enemy.patrolPath[enemy.currentPatrolIndex];
                if (dist(enemy, target) < 5) enemy.currentPatrolIndex = (enemy.currentPatrolIndex + 1) % enemy.patrolPath.length;
                else {
                    const angle = Math.atan2(target.y - enemy.y, target.x - enemy.x);
                    enemy.angle = angle;
                    eMoveX = Math.cos(angle) * ENEMY_SPEED;
                    eMoveY = Math.sin(angle) * ENEMY_SPEED;
                    enemy.walkAnimTimer++;
                }
            } else if (enemy.state === EnemyState.CHASE) {
                if (enemy.lastSeenPlayer) {
                    const angle = Math.atan2(enemy.lastSeenPlayer.y - enemy.y, enemy.lastSeenPlayer.x - enemy.x);
                    enemy.angle = angle;
                    eMoveX = Math.cos(angle) * ENEMY_CHASE_SPEED;
                    eMoveY = Math.sin(angle) * ENEMY_CHASE_SPEED;
                    enemy.walkAnimTimer++;
                    
                    if (dToPlayer < enemy.weapon.def.range && canSee) {
                        enemy.state = EnemyState.PREPARE_ATTACK;
                        // Reduced reaction time to 0.3s (approx 18 frames)
                        enemy.reactionTimer = 18; 
                    }
                }
            } else if (enemy.state === EnemyState.PREPARE_ATTACK) {
                enemy.angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
                enemy.reactionTimer--;
                if (dToPlayer > enemy.weapon.def.range * 1.5 || !canSee) {
                    enemy.state = EnemyState.CHASE;
                }
                if (enemy.reactionTimer <= 0) {
                    enemy.state = EnemyState.ATTACK;
                }
            } else if (enemy.state === EnemyState.ATTACK) {
                enemy.angle = Math.atan2(player.y - enemy.y, player.x - enemy.x);
                if (dToPlayer > enemy.weapon.def.range * 1.5 || !canSee) {
                    enemy.state = EnemyState.CHASE;
                } else {
                    attemptAttack(enemy, false);
                }
            }
            // Updated Collision Call
            if (eMoveX !== 0 || eMoveY !== 0) moveEntityWithCollision(enemy, eMoveX, eMoveY);
        });

        // Dropped Weapons
        droppedWeaponsRef.current.forEach(dw => {
            dw.x += dw.velocity.x; dw.y += dw.velocity.y;
            dw.velocity.x *= FRICTION; dw.velocity.y *= FRICTION;
            if (Math.abs(dw.velocity.x) < 0.1) dw.velocity.x = 0;
            if (Math.abs(dw.velocity.y) < 0.1) dw.velocity.y = 0;
             for (const wall of WALLS) {
                const push = resolveCollision(dw, wall);
                if (push) {
                    dw.x += push.x; dw.y += push.y;
                    dw.velocity.x *= -0.5; dw.velocity.y *= -0.5;
                }
            }
        });

        // Particles
        for (let i = particlesRef.current.length - 1; i >= 0; i--) {
            const p = particlesRef.current[i];
            if (p.isStain) {
                p.x += p.vx; p.y += p.vy;
                p.vx *= 0.8; p.vy *= 0.8;
                if (Math.abs(p.vx) < 0.01 && Math.abs(p.vy) < 0.01) {
                    bloodStainsRef.current.push(p);
                    particlesRef.current.splice(i, 1);
                }
            } else {
                p.x += p.vx; p.y += p.vy;
                p.life -= 0.05;
                if (p.life <= 0) particlesRef.current.splice(i, 1);
            }
        }
        
        const livingEnemies = enemies.filter(e => e.state !== EnemyState.DEAD).length;
        if (livingEnemies === 0 && !uiState.victory) {
            setUiState(s => ({...s, victory: true}));
            gameStateRef.current = 'VICTORY';
        }
    };

    const draw = () => {
        const canvas = canvasRef.current;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
            canvas.width = window.innerWidth;
            canvas.height = window.innerHeight;
        }

        const targetCamX = playerRef.current.x - canvas.width / 2;
        const targetCamY = playerRef.current.y - canvas.height / 2;
        cameraRef.current.x += (targetCamX - cameraRef.current.x) * 0.1;
        cameraRef.current.y += (targetCamY - cameraRef.current.y) * 0.1;

        // Background
        ctx.fillStyle = '#050505';
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.save();
        ctx.translate(-cameraRef.current.x, -cameraRef.current.y);

        // Draw Map Floor Grid
        ctx.strokeStyle = '#222';
        ctx.lineWidth = 2;
        const gridSize = 80;
        const startX = Math.floor(cameraRef.current.x / gridSize) * gridSize;
        const startY = Math.floor(cameraRef.current.y / gridSize) * gridSize;
        ctx.beginPath();
        for (let x = startX; x < cameraRef.current.x + canvas.width; x += gridSize) {
            ctx.moveTo(x, cameraRef.current.y); ctx.lineTo(x, cameraRef.current.y + canvas.height);
        }
        for (let y = startY; y < cameraRef.current.y + canvas.height; y += gridSize) {
            ctx.moveTo(cameraRef.current.x, y); ctx.lineTo(cameraRef.current.x + canvas.width, y);
        }
        ctx.stroke();

        // Draw Blood Stains
        bloodStainsRef.current.forEach(p => {
            ctx.fillStyle = p.color;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size * 2, 0, Math.PI*2);
            ctx.fill();
        });

        // Draw Dropped Weapons
        droppedWeaponsRef.current.forEach(dw => {
             ctx.save();
             ctx.translate(dw.x, dw.y);
             ctx.rotate(dw.angle);
             ctx.fillStyle = '#000'; ctx.globalAlpha=0.5;
             ctx.fillRect(-6, 2, 16, 4); // Shadow
             ctx.globalAlpha=1;
             ctx.fillStyle = dw.weapon.def.color;
             ctx.fillRect(-8, -2, 16, 4);
             ctx.strokeStyle = '#FFF';
             ctx.lineWidth = 1;
             ctx.strokeRect(-8, -2, 16, 4);
             ctx.restore();
        });

        // Draw Dead Enemies
        enemiesRef.current.forEach(enemy => {
             if (enemy.state === EnemyState.DEAD) {
                 drawCharacter(ctx, enemy.x, enemy.y, enemy.angle, enemy.radius, '#888', enemy.weapon, 0, 0, true);
             }
        });

        // Draw Live Enemies
        enemiesRef.current.forEach(enemy => {
            if (enemy.state !== EnemyState.DEAD) {
                drawCharacter(ctx, enemy.x, enemy.y, enemy.angle, enemy.radius, '#FFF', enemy.weapon, enemy.attackAnimTimer, enemy.walkAnimTimer, false);
                
                if (enemy.state === EnemyState.PREPARE_ATTACK) {
                    ctx.fillStyle = '#FF0';
                    ctx.font = 'bold 24px monospace';
                    ctx.fillText('!', enemy.x - 5, enemy.y - 30);
                } else if (enemy.state === EnemyState.STUNNED) {
                    ctx.strokeStyle = '#FF0';
                    ctx.beginPath(); ctx.arc(enemy.x, enemy.y, 25, 0, Math.PI*2); ctx.stroke();
                }
            }
        });

        // Draw Player
        if (playerRef.current.hp > 0) {
            drawCharacter(ctx, playerRef.current.x, playerRef.current.y, playerRef.current.angle, playerRef.current.radius, '#0FF', playerRef.current.weapon, playerRef.current.attackAnimTimer, playerRef.current.walkAnimTimer, false);
        }

        // Draw Walls (Pseudo 3D)
        for (const wall of WALLS) {
            const depth = 20;
            ctx.fillStyle = '#222';
            ctx.fillRect(wall.x, wall.y + wall.h, wall.w, depth); 
            ctx.fillStyle = '#444'; 
            ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
            ctx.strokeStyle = '#666'; 
            ctx.lineWidth = 2;
            ctx.strokeRect(wall.x, wall.y, wall.w, wall.h);
        }

        // Draw Projectiles
        projectilesRef.current.forEach(p => {
            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.angle);
            if (p.isThrownWeapon) {
                 ctx.fillStyle = p.color;
                 ctx.fillRect(-8, -2, 16, 4);
            } else {
                ctx.fillStyle = p.color;
                ctx.beginPath(); ctx.arc(0, 0, p.radius, 0, Math.PI * 2); ctx.fill();
                ctx.strokeStyle = p.color; ctx.globalAlpha = 0.3; ctx.lineWidth = 2;
                ctx.beginPath(); ctx.moveTo(0,0); ctx.lineTo(-p.vx * 3, -p.vy * 3); ctx.stroke();
                ctx.globalAlpha = 1;
            }
            ctx.restore();
        });

        particlesRef.current.forEach(p => {
            if (!p.isStain) {
                ctx.fillStyle = p.color;
                ctx.globalAlpha = p.life;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fill();
            }
        });
        ctx.globalAlpha = 1;

        ctx.restore();

        // Vignette
        const gradient = ctx.createRadialGradient(canvas.width/2, canvas.height/2, canvas.height/3, canvas.width/2, canvas.height/2, canvas.height);
        gradient.addColorStop(0, 'rgba(0,0,0,0)');
        gradient.addColorStop(1, 'rgba(0,0,0,0.6)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        // Draw Reticle
        const centerX = canvas.width / 2;
        const centerY = canvas.height / 2;
        const retX = centerX + reticlePosRef.current.x;
        const retY = centerY + reticlePosRef.current.y;
        
        ctx.strokeStyle = '#FF00FF';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(retX, retY, 8, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(retX - 12, retY); ctx.lineTo(retX + 12, retY); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(retX, retY - 12); ctx.lineTo(retX, retY + 12); ctx.stroke();
    };

    animationFrameId = requestAnimationFrame(gameLoop);
    return () => cancelAnimationFrame(animationFrameId);
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden cursor-none font-mono">
      <canvas ref={canvasRef} className="block" />
      
      {/* HUD */}
      <div className="absolute top-4 left-4 p-4 text-white pointer-events-none select-none z-10">
        <h1 className="text-4xl font-bold tracking-widest text-cyan-400 drop-shadow-[0_0_5px_rgba(0,255,255,0.8)]">NEON VENDETTA</h1>
        <div className="mt-4 text-xl">
             <div className="flex items-center gap-2">
                 <span className="text-gray-400">WEAPON:</span>
                 <span className="text-yellow-400 font-bold">{uiState.weaponName}</span>
             </div>
             <div className="flex items-center gap-2">
                 <span className="text-gray-400">AMMO:</span>
                 <span className="text-red-400 font-bold">{uiState.ammo}</span>
             </div>
        </div>
      </div>

      <div className="absolute bottom-4 left-4 text-white/50 text-sm pointer-events-none select-none z-10">
          <p>[WASD] or [ARROWS] MOVE • [L-CLICK] ATTACK • [R-CLICK] THROW</p>
          <p>{uiState.canPickup ? <span className="text-yellow-400 font-bold animate-pulse">[SPACE] PICK UP WEAPON</span> : '[SPACE] PICK UP WEAPON'} • [R] RESTART</p>
      </div>

      {uiState.gameOver && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-white z-50">
              <h2 className="text-6xl font-bold text-red-600 tracking-widest mb-4 glitch-text">YOU DIED</h2>
              <p className="text-xl text-gray-300">PRESS [R] TO RESTART</p>
          </div>
      )}
       {uiState.victory && (
          <div className="absolute inset-0 bg-black/80 flex flex-col items-center justify-center text-white z-50">
              <h2 className="text-6xl font-bold text-green-500 tracking-widest mb-4">AREA CLEARED</h2>
              <p className="text-xl text-gray-300">PRESS [R] TO REPLAY</p>
          </div>
      )}
    </div>
  );
};
