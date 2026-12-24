import { GameClient } from "./game-client.js"
import { playEvents } from "./audio.js"

const app = document.querySelector("#app")
const client = new GameClient()
const state = {
  bootstrap: null,
  screen: "loading",
  attempt: null,
  mission: null,
  mode: "scan",
  effects: [],
  contamination: [],
  result: null,
  pending: false,
  error: "",
  cursor: { row: 0, column: 0 },
  paused: false,
  pauseReason: "",
  pauseMessage: "",
  focusId: null,
  pauseFocusId: "pause-resume",
  soundEnabled: true,
}

const TOOLS = ["scan", "clear", "mark"]
const labels = { virus: "Virus", hacker: "Hacker", software_bug: "Software Bug", rogue_ai_bot: "Rogue AI Bot", malware: "Malware" }
const icons = {
  virus: "✺", hacker: "⌨", software_bug: "♧", rogue_ai_bot: "◉", malware: "◇",
}

const element = (tag, className, text) => {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}
const button = (text, className, handler, disabled = false) => {
  const node = element("button", className, text)
  node.type = "button"
  node.disabled = disabled
  node.addEventListener("click", handler)
  return node
}

let pauseOverlay = null
let pauseStatus = null
let pauseTitle = null
let remoteStartGate = false

function missionFor(id) {
  return state.bootstrap?.missions.find((mission) => mission.id === id) || state.mission
}

function inMission() {
  return state.screen === "mission" && Boolean(state.attempt && state.mission)
}

function threatIcon(category, size = "") {
  const node = element("span", `threat-icon ${category}`, icons[category] || "?")
  node.title = labels[category] || "Unknown threat"
  node.setAttribute("role", "img")
  node.setAttribute("aria-label", node.title)
  if (size) node.style.fontSize = size
  return node
}

function soundToggle(compact = false) {
  const enabled = state.bootstrap?.player.soundEnabled ?? state.soundEnabled
  const node = button(
    compact ? (enabled ? "◖))" : "◖×") : (enabled ? "◖)) SOUND ON" : "◖× SOUND OFF"),
    `sound-toggle${compact ? " compact" : ""}`,
    async () => {
      if (state.pending) return
      try {
        state.bootstrap.player = await client.setSoundEnabled(!enabled)
        state.soundEnabled = state.bootstrap.player.soundEnabled
        render()
      } catch (error) {
        showError(error)
      }
    },
  )
  node.setAttribute("aria-label", enabled ? "Mute sound effects" : "Unmute sound effects")
  node.setAttribute("aria-pressed", enabled ? "true" : "false")
  return node
}

function showError(error) {
  state.error = error?.message || "Local game authority failed."
  render()
  window.setTimeout(() => {
    state.error = ""
    render()
  }, 3500)
}

function renderHeader(title, subtitle, onBack) {
  const header = element("header", "mission-header")
  const back = button("‹", "back-button", onBack)
  back.setAttribute("aria-label", "Back to mission queue")
  back.title = "Back to mission queue"
  const copy = element("div")
  copy.append(element("p", "eyebrow", subtitle), element("h1", "", title))
  const actions = element("div", "header-actions")
  const pause = button("Ⅱ", "icon-button mission-pause", () => pauseGame("Game paused."))
  pause.id = "mission-pause"
  pause.setAttribute("aria-label", "Pause mission")
  pause.title = "Pause mission"
  actions.append(pause, soundToggle(true))
  header.append(back, copy, actions)
  return header
}

