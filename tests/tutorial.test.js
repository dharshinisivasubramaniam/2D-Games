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
    click() {
      const fns = listeners.click || [];
      fns.forEach((fn) => fn({ target: this, preventDefault() {} }));
    },
    appendChild(child) { this.children.push(child); },
  };
}

const domElements = {};
function getOrCreateEl(id) {
  if (!domElements[id]) domElements[id] = makeStubElement(id);
  return domElements[id];
}

const windowListeners = new Map();
global.window = global;
global.addEventListener = (type, fn) => {
  if (!windowListeners.has(type)) windowListeners.set(type, new Set());
  windowListeners.get(type).add(fn);
};
global.removeEventListener = (type, fn) => {
  if (windowListeners.has(type)) windowListeners.get(type).delete(fn);
};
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
const { ProgressManager, SettingsManager } = require('../js/storage.js');
const { AudioManager } = require('../js/audio.js');
const { TutorialManager } = require('../js/tutorial.js');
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
  const progressManager = new ProgressManager(CONFIG, storage);
  const settingsManager = new SettingsManager(CONFIG, storage);
  const audioManager = new AudioManager(CONFIG, settingsManager);
  const tutorialManager = new TutorialManager(CONFIG, settingsManager);
  const canvas = document.createElement('canvas');
  const scene = new GameplayScene(CONFIG);
  const engine = new GameEngine(
    canvas,
    CONFIG,
    null,
    scene,
    progressManager,
    settingsManager,
    audioManager,
    tutorialManager
  );
  return {
    storage,
    progressManager,
    settingsManager,
    audioManager,
    tutorialManager,
    scene,
    engine,
  };
}

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. TutorialManager initialization
test('01 TutorialManager initializes cleanly with 7 configured steps', () => {
  const { tutorialManager } = createHarness();
  assert.strictEqual(tutorialManager.enabled, true);
  assert.strictEqual(tutorialManager.getTotalSteps(), 7);
  assert.strictEqual(tutorialManager.isActive(), false);
  assert.strictEqual(tutorialManager.isCompleted(), false);
  assert.strictEqual(tutorialManager.isSkipped(), false);
});

// 2. Initial tutorial state structure
test('02 getState returns expected initial metadata and step 1 preview', () => {
  const { tutorialManager } = createHarness();
  const state = tutorialManager.getState();
  assert.strictEqual(state.active, false);
  assert.strictEqual(state.stepIndex, 0);
  assert.strictEqual(state.totalSteps, 7);
  assert.strictEqual(state.stepKey, 'MEET_LAB');
  assert.strictEqual(state.focusTarget, 'overview');
});

// 3. First-time welcome detection on fresh profile
test('03 Welcome screen activates only for first-time profiles', () => {
  const h1 = createHarness();
  assert.strictEqual(h1.engine.getState().isWelcomeOpen, true);

  // Saved completed progress suppresses first-time welcome
  const storage2 = makeMemoryStorage();
  const pm2 = new ProgressManager(CONFIG, storage2);
  pm2.completeLevel(1, 900);
  const h2 = createHarness(storage2);
  assert.strictEqual(h2.engine.getState().isWelcomeOpen, false);
});

// 4. Starting tutorial enters GAMEPLAY Step 1 & clears welcome overlay
test('04 startTutorial enters GAMEPLAY Step 1 and initializes CH-01', () => {
  const { engine, scene } = createHarness();
  assert.strictEqual(engine.startTutorial(), true);
  const st = engine.getState();
  assert.strictEqual(st.currentScreen, CONFIG.SCREENS.GAMEPLAY);
  assert.strictEqual(st.isWelcomeOpen, false);
  assert.strictEqual(st.tutorialActive, true);
  assert.strictEqual(st.tutorialStepIndex, 0);
  assert.strictEqual(st.tutorialStepTitle.length > 0, true);
  assert.strictEqual(scene.isInitialized, true);
});

