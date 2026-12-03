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
  EMITTER_DIRECTIONS,
  DIRECTION_TO_RAD,
  LaserEmitter,
  TargetReceiver,
  GlassAnode,
} = require('../js/entities.js');
require('../js/laser.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

const { InputManager } = global.LaserViaduct;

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
  // 1. Initial emitter direction
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    assert.ok(scene.emitter, 'emitter initialized');
    assert.strictEqual(scene.emitter.getDirectionName(), 'UP');
    assert.strictEqual(scene.emitter.getAngleDeg(), 270);
    assert.strictEqual(scene.isEmitterSelected(), false);
    assertNear(scene.emitter.visualRotation, scene.emitter.rotation, 1e-6, 'initial visual rotation synced');
  }

  // 2. Emitter selection
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const bumper = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(bumper);
    assert.strictEqual(scene.selectedBumper, bumper);

    const selected = scene.selectEmitter();
    assert.strictEqual(selected, true);
    assert.strictEqual(scene.isEmitterSelected(), true);
    assert.strictEqual(scene.emitter.isSelected, true);
    assert.strictEqual(scene.selectedBumper, null, 'selecting emitter deselects bumper');
    assert.strictEqual(bumper.isSelected, false);
  }

  // 3. Emitter deselection (via method, clicking empty space, clicking bumper, Escape)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();

    scene.selectEmitter();
    assert.strictEqual(scene.deselectEmitter(), true);
    assert.strictEqual(scene.isEmitterSelected(), false);

    // Click emitter -> selects, then click empty cell -> deselects
    scene.selectEmitter();
    const emptyCoords = scene.board.gridToScreen(0, 0);
    input.pressPointer(emptyCoords.centerX, emptyCoords.centerY);
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(scene.isEmitterSelected(), false, 'clicking empty space deselects emitter');

    // Escape deselects emitter before pausing
    scene.selectEmitter();
    assert.strictEqual(scene.handleEscape(), true);
    assert.strictEqual(scene.isEmitterSelected(), false, 'Escape deselects emitter');
    assert.strictEqual(scene.handleEscape(), false, 'subsequent Escape falls through to pause');
  }

  // 4. Emitter hit detection (and prevention of accidental bumper selection / dragging)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();
    const ex = scene.emitter.position.x;
    const ey = scene.emitter.position.y;

    assert.strictEqual(scene.emitter.containsPoint(ex, ey), true);
    assert.strictEqual(scene.containsPoint(ex + 5, ey - 5), true);
    assert.strictEqual(scene.containsPoint(ex + 200, ey + 200), false);

    // Clicking emitter selects emitter, cursor pointer, cannot drag emitter
    input.pressPointer(ex, ey);
    scene.updateGameplay(0.016, input);
    assert.strictEqual(scene.isEmitterSelected(), true);
    assert.strictEqual(scene.dragState.active, false, 'emitter click must not trigger bumper drag');
    assert.strictEqual(input.getCursor(), 'pointer');

    input.movePointer(ex + 120, ey);
    scene.updateGameplay(0.016, input);
    input.releasePointer(ex + 120, ey);
    scene.updateGameplay(0.016, input);
    assert.strictEqual(scene.emitter.position.x, ex, 'emitter screen X cannot be dragged');
    assert.strictEqual(scene.emitter.position.y, ey, 'emitter screen Y cannot be dragged');
  }

  // 5. All eight directional vectors
  {
    const emitter = new LaserEmitter({ col: 2, row: 2, direction: 'RIGHT' });
    const expectedVectors = {
      RIGHT: { x: 1, y: 0 },
      DOWN_RIGHT: { x: Math.SQRT1_2, y: Math.SQRT1_2 },
      DOWN: { x: 0, y: 1 },
      DOWN_LEFT: { x: -Math.SQRT1_2, y: Math.SQRT1_2 },
      LEFT: { x: -1, y: 0 },
      UP_LEFT: { x: -Math.SQRT1_2, y: -Math.SQRT1_2 },
      UP: { x: 0, y: -1 },
      UP_RIGHT: { x: Math.SQRT1_2, y: -Math.SQRT1_2 },
    };

    for (const dir of EMITTER_DIRECTIONS) {
      emitter.setDirection(dir, true);
      const v = emitter.getDirectionVector();
      assertNear(Math.hypot(v.x, v.y), 1, 1e-6, `${dir} normalized`);
      assertNear(v.x, expectedVectors[dir].x, 1e-6, `${dir} vx`);
      assertNear(v.y, expectedVectors[dir].y, 1e-6, `${dir} vy`);
      assert.strictEqual(emitter.getDirectionName(), dir);
    }
  }

  // 6. Clockwise 45-degree rotation (rotateSelectedEmitter & E key)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]); // starts UP (270)
    const input = makeFakeInput();
    scene.selectEmitter();

    const expectedCycleCW = [
      'UP_RIGHT',
      'RIGHT',
      'DOWN_RIGHT',
      'DOWN',
      'DOWN_LEFT',
      'LEFT',
      'UP_LEFT',
      'UP',
    ];
    for (const expectedDir of expectedCycleCW) {
      input.tapKey('KeyE');
      scene.updateGameplay(0.016, input);
      input.clearTransient();
      assert.strictEqual(scene.emitter.getDirectionName(), expectedDir);
    }
  }

  // 7. Counterclockwise 45-degree rotation (Q key)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]); // starts UP (270)
    const input = makeFakeInput();
    scene.selectEmitter();

    const expectedCycleCCW = [
      'UP_LEFT',
      'LEFT',
      'DOWN_LEFT',
      'DOWN',
      'DOWN_RIGHT',
      'RIGHT',
      'UP_RIGHT',
      'UP',
    ];
    for (const expectedDir of expectedCycleCCW) {
      input.tapKey('KeyQ');
      scene.updateGameplay(0.016, input);
      input.clearTransient();
      assert.strictEqual(scene.emitter.getDirectionName(), expectedDir);
    }

    // Arrow key direct alignment should work cleanly without altering R bumper behavior
    input.tapKey('ArrowRight');
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(scene.emitter.getDirectionName(), 'RIGHT');
  }

  // 8. Direction normalization & R bumper non-conflict
  {
    const emitter = new LaserEmitter({ col: 1, row: 1, direction: 'RIGHT' });
    emitter.rotateBy(360 + 45);
    assert.strictEqual(emitter.getDirectionName(), 'DOWN_RIGHT');
    assert.strictEqual(emitter.getAngleDeg(), 45);

    emitter.rotateBy(-90);
    assert.strictEqual(emitter.getDirectionName(), 'UP_RIGHT');
    assert.strictEqual(emitter.getAngleDeg(), 315);

    // Verify KeyR does NOT rotate selected emitter, only Q/E do
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const input = makeFakeInput();
    scene.selectEmitter();
    input.tapKey('KeyR');
    scene.updateGameplay(0.016, input);
    input.clearTransient();
    assert.strictEqual(scene.emitter.getDirectionName(), 'UP', 'R must not rotate emitter');
  }

  // 9. Smooth visual rotation interpolation (exact logical, smooth shortest-path visual, no overshoot)
  {
    const emitter = new LaserEmitter({
      col: 1,
      row: 1,
      direction: 'UP_LEFT', // -135 deg
      rotationAnimSpeed: 180, // deg/s
    });
    const startVisual = emitter.visualRotation;
    emitter.rotateBy(-45); // to LEFT (PI / -PI)
    assert.strictEqual(emitter.getDirectionName(), 'LEFT');
    assertNear(emitter.getDirectionVector().x, -1, 1e-6, 'logical vector immediate');

    // Halfway (~0.125s at 180 deg/s covers 22.5 deg out of 45 deg)
    emitter.update(0.125);
    assert.ok(emitter.visualRotation !== startVisual, 'visual rotation advances');
    assert.ok(emitter.visualRotation !== emitter.rotation, 'visual rotation still interpolating partway');

    // Finish step and verify zero overshoot
    emitter.update(0.5);
    assertNear(emitter.visualRotation, emitter.rotation, 1e-6, 'visual rotation settles cleanly');

    // Rapid wrap across +/-PI boundary (RIGHT -> UP_RIGHT via -45)
    emitter.setDirection('RIGHT', true);
    emitter.rotateBy(-45); // target = -PI/4
    emitter.update(0.125);
    assert.ok(
      emitter.visualRotation < 0 && emitter.visualRotation >= -Math.PI * 0.25 - 1e-6,
      'shortest path rotates negatively without wrapping long way'
    );
  }

  // 10. Laser beam retracing after emitter rotation (and no score awarded)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const initialSeg = { ...scene.laser.segments[0] };
    const initDx = initialSeg.endX - initialSeg.startX;
    const initDy = initialSeg.endY - initialSeg.startY;
    const initLen = Math.hypot(initDx, initDy) || 1;
    const initialScore = scene.scoreState.currentScore;
    scene.selectEmitter();
    scene.rotateSelectedEmitter(45); // UP -> UP_RIGHT

    assert.ok(scene.laser.segments.length >= 1);
    const updatedSeg = scene.laser.segments[0];
    const updDx = updatedSeg.endX - updatedSeg.startX;
    const updDy = updatedSeg.endY - updatedSeg.startY;
    const updLen = Math.hypot(updDx, updDy) || 1;
    assert.ok(
      Math.abs(updDx / updLen - initDx / initLen) > 0.1 ||
      Math.abs(updDy / updLen - initDy / initLen) > 0.1,
      'laser beam retraces along new emitter direction'
    );
    assert.strictEqual(scene.scoreState.currentScore, initialScore, 'emitter rotation awards no score');
  }

  // 11. Receiver connection compatibility & confirmation reset
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());
    assert.ok(movable, 'CH-01 has movable bumper');
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90); // 45 -> 135 connects CH-01 beam UP -> RIGHT -> DOWN -> receiver
    assert.strictEqual(scene.isReceiverConnected(), true, 'CH-01 beam hits receiver when bumper aligned');

    // Confirm partway then rotate emitter away -> confirmation resets and receiver disconnects
    scene.updateGameplay(0.2, makeFakeInput());
    assert.strictEqual(scene.completionState.isConfirming, true);

    scene.selectEmitter();
    scene.rotateSelectedEmitter(45); // off-target
    assert.strictEqual(scene.isReceiverConnected(), false, 'receiver disconnects when emitter rotates off-target');
    scene.updateGameplay(0.016, makeFakeInput());
    assert.strictEqual(scene.completionState.isConfirming, false, 'confirmation timer resets cleanly');

    // Rotate emitter back to UP -> receiver reconnects
    scene.rotateSelectedEmitter(-45);
    assert.strictEqual(scene.isReceiverConnected(), true, 'receiver reconnects when emitter realigned');
  }

  // 12. Thermal anode exposure compatibility
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    // Put an anode directly to the RIGHT of CH-01 emitter (emitter col=1,row=3)
    const anode = new GlassAnode({
      col: 2,
      row: 3,
      heatingRate: 30,
      coolingRate: 15,
    });
    anode.syncScreenPosition(scene.board);
    scene.anodes = [anode];
    scene.entities.push(anode);
    scene.retraceLaser();
    assert.strictEqual(anode.heatExposure, 0, 'not exposed when emitter aims UP');

    scene.selectEmitter();
    scene.alignSelectedEmitter('RIGHT');
    assert.strictEqual(anode.heatExposure, 1, 'exposed when emitter aims toward anode');
    scene.updateThermalState(1.0);
    assert.ok(anode.temperature > anode.ambientTemperature, 'anode heats up from rotated emitter beam');

    scene.alignSelectedEmitter('DOWN');
    assert.strictEqual(anode.heatExposure, 0, 'exposure stops when emitter aims away');
  }

  // 13. Unchanged emitter position
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[2]);
    const origCol = scene.emitter.position.col;
    const origRow = scene.emitter.position.row;
    const origX = scene.emitter.position.x;
    const origY = scene.emitter.position.y;

    scene.selectEmitter();
    for (let i = 0; i < 8; i++) {
      scene.rotateSelectedEmitter(45);
      assert.strictEqual(scene.emitter.position.col, origCol);
      assert.strictEqual(scene.emitter.position.row, origRow);
      assert.strictEqual(scene.emitter.position.x, origX);
      assert.strictEqual(scene.emitter.position.y, origY);
    }
  }

  // 14. Input lock during pause (+ telemetry / UI contextual panel sync)
  {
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

    // Select emitter -> HUD panel visible & shows UP / 270°
    fakeInput.pressPointer(scene.emitter.position.x, scene.emitter.position.y);
    engine.update(0.016);
    assert.strictEqual(engine.getState().emitterSelected, true);
    assert.strictEqual(engine.getState().emitterDirection, 'UP');
    assert.strictEqual(engine.getState().emitterAngleDeg, 270);
    assert.strictEqual(getOrCreateEl('hud-emitter-panel').classList.contains('is-hidden'), false);
    assert.strictEqual(getOrCreateEl('hud-emitter-direction').textContent, 'UP');
    assert.strictEqual(getOrCreateEl('hud-emitter-angle').textContent, '270°');

    // Escape deselects emitter FIRST before pausing
    engine.handleEscapeKey();
    assert.strictEqual(engine.getState().emitterSelected, false);
    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.GAMEPLAY);
    assert.strictEqual(getOrCreateEl('hud-emitter-panel').classList.contains('is-hidden'), true);

    // Select emitter again, then pause -> Q/E cannot rotate while paused
    scene.selectEmitter();
    engine.syncGameplayTelemetry(false);
    engine.togglePause();
    assert.strictEqual(engine.getState().currentScreen, CONFIG.SCREENS.PAUSED);
    assert.strictEqual(getOrCreateEl('hud-emitter-panel').classList.contains('is-hidden'), true);

    fakeInput.tapKey('KeyE');
    engine.update(0.016);
    assert.strictEqual(scene.emitter.getDirectionName(), 'UP', 'pause blocks Q/E emitter rotation');

    engine.destroy();
  }

  // 15. Input lock during completion and thermal failure (+ real InputManager check)
  {
    // Completion lock
    const sceneComplete = new GameplayScene(CONFIG);
    sceneComplete.initializeLevel(CONFIG.LEVELS[0]);
    const movable = sceneComplete.bumpers.find((b) => b.isMovable());
    sceneComplete.selectBumper(movable);
    sceneComplete.rotateSelectedBumper(90); // connect CH-01 beam
    sceneComplete.selectEmitter();
    assert.strictEqual(sceneComplete.triggerLevelCompletion(), true);
    assert.strictEqual(sceneComplete.isInputLocked(), true);
    assert.strictEqual(sceneComplete.isEmitterSelected(), false, 'completion clears emitter selection');
    assert.strictEqual(sceneComplete.selectEmitter(), false);
    assert.strictEqual(sceneComplete.rotateSelectedEmitter(45), false);
    assert.strictEqual(sceneComplete.alignSelectedEmitter('RIGHT'), false);
    assert.strictEqual(sceneComplete.emitter.getDirectionName(), 'UP');

    // Thermal failure lock
    const sceneThermal = new GameplayScene(CONFIG);
    sceneThermal.initializeLevel(CONFIG.LEVELS[0]);
    sceneThermal.selectEmitter();
    sceneThermal.anodes[0].applyHeat(200);
    sceneThermal.updateThermalState(0.1);
    assert.strictEqual(sceneThermal.isInputLocked(), true);
    assert.strictEqual(sceneThermal.selectEmitter(), false);
    assert.strictEqual(sceneThermal.rotateSelectedEmitter(-45), false);
    assert.strictEqual(sceneThermal.emitter.getDirectionName(), 'UP');

    // Real InputManager sanity check
    const canvas = global.document.createElement('canvas');
    const im = new InputManager(canvas, CONFIG);
    assert.strictEqual(typeof im.wasKeyJustPressed, 'function');
  }

  console.log('ALL EMITTER CONTROL TESTS PASSED (15/15 suites)');
}

runTests();