function renderHome() {
  const screen = element("main", "screen home-screen")
  const header = element("header", "app-header")
  const copy = element("div")
  copy.append(element("p", "eyebrow", "SECURITY OPERATIONS // LOCAL NODE"), element("h1", "", "THREAT SWEEP"))
  header.append(copy, soundToggle())
  screen.append(header)

  const hero = element("section", "hero-panel")
  const radar = element("div", "radar", "◉")
  const heroCopy = element("div")
  heroCopy.append(
    element("p", "eyebrow accent", "SYSTEM STATUS"),
    element("h2", "", "Ready to sweep."),
    element("p", "", "Probe the grid. Isolate what is hiding in the signal."),
  )
  hero.append(radar, heroCopy)
  screen.append(hero)

  if (state.bootstrap.activeAttempt) {
    const resume = element("section", "resume-panel")
    const resumeButton = button("RESUME SWEEP", "primary-action", resumeAttempt)
    resumeButton.id = "resume-sweep"
    resumeButton.dataset.nav = "resume-sweep"
    resumeButton.dataset.defaultFocus = "true"
    resume.append(element("span", "", "UNFINISHED OPERATION DETECTED"), resumeButton)
    screen.append(resume)
  }

  const section = element("section", "mission-section")
  const heading = element("div", "section-label")
  heading.append(
    element("span", "", "MISSION QUEUE"),
    element(
      "small",
      "",
      `${state.bootstrap.missions.filter((mission) => mission.completed).length}/${state.bootstrap.missions.length} SECURED`,
    ),
  )
  section.append(heading)
  const list = element("div", "mission-list")
  state.bootstrap.missions.forEach((mission, index) => list.append(missionCard(mission, index)))
  section.append(list)
  screen.append(section)
  return screen
}

function missionCard(mission, index) {
  const card = button("", `mission-card${mission.locked ? " locked" : ""}`, () => startMission(mission))
  if (mission.locked) {
    card.setAttribute("aria-disabled", "true")
    card.title = "Complete the previous operation to decrypt."
  }
  card.dataset.nav = `mission-${mission.id}`
  if (!mission.locked && !mission.completed && !state.bootstrap?.activeAttempt && index === 0) {
    card.dataset.defaultFocus = "true"
  }
  if (!mission.locked && mission.completed && !state.bootstrap?.activeAttempt && index === 0) {
    card.dataset.defaultFocus = "true"
  }
  const top = element("div", "mission-card-top")
  top.append(
    element("span", "mission-number", String(mission.id).padStart(2, "0")),
    element("span", "mission-state", mission.locked ? "◈ LOCKED" : mission.completed ? "✓ SECURED" : "● READY"),
  )
  card.append(
    top,
    element("h2", "", mission.title),
    element("p", "", mission.briefing),
  )
  const meta = element("div", "mission-meta")
  meta.append(
    element("span", "", `${mission.grid.rows}×${mission.grid.columns} GRID`),
    element("span", "", `◈ ${mission.targetScore} XP`),
  )
  card.append(meta)
  const threats = element("div", "threat-row")
  mission.threatCategories.forEach((category) => threats.append(threatIcon(category, "1.25rem")))
  if (mission.completed) {
    threats.append(element("span", "rating", "★".repeat(mission.bestRating) + "☆".repeat(3 - mission.bestRating)))
  }
  card.append(threats)
  if (mission.locked) card.append(element("div", "lock-copy", "Complete the previous operation to decrypt."))
  return card
}

function renderMission() {
  const attempt = state.attempt
  const mission = state.mission
  const screen = element("main", "screen mission-screen")
  screen.append(renderHeader(mission.title, "ACTIVE OPERATION", leaveMission))

  const total = attempt.board.rows * attempt.board.columns
  const hud = element("section", "hud")
  ;[
    ["SCORE", String(attempt.score).padStart(4, "0")],
    ["CLEARED", `${attempt.clearCount}/${total}`],
    ["SCANS", String(attempt.scanCount)],
  ].forEach(([label, value]) => {
    const cell = element("div")
    cell.append(element("small", "", label), element("strong", "", value))
    hud.append(cell)
  })
  screen.append(hud)

  const feedback = state.effects[0]?.message || "Select a tool, then target a sector."
  screen.append(element("div", "mission-brief", `● ${feedback}`))
  screen.append(tacticalGrid(attempt.board))

  const dock = element("nav", "action-dock")
  dock.setAttribute("aria-label", "Sector action")
  ;[
    ["scan", "⌁", "SCAN"],
    ["clear", "＋", "CLEAR"],
    ["mark", "⚑", "MARK"],
  ].forEach(([mode, icon, text]) => {
    const toolButton = button(
      `${icon}\n${text}`,
      state.mode === mode ? "selected" : "",
      () => {
        if (state.paused) return
        state.mode = mode
        render()
      },
      state.pending,
    )
    toolButton.dataset.tool = mode
    toolButton.setAttribute("aria-pressed", state.mode === mode ? "true" : "false")
    dock.append(toolButton)
  })
  screen.append(dock)
  return screen
}

