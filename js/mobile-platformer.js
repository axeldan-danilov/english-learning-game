/* ============================================================
   MOBILE PLATFORMER — Super English Mario v014
   v014: полноценный платформер с врагами, пропастями, стенами
   - 6 врагов в 6 секциях
   - Пропасти между секциями
   - Платформы для прыжков
   - Враги наносят урон (3 жизни)
   - Случайный отскок блока
   - Респавн при падении в пропасть
   ============================================================ */

const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');

const MIC_TIMEOUT = 15000;
const AUTOSTART_DELAY = 500;

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}
resizeCanvas();
window.addEventListener('resize', resizeCanvas);

// ===== ЛАНДШАФТНЫЙ РЕЖИМ v013 =====
function tryLockLandscape() {
  if (screen.orientation && screen.orientation.lock) {
    screen.orientation.lock('landscape').catch(e => {
      console.log('Lock landscape не удался:', e.message);
    });
  }
}
function unlockOrientationOnInteraction() {
  tryLockLandscape();
  document.removeEventListener('click', unlockOrientationOnInteraction);
  document.removeEventListener('touchstart', unlockOrientationOnInteraction);
}
document.addEventListener('click', unlockOrientationOnInteraction);
document.addEventListener('touchstart', unlockOrientationOnInteraction);
function tryFullscreen() {
  const el = document.documentElement;
  if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
}
window.addEventListener('orientationchange', () => {
  setTimeout(() => { resizeCanvas(); }, 300);
});
// ===== КОНЕЦ ЛАНДШАФТНОГО РЕЖИМА =====

const PHYS = {
  gravity: 0.6, jumpPower: 13, maxSpeed: 5, accel: 0.8, friction: 0.85,
};

const state = {
  classNum: '2', quarter: '1', sublevel: 0,
  score: 0, lives: 3, errors: 0, running: false,
  camera: { x: 0, y: 0 }, worldWidth: 0,
  barriers: [], platforms: [], decorations: [],
  finishX: 0, totalBarriers: 0, activeBarrier: null,
  playerWasNearBarrier: false, autostartTimer: null,
  allBarriersPassed: false, finishReached: false, themeConfig: null,
};

const player = {
  x: 100, y: 400, w: 40, h: 60,
  vx: 0, vy: 0, onGround: false, facing: 1, color: '#FF6B6B',
};

const input = { left: false, right: false, jump: false };

function setupTouch(id, key) {
  const btn = document.getElementById(id);
  btn.addEventListener('touchstart', e => { e.preventDefault(); input[key] = true; }, { passive: false });
  btn.addEventListener('touchend', e => { e.preventDefault(); input[key] = false; }, { passive: false });
  btn.addEventListener('mousedown', e => { input[key] = true; });
  btn.addEventListener('mouseup', e => { input[key] = false; });
  btn.addEventListener('mouseleave', e => { input[key] = false; });
}
setupTouch('btnLeft', 'left');
setupTouch('btnRight', 'right');
setupTouch('btnJump', 'jump');

