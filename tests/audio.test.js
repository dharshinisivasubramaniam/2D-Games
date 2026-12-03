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
        };
      },
    };
  },
};

const CONFIG = require('../js/config.js');
const { ProgressManager, SettingsManager } = require('../js/storage.js');
const { AudioManager } = require('../js/audio.js');
require('../js/input.js');
require('../js/board.js');
require('../js/entities.js');
require('../js/laser.js');
require('../js/effects.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

function assertNear(actual, expected, eps, msg) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg}: expected ${expected} +/- ${eps}, got ${actual}`
  );
}

function makeMockAudioContext(options = {}) {
  const createdOscillators = [];
  const createdGains = [];
  const stateObj = {
    state: options.initialState || 'suspended',
    currentTime: 0,
    destination: { kind: 'destination' },
    resumedCount: 0,
    closed: false,
  };

  function makeParam(initial = 0) {
    const param = {
      value: initial,
      lastTarget: initial,
      setTargetAtTime(target) {
        param.value = target;
        param.lastTarget = target;
      },
      setValueAtTime(v) {
        param.value = v;
      },
      linearRampToValueAtTime(v) {
        param.value = v;
      },
      exponentialRampToValueAtTime(v) {
        param.value = v;
      },
    };
    return param;
  }

  return {
    get state() { return stateObj.state; },
    set state(v) { stateObj.state = v; },
    currentTime: 0,
    destination: stateObj.destination,
    createdOscillators,
    createdGains,
    getStats() { return stateObj; },
    resume() {
      if (options.failResume) {
        return Promise.reject(new Error('RESUME_BLOCKED'));
      }
      stateObj.state = 'running';
      stateObj.resumedCount += 1;
      return Promise.resolve();
    },
    close() {
      stateObj.closed = true;
      stateObj.state = 'closed';
      return Promise.resolve();
    },
    createGain() {
      const g = {
        gain: makeParam(1),
        connectedTo: null,
        disconnected: false,
        connect(dest) { this.connectedTo = dest; },
        disconnect() { this.disconnected = true; },
      };
      createdGains.push(g);
      return g;
    },
    createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(350),
        connect() {},
        disconnect() {},
      };
    },
    createOscillator() {
      const osc = {
        type: 'sine',
        frequency: makeParam(440),
        started: false,
        stopped: false,
        disconnected: false,
        onended: null,
        connect() {},
        disconnect() { this.disconnected = true; },
        start() { this.started = true; },
        stop() {
          this.stopped = true;
          if (typeof this.onended === 'function') this.onended();
        },
      };
      createdOscillators.push(osc);
      return osc;
    },
  };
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
  // 1. Audio manager initialization
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    assert.strictEqual(audio.masterVolume, CONFIG.AUDIO.DEFAULT_MASTER_VOLUME);
    assert.strictEqual(audio.musicVolume, CONFIG.AUDIO.DEFAULT_MUSIC_VOLUME);
    assert.strictEqual(audio.effectsVolume, CONFIG.AUDIO.DEFAULT_EFFECTS_VOLUME);
    assert.strictEqual(audio.muted, CONFIG.AUDIO.DEFAULT_MUTED);
    assert.strictEqual(audio.init(), true);
    assert.strictEqual(audio.initialized, true);
    assert.ok(mockCtx.createdGains.length >= 4, 'creates master, music, sfx, ambient gain nodes');
    audio.destroy();
  }

  // 2, 3, 4. Master, music, and effects volume changes (with clamping)
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.unlock();

    assert.strictEqual(audio.setMasterVolume(0.4), 0.4);
    assert.strictEqual(audio.setMasterVolume(2.5), 1);
    assert.strictEqual(audio.setMasterVolume(-0.2), 0);
    assert.strictEqual(audio.setMasterVolume(0.6), 0.6);
    assertNear(audio.masterGain.gain.value, 0.6, 1e-6, 'masterGain updated');

    assert.strictEqual(audio.setMusicVolume(0.3), 0.3);
    assertNear(audio.musicGain.gain.value, 0.3, 1e-6, 'musicGain updated');

    assert.strictEqual(audio.setEffectsVolume(0.9), 0.9);
    assertNear(audio.sfxGain.gain.value, 0.9, 1e-6, 'sfxGain updated');
    audio.destroy();
  }

  // 5. Mute and unmute (overrides output without losing saved volumes)
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.unlock();
    audio.setMasterVolume(0.82);
    audio.setMusicVolume(0.5);
    audio.setEffectsVolume(0.7);

    assert.strictEqual(audio.setMuted(true), true);
    assertNear(audio.masterGain.gain.value, 0, 1e-6, 'mute silences master gain');
    assert.strictEqual(audio.playSound('ui_click'), false, 'mute blocks SFX playback');
    assert.strictEqual(audio.masterVolume, 0.82, 'saved master volume preserved while muted');
    assert.strictEqual(audio.musicVolume, 0.5);
    assert.strictEqual(audio.effectsVolume, 0.7);

    assert.strictEqual(audio.setMuted(false), false);
    assertNear(audio.masterGain.gain.value, 0.82, 1e-6, 'unmute restores master gain');
    assert.strictEqual(audio.playSound('ui_click'), true, 'unmute restores SFX playback');
    audio.destroy();
  }

  // 6. Saved audio settings restoration (valid, clamped, corrupted JSON recovery)
  {
    const storage = makeMemoryStorage();
    const sm1 = new SettingsManager(CONFIG, storage);
    sm1.saveSettings({
      showGrid: false,
      ambientEffects: true,
      audioEnabled: true,
      masterVolume: 0.42,
      musicVolume: 0.25,
      effectsVolume: 0.65,
      ambientAudio: false,
      muted: true,
    });

    const sm2 = new SettingsManager(CONFIG, storage);
    const restored = sm2.getSettings();
    assert.strictEqual(restored.showGrid, false);
    assert.strictEqual(restored.masterVolume, 0.42);
    assert.strictEqual(restored.musicVolume, 0.25);
    assert.strictEqual(restored.effectsVolume, 0.65);
    assert.strictEqual(restored.ambientAudio, false);
    assert.strictEqual(restored.muted, true);

    // Corrupted JSON falls back cleanly
    storage.setItem(CONFIG.STORAGE.SETTINGS_KEY, '{broken-json');
    const smCorrupt = new SettingsManager(CONFIG, storage);
    assert.strictEqual(smCorrupt.getSettings().masterVolume, CONFIG.AUDIO.DEFAULT_MASTER_VOLUME);
  }

  // 7. Audio initialization after user interaction
  {
    const mockCtx = makeMockAudioContext({ initialState: 'suspended' });
    const audio = new AudioManager(CONFIG, { contextFactory: () => mockCtx });
    audio.attachUnlockListeners(global.window);
    assert.strictEqual(audio.unlocked, false);

    // Trigger simulated pointerdown interaction
    for (const fn of windowListeners.get('pointerdown')) {
      fn();
    }
    assert.strictEqual(audio.unlocked, true);
    assert.strictEqual(audio.initialized, true);
    assert.strictEqual(mockCtx.getStats().resumedCount, 1);
    assert.strictEqual(audio.playSound('button' === 'button' ? 'ui_click' : 'ui_click'), true);
    audio.destroy();
  }

  // 8. Playback failure handling (missing AudioContext or throwing factory never crashes gameplay)
  {
    const audioErr = new AudioManager(CONFIG, {
      contextFactory: () => {
        throw new Error('AUDIO_HARDWARE_UNAVAILABLE');
      },
    });
    assert.strictEqual(audioErr.unlock(), false);
    assert.strictEqual(audioErr.available, false);
    assert.strictEqual(audioErr.playSound('ui_click'), false);
    assert.strictEqual(audioErr.startAmbient(), false);
    assert.ok(audioErr.getStats().lastError.includes('AUDIO_HARDWARE_UNAVAILABLE'));

    const mockSuspendFail = makeMockAudioContext({ failResume: true });
    const audioFailResume = new AudioManager(CONFIG, { audioContext: mockSuspendFail });
    assert.strictEqual(audioFailResume.unlock(), true);
    audioFailResume.destroy();
  }

  // 9. Duplicate event sound prevention (cooldown suppresses identical consecutive calls)
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.cooldownMs = 5000;
    audio.unlock();

    assert.strictEqual(audio.playSound('laser_reflection'), true);
    const firstPlayCount = audio.getStats().playCount;
    assert.strictEqual(audio.playSound('laser_reflection'), false, 'duplicate trigger blocked by cooldown');
    assert.strictEqual(audio.getStats().playCount, firstPlayCount);
    assert.strictEqual(audio.getStats().suppressedCount, 1);
    audio.destroy();
  }

  // 10 & 11. Laser ignition & reflection sound event handling
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.cooldownMs = 0; // allow sequential transitions immediately in unit test
    audio.unlock();

    const scene = new GameplayScene(CONFIG);
    scene.setAudioManager(audio);
    scene.initializeLevel(CONFIG.LEVELS[0]);

    // Retracing same unchanged geometry should NOT play duplicate reflection sound
    const countAfterInit = audio.getStats().playCount;
    scene.retraceLaser();
    assert.strictEqual(audio.getStats().playCount, countAfterInit, 'no reflection sound on unchanged geometry');

    // Rotating movable bumper forms a new reflection -> plays bumper_rotate & laser_reflection
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(45);
    const events = audio.getStats().recentEvents.map((e) => e.type);
    assert.ok(events.includes('bumper_select'));
    assert.ok(events.includes('bumper_rotate'));
    assert.ok(events.includes('laser_reflection'));
    audio.destroy();
  }

  // 12. Receiver activation & disconnection sound event handling
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.cooldownMs = 0;
    audio.unlock();

    const scene = new GameplayScene(CONFIG);
    scene.setAudioManager(audio);
    scene.initializeLevel(CONFIG.LEVELS[0]);

    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90); // connects CH-01 receiver!
    let events = audio.getStats().recentEvents.map((e) => e.type);
    assert.ok(events.includes('receiver_activate'), 'receiver_activate played on connection');

    // Retracing while still connected must NOT replay receiver_activate
    const playsBeforeRetrace = audio.getStats().playCount;
    scene.retraceLaser();
    assert.strictEqual(audio.getStats().playCount, playsBeforeRetrace, 'receiver sound does not repeat on steady link');

    // Rotate away -> plays laser_disconnect
    scene.rotateSelectedBumper(45);
    events = audio.getStats().recentEvents.map((e) => e.type);
    assert.ok(events.includes('laser_disconnect'), 'laser_disconnect played on disconnection');
    audio.destroy();
  }

  // 13. Thermal state transition sounds (HEATING, WARNING, CRITICAL, OVERHEATED)
  {
    const mockCtx = makeMockAudioContext();
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.cooldownMs = 0;
    audio.unlock();

    const scene = new GameplayScene(CONFIG);
    scene.setAudioManager(audio);
    scene.initializeLevel(CONFIG.LEVELS[0]);

    // Move bumper out of laser path -> exposes anode -> triggers anode_heating once
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.moveBumperTo(movable, 2, 1);
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'anode_heating'));

    // Heat into WARNING -> plays anode_warning once
    scene.updateThermalState(2.2); // 22 + 22*2.2 = 70.4C -> WARNING
    assert.strictEqual(scene.thermalState.status, 'WARNING');
    const warnCount1 = audio.getStats().recentEvents.filter((e) => e.type === 'anode_warning').length;
    assert.strictEqual(warnCount1, 1);

    // Staying in WARNING on next frame must NOT replay anode_warning
    scene.updateThermalState(0.2);
    const warnCount2 = audio.getStats().recentEvents.filter((e) => e.type === 'anode_warning').length;
    assert.strictEqual(warnCount2, 1);

    // Heat into CRITICAL -> plays anode_critical
    scene.updateThermalState(0.75); // -> CRITICAL
    assert.strictEqual(scene.thermalState.status, 'CRITICAL');
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'anode_critical'));

    // Heat to OVERHEATED -> plays overheat_failure
    scene.updateThermalState(1.2); // -> OVERHEATED
    assert.strictEqual(scene.thermalState.overheated, true);
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'overheat_failure'));
    audio.destroy();
  }

  // 14 & 15. Pause/resume, settings sync & scene transition cleanup in GameEngine
  {
    const mockCtx = makeMockAudioContext();
    const storage = makeMemoryStorage();
    const pm = new ProgressManager(CONFIG, storage);
    const sm = new SettingsManager(CONFIG, storage);
    const audio = new AudioManager(CONFIG, { audioContext: mockCtx });
    audio.cooldownMs = 0;
    audio.unlock();

    const scene = new GameplayScene(CONFIG);
    const canvas = global.document.createElement('canvas');
    const engine = new GameEngine(canvas, CONFIG, makeFakeInput(), scene, pm, sm, audio);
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
      onUiSound: (t) => engine.playUiSound(t),
    });

    engine.init((s) => ui.sync(s));
    engine.startGame(1);

    assert.strictEqual(audio.getStats().ambientActive, true, 'ambient hum starts on entering gameplay');
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'laser_activate'));

    // Pause -> pauses audio & ambient fades down
    engine.togglePause();
    assert.strictEqual(audio.getStats().paused, true);
    assertNear(audio.ambientGain.gain.value, 0, 1e-6, 'pause fades ambient gain to 0');
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'pause'));

    // Resume -> unpauses audio & plays resume SFX
    engine.togglePause();
    assert.strictEqual(audio.getStats().paused, false);
    assert.ok(audio.getStats().recentEvents.some((e) => e.type === 'resume'));

    // Settings update persists & updates UI sliders/toggles immediately
    engine.updateSetting('masterVolume', 0.55);
    assert.strictEqual(getOrCreateEl('val-master-volume').textContent, '55%');
    assert.strictEqual(sm.loadSettings().masterVolume, 0.55);

    // Return to main menu stops scene ambient audio cleanly
    engine.returnToMenu();
    assert.strictEqual(audio.getStats().ambientActive, false, 'menu return stops ambient oscillators');

    engine.destroy();
    assert.strictEqual(mockCtx.getStats().closed, true, 'destroy closes AudioContext cleanly');
  }

  console.log('ALL AUDIO SYSTEM TESTS PASSED (15/15 suites)');
}

runTests();
