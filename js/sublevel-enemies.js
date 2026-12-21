/* ============================================================
   SUBLEVEL 1: ENEMIES WITH SPELLS v012.7
   Исправления:
   - Автозапуск микрофона в update() (каждый кадр)
   - Блок обнуляется при любом попадании
   - 2 блока вместо 6 (меньше чем врагов)
   ============================================================ */

const EnemiesSublevel = {
  state: {
    running: false,
    score: 0,
    errors: 0,
    enemies: [],
    blocks: [],
    particles: [],
    playerHolding: null,
    currentBlock: null,
    hintShown: false,
    victory: false,
    camera: { x: 0, y: 0 },
    worldWidth: 0,
    groundY: 0,
    arenaLeft: 0,
    arenaRight: 0,
    micAutoActivated: false,
    micSilenceTimer: null,
    wordOptions: [],
  },

  init(classNum, quarter, layout) {
    const words = englishDB.getWordsByQuarter(classNum, quarter);
    if (words.length < 4) {
      alert('Нужно минимум 4 слова для этого подуровня!');
      return false;
    }

    // Выбираем 6 случайных слов
    const allSelected = [...words].sort(() => 0.5 - Math.random()).slice(0, 6);
    // Первые 4 — для врагов
    const enemyWords = allSelected.slice(0, 4);
    // Последние 2 — для блоков (меньше чем врагов!)
    const blockWords = allSelected.slice(4, 6);
    
    this.state.wordOptions = blockWords;
    
    const groundY = canvas.height - 60;
    const worldWidth = layout.width || 4000;
    const arenaLeft = layout.arenaLeft || 800;
    const arenaRight = layout.arenaRight || 2200;
    
    this.state.running = true;
    this.state.score = 0;
    this.state.errors = 0;
    this.state.victory = false;
    this.state.playerHolding = null;
    this.state.currentBlock = null;
    this.state.hintShown = false;
    this.state.micAutoActivated = false;
    this.state.worldWidth = worldWidth;
    this.state.groundY = groundY;
    this.state.arenaLeft = arenaLeft;
    this.state.arenaRight = arenaRight;
    this.state.camera = { x: 0, y: 0 };
    this.state.particles = [];
    this.stopSilenceTimer();

    // Создаём 4 врагов
    this.state.enemies = enemyWords.map((word, i) => {
      const spacing = (arenaRight - arenaLeft - 200) / Math.max(enemyWords.length, 1);
      const x = arenaLeft + 100 + i * spacing;
      return {
        x: x,
        y: groundY - 80,
        w: 50,
        h: 80,
        word: word,
        alive: true,
        patrolLeft: x - 60,
        patrolRight: x + 60,
        speed: 1 + Math.random() * 1.5,
        direction: 1,
        hitFlash: 0,
        deathAnim: 0,
      };
    });

    // Создаём 2 блока (меньше чем врагов)
    const blockStartX = Math.max(200, arenaLeft - 400);
    this.state.blocks = blockWords.map((word, i) => ({
      x: blockStartX + i * 130,
      y: groundY - 50,
      w: 70,
      h: 55,
      word: null,
      expectedWord: word,
      taken: false,
      thrown: false,
      hitEnemy: false,
      vx: 0,
      vy: 0,
      rotation: 0,
      onGround: true,
      id: i,
    }));

    player.x = 100;
    player.y = groundY - 120;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;

    console.log(`⚔️ Подуровень 1: ${enemyWords.length} врагов, ${blockWords.length} блоков`);
    console.log(`Враги:`, enemyWords.map(w => w.english));
    console.log(`Блоки:`, blockWords.map(w => w.english));
    return true;
  },

  levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({length: m + 1}, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const cost = a[i-1] === b[j-1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i-1][j] + 1,
          dp[i][j-1] + 1,
          dp[i-1][j-1] + cost
        );
      }
    }
    return dp[m][n];
  },

  findClosestWord(spoken) {
    const spokenLower = spoken.toLowerCase().trim().replace(/[.,!?]/g, '');
    if (!spokenLower) return null;
    
    let bestMatch = null;
    let bestDist = Infinity;
    
    for (const word of this.state.wordOptions) {
      const target = word.english.toLowerCase().trim().replace(/[.,!?]/g, '');
      const dist = this.levenshtein(spokenLower, target);
      if (dist < bestDist) {
        bestDist = dist;
        bestMatch = word;
      }
    }
    
    if (bestDist <= 2) {
      console.log(`🔤 Подстройка: "${spokenLower}" → "${bestMatch.english}" (расстояние ${bestDist})`);
      return bestMatch;
    }
    
    return null;
  },

  update() {
    if (!this.state.running) return;

    // ===== НОВОЕ: автозапуск микрофона у пустых блоков =====
    this.checkAutoMicActivation();
    // ========================================================

    this.state.enemies.forEach(enemy => {
      if (!enemy.alive) {
        if (enemy.deathAnim < 1) enemy.deathAnim += 0.05;
        return;
      }
      enemy.x += enemy.speed * enemy.direction;
      if (enemy.x > enemy.patrolRight) enemy.direction = -1;
      else if (enemy.x < enemy.patrolLeft) enemy.direction = 1;
      if (enemy.hitFlash > 0) enemy.hitFlash -= 0.05;
    });

    this.state.blocks.forEach(block => {
      if (!block.thrown) return;
      
      block.vy += 0.6;
      block.x += block.vx;
      block.y += block.vy;
      block.rotation += block.vx * 0.1;

      this.state.enemies.forEach(enemy => {
        if (!enemy.alive || block.hitEnemy) return;
        if (this.aabb(block, enemy)) {
          block.hitEnemy = true;
          this.checkHit(block, enemy);
        }
      });

      if (block.y + block.h >= this.state.groundY) {
        block.y = this.state.groundY - block.h;
        block.vy = -block.vy * 0.3;
        block.vx *= 0.7;
        if (Math.abs(block.vy) < 1) {
          block.thrown = false;
          block.onGround = true;
          block.vx = 0;
          block.vy = 0;
          block.hitEnemy = false;
        }
      }

      if (block.x < 0 || block.x > this.state.worldWidth) {
        block.thrown = false;
        block.onGround = true;
        block.x = Math.max(50, Math.min(this.state.worldWidth - 70, block.x));
        block.vx = 0;
        block.vy = 0;
      }
    });

    this.state.particles = this.state.particles.filter(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.3;
      p.life -= 0.02;
      return p.life > 0;
    });

    if (this.state.enemies.every(e => !e.alive) && !this.state.victory) {
      this.state.victory = true;
      setTimeout(() => this.showVictory(), 1000);
    }

    const targetX = player.x - canvas.width / 3;
    this.state.camera.x += (targetX - this.state.camera.x) * 0.1;
    if (this.state.camera.x < 0) this.state.camera.x = 0;
    if (this.state.camera.x > this.state.worldWidth - canvas.width) {
      this.state.camera.x = this.state.worldWidth - canvas.width;
    }
  },

  // ===== НОВОЕ: проверка автозапуска микрофона =====
  checkAutoMicActivation() {
    if (this.state.micAutoActivated) return;
    if (this.state.playerHolding) return;
    if (this.state.currentBlock) return;
    
    let nearestEmptyBlock = null;
    let nearestDist = 90;
    
    this.state.blocks.forEach((block, i) => {
      if (block.taken || block.thrown || block.word) return;
      const dist = Math.hypot(player.x - block.x, player.y - block.y);
      if (dist < nearestDist) {
        nearestDist = dist;
        nearestEmptyBlock = i;
      }
    });
    
    if (nearestEmptyBlock !== null) {
      this.interactWithBlock(nearestEmptyBlock);
    }
  },
  // ==========================================================

  checkHit(block, enemy) {
    this.stopSilenceTimer();
    
    const isCorrect = block.word && block.word.id === enemy.word.id;
    
    if (isCorrect) {
      enemy.alive = false;
      enemy.deathAnim = 0;
      this.state.score += 20;
      document.getElementById('score').textContent = this.state.score;
      this.spawnParticles(enemy.x + enemy.w/2, enemy.y + enemy.h/2, '#00ff88', 20);
      showFeedback('✓ Верно!', 'ok');
    } else {
      this.state.errors++;
      enemy.hitFlash = 1;
      showFeedback('✗ Неверно!', 'bad');
      
      if (this.state.errors >= 2 && !this.state.hintShown) {
        this.state.hintShown = true;
        setTimeout(() => {
          const aliveEnemy = this.state.enemies.find(e => e.alive);
          if (aliveEnemy) {
            showFeedback(`💡 Подсказка: "${aliveEnemy.word.english}"`, 'ok');
          }
        }, 1000);
      }
    }
    
    // ===== НОВОЕ: блок обнуляется и отлетает в ЛЮБОМ случае =====
    block.word = null; // обнуляем слово
    block.thrown = false;
    block.onGround = true;
    block.hitEnemy = false;
    block.vx = -block.vx * 0.5; // отлетает назад
    block.vy = -6; // подпрыгивает
    // ==========================================================
  },

  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      this.state.particles.push({
        x: x, y: y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8 - 3,
        life: 1, color: color,
        size: Math.random() * 4 + 2,
      });
    }
  },

  interactWithBlock(blockIndex) {
    const block = this.state.blocks[blockIndex];
    if (!block || block.taken || block.thrown) return;
    
    if (block.word) {
      this.state.playerHolding = block;
      block.taken = true;
      this.hideBubble();
      showFeedback('📦 Блок взят! Нажмите ▲ чтобы бросить', 'ok');
      return;
    }
    
    this.state.currentBlock = block;
    this.state.micAutoActivated = true;
    this.showBubble(block);
    speech.startMicSession(block.expectedWord);
    this.startSilenceTimer();
  },

  startSilenceTimer() {
    this.stopSilenceTimer();
    this.state.micSilenceTimer = setTimeout(() => {
      if (this.state.micAutoActivated && this.state.currentBlock) {
        speech.stopMicSession();
        this.hideBubble();
        this.state.micAutoActivated = false;
        this.state.currentBlock = null;
        showFeedback('⏱️ Время вышло. Подойдите к блоку снова.', 'bad');
      }
    }, 5000);
  },

  stopSilenceTimer() {
    if (this.state.micSilenceTimer) {
      clearTimeout(this.state.micSilenceTimer);
      this.state.micSilenceTimer = null;
    }
  },

  showBubble(block) {
    const bubble = document.getElementById('speechBubble');
    if (!bubble) return;
    document.getElementById('bubbleWord').textContent = block.expectedWord.translation;
    document.getElementById('bubbleHint').textContent = 'Произнесите заклинание (любое слово)';
    document.getElementById('statusIcon').textContent = '🎤';
    document.getElementById('statusText').textContent = 'Говорите...';
    document.getElementById('statusRow').className = 'status-row';
    document.getElementById('bubbleInput').value = '';
    document.getElementById('bubbleInput').disabled = false;
    document.getElementById('bubbleCheckBtn').disabled = false;
    document.getElementById('bubbleStopBtn').style.display = 'none';
    bubble.classList.add('show');
  },

  hideBubble() {
    const bubble = document.getElementById('speechBubble');
    if (bubble) bubble.classList.remove('show');
  },

  onWordRecognized(spokenWord) {
    if (!this.state.currentBlock) return;
    const block = this.state.currentBlock;
    
    let finalWord;
    
    if (typeof spokenWord === 'string') {
      const closest = this.findClosestWord(spokenWord);
      if (closest) {
        finalWord = closest;
        showFeedback(`✨ Заклинание "${closest.english}" записано! (подстройка)`, 'ok');
      } else {
        finalWord = {
          id: 'custom-' + Date.now(),
          english: spokenWord,
          translation: spokenWord,
        };
        showFeedback(`✨ Записано слово "${spokenWord}" (не из списка)`, 'ok');
      }
    } else {
      finalWord = spokenWord;
      showFeedback(`✨ Заклинание "${finalWord.english}" записано!`, 'ok');
    }
    
    block.word = finalWord;
    this.state.currentBlock = null;
    this.state.micAutoActivated = false;
    this.stopSilenceTimer();
    this.hideBubble();
  },

  throwBlock() {
    if (!this.state.playerHolding) return;
    const block = this.state.playerHolding;
    block.taken = false;
    block.thrown = true;
    block.onGround = false;
    block.hitEnemy = false;
    block.x = player.x + player.facing * 30;
    block.y = player.y;
    block.vx = player.facing * 12;
    block.vy = -8;
    this.state.playerHolding = null;
  },

  render() {
    const cam = this.state.camera;
    const groundY = this.state.groundY;

    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, '#1a1a2e');
    sky.addColorStop(1, '#16213e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#f5f5dc';
    ctx.beginPath();
    ctx.arc(canvas.width - 100, 80, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(-cam.x, 0);

    ctx.fillStyle = '#2d1810';
    ctx.fillRect(0, groundY, this.state.worldWidth, canvas.height - groundY);
    ctx.fillStyle = '#4a2c1a';
    ctx.fillRect(0, groundY, this.state.worldWidth, 10);

    ctx.fillStyle = 'rgba(255, 0, 0, 0.1)';
    ctx.fillRect(this.state.arenaLeft, groundY - 200, this.state.arenaRight - this.state.arenaLeft, 200);
    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 5]);
    ctx.strokeRect(this.state.arenaLeft, groundY - 200, this.state.arenaRight - this.state.arenaLeft, 200);
    ctx.setLineDash([]);

    ctx.fillStyle = '#ff4444';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('⚔️ АРЕНА ⚔️', (this.state.arenaLeft + this.state.arenaRight) / 2, groundY - 210);

    this.state.enemies.forEach(enemy => {
      if (!enemy.alive) {
        ctx.globalAlpha = Math.max(0, 1 - enemy.deathAnim);
        ctx.fillStyle = '#666';
        ctx.fillRect(enemy.x, enemy.y + enemy.deathAnim * 50, enemy.w, enemy.h * Math.max(0.1, 1 - enemy.deathAnim));
        ctx.globalAlpha = 1;
        return;
      }

      ctx.fillStyle = enemy.hitFlash > 0 ? '#ff6666' : '#8b0000';
      ctx.fillRect(enemy.x, enemy.y, enemy.w, enemy.h);
      ctx.fillStyle = '#fff';
      ctx.fillRect(enemy.x + 10, enemy.y + 15, 10, 10);
      ctx.fillRect(enemy.x + 30, enemy.y + 15, 10, 10);
      ctx.fillStyle = '#000';
      ctx.fillRect(enemy.x + 13, enemy.y + 18, 4, 4);
      ctx.fillRect(enemy.x + 33, enemy.y + 18, 4, 4);

      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      const wordText = enemy.word.translation.length > 12 
        ? enemy.word.translation.slice(0, 11) + '…' 
        : enemy.word.translation;
      ctx.fillText(wordText, enemy.x + enemy.w / 2, enemy.y - 10);
    });

    this.state.blocks.forEach(block => {
      if (block.taken && !block.thrown) return;
      
      ctx.save();
      ctx.translate(block.x + block.w / 2, block.y + block.h / 2);
      ctx.rotate(block.rotation);
      
      const grad = ctx.createLinearGradient(-block.w/2, -block.h/2, block.w/2, block.h/2);
      if (block.word) {
        grad.addColorStop(0, '#FFD93D');
        grad.addColorStop(1, '#FFA500');
      } else {
        grad.addColorStop(0, '#9E9E9E');
        grad.addColorStop(1, '#616161');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(-block.w/2, -block.h/2, block.w, block.h);
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 2;
      ctx.strokeRect(-block.w/2, -block.h/2, block.w, block.h);
      
      ctx.fillStyle = '#000';
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      if (block.word) {
        const txt = block.word.english.length > 8 
          ? block.word.english.slice(0, 7) + '…' 
          : block.word.english;
        ctx.fillText(txt, 0, 4);
      } else {
        ctx.fillStyle = '#fff';
        ctx.fillText('?', 0, 4);
      }
      ctx.restore();

      if (!block.word && !block.taken && !block.thrown) {
        const dist = Math.hypot(player.x - block.x, player.y - block.y);
        if (dist < 90) {
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.font = '12px Arial';
          ctx.textAlign = 'center';
          ctx.fillText('🎤 Говорите...', block.x + block.w/2, block.y - 10);
        }
      } else if (block.word && !block.taken && !block.thrown) {
        const dist = Math.hypot(player.x - block.x, player.y - block.y);
        if (dist < 90) {
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.font = '12px Arial';
          ctx.textAlign = 'center';
          ctx.fillText('▲ Взять', block.x + block.w/2, block.y - 10);
        }
      }
    });

    if (this.state.playerHolding) {
      const block = this.state.playerHolding;
      ctx.save();
      ctx.translate(player.x + player.w/2 + player.facing * 30, player.y - 20);
      const grad = ctx.createLinearGradient(-block.w/2, -block.h/2, block.w/2, block.h/2);
      grad.addColorStop(0, '#FFD93D');
      grad.addColorStop(1, '#FFA500');
      ctx.fillStyle = grad;
      ctx.fillRect(-block.w/2, -block.h/2, block.w, block.h);
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 2;
      ctx.strokeRect(-block.w/2, -block.h/2, block.w, block.h);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      const txt = block.word.english.length > 8 ? block.word.english.slice(0, 7) + '…' : block.word.english;
      ctx.fillText(txt, 0, 4);
      ctx.restore();
    }

    this.state.particles.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;

    ctx.fillStyle = player.color;
    ctx.fillRect(player.x, player.y, player.w, player.h);
    ctx.fillStyle = '#FFD93D';
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2, player.y - 10, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#000';
    const eo = player.facing > 0 ? 5 : -5;
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2 + eo - 5, player.y - 12, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2 + eo + 5, player.y - 12, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(player.x + player.w / 2 + eo, player.y - 5, 6, 0, Math.PI);
    ctx.stroke();

    ctx.restore();

    this.renderUI();
  },

  renderUI() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(10, 70, canvas.width - 20, 50);
    ctx.fillStyle = '#fff';
    ctx.font = '14px Arial';
    ctx.textAlign = 'left';
    
    let hint = '⚔️ ПОДУРОВЕНЬ 1: ';
    if (this.state.playerHolding) {
      hint += '▲ — бросить блок';
    } else if (this.state.currentBlock) {
      hint += 'Произнесите любое слово';
    } else {
      hint += 'Подойдите к серому блоку';
    }
    ctx.fillText(hint, 20, 100);

    const alive = this.state.enemies.filter(e => e.alive).length;
    ctx.textAlign = 'right';
    ctx.fillText(`Врагов: ${alive}/${this.state.enemies.length}`, canvas.width - 20, 100);
  },

  showVictory() {
    this.state.running = false;
    this.hideBubble();
    this.stopSilenceTimer();
    document.getElementById('finalScore').textContent = this.state.score;
    document.getElementById('winTitle').textContent = '🏆 Все враги побеждены!';
    document.getElementById('winText').textContent = `Очки: ${this.state.score} | Ошибки: ${this.state.errors}`;
    saveProgress(state.classNum, state.quarter, state.sublevel);
    document.getElementById('winScreen').style.display = 'flex';
  },

  aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  },

  reset() {
    this.state.running = false;
    this.state.enemies = [];
    this.state.blocks = [];
    this.state.particles = [];
    this.state.playerHolding = null;
    this.state.currentBlock = null;
    this.state.micAutoActivated = false;
    this.state.wordOptions = [];
    this.stopSilenceTimer();
    this.hideBubble();
  }
};

window.EnemiesSublevel = EnemiesSublevel;