window.addEventListener('keydown', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = true;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = true;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') input.jump = true;
  if (e.code === 'KeyE') input.jump = true;
});
window.addEventListener('keyup', e => {
  if (e.code === 'ArrowLeft' || e.code === 'KeyA') input.left = false;
  if (e.code === 'ArrowRight' || e.code === 'KeyD') input.right = false;
  if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') input.jump = false;
  if (e.code === 'KeyE') input.jump = false;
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
    this.recognition.onspeechstart = () => { this.setStatus('speaking', '🗣️', 'Слышу речь... Говорите!'); };
    this.recognition.onspeechend = () => { this.setStatus('analyzing', '⏳', 'Распознаю...'); };
    this.recognition.onaudiostart = () => { this.startRealVolumeMeter(); };
    this.recognition.onaudioend = () => { this.stopRealVolumeMeter(); };
    this.recognition.onerror = (e) => {
      console.error('Speech error:', e.error);
      const msgs = {
        'not-allowed': '🚫 Нет доступа к микрофону',
        'no-speech': '🔇 Не услышал речь. Говорите громче.',
        'audio-capture': '🎙️ Микрофон не найден.',
        'network': '🌐 Нет связи с сервером. Введите вручную.',
        'aborted': '⏹️ Прервано.'
      };
      this.setStatus('result-bad', '❌', msgs[e.error] || `Ошибка: ${e.error}`);
      if (e.error !== 'network') this.stopMicSession();
    };
    this.recognition.onend = () => {
      if (this.listening && state.sublevel === 0 && state.activeBarrier !== null) {
        const barrier = state.barriers[state.activeBarrier];
        if (barrier && !barrier.passed && this._timeLeft > 0) {
          setTimeout(() => { try { this.recognition.start(); } catch(e) {} }, 300);
        }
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
    if (type === 'analyzing') textEl.innerHTML = '<span class="spinner"></span>' + text;
    else textEl.textContent = text;
  },

  startRealVolumeMeter() {
    if (!this.audioContext) {
      try { this.audioContext = new (window.AudioContext || window.webkitAudioContext)(); }
      catch (e) { console.log('AudioContext не поддерживается'); return; }
    }
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      this._micStream = stream;
      const source = this.audioContext.createMediaStreamSource(stream);
      this.analyser = this.audioContext.createAnalyser();
      this.analyser.fftSize = 256;
      this.analyser.smoothingTimeConstant = 0.5;
      source.connect(this.analyser);
      const dataArray = new Uint8Array(this.analyser.frequencyBinCount);
      document.getElementById('volumeBar').style.display = 'block';
      this._volumeInterval = setInterval(() => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(dataArray);
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
        const avg = sum / dataArray.length;
        const percent = Math.min(100, Math.max(0, (avg - 10) / 1.2));
        document.getElementById('volumeFill').style.width = percent + '%';
      }, 100);
    }).catch(e => { console.log('Не удалось получить поток:', e); this.startFakeVolumeMeter(); });
  },

  startFakeVolumeMeter() {
    document.getElementById('volumeBar').style.display = 'block';
    this._volumeInterval = setInterval(() => {
      document.getElementById('volumeFill').style.width = (30 + Math.random() * 50) + '%';
    }, 200);
  },

  stopRealVolumeMeter() {
    if (this._volumeInterval) { clearInterval(this._volumeInterval); this._volumeInterval = null; }
    if (this._micStream) { this._micStream.getTracks().forEach(t => t.stop()); this._micStream = null; }
    const fill = document.getElementById('volumeFill');
    if (fill) fill.style.width = '0%';
    const bar = document.getElementById('volumeBar');
    if (bar) bar.style.display = 'none';
  },

  startMicTimer() {
    this._timeLeft = Math.ceil(MIC_TIMEOUT / 1000);
    this.updateTimerDisplay();
    document.getElementById('micTimerDisplay').style.display = 'flex';
    document.getElementById('btnMicTimer').style.display = 'block';
    this._timeInterval = setInterval(() => {
      this._timeLeft--;
      this.updateTimerDisplay();
      if (this._timeLeft <= 0) this.handleMicTimeout();
    }, 1000);
  },

  updateTimerDisplay() {
    const timerValue = document.getElementById('timerValue');
    const btnTimer = document.getElementById('btnMicTimer');
    if (timerValue) {
      timerValue.textContent = this._timeLeft;
      if (this._timeLeft <= 5) timerValue.classList.add('urgent');
      else timerValue.classList.remove('urgent');
    }
    if (btnTimer) btnTimer.textContent = this._timeLeft;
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
    this.currentWord = (state.sublevel === 1) ? null : word;
    this.listening = true;
    document.getElementById('btnMic').classList.add('listening');
    document.getElementById('bubbleStopBtn').style.display = 'inline-block';
    document.getElementById('bubbleInput').disabled = true;
    document.getElementById('bubbleCheckBtn').disabled = true;
    this.setStatus('listening', '🎧', 'Слушаю... Произнесите слово');
    this.startMicTimer();
    try { this.recognition.start(); } catch (e) { console.error('Ошибка start():', e); }
  },

  stopMicSession() {
    this.listening = false;
    this.stopMicTimer();
    this.stopRealVolumeMeter();
    try { if (this.recognition) this.recognition.stop(); } catch (e) {}
    document.getElementById('btnMic').classList.remove('listening');
    document.getElementById('bubbleStopBtn').style.display = 'none';
    document.getElementById('bubbleInput').disabled = false;
    document.getElementById('bubbleCheckBtn').disabled = false;
  },

  checkAnswer(spoken) {
    if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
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
      let lastValue = i;
      for (let j = 0; j <= shorter.length; j++) {
        if (i === 0) costs[j] = j;
        else if (j > 0) {
          let nv = costs[j - 1];
          if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) nv = Math.min(Math.min(nv, lastValue), costs[j]) + 1;
          costs[j - 1] = lastValue; lastValue = nv;
        }
      }
      if (i > 0) costs[shorter.length] = lastValue;
    }
    return (longer.length - costs[shorter.length]) / longer.length;
  },

  handleCorrect() {
    this.stopMicSession();
    state.score += 10;
    document.getElementById('score').textContent = state.score;
    document.getElementById('btnMic').classList.add('success');
    setTimeout(() => document.getElementById('btnMic').classList.remove('success'), 1000);
    this.setStatus('result-ok', '✅', `Верно! "${this.currentWord.english}"`);
    showFeedback('✓ Верно!', 'ok');
    if (state.activeBarrier !== null) { state.barriers[state.activeBarrier].passed = true; state.activeBarrier = null; }
    setTimeout(() => { document.getElementById('speechBubble').classList.remove('show'); }, 1500);
    updateProgress();
    checkAllBarriersPassed();
  },

  handleWrong() {
    state.errors++;
    this.setStatus('result-bad', '❌', `Неверно. Правильно: "${this.currentWord.english}"`);
    showFeedback('✗ Неверно', 'bad');
  }
};

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (speech.listening) { speech.stopMicSession(); speech._wasListeningBeforeHide = true; }
  } else {
    if (speech._wasListeningBeforeHide && state.activeBarrier !== null) {
      const barrier = state.barriers[state.activeBarrier];
      if (barrier && !barrier.passed) {
        speech.setStatus('listening', '🎤', 'Нажмите ⏹ чтобы остановить');
        document.getElementById('bubbleStopBtn').style.display = 'inline-block';
      }
      speech._wasListeningBeforeHide = false;
    }
  }
});

