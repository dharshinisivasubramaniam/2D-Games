'use strict';

const assert = require('assert');

// Minimal DOM/Canvas shim for Node unit tests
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
    click() {
      (listeners.click || []).forEach((fn) => fn({ target: this }));
    },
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
    if (tag !== 'canvas') {
      return makeStubElement(tag);
    }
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
require('../js/board.js');
require('../js/entities.js');
require('../js/laser.js');
const { GameplayScene, calculateCompletionScore } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

function solveLevel1Rotation(scene) {
  const movable = scene.bumpers.find((b) => b.isMovable());
  scene.selectBumper(movable);
  scene.rotateSelectedBumper(45);
  scene.rotateSelectedBumper(45);
  return movable;
}

function runTests() {
  // 1. Receiver connection triggers completion after confirmation period
  {
    const scene = new GameplayScene(CONFIG);
    let callbackCount = 0;
    scene.setCompletionCallback(() => {
      callbackCount += 1;
    });
    scene.initializeLevel(CONFIG.LEVELS[0]);
    solveLevel1Rotation(scene);
    assert.strictEqual(scene.isReceiverConnected(), true, 'receiver is connected');
    assert.strictEqual(scene.checkLevelCompletion(), true, 'checkLevelCompletion detects valid connection');

    const delay = CONFIG.COMPLETION.CONFIRMATION_DELAY;
    scene.updateGameplay(delay + 0.02, null);
    assert.strictEqual(scene.completionState.levelCompleted, true, 'levelCompleted set after confirmation');
    assert.strictEqual(scene.completionState.completionTriggered, true, 'completionTriggered set');
    assert.strictEqual(scene.laser.successBoost, 1, 'laser brightness boosted');
    assert.ok(scene.successParticles.length > 0, 'success particle burst spawned');

    // Advance through success animation sequence
    scene.updateGameplay(CONFIG.COMPLETION.SEQUENCE_DURATION + 0.05, null);
    assert.strictEqual(callbackCount, 1, 'completion callback invoked after success sequence');
  }

  // 2. Disconnected receiver does not complete the level
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    assert.strictEqual(scene.isReceiverConnected(), false);
    assert.strictEqual(scene.checkLevelCompletion(), false);

    scene.updateGameplay(2.0, null);
    assert.strictEqual(scene.completionState.levelCompleted, false);
    assert.strictEqual(scene.completionState.completionTriggered, false);
    assert.strictEqual(scene.triggerLevelCompletion(), false, 'manual trigger rejected when disconnected');

    // Even if someone forces receiver.isConnected = true without a valid laser beam, checkLevelCompletion rejects it
    scene.receiver.isConnected = true;
    scene.receiver.active = true;
    assert.strictEqual(
      scene.checkLevelCompletion(),
      false,
      'invalid/ungrounded receiver flag must not trigger completion'
    );
  }

  // 3. Confirmation period prevents transient accidental connections
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = solveLevel1Rotation(scene);

    const halfDelay = CONFIG.COMPLETION.CONFIRMATION_DELAY * 0.5;
    scene.updateGameplay(halfDelay, null);
    assert.strictEqual(scene.completionState.isConfirming, true, 'confirming while connected');
    assert.strictEqual(scene.completionState.levelCompleted, false, 'not completed before confirmation period');

    // Break connection before confirmation delay finishes -> timer must reset
    scene.rotateSelectedBumper(45);
    scene.updateGameplay(0.05, null);
    assert.strictEqual(scene.isReceiverConnected(), false);
    assert.strictEqual(scene.completionState.isConfirming, false);
    assert.strictEqual(scene.completionState.confirmationElapsed, 0, 'transient confirmation reset');

    // Reconnect and hold for full confirmation period
    scene.rotateSelectedBumper(-45);
    scene.updateGameplay(halfDelay, null);
    assert.strictEqual(scene.completionState.levelCompleted, false, 'still confirming after reset');
    scene.updateGameplay(halfDelay + 0.05, null);
    assert.strictEqual(scene.completionState.levelCompleted, true, 'completes once full confirmation sustained');
    assert.ok(movable);
  }

  // 4. Completion triggers only once & locks bumper manipulation
  {
    const scene = new GameplayScene(CONFIG);
    let callbackCount = 0;
    scene.setCompletionCallback(() => {
      callbackCount += 1;
    });
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = solveLevel1Rotation(scene);

    scene.updateGameplay(CONFIG.COMPLETION.CONFIRMATION_DELAY + 0.02, null);
    const firstScore = scene.scoreState.finalScore;
    assert.strictEqual(scene.completionState.completionTriggered, true);

    // Attempt duplicate trigger
    assert.strictEqual(scene.triggerLevelCompletion(), false, 'duplicate triggerLevelCompletion blocked');
    assert.strictEqual(scene.scoreState.finalScore, firstScore, 'no duplicate score bonus awarded');

    // Attempt bumper manipulation after completion
    assert.strictEqual(scene.beginDrag(movable, movable.position.x, movable.position.y), false, 'drag locked after completion');
    scene.selectBumper(movable);
    assert.strictEqual(scene.rotateSelectedBumper(45), false, 'rotation locked after completion');
    assert.strictEqual(movable.rotation, 135, 'bumper rotation unchanged after completion');

    // Advance multiple frames past sequence duration
    scene.updateGameplay(CONFIG.COMPLETION.SEQUENCE_DURATION + 0.1, null);
    scene.updateGameplay(1.0, null);
    assert.strictEqual(callbackCount, 1, 'completion sequence callback fires exactly once');
  }

  // 5. Score calculation is correct
  {
    const custom = calculateCompletionScore(
      { successfulMoves: 3, successfulRotations: 4 },
      { INITIAL_SCORE: 100, MOVE_POINTS: 50, ROTATION_POINTS: 25, COMPLETION_BONUS: 500 },
      true
    );
    assert.strictEqual(custom, 100 + 3 * 50 + 4 * 25 + 500);

    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());

    // 1 valid move to (2,1) -> 1 valid move back to (1,1) -> 2 valid rotations (+45, +45)
    const c21 = scene.board.gridToScreen(2, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c21.centerX, c21.centerY);
    scene.commitDrag();

    const c11 = scene.board.gridToScreen(1, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c11.centerX, c11.centerY);
    scene.commitDrag();

    scene.selectBumper(movable);
    scene.rotateSelectedBumper(45);
    scene.rotateSelectedBumper(45);

    assert.strictEqual(scene.scoreState.successfulMoves, 2);
    assert.strictEqual(scene.scoreState.successfulRotations, 2);

    scene.updateGameplay(CONFIG.COMPLETION.CONFIRMATION_DELAY + 0.02, null);
    const expected =
      CONFIG.SCORING.INITIAL_SCORE +
      2 * CONFIG.SCORING.MOVE_POINTS +
      2 * CONFIG.SCORING.ROTATION_POINTS +
      CONFIG.SCORING.COMPLETION_BONUS;
    assert.strictEqual(scene.scoreState.finalScore, expected, 'scene finalScore matches formula');
  }

  // 6. Invalid movements and fixed bumper rotations do not earn points
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());
    const fixed = scene.bumpers.find((b) => !b.isMovable());

    // Invalid move into chasm (col 4, row 1)
    const chasmCoords = scene.board.gridToScreen(4, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(chasmCoords.centerX, chasmCoords.centerY);
    assert.strictEqual(scene.dragState.isValid, false);
    scene.commitDrag();
    assert.strictEqual(scene.scoreState.successfulMoves, 0, 'chasm drop awards 0 moves');
    assert.strictEqual(scene.scoreState.currentScore, CONFIG.SCORING.INITIAL_SCORE);

    // Invalid move onto occupied receiver cell (7, 3)
    const rxCoords = scene.board.gridToScreen(7, 3);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(rxCoords.centerX, rxCoords.centerY);
    assert.strictEqual(scene.dragState.isValid, false);
    scene.commitDrag();
    assert.strictEqual(scene.scoreState.successfulMoves, 0, 'occupied drop awards 0 moves');

    // Invalid move out of bounds
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(10, 10);
    assert.strictEqual(scene.dragState.isValid, false);
    scene.commitDrag();
    assert.strictEqual(scene.scoreState.successfulMoves, 0, 'out-of-bounds drop awards 0 moves');

    // Attempt to select/rotate fixed bumper
    scene.selectBumper(fixed);
    assert.strictEqual(scene.rotateSelectedBumper(45), false);
    assert.strictEqual(scene.scoreState.successfulRotations, 0, 'fixed bumper awards 0 rotations');
  }

  // 7. Cancelled movements and same-cell drops do not earn points
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());
    const c21 = scene.board.gridToScreen(2, 1);

    // Drag to valid cell then cancelDrag() (e.g., Escape)
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c21.centerX, c21.centerY);
    assert.strictEqual(scene.dragState.isValid, true);
    scene.cancelDrag();
    assert.strictEqual(movable.position.col, 1, 'cancelled drag keeps original col');
    assert.strictEqual(scene.scoreState.successfulMoves, 0, 'cancelled drag awards 0 moves');

    // Drag and release on the exact same cell
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(movable.position.x, movable.position.y);
    scene.commitDrag();
    assert.strictEqual(scene.scoreState.successfulMoves, 0, 'same-cell drop awards 0 moves');
  }

  // 8. Replay resets all gameplay state and preserves unlocked levels
  {
    const canvas = document.createElement('canvas');
    const scene = new GameplayScene(CONFIG);
    const engine = new GameEngine(canvas, CONFIG, null, scene);
    engine.init(() => {});
    engine.startGame(1);

    const movable = scene.bumpers.find((b) => b.isMovable());
    const c21 = scene.board.gridToScreen(2, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c21.centerX, c21.centerY);
    scene.commitDrag();

    const c11 = scene.board.gridToScreen(1, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c11.centerX, c11.centerY);
    scene.commitDrag();

    solveLevel1Rotation(scene);
    engine.update(CONFIG.COMPLETION.CONFIRMATION_DELAY + 0.05);
    engine.update(CONFIG.COMPLETION.SEQUENCE_DURATION + 0.05);

    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.LEVEL_COMPLETE);
    assert.strictEqual(engine.getState().levelCompleted, true);
    assert.deepStrictEqual(engine.getState().unlockedLevels, [1], 'unlockedLevels unchanged');

    // Pause and Settings cannot interfere while completed
    engine.togglePause();
    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.LEVEL_COMPLETE);
    engine.setSettingsOpen(true);
    assert.strictEqual(engine.getState().isSettingsOpen, false);

    // Replay resets everything cleanly
    engine.retryLevel();
    const afterReplay = engine.getState();
    assert.strictEqual(afterReplay.currentScreen, CONFIG.SCREENS.GAMEPLAY);
    assert.strictEqual(afterReplay.levelCompleted, false);
    assert.strictEqual(afterReplay.completionTriggered, false);
    assert.strictEqual(afterReplay.completionTime, 0);
    assert.strictEqual(afterReplay.finalScore, 0);
    assert.strictEqual(afterReplay.successfulMoves, 0);
    assert.strictEqual(afterReplay.successfulRotations, 0);
    assert.strictEqual(afterReplay.score, CONFIG.SCORING.INITIAL_SCORE);
    assert.strictEqual(afterReplay.targetConnected, false);
    assert.deepStrictEqual(afterReplay.unlockedLevels, [1]);

    assert.strictEqual(scene.bumpers[0].position.col, 1);
    assert.strictEqual(scene.bumpers[0].position.row, 1);
    assert.strictEqual(scene.bumpers[0].rotation, 45, 'bumper rotation reset to initial');
    assert.strictEqual(scene.isReceiverConnected(), false, 'receiver reset');
    assert.strictEqual(scene.laser.successBoost, 0, 'laser boost cleared');
    assert.strictEqual(scene.successParticles.length, 0, 'success particles cleared');
    assert.strictEqual(scene.isInputLocked(), false, 'normal gameplay input restored');
    engine.destroy();
  }

  // 9. Completion screen displays correct information
  {
    const ui = new UIController(CONFIG, {
      onPlay() {},
      onSelectLevel() {},
      onTogglePause() {},
      onReturnToMenu() {},
      onNextLevel() {},
      onRetryLevel() {},
      onSettingsVisibilityChange() {},
      onSettingChange() {},
    });

    const state = CONFIG.createInitialState();
    state.currentScreen = CONFIG.SCREENS.LEVEL_COMPLETE;
    state.currentLevel = 1;
    state.levelCompleted = true;
    state.completionTriggered = true;
    state.finalScore = 625;
    state.successfulMoves = 1;
    state.successfulRotations = 3;
    state.score = 625;
    ui.sync(state);

    assert.strictEqual(
      domElements['level-complete-screen'].classList.contains('is-hidden'),
      false,
      'completion overlay visible'
    );
    assert.strictEqual(
      domElements['complete-chamber-label'].textContent,
      'CH-01 // Tube Array I'
    );
    assert.strictEqual(domElements['complete-final-score'].textContent, '0625');
    assert.strictEqual(domElements['complete-moves'].textContent, '1');
    assert.strictEqual(domElements['complete-rotations'].textContent, '3');
    assert.ok(
      domElements['complete-status-text'].textContent.includes('COMPLETED'),
      'completion status displayed'
    );
    assert.strictEqual(
      domElements['btn-next-level'].disabled,
      true,
      'NEXT CHAMBER remains disabled placeholder'
    );
    assert.strictEqual(domElements['btn-pause'].disabled, true, 'Pause disabled on completion');
  }

  // 10. Existing level configurations remain intact
  {
    assert.strictEqual(CONFIG.LEVELS.length, 5);
    assert.deepStrictEqual(
      CONFIG.LEVELS.map((l) => ({
        id: l.id,
        code: l.code,
        rows: l.board.rows,
        cols: l.board.cols,
        rxCol: l.receiver.col,
        rxRow: l.receiver.row,
      })),
      [
        { id: 1, code: 'CH-01', rows: 5, cols: 9, rxCol: 7, rxRow: 3 },
        { id: 2, code: 'CH-02', rows: 6, cols: 10, rxCol: 9, rxRow: 4 },
        { id: 3, code: 'CH-03', rows: 7, cols: 11, rxCol: 5, rxRow: 4 },
        { id: 4, code: 'CH-04', rows: 7, cols: 12, rxCol: 10, rxRow: 2 },
        { id: 5, code: 'CH-05', rows: 8, cols: 12, rxCol: 10, rxRow: 7 },
      ]
    );
    assert.deepStrictEqual(CONFIG.createInitialState().unlockedLevels, [1]);
  }

  console.log('ALL_COMPLETION_TESTS_PASSED (10 test suites)');
}

runTests();
