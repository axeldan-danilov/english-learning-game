/**
 * Класс для работы с базой данных английских слов и картами
 * Охватывает программу 2-11 классов по федеральной программе
 */
class EnglishLearningDB {
    constructor() {
        this.data = null;
        this.maps = null;
        this.initialized = false;
    }

    /**
     * Инициализация базы данных из JSON
     */
    async init(jsonData) {
        try {
            if (typeof jsonData === 'string') {
                this.data = JSON.parse(jsonData);
            } else {
                this.data = jsonData;
            }
            this.initialized = true;
            console.log('✅ База данных загружена:', this.data.metadata);
            return true;
        } catch (error) {
            console.error('❌ Ошибка загрузки БД:', error);
            return false;
        }
    }

    /**
     * Загрузка БД из файла
     */
    async loadFromFile(path = 'data/english_db.json') {
        try {
            const response = await fetch(path);
            const data = await response.json();
            return this.init(data);
        } catch (error) {
            console.error('❌ Ошибка загрузки файла:', error);
            return false;
        }
    }

    /**
     * Загрузка карт из файла
     */
    async loadMapsFromFile(path = 'data/maps.json') {
        try {
            const response = await fetch(path);
            this.maps = await response.json();
            console.log('✅ Карты загружены:', Object.keys(this.maps).length, 'классов');
            return true;
        } catch (error) {
            console.error('❌ Ошибка загрузки карт:', error);
            return false;
        }
    }

    /**
     * Получить карту для класса/четверти/подуровня
     */
    getMap(classNum, quarter, sublevelId = 0) {
        if (!this.maps) return null;
        
        const classMap = this.maps[classNum];
        if (!classMap) return null;
        
        const quarterMap = classMap.quarters[quarter];
        if (!quarterMap) return null;
        
        const sublevel = quarterMap.sublevels.find(s => s.id === sublevelId);
        if (!sublevel) return null;
        
        return {
            theme: classMap.theme,
            themeConfig: classMap.themes[classMap.theme],
            layout: sublevel.layout
        };
    }

    /**
     * Получить список всех классов
     */
    getClasses() {
        if (!this.initialized) return [];
        return Object.keys(this.data.classes).map(classNum => ({
            classNumber: classNum,
            className: this.data.classes[classNum].className,
            level: this.data.classes[classNum].level
        }));
    }

    /**
     * Получить информацию о классе
     */
    getClassInfo(classNumber) {
        if (!this.initialized) return null;
        const classData = this.data.classes[classNumber];
        if (!classData) return null;
        
        return {
            classNumber,
            className: classData.className,
            level: classData.level,
            quarters: Object.keys(classData.quarters).length
        };
    }

    /**
     * Получить информацию о четверти
     */
    getQuarterInfo(classNumber, quarterNumber) {
        if (!this.initialized) return null;
        const quarterData = this.data.classes[classNumber]?.quarters[quarterNumber];
        if (!quarterData) return null;

        return {
            quarterName: quarterData.quarterName,
            period: quarterData.period,
            theme: quarterData.theme,
            wordCount: quarterData.words.length
        };
    }

    /**
     * Получить все слова из четверти
     */
    getWordsByQuarter(classNumber, quarterNumber) {
        if (!this.initialized) return [];
        const quarterData = this.data.classes[classNumber]?.quarters[quarterNumber];
        if (!quarterData) return [];
        return quarterData.words;
    }

    /**
     * Получить слово по ID
     */
    getWordById(wordId) {
        if (!this.initialized) return null;
        
        for (const classNum in this.data.classes) {
            const classData = this.data.classes[classNum];
            for (const quarterNum in classData.quarters) {
                const quarterData = classData.quarters[quarterNum];
                const word = quarterData.words.find(w => w.id === wordId);
                if (word) return word;
            }
        }
        return null;
    }