async function loadDB() {
  const ok = await englishDB.loadFromFile('data/english_db.json');
  if (!ok) { alert('Не удалось загрузить БД!'); return false; }
  await englishDB.loadMapsFromFile('data/maps.json');
  return true;
}

function applyTheme(themeConfig) {
  if (!themeConfig) {
    state.themeConfig = { skyGradient: ['#87CEEB', '#E0F6FF'], groundColor: '#8B4513', platformColor: '#4CAF50', barrierColor: '#9E9E9E', decorationType: 'clouds' };
    return;
  }
  state.themeConfig = themeConfig;
}

// ===== СИСТЕМА ПРОГРЕССА v012.9 =====
function getProgressKey(classNum, quarter) { return `english_progress_${classNum}_${quarter}`; }
function getProgress(classNum, quarter) {
  try { const data = localStorage.getItem(getProgressKey(classNum, quarter)); if (data) return JSON.parse(data); } catch (e) {}
  return { completed: [], totalScore: 0, totalStars: 0 };
}
function calculateStars(score, errors, totalBarriers) {
  if (errors === 0) return 3;
  if (errors <= 2) return 2;
  return 1;
}
function saveProgress(classNum, quarter, sublevelId, score, errors) {
  try {
    const progress = getProgress(classNum, quarter);
    const stars = calculateStars(score, errors, state.totalBarriers);
    const existingIndex = progress.completed.findIndex(c => c.id === sublevelId);
    const achievement = { id: sublevelId, score, errors, stars, date: new Date().toISOString().split('T')[0] };
    if (existingIndex >= 0) {
      if (stars > progress.completed[existingIndex].stars) progress.completed[existingIndex] = achievement;
    } else {
      progress.completed.push(achievement);
    }
    progress.totalScore = progress.completed.reduce((sum, c) => sum + c.score, 0);
    progress.totalStars = progress.completed.reduce((sum, c) => sum + c.stars, 0);
    localStorage.setItem(getProgressKey(classNum, quarter), JSON.stringify(progress));
    console.log(`💾 Прогресс: класс ${classNum}, четверть ${quarter}, подуровень ${sublevelId}, звёзды: ${stars}`);
  } catch (e) { console.error('Ошибка сохранения прогресса:', e); }
}
function isSublevelAvailable(classNum, quarter, sublevelId) {
  if (sublevelId === 0) return true;
  const progress = getProgress(classNum, quarter);
  return progress.completed.some(c => c.id === sublevelId - 1);
}
function getSublevelAchievement(classNum, quarter, sublevelId) {
  const progress = getProgress(classNum, quarter);
  return progress.completed.find(c => c.id === sublevelId);
}
// ===== КОНЕЦ СИСТЕМЫ ПРОГРЕССА =====

function resetSpeechBubble() {
  const bubble = document.getElementById('speechBubble');
  if (bubble) bubble.classList.remove('show');
  document.getElementById('bubbleWord').textContent = 'Слово';
  document.getElementById('bubbleHint').textContent = 'Переведите на английский';
  document.getElementById('statusIcon').textContent = '🎤';
  document.getElementById('statusText').textContent = 'Микрофон запустится автоматически...';
  document.getElementById('statusRow').className = 'status-row';
  document.getElementById('volumeBar').style.display = 'none';
  document.getElementById('micTimerDisplay').style.display = 'none';
  document.getElementById('bubbleInput').value = '';
  document.getElementById('bubbleInput').disabled = false;
  document.getElementById('bubbleCheckBtn').disabled = false;
  document.getElementById('bubbleStopBtn').style.display = 'none';
}

