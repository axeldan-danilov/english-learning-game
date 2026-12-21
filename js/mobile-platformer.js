/* ============================================================
   MOBILE PLATFORMER — Super English Mario v012.8
   Исправления:
   - Заморозка движения при открытом bubble (подуровень 1)
   - Активация записи по ▲ (без автозапуска)
   - startMicSession(null) → нет проверки ответа
   - checkAnswer: ветка подуровня 1 в самом начале
   ============================================================ */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const MIC_TIMEOUT = 15000;
const AUTOSTART_DELAY = 500;

function resizeCanvas() { canvas.width = window.innerWidth; canvas.height = window.innerHeight; }
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const PHYS = { gravity: 0.6, jumpPower: 13, maxSpeed: 5, accel: 0.8, friction: 0.85 };

const state = {
  classNum: '2', quarter: '1', sublevel: 0,
  score: 0, lives: 3, errors: 0, running: false,
  camera: { x: 0, y: 0 }, worldWidth: 0,
  barriers: [], platforms: [], decorations: [],
  finishX: 0, totalBarriers: 0, activeBarrier: null,
  playerWasNearBarrier: false, autostartTimer: null,
  allBarriersPassed: false, finishReached: false, themeConfig: null,
};

const player = { x: 100, y: 400, w: 40, h: 60, vx: 0, vy: 0, onGround: false, facing: 1, color: '#FF6B6B' };
const input = { left: false, right: false, jump: false };

function setupTouch(id, key) {
  const btn = document.getElementById(id);
  btn.addEventListener('touchstart', e => { e.preventDefault(); input[key] = true; }, { passive: false });
  btn.addEventListener('touchend', e => { e.preventDefault(); input[key] = false; }, { passive: false });
  btn.addEventListener('mousedown', () => { input[key] = true; });
  btn.addEventListener('mouseup', () => { input[key] = false; });
  btn.addEventListener('mouseleave', () => { input[key] = false; });
}
setupTouch('btnLeft', 'left');
setupTouch('btnRight', 'right');
setupTouch('btnJump', 'jump');

window.addEventListener('keydown', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyE') input.jump = true;
});
window.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyE') input.jump = false;
});

