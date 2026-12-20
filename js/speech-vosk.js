/**
 * VoskSpeechRecognizer - офлайн распознавание речи через Vosk
 * Работает без интернета и без блокировок
 */
class VoskSpeechRecognizer {
    constructor() {
        this.model = null;
        this.recognizer = null;
        this.isReady = false;
        this.onResult = null;
        this.onError = null;
    }

    /**
     * Загрузить модель и инициализировать Vosk
     */
    async init(modelPath = 'data/model/') {
        try {
            // Динамически загружаем Vosk из CDN
            if (!window.Vosk) {
                await this.loadScript('https://cdn.jsdelivr.net/npm/vosk-browser@0.0.18/dist/vosk.js');
            }

            // Загружаем модель
            const modelData = await Vosk.createModel(modelPath);
            this.model = modelData;
            
            this.isReady = true;
            console.log('✅ Vosk модель загружена');
            return true;
        } catch (error) {
            console.error('❌ Ошибка загрузки Vosk:', error);
            this.isReady = false;
            return false;
        }
    }

    /**
     * Загрузить скрипт
     */
    loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    /**
     * Начать распознавание
     */
    async start(onResult, onError) {
        if (!this.isReady) {
            onError('Модель не загружена. Подождите...');
            return;
        }

        this.onResult = onResult;
        this.onError = onError;

        try {
            // Запрашиваем доступ к микрофону
            const stream = await navigator.mediaDevices.getUserMedia({ 
                audio: { 
                    echoCancellation: true, 
                    noiseSuppression: true,
                    sampleRate: 16000 
                } 
            });

            // Создаём распознаватель
            this.recognizer = new this.model.KaldiRecognizer(16000);
            
            // Обрабатываем аудио
            const audioContext = new AudioContext({ sampleRate: 16000 });
            const source = audioContext.createMediaStreamSource(stream);
            const processor = audioContext.createScriptProcessor(4096, 1, 1);
            
            source.connect(processor);
            processor.connect(audioContext.destination);
            
            processor.onaudioprocess = (e) => {
                const inputData = e.inputBuffer.getChannelData(0);
                const float32Array = new Float32Array(inputData);
                const uint8Array = new Uint8Array(float32Array.buffer);
                
                if (this.recognizer.acceptWaveform(uint8Array)) {
                    const result = this.recognizer.result();
                    if (result.text) {
                        this.onResult(result.text);
                    }
                }
            };

            this.stream = stream;
            this.audioContext = audioContext;
            this.processor = processor;
            
            console.log('🎤 Vosk распознавание запущено');
        } catch (error) {
            onError('Ошибка доступа к микрофону: ' + error.message);
        }
    }

    /**
     * Остановить распознавание
     */
    stop() {
        if (this.stream) {
            this.stream.getTracks().forEach(track => track.stop());
        }
        if (this.audioContext) {
            this.audioContext.close();
        }
        console.log('⏹️ Vosk распознавание остановлено');
    }
}

// Глобальный экземпляр
const voskRecognizer = new VoskSpeechRecognizer();