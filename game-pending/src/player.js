// Owns player movement, collision with walkable surfaces/ladders, jump buffering,
// stomp checks, teleport triggering, and Boots glide movement.
import { customization, game, keys, mirrorQueue, player, powerUps, remote, setPlayerFaceMood, states, touches, world } from "./state.js";
import { BUTTON_BITS } from "../../shared/protocol.js";
import { groundAt, ladderAt, ladderEntryAt, ladderExitSurfaceAt, landingSurfaceAt, oppositeTeleport, teleportAt } from "./terrain.js";
import { playJump } from "./audio.js";
import { bootsGlideMax, primaryPowerLevel } from "./powerups.js";

function remotePressed(mask) {
  return ((remote.held | remote.latched) & mask) !== 0;
}

export function inputAxis() {
  let axis = 0;
  if (keys.has("arrowleft") || keys.has("a")) axis -= 1;
  if (keys.has("arrowright") || keys.has("d")) axis += 1;

  if (remotePressed(BUTTON_BITS.LEFT)) axis -= 1;
  if (remotePressed(BUTTON_BITS.RIGHT)) axis += 1;

  for (const zone of touches.values()) {
    if (zone === "left") axis -= 1;
    if (zone === "right") axis += 1;
  }

  return Math.max(-1, Math.min(1, axis));
}

function verticalAxis() {
  let axis = 0;
  if (keys.has("arrowup") || keys.has("w")) axis -= 1;
  if (keys.has("arrowdown") || keys.has("s")) axis += 1;

  if (remotePressed(BUTTON_BITS.UP)) axis -= 1;
  if (remotePressed(BUTTON_BITS.DOWN)) axis += 1;

  for (const zone of touches.values()) {
    if (zone === "jump") axis -= 1;
    if (zone === "duck") axis += 1;
  }

  return Math.max(-1, Math.min(1, axis));
}

export function isDucking() {
  if (game.state !== states.PLAYING) return false;
  if (player.climbing) return false;
  if (!player.onGround) return false;
  if (keys.has("arrowdown") || keys.has("s")) return true;
  if (remotePressed(BUTTON_BITS.DOWN)) return true;
  for (const zone of touches.values()) {
    if (zone === "duck") return true;
  }
  return false;
}

export function jump() {
  player.vy = -jumpImpulse();
  player.onGround = false;
  player.surfaceId = "";
  player.climbing = false;
  player.coyoteTimer = 0;
  player.jumpBuffer = 0;
  playJump();
  markMirrorAction("jump");
}

function midAirJump() {
  player.vy = -jumpImpulse();
  player.onGround = false;
  player.surfaceId = "";
  player.climbing = false;
  player.coyoteTimer = 0;
  player.jumpBuffer = 0;
  player.airJumpsRemaining = Math.max(0, player.airJumpsRemaining - 1);
  player.bootsPulseTimer = 0.28;
}

export function jumpImpulse() {
  return player.jumpPower * (powerUps.bootsLevel ? Math.SQRT2 : 1);
}

export function canStomp(enemy) {
  if (enemy.family === "mirror") return false;
  if (enemy.family === "ghost") return false;
  if (!powerUps.bootsLevel || player.vy <= 160) return false;
  const enemyTop = enemy.y - enemy.radius;
  const previousFeet = player.previousY;
  const currentFeet = player.y;
  const crossedHead = previousFeet <= enemyTop + 4 && currentFeet >= enemyTop - 2;
  const nearEnemyHead = currentFeet <= enemy.y - enemy.radius * 0.2;
  const horizontallyCentered = Math.abs(player.x - enemy.x) <= enemy.radius * 0.72;
  return crossedHead && nearEnemyHead && horizontallyCentered;
}

export function playerDistanceTo(point) {
  const px = player.x;
  const py = player.y - player.height * (isDucking() ? 0.25 : 0.45);
  return Math.hypot(px - point.x, py - point.y);
}

