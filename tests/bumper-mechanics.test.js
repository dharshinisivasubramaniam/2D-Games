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
const { ProgressManager } = require('../js/storage.js');
require('../js/input.js');
require('../js/board.js');
const {
  Bumper,
  GlassAnode,
  validateBumperPlacement,
} = require('../js/entities.js');
require('../js/laser.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

function assertNear(actual, expected, eps, msg) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg}: expected ${expected} +/- ${eps}, got ${actual}`
  );
}

function makeFakeInput() {
  const pointer = {
    x: 0,
    y: 0,
    pressX: 0,
    pressY: 0,
    insideCanvas: true,
    isDown: false,
    justPressed: false,
    justReleased: false,
    button: -1,
  };
  const keysDown = new Set();
  const justPressed = new Set();
  let shift = false;
  let cursor = 'default';

  return {
    pointer,
    attach() {},
    detach() {},
    destroy() {},
    setEscapeHandler() {},
    getPointer() { return pointer; },
    isKeyDown(c) { return keysDown.has(c); },
    wasKeyJustPressed(c) { return justPressed.has(c); },
    isShiftDown() { return shift; },
    setCursor(c) { cursor = c; },
    getCursor() { return cursor; },
    pressPointer(x, y) {
      pointer.insideCanvas = true;
      pointer.x = x;
      pointer.y = y;
      pointer.pressX = x;
      pointer.pressY = y;
      pointer.isDown = true;
      pointer.justPressed = true;
      pointer.justReleased = false;
      pointer.button = 0;
    },
    movePointer(x, y) {
      pointer.insideCanvas = true;
      pointer.x = x;
      pointer.y = y;
      pointer.justPressed = false;
    },
    releasePointer(x, y) {
      pointer.insideCanvas = true;
      pointer.x = x;
      pointer.y = y;
      pointer.isDown = false;
      pointer.justPressed = false;
      pointer.justReleased = true;
      pointer.button = 0;
    },
    tapKey(code, isShift = false) {
      shift = isShift;
      keysDown.add(code);
      justPressed.add(code);
    },
    clearTransient() {
      pointer.justPressed = false;
      pointer.justReleased = false;
      justPressed.clear();
      keysDown.clear();
      shift = false;
    },
    resetTransientState() {
      this.clearTransient();
      pointer.isDown = false;
    },
    endFrame() {
      this.clearTransient();
    },
  };
}

function runTests() {
  // 1 & 2. Bumper rotation in both directions, increment accuracy & smooth visual interpolation
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();
    const movable = scene.bumpers.find((b) => b.isMovable());
    assert.ok(movable, 'CH-01 has movable bumper');
    assert.strictEqual(movable.id, 'BMP-01');
    const startRot = movable.rotation; // 45
    const step = CONFIG.INTERACTION.BUMPER_ROTATION_STEP_DEG; // 45

    scene.selectBumper(movable);
    input.tapKey('KeyR', false);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(movable.rotation, (startRot + step) % 360, 'R rotates CW by configured increment');
    assert.ok(movable.visualRotation !== movable.rotation, 'visualRotation animates smoothly');

    // Finish smooth interpolation without overshoot
    movable.update(0.25);
    assertNear(movable.visualRotation, movable.rotation, 1e-6, 'visualRotation converges cleanly');

    // Shift + R rotates CCW by exact configured increment
    input.tapKey('KeyR', true);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(movable.rotation, startRot, 'Shift+R rotates CCW by configured increment');
    assert.strictEqual(scene.scoreState.successfulRotations, 2);
  }

  // 3 & 4. Locked bumper rotation & movement prevention (both fixed and dynamically locked)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();
    const fixed = scene.bumpers.find((b) => b.isLocked());
    const movable = scene.bumpers.find((b) => b.isMovable());
    assert.ok(fixed, 'fixed bumper is locked');

    // Clicking locked fixed bumper selects it for HUD feedback but blocks drag & rotation
    input.pressPointer(fixed.position.x, fixed.position.y);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(scene.selectedBumper, fixed);
    assert.strictEqual(scene.dragState.active, false);
    assert.strictEqual(input.getCursor(), 'not-allowed');
    assert.strictEqual(scene.getBumperSummary().locked, true);
    assert.strictEqual(scene.getBumperSummary().placementStatus, 'LOCKED');

    input.tapKey('KeyR', false);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(fixed.rotation, 45, 'locked fixed bumper must not rotate');
    assert.strictEqual(scene.scoreState.successfulRotations, 0);

    // Dynamically lock movable bumper -> cannot move or rotate
    movable.setLocked(true);
    assert.strictEqual(movable.isLocked(), true);
    assert.strictEqual(movable.isMovable(), false);
    assert.strictEqual(scene.beginDrag(movable, movable.position.x, movable.position.y), false);
    const moveRes = scene.moveBumperTo(movable, 2, 1);
    assert.strictEqual(moveRes.valid, false);
    assert.strictEqual(moveRes.reason, 'LOCKED');
    assert.strictEqual(movable.position.col, 1);
    assert.strictEqual(movable.position.row, 1);

    scene.selectBumper(movable);
    assert.strictEqual(scene.rotateSelectedBumper(45), false);
    assert.strictEqual(movable.rotation, 45, 'dynamically locked movable bumper must not rotate');

    movable.setLocked(false);
    assert.strictEqual(movable.isLocked(), false);
    assert.strictEqual(scene.rotateSelectedBumper(45), true);
  }

  // 5, 6, 7, 8, 9. Valid placement, invalid rejection, overlap prevention, boundaries & restoration
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();
    const movable = scene.bumpers.find((b) => b.isMovable());
    const fixed = scene.bumpers.find((b) => b.isLocked());

    // Valid move from (1,1) -> (2,2)
    const validRes = scene.moveBumperTo(movable, 2, 2);
    assert.strictEqual(validRes.valid, true);
    assert.strictEqual(validRes.moved, true);
    assert.strictEqual(movable.position.col, 2);
    assert.strictEqual(movable.position.row, 2);
    assert.strictEqual(scene.scoreState.successfulMoves, 1);

    // Reject overlap onto fixed bumper (7,1)
    const overlapBumper = scene.moveBumperTo(movable, fixed.position.col, fixed.position.row);
    assert.strictEqual(overlapBumper.valid, false);
    assert.strictEqual(overlapBumper.reason, 'OCCUPIED');
    assert.strictEqual(movable.position.col, 2);
    assert.strictEqual(movable.position.row, 2);

    // Reject overlap onto emitter (1,3), receiver (7,3), anode (1,0)
    assert.strictEqual(scene.moveBumperTo(movable, 1, 3).reason, 'OCCUPIED');
    assert.strictEqual(scene.moveBumperTo(movable, 7, 3).reason, 'OCCUPIED');
    assert.strictEqual(scene.moveBumperTo(movable, 1, 0).reason, 'OCCUPIED');

    // Reject chasm cell (4,2)
    const chasmRes = scene.moveBumperTo(movable, 4, 2);
    assert.strictEqual(chasmRes.valid, false);
    assert.strictEqual(chasmRes.reason, 'CHASM');
    assert.strictEqual(movable.position.col, 2);
    assert.strictEqual(movable.position.row, 2);

    // Reject board out-of-bounds
    assert.strictEqual(scene.moveBumperTo(movable, -1, 2).reason, 'OUT_OF_BOUNDS');
    assert.strictEqual(scene.moveBumperTo(movable, 99, 2).reason, 'OUT_OF_BOUNDS');
    assert.strictEqual(scene.moveBumperTo(movable, 2, 99).reason, 'OUT_OF_BOUNDS');

    // Drag onto chasm via pointer -> previous position restored + feedback surfaced
    const p22 = scene.board.gridToScreen(2, 2);
    const pChasm = scene.board.gridToScreen(4, 2);
    input.pressPointer(p22.centerX, p22.centerY);
    scene.updateGameplay(0.016, input);
    input.movePointer(pChasm.centerX, pChasm.centerY);
    scene.updateGameplay(0.016, input);
    assert.strictEqual(scene.dragState.active, true);
    assert.strictEqual(scene.dragState.isValid, false);
    assert.strictEqual(scene.dragState.reason, 'CHASM');

    input.releasePointer(pChasm.centerX, pChasm.centerY);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(movable.position.col, 2, 'drag invalid drop restores previous col');
    assert.strictEqual(movable.position.row, 2, 'drag invalid drop restores previous row');
    assertNear(movable.position.x, p22.centerX, 1e-6, 'restored screen X');
    assertNear(movable.position.y, p22.centerY, 1e-6, 'restored screen Y');
    assert.strictEqual(scene.scoreState.successfulMoves, 1, 'invalid drop does not add score');
    assert.strictEqual(scene.getBumperSummary().placementStatus, 'CHASM');
  }

  // 10. Reflection preview direction (selected & dragging) and inactive hiding
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable()); // (1,1), rot 45 -> beam hits UP, reflects LEFT (-1,0)

    assert.strictEqual(scene.getBumperReflectionPreview(), null, 'preview hidden when nothing selected');

    scene.selectBumper(movable);
    let preview = scene.getBumperReflectionPreview();
    assert.ok(preview && preview.active && preview.hasBeamHit, 'preview active & detects beam hit');
    assertNear(preview.outgoingDir.x, -1, 1e-5, '45-deg bumper reflects UP to LEFT (-1)');
    assertNear(preview.outgoingDir.y, 0, 1e-5, '45-deg bumper reflects UP to LEFT (0)');
    assert.strictEqual(preview.outgoingAngleDeg, 180);

    // Rotate bumper +90 to 135 -> reflects UP to RIGHT (+1,0)
    scene.rotateSelectedBumper(90);
    preview = scene.getBumperReflectionPreview();
    assert.ok(preview && preview.hasBeamHit);
    assertNear(preview.outgoingDir.x, 1, 1e-5, '135-deg bumper reflects UP to RIGHT (+1)');
    assertNear(preview.outgoingDir.y, 0, 1e-5, '135-deg bumper reflects UP to RIGHT (0)');
    assert.strictEqual(preview.outgoingAngleDeg, 0);

    // Candidate preview while dragging to another row along col=1
    const cand = scene.board.gridToScreen(1, 2);
    const dragPreview = scene.getBumperReflectionPreview(movable, {
      x: cand.centerX,
      y: cand.centerY,
      isValid: true,
    });
    assert.ok(dragPreview && dragPreview.hasBeamHit, 'drag preview predicts reflection at candidate cell');
    assertNear(dragPreview.hitPoint.y, cand.centerY, 20, 'drag preview hit near candidate Y');

    // When deselected, preview disappears
    scene.clearSelection();
    assert.strictEqual(scene.getBumperReflectionPreview(), null);
  }

  // 11, 12, 13, 14. Laser retracing (move & rotate), receiver sync & glass anode exposure sync
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());

    // Initially UP hits (1,1) at 45° -> reflects LEFT away from anode at (1,0) & away from receiver
    assert.strictEqual(scene.isReceiverConnected(), false);
    assert.strictEqual(scene.anodes[0].heatExposure, 0);

    // Rotate (1,1) to 135° -> beam routes UP -> RIGHT -> (7,1) fixed -> DOWN -> Receiver (7,3)
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90);
    assert.strictEqual(scene.isReceiverConnected(), true, 'rotation immediately aligns beam to receiver');
    assert.ok(scene.laser.segments.length >= 3, 'laser retraced all 3 segments');

    // Move bumper off beam path to (2,2) -> beam goes straight UP into anode (1,0) and receiver disconnects
    scene.moveBumperTo(movable, 2, 2);
    assert.strictEqual(scene.isReceiverConnected(), false, 'move immediately disconnects receiver');
    assert.strictEqual(scene.anodes[0].heatExposure, 1, 'move exposes glass anode at (1,0) immediately');

    // Move bumper back to (1,1) -> blocks anode exposure and restores receiver link immediately
    scene.moveBumperTo(movable, 1, 1);
    assert.strictEqual(scene.anodes[0].heatExposure, 0, 'moving bumper back clears anode exposure');
    assert.strictEqual(scene.isReceiverConnected(), true, 'moving bumper back restores receiver connection');
  }

  // 15. Selection, deselection, HUD integration, pause/completion lock & all 5 chambers
  {
    // Confirm all 5 chambers load cleanly with valid bumper IDs and constraints
    for (const lvl of CONFIG.LEVELS) {
      const s = new GameplayScene(CONFIG);
      s.initializeLevel(lvl);
      assert.ok(s.bumpers.length >= 2, `Level ${lvl.id} loaded bumpers`);
      assert.ok(s.bumpers.some((b) => b.isMovable()), `Level ${lvl.id} has movable bumper`);
      assert.ok(s.bumpers.some((b) => b.isLocked()), `Level ${lvl.id} has locked/fixed bumper`);
    }

    const pm = new ProgressManager(CONFIG, makeMemoryStorage());
    const scene = new GameplayScene(CONFIG);
    const canvas = global.document.createElement('canvas');
    const fakeInput = makeFakeInput();
    const engine = new GameEngine(canvas, CONFIG, fakeInput, scene, pm);
    const ui = new UIController(CONFIG, {
      onPlay: () => engine.startGame(),
      onSelectLevel: (id) => engine.selectLevel(id),
      onSettingsVisibilityChange: (open) => engine.setSettingsOpen(open),
      onTogglePause: () => engine.togglePause(),
      onReturnToMenu: () => engine.returnToMenu(),
      onRetryLevel: () => engine.retryLevel(),
      onNextLevel: () => engine.goToNextLevel(),
      onSettingChange: (k, v) => engine.updateSetting(k, v),
      onResetConfirmChange: (o) => engine.setResetConfirmOpen(o),
      onConfirmResetProgress: () => engine.resetSavedProgress(),
    });
    engine.init((s) => ui.sync(s));
    engine.startGame(1);

    const movable = scene.bumpers.find((b) => b.isMovable());
    fakeInput.pressPointer(movable.position.x, movable.position.y);
    engine.update(0.016);
    fakeInput.releasePointer(movable.position.x, movable.position.y);
    engine.update(0.016);

    assert.strictEqual(engine.getState().bumperSelected, true);
    assert.strictEqual(engine.getState().bumperId, 'BMP-01');
    assert.strictEqual(getOrCreateEl('hud-bumper-panel').classList.contains('is-hidden'), false);
    assert.strictEqual(getOrCreateEl('hud-bumper-id').textContent, 'BMP-01');
    assert.strictEqual(getOrCreateEl('hud-bumper-lock').textContent, 'MOVABLE');

    // Selecting emitter deselects bumper HUD cleanly
    scene.selectEmitter();
    engine.syncGameplayTelemetry(false);
    assert.strictEqual(getOrCreateEl('hud-bumper-panel').classList.contains('is-hidden'), true);
    assert.strictEqual(getOrCreateEl('hud-emitter-panel').classList.contains('is-hidden'), false);

    // Pause hides gameplay HUD & reflection preview and blocks rotation
    scene.selectBumper(movable);
    engine.syncGameplayTelemetry(false);
    engine.togglePause();
    assert.strictEqual(scene.isGameplayActive(), false);
    assert.strictEqual(getOrCreateEl('hud-bumper-panel').classList.contains('is-hidden'), true);
    fakeInput.tapKey('KeyR');
    engine.update(0.016);
    assert.strictEqual(movable.rotation, 45, 'paused gameplay prevents bumper rotation');

    engine.destroy();
  }

  console.log('ALL BUMPER MECHANICS TESTS PASSED (15/15 suites)');
}

runTests();