async function loadLevel(classNum, quarter, sublevelId = 0) {
  state.classNum = classNum;
  state.quarter = quarter;
  state.sublevel = sublevelId;
  state.score = 0;
  state.lives = 3;
  state.errors = 0;

  document.getElementById('score').textContent = '0';
  document.getElementById('lives').textContent = '3';
  document.getElementById('progress').textContent = '0';
  document.getElementById('total').textContent = '0';

  resetSpeechBubble();
  if (speech.listening) speech.stopMicSession();

  const words = englishDB.getWordsByQuarter(classNum, quarter);
  if (words.length === 0) { alert('Нет слов для этого класса/четверти!'); return; }

  const mapData = englishDB.getMap(classNum, quarter, sublevelId);
  applyTheme(mapData ? mapData.themeConfig : null);

  // ===== ПОДУРОВЕНЬ 1: ПРОТИВНИКИ v014 =====
  if (sublevelId === 1 && window.EnemiesSublevel) {
    const layout = mapData ? mapData.layout : {};
    const ok = EnemiesSublevel.init(classNum, quarter, layout);
    if (!ok) return;
    state.running = true;
    state.lives = 3;
    document.getElementById('lives').textContent = '3';
    document.getElementById('total').textContent = EnemiesSublevel.state.enemies.length;
    document.getElementById('task').textContent = `⚔️ Подуровень 1: Победите всех врагов!`;
    updateProgress();
    return;
  }
  // ==========================================

  const layout = mapData ? mapData.layout : {};
  const startX = layout.startX || 100;
  const firstBarrierX = layout.firstBarrierX || 450;
  const spacing = layout.barrierSpacing || 420;
  const finishOffset = layout.finishOffset || 280;
  const pattern = layout.platformPattern || [{ dx: -140, dy: -110, w: 110, h: 20 }, { dx: 140, dy: -170, w: 100, h: 20 }];
  const decoSpacing = layout.decorationSpacing || 320;
  const groundY = canvas.height - 60;
  const barrierY = canvas.height - 200;
  const count = words.length;
  const lastBarrierX = firstBarrierX + (count - 1) * spacing;
  state.finishX = lastBarrierX + finishOffset;
  state.worldWidth = state.finishX + 300;

  state.platforms = [{ x: 0, y: groundY, w: state.worldWidth, h: 60, color: state.themeConfig.groundColor }];
  state.barriers = words.map((word, i) => ({
    x: firstBarrierX + i * spacing, y: barrierY, w: 20, h: 140,
    word, passed: false, color: state.themeConfig.barrierColor
  }));
  words.forEach((_, i) => {
    const bx = firstBarrierX + i * spacing;
    pattern.forEach(p => {
      state.platforms.push({ x: bx + p.dx, y: groundY + p.dy, w: p.w, h: p.h, color: p.color || state.themeConfig.platformColor });
    });
  });
  state.decorations = [];
  for (let x = 100; x < state.worldWidth; x += decoSpacing) {
    state.decorations.push({ x: x + Math.random() * 80, y: Math.random() * 150 + 50, type: 'cloud', size: Math.random() * 25 + 25 });
  }

  state.totalBarriers = count;
  state.activeBarrier = null;
  state.playerWasNearBarrier = false;
  state.allBarriersPassed = false;
  state.finishReached = false;
  player.x = startX;
  player.y = groundY - 60;
  player.vx = 0;
  player.vy = 0;
  state.camera.x = 0;

  document.getElementById('total').textContent = state.totalBarriers;
  document.getElementById('task').textContent = `Класс ${classNum} · Четверть ${quarter} · Барьеров: ${count} · Дойдите до FINISH`;
  updateProgress();
  state.running = true;
  console.log(`🗺️ Уровень: ${count} барьеров, мир ${state.worldWidth}px, финиш на ${state.finishX}px`);
}

function updateProgress() {
  const passed = state.barriers.filter(b => b.passed).length;
  const progress = (passed / state.totalBarriers) * 100;
  document.getElementById('progressFill').style.width = progress + '%';
  document.getElementById('progress').textContent = passed;
}

function checkAllBarriersPassed() {
  const passed = state.barriers.filter(b => b.passed).length;
  if (passed >= state.totalBarriers && !state.allBarriersPassed) {
    state.allBarriersPassed = true;
    showFeedback('🏁 Все барьеры пройдены!', 'ok');
    setTimeout(() => { showFeedback('Идите к FINISH →', 'ok'); }, 1500);
  }
}

