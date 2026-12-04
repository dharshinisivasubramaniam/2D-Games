'use strict';

const assert = require('assert');

function makeMemoryStorage() {
  const store = new Map();
  return {
    getItem(k) { return store.has(k) ? store.get(k) : null; },
    setItem(k, v) { store.set(k, String(v)); },
    removeItem(k) { store.delete(k); },
  };
}

function makeStubElement(id) {
  const classes = new Set(['is-hidden']);
  const attrs = {};
  const listeners = {};
  return {
    id,
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
    value: '0',
    style: {},
    dataset: {},
    children: [],
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, force) {
        if (force === undefined) {
          if (classes.has(c)) { classes.delete(c); return false; }
          classes.add(c); return true;
        }
        if (force) classes.add(c); else classes.delete(c);
        return Boolean(force);
      },
      contains(c) { return classes.has(c); },
    },
    setAttribute(k, v) { attrs[k] = String(v); },
    getAttribute(k) { return attrs[k]; },
    addEventListener(type, fn) {
      listeners[type] = listeners[type] || [];
      listeners[type].push(fn);
    },
    appendChild(child) { this.children.push(child); },
  };
}

const domElements = {};
function getOrCreateEl(id) {
  if (!domElements[id]) domElements[id] = makeStubElement(id);
  return domElements[id];
}

global.window = global;
global.addEventListener = () => {};
global.removeEventListener = () => {};
global.requestAnimationFrame = () => 1;
global.cancelAnimationFrame = () => {};
global.document = {
  hidden: false,
  addEventListener() {},
  removeEventListener() {},
  getElementById(id) { return getOrCreateEl(id); },
  querySelector() { return getOrCreateEl('__query__'); },
  createElement(tag) {
    if (tag !== 'canvas') return makeStubElement(tag);
    const noop = () => {};
    const noopGrad = () => ({ addColorStop: noop });
    return {
      width: 0,
      height: 0,
      style: {},
      getBoundingClientRect() { return { left: 0, top: 0, width: 1280, height: 720 }; },
      addEventListener() {},
      removeEventListener() {},
      getContext() {
        return {
          createLinearGradient: noopGrad,
          createRadialGradient: noopGrad,
          fillRect: noop,
          strokeRect: noop,
          beginPath: noop,
          moveTo: noop,
          lineTo: noop,
          arc: noop,
          fill: noop,
          stroke: noop,
          save: noop,
          restore: noop,
          translate: noop,
          rotate: noop,
          setLineDash: noop,
          fillText: noop,
          drawImage: noop,
          setTransform: noop,
          arcTo: noop,
          quadraticCurveTo: noop,
          closePath: noop,
        };
      },
    };
  },
};

