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
          translate: noop,
          rotate: noop,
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
  LaserEmitter,
  TargetReceiver,
  Bumper,
  GlassAnode,
} = require('../js/entities.js');
const { LaserBeam } = require('../js/laser.js');
const { EffectsManager } = require('../js/effects.js');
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
    insideCanvas: false,
    isDown: false,
    justPressed: false,
    justReleased: false,
    button: -1,
  };
  return {
    pointer,
    attach() {},
    detach() {},
    destroy() {},
    setEscapeHandler() {},
    getPointer() { return pointer; },
    isKeyDown() { return false; },
    wasKeyJustPressed() { return false; },
    isShiftDown() { return false; },
    setCursor() {},
    resetTransientState() {},
    endFrame() {},
  };
}

function runTests() {
  // 1. Laser beam visual configuration
  {
    assert.ok(CONFIG.EFFECTS, 'CONFIG.EFFECTS defined');
    assert.ok(typeof CONFIG.VERSION === 'string' && /^\d+\.\d+\.\d+$/.test(CONFIG.VERSION));
    assert.ok(typeof CONFIG.PHASE_LABEL === 'string' && (CONFIG.PHASE_LABEL.includes('PHASE') || CONFIG.PHASE_LABEL === 'FINAL RELEASE'));

    const beam = new LaserBeam(CONFIG);
    assert.strictEqual(beam.coreWidth, CONFIG.LASER.CORE_WIDTH);
    assert.strictEqual(beam.glowWidth, CONFIG.LASER.GLOW_WIDTH);
    assert.strictEqual(beam.pulseSpeed, CONFIG.EFFECTS.PULSE_SPEED);
    assert.strictEqual(beam.pulseSize, CONFIG.EFFECTS.PULSE_SIZE);
    assert.strictEqual(beam.glowStrength, CONFIG.EFFECTS.GLOW_STRENGTH);

    const fx = new EffectsManager(CONFIG);
    assert.strictEqual(fx.maxParticles, CONFIG.EFFECTS.MAX_PARTICLES);
    assert.strictEqual(fx.impactDuration, CONFIG.EFFECTS.REFLECTION_IMPACT_DURATION);
    assert.strictEqual(fx.sparkLifetime, CONFIG.EFFECTS.SPARK_LIFETIME);
  }

  // 2. Energy pulse position calculation
  {
    const beam = new LaserBeam(CONFIG, {
      origin: { x: 100, y: 200 },
      direction: { x: 1, y: 0 },
      pulseSpeed: 100,
      pulseSpacing: 150,
    });
    beam.trace([], { minX: 0, minY: 0, maxX: 500, maxY: 400 }); // 400px rightward segment
    const pulses0 = beam.getEnergyPulses(0);
    assert.ok(pulses0.length >= 2, 'multiple pulses generated along 400px beam');
    assertNear(pulses0[0].x, 100, 1e-5, 't=0 first pulse starts at origin X');
    assertNear(pulses0[0].y, 200, 1e-5, 't=0 first pulse starts at origin Y');
    assertNear(pulses0[1].x, 250, 1e-5, 'second pulse spaced at 150px');
  }

  // 3. Pulse movement using elapsed time (deltaTime & direct elapsed query)
  {
    const beam = new LaserBeam(CONFIG, {
      origin: { x: 100, y: 200 },
      direction: { x: 1, y: 0 },
      pulseSpeed: 200,
      pulseSpacing: 150,
    });
    beam.trace([], { minX: 0, minY: 0, maxX: 500, maxY: 400 });
    beam.update(0.25); // 200 * 0.25 = +50px advance
    const pulses = beam.getEnergyPulses();
    assertNear(pulses[0].x, 150, 1e-5, 'pulse advances by speed * elapsedTime');

    // Inactive or render smoke test
    const ctx = global.document.createElement('canvas').getContext('2d');
    beam.render(ctx);
  }

  // 4. Reflection impact effect creation
  {
    const fx = new EffectsManager(CONFIG);
    const created = fx.spawnReflectionImpact(
      { x: 250, y: 180 },
      { x: 1, y: 0 },
      { x: 0.707, y: 0.707 }
    );
    assert.strictEqual(created, true);
    const stats = fx.getStats();
    assert.ok(stats.effectCount >= 3, 'creates glow, ring, and directional flash effects');
    assert.ok(stats.particleCount >= 3, 'creates reflection spark particles');
  }

  // 5. Duplicate reflection effect prevention
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const statsInitial = scene.effectsManager.getStats();
    assert.strictEqual(statsInitial.effectCount, 0, 'no redundant initial burst on level load');

    // Retracing identical geometry multiple times must NOT spawn duplicate reflection impacts
    scene.retraceLaser();
    scene.retraceLaser();
    assert.strictEqual(scene.effectsManager.getStats().effectCount, 0);

    // Rotate movable bumper -> reflection changes -> spawns exactly one new reflection impact set
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90);
    const afterRotateCount = scene.effectsManager.getStats().effectCount;
    assert.ok(afterRotateCount >= 3, 'new reflection vertex spawns impact effects once');

    // Subsequent retrace with same reflection must NOT add duplicates
    scene.retraceLaser();
    assert.strictEqual(scene.effectsManager.getStats().effectCount, afterRotateCount);
  }

  // 6. Particle lifetime and expiration
  {
    const fx = new EffectsManager(CONFIG);
    fx.spawnReflectionImpact({ x: 100, y: 100 }, { x: 1, y: 0 }, { x: 1, y: 0 });
    assert.ok(fx.getStats().particleCount > 0);
    assert.ok(fx.getStats().effectCount > 0);

    // Advance partway -> effects still alive
    fx.update(0.1);
    assert.ok(fx.getStats().effectCount > 0);

    // Advance past longest lifetime -> all expired & pruned cleanly
    fx.update(1.0);
    assert.strictEqual(fx.getStats().particleCount, 0, 'expired particles pruned');
    assert.strictEqual(fx.getStats().effectCount, 0, 'expired effects pruned');
  }

  // 7. Maximum particle count enforcement
  {
    const customCfg = {
      ...CONFIG,
      EFFECTS: { ...CONFIG.EFFECTS, MAX_PARTICLES: 12, MAX_EFFECTS: 6 },
    };
    const fx = new EffectsManager(customCfg);
    for (let i = 0; i < 40; i++) {
      fx.createParticle({ x: i, y: i, vx: 10, vy: 10, duration: 1.0 });
      fx.spawnRing(i, i, { duration: 1.0 });
    }
    const stats = fx.getStats();
    assert.strictEqual(stats.particleCount, 12, 'particles strictly capped at MAX_PARTICLES');
    assert.strictEqual(stats.effectCount, 6, 'effects strictly capped at MAX_EFFECTS');
  }

  // 8. Effects pause behavior
  {
    const fx = new EffectsManager(CONFIG);
    const pt = fx.createParticle({ x: 10, y: 20, vx: 100, vy: 0, duration: 0.5 });
    fx.setPaused(true);
    assert.strictEqual(fx.isPaused(), true);
    fx.update(0.4);
    assert.strictEqual(pt.age, 0, 'paused effects do not advance age');
    assert.strictEqual(pt.x, 10, 'paused particles do not move');

    fx.setPaused(false);
    fx.update(0.2);
    assertNear(pt.age, 0.2, 1e-6, 'resumed particle advances age cleanly');
    assert.ok(pt.x > 10, 'resumed particle moves');
  }

  // 9. Effects reset behavior (including repeated restart memory stability)
  {
    const scene = new GameplayScene(CONFIG);
    for (let r = 0; r < 6; r++) {
      scene.initializeLevel(CONFIG.LEVELS[0]);
      scene.effectsManager.spawnReflectionImpact({ x: 120, y: 120 }, { x: 1, y: 0 }, { x: 1, y: 0 });
      assert.ok(scene.effectsManager.getStats().particleCount > 0);
      scene.resetGameplay();
      assert.strictEqual(scene.effectsManager.getStats().particleCount, 0, 'resetGameplay clears particles');
      assert.strictEqual(scene.effectsManager.getStats().effectCount, 0, 'resetGameplay clears effects');
    }
  }

  // 10. Receiver visual state synchronization (INACTIVE, DETECTING, CONNECTED, REJECTED, DEACTIVATING)
  {
    const rx = new TargetReceiver({ col: 7, row: 3, orientation: 'UP', acceptedDirection: 'DOWN' });
    rx.position.x = 400;
    rx.position.y = 300;
    rx.activationSpeed = 2.0; // takes 0.5s to reach full CONNECTED threshold (0.85)
    rx.deactivationSpeed = 2.0;

    assert.strictEqual(rx.getVisualState(), 'INACTIVE');

    // Incorrect direction / rejected casing visual feedback (does not activate receiver)
    rx.setRejectedState(true, 'INVALID_DIRECTION');
    assert.strictEqual(rx.isConnected, false);
    assert.strictEqual(rx.getVisualState(), 'REJECTED');
    rx.setRejectedState(false);
    assert.strictEqual(rx.getVisualState(), 'INACTIVE');

    // Beam detected -> soft activation ramp -> connected
    rx.activateReceiver({ point: { x: 400, y: 290 } });
    rx.update(0.15); // progress = 0.30 -> DETECTING
    assert.strictEqual(rx.getVisualState(), 'DETECTING');
    rx.update(0.4); // progress = 1.0 -> CONNECTED
    assert.strictEqual(rx.getVisualState(), 'CONNECTED');

    // Deactivated -> DEACTIVATING -> INACTIVE
    rx.deactivateReceiver();
    rx.update(0.2); // progress ~ 0.6 -> DEACTIVATING
    assert.strictEqual(rx.getVisualState(), 'DEACTIVATING');
    rx.update(0.6); // progress = 0 -> INACTIVE
    assert.strictEqual(rx.getVisualState(), 'INACTIVE');
  }

  // 11. Anode visual state synchronization (NORMAL, HEATING, WARNING, CRITICAL, OVERHEATED)
  {
    const t = CONFIG.THERMAL;
    const anode = new GlassAnode({
      col: 1,
      row: 0,
      ambientTemperature: t.AMBIENT_TEMPERATURE,
      maxTemperature: t.MAX_TEMPERATURE,
      warningThreshold: t.WARNING_THRESHOLD,
      criticalThreshold: t.CRITICAL_THRESHOLD,
      overheatThreshold: t.OVERHEAT_THRESHOLD,
      visualIntensity: CONFIG.EFFECTS.ANODE_VISUAL_INTENSITY,
    });
    assert.strictEqual(anode.getVisualMode(), 'NORMAL');

    anode.setHeatExposure(1);
    assert.strictEqual(anode.getVisualMode(), 'HEATING');

    anode.applyHeat(42); // 22 + 42 = 64 -> WARNING
    assert.strictEqual(anode.getVisualMode(), 'WARNING');

    anode.applyHeat(25); // 89 -> CRITICAL
    assert.strictEqual(anode.getVisualMode(), 'CRITICAL');

    anode.applyHeat(30); // 100 -> OVERHEATED
    assert.strictEqual(anode.getVisualMode(), 'OVERHEATED');
    assert.ok(anode.getVisualSummary().intensity > 0.4);
  }

  // 12. No modification of laser physics by effects
  {
    const sceneFxOn = new GameplayScene(CONFIG);
    const cfgOff = {
      ...CONFIG,
      EFFECTS: { ...CONFIG.EFFECTS, ENABLED: false },
    };
    const sceneFxOff = new GameplayScene(cfgOff);

    for (const lvl of CONFIG.LEVELS) {
      sceneFxOn.initializeLevel(lvl);
      sceneFxOff.initializeLevel(lvl);
      assert.strictEqual(sceneFxOn.laser.segments.length, sceneFxOff.laser.segments.length);
      assertNear(sceneFxOn.laser.totalDistance, sceneFxOff.laser.totalDistance, 1e-6, `level ${lvl.id} beam length identical`);
      assert.strictEqual(sceneFxOn.isReceiverConnected(), sceneFxOff.isReceiverConnected());
    }
  }

  // 13. Scene transition cleanup
  {
    const pm = new ProgressManager(CONFIG, makeMemoryStorage());
    const scene = new GameplayScene(CONFIG);
    const canvas = global.document.createElement('canvas');
    const engine = new GameEngine(canvas, CONFIG, makeFakeInput(), scene, pm);
    const ui = new UIController(CONFIG, {
      onPlay: () => engine.startGame(),
      onSelectLevel: (id) => engine.selectLevel(id),
      onSettingsVisibilityChange: (o) => engine.setSettingsOpen(o),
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

    scene.effectsManager.spawnReflectionImpact({ x: 100, y: 100 }, { x: 1, y: 0 }, { x: 1, y: 0 });
    assert.ok(scene.effectsManager.getStats().effectCount > 0);

    // Pausing pauses effectsManager cleanly
    engine.togglePause();
    assert.strictEqual(scene.effectsManager.isPaused(), true);
    engine.togglePause();
    assert.strictEqual(scene.effectsManager.isPaused(), false);

    // Returning to menu cleans up temporary effects completely
    engine.returnToMenu();
    assert.strictEqual(scene.effectsManager.getStats().effectCount, 0);
    assert.strictEqual(scene.effectsManager.getStats().particleCount, 0);

    engine.destroy();
  }

  // 14. Emitter animation state
  {
    const emitter = new LaserEmitter({
      col: 1,
      row: 3,
      direction: 'UP',
      animSpeed: CONFIG.EFFECTS.EMITTER_ANIM_SPEED,
      flashDuration: CONFIG.EFFECTS.EMITTER_FLASH_DURATION,
    });
    const initPhase = emitter.pulsePhase;
    emitter.selectEmitter();
    emitter.rotateBy(45);
    assert.strictEqual(emitter.emissionFlash, 1, 'direction change triggers emission flash');

    emitter.update(0.14);
    assert.ok(emitter.pulsePhase > initPhase, 'emitter core pulse advances smoothly');
    assert.ok(emitter.emissionFlash < 1 && emitter.emissionFlash > 0, 'emission flash decays smoothly');
    assert.strictEqual(emitter.selectionAlpha, 1);

    emitter.deselectEmitter();
    emitter.update(0.05);
    assert.ok(emitter.selectionAlpha < 1 && emitter.selectionAlpha > 0, 'selection ring fades out smoothly');
  }

  // 15. Multiple reflected beam segments (CH-05 has multi-bounce route)
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[4]); // CH-05 Master chamber with multiple reflections
    assert.ok(scene.laser.segments.length >= 3, 'CH-05 has >= 3 traced beam segments across reflections');
    scene.laser.update(0.35);
    const pulses = scene.laser.getEnergyPulses();
    assert.ok(pulses.length >= 2, 'pulses populated across multi-bounce beam');
    const segmentsHit = new Set(pulses.map((p) => p.segmentIndex));
    assert.ok(segmentsHit.size >= 2, 'pulses travel seamlessly across multiple reflected segments');
  }

  console.log('ALL LASER EFFECTS TESTS PASSED (15/15 suites)');
}

runTests();