function requestFinish(early = false) {
  const passed = state.barriers.filter(b => b.passed).length;
  const total = state.totalBarriers;
  const allPassed = passed >= total;
  const modal = document.getElementById('confirmModal');
  const title = document.getElementById('confirmTitle');
  const stats = document.getElementById('confirmStats');
  const warning = document.getElementById('confirmWarning');
  if (early && !allPassed) {
    title.textContent = '⚠️ Завершить досрочно?';
    warning.style.display = 'block';
    warning.textContent = `Пройдено барьеров: ${passed} из ${total}. Непройдённые задания не будут засчитаны.`;
  } else {
    title.textContent = '🏁 Завершить уровень?';
    warning.style.display = 'none';
  }
  const accuracy = state.errors === 0 ? 100 : Math.round(((total - state.errors) / Math.max(total, 1)) * 100);
  stats.innerHTML = `<b>⭐ Очки:</b> ${state.score}<br><b>📋 Барьеры:</b> ${passed}/${total}<br><b>❌ Ошибки:</b> ${state.errors}<br><b>🎯 Точность:</b> ${accuracy}%`;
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
  const menu = document.getElementById('sublevelMenu');
  const grid = document.getElementById('sublevelGrid');
  const title = document.getElementById('sublevelTitle');
  const subtitle = document.getElementById('sublevelSubtitle');
  const classNum = document.getElementById('classSelect').value;
  const quarter = document.getElementById('quarterSelect').value;
  title.textContent = `Выберите подуровень`;
  subtitle.textContent = `Класс ${classNum} · Четверть ${quarter}`;
  grid.innerHTML = '';
  sublevelsTemplate.forEach(sl => {
    const available = sl.soon ? false : isSublevelAvailable(classNum, quarter, sl.id);
    const achievement = getSublevelAchievement(classNum, quarter, sl.id);
    const card = document.createElement('div');
    card.className = 'sublevel-card' + (available ? ' active' : ' locked');
    let statusHtml = '';
    if (sl.soon) statusHtml = '<div class="status soon">Скоро</div>';
    else if (achievement) {
      const stars = '⭐'.repeat(achievement.stars) + '☆'.repeat(3 - achievement.stars);
      statusHtml = `<div class="status done">${stars}</div><div style="font-size:10px; opacity:0.7; margin-top:3px;">Очки: ${achievement.score} | Ошибки: ${achievement.errors}</div>`;
    } else if (available) statusHtml = '<div class="status done">Доступно</div>';
    else statusHtml = '<div class="status soon">🔒 Пройдите предыдущий</div>';
    card.innerHTML = `<div class="number">${sl.icon}</div><div class="name">${sl.name}</div><div class="desc" style="font-size:12px; opacity:0.8; margin-top:5px;">${sl.desc}</div>${statusHtml}`;
    if (available) {
      card.addEventListener('click', () => { state.sublevel = sl.id; menu.classList.remove('show'); startGame(classNum, quarter); });
    }
    grid.appendChild(card);
  });
  menu.classList.add('show');
}

function startGame(classNum, quarter) {
  speech.init();
  tryFullscreen();
  document.getElementById('startScreen').style.display = 'none';
  document.getElementById('hud').style.display = 'block';
  document.getElementById('touchControls').style.display = 'flex';
  loadLevel(classNum, quarter, state.sublevel);
}

function isPlayerNearBarrier(player, barrier, maxDistance) {
  const yOverlap = !(player.y + player.h < barrier.y || player.y > barrier.y + barrier.h);
  if (!yOverlap) return false;
  const playerRight = player.x + player.w;
  const playerLeft = player.x;
  const barrierLeft = barrier.x;
  const barrierRight = barrier.x + barrier.w;
  if (playerRight <= barrierLeft) return (barrierLeft - playerRight) <= maxDistance;
  if (playerLeft >= barrierRight) return (playerLeft - barrierRight) <= maxDistance;
  return true;
}

let lastFrameTime = 0;
const TARGET_FPS = 60;
const FRAME_TIME = 1000 / TARGET_FPS;

// ===== ДВИЖЕНИЕ ИГРОКА v014 =====
function updatePlayerMovement() {
  // Если открыто окно записи — игрок стоит
  if (window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
    player.vx = 0;
    return;
  }

  if (input.left) { player.vx -= PHYS.accel; player.facing = -1; }
  if (input.right) { player.vx += PHYS.accel; player.facing = 1; }
  player.vx *= PHYS.friction;
  if (Math.abs(player.vx) > PHYS.maxSpeed) player.vx = Math.sign(player.vx) * PHYS.maxSpeed;
  if (Math.abs(player.vx) < 0.1) player.vx = 0;

  // Контекстный ▲ для подуровня 1
  if (input.jump && player.onGround && state.sublevel === 1 && window.EnemiesSublevel) {
    input.jump = false;

    if (EnemiesSublevel.state.playerHolding) {
      EnemiesSublevel.throwBlock();
      return;
    }

    let nearestBlock = null;
    let nearestDist = 90;
    EnemiesSublevel.state.blocks.forEach((block, i) => {
      if (block.taken || block.thrown) return;
      const dist = Math.hypot(player.x - block.x, player.y - block.y);
      if (dist < nearestDist) { nearestDist = dist; nearestBlock = i; }
    });

    if (nearestBlock !== null) {
      EnemiesSublevel.interactWithBlock(nearestBlock);
      return;
    }

    player.vy = -PHYS.jumpPower;
    player.onGround = false;
    return;
  }

  // Обычный прыжок
  if (input.jump && player.onGround) {
    player.vy = -PHYS.jumpPower;
    player.onGround = false;
  }

  player.vy += PHYS.gravity;
  if (player.vy > 15) player.vy = 15;

  // Движение по X
  player.x += player.vx;

  // Столкновение со стенами (подуровень 1)
  if (state.sublevel === 1 && window.EnemiesSublevel) {
    EnemiesSublevel.checkPlayerWalls();
  }

  // Столкновение с платформами по X (подуровень 0)
  if (state.sublevel === 0) {
    for (const p of state.platforms) {
      if (aabb(player, p)) {
        if (player.vx > 0) player.x = p.x - player.w;
        else if (player.vx < 0) player.x = p.x + p.w;
        player.vx = 0;
      }
    }
  }

  // Движение по Y
  player.y += player.vy;
  player.onGround = false;

  if (state.sublevel === 1 && window.EnemiesSublevel) {
    EnemiesSublevel.checkPlayerPlatforms();
    EnemiesSublevel.checkPlayerEnemyCollision();
    EnemiesSublevel.checkPlayerFall();

    const groundY = EnemiesSublevel.state.groundY;
    if (player.y + player.h >= groundY && !player.onGround) {
      let overGap = false;
      for (const gap of EnemiesSublevel.state.gaps) {
        if (player.x + player.w > gap.x && player.x < gap.x + gap.w) { overGap = true; break; }
      }
      if (!overGap) { player.y = groundY - player.h; player.vy = 0; player.onGround = true; }
    }

    if (player.x < 0) player.x = 0;
    if (player.x > EnemiesSublevel.state.worldWidth - player.w) player.x = EnemiesSublevel.state.worldWidth - player.w;
  } else {
    const groundY = canvas.height - 60;
    if (player.y + player.h >= groundY) { player.y = groundY - player.h; player.vy = 0; player.onGround = true; }
    if (player.x < 0) player.x = 0;
    if (player.x > state.worldWidth - player.w) player.x = state.worldWidth - player.w;
  }
}

