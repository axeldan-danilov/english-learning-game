/**
 * Класс игры English Quest (Mobile Platformer Edition)
 * Голосовое приключение по английскому языку с физической коллизией.
 * Поддержка: Vosk (офлайн) + текстовый ввод (fallback)
 */
class EnglishQuestGame {
    constructor() {
        this.currentClass = '2';
        this.currentQuarter = '1';
        this.currentObstacleIndex = 0;
        this.score = 0;
        this.obstacles = [];
        
        this.recognition = null;
        this.voskRecognizer = null;
        this.useVosk = false;
        this.voskReady = false;
        this.voskLoading = false;
        this.isListening = false;
        
        this.totalAttempts = 0;
        this.correctAttempts = 0;
        this.startTime = null;
        
        // Физика персонажа
        this.playerX = 50;
        this.playerY = 0; // Для анимации прыжка
        this.isJumping = false;
        
        this.initSpeechRecognition();
        this.setupEventListeners();
    }

    async initSpeechRecognition() {
        // --- Попытка 1: Vosk (офлайн) ---
        try {
            if (window.Vosk && typeof Vosk.createModel === 'function') {
                document.getElementById('speechText').textContent = '⏳ Загружаю офлайн-модель Vosk...';
                const model = await Vosk.createModel('data/model/');
                this.voskRecognizer = model;
                this.voskReady = true;
                this.useVosk = true;
                console.log('✅ Vosk модель загружена (офлайн-режим)');
                document.getElementById('speechText').textContent = '🎤 Готово! Нажмите микрофон.';
                return;
            }
        } catch (e) {
            console.warn('⚠️ Vosk недоступен:', e.message);
            this.voskReady = false;
        }

        // --- Попытка 2: облачное распознавание ---
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRecognition) {
            this.recognition = new SpeechRecognition();
            this.recognition.lang = 'en-US';
            this.recognition.continuous = false;
            this.recognition.interimResults = false;

            this.recognition.onresult = (event) => {
                const spoken = event.results[0][0].transcript.toLowerCase().trim();
                document.getElementById('speechText').textContent = `Вы сказали: "${spoken}"`;
                this.checkAnswer(spoken);
            };

            this.recognition.onerror = (event) => {
                this.stopListening();
                const msg = {
                    'not-allowed': '❌ Нет доступа к микрофону.',
                    'no-speech': '🔇 Не услышал речь. Попробуйте еще раз.',
                    'network': '🌐 Нет связи. Используйте текстовый ввод.'
                };
                const text = msg[event.error] || `Ошибка: ${event.error}`;
                document.getElementById('speechText').textContent = text;
            };

            this.recognition.onend = () => {
                this.stopListening();
            };
            console.log('✅ Облачное распознавание готово');
            document.getElementById('speechText').textContent = '🎤 Нажмите микрофон.';
            return;
        }