const speech = {
  recognition: null, listening: false, currentWord: null,
  audioContext: null, analyser: null, _micStream: null, _volumeInterval: null,
  _timeLeft: MIC_TIMEOUT / 1000, _timeInterval: null, _wasListeningBeforeHide: false,

  init() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { console.warn('Speech API недоступен'); return false; }
    this.recognition = new SR();
    this.recognition.lang = 'en-US';
    this.recognition.continuous = false;
    this.recognition.interimResults = true;
    this.recognition.maxAlternatives = 1;
    this.recognition.onresult = (e) => {
      const last = e.results[e.results.length - 1];
      const transcript = last[0].transcript.toLowerCase().trim();
      if (last.isFinal) {
        this.setStatus('analyzing', '⏳', 'Анализирую...');
        setTimeout(() => this.checkAnswer(transcript), 200);
      } else {
        this.setStatus('speaking', '💬', `Слышу: "${transcript}"`);
      }
    };
    this.recognition.onspeechstart = () => this.setStatus('speaking', '🗣️', 'Слышу речь... Говорите!');
    this.recognition.onspeechend = () => this.setStatus('analyzing', '⏳', 'Распознаю...');
    this.recognition.onaudiostart = () => this.startRealVolumeMeter();
    this.recognition.onaudioend = () => this.stopRealVolumeMeter();
    this.recognition.onerror = (e) => {
      console.error('Speech error:', e.error);
      const msgs = { 'not-allowed': '🚫 Нет доступа к микрофону', 'no-speech': '🔇 Не услышал речь.', 'audio-capture': '🎙️ Микрофон не найден.', 'network': '🌐 Нет связи с сервером.', 'aborted': '⏹️ Прервано.' };
      this.setStatus('result-bad', '❌', msgs[e.error] || `Ошибка: ${e.error}`);
      if (e.error !== 'network') this.stopMicSession();
    };
    this.recognition.onend = () => {
      if (this.listening && state.activeBarrier !== null) {
        const barrier = state.barriers[state.activeBarrier];
        if (barrier && !barrier.passed && this._timeLeft > 0)
          setTimeout(() => { try { this.recognition.start(); } catch (e) {} }, 300);
      }
    };
    return true;
  },

  setStatus(type, icon, text) {
    const row = document.getElementById('statusRow');
    const iconEl = document.getElementById('statusIcon');
    const textEl = document.getElementById('statusText');
    if (!row) return;
    row.className = 'status-row ' + type;
    iconEl.textContent = icon;
    textEl.innerHTML = (type === 'analyzing') ? '<span class="spinner"></span>' + text : text;
  },

  startRealVolumeMeter() {
    if (!this.audioContext) { try { this.audioContext = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; } }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      this._micStream = stream;
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256; this.analyser.smoothingTimeConstant = 0.5;
      source.connect(this.analyser);
      const data = new Uint8Array(this.analyser.frequencyBinCount);
      document.getElementById('volumeBar').style.display = 'block';
      this._volumeInterval = setInterval(() => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(data);
        let sum = 0; for (let i = 0; i < data.length; i++) sum += data[i];
        const pct = Math.min(100, Math.max(0, (sum / data.length - 10) / 1.2));
        document.getElementById('volumeFill').style.width = pct + '%';
      }, 100);
    }).catch(() => this.startFakeVolumeMeter());
  },
  startFakeVolumeMeter() {
    document.getElementById('volumeBar').style.display = 'block';
    this._volumeInterval = setInterval(() => { document.getElementById('volumeFill').style.width = (30 + Math.random() * 50) + '%'; }, 200);
  },
  stopRealVolumeMeter() {
    if (this._volumeInterval) { clearInterval(this._volumeInterval); this._volumeInterval = null; }
    if (this._micStream) { this._micStream.getTracks().forEach(t => t.stop()); this._micStream = null; }
    const f = document.getElementById('volumeFill'); if (f) f.style.width = '0%';
    const b = document.getElementById('volumeBar'); if (b) b.style.display = 'none';
  },
  startMicTimer() {
    this._timeLeft = Math.ceil(MIC_TIMEOUT / 1000); this.updateTimerDisplay();
    document.getElementById('micTimerDisplay').style.display = 'flex';
    document.getElementById('btnMicTimer').style.display = 'block';
    this._timeInterval = setInterval(() => { this._timeLeft--; this.updateTimerDisplay(); if (this._timeLeft <= 0) this.handleMicTimeout(); }, 1000);
  },
  updateTimerDisplay() {
    const tv = document.getElementById('timerValue'), bt = document.getElementById('btnMicTimer');
    if (tv) { tv.textContent = this._timeLeft; tv.classList.toggle('urgent', this._timeLeft <= 5); }
    if (bt) bt.textContent = this._timeLeft;
  },
  stopMicTimer() {
    if (this._timeInterval) { clearInterval(this._timeInterval); this._timeInterval = null; }
    document.getElementById('micTimerDisplay').style.display = 'none';
    document.getElementById('btnMicTimer').style.display = 'none';
  },
  handleMicTimeout() {
    this.stopMicSession();
    this.setStatus('timeout', '⏱️', 'Время вышло. Попробуйте снова.');
    document.getElementById('bubbleStopBtn').style.display = 'none';
  },

  startMicSession(word) {
    if (!this.recognition) { this.setStatus('result-bad', '⚠️', 'Голос недоступен. Введите вручную.'); return; }
    if (this.listening) return;
    this.currentWord = word || null; // null → без проверки ответа
    this.listening = true;
    document.getElementById('btnMic').classList.add('listening');
    document.getElementById('bubbleStopBtn').style.display = 'inline-block';
    document.getElementById('bubbleInput').disabled = true;
    document.getElementById('bubbleCheckBtn').disabled = true;
    this.setStatus('listening', '🎧', 'Слушаю... Произнесите слово');
    this.startMicTimer();
    try { this.recognition.start(); } catch (e) { console.error(e); }
  },
  stopMicSession() {
    this.listening = false; this.stopMicTimer(); this.stopRealVolumeMeter();
    try { if (this.recognition) this.recognition.stop(); } catch (e) {}
    document.getElementById('btnMic').classList.remove('listening');
    document.getElementById('bubbleStopBtn').style.display = 'none';
    document.getElementById('bubbleInput').disabled = false;
    document.getElementById('bubbleCheckBtn').disabled = false;
  },

  checkAnswer(spoken) {
    // ПОДУРОВЕНЬ 1 — в самом начале, до проверки currentWord
    if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
      EnemiesSublevel.stopSilenceTimer();
      EnemiesSublevel.onWordRecognized(spoken);
      this.stopMicSession();
      return;
    }
    if (!this.currentWord) return;
    const correct = this.currentWord.english.toLowerCase().replace(/[.,!?]/g, '').trim();
    const s = spoken.replace(/[.,!?]/g, '').trim();
    if (s === correct || s.includes(correct) || this.calculateSimilarity(s, correct) > 0.8) this.handleCorrect();
    else this.handleWrong();
  },

  calculateSimilarity(str1, str2) {
    const longer = str1.length > str2.length ? str1 : str2;
    const shorter = str1.length > str2.length ? str2 : str1;
    if (longer.length === 0) return 1;
    const costs = [];
    for (let i = 0; i <= longer.length; i++) {
      let last = i;
      for (let j = 0; j <= shorter.length; j++) {
        if (i === 0) costs[j] = j;
        else if (j > 0) { let nv = costs[j - 1]; if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) nv = Math.min(Math.min(nv, last), costs[j]) + 1; costs[j - 1] = last; last = nv; }
      }
      if (i > 0) costs[shorter.length] = last;
    }
    return (longer.length - costs[shorter.length]) / longer.length;
  },

  handleCorrect() {
    this.stopMicSession();
    state.score += 10; document.getElementById('score').textContent = state.score;
    document.getElementById('btnMic').classList.add('success');
    setTimeout(() => document.getElementById('btnMic').classList.remove('success'), 1000);
    this.setStatus('result-ok', '✅', `Верно! "${this.currentWord.english}"`);
    showFeedback('✓ Верно!', 'ok');
    if (state.activeBarrier !== null) { state.barriers[state.activeBarrier].passed = true; state.activeBarrier = null; }
    setTimeout(() => document.getElementById('speechBubble').classList.remove('show'), 1500);
    updateProgress(); checkAllBarriersPassed();
  },
  handleWrong() {
    state.errors++;
    this.setStatus('result-bad', '❌', `Неверно. Правильно: "${this.currentWord.english}"`);
    showFeedback('✗ Неверно', 'bad');
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (speech.listening) { speech.stopMicSession(); speech._wasListeningBeforeHide = true; } }
  else if (speech._wasListeningBeforeHide && state.activeBarrier !== null) {
    const barrier = state.barriers[state.activeBarrier];
    if (barrier && !barrier.passed) { speech.setStatus('listening', '🎤', 'Нажмите ⏹ чтобы остановить'); document.getElementById('bubbleStopBtn').style.display = 'inline-block'; }
    speech._wasListeningBeforeHide = false;
  }
});