function updatePlayer() {
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.running) {
    EnemiesSublevel.update();
    updatePlayerMovement();
    return;
  }

  if (input.left) { player.vx -= PHYS.accel; player.facing = -1; }
  if (input.right) { player.vx += PHYS.accel; player.facing = 1; }
  player.vx *= PHYS.friction;
  if (Math.abs(player.vx) > PHYS.maxSpeed) player.vx = Math.sign(player.vx) * PHYS.maxSpeed;
  if (Math.abs(player.vx) < 0.1) player.vx = 0;

  if (input.jump && player.onGround) { player.vy = -PHYS.jumpPower; player.onGround = false; }
  player.vy += PHYS.gravity;
  if (player.vy > 15) player.vy = 15;

  player.x += player.vx;
  for (const p of state.platforms) {
    if (aabb(player, p)) {
      if (player.vx > 0) player.x = p.x - player.w;
      else if (player.vx < 0) player.x = p.x + p.w;
      player.vx = 0;
    }
  }
  for (let i = 0; i < state.barriers.length; i++) {
    const b = state.barriers[i];
    if (b.passed) continue;
    if (aabb(player, b)) {
      if (player.vx > 0) player.x = b.x - player.w;
      else if (player.vx < 0) player.x = b.x + b.w;
      player.vx = 0;
    }
  }

  let nearBarrier = null;
  for (let i = 0; i < state.barriers.length; i++) {
    const b = state.barriers[i];
    if (b.passed) continue;
    if (isPlayerNearBarrier(player, b, 50)) { nearBarrier = i; break; }
  }

  const isNear = nearBarrier !== null;
  const wasNear = state.playerWasNearBarrier;

  if (isNear && !wasNear) {
    state.activeBarrier = nearBarrier;
    showSpeechBubble(state.barriers[nearBarrier]);
    if (state.autostartTimer) clearTimeout(state.autostartTimer);
    state.autostartTimer = setTimeout(() => {
      if (state.activeBarrier === nearBarrier) {
        const barrier = state.barriers[nearBarrier];
        if (barrier && !barrier.passed) speech.startMicSession(barrier.word);
      }
    }, AUTOSTART_DELAY);
  } else if (!isNear && wasNear) {
    if (state.autostartTimer) { clearTimeout(state.autostartTimer); state.autostartTimer = null; }
    if (speech.listening) speech.stopMicSession();
    state.activeBarrier = null;
    document.getElementById('speechBubble').classList.remove('show');
    state.playerWasNearBarrier = false;
  }
  state.playerWasNearBarrier = isNear;

  player.y += player.vy;
  player.onGround = false;
  for (const p of state.platforms) {
    if (aabb(player, p)) {
      if (player.vy > 0) { player.y = p.y - player.h; player.vy = 0; player.onGround = true; }
      else if (player.vy < 0) { player.y = p.y + p.h; player.vy = 0; }
    }
  }

  if (player.x < 0) player.x = 0;
  if (player.x > state.worldWidth - player.w) player.x = state.worldWidth - player.w;
  if (player.y > canvas.height) {
    state.lives--;
    document.getElementById('lives').textContent = state.lives;
    if (state.lives <= 0) { alert('Игра окончена!'); location.reload(); }
    else { player.x = 100; player.y = canvas.height - 200; player.vy = 0; }
  }

  if (!state.finishReached && player.x >= state.finishX - 30) {
    state.finishReached = true;
    requestFinish(false);
  }

  const targetCameraX = player.x - canvas.width / 3;
  state.camera.x += (targetCameraX - state.camera.x) * 0.1;
  if (state.camera.x < 0) state.camera.x = 0;
  if (state.camera.x > state.worldWidth - canvas.width) state.camera.x = state.worldWidth - canvas.width;
}

