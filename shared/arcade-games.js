// Retro Arcade game definitions (LDL-001 through LDL-020).
// Shared by the console shell, the phone controller, and tests.
// Every entry must describe a game that can be played with D-pad plus at most
// two primary actions (A/B); START pauses and the universal Home control
// returns to the library from any game.

const game = (id, ldlId, title, genre, tagline, description, buttons, labels, hint) =>
  Object.freeze({
    id,
    ldlId,
    arcade: true,
    title,
    genre,
    tagline,
    description,
    path: `/arcade/?game=${id}`,
    controller: Object.freeze({
      buttons: Object.freeze(buttons),
      labels: Object.freeze(labels),
      hint,
    }),
  });

const D = ["UP", "DOWN", "LEFT", "RIGHT", "START"];

export const ARCADE_GAMES = Object.freeze({
  "ldl-001": game(
    "ldl-001", "LDL-001", "Pulse Court", "Action",
    "Deflect the energy ball. Bend the gate.",
    "Deflect an energy ball past a CPU paddle while a moving gate redirects shots. First to five wins.",
    [...D, "A", "B"],
    { A: "Pulse", B: "Gate", START: "Pause" },
    "Up/Down moves your paddle. A pulses; B shifts the gate. First to five.",
  ),
  "ldl-002": game(
    "ldl-002", "LDL-002", "Crystal Cascade", "Action",
    "Shatter the cluster before the last ball falls.",
    "Slide a paddle to shatter a suspended crystal cluster before losing three balls.",
    [...D, "A"],
    { A: "Launch", START: "Pause" },
    "Left/Right moves the paddle. A launches or boosts the ball.",
  ),
  "ldl-003": game(
    "ldl-003", "LDL-003", "Orbital Defense", "Action",
    "Hold the mining outpost against the descending formation.",
    "Strafe and fire to protect a mining outpost. Destroy a descending formation before it reaches the base.",
    [...D, "A"],
    { A: "Fire", START: "Pause" },
    "Left/Right strafes; Up/Down nudges. A fires.",
  ),
  "ldl-004": game(
    "ldl-004", "LDL-004", "Drift Sector", "Action",
    "Break the debris. Haul the salvage. Don't drift out.",
    "Rotate, thrust, and fire to break debris into salvage; collect it before the hull fails.",
    [...D, "A"],
    { A: "Fire", START: "Pause" },
    "Left/Right rotates, Up thrusts, A fires. Collect the salvage.",
  ),
  "ldl-005": game(
    "ldl-005", "LDL-005", "Circuit Crawler", "Action",
    "Route the growing current through every lit terminal.",
    "Guide a growing current through lit terminals, scoring per connection until it crosses itself or hits a wall.",
    [...D, "A"],
    { A: "Surge", START: "Pause" },
    "D-pad steers the current. A surges for bonus points.",
  ),
  "ldl-006": game(
    "ldl-006", "LDL-006", "Marsh Crossing", "Action",
    "Hop the drifting leaves before the daylight fades.",
    "Guide a creature across drifting leaves and changing currents. Reach the far bank before daylight fades.",
    D,
    { START: "Pause" },
    "D-pad hops across leaves and currents. Reach the far bank before dark.",
  ),
  "ldl-007": game(
    "ldl-007", "LDL-007", "Gravity Foundry", "Puzzle",
    "Rotate and fuse the falling alloy clusters.",
    "Rotate and drop metal fragments. Matching alloy clusters fuse and clear at four connected cells. Stop when the feed chute jams.",
    [...D, "A", "B"],
    { A: "Rotate", B: "Drop", START: "Pause" },
    "Left/Right moves, Down softens. A rotates; B hard-drops.",
  ),
  "ldl-008": game(
    "ldl-008", "LDL-008", "Lantern Labyrinth", "Puzzle",
    "Light every beacon while the shadows hunt the halls.",
    "Light a network of beacons while avoiding shadows. Each beacon changes a passage. Light them all to win.",
    [...D, "A"],
    { A: "Flare", START: "Pause" },
    "D-pad moves through passages. A flares to scatter nearby shadows.",
  ),
  "ldl-009": game(
    "ldl-009", "LDL-009", "Star Swarm", "Action",
    "Cut through the dive and survive three waves.",
    "Dodge diving mechanical insects and fire through openings. Score bonuses for interrupting a dive. Survive three waves.",
    [...D, "A"],
    { A: "Fire", START: "Pause" },
    "D-pad moves across the line. A fires. Interrupt dives for bonuses.",
  ),
  "ldl-010": game(
    "ldl-010", "LDL-010", "Skyshield", "Action",
    "Keep an island aloft through the barrage.",
    "Steer a reticle and trigger timed interception fields. Keep at least one floating island intact through a barrage.",
    [...D, "A"],
    { A: "Intercept", START: "Pause" },
    "D-pad moves the reticle. A triggers an interception field.",
  ),
  "ldl-011": game(
    "ldl-011", "LDL-011", "Garden Siege", "Action",
    "Split the pests. Save the greenhouse.",
    "Defend seedlings from segmented pests. Hit joints to split a pest and clear the greenhouse before the crop is lost.",
    [...D, "A"],
    { A: "Fire", START: "Pause" },
    "D-pad moves. A fires at joints to split pests.",
  ),
  "ldl-012": game(
    "ldl-012", "LDL-012", "Deep Excavation", "Action",
    "Dig the ore out and send the flood somewhere else.",
    "Dig tunnels to recover ore. Redirect underground floods into drains and reach the exit with the haul.",
    [...D, "A"],
    { A: "Dig / Valve", START: "Pause" },
    "D-pad moves and digs. A turns valves and grabs ore.",
  ),
  "ldl-013": game(
    "ldl-013", "LDL-013", "Prism Hopper", "Puzzle",
    "Hop the mosaic back into its target pattern.",
    "Hop across a floating mosaic. Landing changes nearby colors. Restore the target pattern within a move budget.",
    D,
    { START: "Pause" },
    "D-pad hops diagonally across tiles. Restore the pattern before moves run out.",
  ),
  "ldl-014": game(
    "ldl-014", "LDL-014", "Clocktower Climb", "Action",
    "Climb the gears and reach the bell before the hour.",
    "Time jumps across moving gears and dodge falling parts. Reach the bell before the clock strikes.",
    [...D, "A"],
    { A: "Jump", START: "Pause" },
    "D-pad moves and climbs. A jumps across gears.",
  ),
  "ldl-015": game(
    "ldl-015", "LDL-015", "Sky Lancers", "Action",
    "Flap, glide, and strike from above.",
    "Flap and glide through updrafts. Strike rival gliders from above and survive a short aerial duel.",
    [...D, "A", "B"],
    { A: "Flap", B: "Dive", START: "Pause" },
    "D-pad leans. A flaps; B dives. Hit rivals from above.",
  ),
  "ldl-016": game(
    "ldl-016", "LDL-016", "Frontier Patrol", "Action",
    "Rescue the stranded before the fuel runs dry.",
    "Fly across a scrolling frontier, rescue stranded explorers, and return them to a landing pad before fuel runs out.",
    [...D, "A", "B"],
    { A: "Fire", B: "Flip", START: "Pause" },
    "D-pad flies and aims. A fires; B flips direction.",
  ),
  "ldl-017": game(
    "ldl-017", "LDL-017", "Fuse Factory", "Puzzle",
    "Place the charge. Chain the blast. Find the exit.",
    "Place timed charges and use chain reactions to open a route through machinery. Reach the exit without getting caught in a blast.",
    [...D, "A"],
    { A: "Place Charge", START: "Pause" },
    "D-pad moves. A places a timed charge. Don't get caught in the chain.",
  ),
  "ldl-018": game(
    "ldl-018", "LDL-018", "Midnight Courier", "Action",
    "Ride the lifts. Make three deliveries before closing.",
    "Ride lifts between floors and avoid patrols. Deliver three packages before the building closes.",
    [...D, "A"],
    { A: "Interact", START: "Pause" },
    "D-pad moves and rides lifts. A delivers packages and interacts.",
  ),
  "ldl-019": game(
    "ldl-019", "LDL-019", "Dust Circuit", "Racing",
    "Balance speed, heat, and landing on one dirt course.",
    "Race one dirt course. Balance acceleration, engine heat, and landing angle to beat a target time.",
    [...D, "A"],
    { A: "Boost", START: "Pause" },
    "D-pad accelerates, brakes, and leans. A boosts—watch engine heat.",
  ),
  "ldl-020": game(
    "ldl-020", "LDL-020", "Iron Outpost", "Action",
    "Hold the line. Protect the generator.",
    "Maneuver an armored vehicle around destructible cover. Protect a generator through one enemy assault.",
    [...D, "A"],
    { A: "Fire", START: "Pause" },
    "D-pad drives. A fires. Protect the generator through the assault.",
  ),
});

export const LIBRARY_GAME_ID = "arcade-library";

export const ARCADE_LIBRARY = Object.freeze({
  id: LIBRARY_GAME_ID,
  arcade: true,
  title: "Retro Arcade",
  genre: "Library",
  tagline: "20 original tiny arcade games.",
  description: "Browse, favorite, and launch twenty original cartridge games.",
  path: "/arcade/",
  controller: Object.freeze({
    buttons: Object.freeze(["UP", "DOWN", "LEFT", "RIGHT", "A", "B", "X", "Y", "START"]),
    labels: Object.freeze({
      A: "Launch",
      B: "Back",
      X: "Favorite",
      Y: "Views",
      START: "Views",
    }),
    hint: "D-pad moves. A launches, X favorites, Y switches views, B goes back.",
  }),
});

export const ARCADE_GAME_IDS = Object.freeze(Object.keys(ARCADE_GAMES));