async function loadDB() {
  const ok = await englishDB.loadFromFile('data/english_db.json');
  if (!ok) { alert('Не удалось загрузить БД!'); return false; }
  await englishDB.loadMapsFromFile('data/maps.json');
  return true;
}

function applyTheme(t) {
  state.themeConfig = t || { skyGradient: ['#87CEEB', '#E0F6FF'], groundColor: '#8B4513', platformColor: '#4CAF50', barrierColor: '#9E9E9E', decorationType: 'clouds' };
}

function getProgressKey(c, q) { return `english_progress_${c}_${q}`; }
function getProgress(c, q) { try { const d = localStorage.getItem(getProgressKey(c, q)); if (d) return JSON.parse(d); } catch (e) {} return { completed: [], current: 0 }; }
function saveProgress(c, q, s) { try { const p = getProgress(c, q); if (!p.completed.includes(s)) p.completed.push(s); p.current = s + 1; localStorage.setItem(getProgressKey(c, q), JSON.stringify(p)); console.log(`💾 Прогресс: ${c}/${q} подуровень ${s}`); } catch (e) {} }
function isSublevelAvailable(c, q, s) { if (s === 0) return true; return getProgress(c, q).completed.includes(s - 1); }

async function loadLevel(classNum, quarter, sublevelId = 0) {
  Object.assign(state, { classNum, quarter, sublevel: sublevelId, score: 0, lives: 3, errors: 0 });
  document.getElementById('score').textContent = '0';
  document.getElementById('lives').textContent = '3';
  document.getElementById('progress').textContent = '0';
  document.getElementById('total').textContent = '0';

  const words = englishDB.getWordsByQuarter(classNum, quarter);
  if (words.length === 0) { alert('Нет слов!'); return; }

  const mapData = englishDB.getMap(classNum, quarter, sublevelId);
  applyTheme(mapData ? mapData.themeConfig : null);

  if (sublevelId === 1 && window.EnemiesSublevel) {
    if (!EnemiesSublevel.init(classNum, quarter, mapData ? mapData.layout : {})) return;
    state.running = true;
    document.getElementById('total').textContent = EnemiesSublevel.state.enemies.length;
    document.getElementById('task').textContent = '⚔️ Подуровень 1: Победите всех врагов!';
    updateProgress();
    return;
  }

  const layout = mapData ? mapData.layout : {};
  const startX = layout.startX || 100, firstBarrierX = layout.firstBarrierX || 450, spacing = layout.barrierSpacing || 420;
  const finishOffset = layout.finishOffset || 280, decoSpacing = layout.decorationSpacing || 320;
  const pattern = layout.platformPattern || [{ dx: -140, dy: -110, w: 110, h: 20 }, { dx: 140, dy: -170, w: 100, h: 20 }];
  const groundY = canvas.height - 60, barrierY = canvas.height - 200, count = words.length;
  const lastBarrierX = firstBarrierX + (count - 1) * spacing;
  state.finishX = lastBarrierX + finishOffset;
  state.worldWidth = state.finishX + 300;
  state.platforms = [{ x: 0, y: groundY, w: state.worldWidth, h: 60, color: state.themeConfig.groundColor }];
  state.barriers = words.map((word, i) => ({ x: firstBarrierX + i * spacing, y: barrierY, w: 20, h: 140, word, passed: false, color: state.themeConfig.barrierColor }));
  words.forEach((_, i) => { const bx = firstBarrierX + i * spacing; pattern.forEach(p => state.platforms.push({ x: bx + p.dx, y: groundY + p.dy, w: p.w, h: p.h, color: p.color || state.themeConfig.platformColor })); });
  state.decorations = [];
  for (let x = 100; x < state.worldWidth; x += decoSpacing) state.decorations.push({ x: x + Math.random() * 80, y: Math.random() * 150 + 50, type: 'cloud', size: Math.random() * 25 + 25 });
  Object.assign(state, { totalBarriers: count, activeBarrier: null, playerWasNearBarrier: false, allBarriersPassed: false, finishReached: false });
  player.x = startX; player.y = groundY - 60; player.vx = 0; player.vy = 0; state.camera.x = 0;
  document.getElementById('total').textContent = state.totalBarriers;
  document.getElementById('task').textContent = `Класс ${classNum} · Четверть ${quarter} · Дойдите до FINISH`;
  updateProgress(); state.running = true;
  console.log(`🗺️ ${count} барьеров, финиш ${state.finishX}px`);
}

