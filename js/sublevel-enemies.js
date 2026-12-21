/* ============================================================
   SUBLEVEL 1: ENEMIES WITH SPELLS v014
   - 6 врагов распределены по длинной карте (~6000px)
   - Каждый враг в своей "комнате" между стенами
   - Между комнатами: пропасти, платформы, препятствия
   - 3 блока-заклинания разбросаны по уровню
   - Враги наносят урон игроку (3 жизни)
   - Случайный отскок блока при попадании
   - Платформы для прыжков внутри секций
   ============================================================ */

const EnemiesSublevel = {
  state: {
    running: false,
    score: 0,
    errors: 0,
    enemies: [],
    blocks: [],
    platforms: [],
    walls: [],
    gaps: [],
    particles: [],
    playerHolding: null,
    currentBlock: null,
    hintShown: false,
    victory: false,
    gameOver: false,
    camera: { x: 0, y: 0 },
    worldWidth: 0,
    groundY: 0,
    finishX: 0,
    wordOptions: [],
    lives: 3,
    micSilenceTimer: null,
  },

  init(classNum, quarter, layout) {
    const words = englishDB.getWordsByQuarter(classNum, quarter);
    if (words.length < 6) {
      alert('Нужно минимум 6 слов для этого подуровня!');
      return false;
    }

    const enemyWords = [...words].sort(() => 0.5 - Math.random()).slice(0, 6);
    this.state.wordOptions = enemyWords;

    const groundY = canvas.height - 60;
    const sectionWidth = 900;
    const gapWidth = 150;
    const numSections = 6;
    const worldWidth = numSections * sectionWidth + (numSections - 1) * gapWidth + 400;

    Object.assign(this.state, {
      running: true, score: 0, errors: 0, victory: false, gameOver: false,
      playerHolding: null, currentBlock: null, hintShown: false,
      worldWidth, groundY,
      camera: { x: 0, y: 0 },
      particles: [], lives: 3,
      enemies: [], blocks: [], platforms: [], walls: [], gaps: [],
    });
    this.stopSilenceTimer();

    // 1. Земля с пропусками для пропастей
    let currentX = 0;
    for (let i = 0; i < numSections; i++) {
      const sectionStart = currentX;
      const sectionEnd = currentX + sectionWidth;

      this.state.platforms.push({
        x: sectionStart, y: groundY, w: sectionWidth, h: 60,
        color: '#2d1810', isGround: true,
      });

      if (i < numSections - 1) {
        this.state.gaps.push({ x: sectionEnd, w: gapWidth });
        currentX = sectionEnd + gapWidth;
      } else {
        currentX = sectionEnd;
      }
    }

    // Финишная платформа
    this.state.platforms.push({
      x: currentX, y: groundY, w: 400, h: 60,
      color: '#2d1810', isGround: true,
    });
    this.state.finishX = currentX + 200;

    // 2. Враги в центрах секций + стены + платформы
    currentX = 0;
    enemyWords.forEach((word, i) => {
      const sectionCenter = currentX + sectionWidth / 2;
      const patrolRange = 120;

      this.state.enemies.push({
        x: sectionCenter, y: groundY - 80, w: 50, h: 80,
        word, alive: true,
        patrolLeft: sectionCenter - patrolRange,
        patrolRight: sectionCenter + patrolRange,
        speed: 1.2 + Math.random() * 1.2,
        direction: 1, hitFlash: 0, deathAnim: 0,
        sectionIndex: i,
      });

      // Стены секции
      this.state.walls.push({
        x: currentX + 20, y: groundY - 180, w: 20, h: 180, color: '#555',
      });
      this.state.walls.push({
        x: currentX + sectionWidth - 40, y: groundY - 180, w: 20, h: 180, color: '#555',
      });

      // Платформы внутри секции
      this.state.platforms.push({
        x: currentX + 150, y: groundY - 150, w: 100, h: 20, color: '#4CAF50',
      });
      this.state.platforms.push({
        x: currentX + sectionWidth - 250, y: groundY - 250, w: 100, h: 20, color: '#4CAF50',
      });
      if (i % 2 === 0) {
        this.state.platforms.push({
          x: sectionCenter - 60, y: groundY - 200, w: 120, h: 20, color: '#4CAF50',
        });
      }

      currentX += sectionWidth + gapWidth;
    });

    // 3. Блоки-заклинания (3 штуки) разбросаны по уровню
    const blockPositions = [
      200,
      sectionWidth + gapWidth + sectionWidth / 2,
      (sectionWidth + gapWidth) * 4 + 200,
    ];
    blockPositions.forEach((x, i) => {
      this.state.blocks.push({
        x, y: groundY - 50, w: 70, h: 55,
        word: null, taken: false, thrown: false, hitEnemy: false,
        vx: 0, vy: 0, rotation: 0, onGround: true, id: i,
      });
    });

    // 4. Дополнительные платформы над пропастями
    for (let i = 0; i < numSections - 1; i++) {
      const gapX = (i + 1) * sectionWidth + i * gapWidth;
      if (i % 2 === 0) {
        this.state.platforms.push({
          x: gapX + gapWidth / 2 - 40, y: groundY - 100,
          w: 80, h: 20, color: '#FFD93D',
        });
      }
    }

    player.x = 100;
    player.y = groundY - 120;
    player.vx = 0;
    player.vy = 0;
    player.onGround = false;
    player.invulnerable = 0;

    console.log(`⚔️ v014: ${enemyWords.length} врагов, ${this.state.blocks.length} блоков, мир ${worldWidth}px`);
    console.log('Враги:', enemyWords.map(w => w.english));
    return true;
  },

  levenshtein(a, b) {
    const m = a.length, n = b.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++)
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
      }
    return dp[m][n];
  },

  findClosestWord(spoken) {
    const s = (spoken || '').toLowerCase().trim().replace(/[.,!?]/g, '');
    if (!s) return null;
    let best = null, bestDist = Infinity;
    for (const word of this.state.wordOptions) {
      const t = word.english.toLowerCase().trim().replace(/[.,!?]/g, '');
      const d = this.levenshtein(s, t);
      if (d < bestDist) { bestDist = d; best = word; }
    }
    if (bestDist <= 2) return best;
    return null;
  },

  update() {
    if (!this.state.running) return;

    if (player.invulnerable > 0) player.invulnerable -= 0.016;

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

      let landed = false;
      for (const plat of this.state.platforms) {
        if (block.x + block.w > plat.x && block.x < plat.x + plat.w &&
            block.y + block.h >= plat.y && block.y + block.h <= plat.y + plat.h + 10 &&
            block.vy > 0) {
          block.y = plat.y - block.h;
          block.vy = -block.vy * 0.3;
          block.vx *= 0.7;
          if (Math.abs(block.vy) < 1) landed = true;
          break;
        }
      }

      if (landed) {
        block.thrown = false;
        block.onGround = true;
        block.vx = 0;
        block.vy = 0;
        block.hitEnemy = false;
      }

      if (block.y > canvas.height + 100) {
        block.thrown = false;
        block.onGround = true;
        block.x = Math.max(50, Math.min(this.state.worldWidth - 70, block.x));
        block.y = this.state.groundY - block.h;
        block.vx = 0;
        block.vy = 0;
        block.hitEnemy = false;
      }

      if (block.x < 0 || block.x > this.state.worldWidth) {
        block.thrown = false;
        block.onGround = true;
        block.x = Math.max(50, Math.min(this.state.worldWidth - 70, block.x));
        block.y = this.state.groundY - block.h;
        block.vx = 0;
        block.vy = 0;
      }
    });

    this.state.particles = this.state.particles.filter(p => {
      p.x += p.vx; p.y += p.vy; p.vy += 0.3; p.life -= 0.02;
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

  checkHit(block, enemy) {
    this.stopSilenceTimer();
    const isCorrect = block.word && block.word.id === enemy.word.id;

    if (isCorrect) {
      enemy.alive = false;
      enemy.deathAnim = 0;
      this.state.score += 20;
      document.getElementById('score').textContent = this.state.score;
      this.spawnParticles(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, '#00ff88', 25);
      showFeedback('✓ Верно!', 'ok');
    } else {
      this.state.errors++;
      enemy.hitFlash = 1;
      showFeedback('✗ Неверно!', 'bad');
      if (this.state.errors >= 2 && !this.state.hintShown) {
        this.state.hintShown = true;
        setTimeout(() => {
          const alive = this.state.enemies.find(e => e.alive);
          if (alive) showFeedback(`💡 Подсказка: "${alive.word.english}"`, 'ok');
        }, 1000);
      }
    }

    // СЛУЧАЙНЫЙ ОТКОС БЛОКА
    block.word = null;
    block.thrown = false;
    block.onGround = false;
    block.hitEnemy = false;
    const angle = Math.random() * Math.PI * 2;
    const force = 4 + Math.random() * 4;
    block.vx = Math.cos(angle) * force;
    block.vy = -Math.abs(Math.sin(angle)) * force - 3;
    block.rotation = 0;
  },

  checkPlayerEnemyCollision() {
    if (player.invulnerable > 0) return;
    for (const enemy of this.state.enemies) {
      if (!enemy.alive) continue;
      if (this.aabb(player, enemy)) {
        this.state.lives--;
        document.getElementById('lives').textContent = this.state.lives;
        player.invulnerable = 2;
        player.vx = (player.x < enemy.x ? -8 : 8);
        player.vy = -6;
        showFeedback('💥 Урон! -1 ❤️', 'bad');
        this.spawnParticles(player.x + player.w / 2, player.y + player.h / 2, '#ff4444', 15);
        if (this.state.lives <= 0) this.gameOver();
        break;
      }
    }
  },

  checkPlayerFall() {
    if (player.y + player.h > this.state.groundY + 50) {
      this.state.lives--;
      document.getElementById('lives').textContent = this.state.lives;
      showFeedback('💥 Пропасть! -1 ❤️', 'bad');
      if (this.state.lives <= 0) {
        this.gameOver();
      } else {
        this.respawnPlayer();
      }
    }
  },

  respawnPlayer() {
    const sectionWidth = 900;
    const gapWidth = 150;
    const sectionIndex = Math.floor(player.x / (sectionWidth + gapWidth));
    const respawnX = Math.max(100, sectionIndex * (sectionWidth + gapWidth) + 100);
    player.x = respawnX;
    player.y = this.state.groundY - 120;
    player.vx = 0;
    player.vy = 0;
    player.invulnerable = 2;
  },

  gameOver() {
    this.state.running = false;
    this.state.gameOver = true;
    this.hideBubble();
    document.getElementById('finalScore').textContent = this.state.score;
    document.getElementById('winTitle').textContent = '💀 Игра окончена!';
    document.getElementById('winText').textContent = `Очки: ${this.state.score} | Ошибки: ${this.state.errors}`;
    document.getElementById('winScreen').style.display = 'flex';
  },

  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++)
      this.state.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() - 0.5) * 10 - 3,
        life: 1, color,
        size: Math.random() * 5 + 2,
      });
  },

  interactWithBlock(blockIndex) {
    const block = this.state.blocks[blockIndex];
    if (!block || block.taken || block.thrown) return;

    if (block.word) {
      this.state.playerHolding = block;
      block.taken = true;
      this.hideBubble();
      showFeedback('📦 Блок взят! ▲ — бросить', 'ok');
      return;
    }

    this.state.currentBlock = block;
    this.showBubble(block);
    speech.startMicSession(null);
    this.startSilenceTimer();
  },

  startSilenceTimer() {
    this.stopSilenceTimer();
    this.state.micSilenceTimer = setTimeout(() => {
      if (this.state.currentBlock) {
        speech.stopMicSession();
        this.hideBubble();
        this.state.currentBlock = null;
        showFeedback('⏱️ Время вышло. ▲ снова.', 'bad');
      }
    }, 8000);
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
    bubble.style.top = '10%';
    bubble.style.transform = 'translate(-50%, 0)';
    bubble.style.maxHeight = '70vh';
    bubble.style.overflowY = 'auto';
    bubble.style.padding = '16px 20px';

    document.getElementById('bubbleWord').textContent = '🔮 Заклинание';
    document.getElementById('bubbleWord').style.fontSize = '24px';
    document.getElementById('bubbleHint').textContent = 'Вспомните слово врага и произнесите по-английски';
    document.getElementById('bubbleHint').style.fontSize = '13px';
    document.getElementById('statusIcon').textContent = '🎤';
    document.getElementById('statusText').textContent = 'Говорите...';
    document.getElementById('statusRow').className = 'status-row';
    document.getElementById('bubbleInput').value = '';
    document.getElementById('bubbleInput').disabled = false;
    document.getElementById('bubbleCheckBtn').disabled = false;
    document.getElementById('bubbleStopBtn').style.display = 'inline-block';
    bubble.classList.add('show');
  },

  hideBubble() {
    const bubble = document.getElementById('speechBubble');
    if (bubble) {
      bubble.classList.remove('show');
      bubble.style.top = '';
      bubble.style.transform = '';
      bubble.style.maxHeight = '';
      bubble.style.overflowY = '';
      bubble.style.padding = '';
    }
  },

  closeBubble() { this.hideBubble(); },

  onWordRecognized(spokenWord) {
    if (!this.state.currentBlock) return;
    const block = this.state.currentBlock;
    let finalWord;

    if (typeof spokenWord === 'string') {
      const closest = this.findClosestWord(spokenWord);
      if (closest) {
        finalWord = closest;
        showFeedback(`✨ "${closest.english}" записано!`, 'ok');
      } else {
        finalWord = { id: 'custom-' + Date.now(), english: spokenWord, translation: spokenWord };
        showFeedback(`✨ "${spokenWord}" (не из списка)`, 'ok');
      }
    } else {
      finalWord = spokenWord;
      showFeedback(`✨ "${finalWord.english}" записано!`, 'ok');
    }

    block.word = finalWord;
    this.state.currentBlock = null;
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

  checkPlayerPlatforms() {
    player.onGround = false;
    for (const plat of this.state.platforms) {
      if (plat.x + plat.w < this.state.camera.x - 50 || plat.x > this.state.camera.x + canvas.width + 50) continue;
      if (player.vy >= 0 &&
          player.x + player.w > plat.x + 5 &&
          player.x < plat.x + plat.w - 5 &&
          player.y + player.h >= plat.y &&
          player.y + player.h <= plat.y + plat.h + player.vy + 2) {
        player.y = plat.y - player.h;
        player.vy = 0;
        player.onGround = true;
      }
    }
  },

  checkPlayerWalls() {
    for (const wall of this.state.walls) {
      if (this.aabb(player, wall)) {
        if (player.vx > 0) player.x = wall.x - player.w;
        else if (player.vx < 0) player.x = wall.x + wall.w;
        player.vx = 0;
      }
    }
  },

  render() {
    const cam = this.state.camera;
    const groundY = this.state.groundY;

    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, '#0f0c29');
    sky.addColorStop(0.5, '#302b63');
    sky.addColorStop(1, '#24243e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#f5f5dc';
    ctx.beginPath();
    ctx.arc(canvas.width - 120, 60, 35, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 20; i++) {
      const sx = (i * 137 + cam.x * 0.1) % canvas.width;
      const sy = (i * 97) % (canvas.height / 2);
      ctx.fillRect(sx, sy, 2, 2);
    }

    ctx.save();
    ctx.translate(-cam.x, 0);

    // Пропасти
    this.state.gaps.forEach(gap => {
      ctx.fillStyle = '#000';
      ctx.fillRect(gap.x, groundY, gap.w, canvas.height - groundY);
      ctx.fillStyle = '#ff4444';
      for (let x = gap.x; x < gap.x + gap.w; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x, groundY + 200);
        ctx.lineTo(x + 10, groundY + 180);
        ctx.lineTo(x + 20, groundY + 200);
        ctx.fill();
      }
    });

    // Платформы
    this.state.platforms.forEach(plat => {
      if (plat.x + plat.w < cam.x - 50 || plat.x > cam.x + canvas.width + 50) return;
      if (plat.isGround) {
        ctx.fillStyle = '#2d1810';
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        ctx.fillStyle = '#4a2c1a';
        ctx.fillRect(plat.x, plat.y, plat.w, 8);
        ctx.fillStyle = '#4CAF50';
        ctx.fillRect(plat.x, plat.y, plat.w, 4);
      } else {
        ctx.fillStyle = plat.color || '#4CAF50';
        ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
        ctx.fillStyle = 'rgba(0,0,0,0.2)';
        ctx.fillRect(plat.x, plat.y + plat.h - 4, plat.w, 4);
      }
    });

    // Стены
    this.state.walls.forEach(wall => {
      if (wall.x + wall.w < cam.x - 50 || wall.x > cam.x + canvas.width + 50) return;
      ctx.fillStyle = wall.color;
      ctx.fillRect(wall.x, wall.y, wall.w, wall.h);
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.fillRect(wall.x, wall.y, 4, wall.h);
      ctx.fillRect(wall.x + wall.w - 4, wall.y, 4, wall.h);
    });

    // Враги
    this.state.enemies.forEach(enemy => {
      if (enemy.x + enemy.w < cam.x - 50 || enemy.x > cam.x + canvas.width + 50) return;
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
      const eyeDir = enemy.direction > 0 ? 2 : 0;
      ctx.fillRect(enemy.x + 13 + eyeDir, enemy.y + 18, 4, 4);
      ctx.fillRect(enemy.x + 33 + eyeDir, enemy.y + 18, 4, 4);
      ctx.fillStyle = '#fff';
      for (let i = 0; i < 4; i++) ctx.fillRect(enemy.x + 12 + i * 8, enemy.y + 35, 5, 8);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px Arial';
      ctx.textAlign = 'center';
      const wt = enemy.word.translation.length > 14 ? enemy.word.translation.slice(0, 13) + '…' : enemy.word.translation;
      ctx.fillText(wt, enemy.x + enemy.w / 2, enemy.y - 12);
      ctx.fillStyle = '#FFD93D';
      ctx.font = 'bold 11px Arial';
      ctx.fillText(`#${enemy.sectionIndex + 1}`, enemy.x + enemy.w / 2, enemy.y - 25);
    });

    // Блоки
    this.state.blocks.forEach(block => {
      if (block.taken && !block.thrown) return;
      if (block.x + block.w < cam.x - 50 || block.x > cam.x + canvas.width + 50) return;
      ctx.save();
      ctx.translate(block.x + block.w / 2, block.y + block.h / 2);
      ctx.rotate(block.rotation);
      const grad = ctx.createLinearGradient(-block.w / 2, -block.h / 2, block.w / 2, block.h / 2);
      if (block.word) { grad.addColorStop(0, '#FFD93D'); grad.addColorStop(1, '#FFA500'); }
      else { grad.addColorStop(0, '#9E9E9E'); grad.addColorStop(1, '#616161'); }
      ctx.fillStyle = grad;
      ctx.fillRect(-block.w / 2, -block.h / 2, block.w, block.h);
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 2;
      ctx.strokeRect(-block.w / 2, -block.h / 2, block.w, block.h);
      ctx.fillStyle = '#000';
      ctx.font = 'bold 11px Arial';
      ctx.textAlign = 'center';
      if (block.word) {
        const txt = block.word.english.length > 8 ? block.word.english.slice(0, 7) + '…' : block.word.english;
        ctx.fillText(txt, 0, 4);
      } else { ctx.fillStyle = '#fff'; ctx.fillText('?', 0, 4); }
      ctx.restore();

      const dist = Math.hypot(player.x - block.x, player.y - block.y);
      if (dist < 90) {
        ctx.fillStyle = 'rgba(0,0,0,0.8)';
        ctx.font = 'bold 12px Arial';
        ctx.textAlign = 'center';
        if (!block.word && !block.taken && !block.thrown) ctx.fillText('▲ Записать', block.x + block.w / 2, block.y - 12);
        else if (block.word && !block.taken && !block.thrown) ctx.fillText('▲ Взять', block.x + block.w / 2, block.y - 12);
      }
    });

    // Блок в руках
    if (this.state.playerHolding) {
      const block = this.state.playerHolding;
      ctx.save();
      ctx.translate(player.x + player.w / 2 + player.facing * 30, player.y - 20);
      const grad = ctx.createLinearGradient(-block.w / 2, -block.h / 2, block.w / 2, block.h / 2);
      grad.addColorStop(0, '#FFD93D'); grad.addColorStop(1, '#FFA500');
      ctx.fillStyle = grad;
      ctx.fillRect(-block.w / 2, -block.h / 2, block.w, block.h);
      ctx.strokeStyle = '#333'; ctx.lineWidth = 2;
      ctx.strokeRect(-block.w / 2, -block.h / 2, block.w, block.h);
      ctx.fillStyle = '#000'; ctx.font = 'bold 11px Arial'; ctx.textAlign = 'center';
      const txt = block.word.english.length > 8 ? block.word.english.slice(0, 7) + '…' : block.word.english;
      ctx.fillText(txt, 0, 4);
      ctx.restore();
    }

    // Частицы
    this.state.particles.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;

    // Игрок
    if (player.invulnerable <= 0 || Math.floor(player.invulnerable * 10) % 2 === 0) {
      ctx.fillStyle = player.color;
      ctx.fillRect(player.x, player.y, player.w, player.h);
      ctx.fillStyle = '#FFD93D';
      ctx.beginPath();
      ctx.arc(player.x + player.w / 2, player.y - 10, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#000';
      const eo = player.facing > 0 ? 5 : -5;
      ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo - 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo + 5, player.y - 12, 3, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(player.x + player.w / 2 + eo, player.y - 5, 6, 0, Math.PI); ctx.stroke();
    }

    // Финишный флаг
    if (this.state.finishX) {
      ctx.fillStyle = '#FFD93D';
      ctx.fillRect(this.state.finishX, groundY - 150, 8, 150);
      ctx.fillStyle = '#ff4444';
      ctx.beginPath();
      ctx.moveTo(this.state.finishX + 8, groundY - 150);
      ctx.lineTo(this.state.finishX + 60, groundY - 130);
      ctx.lineTo(this.state.finishX + 8, groundY - 110);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      ctx.fillText('🏁', this.state.finishX + 4, groundY - 160);
    }

    ctx.restore();
    this.renderUI();
  },

  renderUI() {
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(10, 70, canvas.width - 20, 45);
    ctx.fillStyle = '#fff';
    ctx.font = '13px Arial';
    ctx.textAlign = 'left';
    let hint = '⚔️ ';
    if (this.state.playerHolding) hint += '▲ — бросить блок';
    else if (this.state.currentBlock) hint += 'Говорите слово...';
    else hint += '▲ у блока — записать/взять';
    ctx.fillText(hint, 20, 95);
    const alive = this.state.enemies.filter(e => e.alive).length;
    ctx.textAlign = 'center';
    ctx.fillText(`Врагов: ${alive}/${this.state.enemies.length}`, canvas.width / 2, 95);
    ctx.textAlign = 'right';
    ctx.fillText(`❤️ ${this.state.lives}`, canvas.width - 20, 95);
  },

  showVictory() {
    this.state.running = false;
    this.hideBubble();
    this.stopSilenceTimer();
    document.getElementById('finalScore').textContent = this.state.score;
    document.getElementById('winTitle').textContent = '🏆 Все враги побеждены!';
    document.getElementById('winText').textContent = `Очки: ${this.state.score} | Ошибки: ${this.state.errors} | Жизни: ${this.state.lives}`;
    saveProgress(state.classNum, state.quarter, state.sublevel, this.state.score, this.state.errors);
    document.getElementById('winScreen').style.display = 'flex';
  },

  aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  },

  reset() {
    Object.assign(this.state, {
      running: false, enemies: [], blocks: [], platforms: [], walls: [], gaps: [],
      particles: [], playerHolding: null, currentBlock: null, wordOptions: [],
      lives: 3, gameOver: false, victory: false,
    });
    this.stopSilenceTimer();
    this.hideBubble();
  }
};

window.EnemiesSublevel = EnemiesSublevel;