        // --- Попытка 3: только текстовый ввод ---
        document.getElementById('speechText').textContent = '📝 Голос недоступен. Введите слово вручную.';
    }

    setupEventListeners() {
        document.getElementById('startButton').addEventListener('click', () => this.startGame());
        document.getElementById('playAgainButton').addEventListener('click', () => location.reload());
        document.getElementById('micButton').addEventListener('click', () => this.toggleListening());
        document.getElementById('hintButton').addEventListener('click', () => this.showHint());
        document.getElementById('soundButton').addEventListener('click', () => this.speakCurrentWord());
        document.getElementById('classSelect').addEventListener('change', (e) => {
            this.currentClass = e.target.value;
        });
        document.getElementById('quarterSelect').addEventListener('change', (e) => {
            this.currentQuarter = e.target.value;
        });

        // Текстовый ввод
        const ti = document.getElementById('textInput');
        const tb = document.getElementById('checkTextBtn');
        if (ti && tb) {
            tb.addEventListener('click', () => {
                const val = ti.value.toLowerCase().trim();
                if (val) {
                    this.checkAnswer(val);
                    ti.value = '';
                }
            });
            ti.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') tb.click();
            });
        }

        // Мобильные кнопки управления
        const btnLeft = document.getElementById('btnLeft');
        const btnRight = document.getElementById('btnRight');
        const btnJump = document.getElementById('btnJump');
        
        if (btnLeft) btnLeft.addEventListener('click', () => this.movePlayer(-30));
        if (btnRight) btnRight.addEventListener('click', () => this.movePlayer(30));
        if (btnJump) btnJump.addEventListener('click', () => this.jumpPlayer());

        // Клавиатура (для тестов на ПК)
        document.addEventListener('keydown', (e) => {
            if (e.key === 'ArrowLeft') this.movePlayer(-30);
            if (e.key === 'ArrowRight') this.movePlayer(30);
            if (e.key === ' ' || e.key === 'ArrowUp') this.jumpPlayer();
        });
    }

    async startGame() {
        const loaded = await englishDB.loadFromFile('data/english_db.json');
        if (!loaded) {
            alert('Не удалось загрузить базу данных!');
            return;
        }
        document.getElementById('startScreen').style.display = 'none';
        this.currentObstacleIndex = 0;
        this.score = 0;
        this.totalAttempts = 0;
        this.correctAttempts = 0;
        this.playerX = 50;
        this.startTime = Date.now();
        this.updateUI();
        this.createLevel();
    }

    createLevel() {
        document.querySelectorAll('.obstacle').forEach(el => el.remove());
        const words = englishDB.getWordsByQuarter(this.currentClass, this.currentQuarter);
        this.obstacles = [];
        const obstacleTypes = ['door', 'rock', 'bridge'];
        
        words.forEach((word, index) => {
            const obstacle = document.createElement('div');
            obstacle.className = 'obstacle';
            obstacle.id = `obstacle-${index}`;
            const posX = 150 + index * 180;
            obstacle.style.left = `${posX}px`;
            
            const type = obstacleTypes[index % obstacleTypes.length];
            obstacle.innerHTML = `<div class="${type}"><div class="door-handle"></div></div>`;
            
            const bubble = document.createElement('div');
            bubble.className = 'word-bubble';
            bubble.textContent = word.translation;
            obstacle.appendChild(bubble);
            
            document.querySelector('.game-container').appendChild(obstacle);
            
            this.obstacles.push({
                element: obstacle,
                word: word,
                cleared: false,
                position: posX
            });
        });
        
        document.getElementById('totalObstacles').textContent = this.obstacles.length;
        this.updateCharacterVisual();
        this.highlightCurrentObstacle();
    }

    movePlayer(delta) {
        if (this.obstacles.length === 0) return;
        
        const currentObs = this.obstacles[this.currentObstacleIndex];
        if (!currentObs) return;

        // КОЛЛИЗИЯ: Не даем игроку пройти дальше текущего препятствия
        // 60 - ширина персонажа, 20 - небольшой отступ
        const maxAllowedX = currentObs.position - 70; 
        
        let newX = this.playerX + delta;
        
        // Ограничение слева
        if (newX < 0) newX = 0;
        // Ограничение справа (стена из текущего препятствия)
        if (newX > maxAllowedX) newX = maxAllowedX;

        this.playerX = newX;
        this.updateCharacterVisual();
    }

    jumpPlayer() {
        if (this.isJumping) return;
        this.isJumping = true;
        const character = document.getElementById('character');
        character.classList.add('jumping');
        setTimeout(() => {
            character.classList.remove('jumping');
            this.isJumping = false;
        }, 500);
    }

    updateCharacterVisual() {
        const character = document.getElementById('character');
        if (character) {
            character.style.left = `${this.playerX}px`;
        }
    }

    highlightCurrentObstacle() {
        // Снимаем выделение со всех
        this.obstacles.forEach(obs => {
            obs.element.style.transform = 'scale(1)';
            obs.element.style.filter = 'brightness(1)';
        });
        // Выделяем текущий
        const current = this.obstacles[this.currentObstacleIndex];
        if (current) {
            current.element.style.transform = 'scale(1.1)';
            current.element.style.filter = 'brightness(1.2) drop-shadow(0 0 10px gold)';
            current.element.style.transition = 'all 0.3s ease';
        }
    }

    toggleListening() {
        if (this.isListening) {
            this.stopListening();
        } else {
            this.startListening();
        }
    }

    startListening() {
        if (this.voskReady && this.voskRecognizer) {
            this.startVoskListening();
            return;
        }
        if (this.recognition) {
            this.isListening = true;
            document.getElementById('micButton').classList.add('listening');
            document.getElementById('speechText').textContent = '🎧 Слушаю...';
            try {
                this.recognition.start();
            } catch (e) {
                console.error('Ошибка запуска распознавания:', e);
            }
            return;
        }
        document.getElementById('textInput').focus();
    }

    async startVoskListening() {
        this.isListening = true;
        document.getElementById('micButton').classList.add('listening');
        document.getElementById('speechText').textContent = '🎧 Слушаю... (офлайн)';
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 16000 }
            });
            const audioContext = new (window.AudioContext || window.webkitAudioContext)({ sampleRate: 16000 });
            const source = audioContext.createMediaStreamSource(stream);
            const processor = audioContext.createScriptProcessor(4096, 1, 1);
            const recognizer = new this.voskRecognizer.KaldiRecognizer(16000);
            
            source.connect(processor);
            processor.connect(audioContext.destination);
            
            processor.onaudioprocess = (e) => {
                if (!this.isListening) return;
                const inputData = e.inputBuffer.getChannelData(0);
                const float32Array = new Float32Array(inputData);
                const uint8Array = new Uint8Array(float32Array.buffer);
                if (recognizer.acceptWaveform(uint8Array)) {
                    const result = recognizer.result();
                    if (result && result.text && result.text.trim()) {
                        const spoken = result.text.trim().toLowerCase();
                        document.getElementById('speechText').textContent = `Вы сказали: "${spoken}"`;
                        this.checkAnswer(spoken);
                    }
                }
            };
            
            this._voskStream = stream;
            this._voskAudioContext = audioContext;
            this._voskProcessor = processor;
        } catch (error) {
            this.stopListening();
            document.getElementById('speechText').textContent = '❌ Ошибка микрофона: ' + error.message;
        }
    }

    stopListening() {
        this.isListening = false;
        document.getElementById('micButton').classList.remove('listening');
        if (this.recognition) {
            try { this.recognition.stop(); } catch (e) {}
        }
        if (this._voskStream) {
            this._voskStream.getTracks().forEach(t => t.stop());
            this._voskStream = null;
        }
        if (this._voskAudioContext) {
            this._voskAudioContext.close();
            this._voskAudioContext = null;
        }
        this._voskProcessor = null;
    }

    checkAnswer(spoken) {
        // СТРОГАЯ ПРОВЕРКА: берем только текущее активное препятствие
        const currentObstacle = this.obstacles[this.currentObstacleIndex];
        if (!currentObstacle || currentObstacle.cleared) return;

        this.totalAttempts++;
        const correctWord = currentObstacle.word.english.toLowerCase();
        const spokenNormalized = spoken.replace(/[.,!?]/g, '').trim();
        const correctNormalized = correctWord.replace(/[.,!?]/g, '').trim();

        if (spokenNormalized === correctNormalized || 
            spokenNormalized.includes(correctNormalized) || 
            this.calculateSimilarity(spokenNormalized, correctNormalized) > 0.8) {
            this.handleCorrectAnswer();
        } else {
            this.handleWrongAnswer();
        }
    }

    calculateSimilarity(str1, str2) {
        const longer = str1.length > str2.length ? str1 : str2;
        const shorter = str1.length > str2.length ? str2 : str1;
        if (longer.length === 0) return 1.0;
        const costs = [];
        for (let i = 0; i <= longer.length; i++) {
            let lastValue = i;
            for (let j = 0; j <= shorter.length; j++) {
                if (i === 0) {
                    costs[j] = j;
                } else if (j > 0) {
                    let newValue = costs[j - 1];
                    if (longer.charAt(i - 1) !== shorter.charAt(j - 1)) {
                        newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
                    }
                    costs[j - 1] = lastValue;
                    lastValue = newValue;
                }
            }
            if (i > 0) costs[shorter.length] = lastValue;
        }
        return (longer.length - costs[shorter.length]) / longer.length;
    }

    handleCorrectAnswer() {
        const currentObstacle = this.obstacles[this.currentObstacleIndex];
        this.showFeedback('✓ Правильно!', 'success');
        this.correctAttempts++;
        this.score += 10;
        currentObstacle.cleared = true;
        currentObstacle.element.classList.add('disappeared');
        
        setTimeout(() => {
            this.currentObstacleIndex++;
            if (this.currentObstacleIndex >= this.obstacles.length) {
                this.showFeedback('🎉 Уровень пройден!', 'success');
                setTimeout(() => this.nextLevel(), 2000);
            } else {
                // Перемещаем персонажа к следующему препятствию
                const nextObs = this.obstacles[this.currentObstacleIndex];
                this.playerX = nextObs.position - 70;
                this.updateCharacterVisual();
                this.highlightCurrentObstacle();
            }
            this.updateUI();
        }, 1000);
    }

    handleWrongAnswer() {
        this.showFeedback('✗ Попробуйте еще раз', 'error');
        document.getElementById('speechText').textContent = 'Неправильно. Послушайте подсказку 🔊';
    }

    showFeedback(text, type) {
        const feedback = document.getElementById('feedback');
        feedback.textContent = text;
        feedback.className = `feedback show ${type}`;
        setTimeout(() => {
            feedback.classList.remove('show');
        }, 1500);
    }

    showHint() {
        const currentObstacle = this.obstacles[this.currentObstacleIndex];
        if (!currentObstacle) return;
        document.getElementById('speechText').textContent = `💡 Подсказка: ${currentObstacle.word.phrase}`;
        this.speakWord(currentObstacle.word.english);
    }

    speakCurrentWord() {
        const currentObstacle = this.obstacles[this.currentObstacleIndex];
        if (!currentObstacle) return;
        this.speakWord(currentObstacle.word.english);
    }

    speakWord(text) {
        if ('speechSynthesis' in window) {
            speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.lang = 'en-US';
            utterance.rate = 0.8;
            speechSynthesis.speak(utterance);
        }
    }

    nextLevel() {
        let quarter = parseInt(this.currentQuarter);
        quarter++;
        if (quarter > 4) {
            quarter = 1;
            let classNum = parseInt(this.currentClass);
            classNum++;
            if (classNum > 11) {
                this.showWinScreen();
                return;
            }
            this.currentClass = classNum.toString();
        }
        this.currentQuarter = quarter.toString();
        this.currentObstacleIndex = 0;
        this.playerX = 50;
        this.updateUI();
        this.createLevel();
    }

    showWinScreen() {
        document.getElementById('winScreen').style.display = 'flex';
        document.getElementById('finalScore').textContent = this.score;
        const accuracy = this.totalAttempts > 0 ? Math.round((this.correctAttempts / this.totalAttempts) * 100) : 0;
        document.getElementById('finalAccuracy').textContent = `${accuracy}%`;
    }

    updateUI() {
        document.getElementById('score').textContent = this.score;
        document.getElementById('currentClass').textContent = this.currentClass;
        document.getElementById('currentQuarter').textContent = this.currentQuarter;
        document.getElementById('obstacleNum').textContent = this.currentObstacleIndex + 1;
        const classInfo = englishDB.getClassInfo(this.currentClass);
        if (classInfo) {
            document.getElementById('levelName').textContent = classInfo.level;
        }
    }
}

// Запуск игры после загрузки страницы
window.addEventListener('DOMContentLoaded', () => {
    window.game = new EnglishQuestGame();
});
