// Game registry shared by the home menu, display pages, and phone controller.
// Dependency-free static ES module.

import { ARCADE_GAMES, ARCADE_LIBRARY } from "./arcade-games.js";

export const DEFAULT_GAME_ID = "game-pending";

export const GAMES = Object.freeze({
  "game-pending": Object.freeze({
    id: "game-pending",
    title: "Game Pending",
    genre: "Side-scroller",
    tagline: "A little name pending. A big side-scroller.",
    description:
      "Run, jump, glide, shoot, and spend power-ups across procedural arenas.",
    path: "/game-pending/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT",
      ]),
      labels: Object.freeze({
        A: "Jump", B: "Attack", X: "Dash", Y: "Power", START: "Pause", SELECT: "Restart",
      }),
      hint: "Move, jump, attack, dash, and use power-ups.",
    }),
  }),
  "vacuum-town": Object.freeze({
    id: "vacuum-town",
    title: "Vacuum Town",
    genre: "Arcade gobbler",
    tagline: "A little hole, a big appetite.",
    description:
      "Swallow the small stuff, grow your hole, and eat the whole town in two minutes.",
    path: "/vacuum-town/",
    controller: Object.freeze({
      buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "START"]),
      labels: Object.freeze({ A: "Start", B: "Back", START: "Pause" }),
      hint: "Move with the D-pad. Start pauses; A confirms; B goes back.",
    }),
  }),
  "rooftop-rush": Object.freeze({
    id: "rooftop-rush",
    title: "Rooftop Rush",
    genre: "Endless runner",
    tagline: "Three lanes. Seven power-ups. One long fall.",
    description:
      "Dash across procedural rooftops, dodge vents and gaps, and spend coins on run-changing power-ups.",
    path: "/rooftop-rush/",
    controller: Object.freeze({
      buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "START", "SELECT"]),
      labels: Object.freeze({ A: "Jump", B: "Crouch", START: "Pause", SELECT: "Shop" }),
      hint: "D-pad changes lanes and jumps. A jumps, B crouches, Start pauses, Select shops.",
    }),
  }),
  "cupcake-2048": Object.freeze({
    id: "cupcake-2048",
    title: "Cupcake 2048",
    genre: "Merge puzzle",
    tagline: "Slide. Merge. Count the calories.",
    description:
      "Match cupcakes across eleven calorie-counted tiers, from bite-sized to White Chocolate Peppermint.",
    path: "/cupcake-2048/",
    controller: Object.freeze({
      buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "START"]),
      labels: Object.freeze({ A: "New Game", B: "Style", START: "Restart" }),
      hint: "Slide with the D-pad. A or Start starts a new game; B cycles cupcake style.",
    }),
  }),
  "scale-shift": Object.freeze({
    id: "scale-shift",
    title: "SCALE//SHIFT",
    genre: "One-button runner",
    tagline: "Hold to shrink. Release to survive.",
    description:
      "Shrink and expand at the right moment to slip through a 2.5D obstacle course across five levels.",
    path: "/scale-shift/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT",
      ]),
      labels: Object.freeze({
        A: "Hold Shrink", B: "Back", X: "Mute", Y: "Ranks", START: "Pause", SELECT: "Shop",
      }),
      hint: "Hold A to shrink. X mutes, Y opens ranks, Start pauses, Select shops.",
    }),
  }),
  "river-rush": Object.freeze({
    id: "river-rush",
    title: "River Rush",
    genre: "Endless racer",
    tagline: "Steer with a held breath.",
    description:
      "Hold to steer across rapids, waterfalls, and crocodile water; release to flip back and land upright.",
    path: "/river-rush/",
    controller: Object.freeze({
      buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "START", "SELECT"]),
      labels: Object.freeze({ A: "Steer Right", B: "Steer Left", START: "Pause", SELECT: "Restart" }),
      hint: "Hold A or Right to steer right; hold B or Left to steer left. Start pauses.",
    }),
  }),
  "lumentera": Object.freeze({
    id: "lumentera",
    title: "Lumentera",
    genre: "Platformer",
    tagline: "Four elemental heroes. One long road home.",
    description:
      "Swap heroes, ride pipes, and clear four painterly worlds with jump, glide, pound, rain, and fire.",
    path: "/lumentera/",
    controller: Object.freeze({
      buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "START", "SELECT"]),
      labels: Object.freeze({ A: "Jump", B: "Fire", START: "Pause", SELECT: "Restart" }),
      hint: "D-pad moves. A jumps/glides, B fires, Up/Down powers, Start pauses.",
    }),
  }),
  "threat-sweep": Object.freeze({
    id: "threat-sweep",
    title: "Threat Sweep",
    genre: "Grid puzzle",
    tagline: "Scan. Clear. Contain the breach.",
    description:
      "Sweep compromised grids with scanner, clearer, and marker tools across five escalating missions.",
    path: "/threat-sweep/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT",
      ]),
      labels: Object.freeze({
        A: "Use Tool", B: "Cycle / Back", X: "Scan", Y: "Clear", START: "Pause", SELECT: "Mark",
      }),
      hint: "D-pad moves the cursor. A acts; B cycles/backs; X scan, Y clear, Select mark.",
    }),
  }),
  "minesweeper": Object.freeze({
    id: "minesweeper",
    title: "Minesweeper",
    genre: "Logic puzzle",
    tagline: "Eight by eight. Ten mines. No guesses.",
    description:
      "Clear a deterministic minefield with first-click safety, or race nine AI pilots across seeded boards.",
    path: "/minesweeper/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT",
      ]),
      labels: Object.freeze({
        A: "Reveal", B: "Flag", X: "Flag Mode", Y: "New Board", START: "Pause", SELECT: "Mode",
      }),
      hint: "D-pad moves the cursor. A reveals, B flags, X toggles flag mode, Y resets, Start pauses.",
    }),
  }),
  "turbo-tails": Object.freeze({
    id: "turbo-tails",
    title: "Turbo Tails",
    genre: "Kart racer",
    tagline: "Seven circuits. Four paws. Full throttle.",
    description:
      "Race, drift, boost, and fire items across cup circuits, time trials, boss races, and battle arenas.",
    path: "/turbo-tails/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START", "SELECT",
      ]),
      labels: Object.freeze({
        A: "Boost", B: "Item", X: "Drift", Y: "Special", START: "Pause", SELECT: "Restart",
      }),
      hint: "D-pad steers, Up gas, Down brake. A boost, X drift, Y special, B item, Start pauses.",
    }),
  }),
  ...ARCADE_GAMES,
  [ARCADE_LIBRARY.id]: ARCADE_LIBRARY,
});

export function isKnownGame(gameId) {
  return typeof gameId === "string" && Object.prototype.hasOwnProperty.call(GAMES, gameId);
}

export function getGame(gameId) {
  return isKnownGame(gameId) ? GAMES[gameId] : GAMES[DEFAULT_GAME_ID];
}