function renderCursorVisual() {
  if (!inMission()) return
  const grid = document.querySelector(".tactical-grid")
  if (!grid) return
  grid.querySelectorAll(".sector").forEach((sector) => {
    const row = Number(sector.dataset.row)
    const col = Number(sector.dataset.column)
    const active = row === state.cursor.row && col === state.cursor.column
    sector.classList.toggle("cursor", active)
    sector.tabIndex = active ? 0 : -1
  })
}

function tacticalGrid(board) {
  const wrap = element("div", "grid-wrap")
  const grid = element("div", "tactical-grid")
  grid.style.gridTemplateColumns = `repeat(${board.columns}, minmax(0, 1fr))`
  grid.setAttribute("role", "grid")
  grid.setAttribute("aria-label", "Tactical threat grid")
  board.cells.forEach((line, row) =>
    line.forEach((cell, column) => {
      const contaminated = state.contamination.some((target) => target.row === row && target.column === column)
      const label = `${cell.state} sector ${row + 1}, ${column + 1}${cell.revealedThreat ? `, ${labels[cell.revealedThreat]}` : ""}`
      const focused = state.cursor.row === row && state.cursor.column === column
      const sector = button(
        "",
        `sector ${cell.state}${cell.revealedThreat ? " threat-revealed" : ""}${contaminated ? " contaminated" : ""}${focused ? " cursor" : ""}`,
        () => {
          if (state.paused) return
          state.cursor = { row, column }
          act(row, column)
        },
        state.pending || cell.state === "cleared",
      )
      sector.dataset.row = String(row)
      sector.dataset.column = String(column)
      sector.setAttribute("role", "gridcell")
      sector.setAttribute("aria-label", label)
      sector.tabIndex = focused ? 0 : -1
      if (cell.state === "marked") sector.textContent = "⚑"
      else if (cell.revealedThreat) sector.append(threatIcon(cell.revealedThreat, "1.35rem"))
      else if (cell.state === "scanned") sector.textContent = cell.signal ?? "?"
      else if (cell.state === "cleared") sector.textContent = cell.signal || "·"
      else sector.textContent = state.mode === "scan" ? "⌁" : state.mode === "clear" ? "＋" : "⚑"
      grid.append(sector)
    }),
  )
  wrap.append(grid)
  return wrap
}

function renderResults() {
  const success = state.result.outcome === "success"
  const screen = element("main", `screen results-screen ${success ? "success" : "failure"}`)
  screen.append(
    element("div", "result-orb", success ? "✓" : "!"),
    element("p", "eyebrow", `MISSION ${success ? "COMPLETE" : "BREACHED"}`),
    element("h1", "", success ? "SYSTEM SECURED" : "THREAT ESCAPED"),
    element(
      "p",
      "result-copy",
      success ? "Your sweep contained the incident." : "A hostile sector was cleared. Reassess the signal and try again.",
    ),
  )
  const score = element("section", "result-score")
  score.append(
    element("small", "", "OPERATION SCORE"),
    element("strong", "", String(state.result.score).padStart(4, "0")),
    element(
      "div",
      "stars",
      "★".repeat(state.result.rating || 0) + "☆".repeat(3 - (state.result.rating || 0)),
    ),
  )
  screen.append(score)
  const stats = element("div", "result-stats")
  stats.append(
    element("span", "", `${state.attempt.clearCount} sectors cleared`),
    element("span", "", `${state.attempt.scanCount} scans deployed`),
  )
  screen.append(stats)
  if (success && state.result.unlockedMissionId) {
    const unlock = element("div", "unlock-banner")
    unlock.append(threatIcon("rogue_ai_bot", "1.4rem"), element("span", "", "NEW MISSION DECRYPTED"))
    screen.append(unlock)
  }
  const actions = element("div", "result-actions")
  const homeButton = button(success ? "MISSION QUEUE" : "BACK TO QUEUE", "primary-action", goHome)
  homeButton.dataset.nav = "result-home"
  homeButton.dataset.defaultFocus = "true"
  actions.append(homeButton)
  if (!success) {
    const retry = button("RETRY SWEEP", "secondary-action", () => startMission(state.mission, true))
    retry.dataset.nav = "result-retry"
    actions.append(retry)
  }
  screen.append(actions)
  return screen
}