export function applyPlayerMovement(dt, groundAt) {
  const ducking = isDucking();
  const axis = inputAxis();
  const wasOnGround = player.onGround;
  const ladder = ladderAt(player.x, player.y - player.height * 0.48);
  const climbAxis = verticalAxis();
  const ladderEntry = climbAxis > 0 && wasOnGround ? ladderEntryAt(player.x, player.y) : null;
  const activeLadder = ladder || ladderEntry;
  player.bootsPulseTimer = Math.max(0, player.bootsPulseTimer - dt);
  if (activeLadder && climbAxis !== 0) {
    player.climbing = true;
    player.onGround = false;
    player.surfaceId = "";
    player.vx *= 0.65;
    player.x += (activeLadder.x - player.x) * Math.min(1, dt * 8);
    if (ladderEntry) {
      const lowerEnd = activeLadder.y + activeLadder.height;
      const upperEnd = activeLadder.y;
      const targetY = Math.abs(player.y - lowerEnd) < Math.abs(player.y - upperEnd)
        ? lowerEnd
        : upperEnd;
      if (Math.abs(player.y - targetY) > 3) {
        player.y += Math.sign(targetY - player.y) * Math.min(10, Math.abs(targetY - player.y));
      }
    }
  }

  if (axis !== 0) {
    const hasteMultiplier = powerUps.hasteLevel ? 1 + powerUps.hasteLevel * 0.12 : 1;
    player.vx += axis * player.speed * hasteMultiplier * (ducking ? 0.45 : 1) * dt;
    player.facing = axis > 0 ? 1 : -1;
  } else {
    player.vx *= Math.pow(world.friction, dt * 60);
  }

  if (game.jumpRequested) {
    player.jumpBuffer = 0.12;
    game.jumpRequested = false;
  } else {
    player.jumpBuffer = Math.max(0, player.jumpBuffer - dt);
  }

  if (player.onGround) {
    player.coyoteTimer = 0.09;
  } else {
    player.coyoteTimer = Math.max(0, player.coyoteTimer - dt);
  }

  if (game.dashRequested) {
    game.dashRequested = false;
    if (player.onGround && powerUps.dashCharges > 0 && !player.dashing) {
      player.dashing = true;
      player.dashTimer = 0.15;
      player.dashDirection = player.facing;
      player.invulnerableFor = Math.max(player.invulnerableFor, 0.15);
      powerUps.dashCharges -= 1;
    }
  }

  if (!ducking && player.jumpBuffer > 0) {
    if (player.onGround || player.coyoteTimer > 0) {
      jump();
    } else if (!player.climbing && player.airJumpsRemaining > 0) {
      midAirJump();
    }
  }

  if (player.dashing) {
    player.dashTimer -= dt;
    player.vx = player.dashDirection * 1340;
    if (player.dashTimer <= 0) {
      player.dashing = false;
    }
  }

  // Glide is computed after jump handling so holding X cannot flatten a newly
  // triggered ground or mid-air jump.
  const gliding = canRocketGlide();
  const maxSpeed = gliding ? 430 : ducking ? 145 : 360;
  player.vx = Math.max(-maxSpeed, Math.min(maxSpeed, player.vx));

  if (world.mudZones.length > 0 && player.onGround) {
    for (const zone of world.mudZones) {
      if (player.x > zone.x && player.x < zone.x + zone.width
        && player.y >= zone.y - 4 && player.y <= zone.y + zone.height + 4) {
        player.vx *= 0.6;
        break;
      }
    }
  }

  player.previousY = player.y;
  if (player.climbing) {
    player.vy = climbAxis * 190;
    player.jumpBuffer = 0;
    if (!ladder || (climbAxis === 0 && !keys.has("arrowup") && !keys.has("w") && !keys.has("arrowdown") && !keys.has("s")
      && !(remote.held & (BUTTON_BITS.UP | BUTTON_BITS.DOWN)))) {
      player.vy = 0;
    }
  } else if (gliding) {
    powerUps.bootsGlideCharge = Math.max(0, powerUps.bootsGlideCharge - dt);
    powerUps.bootsGlideCooldown = 5;
    player.vy = Math.min(Math.max(player.vy, -80), 38);
  } else {
    player.vy += world.gravity * dt;
  }
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  wrapPlayerIfNeeded();
  player.y = Math.max(80, Math.min(world.height - 40, player.y));

  const ladderExit = player.climbing ? ladderExitSurfaceAt(activeLadder, player.x, player.y, climbAxis) : null;
  const landing = ladderExit || (player.climbing ? null : landingSurfaceAt(player.x, player.previousY, player.y, wasOnGround, player.surfaceId));
  if (landing) {
    player.y = landing.y;
    player.vy = 0;
    player.onGround = true;
    player.surfaceId = landing.surfaceId;
    player.climbing = false;
    player.airJumpsRemaining = primaryPowerLevel(powerUps.bootsLevel);
  } else {
    player.onGround = false;
    player.surfaceId = "";
    if (player.climbing && !ladderAt(player.x, player.y - player.height * 0.48)) {
      player.climbing = false;
    }
  }

  recordMirrorSnapshot();
}

