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
require('../js/board.js');
const {
  GlassAnode,
  checkAnodeIntersection,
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

function makeAnode(x, y, overrides = {}) {
  const t = CONFIG.THERMAL;
  const anode = new GlassAnode({
    col: overrides.col || 0,
    row: overrides.row || 0,
    ambientTemperature: t.AMBIENT_TEMPERATURE,
    maxTemperature: t.MAX_TEMPERATURE,
    heatingRate: t.HEATING_RATE,
    coolingRate: t.COOLING_RATE,
    temperatureDecayRate: t.TEMPERATURE_DECAY_RATE,
    warningThreshold: t.WARNING_THRESHOLD,
    criticalThreshold: t.CRITICAL_THRESHOLD,
    overheatThreshold: t.OVERHEAT_THRESHOLD,
    ...overrides,
  });
  anode.position.x = x;
  anode.position.y = y;
  return anode;
}

function runTests() {
  // 1. Initial temperature
  {
    const anode = makeAnode(200, 200);
    assert.strictEqual(anode.temperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE);
    assert.strictEqual(anode.maxTemperature, CONFIG.THERMAL.MAX_TEMPERATURE);
    assert.strictEqual(anode.heatExposure, 0);
    assert.strictEqual(anode.isWarning, false);
    assert.strictEqual(anode.isCritical, false);
    assert.strictEqual(anode.isOverheated, false);
    assert.strictEqual(anode.isActive, true);
    assert.strictEqual(anode.cooldownProgress, 0);
    assert.strictEqual(anode.isSafe(), true);
  }

  // 2. Temperature accumulation
  {
    const anode = makeAnode(200, 200, { heatingRate: 20 });
    anode.setHeatExposure(1);
    anode.updateTemperature(1.0);
    assertNear(anode.temperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE + 20, 1e-6, '1s exposure adds 20C');
  }

  // 3. Temperature cooling (clamped at ambient)
  {
    const anode = makeAnode(200, 200, { temperature: 70 });
    anode.setHeatExposure(0);
    anode.updateTemperature(1.0);
    assert.ok(anode.temperature < 70, 'cools when unexposed');
    assert.ok(anode.temperature >= CONFIG.THERMAL.AMBIENT_TEMPERATURE);

    anode.updateTemperature(20.0);
    assertNear(anode.temperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE, 1e-6, 'cooling stops at ambient');
  }

  // 4. DeltaTime consistency (1 step of 0.5s == 5 steps of 0.1s for both heating and cooling)
  {
    const a1 = makeAnode(200, 200, { heatingRate: 25 });
    const a2 = makeAnode(200, 200, { heatingRate: 25 });
    a1.setHeatExposure(1);
    a2.setHeatExposure(1);

    a1.updateTemperature(0.5);
    for (let i = 0; i < 5; i++) a2.updateTemperature(0.1);
    assertNear(a1.temperature, a2.temperature, 1e-9, 'heating deltaTime invariance');

    a1.setHeatExposure(0);
    a2.setHeatExposure(0);
    a1.updateTemperature(0.5);
    for (let i = 0; i < 5; i++) a2.updateTemperature(0.1);
    assertNear(a1.temperature, a2.temperature, 1e-9, 'cooling deltaTime invariance');
  }

  // 5. Temperature maximum clamping
  {
    const anode = makeAnode(200, 200);
    anode.applyHeat(500);
    assert.strictEqual(anode.temperature, CONFIG.THERMAL.MAX_TEMPERATURE);
    assert.strictEqual(anode.cooldownProgress, 1);
  }

  // 6, 7, 8. Warning, Critical, and Overheat thresholds
  {
    const anode = makeAnode(200, 200);
    anode.temperature = CONFIG.THERMAL.WARNING_THRESHOLD;
    assert.strictEqual(anode.checkThermalState(), 'WARNING');
    assert.strictEqual(anode.isWarning, true);
    assert.strictEqual(anode.isCritical, false);
    assert.strictEqual(anode.isOverheated, false);
    assert.strictEqual(anode.isSafe(), false);

    anode.temperature = CONFIG.THERMAL.CRITICAL_THRESHOLD;
    assert.strictEqual(anode.checkThermalState(), 'CRITICAL');
    assert.strictEqual(anode.isWarning, false);
    assert.strictEqual(anode.isCritical, true);
    assert.strictEqual(anode.isOverheated, false);

    anode.temperature = CONFIG.THERMAL.OVERHEAT_THRESHOLD;
    assert.strictEqual(anode.checkThermalState(), 'OVERHEATED');
    assert.strictEqual(anode.isCritical, true);
    assert.strictEqual(anode.isOverheated, true);
  }

  // 9. Laser-anode intersection
  {
    const anode = makeAnode(300, 300, { radius: 18 });
    const hit = checkAnodeIntersection(
      [{ startX: 300, startY: 100, endX: 300, endY: 500 }],
      anode
    );
    assert.ok(hit && hit.intersected, 'laser hitting anode detects intersection');
    assert.strictEqual(hit.exposure, 1);

    const miss = checkAnodeIntersection(
      [{ startX: 330, startY: 100, endX: 330, endY: 500 }],
      anode
    );
    assert.strictEqual(miss, null, 'laser passing outside radius misses anode');
  }

  // 10. No heat accumulation without exposure (and no duplicate accumulation on static frames)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const anode = scene.anodes[0];
    assert.strictEqual(anode.heatExposure, 0, 'initial level 1 beam does not hit anode');

    scene.updateGameplay(1.0, null);
    assert.strictEqual(anode.temperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE);

    // Move bumper out of (1,1) -> beam hits anode at (1,0)
    const movable = scene.bumpers.find((b) => b.isMovable());
    const c21 = scene.board.gridToScreen(2, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c21.centerX, c21.centerY);
    scene.commitDrag();
    assert.strictEqual(anode.heatExposure, 1, 'anode exposed after moving bumper away');

    scene.updateGameplay(0.5, null);
    const expectedTemp = CONFIG.THERMAL.AMBIENT_TEMPERATURE + anode.heatingRate * 0.5;
    assertNear(anode.temperature, expectedTemp, 1e-6, 'exact single accumulation per frame');

    // Move bumper back -> exposure stops and anode cools
    const c11 = scene.board.gridToScreen(1, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c11.centerX, c11.centerY);
    scene.commitDrag();
    assert.strictEqual(anode.heatExposure, 0);
    scene.updateGameplay(0.5, null);
    assert.ok(anode.temperature < expectedTemp, 'anode cools after exposure stops');
  }

  // 11. Anode reset
  {
    const anode = makeAnode(200, 200);
    anode.setHeatExposure(1);
    anode.applyHeat(85);
    assert.strictEqual(anode.isOverheated, true);

    anode.resetTemperature();
    assert.strictEqual(anode.temperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE);
    assert.strictEqual(anode.heatExposure, 0);
    assert.strictEqual(anode.isWarning, false);
    assert.strictEqual(anode.isCritical, false);
    assert.strictEqual(anode.isOverheated, false);
    assert.strictEqual(anode.isActive, true);
    assert.strictEqual(anode.cooldownProgress, 0);
    assert.strictEqual(anode.isSafe(), true);
  }

  // 12. Five-level hazard configuration integrity & solvability
  {
    const levelSolutions = {
      1: [{ idx: 0, col: 1, row: 1, rotation: 135 }],
      2: [{ idx: 1, col: 4, row: 1, rotation: 135 }],
      3: [
        { idx: 1, col: 9, row: 4, rotation: 90 },
        { idx: 2, col: 7, row: 6, rotation: 0 },
      ],
      4: [
        { idx: 1, col: 2, row: 5, rotation: 45 },
        { idx: 4, col: 9, row: 0, rotation: 45 },
      ],
      5: [
        { idx: 1, col: 4, row: 0, rotation: 135 },
        { idx: 3, col: 7, row: 4, rotation: 45 },
        { idx: 5, col: 11, row: 7, rotation: 135 },
      ],
    };

    let prevMaxHeatRate = 0;
    for (let i = 0; i < CONFIG.LEVELS.length; i++) {
      const lvl = CONFIG.LEVELS[i];
      assert.ok(Array.isArray(lvl.anodes) && lvl.anodes.length >= 1, `level ${lvl.id} has anodes`);

      const scene = new GameplayScene(CONFIG);
      scene.initializeLevel(lvl);

      let lvlMaxHeat = 0;
      const occupied = new Set([
        `${lvl.emitter.col},${lvl.emitter.row}`,
        `${lvl.receiver.col},${lvl.receiver.row}`,
        ...lvl.bumpers.map((b) => `${b.col},${b.row}`),
      ]);

      for (let a = 0; a < scene.anodes.length; a++) {
        const anode = scene.anodes[a];
        const key = `${anode.position.col},${anode.position.row}`;
        assert.ok(
          anode.position.col >= 0 &&
          anode.position.col < scene.board.cols &&
          anode.position.row >= 0 &&
          anode.position.row < scene.board.rows,
          `level ${lvl.id} anode in bounds`
        );
        assert.strictEqual(scene.board.isChasmCell(anode.position.col, anode.position.row), false, `level ${lvl.id} anode not in chasm`);
        assert.strictEqual(occupied.has(key), false, `level ${lvl.id} anode not overlapping entity`);
        occupied.add(key);

        // Placement validator rejects placing bumper onto anode cell
        const res = validateBumperPlacement(
          anode.position.col,
          anode.position.row,
          scene.bumpers[0],
          scene.board,
          scene.emitter,
          scene.receiver,
          scene.bumpers,
          scene.anodes
        );
        assert.deepStrictEqual(res, { valid: false, reason: 'OCCUPIED' });

        // Initial config must not expose anodes (no unavoidable initial overheating)
        assert.strictEqual(anode.heatExposure, 0, `level ${lvl.id} initial path avoids anode ${a}`);
        lvlMaxHeat = Math.max(lvlMaxHeat, anode.heatingRate);
      }

      assert.ok(lvlMaxHeat >= prevMaxHeatRate, `level ${lvl.id} thermal difficulty scales progressively`);
      prevMaxHeatRate = lvlMaxHeat;

      // Apply solution and confirm receiver connects without exposing any anode
      const moves = levelSolutions[lvl.id];
      for (let m = 0; m < moves.length; m++) {
        const mv = moves[m];
        const b = scene.bumpers[mv.idx];
        b.position.col = mv.col;
        b.position.row = mv.row;
        b.rotation = mv.rotation;
        b.visualRotation = mv.rotation;
        b.syncScreenPosition(scene.board);
      }
      scene.retraceLaser();
      assert.strictEqual(scene.isReceiverConnected(), true, `level ${lvl.id} still solvable`);
      for (let a = 0; a < scene.anodes.length; a++) {
        assert.strictEqual(scene.anodes[a].heatExposure, 0, `level ${lvl.id} solution avoids anode ${a}`);
      }
    }
  }

  // 13 & 14. Thermal failure handling, progress preservation, retry reset, & receiver compatibility
  {
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    pm.completeLevel(1, 550); // CH-01 completed, CH-02 unlocked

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
    });
    engine.init((st) => ui.sync(st));
    engine.startGame(1);

    // Move bumper to expose anode at (1,0)
    const movable = scene.bumpers.find((b) => b.isMovable());
    const c21 = scene.board.gridToScreen(2, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(c21.centerX, c21.centerY);
    scene.commitDrag();

    // Simulate heating through WARNING -> CRITICAL -> OVERHEATED
    let sawWarning = false;
    let sawCritical = false;
    for (let step = 0; step < 80; step++) {
      engine.update(0.1);
      const st = engine.getState();
      if (st.thermalStatus === 'WARNING') sawWarning = true;
      if (st.thermalStatus === 'CRITICAL') sawCritical = true;
      if (st.currentScreen === CONFIG.SCREENS.GAME_OVER) break;
    }

    assert.strictEqual(sawWarning, true, 'observed WARNING state');
    assert.strictEqual(sawCritical, true, 'observed CRITICAL state');

    const failState = engine.getState();
    assert.strictEqual(failState.currentScreen, CONFIG.SCREENS.GAME_OVER, 'transitioned to failure screen');
    assert.strictEqual(failState.isThermalFailed, true);
    assert.strictEqual(failState.thermalStatus, 'OVERHEATED');
    assert.ok(failState.thermalFailureReason.includes('Glass Anode'), 'failure reason populated');
    assert.strictEqual(scene.emitter.active, false, 'emitter safely stopped');
    assert.strictEqual(scene.laser.active, false, 'laser safely stopped');
    assert.strictEqual(scene.isInputLocked(), true, 'bumper manipulation locked after overheat');

    // Saved progress MUST NOT be corrupted or erased
    assert.deepStrictEqual(pm.getProgress().completedLevels, [1]);
    assert.deepStrictEqual(pm.getProgress().unlockedLevels, [1, 2]);
    assert.strictEqual(pm.getBestScore(1), 550);

    // Retry resets thermal state cleanly and restores receiver detection
    engine.retryLevel();
    const afterRetry = engine.getState();
    assert.strictEqual(afterRetry.currentScreen, CONFIG.SCREENS.GAMEPLAY);
    assert.strictEqual(afterRetry.isThermalFailed, false);
    assert.strictEqual(afterRetry.thermalStatus, 'NORMAL');
    assert.strictEqual(afterRetry.anodeTemperature, CONFIG.THERMAL.AMBIENT_TEMPERATURE);
    assert.strictEqual(scene.emitter.active, true);
    assert.strictEqual(scene.laser.active, true);
    assert.strictEqual(scene.isInputLocked(), false);

    // Receiver detection still works independently
    const mRetry = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(mRetry);
    scene.rotateSelectedBumper(45);
    scene.rotateSelectedBumper(45);
    assert.strictEqual(scene.isReceiverConnected(), true, 'receiver activates normally after thermal reset');
    engine.destroy();
  }

  console.log('ALL_THERMAL_TESTS_PASSED (14 test suites)');
}

runTests();