// 5. Step 1 acknowledge -> Step 2 (CONTROL_EMITTER)
test('05 Step 1 CONTINUE advances to Step 2 CONTROL_EMITTER', () => {
  const { engine } = createHarness();
  engine.startTutorial();
  assert.strictEqual(engine.continueTutorialStep(), true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 1);
  assert.strictEqual(engine.getState().tutorialFocusTarget, 'emitter');
});

// 6. Wrong actions do NOT advance Step 2
test('06 Moving bumper or invalid emitter action does not advance Step 2', () => {
  const { engine, scene, tutorialManager } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep(); // Step 2 (CONTROL_EMITTER)

  // Unselected emitter rotation fails
  assert.strictEqual(scene.rotateSelectedEmitter(45, true), false);
  assert.strictEqual(tutorialManager.getState().stepIndex, 1);

  // Moving bumper during emitter step is ignored
  const movable = scene.bumpers.find((b) => b.isMovable());
  const moved = scene.moveBumperTo(movable, movable.position.col, movable.position.row + 1);
  assert.strictEqual(moved.valid, true);
  assert.strictEqual(tutorialManager.getState().stepIndex, 1);
});

// 7. Real emitter rotation advances Step 2 -> Step 3
test('07 Valid emitter rotation advances Step 2 -> Step 3 MOVE_BUMPER', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep(); // Step 2
  assert.strictEqual(scene.selectEmitter(), true);
  assert.strictEqual(scene.rotateSelectedEmitter(45, true), true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 2);
  assert.strictEqual(engine.getState().tutorialFocusTarget, 'movable_bumper');
});

// 8. Invalid bumper placement does NOT advance Step 3
test('08 Invalid bumper placement on emitter or occupied tile is rejected on Step 3', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep();
  scene.selectEmitter();
  scene.rotateSelectedEmitter(45, true); // Now Step 3 (MOVE_BUMPER)

  const movable = scene.bumpers.find((b) => b.isMovable());
  const em = scene.emitter;
  const bad = scene.moveBumperTo(movable, em.position.col, em.position.row);
  assert.strictEqual(bad.valid, false);
  assert.strictEqual(engine.getState().tutorialStepIndex, 2);
});

// 9. Valid bumper placement advances Step 3 -> Step 4
test('09 Valid movable bumper placement advances Step 3 -> Step 4 ROTATE_BUMPER', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep();
  scene.selectEmitter();
  scene.rotateSelectedEmitter(45, true); // Step 3

  const movable = scene.bumpers.find((b) => b.isMovable());
  const res = scene.moveBumperTo(movable, 1, 2);
  assert.strictEqual(res.valid, true);
  assert.strictEqual(res.moved, true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 3);
});

// 10. Locked bumper rotation attempt does NOT advance Step 4
test('10 Attempting to rotate locked bumper does not advance Step 4', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep();
  scene.selectEmitter();
  scene.rotateSelectedEmitter(45, true);
  const movable = scene.bumpers.find((b) => b.isMovable());
  scene.moveBumperTo(movable, 1, 2); // Step 4 (ROTATE_BUMPER)

  const locked = scene.bumpers.find((b) => !b.isMovable());
  scene.selectBumper(locked);
  assert.strictEqual(scene.rotateSelectedBumper(45, true), false);
  assert.strictEqual(engine.getState().tutorialStepIndex, 3);
});

// 11. Valid movable bumper rotation advances Step 4 -> Step 5
test('11 Rotating movable bumper advances Step 4 -> Step 5 CONNECT_RECEIVER', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep();
  scene.selectEmitter();
  scene.rotateSelectedEmitter(45, true);
  const movable = scene.bumpers.find((b) => b.isMovable());
  scene.moveBumperTo(movable, 1, 2); // Step 4

  scene.selectBumper(movable);
  assert.strictEqual(scene.rotateSelectedBumper(45, true), true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 4);
  assert.strictEqual(engine.getState().tutorialFocusTarget, 'receiver');
});

