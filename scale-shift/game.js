(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');

  const levelLabel = document.getElementById('level-label');
  const attemptLabel = document.getElementById('attempt-label');
  const diamondLabel = document.getElementById('diamond-label');
  const progressFill = document.getElementById('progress-fill');
  const progressPct = document.getElementById('progress-pct');
  const wordSlotsEl = document.getElementById('word-slots');
  const bonusPill = document.getElementById('bonus-pill');
  const bgmBtn = document.getElementById('bgm-btn');
  const muteBtn = document.getElementById('mute-btn');
  const pauseBtn = document.getElementById('pause-btn');
  const shopBtn = document.getElementById('shop-btn');
  const overlayShopBtn = document.getElementById('overlay-shop-btn');
  const ranksBtn = document.getElementById('ranks-btn');
  const levelPills = document.getElementById('level-pills');
  const overlay = document.getElementById('overlay');
  const overlaySubtitle = document.getElementById('overlay-subtitle');
  const overlayStats = document.getElementById('overlay-stats');
  const speedSelector = document.getElementById('speed-selector');
  const startBtn = document.getElementById('start-btn');

  const pauseModal = document.getElementById('pause-modal');
  const resumeBtn = document.getElementById('resume-btn');
  const restartBtn = document.getElementById('restart-btn');

  const shopModal = document.getElementById('shop-modal');
  const shopDiamonds = document.getElementById('shop-diamonds');
  const shopGrid = document.getElementById('shop-grid');
  const closeShopBtn = document.getElementById('close-shop-btn');

  const ranksModal = document.getElementById('ranks-modal');
  const ranksList = document.getElementById('ranks-list');
  const closeRanksBtn = document.getElementById('close-ranks-btn');

  // --- Persistent Save Data ---
  const STORAGE_KEY = 'scale_shift_save_v1';
  const SHOP_ITEMS = [
    { id: 'col_cyan', category: 'color', name: 'Neon Cyan', value: '#00f0ff', cost: 0 },
    { id: 'col_magenta', category: 'color', name: 'Hot Magenta', value: '#ff2a85', cost: 5 },
    { id: 'col_gold', category: 'color', name: 'Solar Gold', value: '#facc15', cost: 8 },
    { id: 'col_emerald', category: 'color', name: 'Emerald', value: '#00ff9d', cost: 10 },
    { id: 'col_violet', category: 'color', name: 'Hyper Violet', value: '#a855f7', cost: 12 },
    { id: 'face_classic', category: 'face', name: 'Classic Spoke', value: 'classic', cost: 0 },
    { id: 'face_smiley', category: 'face', name: 'Smiley Face', value: 'smiley', cost: 8 },
    { id: 'face_fish', category: 'face', name: 'Fish Face', value: 'fish', cost: 10 },
    { id: 'face_shades', category: 'face', name: 'Sunglasses', value: 'shades', cost: 15 },
    { id: 'hat_none', category: 'hat', name: 'No Hat', value: 'none', cost: 0 },
    { id: 'hat_santa', category: 'hat', name: 'Christmas Hat', value: 'santa', cost: 12 },
    { id: 'hat_crown', category: 'hat', name: 'Neon Crown', value: 'crown', cost: 20 },
    { id: 'bgm_synth', category: 'music', name: 'Synthwave', value: 'synth', cost: 0 },
    { id: 'bgm_chiptune', category: 'music', name: '8-Bit Chiptune', value: 'chiptune', cost: 10 },
    { id: 'bgm_ambient', category: 'music', name: 'Deep Pulse', value: 'ambient', cost: 12 }
  ];

  function loadSave() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (!parsed.equipped.music) parsed.equipped.music = 'bgm_synth';
        if (!parsed.unlocked.includes('bgm_synth')) parsed.unlocked.push('bgm_synth');
        return parsed;
      }
    } catch (_) {}
    return {
      diamonds: 0,
      unlocked: ['col_cyan', 'face_classic', 'hat_none', 'bgm_synth'],
      equipped: { color: 'col_cyan', face: 'face_classic', hat: 'hat_none', music: 'bgm_synth' },
      scores: {}
    };
  }

  function writeSave() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
    } catch (_) {}
  }

  const saveData = loadSave();

  // --- Procedural Web Audio Synth & BGM ---
  const Synth = {
    ctx: null,
    muted: false,
    bgmMuted: false,
    bgmTimer: null,
    bgmStep: 0,
    init() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
    },
    playSweep(fromFreq, toFreq, duration, type = 'triangle', gainVal = 0.12) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(fromFreq, now);
      osc.frequency.exponentialRampToValueAtTime(toFreq, now + duration);
      gain.gain.setValueAtTime(gainVal, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration);
    },
    shrink() { this.playSweep(520, 210, 0.09, 'triangle', 0.11); },
    expand() { this.playSweep(220, 480, 0.1, 'sine', 0.11); },
    diamond() { this.playSweep(880, 1320, 0.08, 'sine', 0.1); },
    letter() { this.playSweep(660, 990, 0.12, 'triangle', 0.12); },
    wordWin() {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
        setTimeout(() => this.playSweep(f, f * 1.02, 0.15, 'triangle', 0.13), i * 55);
      });
    },
    powerup() {
      this.playSweep(330, 660, 0.14, 'triangle', 0.13);
      setTimeout(() => this.playSweep(660, 990, 0.14, 'sine', 0.11), 65);
    },
    flip() { this.playSweep(300, 600, 0.16, 'sawtooth', 0.09); },
    crash() {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime;
      this.playSweep(150, 38, 0.24, 'sawtooth', 0.2);
      const bufferSize = this.ctx.sampleRate * 0.18;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 900;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    },
    win() {
      if (this.muted || !this.ctx) return;
      [440, 554.37, 659.25, 880].forEach((freq, i) => {
        setTimeout(() => this.playSweep(freq, freq * 1.02, 0.18, 'triangle', 0.12), i * 70);
      });
    },
    startBGM(bpm) {
      this.stopBGM();
      if (this.bgmMuted || !this.ctx) return;
      const trackItem = SHOP_ITEMS.find((i) => i.id === saveData.equipped.music);
      const track = trackItem ? trackItem.value : 'synth';
      const stepMs = (60 / bpm / 2) * 1000;
      const bassNotes = [110, 110, 130.81, 146.83, 110, 110, 164.81, 146.83];
      const arpNotes = [440, 523.25, 659.25, 523.25, 440, 587.33, 659.25, 783.99];
      this.bgmStep = 0;
      this.bgmTimer = setInterval(() => {
        if (this.bgmMuted || !this.ctx || state !== 'playing') return;
        const idx = this.bgmStep % bassNotes.length;
        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = track === 'chiptune' ? 'square' : track === 'ambient' ? 'sine' : 'sawtooth';
        osc.frequency.setValueAtTime(bassNotes[idx] * (track === 'ambient' ? 0.5 : 1), now);
        gain.gain.setValueAtTime(track === 'ambient' ? 0.06 : 0.04, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.14);

        if (this.bgmStep % 2 === 1) {
          const aOsc = this.ctx.createOscillator();
          const aGain = this.ctx.createGain();
          aOsc.type = track === 'chiptune' ? 'square' : track === 'ambient' ? 'sine' : 'triangle';
          aOsc.frequency.setValueAtTime(arpNotes[idx], now);
          aGain.gain.setValueAtTime(0.028, now);
          aGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
          aOsc.connect(aGain);
          aGain.connect(this.ctx.destination);
          aOsc.start(now);
          aOsc.stop(now + 0.12);
        }
        this.bgmStep += 1;
      }, stepMs);
    },
    stopBGM() {
      if (this.bgmTimer) {
        clearInterval(this.bgmTimer);
        this.bgmTimer = null;
      }
    }
  };

  // --- Level Builder (Beat-synced) ---
  function buildLevel(name, bpm, speed, accent, bonusWord, pattern) {
    const beatPx = (60 / bpm) * speed;
    const obstacles = [];
    const collectibles = [];
    let maxBeat = 0;
    let letterIdx = 0;

    for (const item of pattern) {
      const [beat, type, arg = 0.6] = item;
      const x = beat * beatPx;
      if (type === 'gap') {
        const w = Math.max(36, Math.min(arg * beatPx, 54));
        obstacles.push({ type: 'gap', x, w });
      } else if (type === 'ceil') {
        const w = Math.max(52, arg * beatPx);
        obstacles.push({ type: 'ceil', x, w, clearance: 28 });
      } else if (type === 'flip') {
        obstacles.push({ type: 'flip', x, w: 18, triggered: false });
      } else if (type === 'diamond') {
        collectibles.push({ type: 'diamond', x, yOff: arg, collected: false });
      } else if (type === 'letter') {
        const char = bonusWord[letterIdx] || '?';
        collectibles.push({ type: 'letter', char, index: letterIdx, x, yOff: arg, collected: false });
        letterIdx += 1;
      } else if (type === 'shield' || type === 'flight' || type === 'dash') {
        collectibles.push({ type: type, x, yOff: -36, collected: false });
      }
      const span = typeof arg === 'number' && (type === 'gap' || type === 'ceil') ? arg : 0.5;
      if (beat + span > maxBeat) maxBeat = beat + span;
    }

    return {
      name,
      bpm,
      speed,
      beatPx,
      accent,
      bonusWord,
      obstacles,
      collectibles,
      length: (maxBeat + 4) * beatPx
    };
  }

  const LEVELS = [
    buildLevel('01 // PULSE', 120, 420, '#00f0ff', 'PULSE', [
      [4, 'gap'], [4, 'letter', -36],
      [7, 'gap'], [7, 'diamond', -34],
      [10, 'gap'], [10, 'letter', -36],
      [14, 'ceil', 0.8], [14.4, 'diamond', -12],
      [18, 'ceil', 0.8], [18.4, 'letter', -14],
      [22, 'gap'], [25, 'ceil', 0.7], [26.5, 'letter', -30],
      [28, 'gap'], [31, 'ceil', 0.7],
      [33, 'diamond', -32], [34, 'letter', -32],
      [35, 'gap'], [37, 'ceil', 0.6], [39, 'gap'], [41, 'ceil', 0.8]
    ]),
    buildLevel('02 // SYNCOPATE', 136, 490, '#ff2a85', 'SHIFT', [
      [4, 'ceil', 0.7], [5.2, 'letter', -30],
      [6.5, 'gap'], [6.5, 'diamond', -34],
      [9, 'ceil', 0.7], [11.5, 'gap'], [11.5, 'letter', -34],
      [13, 'flip'],
      [15, 'ceil', 0.8], [17.5, 'gap'], [17.5, 'letter', -34],
      [20, 'shield'],
      [21.5, 'ceil', 0.7], [23.5, 'gap'], [25.5, 'ceil', 0.7], [26.5, 'letter', -30],
      [27.5, 'flip'],
      [29.5, 'dash'],
      [31, 'ceil', 1.2], [33.5, 'gap'], [35, 'ceil', 0.6], [37, 'gap'],
      [39, 'letter', -32], [40, 'diamond', -32], [41, 'ceil', 0.8]
    ]),
    buildLevel('03 // OVERDRIVE', 152, 560, '#a855f7', 'FLASH', [
      [4, 'gap'], [4, 'letter', -34], [5.5, 'ceil', 0.6], [7, 'gap'],
      [8.5, 'flip'],
      [10, 'ceil', 0.9], [11.2, 'letter', -30], [12.5, 'gap'], [12.5, 'diamond', -34],
      [14.5, 'flight'],
      [16, 'gap'], [17.5, 'ceil', 0.7], [19, 'gap'], [19, 'letter', -34], [20.5, 'ceil', 0.7],
      [22.5, 'flip'],
      [24, 'dash'],
      [25.5, 'ceil', 1.3], [27, 'letter', -30], [28, 'gap'], [29.5, 'ceil', 0.6],
      [31.5, 'flip'],
      [33, 'shield'],
      [34.5, 'gap'], [36, 'ceil', 0.6], [37.5, 'gap'], [37.5, 'letter', -34], [39, 'ceil', 0.8],
      [41, 'diamond', -32], [42, 'diamond', -32], [43, 'gap']
    ]),
    buildLevel('04 // FROSTBITE', 144, 520, '#38bdf8', 'FROST', [
      [4, 'ceil', 0.7], [4, 'letter', -12], [6, 'gap'], [8, 'flip'],
      [10, 'gap'], [10, 'letter', -34], [12, 'ceil', 0.8],
      [14, 'flight'], [16, 'gap'], [17.5, 'letter', -32], [19, 'ceil', 0.7],
      [21, 'flip'], [23, 'shield'],
      [24.5, 'ceil', 1.0], [27, 'gap'], [27, 'letter', -34], [29, 'ceil', 0.7],
      [31.5, 'gap'], [33, 'letter', -32], [34.5, 'ceil', 0.8], [37, 'gap']
    ]),
    buildLevel('05 // SOLARIS', 160, 580, '#facc15', 'SOLAR', [
      [4, 'gap'], [4, 'letter', -34], [5.5, 'ceil', 0.6], [7, 'flip'],
      [8.5, 'dash'], [10, 'ceil', 1.1], [11.5, 'letter', -30],
      [13, 'gap'], [14.5, 'ceil', 0.6], [16, 'flip'],
      [17.5, 'flight'], [19, 'gap'], [19, 'letter', -34], [20.5, 'ceil', 0.7],
      [22.5, 'shield'], [24, 'flip'],
      [25.5, 'gap'], [27, 'letter', -34], [28.5, 'ceil', 0.7], [30.5, 'gap'],
      [32, 'letter', -32], [33.5, 'ceil', 0.9], [36, 'gap']
    ])
  ];

  // --- Game Constants & State ---
  const R_MAX = 28;
  const R_MIN = 9;
  const GAP_SAFE_RADIUS = 18;
  const RESTART_DELAY = 0.95;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let floorY = 0;
  let ceilY = 0;

  let currentLevelIdx = 0;
  let speedMult = 1;
  let attempts = 1;
  let state = 'menu'; // 'menu' | 'playing' | 'crashing' | 'won'
  let crashTimer = 0;
  let shakeTime = 0;

  let isHolding = false;
  let playerX = 0;
  let playerYOffset = 0;
  let radius = R_MAX;
  let rotation = 0;

  let gravityDir = 1;
  let flipT = 0;
  let activeBonus = null;
  let collectedLetters = [];
  let wordBannerTimer = 0;

  const trail = [];
  const particles = [];
  const bgParticles = Array.from({ length: 36 }, () => ({
    x: Math.random(),
    y: Math.random(),
    s: 1 + Math.random() * 2,
    spd: 0.04 + Math.random() * 0.08
  }));

  function getEquippedColor() {
    const item = SHOP_ITEMS.find((i) => i.id === saveData.equipped.color);
    return item ? item.value : LEVELS[currentLevelIdx].accent;
  }

  function updateDiamondHUD() {
    diamondLabel.textContent = `◆ ${String(saveData.diamonds).padStart(2, '0')}`;
  }

  function renderWordSlots() {
    const word = LEVELS[currentLevelIdx].bonusWord;
    wordSlotsEl.innerHTML = '';
    for (let i = 0; i < word.length; i++) {
      const div = document.createElement('div');
      div.className = 'word-slot' + (collectedLetters[i] ? ' filled' : '');
      div.textContent = collectedLetters[i] ? word[i] : '_';
      wordSlotsEl.appendChild(div);
    }
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    floorY = Math.round(height * 0.72);
    ceilY = Math.round(height * 0.28);
  }

  function loadLevel(idx) {
    currentLevelIdx = idx;
    attempts = 1;
    const lvl = LEVELS[currentLevelIdx];
    levelLabel.textContent = lvl.name;
    levelLabel.style.color = lvl.accent;
    attemptLabel.textContent = `ATTEMPT ${String(attempts).padStart(2, '0')}`;
    document.querySelectorAll('.pill').forEach((p, i) => {
      p.classList.toggle('active', i === currentLevelIdx);
    });
    updateDiamondHUD();
    resetRun();
  }

  function resetRun() {
    playerX = 0;
    playerYOffset = 0;
    radius = R_MAX;
    rotation = 0;
    gravityDir = 1;
    flipT = 0;
    activeBonus = null;
    wordBannerTimer = 0;
    bonusPill.classList.add('hidden');
    trail.length = 0;
    particles.length = 0;

    const lvl = LEVELS[currentLevelIdx];
    collectedLetters = new Array(lvl.bonusWord.length).fill(false);
    renderWordSlots();

    for (const obs of lvl.obstacles) {
      if (obs.type === 'flip') obs.triggered = false;
    }
    for (const col of lvl.collectibles) {
      col.collected = false;
    }

    progressFill.style.width = '0%';
    progressPct.textContent = '0%';
  }

  function startPlaying() {
    Synth.init();
    overlay.classList.add('hidden');
    overlayStats.classList.add('hidden');
    resetRun();
    state = 'playing';
    Synth.startBGM(LEVELS[currentLevelIdx].bpm * speedMult);
  }

  function triggerCrash() {
    state = 'crashing';
    crashTimer = RESTART_DELAY;
    shakeTime = 0.26;
    Synth.crash();
    Synth.stopBGM();

    const screenX = width * 0.22;
    const trackY = floorY + (ceilY - floorY) * flipT;
    const normalDir = 1 - 2 * flipT;
    const screenY = trackY - normalDir * radius + playerYOffset;
    const accent = getEquippedColor();

    for (let i = 0; i < 32; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 120 + Math.random() * 400;
      particles.push({
        x: screenX,
        y: screenY,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 60 * normalDir,
        size: 2 + Math.random() * 4.5,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color: i % 3 === 0 ? '#ffffff' : accent
      });
    }
  }

  function grantRandomGift() {
    const locked = SHOP_ITEMS.filter((i) => !saveData.unlocked.includes(i.id));
    if (locked.length === 0) return null;
    const gift = locked[Math.floor(Math.random() * locked.length)];
    saveData.unlocked.push(gift.id);
    return gift;
  }

  function triggerWin() {
    state = 'won';
    Synth.stopBGM();
    Synth.win();

    const speedLabel = speedMult < 1 ? 'SLOW' : speedMult > 1 ? 'FAST' : 'MED';
    const score = Math.max(100, Math.round(1000 * speedMult + saveData.diamonds * 10 - (attempts - 1) * 50));
    const lvlKey = String(currentLevelIdx);
    if (!saveData.scores[lvlKey]) saveData.scores[lvlKey] = [];
    saveData.scores[lvlKey].push({ score, speed: speedLabel, attempts });
    saveData.scores[lvlKey].sort((a, b) => b.score - a.score);
    saveData.scores[lvlKey] = saveData.scores[lvlKey].slice(0, 5);

    const gift = grantRandomGift();
    writeSave();

    const isLast = currentLevelIdx === LEVELS.length - 1;
    overlaySubtitle.innerHTML = isLast
      ? 'ALL THREE LEVELS CLEARED!<br />PURE PRECISION.'
      : `${LEVELS[currentLevelIdx].name} COMPLETE.`;

    let statsText = `SCORE: ${score} • ATTEMPTS: ${attempts} • ◆ ${saveData.diamonds}`;
    if (gift) statsText += `<br />🎁 GIFT UNLOCKED: ${gift.name.toUpperCase()}!`;
    overlayStats.innerHTML = statsText;
    overlayStats.classList.remove('hidden');
    startBtn.textContent = isLast ? 'PLAY AGAIN' : 'NEXT LEVEL';
    overlay.classList.remove('hidden');
  }

  // --- Shop & Leaderboard UI ---
  function renderShop() {
    shopDiamonds.textContent = `◆ ${String(saveData.diamonds).padStart(2, '0')}`;
    shopGrid.innerHTML = '';
    for (const item of SHOP_ITEMS) {
      const unlocked = saveData.unlocked.includes(item.id);
      const equipped = saveData.equipped[item.category] === item.id;
      const card = document.createElement('div');
      card.className = 'shop-item' + (equipped ? ' equipped' : '');
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', `${item.name}, ${
        equipped ? 'equipped' : unlocked ? 'owned' : `buy for ${item.cost} diamonds`
      }`);
      card.innerHTML = `
        <div class="shop-item-name">${item.name}</div>
        <div class="shop-item-meta">${item.category.toUpperCase()} • ${
          equipped ? 'EQUIPPED' : unlocked ? 'OWNED' : `◆ ${item.cost}`
        }</div>
      `;
      card.addEventListener('click', () => {
        Synth.init();
        if (unlocked) {
          saveData.equipped[item.category] = item.id;
          Synth.diamond();
        } else if (saveData.diamonds >= item.cost) {
          saveData.diamonds -= item.cost;
          saveData.unlocked.push(item.id);
          saveData.equipped[item.category] = item.id;
          Synth.powerup();
        }
        writeSave();
        updateDiamondHUD();
        renderShop();
      });
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          card.click();
        }
      });
      shopGrid.appendChild(card);
    }
  }

  function renderRanks() {
    ranksList.innerHTML = '';
    LEVELS.forEach((lvl, idx) => {
      const header = document.createElement('div');
      header.style.color = lvl.accent;
      header.style.fontWeight = '700';
      header.style.marginTop = idx > 0 ? '8px' : '0';
      header.textContent = lvl.name;
      ranksList.appendChild(header);

      const list = saveData.scores[String(idx)] || [];
      if (list.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'rank-row';
        empty.style.opacity = '0.5';
        empty.textContent = 'No clears yet';
        ranksList.appendChild(empty);
      } else {
        list.forEach((entry, i) => {
          const row = document.createElement('div');
          row.className = 'rank-row';
          row.innerHTML = `<span>#${i + 1} • ${entry.score} PTS</span><span>${entry.speed} • ${entry.attempts} ATT</span>`;
          ranksList.appendChild(row);
        });
      }
    });
  }

  // --- Input Handling ---
  function setHold(active) {
    if (state === 'playing' && active !== isHolding) {
      if (active) Synth.shrink();
      else Synth.expand();
    }
    isHolding = active;
  }

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && !e.repeat) {
      e.preventDefault();
      if (!shopModal.classList.contains('hidden') || !ranksModal.classList.contains('hidden')) return;
      if (state === 'menu' || state === 'won') {
        if (state === 'won') loadLevel((currentLevelIdx + 1) % LEVELS.length);
        startPlaying();
      } else if (state === 'crashing' && crashTimer < RESTART_DELAY - 0.25) {
        crashTimer = 0;
      } else {
        setHold(true);
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      setHold(false);
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    Synth.init();
    if (state === 'crashing' && crashTimer < RESTART_DELAY - 0.25) {
      crashTimer = 0;
    } else if (state === 'playing') {
      setHold(true);
    }
  });

  window.addEventListener('pointerup', () => setHold(false));
  window.addEventListener('pointercancel', () => setHold(false));

  startBtn.addEventListener('click', () => {
    if (state === 'won') loadLevel((currentLevelIdx + 1) % LEVELS.length);
    startPlaying();
  });

  speedSelector.addEventListener('click', (e) => {
    const btn = e.target.closest('.speed-btn');
    if (!btn) return;
    speedMult = Number(btn.dataset.speed);
    document.querySelectorAll('.speed-btn').forEach((b) => b.classList.toggle('active', b === btn));
  });

  bgmBtn.addEventListener('click', () => {
    Synth.init();
    Synth.bgmMuted = !Synth.bgmMuted;
    bgmBtn.textContent = Synth.bgmMuted ? 'BGM: OFF' : 'BGM: ON';
    if (Synth.bgmMuted) Synth.stopBGM();
    else if (state === 'playing') Synth.startBGM(LEVELS[currentLevelIdx].bpm * speedMult);
  });

  muteBtn.addEventListener('click', () => {
    Synth.muted = !Synth.muted;
    muteBtn.textContent = Synth.muted ? 'SFX: OFF' : 'SFX: ON';
  });

  function pauseGame(showModal = true) {
    if (state !== 'playing') return false;
    isHolding = false;
    state = 'paused';
    Synth.stopBGM();
    if (showModal) pauseModal.classList.remove('hidden');
    return true;
  }

  function resumeGame() {
    if (state !== 'paused') return false;
    pauseModal.classList.add('hidden');
    state = 'playing';
    isHolding = false;
    Synth.startBGM(LEVELS[currentLevelIdx].bpm * speedMult);
    return true;
  }

  function togglePause() {
    if (state === 'playing') pauseGame(true);
    else if (state === 'paused') resumeGame();
  }

  pauseBtn.addEventListener('click', togglePause);
  resumeBtn.addEventListener('click', togglePause);
  restartBtn.addEventListener('click', () => {
    pauseModal.classList.add('hidden');
    attempts += 1;
    attemptLabel.textContent = `ATTEMPT ${String(attempts).padStart(2, '0')}`;
    startPlaying();
  });

  window.addEventListener('blur', () => setHold(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setHold(false);
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state === 'playing' || state === 'paused') togglePause();
    }
  });

  overlayShopBtn.addEventListener('click', () => {
    renderShop();
    shopModal.classList.remove('hidden');
  });

  shopBtn.addEventListener('click', () => {
    renderShop();
    shopModal.classList.remove('hidden');
  });
  closeShopBtn.addEventListener('click', () => shopModal.classList.add('hidden'));

  ranksBtn.addEventListener('click', () => {
    renderRanks();
    ranksModal.classList.remove('hidden');
  });
  closeRanksBtn.addEventListener('click', () => ranksModal.classList.add('hidden'));

  levelPills.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    loadLevel(Number(btn.dataset.level));
    if (state !== 'menu') startPlaying();
  });

  // --- Update & Render ---
  let lastTime = performance.now();

  function emitHint(curSpeed) {
    const lvl = LEVELS[currentLevelIdx];
    const lookahead = Math.max(130, curSpeed * 0.28);
    let nextObs = null;
    let recommendedAction = 'any';
    let reason = 'clear';

    if (activeBonus !== null) {
      reason = 'invincible';
    } else {
      for (const obs of lvl.obstacles) {
        if (obs.type === 'flip') continue;
        if (obs.x + obs.w < playerX - radius) continue;
        const distPx = Math.max(0, obs.x - playerX);
        if (distPx <= lookahead) {
          nextObs = {
            type: obs.type,
            distPx: Math.round(distPx),
            timeMs: Math.round((distPx / Math.max(1, curSpeed)) * 1000)
          };
          recommendedAction = obs.type === 'ceil' ? 'hold' : 'release';
          reason = obs.type === 'ceil' ? 'ceil_ahead' : 'gap_ahead';
          break;
        }
        break;
      }
    }

    const hint = {
      state,
      level: currentLevelIdx,
      progress: Number((playerX / lvl.length).toFixed(3)),
      player: {
        x: Math.round(playerX),
        radius: Number(radius.toFixed(1)),
        isHolding,
        gravityDir,
        activeBonus: activeBonus ? activeBonus.type : null
      },
      recommendedAction,
      reason,
      nextObstacle: nextObs
    };

    window.__SCALE_SHIFT_HINT__ = hint;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ type: 'scaleshift:hint', detail: hint }, '*');
    }
  }

  function update(dt) {
    const lvl = LEVELS[currentLevelIdx];

    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (wordBannerTimer > 0) wordBannerTimer = Math.max(0, wordBannerTimer - dt);

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 680 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    if (state === 'crashing') {
      crashTimer -= dt;
      if (crashTimer <= 0) {
        attempts += 1;
        attemptLabel.textContent = `ATTEMPT ${String(attempts).padStart(2, '0')}`;
        resetRun();
        state = 'playing';
        Synth.startBGM(lvl.bpm * speedMult);
        if (isHolding) Synth.shrink();
      }
      return;
    }

    if (state !== 'playing') {
      emitHint(lvl.speed * speedMult);
      return;
    }

    const targetFlip = gravityDir === -1 ? 1 : 0;
    flipT += (targetFlip - flipT) * Math.min(1, 12 * dt);

    if (activeBonus) {
      activeBonus.timer -= dt;
      if (activeBonus.timer <= 0) {
        activeBonus = null;
        bonusPill.classList.add('hidden');
      } else {
        bonusPill.textContent = `${activeBonus.type.toUpperCase()} ${activeBonus.timer.toFixed(1)}s`;
      }
    }

    const targetR = isHolding ? R_MIN : R_MAX;
    const lerpSpeed = isHolding ? 22 : 18;
    radius += (targetR - radius) * Math.min(1, lerpSpeed * dt);

    const targetYOff = activeBonus && activeBonus.type === 'flight'
      ? ((ceilY - floorY) * 0.5) * (1 - 2 * flipT)
      : 0;
    playerYOffset += (targetYOff - playerYOffset) * Math.min(1, 10 * dt);

    const dashMult = activeBonus && activeBonus.type === 'dash' ? 1.45 : 1;
    const curSpeed = lvl.speed * speedMult * dashMult;
    playerX += curSpeed * dt;
    rotation += (curSpeed * dt) / Math.max(radius, 6);
    emitHint(curSpeed);

    trail.push({ x: playerX, r: radius, yOff: playerYOffset, flipT });
    if (trail.length > 18) trail.shift();

    const pct = Math.min(100, Math.max(0, (playerX / lvl.length) * 100));
    progressFill.style.width = `${pct.toFixed(1)}%`;
    progressPct.textContent = `${Math.floor(pct)}%`;

    if (playerX >= lvl.length) {
      triggerWin();
      return;
    }

    for (const col of lvl.collectibles) {
      if (col.collected) continue;
      if (Math.abs(col.x - playerX) < radius + 16) {
        col.collected = true;
        if (col.type === 'diamond') {
          saveData.diamonds += 1;
          writeSave();
          updateDiamondHUD();
          Synth.diamond();
        } else if (col.type === 'letter') {
          collectedLetters[col.index] = true;
          renderWordSlots();
          if (collectedLetters.every(Boolean)) {
            saveData.diamonds += 10;
            writeSave();
            updateDiamondHUD();
            wordBannerTimer = 1.6;
            Synth.wordWin();
          } else {
            Synth.letter();
          }
        } else {
          const dur = col.type === 'dash' ? 1.8 : 3.5;
          activeBonus = { type: col.type, timer: dur, max: dur };
          bonusPill.classList.remove('hidden');
          Synth.powerup();
        }
      }
    }

    const isInvincible = activeBonus !== null;
    for (const obs of lvl.obstacles) {
      if (obs.x > playerX + R_MAX + 10) break;
      if (obs.x + obs.w < playerX - R_MAX - 10) continue;

      if (obs.type === 'flip') {
        if (!obs.triggered && playerX >= obs.x) {
          obs.triggered = true;
          gravityDir *= -1;
          Synth.flip();
        }
      } else if (!isInvincible) {
        if (obs.type === 'gap') {
          if (playerX > obs.x + 5 && playerX < obs.x + obs.w - 5) {
            if (radius < GAP_SAFE_RADIUS) {
              playerYOffset = 18 * (1 - 2 * flipT);
              triggerCrash();
              return;
            }
          }
        } else if (obs.type === 'ceil') {
          if (playerX + radius * 0.78 > obs.x && playerX - radius * 0.78 < obs.x + obs.w) {
            if (radius * 2 > obs.clearance) {
              triggerCrash();
              return;
            }
          }
        }
      }
    }
  }

  function drawCosmetics(r, normalDir) {
    const faceItem = SHOP_ITEMS.find((i) => i.id === saveData.equipped.face);
    const face = faceItem ? faceItem.value : 'classic';
    const hatItem = SHOP_ITEMS.find((i) => i.id === saveData.equipped.hat);
    const hat = hatItem ? hatItem.value : 'none';

    if (face === 'classic') {
      ctx.save();
      ctx.rotate(rotation * normalDir);
      ctx.strokeStyle = '#06070d';
      ctx.lineWidth = Math.max(1.5, r * 0.12);
      ctx.beginPath();
      ctx.moveTo(-r * 0.35, 0);
      ctx.lineTo(r * 0.35, 0);
      ctx.stroke();
      ctx.restore();
    } else if (face === 'smiley') {
      ctx.fillStyle = '#06070d';
      ctx.beginPath();
      ctx.arc(-r * 0.25, -r * 0.15, r * 0.1, 0, Math.PI * 2);
      ctx.arc(r * 0.25, -r * 0.15, r * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#06070d';
      ctx.lineWidth = Math.max(1.5, r * 0.1);
      ctx.beginPath();
      ctx.arc(0, r * 0.05, r * 0.3, 0.2, Math.PI - 0.2);
      ctx.stroke();
    } else if (face === 'fish') {
      ctx.fillStyle = '#06070d';
      ctx.beginPath();
      ctx.arc(r * 0.2, -r * 0.18, r * 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#06070d';
      ctx.lineWidth = Math.max(1.5, r * 0.1);
      ctx.beginPath();
      ctx.arc(r * 0.38, r * 0.15, r * 0.12, 0, Math.PI * 2);
      ctx.stroke();
    } else if (face === 'shades') {
      ctx.fillStyle = '#06070d';
      ctx.fillRect(-r * 0.55, -r * 0.28, r * 0.48, r * 0.28);
      ctx.fillRect(r * 0.07, -r * 0.28, r * 0.48, r * 0.28);
      ctx.fillRect(-r * 0.1, -r * 0.2, r * 0.2, r * 0.08);
    }

    if (hat === 'santa') {
      ctx.save();
      ctx.translate(0, -r * 0.85 * normalDir);
      ctx.scale(1, normalDir);
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.moveTo(-r * 0.6, 0);
      ctx.lineTo(0, -r * 0.9);
      ctx.lineTo(r * 0.6, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-r * 0.65, -r * 0.12, r * 1.3, r * 0.22);
      ctx.beginPath();
      ctx.arc(0, -r * 0.92, r * 0.18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (hat === 'crown') {
      ctx.save();
      ctx.translate(0, -r * 0.88 * normalDir);
      ctx.scale(1, normalDir);
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, 0);
      ctx.lineTo(-r * 0.55, -r * 0.55);
      ctx.lineTo(-r * 0.2, -r * 0.25);
      ctx.lineTo(0, -r * 0.65);
      ctx.lineTo(r * 0.2, -r * 0.25);
      ctx.lineTo(r * 0.55, -r * 0.55);
      ctx.lineTo(r * 0.55, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  function draw() {
    const lvl = LEVELS[currentLevelIdx];
    const accent = getEquippedColor();
    const playerScreenX = width * 0.22;
    const camX = playerX - playerScreenX;

    const trackY = floorY + (ceilY - floorY) * flipT;
    const oppY = ceilY + (floorY - ceilY) * flipT;
    const normalDir = 1 - 2 * flipT;

    ctx.save();
    if (shakeTime > 0) {
      const mag = (shakeTime / 0.26) * 9;
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    ctx.fillStyle = '#06070d';
    ctx.fillRect(0, 0, width, height);

    // Animated background world particles
    const dtBg = 0.016;
    ctx.fillStyle = lvl.accent;
    for (const bp of bgParticles) {
      bp.x -= bp.spd * dtBg * (state === 'playing' ? 1.5 : 0.4);
      if (currentLevelIdx === 3) bp.y += 0.05 * dtBg; // Frostbite snow
      if (currentLevelIdx === 4) bp.y -= 0.06 * dtBg; // Solaris embers
      if (bp.x < 0) bp.x += 1;
      if (bp.y > 1) bp.y -= 1;
      if (bp.y < 0) bp.y += 1;
      ctx.globalAlpha = 0.18;
      ctx.fillRect(bp.x * width, bp.y * height, bp.s, bp.s);
    }
    ctx.globalAlpha = 1;

    const gridStep = lvl.beatPx;
    const offset = -(camX % gridStep);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = offset; x < width; x += gridStep) {
      ctx.moveTo(x, ceilY);
      ctx.lineTo(x, floorY);
    }
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, oppY);
    ctx.lineTo(width, oppY);
    ctx.stroke();

    ctx.strokeStyle = lvl.accent;
    ctx.lineWidth = 3;
    ctx.shadowColor = lvl.accent;
    ctx.shadowBlur = 12;

    let drawCursor = 0;
    for (const obs of lvl.obstacles) {
      if (obs.type !== 'gap') continue;
      const gx = obs.x - camX;
      if (gx + obs.w < 0) continue;
      if (gx > width) break;

      if (gx > drawCursor) {
        ctx.beginPath();
        ctx.moveTo(drawCursor, trackY);
        ctx.lineTo(gx, trackY);
        ctx.stroke();
      }
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.shadowColor = '#38bdf8';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(gx, trackY);
      ctx.lineTo(gx, trackY + 36 * normalDir);
      ctx.moveTo(gx + obs.w, trackY);
      ctx.lineTo(gx + obs.w, trackY + 36 * normalDir);
      ctx.stroke();
      ctx.restore();

      drawCursor = gx + obs.w;
    }

    if (drawCursor < width) {
      ctx.beginPath();
      ctx.moveTo(drawCursor, trackY);
      ctx.lineTo(width, trackY);
      ctx.stroke();
    }
    ctx.shadowBlur = 0;

    for (const obs of lvl.obstacles) {
      const cx = obs.x - camX;
      if (cx + obs.w < -20 || cx > width + 20) continue;

      if (obs.type === 'ceil') {
        const bottomEdge = trackY - obs.clearance * normalDir;
        const topY = Math.min(oppY, bottomEdge);
        const h = Math.abs(bottomEdge - oppY);

        const grad = ctx.createLinearGradient(cx, oppY, cx, bottomEdge);
        grad.addColorStop(0, 'rgba(255, 42, 133, 0.08)');
        grad.addColorStop(1, 'rgba(255, 42, 133, 0.38)');
        ctx.fillStyle = grad;
        ctx.fillRect(cx, topY, obs.w, h);

        ctx.strokeStyle = '#ff2a85';
        ctx.lineWidth = 2.5;
        ctx.shadowColor = '#ff2a85';
        ctx.shadowBlur = 12;
        ctx.strokeRect(cx, topY, obs.w, h);
        ctx.shadowBlur = 0;
      } else if (obs.type === 'flip') {
        ctx.save();
        ctx.strokeStyle = '#facc15';
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 16;
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(cx, ceilY);
        ctx.lineTo(cx, floorY);
        ctx.stroke();
        ctx.restore();
      }
    }

    const nowSec = performance.now() * 0.004;
    for (const col of lvl.collectibles) {
      if (col.collected) continue;
      const sx = col.x - camX;
      if (sx < -30 || sx > width + 30) continue;
      const sy = trackY + col.yOff * normalDir + Math.sin(nowSec + col.x * 0.02) * 4;

      ctx.save();
      ctx.translate(sx, sy);
      if (col.type === 'diamond') {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = '#facc15';
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 12;
        ctx.fillRect(-7, -7, 14, 14);
      } else if (col.type === 'letter') {
        ctx.fillStyle = 'rgba(0, 240, 255, 0.2)';
        ctx.strokeStyle = '#00f0ff';
        ctx.shadowColor = '#00f0ff';
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(-11, -11, 22, 22, 5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(col.char, 0, 1);
      } else {
        const colorMap = { shield: '#00ff9d', flight: '#38bdf8', dash: '#facc15' };
        const c = colorMap[col.type] || '#ffffff';
        ctx.strokeStyle = c;
        ctx.fillStyle = 'rgba(6, 7, 13, 0.85)';
        ctx.shadowColor = c;
        ctx.shadowBlur = 14;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = c;
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(col.type[0].toUpperCase(), 0, 1);
      }
      ctx.restore();
    }

    const finishScreenX = lvl.length - camX;
    if (finishScreenX >= -20 && finishScreenX <= width + 20) {
      ctx.strokeStyle = '#00ff9d';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.moveTo(finishScreenX, ceilY);
      ctx.lineTo(finishScreenX, floorY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (state === 'playing') {
      const trailColor = activeBonus
        ? (activeBonus.type === 'dash' ? '#facc15' : activeBonus.type === 'flight' ? '#38bdf8' : '#00ff9d')
        : accent;
      for (let i = 0; i < trail.length; i++) {
        const t = trail[i];
        const alpha = ((i + 1) / trail.length) * 0.24;
        const tx = t.x - camX;
        const tTrackY = floorY + (ceilY - floorY) * t.flipT;
        const tNorm = 1 - 2 * t.flipT;
        const ty = tTrackY - tNorm * t.r + t.yOff;
        ctx.fillStyle = trailColor;
        ctx.globalAlpha = alpha;
        ctx.beginPath();
        ctx.arc(tx, ty, t.r * 0.85, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    if (state !== 'crashing') {
      const py = trackY - normalDir * radius + playerYOffset;
      ctx.save();
      ctx.translate(playerScreenX, py);

      if (activeBonus) {
        const auraColor = activeBonus.type === 'shield' ? '#00ff9d'
          : activeBonus.type === 'flight' ? '#38bdf8' : '#facc15';
        ctx.strokeStyle = auraColor;
        ctx.lineWidth = 2.5;
        ctx.shadowColor = auraColor;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(0, 0, radius + 7, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.shadowColor = accent;
      ctx.shadowBlur = 20;
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.48, 0, Math.PI * 2);
      ctx.fill();

      drawCosmetics(radius, normalDir);
      ctx.restore();
    } else {
      ctx.fillStyle = 'rgba(255, 42, 133, 0.9)';
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('CRASHED // RETRYING...', width * 0.5, height * 0.5);
    }

    if (wordBannerTimer > 0) {
      ctx.fillStyle = '#00ff9d';
      ctx.font = 'bold 16px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`WORD COMPLETE! +10 ◆`, width * 0.5, height * 0.2);
    }

    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(0.033, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  // --- Remote / test control seam (kept in sync with the classic game state) ---
  window.scaleShift = {
    version: 1,
    control: {
      getState() {
        const lvl = LEVELS[currentLevelIdx];
        return {
          state,
          level: currentLevelIdx,
          levelName: lvl.name,
          attempts,
          speedMult,
          progress: Number(Math.min(1, Math.max(0, playerX / lvl.length)).toFixed(3)),
          playerX: Math.round(playerX),
          radius: Number(radius.toFixed(1)),
          held: isHolding,
          isHolding,
          paused: state === 'paused',
          diamonds: saveData.diamonds,
          unlocked: saveData.unlocked.length,
          equipped: { ...saveData.equipped },
          overlayOpen: !overlay.classList.contains('hidden'),
          pauseModalOpen: !pauseModal.classList.contains('hidden'),
          shopOpen: !shopModal.classList.contains('hidden'),
          ranksOpen: !ranksModal.classList.contains('hidden')
        };
      },
      setRemoteHold(active) {
        const want = Boolean(active);
        if (want && state !== 'playing') {
          if (isHolding) setHold(false);
          return false;
        }
        setHold(want);
        return true;
      },
      pause(options = {}) {
        const showModal = typeof options === 'boolean' ? options : options?.showModal !== false;
        return pauseGame(showModal);
      },
      resume() {
        return resumeGame();
      },
      togglePause,
      restartAttempt() {
        if (state === 'menu') return false;
        pauseModal.classList.add('hidden');
        attempts += 1;
        attemptLabel.textContent = `ATTEMPT ${String(attempts).padStart(2, '0')}`;
        startPlaying();
        return true;
      },
      playPrimary() {
        if (state !== 'menu' && state !== 'won') return false;
        if (state === 'won') loadLevel((currentLevelIdx + 1) % LEVELS.length);
        startPlaying();
        return true;
      },
      selectLevel(idx) {
        const next = Number(idx);
        if (!Number.isInteger(next) || next < 0 || next >= LEVELS.length) return false;
        loadLevel(next);
        return true;
      },
      openShop() {
        renderShop();
        shopModal.classList.remove('hidden');
        return true;
      },
      closeShop() {
        shopModal.classList.add('hidden');
        return true;
      },
      openRanks() {
        renderRanks();
        ranksModal.classList.remove('hidden');
        return true;
      },
      closeRanks() {
        ranksModal.classList.add('hidden');
        return true;
      }
    }
  };

  window.addEventListener('resize', resize);
  resize();
  loadLevel(0);
  requestAnimationFrame(loop);
})();
