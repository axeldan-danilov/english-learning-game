<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
<meta name="apple-mobile-web-app-capable" content="yes">
<title>Super English Mario v012</title>
<link rel="stylesheet" href="css/mobile-platformer.css">
</head>
<body>
<canvas id="gameCanvas"></canvas>

<div class="hud" id="hud" style="display:none;">
  <div class="score">⭐ <span id="score">0</span> | ❤️ <span id="lives">3</span> | 📋 <span id="progress">0</span>/<span id="total">0</span></div>
  <div class="task" id="task">Загрузка...</div>
  <div class="progress"><div class="progress-fill" id="progressFill" style="width:0%"></div></div>
  <button class="finish-btn" id="finishBtn">⏹ Завершить уровень</button>
</div>

<div class="touch-controls" id="touchControls" style="display:none;">
  <div style="display:flex; gap:15px;">
    <div class="touch-btn" id="btnLeft">◀</div>
    <div class="touch-btn" id="btnRight">▶</div>
  </div>
  <div style="display:flex; gap:15px;">
    <div class="touch-btn mic" id="btnMic">🎤<span class="mic-timer" id="btnMicTimer">15</span></div>
    <div class="touch-btn" id="btnJump">▲</div>
  </div>
</div>

<div class="feedback" id="feedback"></div>

<div class="speech-bubble" id="speechBubble">
  <div class="word" id="bubbleWord">Слово</div>
  <div class="hint" id="bubbleHint">Переведите на английский</div>
  <div class="volume-bar" id="volumeBar" style="display:none;">
    <div class="volume-fill" id="volumeFill"></div>
  </div>
  <div class="mic-timer-display" id="micTimerDisplay" style="display:none;">
    <span>⏱️ Осталось:</span>
    <span class="timer-value" id="timerValue">15</span>
    <span>сек</span>
  </div>
  <div class="status-row" id="statusRow">
    <span id="statusIcon">🎤</span>
    <span id="statusText">Микрофон запустится автоматически...</span>
  </div>
  <button class="action-btn" id="bubbleStopBtn" style="display:none;">⏹ Стоп</button>
  <div class="divider">— или введите вручную —</div>
  <input type="text" class="text-input" id="bubbleInput" placeholder="Введите слово на английском" autocomplete="off" autocapitalize="off" spellcheck="false">
  <button class="check-btn" id="bubbleCheckBtn">✓ Проверить</button>
</div>

<div class="confirm-modal" id="confirmModal">
  <div class="confirm-box">
    <h2 id="confirmTitle">Завершить уровень?</h2>
    <div class="stats" id="confirmStats"></div>
    <div class="warning" id="confirmWarning" style="display:none;"></div>
    <div class="buttons">
      <button class="btn-cancel" id="btnCancelFinish">Продолжить</button>
      <button class="btn-confirm" id="btnConfirmFinish">Завершить</button>
    </div>
  </div>
</div>

<div class="sublevel-menu" id="sublevelMenu">
  <h2 id="sublevelTitle">Выберите подуровень</h2>
  <p id="sublevelSubtitle">Класс 2 · Четверть 1</p>
  <div class="sublevel-grid" id="sublevelGrid"></div>
  <button class="back-btn" id="backToClassSelect">← Назад к выбору класса</button>
</div>

<div class="screen" id="startScreen">
  <h1>🏃 Super English Mario <span style="font-size:18px; opacity:0.7;">v012</span></h1>
  <p>Мобильный платформер с голосовым управлением</p>
  <p style="font-size:14px; opacity:0.8;">✨ Уникальные карты для каждого класса<br>🏁 Дойдите до FINISH чтобы завершить уровень<br>⏹ Или завершите досрочно</p>
  <select id="classSelect">
    <option value="2">2 класс — Знакомство</option>
    <option value="3">3 класс — Школа</option>
    <option value="4">4 класс — Путешествия</option>
    <option value="5">5 класс — Хобби</option>
    <option value="6">6 класс — Повседневная жизнь</option>
    <option value="7">7 класс — СМИ и экология</option>
    <option value="8">8 класс — Общество и наука</option>
    <option value="9">9 класс — Литература</option>
    <option value="10">10 класс — Политика</option>
    <option value="11">11 класс — ЕГЭ</option>
  </select>
  <select id="quarterSelect">
    <option value="1">1 четверть</option>
    <option value="2">2 четверть</option>
    <option value="3">3 четверть</option>
    <option value="4">4 четверть</option>
  </select>
  <button id="startBtn">🚀 Выбрать подуровень</button>
  <p style="font-size:12px; margin-top:20px; opacity:0.7;">Управление: ◀▶ — движение, ▲ — прыжок/взаимодействие</p>
</div>

<div class="screen" id="winScreen" style="display:none;">
  <h1 id="winTitle">🎉 Уровень пройден!</h1>
  <div class="stars" id="starsDisplay">
    <span class="star">★</span><span class="star">★</span><span class="star">★</span>
  </div>
  <p id="winText">Отличная работа!</p>
  <div style="font-size:20px; margin:15px;">⭐ Очки: <span id="finalScore">0</span></div>
  <button id="nextBtn">➡️ К выбору подуровня</button>
</div>

<!-- БД и карты -->
<script src="js/EnglishLearningDB.js"></script>
<!-- Подуровень 1: Противники -->
<script src="js/sublevel-enemies.js"></script>
<!-- Логика игры -->
<script src="js/mobile-platformer.js"></script>
</body>
</html>