function updateProgress() { const p = state.barriers.filter(b => b.passed).length; document.getElementById('progressFill').style.width = (p / state.totalBarriers * 100) + '%'; document.getElementById('progress').textContent = p; }
function checkAllBarriersPassed() { const p = state.barriers.filter(b => b.passed).length; if (p >= state.totalBarriers && !state.allBarriersPassed) { state.allBarriersPassed = true; showFeedback('🏁 Все барьеры пройдены!', 'ok'); setTimeout(() => showFeedback('Идите к FINISH →', 'ok'), 1500); } }

function requestFinish(early = false) {
  const passed = state.barriers.filter(b => b.passed).length, total = state.totalBarriers, all = passed >= total;
  const modal = document.getElementById('confirmModal'), title = document.getElementById('confirmTitle'), stats = document.getElementById('confirmStats'), warning = document.getElementById('confirmWarning');
  if (early && !all) { title.textContent = '⚠️ Завершить досрочно?'; warning.style.display = 'block'; warning.textContent = `Пройдено ${passed} из ${total}.`; }
  else { title.textContent = '🏁 Завершить уровень?'; warning.style.display = 'none'; }
  const acc = state.errors === 0 ? 100 : Math.round(((total - state.errors) / Math.max(total, 1)) * 100);
  stats.innerHTML = `<b>⭐ Очки:</b> ${state.score}<br><b>📋 Барьеры:</b> ${passed}/${total}<br><b>❌ Ошибки:</b> ${state.errors}<br><b>🎯 Точность:</b> ${acc}%`;
  modal.classList.add('show');
}
function confirmFinish() { document.getElementById('confirmModal').classList.remove('show'); winLevel(); }
function cancelFinish() { document.getElementById('confirmModal').classList.remove('show'); }

const sublevelsTemplate = [
  { id: 0, name: 'Ознакомление', desc: 'Пройдите барьеры', icon: '🚪' },
  { id: 1, name: 'Противники', desc: 'Заклинания против врагов', icon: '⚔️' },
  { id: 2, name: 'Диалог-квест', desc: 'Постройте диалог', icon: '💬', soon: true },
  { id: 3, name: 'Бонус', desc: 'Соберите все слова', icon: '⭐', soon: true },
];

