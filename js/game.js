/**
 * Класс игры English Quest
 * Голосовое приключение по английскому языку
 * Поддержка: Vosk (офлайн) + текстовый ввод (fallback)
 */
class EnglishQuestGame {
    constructor() {
        this.currentClass = '2';
        this.currentQuarter = '1';
        this.currentObstacleIndex = 0;
        this.score = 0;
        this.obstacles = [];
        this.recognition = null;       // облачное распознавание (Chrome/Edge)
        this.voskRecognizer = null;    // офлайн Vosk
        this.useVosk = false;          // какой режим активен
        this.voskReady = false;        // модель Vosk загружена
        this.voskLoading = false;      // модель загружается
        this.isListening = false;
        this.totalAttempts = 0;
        this.correctAttempts = 0;
        this.startTime = null;

        this.initSpeechRecognition();
        this.setupEventListeners();
    }

    /**
     * Инициализация распознавания речи:
     * 1) Пробуем Vosk (офлайн, работает в РФ)
     * 2) Если Vosk недоступен — пробуем облачное распознавание
     * 3) Если и оно недоступно — только текстовый ввод
     */
    async initSpeechRecognition() {
        // --- Попытка 1: Vosk (офлайн) ---
        try {
            if (window.Vosk && typeof Vosk.createModel === 'function') {
                document.getElementById('speechText').textContent =
                    '⏳ Загружаю офлайн-модель Vosk (первый раз ~30 сек)...';
                const model = await Vosk.createModel('data/model/');
                this.voskRecognizer = model;
                this.voskReady = true;
                this.useVosk = true;
                console.log('✅ Vosk модель загружена (офлайн-режим)');
                document.getElementById('speechText').textContent =
                    '🎤 Готово! Нажмите микрофон и произнесите слово (офлайн).';
                return;
            }
        } catch (e) {
            console.warn('⚠️ Vosk недоступен:', e.message);
            this.voskReady = false;
        }

        // --- Попытка 2: облачное распознавание (Chrome/Edge) ---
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
                    'not-allowed': '❌ Нет доступа к микрофону (разрешите в настройках).',
                    'service-not-allowed': '❌ Сервис распознавания недоступен (блокировка/браузер).',
                    'no-speech': '🔇 Не услышал речь. Говорите громче, ближе к микрофону.',
                    'audio-capture': '🎙️ Микрофон не найден.',
                    'network': '🌐 Нет связи с сервером распознавания. Используйте текстовый ввод ниже.',
                    'aborted': '⏹️ Распознавание прервано.',
                    'language-not-supported': '❌ Язык en-US не поддерживается.'
                };
                const text = msg[event.error] || `Ошибка: ${event.error}.`;
                document.getElementById('speechText').textContent = text + ' → введите слово вручную.';
                console.warn('Speech error:', event.error);
            };

            this.recognition.onend = () => {
                this.stopListening();
            };
            console.log('✅ Облачное распознавание готово');
            document.getElementById('speechText').textContent =
                '🎤 Нажмите микрофон и произнесите слово.';
            return;
        }

        // --- Попытка 3: только текстовый ввод ---
        console.log('⚠️ Распознавание речи недоступно. Только текстовый ввод.');
        document.getElementById('speechText').textContent =
            '📝 Распознавание речи недоступно. Введите слово вручную.';
    }

    /**
     * Настройка обработчиков событий
     */
    setupEventListeners() {
        document.getElementById('startButton').addEventListener('click', () => this.startGame());
        document.getElementById('playAgainButton').addEventListener('click', () => location.reload());
        document.getElementById('micButton').addEventListener('click', () => this.toggleListening());
        document.getElementById('hintButton').addEventListener('click', () => this.showHint());
        document.getElementById('soundButton').addEventListener('click', () => this.speakCurrentWord());
        document.getElementById('classSelect').addEventListener('change', (e) => {
            this.currentClass = e.target.value;
        });

        // Текстовый ввод (работает всегда, без микрофона)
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
    }

    /**
     * Запуск игры
     */
    async startGame() {
        const loaded = await englishDB.loadFromFile('data/english_db.json');
        if (!loaded) {
            alert('Не удалось загрузить базу данных!');
            return;
        }

        document.getElementById('startScreen').style.display = 'none';
        this.currentQuarter = '1';
        this.currentObstacleIndex = 0;
        this.score = 0;
        this.totalAttempts = 0;
        this.correctAttempts = 0;
        this.startTime = Date.now();
        this.updateUI();
        this.createLevel();
    }

    /**
     * Создание уровня с препятствиями
     */
    createLevel() {
        document.querySelectorAll('.obstacle').forEach(el => el.remove());

        const words = englishDB.getWordsByQuarter(this.currentClass, this.currentQuarter);

        this.obstacles = [];
        const obstacleTypes = ['door', 'rock', 'bridge'];

        words.forEach((word, index) => {
            const obstacle = document.createElement('div');
            obstacle.className = 'obstacle';
            obstacle.style.left = `${200 + index * 150}px`;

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
                position: 200 + index * 150
            });
        });

        document.getElementById('totalObstacles').textContent = this.obstacles.length;
        this.moveCharacterTo(50);
    }

    /**
     * Переключение прослушивания
     */
    toggleListening() {
        if (this.isListening) {
            this.stopListening();
        } else {
            this.startListening();
        }
    }

    /**
     * Запуск прослушивания (Vosk или облако)
     */
    startListening() {
        // Если Vosk готов — используем его
        if (this.voskReady && this.voskRecognizer) {
            this.startVoskListening();
            return;
        }

        // Если Vosk ещё грузится — ждём
        if (this.voskLoading) {
            document.getElementById('speechText').textContent =
                '⏳ Модель ещё загружается, подождите...';
            return;
        }

        // Иначе — облачное распознавание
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

        // Если ничего нет — фокус на текстовое поле
        document.getElementById('speechText').textContent =
            '📝 Голос недоступен. Введите слово в поле ниже.';
        const ti = document.getElementById('textInput');
        if (ti) ti.focus();
    }

    /**
     * Запуск Vosk распознавания (офлайн)
     */
    async startVoskListening() {
        this.isListening = true;
        document.getElementById('micButton').classList.add('listening');
        document.getElementById('speechText').textContent = '🎧 Слушаю... (офлайн Vosk)';

        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    echoCancellation: true,
                    noiseSuppression: true,
                    sampleRate: 16000
                }
            });

            const audioContext = new (window.AudioContext || window.webkitAudioContext)({
                sampleRate: 16000
            });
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
                        document.getElementById('speechText').textContent =
                            `Вы сказали: "${spoken}"`;
                        this.checkAnswer(spoken);
                    }
                }
            };

            // Сохраняем ссылки для остановки
            this._voskStream = stream;
            this._voskAudioContext = audioContext;
            this._voskProcessor = processor;
            this._voskRecognizer = recognizer;

            console.log('🎤 Vosk распознавание запущено');
        } catch (error) {
            this.stopListening();
            document.getElementById('speechText').textContent =
                '❌ Ошибка микрофона: ' + error.message;
            console.error('Vosk error:', error);
        }
    }

    stopListening() {
        this.isListening = false;
        document.getElementById('micButton').classList.remove('listening');

        // Остановка облачного распознавания
        if (this.recognition) {
            try { this.recognition.stop(); } catch (e) { /* ignore */ }
        }

        // Остановка Vosk
        if (this._voskStream) {
            this._voskStream.getTracks().forEach(t => t.stop());
            this._voskStream = null;
        }
        if (this._voskAudioContext) {
            this._voskAudioContext.close();
            this._voskAudioContext = null;
        }
        this._voskProcessor = null;
        this._voskRecognizer = null;
    }

    /**
     * Проверка ответа (работает и для голоса, и для текста)
     */
    checkAnswer(spoken) {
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

    /**
     * Расчет схожести строк (расстояние Левенштейна)
     */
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
                const nextObstacle = this.obstacles[this.currentObstacleIndex];
                this.moveCharacterTo(nextObstacle.position - 100);
            }

            this.updateUI();
        }, 1000);
    }

    handleWrongAnswer() {
        this.showFeedback('✗ Попробуйте еще раз', 'error');
        document.getElementById('speechText').textContent = 'Неправильно. Попробуйте снова!';
    }

    showFeedback(text, type) {
        const feedback = document.getElementById('feedback');
        feedback.textContent = text;
        feedback.className = `feedback show ${type}`;

        setTimeout(() => {
            feedback.classList.remove('show');
        }, 1500);
    }

    moveCharacterTo(position) {
        const character = document.getElementById('character');
        character.style.left = `${position}px`;
    }

    showHint() {
        const currentObstacle = this.obstacles[this.currentObstacleIndex];
        if (!currentObstacle) return;

        const word = currentObstacle.word;
        document.getElementById('speechText').textContent =
            `💡 Подсказка: ${word.phrase}`;

        this.speakWord(word.english);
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
        this.updateUI();
        this.createLevel();
    }

    showWinScreen() {
        document.getElementById('winScreen').style.display = 'flex';
        document.getElementById('finalScore').textContent = this.score;

        const accuracy = this.totalAttempts > 0
            ? Math.round((this.correctAttempts / this.totalAttempts) * 100)
            : 0;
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