    /**
     * Получить случайное слово из четверти
     */
    getRandomWord(classNumber, quarterNumber) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        if (words.length === 0) return null;
        const randomIndex = Math.floor(Math.random() * words.length);
        return words[randomIndex];
    }

    /**
     * Получить несколько случайных слов
     */
    getRandomWords(classNumber, quarterNumber, count = 5) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        if (words.length === 0) return [];
        const shuffled = [...words].sort(() => 0.5 - Math.random());
        return shuffled.slice(0, Math.min(count, words.length));
    }

    /**
     * Получить слова по категории
     */
    getWordsByCategory(classNumber, quarterNumber, category) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        return words.filter(word => word.category === category);
    }

    /**
     * Получить слова по уровню сложности
     */
    getWordsByDifficulty(classNumber, quarterNumber, difficulty) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        return words.filter(word => word.difficulty === difficulty);
    }

    /**
     * Получить все уникальные категории в четверти
     */
    getCategories(classNumber, quarterNumber) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        return [...new Set(words.map(word => word.category))];
    }

    /**
     * Создать задание с выбором ответа
     */
    createMultipleChoiceQuestion(classNumber, quarterNumber) {
        const words = this.getWordsByQuarter(classNumber, quarterNumber);
        if (words.length < 4) return null;

        const correctWord = words[Math.floor(Math.random() * words.length)];
        const otherWords = words.filter(w => w.id !== correctWord.id);
        const shuffled = otherWords.sort(() => 0.5 - Math.random());
        const wrongOptions = shuffled.slice(0, 3);
        const options = [correctWord, ...wrongOptions].sort(() => 0.5 - Math.random());
        
        return {
            type: 'multiple_choice',
            question: `Выберите правильный перевод: "${correctWord.english}"`,
            correctAnswer: correctWord.id,
            options: options.map(w => ({ id: w.id, text: w.translation })),
            correctWord: correctWord
        };
    }

    /**
     * Создать задание для ввода слова
     */
    createInputQuestion(classNumber, quarterNumber) {
        const word = this.getRandomWord(classNumber, quarterNumber);
        if (!word) return null;

        return {
            type: 'input',
            question: `Переведите на английский: "${word.translation}"`,
            correctAnswer: word.english.toLowerCase(),
            word: word
        };
    }

    /**
     * Создать задание для распознавания речи
     */
    createSpeechQuestion(classNumber, quarterNumber) {
        const word = this.getRandomWord(classNumber, quarterNumber);
        if (!word) return null;

        return {
            type: 'speech',
            question: `Произнесите: "${word.english}"`,
            expectedSpeech: word.english.toLowerCase(),
            word: word
        };
    }

    /**
     * Создать задание "найди пару"
     */
    createMatchingGame(classNumber, quarterNumber, pairCount = 5) {
        const words = this.getRandomWords(classNumber, quarterNumber, pairCount);
        if (words.length < pairCount) return null;

        const englishWords = words.map(w => ({
            id: w.id, text: w.english, type: 'english'
        }));

        const russianWords = words.map(w => ({
            id: w.id, text: w.translation, type: 'russian'
        })).sort(() => 0.5 - Math.random());

        return {
            type: 'matching',
            leftColumn: englishWords,
            rightColumn: russianWords,
            correctPairs: words.map(w => ({
                english: w.english,
                russian: w.translation,
                id: w.id
            }))
        };
    }

    /**
     * Получить статистику по классу
     */
    getClassStatistics(classNumber) {
        if (!this.initialized) return null;
        const classData = this.data.classes[classNumber];
        if (!classData) return null;

        const stats = { totalWords: 0, quarters: {} };

        for (const quarterNum in classData.quarters) {
            const words = classData.quarters[quarterNum].words;
            stats.totalWords += words.length;
            stats.quarters[quarterNum] = {
                wordCount: words.length,
                theme: classData.quarters[quarterNum].theme
            };
        }

        return stats;
    }

    /**
     * Поиск слов по ключевому слову
     */
    searchWords(classNumber, query) {
        if (!this.initialized) return [];
        const classData = this.data.classes[classNumber];
        if (!classData) return [];

        const results = [];
        const queryLower = query.toLowerCase();

        for (const quarterNum in classData.quarters) {
            const words = classData.quarters[quarterNum].words;
            const matchingWords = words.filter(word => 
                word.english.toLowerCase().includes(queryLower) ||
                word.translation.toLowerCase().includes(queryLower) ||
                word.phrase.toLowerCase().includes(queryLower) ||
                word.phraseTranslation.toLowerCase().includes(queryLower)
            );

            if (matchingWords.length > 0) {
                results.push({
                    quarter: quarterNum,
                    theme: classData.quarters[quarterNum].theme,
                    words: matchingWords
                });
            }
        }

        return results;
    }
}

// Создание глобального экземпляра
const englishDB = new EnglishLearningDB();

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { EnglishLearningDB, englishDB };
}