function aabb(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function showSpeechBubble(barrier) {
  document.getElementById('bubbleWord').textContent = barrier.word.translation;
  document.getElementById('bubbleHint').textContent = 'Переведите на английский';
  document.getElementById('statusIcon').textContent = '⏳';
  document.getElementById('statusText').textContent = 'Микрофон запустится через 0.5 сек...';
  document.getElementById('statusRow').className = 'status-row';
  document.getElementById('volumeBar').style.display = 'none';
  document.getElementById('micTimerDisplay').style.display = 'none';
  document.getElementById('bubbleInput').value = '';
  document.getElementById('bubbleInput').disabled = false;
  document.getElementById('bubbleCheckBtn').disabled = false;
  document.getElementById('bubbleStopBtn').style.display = 'none';
  document.getElementById('speechBubble').classList.add('show');
}

document.getElementById('bubbleStopBtn').addEventListener('click', () => {
  if (speech.listening) {
    speech.stopMicSession();
    if (state.sublevel === 1 && window.EnemiesSublevel) EnemiesSublevel.closeBubble();
    else speech.setStatus('listening', '🎤', 'Микрофон остановлен. Введите слово вручную.');
  }
});
document.getElementById('bubbleStopBtn').addEventListener('touchend', (e) => { e.preventDefault(); document.getElementById('bubbleStopBtn').click(); }, { passive: false });

document.getElementById('btnMic').addEventListener('click', () => {
  if (!state.running) return;
  if (state.activeBarrier === null) return;
  const barrier = state.barriers[state.activeBarrier];
  if (!barrier || barrier.passed) return;
  if (speech.listening) speech.stopMicSession();
  else speech.startMicSession(barrier.word);
});
document.getElementById('btnMic').addEventListener('touchend', (e) => { e.preventDefault(); document.getElementById('btnMic').click(); }, { passive: false });

document.getElementById('bubbleCheckBtn').addEventListener('click', () => {
  const inputEl = document.getElementById('bubbleInput');
  const word = inputEl.value.toLowerCase().trim();
  if (!word) return;
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.currentBlock) {
    EnemiesSublevel.onWordRecognized(word);
    if (speech.listening) speech.stopMicSession();
    return;
  }
  if (state.activeBarrier === null) return;
  const barrier = state.barriers[state.activeBarrier];
  if (!barrier || barrier.passed) return;
  if (speech.listening) speech.stopMicSession();
  const correct = barrier.word.english.toLowerCase().replace(/[.,!?]/g, '').trim();
  const s = word.replace(/[.,!?]/g, '').trim();
  if (s === correct || s.includes(correct) || speech.calculateSimilarity(s, correct) > 0.8) speech.handleCorrect();
  else speech.handleWrong();
});

document.getElementById('bubbleInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('bubbleCheckBtn').click();
});

document.getElementById('finishBtn').addEventListener('click', () => {
  if (!state.running) return;
  requestFinish(true);
});
document.getElementById('btnCancelFinish').addEventListener('click', cancelFinish);
document.getElementById('btnConfirmFinish').addEventListener('click', confirmFinish);

document.getElementById('backToClassSelect').addEventListener('click', () => {
  resetGame();
  document.getElementById('sublevelMenu').classList.remove('show');
  document.getElementById('startScreen').style.display = 'flex';
});

function resetGame() {
  if (window.EnemiesSublevel) EnemiesSublevel.reset();
  state.running = false;
  state.score = 0;
  state.lives = 3;
  state.errors = 0;
  state.activeBarrier = null;
  state.allBarriersPassed = false;
  state.finishReached = false;
  state.playerWasNearBarrier = false;
  state.totalBarriers = 0;
  if (speech.listening) speech.stopMicSession();
  player.x = 100; player.y = 400; player.vx = 0; player.vy = 0; player.onGround = false;
  state.camera.x = 0;
  state.barriers = []; state.platforms = []; state.decorations = [];
  resetSpeechBubble();
  document.getElementById('hud').style.display = 'none';
  document.getElementById('touchControls').style.display = 'none';
  document.getElementById('confirmModal').classList.remove('show');
  document.getElementById('winScreen').style.display = 'none';
}