// 12. Receiver connection advances Step 5 -> Step 6 WITHOUT auto-completing level
test('12 Connecting laser into receiver advances Step 5 -> Step 6 without premature LEVEL_COMPLETE', () => {
  const { engine, scene } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep();
  scene.selectEmitter();
  scene.rotateSelectedEmitter(45, true);
  const movable = scene.bumpers.find((b) => b.isMovable());
  scene.moveBumperTo(movable, 1, 2);
  scene.selectBumper(movable);
  scene.rotateSelectedBumper(45, true); // Now Step 5 (CONNECT_RECEIVER)

  // Solve CH-01 cleanly: emitter UP, movable at (1, 1) angled 135 deg -> fixed at (7, 1) -> receiver (7, 3)
  scene.selectEmitter();
  scene.alignSelectedEmitter('UP', true);
  scene.moveBumperTo(movable, 1, 1);
  scene.selectBumper(movable);
  scene.rotateSelectedBumper(45, true); // 90 -> 135 deg

  assert.strictEqual(scene.isReceiverConnected(), true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 5); // Step 6 (THERMAL_HAZARDS)
  assert.strictEqual(engine.getState().tutorialFocusTarget, 'anode');

  // Even advancing game time past confirmationDelay must NOT jump to LEVEL_COMPLETE during training
  scene.updateCompletionState(1.0);
  scene.updateCompletionState(1.0);
  assert.strictEqual(scene.completionState.completionTriggered, false);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
});

// 13. Step 6 -> Step 7 completion + persistence
test('13 Acknowledging Step 6 completes training and persists completion flag', () => {
  const h = createHarness();
  h.engine.startTutorial();
  for (let i = 0; i < 5; i += 1) {
    h.engine.skipTutorialStep();
  }
  assert.strictEqual(h.engine.getState().tutorialStepIndex, 5);
  h.engine.continueTutorialStep(); // Step 6 -> Step 7 (COMPLETE_TRAINING)
  assert.strictEqual(h.engine.getState().tutorialStepIndex, 6);
  assert.strictEqual(h.engine.getState().tutorialCompleted, true);
  assert.strictEqual(h.settingsManager.getSettings().tutorialCompleted, true);

  // Fresh engine on same storage sees persisted completion and skips welcome
  const h2 = createHarness(h.storage);
  assert.strictEqual(h2.settingsManager.getSettings().tutorialCompleted, true);
  assert.strictEqual(h2.engine.getState().isWelcomeOpen, false);
});

// 14. finishTutorialToChamber transitions out of training to CH-01 intro or gameplay
test('14 finishTutorialToChamber transitions cleanly to CH-01 intro when enabled', () => {
  const { engine } = createHarness();
  engine.startTutorial();
  assert.strictEqual(engine.finishTutorialToChamber(1), true);
  const st = engine.getState();
  assert.strictEqual(st.tutorialActive, false);
  assert.strictEqual(st.tutorialCompleted, true);
  assert.strictEqual(st.isChamberIntroOpen, true);
  assert.strictEqual(st.chamberIntroLevelId, 1);
});

// 15. Skip entire tutorial persists skip state
test('15 skipTutorial marks skipped, closes welcome, and suppresses repeat welcome', () => {
  const h = createHarness();
  h.engine.startTutorial();
  assert.strictEqual(h.engine.skipTutorial(), true);
  assert.strictEqual(h.engine.getState().tutorialSkipped, true);
  assert.strictEqual(h.engine.getState().currentScreen, CONFIG.SCREENS.MAIN_MENU);
  assert.strictEqual(h.settingsManager.getSettings().tutorialSkipped, true);

  const h2 = createHarness(h.storage);
  assert.strictEqual(h2.engine.getState().isWelcomeOpen, false);
});

