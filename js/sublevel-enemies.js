/* ============================================================
   SUBLEVEL 1: ENEMIES WITH SPELLS
   Механика:
   - Арена с противником, патрулирующим зону
   - 3-4 блока-заклинания перед ареной
   - Подходим к блоку → микрофон → записываем слово
   - Берём блок → бросаем в противника (тап/пробел)
   - Совпадение перевода → враг умирает
   - 2 ошибки → подсказка
   ============================================================ */

const EnemiesSublevel = {
  // Состояние подуровня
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
  },

  // Инициализация подуровня
  init(classNum, quarter, layout) {
    const words = englishDB.getWordsByQuarter(classNum, quarter);
    if (words.length < 3) {
      alert('Нужно минимум 3 слова для этого подуровня!');
      return false;
    }

    // Берём 3-4 случайных слова
    const selected = [...words].sort(() => 0.5 - Math.random()).slice(0, 4);
    
    const groundY = canvas.height - 60;
    const worldWidth = layout.width || 4000;
    const arenaLeft = layout.arenaLeft || 800;
    const arenaRight = layout.arenaRight || 2000;
    
    this.state.running = true;
    this.state.score = 0;
    this.state.errors = 0;
    this.state.victory = false;
    this.state.playerHolding = null;
    this.state.currentBlock = null;
    this.state.hintShown = false;
    this.state.worldWidth = worldWidth;
    this.state.groundY = groundY;
    this.state.arenaLeft = arenaLeft;
    this.state.arenaRight = arenaRight;
    this.state.camera = { x: 0, y: 0 };
    this.state.particles = [];

    // Создаём противников (по одному на слово)
    this.state.enemies = selected.map((word, i) => {
      const x = arenaLeft + 100 + i * ((arenaRight - arenaLeft - 200) / Math.max(selected.length - 1, 1));
      return {
        x: x,
        y: groundY - 80,
        w: 50,
        h: 80,
        word: word,
        alive: true,
        patrolLeft: x - 80,
        patrolRight: x + 80,
        speed: 1.5 + Math.random() * 1,
        direction: 1,
        hitFlash: 0,
        deathAnim: 0,
      };
    });

    // Создаём блоки-заклинания перед ареной
    const blockStartX = Math.max(200, arenaLeft - 400);
    this.state.blocks = selected.map((word, i) => ({
      x: blockStartX + i * 120,
      y: groundY - 50,
      w: 60,
      h: 50,
      word: null,           // пусто изначально
      expectedWord: word,   // какое слово должно быть
      taken: false,
      thrown: false,
      vx: 0,
      vy: 0,
      rotation: 0,
      onGround: true,
      id: i,
    }));

    // Игрок стартует слева
    player.x = 100;
    player.y = groundY - 120;
    player.vx = 0;
    player.vy = 0;

    console.log(`⚔️ Подуровень 1: ${selected.length} врагов, арена ${arenaLeft}-${arenaRight}`);
    return true;
  },

  // Обновление логики
  update() {
    if (!this.state.running) return;

    // Обновляем противников
    this.state.enemies.forEach(enemy => {
      if (!enemy.alive) {
        if (enemy.deathAnim < 1) enemy.deathAnim += 0.05;
        return;
      }
      // Патрулирование
      enemy.x += enemy.speed * enemy.direction;
      if (enemy.x > enemy.patrolRight) {
        enemy.direction = -1;
      } else if (enemy.x < enemy.patrolLeft) {
        enemy.direction = 1;
      }
      if (enemy.hitFlash > 0) enemy.hitFlash -= 0.05;
    });

    // Обновляем брошенные блоки
    this.state.blocks.forEach(block => {
      if (!block.thrown) return;
      
      block.vy += 0.6; // гравитация
      block.x += block.vx;
      block.y += block.vy;
      block.rotation += block.vx * 0.1;

      // Проверка столкновения с противниками
      this.state.enemies.forEach(enemy => {
        if (!enemy.alive || block.hitEnemy) return;
        if (this.aabb(block, enemy)) {
          block.hitEnemy = true;
          this.checkHit(block, enemy);
        }
      });

      // Упал на землю
      if (block.y + block.h >= this.state.groundY) {
        block.y = this.state.groundY - block.h;
        block.vy = -block.vy * 0.3; // отскок
        block.vx *= 0.7;
        if (Math.abs(block.vy) < 1) {
          block.thrown = false;
          block.onGround = true;
          block.vx = 0;
          block.vy = 0;
        }
      }
    });

    // Обновляем частицы
    this.state.particles = this.state.particles.filter(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.3;
      p.life -= 0.02;
      return p.life > 0;
    });

    // Проверка победы
    if (this.state.enemies.every(e => !e.alive) && !this.state.victory) {
      this.state.victory = true;
      setTimeout(() => this.showVictory(), 1000);
    }

    // Камера следует за игроком
    const targetX = player.x - canvas.width / 3;
    this.state.camera.x += (targetX - this.state.camera.x) * 0.1;
    if (this.state.camera.x < 0) this.state.camera.x = 0;
    if (this.state.camera.x > this.state.worldWidth - canvas.width) {
      this.state.camera.x = this.state.worldWidth - canvas.width;
    }
  },

  // Проверка попадания блока в врага
  checkHit(block, enemy) {
    const blockWord = block.word.english.toLowerCase().trim();
    const enemyWord = enemy.word.translation.toLowerCase().trim();
    
    // Проверяем совпадение перевода
    const isCorrect = 
      blockWord === enemy.word.english.toLowerCase().trim() &&
      enemyWord === block.word.translation.toLowerCase().trim();
    
    if (isCorrect) {
      // Правильно! Враг умирает
      enemy.alive = false;
      enemy.deathAnim = 0;
      this.state.score += 20;
      document.getElementById('score').textContent = this.state.score;
      this.spawnParticles(enemy.x + enemy.w/2, enemy.y + enemy.h/2, '#00ff88', 20);
      showFeedback('✓ Верно!', 'ok');
      
      // Освобождаем блок
      block.thrown = false;
      block.onGround = true;
    } else {
      // Неправильно! Блок отскакивает
      this.state.errors++;
      block.vx = -block.vx * 0.8;
      block.vy = -5;
      enemy.hitFlash = 1;
      showFeedback('✗ Неверно!', 'bad');
      
      // Подсказка после 2 ошибок
      if (this.state.errors >= 2 && !this.state.hintShown) {
        this.state.hintShown = true;
        setTimeout(() => {
          const hint = enemy.word.english;
          showFeedback(`💡 Подсказка: "${hint}"`, 'ok');
        }, 1000);
      }
    }
  },

  // Создание частиц
  spawnParticles(x, y, color, count) {
    for (let i = 0; i < count; i++) {
      this.state.particles.push({
        x: x,
        y: y,
        vx: (Math.random() - 0.5) * 8,
        vy: (Math.random() - 0.5) * 8 - 3,
        life: 1,
        color: color,
        size: Math.random() * 4 + 2,
      });
    }
  },

  // Взаимодействие с блоком (подход + E/тап)
  interactWithBlock(blockIndex) {
    const block = this.state.blocks[blockIndex];
    if (!block || block.taken || block.thrown) return;
    
    // Если блок уже со словом — берём его
    if (block.word) {
      this.state.playerHolding = block;
      block.taken = true;
      showFeedback('📦 Блок взят! Бросьте в врага (▲)', 'ok');
      return;
    }
    
    // Если блок пустой — запускаем микрофон
    this.state.currentBlock = block;
    speech.startMicSession(block.expectedWord);
  },

  // После успешного распознавания речи
  onWordRecognized(word) {
    if (!this.state.currentBlock) return;
    const block = this.state.currentBlock;
    block.word = word;
    this.state.currentBlock = null;
    showFeedback(`✨ Заклинание "${word.english}" записано!`, 'ok');
  },

  // Бросок блока
  throwBlock() {
    if (!this.state.playerHolding) return;
    const block = this.state.playerHolding;
    block.taken = false;
    block.thrown = true;
    block.onGround = false;
    block.hitEnemy = false;
    
    // Бросок в направлении взгляда игрока
    block.vx = player.facing * 10;
    block.vy = -8;
    
    this.state.playerHolding = null;
  },

  // Отрисовка
  render() {
    const ctx = window.ctx;
    const cam = this.state.camera;
    const groundY = this.state.groundY;

    // Фон
    const sky = ctx.createLinearGradient(0, 0, 0, canvas.height);
    sky.addColorStop(0, '#1a1a2e');
    sky.addColorStop(1, '#16213e');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Луна
    ctx.fillStyle = '#f5f5dc';
    ctx.beginPath();
    ctx.arc(canvas.width - 100, 80, 40, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(-cam.x, 0);

    // Земля
    ctx.fillStyle = '#2d1810';
    ctx.fillRect(0, groundY, this.state.worldWidth, canvas.height - groundY);
    ctx.fillStyle = '#4a2c1a';
    ctx.fillRect(0, groundY, this.state.worldWidth, 10);

    // Арена (ограниченная зона)
    ctx.fillStyle = 'rgba(255, 0, 0, 0.1)';
    ctx.fillRect(this.state.arenaLeft, groundY - 200, this.state.arenaRight - this.state.arenaLeft, 200);
    ctx.strokeStyle = '#ff4444';
    ctx.lineWidth = 2;
    ctx.setLineDash([10, 5]);
    ctx.strokeRect(this.state.arenaLeft, groundY - 200, this.state.arenaRight - this.state.arenaLeft, 200);
    ctx.setLineDash([]);

    // Надпись "АРЕНА"
    ctx.fillStyle = '#ff4444';
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('⚔️ АРЕНА ⚔️', (this.state.arenaLeft + this.state.arenaRight) / 2, groundY - 210);

    // Противники
    this.state.enemies.forEach(enemy => {
      if (!enemy.alive) {
        // Анимация смерти
        ctx.globalAlpha = 1 - enemy.deathAnim;
        ctx.fillStyle = '#666';
        ctx.fillRect(enemy.x, enemy.y + enemy.deathAnim * 50, enemy.w, enemy.h * (1 - enemy.deathAnim));
        ctx.globalAlpha = 1;
        return;
      }

      // Тело врага
      ctx.fillStyle = enemy.hitFlash > 0 ? '#ff6666' : '#8b0000';
      ctx.fillRect(enemy.x, enemy.y, enemy.w, enemy.h);
      
      // Глаза
      ctx.fillStyle = '#fff';
      ctx.fillRect(enemy.x + 10, enemy.y + 15, 10, 10);
      ctx.fillRect(enemy.x + 30, enemy.y + 15, 10, 10);
      ctx.fillStyle = '#000';
      ctx.fillRect(enemy.x + 13, enemy.y + 18, 4, 4);
      ctx.fillRect(enemy.x + 33, enemy.y + 18, 4, 4);

      // Русское слово над врагом
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      const wordText = enemy.word.translation.length > 12 
        ? enemy.word.translation.slice(0, 11) + '…' 
        : enemy.word.translation;
      ctx.fillText(wordText, enemy.x + enemy.w / 2, enemy.y - 10);
    });

    // Блоки-заклинания
    this.state.blocks.forEach(block => {
      if (block.taken && !block.thrown) return; // в руках игрока
      
      ctx.save();
      ctx.translate(block.x + block.w / 2, block.y + block.h / 2);
      ctx.rotate(block.rotation);
      
      // Тело блока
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
      
      // Рамка
      ctx.strokeStyle = '#333';
      ctx.lineWidth = 2;
      ctx.strokeRect(-block.w/2, -block.h/2, block.w, block.h);
      
      // Текст на блоке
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

      // Подсказка "Нажмите E" рядом с блоком
      if (!block.word && !block.taken) {
        const dist = Math.hypot(player.x - block.x, player.y - block.y);
        if (dist < 80) {
          ctx.fillStyle = 'rgba(0,0,0,0.7)';
          ctx.font = '12px Arial';
          ctx.textAlign = 'center';
          ctx.fillText('Нажмите E', block.x + block.w/2, block.y - 10);
        }
      }
    });

    // Блок в руках игрока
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

    // Частицы
    this.state.particles.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
    });
    ctx.globalAlpha = 1;

    // Игрок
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

    // UI подсказки поверх canvas
    this.renderUI();
  },

  // UI подсказки
  renderUI() {
    const ctx = window.ctx;
    
    // Инструкции вверху
    ctx.fillStyle = 'rgba(0,0,0,0.7)';
    ctx.fillRect(10, 70, canvas.width - 20, 50);
    ctx.fillStyle = '#fff';
    ctx.font = '14px Arial';
    ctx.textAlign = 'left';
    
    let hint = '⚔️ ПОДУРОВЕНЬ 1: ';
    if (this.state.playerHolding) {
      hint += 'Нажмите ▲ чтобы бросить блок в врага';
    } else if (this.state.currentBlock) {
      hint += 'Произнесите заклинание (английское слово)';
    } else {
      hint += 'Подойдите к серому блоку и нажмите E';
    }
    ctx.fillText(hint, 20, 100);

    // Счётчик врагов
    const alive = this.state.enemies.filter(e => e.alive).length;
    ctx.textAlign = 'right';
    ctx.fillText(`Врагов осталось: ${alive}/${this.state.enemies.length}`, canvas.width - 20, 100);
  },

  // Показ победы
  showVictory() {
    this.state.running = false;
    document.getElementById('finalScore').textContent = this.state.score;
    document.getElementById('winTitle').textContent = '🏆 Все враги побеждены!';
    document.getElementById('winText').textContent = `Очки: ${this.state.score} | Ошибки: ${this.state.errors}`;
    document.getElementById('winScreen').style.display = 'flex';
  },

  // Вспомогательная функция AABB
  aabb(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  },

  // Сброс состояния
  reset() {
    this.state.running = false;
    this.state.enemies = [];
    this.state.blocks = [];
    this.state.particles = [];
    this.state.playerHolding = null;
    this.state.currentBlock = null;
  }
};

// Интеграция с основным кодом
// Переопределяем updatePlayer для подуровня 1
const originalUpdatePlayer = window.updatePlayer;
const originalRender = window.render;

// Хук в основной цикл
const originalLoop = window.loop;

// Экспорт для использования в mobile-platformer.js
window.EnemiesSublevel = EnemiesSublevel;