function showSublevelMenu() {
  const menu = document.getElementById('sublevelMenu'), grid = document.getElementById('sublevelGrid');
  const classNum = document.getElementById('classSelect').value, quarter = document.getElementById('quarterSelect').value;
  document.getElementById('sublevelTitle').textContent = 'Выберите подуровень';
  document.getElementById('sublevelSubtitle').textContent = `Класс ${classNum} · Четверть ${quarter}`;
  grid.innerHTML = '';
  sublevelsTemplate.forEach(sl => {
    const available = sl.soon ? false : isSublevelAvailable(classNum, quarter, sl.id);
    const completed = getProgress(classNum, quarter).completed.includes(sl.id);
    const card = document.createElement('div');
    card.className = 'sublevel-card' + (available ? ' active' : ' locked');
    let status = sl.soon ? '<div class="status soon">Скоро</div>' : completed ? '<div class="status done">✓ Пройдено</div>' : available ? '<div class="status done">Доступно</div>' : '<div class="status soon">🔒 Пройдите предыдущий</div>';
    card.innerHTML = `<div class="number">${sl.icon}</div><div class="name">${sl.name}</div><div class="desc" style="font-size:12px;opacity:.8;margin-top:5px;">${sl.desc}</div>${status}`;
    if (available) card.addEventListener('click', () => { state.sublevel = sl.id; menu.classList.remove('show'); startGame(classNum, quarter); });
    grid.appendChild(card);
  });
  menu.classList.add('show');
}

function startGame(classNum, quarter) {
  speech.init();
  document.getElementById('startScreen').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  document.getElementById('touchControls').style.display = 'flex';
  loadLevel(classNum, quarter, state.sublevel);
}

function isPlayerNearBarrier(pl, b, max) {
  if (pl.y + pl.h < b.y || pl.y > b.y + b.h) return false;
  const pr = pl.x + pl.w, pl2 = pl.x, bl = b.x, br = b.x + b.w;
  if (pr <= bl) return (bl - pr) <= max;
  if (pl2 >= br) return (pl2 - br) <= max;
  return true;
}

let lastFrameTime = 0;
const TARGET_FPS = 60, FRAME_TIME = 1000 / TARGET_FPS;

// ===== ДВИЖЕНИЕ ИГРОКА (подуровень 1: заморозка + контекстный ▲) =====
function updatePlayerMovement() {
  const es = window.EnemiesSublevel;

  // Заморозка движения, пока открыт bubble записи
  if (state.sublevel === 1 && es && es.state.currentBlock) {
    input.left = false; input.right = false; player.vx = 0;
    player.vy += PHYS.gravity; player.y += player.vy; player.onGround = false;
    const gy = es.state.groundY;
    if (player.y + player.h >= gy) { player.y = gy - player.h; player.vy = 0; player.onGround = true; }
    return;
  }

  if (input.left) { player.vx -= PHYS.accel; player.facing = -1; }
  if (input.right) { player.vx += PHYS.accel; player.facing = 1; }
  player.vx *= PHYS.friction;
  if (Math.abs(player.vx) > PHYS.maxSpeed) player.vx = Math.sign(player.vx) * PHYS.maxSpeed;
  if (Math.abs(player.vx) < 0.1) player.vx = 0;

  // Контекстный ▲ для подуровня 1
  if (input.jump && player.onGround && state.sublevel === 1 && es) {
    input.jump = false;
    if (es.state.playerHolding) { es.throwBlock(); return; }
    // ближайший блок в радиусе 90
    let nearest = -1, nd = 90;
    es.state.blocks.forEach((b, i) => { if (b.taken || b.thrown) return; const d = Math.hypot(player.x - b.x, player.y - b.y); if (d < nd) { nd = d; nearest = i; } });
    if (nearest >= 0) { es.interactWithBlock(nearest); return; }
    player.vy = -PHYS.jumpPower; player.onGround = false; return;
  }

  if (input.jump && player.onGround) { player.vy = -PHYS.jumpPower; player.onGround = false; }
  player.vy += PHYS.gravity; if (player.vy > 15) player.vy = 15;
  player.x += player.vx; player.y += player.vy; player.onGround = false;
  const groundY = state.sublevel === 1 && es ? es.state.groundY : canvas.height - 60;
  if (player.y + player.h >= groundY) { player.y = groundY - player.h; player.vy = 0; player.onGround = true; }
  if (player.x < 0) player.x = 0;
  const ww = state.sublevel === 1 && es ? es.state.worldWidth : state.worldWidth;
  if (player.x > ww - player.w) player.x = ww - player.w;
}