// 16. Replay / restart tutorial resets step index cleanly
test('16 restartTutorial restarts active training at Step 1 even after completion', () => {
  const { engine, tutorialManager } = createHarness();
  tutorialManager.completeTutorial();
  assert.strictEqual(engine.restartTutorial(), true);
  assert.strictEqual(engine.getState().tutorialActive, true);
  assert.strictEqual(engine.getState().tutorialStepIndex, 0);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
});

// 17. Exiting tutorial returns to menu without erasing completion
test('17 exitTutorial cleanly ends training while preserving prior completion status', () => {
  const { engine, tutorialManager } = createHarness();
  engine.startTutorial();
  tutorialManager.completed = true;
  assert.strictEqual(engine.exitTutorial(), true);
  assert.strictEqual(engine.getState().tutorialActive, false);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.MAIN_MENU);
  assert.strictEqual(tutorialManager.isCompleted(), true);
});

// 18. Pause/resume pauses tutorial action detection cleanly
test('18 Pausing or opening settings pauses tutorial action progression', () => {
  const { engine, tutorialManager } = createHarness();
  engine.startTutorial();
  engine.continueTutorialStep(); // Step 2 (action step)
  assert.strictEqual(tutorialManager.isPaused(), false);

  engine.togglePause();
  assert.strictEqual(tutorialManager.isPaused(), true);
  assert.strictEqual(tutorialManager.recordPlayerAction('emitter_rotate', { direction: 'DOWN' }), false);
  assert.strictEqual(tutorialManager.getState().stepIndex, 1);

  engine.togglePause();
  assert.strictEqual(tutorialManager.isPaused(), false);
  assert.strictEqual(tutorialManager.recordPlayerAction('emitter_rotate', { direction: 'DOWN' }), true);
  assert.strictEqual(tutorialManager.getState().stepIndex, 2);
});

// 19. Duplicate event prevention on repeated actions
test('19 Duplicate actions for same step cannot skip two steps at once', () => {
  const { tutorialManager } = createHarness();
  tutorialManager.startTutorial();
  tutorialManager.continueStep(); // Step 2 (index 1, expects emitter_rotate)
  assert.strictEqual(tutorialManager.recordPlayerAction('emitter_rotate'), true);
  assert.strictEqual(tutorialManager.getState().stepIndex, 2); // Step 3 (expects bumper_move)
  // Duplicate emitter_rotate immediately after does nothing on Step 3
  assert.strictEqual(tutorialManager.recordPlayerAction('emitter_rotate'), false);
  assert.strictEqual(tutorialManager.getState().stepIndex, 2);
});

// 20. Corrupted storage graceful fallback
test('20 Corrupted settings storage falls back cleanly without breaking onboarding', () => {
  const storage = makeMemoryStorage();
  storage.setItem(CONFIG.STORAGE.SETTINGS_KEY, '{corrupt json!!');
  const h = createHarness(storage);
  const s = h.settingsManager.getSettings();
  assert.strictEqual(s.tutorialCompleted, false);
  assert.strictEqual(s.tutorialSkipped, false);
  assert.strictEqual(s.showOnboarding, true);
  assert.strictEqual(s.showChamberIntros, true);
  assert.strictEqual(h.engine.getState().isWelcomeOpen, true);
});

// 21. Chamber intros across all 5 levels & quick-start bypass
test('21 Chamber intro briefings exist for CH-01..CH-05 and respect showChamberIntros flag', () => {
  const { engine } = createHarness();
  for (let id = 1; id <= 5; id += 1) {
    const intro = engine.getChamberIntroData(id);
    assert.strictEqual(intro.id, id);
    assert.strictEqual(intro.code, `CH-0${id}`);
    assert.strictEqual(intro.objective.length > 10, true);
    assert.strictEqual(intro.hazard.length > 5, true);
  }

  // Disabling showChamberIntros via startChamberFromIntro skips future modal & starts gameplay directly
  engine.openChamberIntro(1);
  assert.strictEqual(engine.getState().isChamberIntroOpen, true);
  engine.startChamberFromIntro(true);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
  assert.strictEqual(engine.getState().settings.showChamberIntros, false);

  // Return to menu and openChamberIntro(1) again now jumps directly to GAMEPLAY
  engine.returnToMenu();
  engine.openChamberIntro(1);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
  assert.strictEqual(engine.getState().isChamberIntroOpen, false);
});