function render() {
  app.replaceChildren()
  if (state.error) app.append(element("div", "error-toast", state.error))
  if (state.screen === "loading") {
    const loading = element("main", "loading-screen")
    loading.append(element("div", "loader"), element("p", "", state.error || "ESTABLISHING LOCAL SECURITY LINK..."))
    app.append(loading)
  } else if (state.screen === "home") {
    app.append(renderHome())
  } else if (state.screen === "mission") {
    app.append(renderMission())
  } else {
    app.append(renderResults())
  }
  refreshNavFocus(false)
}

/* ----------------------------------------------------- navigation/focus -- */

function navItems() {
  if (state.paused) return []
  return [...app.querySelectorAll("[data-nav]")].filter((node) => !node.hidden)
}

function pauseNavItems() {
  if (!pauseOverlay || pauseOverlay.hidden) return []
  return [...pauseOverlay.querySelectorAll("[data-pause-nav]")].filter((node) => !node.hidden)
}

function itemLabel(node) {
  if (!node) return ""
  return (
    node.dataset.nav ||
    node.dataset.pauseNav ||
    node.getAttribute("aria-label") ||
    node.textContent.replace(/\s+/g, " ").trim().slice(0, 80)
  )
}

function refreshNavFocus(shouldFocus) {
  if (state.paused) {
    const items = pauseNavItems()
    let target = items.find((item) => item.dataset.pauseNav === state.pauseFocusId)
    if (!target) {
      target = items.find((item) => item.dataset.defaultFocus === "true") || items[0]
      if (target) state.pauseFocusId = target.dataset.pauseNav
    }
    items.forEach((item) => item.classList.toggle("nav-focus", item === target))
    if (target && shouldFocus && typeof target.focus === "function") {
      try { target.focus({ preventScroll: true }) } catch { /* focus is best-effort */ }
    }
    return
  }
  const items = navItems()
  let target = items.find((item) => item.dataset.nav === state.focusId)
  if (!target) {
    target = items.find((item) => item.dataset.defaultFocus === "true") || items[0]
    state.focusId = target ? target.dataset.nav : null
  }
  items.forEach((item) => item.classList.toggle("nav-focus", item === target))
  if (target && shouldFocus) {
    try { target.focus({ preventScroll: true }) } catch { /* disabled buttons cannot focus */ }
  }
}

function moveMenuFocus(delta) {
  const items = state.paused ? pauseNavItems() : navItems()
  if (!items.length) return false
  const key = state.paused ? "pauseNav" : "nav"
  const currentId = state.paused ? state.pauseFocusId : state.focusId
  const current = items.findIndex((item) => item.dataset[key] === currentId)
  const next = (current + delta + items.length) % items.length
  if (state.paused) state.pauseFocusId = items[next].dataset.pauseNav
  else state.focusId = items[next].dataset.nav
  refreshNavFocus(true)
  return true
}

function activateFocused() {
  const items = state.paused ? pauseNavItems() : navItems()
  const key = state.paused ? "pauseNav" : "nav"
  const currentId = state.paused ? state.pauseFocusId : state.focusId
  const target = items.find((item) => item.dataset[key] === currentId) || items[0]
  if (!target) return false
  if (target.disabled) return false
  target.click()
  return true
}

document.addEventListener("focusin", (event) => {
  const target = event.target
  if (!(target instanceof HTMLElement)) return
  if (target.dataset?.pauseNav) {
    state.pauseFocusId = target.dataset.pauseNav
    refreshNavFocus(false)
  } else if (target.dataset?.nav) {
    state.focusId = target.dataset.nav
    refreshNavFocus(false)
  }
})

/* ---------------------------------------------------------- pause overlay -- */

