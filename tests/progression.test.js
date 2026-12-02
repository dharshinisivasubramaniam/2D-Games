'use strict';

const assert = require('assert');

function makeMemoryStorage() {
  const store = new Map();
  let writeCount = 0;
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
      writeCount += 1;
    },
    removeItem(k) {
      store.delete(k);
    },
    getWriteCount() {
      return writeCount;
    },
    resetWriteCount() {
      writeCount = 0;
    },
    rawSet(k, v) {
      store.set(k, v);
    },
  };
}

function makeStubElement(id) {
  const classes = new Set();
  const attrs = {};
  const listeners = {};
  return {
    id,
    textContent: '',
    innerHTML: '',
    disabled: false,
    checked: false,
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
  getElementById(id) {
    return getOrCreateEl(id);
  },
  querySelector() {
    return getOrCreateEl('__query__');
  },
  createElement(tag) {
    if (tag !== 'canvas') return makeStubElement(tag);
    const noop = () => {};
    const noopGrad = () => ({ addColorStop: noop });
    return {
      width: 0,
      height: 0,
      style: {},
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
          setLineDash: noop,
          fillText: noop,
          drawImage: noop,
          setTransform: noop,
        };
      },
    };
  },
};

const CONFIG = require('../js/config.js');
const { ProgressManager, DEFAULT_STORAGE_KEY } = require('../js/storage.js');
require('../js/board.js');
require('../js/entities.js');
require('../js/laser.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

function runTests() {
  // 1. Initial progress state
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    const p = pm.getProgress();

    assert.deepStrictEqual(p.unlockedLevels, [1], 'only CH-01 initially unlocked');
    assert.deepStrictEqual(p.completedLevels, [], 'no completed levels initially');
    assert.deepStrictEqual(p.bestScores, {}, 'no best scores initially');
    assert.strictEqual(p.totalCompleted, 0);
    assert.strictEqual(p.gameCompleted, false);
    assert.strictEqual(p.lastPlayedLevel, 1);
    assert.strictEqual(pm.isLevelUnlocked(1), true);
    assert.strictEqual(pm.isLevelUnlocked(2), false);
    assert.strictEqual(pm.isLevelUnlocked(5), false);
  }

  // 2. Sequential level unlocking (cannot skip levels)
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);

    assert.strictEqual(pm.unlockLevel(2), false, 'cannot unlock CH-02 before CH-01 completed');
    assert.strictEqual(pm.unlockLevel(3), false, 'cannot unlock CH-03 before CH-02 completed');
    assert.strictEqual(pm.unlockLevel(5), false, 'cannot unlock CH-05 before CH-04 completed');
    assert.deepStrictEqual(pm.getProgress().unlockedLevels, [1]);

    // Attempting to complete a locked level directly is rejected
    const skipRes = pm.completeLevel(3, 500);
    assert.strictEqual(skipRes.valid, false, 'cannot complete locked level');
    assert.deepStrictEqual(pm.getProgress().completedLevels, []);
  }

  // 3. Completing CH-01 unlocks CH-02
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);

    const res = pm.completeLevel(1, 550);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.unlockedNextLevelId, 2);
    assert.strictEqual(pm.isLevelUnlocked(2), true);
    assert.strictEqual(pm.isLevelUnlocked(3), false);
    assert.deepStrictEqual(pm.getProgress().completedLevels, [1]);
    assert.strictEqual(pm.getProgress().totalCompleted, 1);
  }

  // 4. Completing CH-04 unlocks CH-05
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    pm.completeLevel(1, 550);
    pm.completeLevel(2, 600);
    pm.completeLevel(3, 625);

    assert.strictEqual(pm.isLevelUnlocked(4), true);
    assert.strictEqual(pm.isLevelUnlocked(5), false);

    const res4 = pm.completeLevel(4, 700);
    assert.strictEqual(res4.unlockedNextLevelId, 5);
    assert.strictEqual(pm.isLevelUnlocked(5), true);
    assert.strictEqual(pm.getProgress().gameCompleted, false, 'not completed until CH-05 finished');
  }

  // 5. Completing CH-05 marks game completed
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    pm.completeLevel(1, 550);
    pm.completeLevel(2, 600);
    pm.completeLevel(3, 625);
    pm.completeLevel(4, 700);

    const res5 = pm.completeLevel(5, 800);
    assert.strictEqual(res5.valid, true);
    assert.strictEqual(res5.unlockedNextLevelId, null);
    assert.strictEqual(res5.gameCompleted, true);
    assert.strictEqual(pm.getProgress().totalCompleted, 5);
    assert.strictEqual(pm.getProgress().gameCompleted, true);
  }

  // 6. Previously unlocked levels remain unlocked & accessible in GameEngine
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    const canvas = document.createElement('canvas');
    const scene = new GameplayScene(CONFIG);
    const engine = new GameEngine(canvas, CONFIG, null, scene, pm);
    engine.init(() => {});

    // Complete CH-01 via real GameEngine completion
    engine.startGame(1);
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(45);
    scene.rotateSelectedBumper(45);
    engine.update(CONFIG.COMPLETION.CONFIRMATION_DELAY + 0.05);
    engine.update(CONFIG.COMPLETION.SEQUENCE_DURATION + 0.05);

    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.LEVEL_COMPLETE);
    assert.deepStrictEqual(engine.getState().unlockedLevels, [1, 2]);
    assert.strictEqual(engine.getState().newlyUnlockedLevel, 2);

    // Navigate to CH-02 via NEXT CHAMBER
    assert.strictEqual(engine.goToNextLevel(), true, 'NEXT CHAMBER loads CH-02');
    assert.strictEqual(engine.getState().currentLevel, 2);
    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
    assert.strictEqual(engine.getState().levelCompleted, false);
    assert.strictEqual(engine.getState().score, 0);

    // CH-01 remains accessible; CH-03 remains locked
    assert.strictEqual(engine.selectLevel(1), true, 'CH-01 remains selectable');
    assert.strictEqual(engine.selectLevel(3), false, 'CH-03 remains locked');
    assert.strictEqual(engine.startGame(3), false, 'cannot start locked CH-03');
    engine.destroy();
  }

  // 7 & 8. Best score updates correctly and lower scores do not overwrite best scores
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);

    const first = pm.completeLevel(1, 550);
    assert.strictEqual(first.isNewBest, true);
    assert.strictEqual(pm.getBestScore(1), 550);

    // Lower score does NOT overwrite
    const lower = pm.completeLevel(1, 500);
    assert.strictEqual(lower.isNewBest, false);
    assert.strictEqual(pm.getBestScore(1), 550);

    // Equal score does NOT overwrite
    const equal = pm.completeLevel(1, 550);
    assert.strictEqual(equal.isNewBest, false);
    assert.strictEqual(pm.getBestScore(1), 550);

    // Higher score DOES update
    const higher = pm.completeLevel(1, 675);
    assert.strictEqual(higher.isNewBest, true);
    assert.strictEqual(pm.getBestScore(1), 675);

    // Avoid unnecessary storage writes when nothing changed
    storage.resetWriteCount();
    pm.saveProgress();
    assert.strictEqual(storage.getWriteCount(), 0, 'skips redundant localStorage write');
  }

  // 9. Invalid level IDs are rejected
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);

    assert.strictEqual(pm.isLevelUnlocked(0), false);
    assert.strictEqual(pm.isLevelUnlocked(6), false);
    assert.strictEqual(pm.isLevelUnlocked(-1), false);
    assert.strictEqual(pm.isLevelUnlocked(1.5), false);
    assert.strictEqual(pm.isLevelUnlocked(NaN), false);
    assert.strictEqual(pm.unlockLevel(0), false);
    assert.strictEqual(pm.unlockLevel(99), false);
    assert.strictEqual(pm.setLastPlayedLevel(4), false);
    assert.strictEqual(pm.getBestScore(99), 0);
  }

  // 10. Corrupted localStorage data is handled safely
  {
    const storage = makeMemoryStorage();

    // Malformed JSON
    storage.rawSet(DEFAULT_STORAGE_KEY, '{broken_json::');
    const pm1 = new ProgressManager(CONFIG, storage);
    assert.deepStrictEqual(pm1.getProgress().unlockedLevels, [1]);
    assert.deepStrictEqual(pm1.getProgress().completedLevels, []);

    // Non-sequential / tampered data (e.g. level 4 unlocked without 1..3 completed, negative score)
    storage.rawSet(
      DEFAULT_STORAGE_KEY,
      JSON.stringify({
        version: 1,
        unlockedLevels: [1, 4, 99],
        completedLevels: [1, 3, -5],
        bestScores: { '1': -200, '3': 999, '99': 500 },
        lastPlayedLevel: 4,
      })
    );
    const pm2 = new ProgressManager(CONFIG, storage);
    const p2 = pm2.getProgress();
    assert.deepStrictEqual(p2.completedLevels, [1], 'drops non-sequential completion [3]');
    assert.deepStrictEqual(p2.unlockedLevels, [1, 2], 'enforces sequential unlock [1, 2]');
    assert.deepStrictEqual(p2.bestScores, { '3': 999 }, 'drops negative & invalid ID scores');
    assert.strictEqual(p2.lastPlayedLevel, 1, 'falls back invalid lastPlayedLevel to 1');
  }

  // 11. Progress survives simulated browser reload
  {
    const storage = makeMemoryStorage();
    const pmSession1 = new ProgressManager(CONFIG, storage);
    pmSession1.completeLevel(1, 575);
    pmSession1.completeLevel(2, 650);
    pmSession1.setLastPlayedLevel(2);

    // Simulate page refresh: brand-new ProgressManager + GameEngine using same storage
    const pmSession2 = new ProgressManager(CONFIG, storage);
    const reloaded = pmSession2.getProgress();
    assert.deepStrictEqual(reloaded.unlockedLevels, [1, 2, 3]);
    assert.deepStrictEqual(reloaded.completedLevels, [1, 2]);
    assert.strictEqual(reloaded.bestScores['1'], 575);
    assert.strictEqual(reloaded.bestScores['2'], 650);
    assert.strictEqual(reloaded.totalCompleted, 2);
    assert.strictEqual(reloaded.lastPlayedLevel, 2);

    const canvas = document.createElement('canvas');
    const scene = new GameplayScene(CONFIG);
    const engine = new GameEngine(canvas, CONFIG, null, scene, pmSession2);
    engine.init(() => {});
    assert.strictEqual(engine.getState().currentLevel, 2, 'continues from lastPlayedLevel');
    assert.deepStrictEqual(engine.getState().unlockedLevels, [1, 2, 3]);
    assert.strictEqual(engine.getState().totalCompleted, 2);
    engine.destroy();
  }

  // 12. Reset progress restores initial state & replay preserves saved progress
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    const canvas = document.createElement('canvas');
    const scene = new GameplayScene(CONFIG);
    const engine = new GameEngine(canvas, CONFIG, null, scene, pm);
    const ui = new UIController(CONFIG, {
      onPlay() {},
      onSelectLevel() {},
      onTogglePause() {},
      onReturnToMenu() {},
      onNextLevel() {},
      onRetryLevel() {},
      onSettingsVisibilityChange() {},
      onSettingChange() {},
      onResetConfirmChange(v) { engine.setResetConfirmOpen(v); },
      onConfirmResetProgress() { engine.resetSavedProgress(); },
    });
    engine.init((st) => ui.sync(st));

    pm.completeLevel(1, 550);
    pm.completeLevel(2, 625);
    engine.hydrateProgressState(true);
    engine.startGame(2);

    // Replaying gameplay MUST NOT erase saved progress
    engine.retryLevel();
    assert.deepStrictEqual(pm.getProgress().completedLevels, [1, 2]);
    assert.strictEqual(pm.getBestScore(1), 550);

    // Resetting saved progress with confirmation restores initial state
    engine.setResetConfirmOpen(true);
    assert.strictEqual(engine.getState().isResetConfirmOpen, true);
    engine.resetSavedProgress();

    const resetState = engine.getState();
    assert.deepStrictEqual(resetState.unlockedLevels, [1]);
    assert.deepStrictEqual(resetState.completedLevels, []);
    assert.deepStrictEqual(resetState.bestScores, {});
    assert.strictEqual(resetState.totalCompleted, 0);
    assert.strictEqual(resetState.gameCompleted, false);
    assert.strictEqual(resetState.currentLevel, 1);
    assert.strictEqual(resetState.isResetConfirmOpen, false);
    assert.strictEqual(resetState.currentScreen, CONFIG.SCREENS.MAIN_MENU);
    assert.strictEqual(domElements['hud-progress-completed'].textContent, 'COMPLETED: 0 / 5');
    assert.strictEqual(domElements['hud-progress-chamber'].textContent, 'CURRENT CHAMBER: CH-01');
    engine.destroy();
  }

  console.log('ALL_PROGRESSION_TESTS_PASSED (12 test suites)');
}

runTests();
