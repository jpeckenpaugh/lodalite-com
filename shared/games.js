// Game registry shared by the home menu, display pages, and phone controller.
// Dependency-free static ES module.

export const DEFAULT_GAME_ID = "game-pending";

export const GAMES = Object.freeze({
  "game-pending": Object.freeze({
    id: "game-pending",
    title: "Game Pending",
    tagline: "A little name pending. A big side-scroller.",
    description:
      "Run, jump, glide, shoot, and spend power-ups across procedural arenas.",
    path: "/game-pending/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP",
        "DOWN",
        "LEFT",
        "RIGHT",
        "A",
        "B",
        "X",
        "Y",
        "START",
        "SELECT",
      ]),
      labels: Object.freeze({
        A: "Jump",
        B: "Attack",
        X: "Dash",
        Y: "Power",
        START: "Pause",
        SELECT: "Restart",
      }),
      hint: "Move, jump, attack, dash, and use power-ups.",
    }),
  }),
  "vacuum-town": Object.freeze({
    id: "vacuum-town",
    title: "Vacuum Town",
    tagline: "A little hole, a big appetite.",
    description:
      "Swallow the small stuff, grow your hole, and eat the whole town in two minutes.",
    path: "/vacuum-town/",
    controller: Object.freeze({
      buttons: Object.freeze([
        "UP",
        "DOWN",
        "LEFT",
        "RIGHT",
        "A",
        "B",
        "START",
      ]),
      labels: Object.freeze({
        A: "Start",
        B: "Back",
        START: "Pause",
      }),
      hint: "Move with the D-pad. Start pauses; A confirms; B goes back.",
    }),
  }),
});

export function isKnownGame(gameId) {
  return typeof gameId === "string" && Object.prototype.hasOwnProperty.call(GAMES, gameId);
}

export function getGame(gameId) {
  return isKnownGame(gameId) ? GAMES[gameId] : GAMES[DEFAULT_GAME_ID];
}