function ensurePauseOverlay() {
  if (pauseOverlay) return pauseOverlay
  pauseOverlay = element("div", "ts-pause-overlay")
  pauseOverlay.id = "pause-overlay"
  pauseOverlay.hidden = true
  pauseOverlay.setAttribute("aria-hidden", "true")
  const card = element("div", "ts-pause-card")
  card.setAttribute("role", "dialog")
  card.setAttribute("aria-modal", "true")
  card.setAttribute("aria-labelledby", "pause-title")
  const eyebrow = element("p", "eyebrow accent", "THREAT SWEEP")
  pauseTitle = element("h2", "", "PAUSED")
  pauseTitle.id = "pause-title"
  pauseStatus = element("p", "ts-pause-status", "Game paused.")
  pauseStatus.id = "pause-status"
  pauseStatus.setAttribute("role", "status")
  const actions = element("div", "ts-pause-actions")
  const resume = button("Resume", "primary-action", () => resumeGame())
  resume.id = "pause-resume"
  resume.dataset.pauseNav = "pause-resume"
  resume.dataset.defaultFocus = "true"
  const leave = button("Leave Mission", "secondary-action", () => leaveMission())
  leave.id = "pause-leave"
  leave.dataset.pauseNav = "pause-leave"
  actions.append(resume, leave)
  const hint = element("p", "ts-pause-hint", "START resumes · B leaves to the mission queue")
  card.append(eyebrow, pauseTitle, pauseStatus, actions, hint)
  pauseOverlay.append(card)
  document.body.append(pauseOverlay)
  return pauseOverlay
}

function syncPauseOverlay() {
  ensurePauseOverlay()
  pauseOverlay.hidden = !state.paused
  pauseOverlay.setAttribute("aria-hidden", state.paused ? "false" : "true")
  if (state.paused) {
    pauseTitle.textContent = state.pauseReason ? "PAUSED — CONTROLLER" : "PAUSED"
    pauseStatus.textContent = state.pauseMessage || "Game paused."
    document.body.classList.add("ts-paused")
    refreshNavFocus(true)
  } else {
    document.body.classList.remove("ts-paused")
  }
}

function pauseGame(message = "Game paused.", reason = "") {
  if (!inMission()) return false
  state.paused = true
  state.pauseReason = reason
  state.pauseMessage = message
  state.pauseFocusId = "pause-resume"
  syncPauseOverlay()
  return true
}

function resumeGame() {
  if (!state.paused) return false
  if (remoteStartGate) return false
  state.paused = false
  state.pauseReason = ""
  state.pauseMessage = ""
  syncPauseOverlay()
  refreshNavFocus(false)
  return true
}

/* ------------------------------------------------------------- game flow -- */

async function loadHome() {
  state.pending = true
  render()
  try {
    state.bootstrap = await client.bootstrap()
    state.soundEnabled = state.bootstrap.player.soundEnabled
    state.screen = "home"
    state.focusId = null
  } catch (error) {
    showError(error)
  } finally {
    state.pending = false
    render()
  }
}

async function startMission(mission, restart = false) {
  if (state.pending) return
  if (mission.locked) return
  state.pending = true
  render()
  try {
    state.attempt = await client.startAttempt(mission.id, restart)
    state.mission = mission
    state.effects = []
    state.contamination = []
    state.mode = "scan"
    state.cursor = { row: 0, column: 0 }
    state.result = null
    state.paused = false
    state.pauseReason = ""
    state.pauseMessage = ""
    state.focusId = null
    state.screen = "mission"
    syncPauseOverlay()
  } catch (error) {
    showError(error)
  } finally {
    state.pending = false
    render()
  }
}

async function resumeAttempt() {
  const active = state.bootstrap.activeAttempt
  if (!active) return
  state.pending = true
  render()
  try {
    state.attempt = await client.getAttempt(active.id)
    state.mission = missionFor(active.missionId)
    state.mode = "scan"
    state.cursor = { row: 0, column: 0 }
    state.result = null
    state.effects = []
    state.contamination = []
    state.paused = false
    state.pauseReason = ""
    state.pauseMessage = ""
    state.focusId = null
    state.screen = "mission"
    syncPauseOverlay()
  } catch (error) {
    showError(error)
  } finally {
    state.pending = false
    render()
  }
}