const CONFIG = require('../js/config.js');
const { ProgressManager, SettingsManager, AchievementsStorage } = require('../js/storage.js');
const { AudioManager } = require('../js/audio.js');
const { TutorialManager } = require('../js/tutorial.js');
const { AchievementManager } = require('../js/achievements.js');
require('../js/input.js');
require('../js/board.js');
require('../js/entities.js');
require('../js/laser.js');
require('../js/effects.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

function createHarness(storageOverride) {
  const storage = storageOverride || makeMemoryStorage();
  const pm = new ProgressManager(CONFIG, storage);
  const sm = new SettingsManager(CONFIG, storage);
  const am = new AudioManager(CONFIG, sm);
  const tm = new TutorialManager(CONFIG, sm);
  const ach = new AchievementManager(CONFIG, pm, storage, sm);
  const canvas = document.createElement('canvas');
  const scene = new GameplayScene(CONFIG);
  const engine = new GameEngine(canvas, CONFIG, null, scene, pm, sm, am, tm, ach);
  return { storage, pm, sm, am, tm, ach, scene, engine };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. Metadata & version check
test('01 Version, phase label, and achievement definitions exist', () => {
  assert.strictEqual(typeof CONFIG.VERSION, 'string');
  assert.ok(CONFIG.VERSION.length > 0);
  assert.ok(typeof CONFIG.PHASE_LABEL === 'string' && (CONFIG.PHASE_LABEL.includes('PHASE') || CONFIG.PHASE_LABEL === 'FINAL RELEASE'));
  assert.ok(Array.isArray(CONFIG.ACHIEVEMENTS) && CONFIG.ACHIEVEMENTS.length === 10);
  assert.ok(CONFIG.STORAGE.ACHIEVEMENTS_KEY);
});

// 2. Initial AchievementManager state
test('02 Initial state starts with 0 unlocked achievements and zeroed telemetry', () => {
  const { ach, engine } = createHarness();
  const st = ach.getState();
  assert.strictEqual(ach.getUnlockedCount(), 0);
  assert.strictEqual(st.achievements.length, 10);
  assert.strictEqual(st.stats.totalAttempts, 0);
  assert.strictEqual(st.stats.totalFailures, 0);
  assert.strictEqual(st.stats.hintsUsed, 0);
  assert.strictEqual(st.stats.completedChambers, 0);
  assert.strictEqual(engine.getState().playerStats.totalAchievementsCount, 10);
});

// 3. Attempt & failure tracking via real engine lifecycle
test('03 Starting, retrying, and thermal failures update attempts and failure counts', () => {
  const { engine, ach } = createHarness();
  engine.startGame(1);
  assert.strictEqual(ach.getStats().totalAttempts, 1);

  engine.togglePause();
  engine.togglePause();
  assert.strictEqual(ach.getStats().totalAttempts, 1, 'pause/resume must not add attempt');

  engine.triggerThermalFailure({ failureReason: 'OVERHEATED' });
  assert.strictEqual(ach.getStats().totalFailures, 1);

  engine.retryLevel();
  assert.strictEqual(ach.getStats().totalAttempts, 2);
});

// 4. Thermal failure during an attempt suppresses cleanSolve on that attempt
test('04 Thermal failure prevents cleanSolve until a clean retry succeeds', () => {
  const { engine, scene, ach } = createHarness();
  engine.startGame(1);
  engine.triggerThermalFailure({ failureReason: 'ANODE_MELTDOWN' });
  assert.strictEqual(ach.isUnlocked('THERMAL_DISCIPLINE'), false);

  // Clean retry + solve CH-01 within par (1 rotation!)
  engine.retryLevel();
  const movable = scene.bumpers.find((b) => b.isMovable());
  scene.selectBumper(movable);
  scene.rotateSelectedBumper(90, true);
  scene.updateGameplay(CONFIG.COMPLETION.CONFIRMATION_DELAY + 0.05, null);
  scene.updateGameplay(CONFIG.COMPLETION.SEQUENCE_DURATION + 0.05, null);

  const stats = ach.getStats();
  assert.strictEqual(stats.completedChambers, 1);
  assert.strictEqual(stats.cleanSolves, 1);
  assert.strictEqual(stats.parSolves, 1);
  assert.strictEqual(ach.isUnlocked('FIRST_SPARK'), true);
  assert.strictEqual(ach.isUnlocked('THERMAL_DISCIPLINE'), true);
  assert.strictEqual(ach.isUnlocked('SURGICAL_PRECISION'), true);
  assert.ok(engine.getState().newlyUnlockedAchievements.length >= 3);
});

// 5. Hints tracking via requestGameplayHint and skipTutorialStep
test('05 Hints used counter increments on gameplay hint requests and tutorial step skips', () => {
  const { engine, ach } = createHarness();
  engine.startGame(1);
  assert.strictEqual(engine.requestGameplayHint(), true);
  assert.ok(engine.getState().activeHintText.includes('CH-01 BRIEFING'));
  assert.strictEqual(ach.getStats().hintsUsed, 1);

  assert.strictEqual(engine.dismissGameplayHint(), true);
  assert.strictEqual(engine.getState().activeHintText, '');

  engine.startTutorial();
  engine.skipTutorialStep();
  assert.strictEqual(ach.getStats().hintsUsed, 2);
});

// 6. Progression, score, clean streak, and zero-meltdown achievements
test('06 Completing 3..5 chambers and high scores unlock veteran, mastery, and no-fail awards', () => {
  const { pm, ach } = createHarness();
  for (let id = 1; id <= 5; id += 1) {
    ach.recordAttemptStart(id);
    const res = pm.completeLevel(id, 800);
    ach.recordCompletion({
      levelId: id,
      score: 800,
      moves: 1,
      rotations: 1,
      parMoves: 5,
      progress: res.progress,
    });
  }

  const stats = ach.getStats();
  assert.strictEqual(stats.completedChambers, 5);
  assert.strictEqual(stats.totalBestScore, 4000);
  assert.strictEqual(stats.highestScore, 800);
  assert.strictEqual(ach.isUnlocked('CHAMBER_VETERAN'), true);
  assert.strictEqual(ach.isUnlocked('VIADUCT_ARCHITECT'), true);
  assert.strictEqual(ach.isUnlocked('ZERO_BREACH_STREAK'), true);
  assert.strictEqual(ach.isUnlocked('NO_FAIL_VICTORY'), true);
  assert.strictEqual(ach.isUnlocked('HIGH_OUTPUT'), true);
  assert.strictEqual(ach.isUnlocked('CUMULATIVE_MASTERY'), true);
});

// 7. NO_FAIL_VICTORY blocked when thermal failures > 0
test('07 NO_FAIL_VICTORY remains locked if any thermal failure occurred', () => {
  const { pm, ach } = createHarness();
  ach.recordAttemptStart(1);
  ach.recordFailure(1, 'OVERHEATED');
  for (let id = 1; id <= 5; id += 1) {
    ach.recordAttemptStart(id);
    const res = pm.completeLevel(id, 600);
    ach.recordCompletion({ levelId: id, score: 600, progress: res.progress });
  }
  assert.strictEqual(ach.isUnlocked('VIADUCT_ARCHITECT'), true);
  assert.strictEqual(ach.isUnlocked('NO_FAIL_VICTORY'), false);
});

// 8. Training completion achievement
test('08 Finishing interactive training unlocks CERTIFIED_OPERATOR', () => {
  const { engine, ach } = createHarness();
  engine.startTutorial();
  engine.finishTutorialToChamber(1);
  assert.strictEqual(ach.isUnlocked('CERTIFIED_OPERATOR'), true);
});

// 9. Duplicate unlock prevention & persistence across fresh reload
test('09 Achievements and stats persist in localStorage across reload without duplicate unlocks', () => {
  const storage = makeMemoryStorage();
  const h1 = createHarness(storage);
  h1.engine.startGame(1);
  h1.engine.requestGameplayHint();
  h1.ach.recordAttemptStart(1);
  const res = h1.pm.completeLevel(1, 780);
  const comp1 = h1.ach.recordCompletion({
    levelId: 1,
    score: 780,
    moves: 0,
    rotations: 1,
    parMoves: 1,
    progress: res.progress,
  });
  assert.ok(comp1.newlyUnlocked.length >= 4);

  // Duplicate evaluation returns empty newlyUnlocked
  const dup = h1.ach.evaluateAchievements();
  assert.strictEqual(dup.length, 0);

  // Reload into fresh instances on same storage
  const h2 = createHarness(storage);
  const st2 = h2.ach.getState();
  assert.strictEqual(st2.stats.completedChambers, 1);
  assert.strictEqual(st2.stats.totalAttempts, 2);
  assert.strictEqual(st2.stats.hintsUsed, 1);
  assert.strictEqual(st2.stats.highestScore, 780);
  assert.strictEqual(h2.ach.isUnlocked('FIRST_SPARK'), true);
  assert.strictEqual(h2.ach.isUnlocked('HIGH_OUTPUT'), true);
  assert.strictEqual(h2.ach.isUnlocked('SURGICAL_PRECISION'), true);
});

// 10. Corrupted localStorage JSON safe fallback
test('10 Corrupted achievements JSON falls back safely without crashing', () => {
  const storage = makeMemoryStorage();
  storage.setItem(CONFIG.STORAGE.ACHIEVEMENTS_KEY, '{not-valid-json');
  const h = createHarness(storage);
  assert.strictEqual(h.ach.getUnlockedCount(), 0);
  assert.strictEqual(h.ach.getStats().totalAttempts, 0);
});

// 11. Reset saved progress resets statistics and achievements cleanly
test('11 resetSavedProgress clears statistics and achievements cleanly', () => {
  const { engine, ach, pm } = createHarness();
  engine.startGame(1);
  engine.requestGameplayHint();
  pm.completeLevel(1, 800);
  ach.recordCompletion({ levelId: 1, score: 800, progress: pm.getProgress() });
  assert.ok(ach.getUnlockedCount() > 0);

  engine.resetSavedProgress();
  assert.strictEqual(ach.getUnlockedCount(), 0);
  assert.strictEqual(ach.getStats().totalAttempts, 0);
  assert.strictEqual(ach.getStats().hintsUsed, 0);
  assert.strictEqual(ach.getStats().completedChambers, 0);
});

// 12. UIController updates Achievements & Statistics DOM elements cleanly
test('12 UIController syncs Achievements & Statistics modal, KPIs, scores, and badges', () => {
  const { engine, pm, ach } = createHarness();
  const ui = new UIController(CONFIG, {
    onPlay: () => engine.openChamberIntro(),
    onSelectLevel: (id) => engine.selectLevel(id),
    onTogglePause: () => engine.togglePause(),
    onReturnToMenu: () => engine.returnToMenu(),
    onNextLevel: () => engine.goToNextLevel(),
    onRetryLevel: () => engine.retryLevel(),
    onSettingsVisibilityChange: (open) => engine.setSettingsOpen(open),
    onSettingChange: (k, v) => engine.updateSetting(k, v),
    onResetConfirmChange: (open) => engine.setResetConfirmOpen(open),
    onConfirmResetProgress: () => engine.resetSavedProgress(),
    onAchievementsVisibilityChange: (open) => engine.setAchievementsOpen(open),
    onRequestHint: () => engine.requestGameplayHint(),
    onDismissHint: () => engine.dismissGameplayHint(),
    onUiSound: (t) => engine.playUiSound(t),
  });

  engine.startGame(1);
  engine.requestGameplayHint();
  const res = pm.completeLevel(1, 825);
  ach.recordCompletion({ levelId: 1, score: 825, moves: 0, rotations: 1, parMoves: 1, progress: res.progress });
  engine.hydrateAchievementState();

  engine.setAchievementsOpen(true);
  ui.sync(engine.getState());

  assert.strictEqual(domElements['achievements-modal'].classList.contains('is-hidden'), false);
  assert.strictEqual(domElements['stat-completed'].textContent, '1 / 5');
  assert.strictEqual(domElements['stat-attempts'].textContent, '1');
  assert.strictEqual(domElements['stat-hints'].textContent, '1');
  assert.strictEqual(domElements['stat-total-score'].textContent, '0825');
  assert.ok(domElements['ach-summary-badge'].textContent.includes('/ 10 UNLOCKED'));
  assert.ok(domElements['achievements-grid'].innerHTML.includes('achievement-card is-unlocked'));
  assert.ok(domElements['achievements-grid'].innerHTML.includes('achievement-card is-locked'));
  assert.ok(domElements['stats-best-scores-row'].innerHTML.includes('0825'));
});

console.log(`ALL ACHIEVEMENTS & STATISTICS TESTS PASSED (${passed}/${passed} suites)`);