function canRocketGlide() {
  if (bootsGlideMax() <= 0 || powerUps.bootsGlideCharge <= 0) return false;
  if (player.onGround || player.climbing) return false;
  // Wait until the current jump reaches apex before held X becomes glide.
  if (player.vy < 0) return false;
  return jumpHeld();
}

function jumpHeld() {
  if (keys.has("x")) return true;
  if (remote.held & BUTTON_BITS.A) return true;
  for (const zone of touches.values()) {
    if (zone === "jump") return true;
  }
  return false;
}

function wrapPlayerIfNeeded() {
  const edgePadding = 28;
  player.x = Math.max(edgePadding, Math.min(world.width - edgePadding, player.x));
  if (game.teleportPhase !== "idle") return;
  if (game.wrapTimer > 0) return;

  const teleport = teleportAt(player.x, player.y - player.height * 0.5);
  if (!teleport) {
    return;
  }

  const destination = oppositeTeleport(teleport);
  if (!destination) return;

  game.wrapFromX = player.x;
  game.wrapFromY = player.y - player.height * 0.5;
  const destinationX = destination.side === "left"
    ? destination.x + destination.width / 2 + 34
    : destination.x - destination.width / 2 - 34;
  const destinationY = groundAt(destinationX);
  game.wrapToX = destinationX;
  game.wrapToY = destinationY - player.height * 0.5;
  game.teleportPhase = "zoomOut";
  game.teleportTimer = 0;
  game.teleportDuration = 0.85;
  game.teleportFromX = player.x;
  game.teleportFromY = player.y;
  game.teleportToX = destinationX;
  game.teleportToY = destinationY;
  game.teleportMoved = false;
  setPlayerFaceMood("surprised", 1.6, 4);
  player.vy = 0;
  player.vx = 0;
  player.climbing = false;
  game.wrapTimer = 0.36;
}

const MIRROR_RECORD_INTERVAL = 0.1;
const MIRROR_QUEUE_MAX = 20;

let lastMirrorRecordTime = 0;

function recordMirrorSnapshot() {
  const now = performance.now() / 1000;
  if (now - lastMirrorRecordTime < MIRROR_RECORD_INTERVAL) return;
  lastMirrorRecordTime = now;
  mirrorQueue.push({
    timestamp: now,
    x: player.x,
    y: player.y,
    jumped: false,
    shot: false,
  });
  while (mirrorQueue.length > MIRROR_QUEUE_MAX) mirrorQueue.shift();
}

function markMirrorAction(type) {
  if (mirrorQueue.length === 0) return;
  const last = mirrorQueue[mirrorQueue.length - 1];
  if (type === "jump") last.jumped = true;
  if (type === "shot") last.shot = true;
}

export function markMirrorShot() {
  markMirrorAction("shot");
}