async function act(row, column) {
  if (state.pending || !state.attempt || state.paused) return
  const rows = state.attempt.board.rows
  const columns = state.attempt.board.columns
  if (!Number.isInteger(row) || !Number.isInteger(column) || row < 0 || row >= rows || column < 0 || column >= columns) return
  state.pending = true
  render()
  try {
    const update = await client.act(state.attempt.id, state.mode, row, column)
    state.attempt = update.attempt
    state.effects = update.effects || []
    state.contamination = state.effects
      .filter((effect) => effect.type === "virus_signature" && effect.applied)
      .flatMap((effect) => effect.targets || [])
    playEvents(update.events, state.bootstrap?.player.soundEnabled ?? state.soundEnabled)
    if (state.contamination.length) {
      window.setTimeout(() => {
        state.contamination = []
        render()
      }, 1100)
    }
    if (update.result) {
      state.result = update.result
      window.setTimeout(() => {
        state.screen = "results"
        state.paused = false
        state.pauseReason = ""
        state.pauseMessage = ""
        state.focusId = null
        syncPauseOverlay()
        render()
      }, 450)
    }
  } catch (error) {
    showError(error)
  } finally {
    state.pending = false
    render()
  }
}

async function leaveMission() {
  state.paused = false
  state.pauseReason = ""
  state.pauseMessage = ""
  syncPauseOverlay()
  state.screen = "home"
  state.attempt = null
  state.mission = null
  state.effects = []
  state.contamination = []
  state.result = null
  state.focusId = null
  await loadHome()
}

async function goHome() {
  state.paused = false
  state.pauseReason = ""
  state.pauseMessage = ""
  syncPauseOverlay()
  state.attempt = null
  state.result = null
  state.effects = []
  state.contamination = []
  state.focusId = null
  await loadHome()
}

/* ------------------------------------------------------- control surface -- */

function clampCursor() {
  if (!state.attempt) return
  const rows = state.attempt.board.rows
  const columns = state.attempt.board.columns
  state.cursor.row = Math.max(0, Math.min(rows - 1, state.cursor.row))
  state.cursor.column = Math.max(0, Math.min(columns - 1, state.cursor.column))
}

function moveCursor(dRow, dColumn) {
  if (state.paused || !inMission()) return false
  state.cursor.row += dRow
  state.cursor.column += dColumn
  clampCursor()
  renderCursorVisual()
  return true
}

function moveDirection(dx, dy) {
  if (state.paused) {
    const delta = dx < 0 || dy < 0 ? -1 : 1
    return moveMenuFocus(delta)
  }
  if (state.screen === "home" || state.screen === "results") {
    const delta = dx < 0 || dy < 0 ? -1 : 1
    return moveMenuFocus(delta)
  }
  if (state.screen === "mission") {
    return moveCursor(dy, dx)
  }
  return false
}

function useTool() {
  if (state.paused || !inMission() || state.pending) return false
  act(state.cursor.row, state.cursor.column)
  return true
}

function cycleTool(direction = 1) {
  if (state.paused) return backAction()
  if (!inMission()) return false
  const index = TOOLS.indexOf(state.mode)
  state.mode = TOOLS[(index + direction + TOOLS.length) % TOOLS.length]
  render()
  return true
}

function selectTool(mode) {
  if (state.paused || !inMission() || !TOOLS.includes(mode)) return false
  state.mode = mode
  render()
  return true
}

function activate() {
  if (state.paused) return activateFocused()
  if (state.screen === "home" || state.screen === "results") return activateFocused()
  if (state.screen === "mission") return useTool()
  return false
}

function backAction() {
  if (state.paused) return leaveMission()
  if (state.screen === "results") {
    goHome()
    return true
  }
  if (state.screen === "home") return false
  if (state.screen === "mission") {
    // B cycles tools while playing; backing out is exposed through the pause
    // overlay's Leave Mission action and the header back button.
    return cycleTool(1)
  }
  return false
}