// 22. Direct engine.startGame backward compatibility
test('22 Direct engine.startGame(1) bypasses intro modal for test/engine compatibility', () => {
  const { engine } = createHarness();
  assert.strictEqual(engine.startGame(1), true);
  assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
  assert.strictEqual(engine.getState().isChamberIntroOpen, false);
});

// 23. UIController synchronizes onboarding overlays and tutorial HUD
test('23 UIController toggles welcome, chamber intro, tutorial HUD, and complete modal accurately', () => {
  const { engine } = createHarness();
  const ui = new UIController(CONFIG, {
    onPlay: () => engine.openChamberIntro(),
    onSelectLevel: (id) => engine.selectLevel(id),
    onTogglePause: () => engine.togglePause(),
    onReturnToMenu: () => engine.returnToMenu(),
    onNextLevel: () => engine.nextLevel(),
    onRetryLevel: () => engine.retryLevel(),
    onSettingsVisibilityChange: (open) => engine.setSettingsOpen(open),
    onSettingChange: (k, v) => engine.updateSetting(k, v),
    onResetConfirmChange: (open) => engine.setResetConfirmOpen(open),
    onConfirmResetProgress: () => engine.resetProgress(),
    onStartTutorial: () => engine.startTutorial(),
    onSkipTutorial: () => engine.skipTutorial(),
    onContinueTutorialStep: () => engine.continueTutorialStep(),
    onSkipTutorialStep: () => engine.skipTutorialStep(),
    onExitTutorial: () => engine.exitTutorial(),
    onReplayTutorial: () => engine.restartTutorial(),
    onFinishTutorialToChamber: () => engine.finishTutorialToChamber(1),
    onStartChamberFromIntro: (skipFuture) => engine.startChamberFromIntro(skipFuture),
    onCloseChamberIntro: () => engine.closeChamberIntro(),
    getChamberIntro: (id) => engine.getChamberIntroData(id),
    onUiSound: (t) => engine.playUiSound(t),
  });

  ui.sync(engine.getState());
  assert.strictEqual(domElements['welcome-screen'].classList.contains('is-hidden'), false);
  assert.strictEqual(domElements['hud-tutorial-panel'].classList.contains('is-hidden'), true);

  engine.startTutorial();
  ui.sync(engine.getState());
  assert.strictEqual(domElements['welcome-screen'].classList.contains('is-hidden'), true);
  assert.strictEqual(domElements['hud-tutorial-panel'].classList.contains('is-hidden'), false);
  assert.strictEqual(domElements['hud-tutorial-badge'].textContent, 'TRAINING 1/7');

  // Step 2 hides Continue button until player performs emitter rotation
  engine.continueTutorialStep();
  ui.sync(engine.getState());
  assert.strictEqual(domElements['hud-tutorial-badge'].textContent, 'TRAINING 2/7');
  assert.strictEqual(domElements['btn-tutorial-continue'].classList.contains('is-hidden'), true);

  // Completing through Step 7 reveals Tutorial Complete overlay and hides HUD banner
  for (let i = 0; i < 5; i += 1) {
    engine.skipTutorialStep();
  }
  ui.sync(engine.getState());
  assert.strictEqual(domElements['hud-tutorial-panel'].classList.contains('is-hidden'), true);
  assert.strictEqual(domElements['tutorial-complete-screen'].classList.contains('is-hidden'), false);
});

console.log(`ALL TUTORIAL & ONBOARDING TESTS PASSED (${passed}/${passed} suites)`);
