// Optional game-side control API for the network INDEX avatar. The game itself
// never depends on INDEX; the demo is a small scripted bot and normal input
// always takes control back immediately.
import { enemies, game, keys, player, powerUps, states } from "./state.js";
import { beginNewGame, chooseLevelPowerUp, choosePowerChoice, resumeGame } from "./level.js";
import { shoot } from "./projectiles.js";
import { groundAt } from "./terrain.js";

let demoActive = false;
let lastDemoTime = 0;
let lastState = game.state;
let lastEnemies = game.enemiesRemaining;
let defeated = 0;

function emit(type, extra = {}) {
  try {
    if (typeof CustomEvent === "function" && typeof dispatchEvent === "function") {
      dispatchEvent(new CustomEvent("gamePending:event", { detail: { v: 1, type, ...extra } }));
    }
  } catch {}
}

function stopDemo(reason = "api") {
  if (!demoActive) return false;
  demoActive = false;
  keys.delete("arrowright");
  emit("state", { state: game.state, demo: false, label: reason });
  return true;
}

function startDemo() {
  if (game.state === states.PAUSED) resumeGame();
  if (game.state === states.LEVEL_COMPLETE) chooseLevelPowerUp(0);
  if (game.state === states.POWER_CHOICE) choosePowerChoice(0);
  if (game.state !== states.PLAYING) beginNewGame();
  demoActive = true;
  lastDemoTime = performance.now();
  keys.add("arrowright");
  emit("state", { state: game.state, demo: true, label: "demo" });
  return true;
}

function restartDemo() {
  demoActive = true;
  lastDemoTime = performance.now();
  beginNewGame();
  keys.add("arrowright");
  emit("state", { state: game.state, demo: true, label: "restart" });
  return true;
}

function demoStep(now) {
  const dt = Math.min(0.05, Math.max(0, (now - lastDemoTime) / 1000));
  lastDemoTime = now;

  if (game.state === states.GAME_OVER) {
    stopDemo("gameover");
    return;
  }
  if (game.state === states.LEVEL_COMPLETE) {
    chooseLevelPowerUp(0);
    keys.add("arrowright");
    return;
  }
  if (game.state === states.POWER_CHOICE) {
    choosePowerChoice(0);
    keys.add("arrowright");
    return;
  }
  if (game.state !== states.PLAYING) return;

  // Hold right, but keep the key set explicit in case a menu transition cleared it.
  keys.add("arrowright");

  const floor = groundAt(player.x);
  const ahead = groundAt(player.x + 96);
  if (player.onGround && ahead < floor - 26) {
    game.jumpRequested = true;
  }

  let target = null;
  let targetDistance = Infinity;
  for (const enemy of enemies) {
    if (!enemy.alive) continue;
    const dx = enemy.x - player.x;
    const dy = enemy.y - (player.y - player.height * 0.5);
    const distance = Math.hypot(dx, dy);
    if (distance > 900 || Math.abs(dy) > 170) continue;
    if (distance < targetDistance) {
      targetDistance = distance;
      target = enemy;
    }
  }

  if (target) {
    player.facing = target.x >= player.x ? 1 : -1;
    if (player.shootCooldown <= 0) shoot();
    // Close enemies are also hopped over while the gun cools down.
    if (targetDistance < 150 && Math.abs(target.y - player.y) < 110 && player.onGround) {
      game.jumpRequested = true;
    }
  }

  // A tiny idle hop now and then keeps the demo looking alive between fights.
  if (player.onGround && Math.random() < dt * 0.35) game.jumpRequested = true;
}

function observe() {
  if (game.state !== lastState) {
    if (game.state === states.GAME_OVER) {
      emit("gameover", { score: defeated, level: game.level, label: "gameOver" });
    } else if (game.state === states.LEVEL_COMPLETE) {
      emit("win", { score: defeated, level: game.level, label: "level-complete" });
    } else if (game.state === states.PLAYING) {
      emit("state", { state: game.state, level: game.level, demo: demoActive });
    }
    lastState = game.state;
  }

  if (game.enemiesRemaining < lastEnemies) {
    defeated += lastEnemies - game.enemiesRemaining;
    const cleared = game.enemiesRemaining === 0;
    if (defeated % 5 === 0 || cleared) {
      emit("score", { score: defeated, level: game.level, enemies: game.enemiesRemaining, label: cleared ? "level-cleared" : "defeats" });
    }
  }
  lastEnemies = game.enemiesRemaining;
}

function getState() {
  return {
    state: game.state,
    demo: demoActive,
    level: game.level,
    enemiesRemaining: game.enemiesRemaining,
    ammo: player.ammo,
    player: { x: Math.round(player.x), y: Math.round(player.y), onGround: player.onGround },
    powerUps: {
      boots: powerUps.bootsLevel,
      shield: powerUps.shieldLevel,
      drone: powerUps.droneLevel,
      haste: powerUps.hasteLevel,
    },
  };
}

window.gamePending = {
  version: 1,
  control: {
    getState,
    startDemo,
    stopDemo,
    restart: restartDemo,
  },
};

window.addEventListener("keydown", () => { if (demoActive) stopDemo("user"); }, true);
window.addEventListener("pointerdown", () => { if (demoActive) stopDemo("user"); }, true);
window.addEventListener("touchstart", () => { if (demoActive) stopDemo("user"); }, true);

function tick(now) {
  observe();
  if (demoActive) demoStep(now);
  requestAnimationFrame(tick);
}
requestAnimationFrame(tick);