function snapshot() {
  const attempt = state.attempt
  const mission = state.mission
  const board = attempt?.board
    ? {
        rows: attempt.board.rows,
        columns: attempt.board.columns,
        cells: attempt.board.cells.map((line) =>
          line.map((cell) => ({
            state: cell.state,
            ...(cell.signal !== undefined ? { signal: cell.signal } : {}),
            ...(cell.revealedThreat ? { revealedThreat: cell.revealedThreat } : {}),
          })),
        ),
      }
    : null
  let focusLabel = ""
  let focusIndex = -1
  if (state.paused) {
    const items = pauseNavItems()
    focusIndex = items.findIndex((item) => item.dataset.pauseNav === state.pauseFocusId)
    focusLabel = itemLabel(items[focusIndex] || null)
  } else {
    const items = navItems()
    focusIndex = items.findIndex((item) => item.dataset.nav === state.focusId)
    focusLabel = itemLabel(items[focusIndex] || null)
  }
  return {
    screen: state.screen,
    mission: mission ? { ...mission } : null,
    missionId: mission?.id ?? null,
    missionTitle: mission?.title ?? null,
    mode: state.mode,
    tool: state.mode,
    cursor: inMission() ? { row: state.cursor.row, column: state.cursor.column } : null,
    cursorRow: inMission() ? state.cursor.row : null,
    cursorColumn: inMission() ? state.cursor.column : null,
    board,
    attempt: attempt
      ? {
          id: attempt.id,
          missionId: attempt.missionId,
          status: attempt.status,
          score: attempt.score,
          clearCount: attempt.clearCount,
          scanCount: attempt.scanCount,
          markCount: attempt.markCount,
        }
      : null,
    result: state.result ? { ...state.result } : null,
    paused: state.paused,
    pauseOverlayOpen: Boolean(state.paused && pauseOverlay && !pauseOverlay.hidden),
    pauseMessage: state.paused ? state.pauseMessage : "",
    pending: state.pending,
    error: state.error,
    focusId: state.paused ? state.pauseFocusId : state.focusId,
    focusLabel,
    focusIndex,
    activeAttempt: Boolean(state.bootstrap?.activeAttempt),
    missionsUnlocked: state.bootstrap ? state.bootstrap.missions.filter((item) => !item.locked).length : 0,
    missionsCompleted: state.bootstrap ? state.bootstrap.missions.filter((item) => item.completed).length : 0,
    soundEnabled: state.bootstrap?.player?.soundEnabled ?? state.soundEnabled,
    requireStartGate: remoteStartGate,
  }
}

const control = {
  snapshot,
  moveDirection,
  moveCursor,
  activate,
  useTool,
  cycleTool,
  selectTool,
  pause: pauseGame,
  resume: resumeGame,
  togglePause: () => (state.paused ? resumeGame() : pauseGame()),
  back: backAction,
  leaveMission,
  isPaused: () => state.paused,
  inMission,
  getScreen: () => state.screen,
  setRequireStart(value) {
    remoteStartGate = Boolean(value)
  },
}

globalThis.threatSweep = { control }
window.dispatchEvent(new CustomEvent("threat-sweep:ready"))

/* ------------------------------------------------------ keyboard controls -- */

function isTypingTarget(target) {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable
}

window.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return
  if (isTypingTarget(event.target)) return
  const target = event.target instanceof HTMLElement ? event.target : null
  if (target?.closest(".lodalite-overlay, #connect-controller, #lodalite-fullscreen-btn, #lodalite-connection-pill")) return

  const key = event.key
  if (key === "ArrowUp" || key === "ArrowDown" || key === "ArrowLeft" || key === "ArrowRight") {
    event.preventDefault()
    if (key === "ArrowUp") moveDirection(0, -1)
    else if (key === "ArrowDown") moveDirection(0, 1)
    else if (key === "ArrowLeft") moveDirection(-1, 0)
    else moveDirection(1, 0)
    return
  }
  if (key === "Enter" || key === " " || key === "Spacebar") {
    // Let native activation handle toolbar controls; data-nav and sectors are
    // driven through the same control surface as the phone controller.
    if (target?.closest("button") && !target.matches("[data-nav], [data-pause-nav], .sector")) return
    event.preventDefault()
    activate()
    return
  }
  if (key === "Escape") {
    event.preventDefault()
    if (state.paused) resumeGame()
    else if (state.screen === "mission") pauseGame("Game paused.")
    else if (state.screen === "results") goHome()
    return
  }
  const lower = key.toLowerCase()
  if (state.paused) return
  if (state.screen === "mission") {
    if (lower === "x") { event.preventDefault(); selectTool("scan") }
    else if (lower === "y") { event.preventDefault(); selectTool("clear") }
    else if (lower === "m") { event.preventDefault(); selectTool("mark") }
    else if (lower === "b") { event.preventDefault(); cycleTool(1) }
    else if (lower === "p") { event.preventDefault(); pauseGame("Game paused.") }
  }
})

loadHome()