function render() {
  if (state.sublevel === 1 && window.EnemiesSublevel && EnemiesSublevel.state.running) {
    EnemiesSublevel.render();
    return;
  }

  const skyColors = state.themeConfig ? state.themeConfig.skyGradient : ['#87CEEB', '#E0F6FF'];
  const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, skyColors[0]);
  sky.addColorStop(1, skyColors[1]);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.save();
  ctx.translate(-state.camera.x, 0);

  for (const d of state.decorations) {
    if (d.x < state.camera.x - 100 || d.x > state.camera.x + canvas.width + 100) continue;
    if (d.type === 'cloud') {
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.beginPath(); ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(d.x + d.size * 0.7, d.y + 5, d.size * 0.7, 0, Math.PI * 2); ctx.fill();
    }
  }

  for (const p of state.platforms) {
    if (p.x + p.w < state.camera.x || p.x > state.camera.x + canvas.width) continue;
    ctx.fillStyle = p.color || state.themeConfig.platformColor;
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.fillRect(p.x, p.y + p.h - 4, p.w, 4);
  }

  for (let i = 0; i < state.barriers.length; i++) {
    const b = state.barriers[i];
    if (b.x + b.w < state.camera.x || b.x > state.camera.x + canvas.width) continue;
    if (b.passed) ctx.globalAlpha = 0.3;
    if (i === state.activeBarrier) { ctx.fillStyle = '#FFD93D'; ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8); }
    ctx.fillStyle = b.color || state.themeConfig.barrierColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 14px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(b.word.translation, b.x + b.w / 2, b.y - 10);
    ctx.globalAlpha = 1;
  }

  if (state.finishX >= state.camera.x - 100 && state.finishX <= state.camera.x + canvas.width + 100) {
    const finishColor = state.allBarriersPassed ? '#00ff88' : '#FFD93D';
    ctx.fillStyle = finishColor;
    ctx.fillRect(state.finishX, canvas.height - 200, 60, 140);
    ctx.fillStyle = '#fff';
    ctx.fillRect(state.finishX + 55, canvas.height - 200, 3, 140);
    ctx.fillStyle = finishColor;
    ctx.beginPath();
    ctx.moveTo(state.finishX + 58, canvas.height - 200);
    ctx.lineTo(state.finishX + 90, canvas.height - 185);
    ctx.lineTo(state.finishX + 58, canvas.height - 170);
    ctx.fill();
    ctx.fillStyle = '#333';
    ctx.font = 'bold 16px Arial';
    ctx.fillText('FINISH', state.finishX + 30, canvas.height - 210);
    if (state.allBarriersPassed) { ctx.fillStyle = '#00c853'; ctx.font = 'bold 12px Arial'; ctx.fillText('✓ ОТКРЫТО', state.finishX + 30, canvas.height - 225); }
  }

  ctx.fillStyle = player.color;
  ctx.fillRect(player.x, player.y, player.w, player.h);
  ctx.fillStyle = '#FFD93D';
  ctx.beginPath(); ctx.arc(player.x + player.w / 2, player.y - 10, 18, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#000';
  const eo = player.facing > 0 ? 5 : -5;
  ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo - 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo + 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo, player.y - 5, 6, 0, Math.PI); ctx.stroke();

  ctx.restore();
}

function showFeedback(text, type) {
  const el = document.getElementById('feedback');
  el.textContent = text;
  el.className = `feedback show ${type}`;
  setTimeout(() => el.classList.remove('show'), 1200);
}

function winLevel() {
  state.running = false;
  document.getElementById('finalScore').textContent = state.score;
  const stars = document.querySelectorAll('.star');
  stars.forEach(s => s.classList.remove('filled'));
  const starCount = state.errors === 0 ? 3 : state.errors <= 2 ? 2 : 1;
  for (let i = 0; i < starCount; i++) stars[i].classList.add('filled');

  const passed = state.barriers.filter(b => b.passed).length;
  const title = document.getElementById('winTitle');
  const text = document.getElementById('winText');
  if (passed >= state.totalBarriers && state.finishReached) {
    title.textContent = '🎉 Уровень полностью пройден!';
    text.textContent = `Все ${state.totalBarriers} барьеров пройдены и FINISH достигнут!`;
  } else if (passed >= state.totalBarriers) {
    title.textContent = '✅ Барьеры пройдены!';
    text.textContent = `Все ${state.totalBarriers} барьеров пройдены, но FINISH не достигнут.`;
  } else {
    title.textContent = '⚠️ Уровень завершён досрочно';
    text.textContent = `Пройдено ${passed} из ${state.totalBarriers} барьеров.`;
  }

  if (passed >= state.totalBarriers && state.finishReached) {
    saveProgress(state.classNum, state.quarter, state.sublevel, state.score, state.errors);
  }

  document.getElementById('winScreen').style.display = 'flex';
}

function loop(timestamp) {
  if (!lastFrameTime) lastFrameTime = timestamp;
  const deltaTime = timestamp - lastFrameTime;
  if (deltaTime >= FRAME_TIME) {
    if (state.running) { updatePlayer(); render(); }
    lastFrameTime = timestamp - (deltaTime % FRAME_TIME);
  }
  requestAnimationFrame(loop);
}

document.getElementById('startBtn').addEventListener('click', async () => {
  const ok = await loadDB();
  if (!ok) return;
  showSublevelMenu();
});

document.getElementById('nextBtn').addEventListener('click', () => {
  resetGame();
  showSublevelMenu();
});

requestAnimationFrame(loop);