function updatePlayer() {
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.running) { EnemiesSublevel.update(); updatePlayerMovement(); return; }
  if (input.left) { player.vx -= PHYS.accel; player.facing = -1; }
  if (input.right) { player.vx += PHYS.accel; player.facing = 1; }
  player.vx *= PHYS.friction;
  if (Math.abs(player.vx) > PHYS.maxSpeed) player.vx = Math.sign(player.vx) * PHYS.maxSpeed;
  if (Math.abs(player.vx) < 0.1) player.vx = 0;
  if (input.jump && player.onGround) { player.vy = -PHYS.jumpPower; player.onGround = false; }
  player.vy += PHYS.gravity; if (player.vy > 15) player.vy = 15;
  player.x += player.vx;
  for (const p of state.platforms) if (aabb(player, p)) { if (player.vx > 0) player.x = p.x - player.w; else if (player.vx < 0) player.x = p.x + p.w; player.vx = 0; }
  for (let i = 0; i < state.barriers.length; i++) { const b = state.barriers[i]; if (b.passed) continue; if (aabb(player, b)) { if (player.vx > 0) player.x = b.x - player.w; else if (player.vx < 0) player.x = b.x + b.w; player.vx = 0; } }
  let near = null;
  for (let i = 0; i < state.barriers.length; i++) { const b = state.barriers[i]; if (b.passed) continue; if (isPlayerNearBarrier(player, b, 50)) { near = i; break; } }
  const isNear = near !== null, wasNear = state.playerWasNearBarrier;
  if (isNear && !wasNear) {
    state.activeBarrier = near; showSpeechBubble(state.barriers[near]);
    if (state.autostartTimer) clearTimeout(state.autostartTimer);
    state.autostartTimer = setTimeout(() => { if (state.activeBarrier === near) { const b = state.barriers[near]; if (b && !b.passed) speech.startMicSession(b.word); } }, AUTOSTART_DELAY);
  } else if (!isNear && wasNear) {
    if (state.autostartTimer) { clearTimeout(state.autostartTimer); state.autostartTimer = null; }
    if (speech.listening) speech.stopMicSession();
    state.activeBarrier = null; document.getElementById('speechBubble').classList.remove('show'); state.playerWasNearBarrier = false;
  }
  state.playerWasNearBarrier = isNear;
  player.y += player.vy; player.onGround = false;
  for (const p of state.platforms) if (aabb(player, p)) { if (player.vy > 0) { player.y = p.y - player.h; player.vy = 0; player.onGround = true; } else if (player.vy < 0) { player.y = p.y + p.h; player.vy = 0; } }
  if (player.x < 0) player.x = 0;
  if (player.x > state.worldWidth - player.w) player.x = state.worldWidth - player.w;
  if (player.y > canvas.height) { state.lives--; document.getElementById('lives').textContent = state.lives; if (state.lives <= 0) { alert('Игра окончена!'); location.reload(); } else { player.x = 100; player.y = canvas.height - 200; player.vy = 0; } }
  if (!state.finishReached && player.x >= state.finishX - 30) { state.finishReached = true; requestFinish(false); }
  const tcx = player.x - canvas.width / 3; state.camera.x += (tcx - state.camera.x) * 0.1;
  if (state.camera.x < 0) state.camera.x = 0;
  if (state.camera.x > state.worldWidth - canvas.width) state.camera.x = state.worldWidth - canvas.width;
}

function aabb(a, b) { return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y; }

function showSpeechBubble(barrier) {
  const bubble = document.getElementById('speechBubble');
  // сброс компактных стилей подуровня 1
  bubble.style.top = ''; bubble.style.transform = ''; bubble.style.maxHeight = ''; bubble.style.overflowY = ''; bubble.style.padding = '';
  document.getElementById('bubbleWord').textContent = barrier.word.translation;
  document.getElementById('bubbleWord').style.fontSize = '';
  document.getElementById('bubbleHint').textContent = 'Переведите на английский';
  document.getElementById('bubbleHint').style.fontSize = '';
  document.getElementById('statusIcon').textContent = '⏳';
  document.getElementById('statusText').textContent = 'Микрофон запустится через 0.5 сек...';
  document.getElementById('statusRow').className = 'status-row';
  document.getElementById('volumeBar').style.display = 'none';
  document.getElementById('micTimerDisplay').style.display = 'none';
  document.getElementById('bubbleInput').value = '';
  document.getElementById('bubbleInput').disabled = false;
  document.getElementById('bubbleCheckBtn').disabled = false;
  document.getElementById('bubbleStopBtn').style.display = 'none';
  bubble.classList.add('show');
}

document.getElementById('bubbleStopBtn').addEventListener('click', () => {
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
    EnemiesSublevel.stopSilenceTimer(); EnemiesSublevel.state.currentBlock = null; EnemiesSublevel.hideBubble();
    if (speech.listening) speech.stopMicSession();
    return;
  }
  if (speech.listening) { speech.stopMicSession(); speech.setStatus('listening', '🎤', 'Микрофон остановлен. Введите слово вручную.'); }
});
document.getElementById('bubbleStopBtn').addEventListener('touchend', e => { e.preventDefault(); document.getElementById('bubbleStopBtn').click(); }, { passive: false });

document.getElementById('btnMic').addEventListener('click', () => {
  if (!state.running || state.activeBarrier === null) return;
  const b = state.barriers[state.activeBarrier]; if (!b || b.passed) return;
  if (speech.listening) speech.stopMicSession(); else speech.startMicSession(b.word);
});
document.getElementById('btnMic').addEventListener('touchend', e => { e.preventDefault(); document.getElementById('btnMic').click(); }, { passive: false });

document.getElementById('bubbleCheckBtn').addEventListener('click', () => {
  const el = document.getElementById('bubbleInput'); const word = el.value.toLowerCase().trim(); if (!word) return;
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
    EnemiesSublevel.stopSilenceTimer(); EnemiesSublevel.onWordRecognized(word); if (speech.listening) speech.stopMicSession(); return;
  }
  if (state.activeBarrier === null) return;
  const b = state.barriers[state.activeBarrier]; if (!b || b.passed) return;
  if (speech.listening) speech.stopMicSession();
  const correct = b.word.english.toLowerCase().replace(/[.,!?]/g, '').trim(); const s = word.replace(/[.,!?]/g, '').trim();
  if (s === correct || s.includes(correct) || speech.calculateSimilarity(s, correct) > 0.8) speech.handleCorrect(); else speech.handleWrong();
});
document.getElementById('bubbleInput').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('bubbleCheckBtn').click(); });

document.getElementById('finishBtn').addEventListener('click', () => { if (state.running) requestFinish(true); });
document.getElementById('btnCancelFinish').addEventListener('click', cancelFinish);
document.getElementById('btnConfirmFinish').addEventListener('click', confirmFinish);
document.getElementById('backToClassSelect').addEventListener('click', () => { resetGame(); document.getElementById('sublevelMenu').classList.remove('show'); document.getElementById('startScreen').style.display = 'flex'; });

function resetGame() {
  if (window.EnemiesSublevel) EnemiesSublevel.reset();
  Object.assign(state, { running: false, score: 0, lives: 3, errors: 0, activeBarrier: null, allBarriersPassed: false, finishReached: false, playerWasNearBarrier: false, totalBarriers: 0 });
  if (speech.listening) speech.stopMicSession();
  Object.assign(player, { x: 100, y: 400, vx: 0, vy: 0, onGround: false });
  state.camera.x = 0; state.barriers = []; state.platforms = []; state.decorations = [];
  document.getElementById('hud').style.display = 'none';
  document.getElementById('touchControls').style.display = 'none';
  document.getElementById('speechBubble').classList.remove('show');
  document.getElementById('confirmModal').classList.remove('show');
  document.getElementById('winScreen').style.display = 'none';
}

function render() {
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.running) { EnemiesSublevel.render(); return; }
  const sc = state.themeConfig ? state.themeConfig.skyGradient : ['#87CEEB', '#E0F6FF'];
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height); sky.addColorStop(0, sc[0]); sky.addColorStop(1, sc[1]);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.save(); ctx.translate(-state.camera.x, 0);
  for (const d of state.decorations) { if (d.x < state.camera.x - 100 || d.x > state.camera.x + canvas.width + 100) continue; if (d.type === 'cloud') { ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(d.x + d.size * 0.7, d.y + 5, d.size * 0.7, 0, Math.PI * 2); ctx.fill(); } }
  for (const p of state.platforms) { if (p.x + p.w < state.camera.x || p.x > state.camera.x + canvas.width) continue; ctx.fillStyle = p.color || state.themeConfig.platformColor; ctx.fillRect(p.x, p.y, p.w, p.h); ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(p.x, p.y + p.h - 4, p.w, 4); }
  for (let i = 0; i < state.barriers.length; i++) { const b = state.barriers[i]; if (b.x + b.w < state.camera.x || b.x > state.camera.x + canvas.width) continue; if (b.passed) ctx.globalAlpha = 0.3; if (i === state.activeBarrier) { ctx.fillStyle = '#FFD93D'; ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8); } ctx.fillStyle = b.color || state.themeConfig.barrierColor; ctx.fillRect(b.x, b.y, b.w, b.h); ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Arial'; ctx.textAlign = 'center'; ctx.fillText(b.word.translation, b.x + b.w / 2, b.y - 10); ctx.globalAlpha = 1; }
  if (state.finishX >= state.camera.x - 100 && state.finishX <= state.camera.x + canvas.width + 100) { const fc = state.allBarriersPassed ? '#00ff88' : '#FFD93D'; ctx.fillStyle = fc; ctx.fillRect(state.finishX, canvas.height - 200, 60, 140); ctx.fillStyle = '#fff'; ctx.fillRect(state.finishX + 55, canvas.height - 200, 3, 140); ctx.fillStyle = fc; ctx.beginPath(); ctx.moveTo(state.finishX + 58, canvas.height - 200); ctx.lineTo(state.finishX + 90, canvas.height - 185); ctx.lineTo(state.finishX + 58, canvas.height - 170); ctx.fill(); ctx.fillStyle = '#333'; ctx.font = 'bold 16px Arial'; ctx.fillText('FINISH', state.finishX + 30, canvas.height - 210); if (state.allBarriersPassed) { ctx.fillStyle = '#00c853'; ctx.font = 'bold 12px Arial'; ctx.fillText('✓ ОТКРЫТО', state.finishX + 30, canvas.height - 225); } }
  ctx.fillStyle = player.color; ctx.fillRect(player.x, player.y, player.w, player.h); ctx.fillStyle = '#FFD93D'; ctx.beginPath(); ctx.arc(player.x + player.w / 2, player.y - 10, 18, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#000'; const eo = player.facing > 0 ? 5 : -5; ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo - 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill(); ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo + 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo, player.y - 5, 6, 0, Math.PI); ctx.stroke();
  ctx.restore();
}

function showFeedback(text, type) { const el = document.getElementById('feedback'); el.textContent = text; el.className = `feedback show ${type}`; setTimeout(() => el.classList.remove('show'), 1200); }

function winLevel() {
  state.running = false; document.getElementById('finalScore').textContent = state.score;
  const stars = document.querySelectorAll('.star'); stars.forEach(s => s.classList.remove('filled'));
  const sc = state.errors === 0 ? 3 : state.errors <= 2 ? 2 : 1; for (let i = 0; i < sc; i++) stars[i].classList.add('filled');
  const passed = state.barriers.filter(b => b.passed).length;
  const title = document.getElementById('winTitle'), text = document.getElementById('winText');
  if (passed >= state.totalBarriers && state.finishReached) { title.textContent = '🎉 Уровень полностью пройден!'; text.textContent = `Все ${state.totalBarriers} барьеров пройдены!`; }
  else if (passed >= state.totalBarriers) { title.textContent = '✅ Барьеры пройдены!'; text.textContent = `FINISH не достигнут.`; }
  else { title.textContent = '⚠️ Завершено досрочно'; text.textContent = `Пройдено ${passed} из ${state.totalBarriers}.`; }
  if (passed >= state.totalBarriers && state.finishReached) saveProgress(state.classNum, state.quarter, state.sublevel);
  document.getElementById('winScreen').style.display = 'flex';
}

function loop(ts) { if (!lastFrameTime) lastFrameTime = ts; const dt = ts - lastFrameTime; if (dt >= FRAME_TIME) { if (state.running) { updatePlayer(); render(); } lastFrameTime = ts - (dt % FRAME_TIME); } requestAnimationFrame(loop); }

document.getElementById('startBtn').addEventListener('click', async () => { if (await loadDB()) showSublevelMenu(); });
document.getElementById('nextBtn').addEventListener('click', () => { resetGame(); showSublevelMenu(); });
requestAnimationFrame(loop);
