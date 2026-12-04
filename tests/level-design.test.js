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
const { ProgressManager, SettingsManager } = require('../js/storage.js');
const { AudioManager } = require('../js/audio.js');
const { TutorialManager } = require('../js/tutorial.js');
require('../js/input.js');
const { validateLevelConfig, validateAllLevels } = require('../js/board.js');
require('../js/entities.js');
require('../js/laser.js');
require('../js/effects.js');
const { GameplayScene } = require('../js/scene.js');
const { GameEngine } = require('../js/game.js');
const { UIController } = require('../js/ui.js');

const SOLUTIONS = {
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

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
}

// 1. Metadata & versioning check
test('01 Version, phase label, and five chamber configs are configured', () => {
  assert.strictEqual(typeof CONFIG.VERSION, 'string');
  assert.ok(CONFIG.VERSION.length > 0);
  assert.ok(typeof CONFIG.PHASE_LABEL === 'string' && (CONFIG.PHASE_LABEL.includes('PHASE') || CONFIG.PHASE_LABEL === 'FINAL RELEASE'));
  assert.strictEqual(CONFIG.LEVELS.length, 5);
});

// 2. Centralized validator accepts all 5 chambers cleanly
test('02 validateAllLevels confirms all 5 level configurations are structurally valid', () => {
  const report = validateAllLevels(CONFIG);
  assert.strictEqual(report.valid, true, `Validation errors: ${JSON.stringify(report.results)}`);
  assert.strictEqual(report.results.length, 5);
  report.results.forEach((r) => {
    assert.strictEqual(r.valid, true, `Chamber ${r.code} failed validation: ${r.errors.join(', ')}`);
    assert.strictEqual(r.errors.length, 0);
  });
});

// 3. Centralized validator catches boundary, chasm, overlap, and schema flaws
test('03 validateLevelConfig rejects overlaps, chasm entities, and out-of-bounds layouts', () => {
  const overlapLevel = {
    ...CONFIG.LEVELS[0],
    receiver: { ...CONFIG.LEVELS[0].receiver, col: 1, row: 3 }, // overlaps emitter
  };
  const rOverlap = validateLevelConfig(overlapLevel, CONFIG);
  assert.strictEqual(rOverlap.valid, false);
  assert.ok(rOverlap.errors.some((e) => e.includes('overlaps')));

  const chasmLevel = {
    ...CONFIG.LEVELS[0],
    bumpers: [
      { col: 3, row: 2, rotation: 45, type: 'movable' }, // inside chasm (3..5, 0..4)
    ],
  };
  const rChasm = validateLevelConfig(chasmLevel, CONFIG);
  assert.strictEqual(rChasm.valid, false);
  assert.ok(rChasm.errors.some((e) => e.includes('chasm')));

  const badDirLevel = {
    ...CONFIG.LEVELS[0],
    emitter: { col: 1, row: 3, direction: 'NORTHWEST_INVALID' },
  };
  assert.strictEqual(validateLevelConfig(badDirLevel, CONFIG).valid, false);
});

// 4. All 5 levels load into GameplayScene without overlaps & store valid levelValidation
test('04 All 5 levels initialize in GameplayScene with valid board boundaries and zero initial faults', () => {
  for (let i = 0; i < CONFIG.LEVELS.length; i += 1) {
    const lvl = CONFIG.LEVELS[i];
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(lvl);
    assert.strictEqual(scene.isInitialized, true);
    assert.ok(scene.levelValidation && scene.levelValidation.valid, `Level ${lvl.code} initialized valid`);
    assert.strictEqual(scene.isReceiverConnected(), false, `${lvl.code} must start disconnected`);
    scene.anodes.forEach((a, idx) => {
      assert.strictEqual(a.heatExposure, 0, `${lvl.code} anode[${idx}] must start unexposed`);
    });
  }
});

// 5. All 5 levels are genuinely solvable using gameplay move/rotate actions with zero anode exposure
test('05 Every chamber (CH-01 to CH-05) reaches valid receiver connection without anode hits', () => {
  for (let i = 0; i < CONFIG.LEVELS.length; i += 1) {
    const lvl = CONFIG.LEVELS[i];
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(lvl);

    const steps = SOLUTIONS[lvl.id];
    assert.ok(Array.isArray(steps) && steps.length >= 1, `Solution defined for ${lvl.code}`);

    for (let s = 0; s < steps.length; s += 1) {
      const step = steps[s];
      const bumper = scene.bumpers[step.idx];
      assert.ok(bumper && bumper.isMovable(), `${lvl.code} target bumper[${step.idx}] is movable`);

      if (bumper.position.col !== step.col || bumper.position.row !== step.row) {
        const mv = scene.moveBumperTo(bumper, step.col, step.row);
        assert.strictEqual(mv.valid, true, `${lvl.code} move to (${step.col},${step.row}) valid: ${mv.reason}`);
      }
      if (bumper.rotation !== step.rotation) {
        scene.selectBumper(bumper);
        const delta = (((step.rotation - bumper.rotation) % 360) + 360) % 360;
        const rotated = scene.rotateSelectedBumper(delta, true);
        assert.strictEqual(rotated, true, `${lvl.code} rotation to ${step.rotation} succeeds`);
      }
    }

    assert.strictEqual(scene.isReceiverConnected(), true, `${lvl.code} connects receiver cleanly`);
    assert.strictEqual(scene.checkLevelCompletion(), true, `${lvl.code} passes completion validation`);
    scene.anodes.forEach((a, idx) => {
      assert.strictEqual(a.heatExposure, 0, `${lvl.code} solution leaves anode[${idx}] unexposed`);
    });
    assert.ok(
      scene.laser.segments.length >= (lvl.targetBounces || 1) + 1,
      `${lvl.code} meets expected reflection segment depth`
    );
  }
});

// 6. Progressive difficulty scaling across CH-01..CH-05
test('06 Difficulty progression increases meaningfully across grid size, optics, hazards, and receiver variety', () => {
  const areas = CONFIG.LEVELS.map((l) => l.board.rows * l.board.cols);
  const heatRates = CONFIG.LEVELS.map((l) => Math.max(...l.anodes.map((a) => a.heatingRate)));
  const coolRates = CONFIG.LEVELS.map((l) => Math.min(...l.anodes.map((a) => a.coolingRate)));
  const ranks = CONFIG.LEVELS.map((l) => l.difficultyRank);
  const receiverDirs = new Set(CONFIG.LEVELS.map((l) => l.receiver.acceptedDirection));

  for (let i = 1; i < CONFIG.LEVELS.length; i += 1) {
    assert.ok(ranks[i] > ranks[i - 1], `difficultyRank strictly rises at ${CONFIG.LEVELS[i].code}`);
    assert.ok(areas[i] > areas[i - 1], `board area grows progressively at ${CONFIG.LEVELS[i].code}`);
    assert.ok(heatRates[i] > heatRates[i - 1], `peak anode heat rate rises at ${CONFIG.LEVELS[i].code}`);
    assert.ok(coolRates[i] < coolRates[i - 1], `cooling rate tightens at ${CONFIG.LEVELS[i].code}`);
  }

  assert.ok(receiverDirs.size >= 4, `Distinct receiver directions across chambers (got ${receiverDirs.size})`);
  assert.strictEqual(CONFIG.LEVELS[0].bumpers.filter((b) => b.type === 'movable').length, 1);
  assert.strictEqual(CONFIG.LEVELS[4].bumpers.filter((b) => b.type === 'movable').length, 3);
});

// 7. Distinct chamber names, objectives, and enhanced intro briefing metadata
test('07 All 5 chambers expose distinct names, objectives, difficulty descriptions, and intro telemetry', () => {
  const storage = makeMemoryStorage();
  const sm = new SettingsManager(CONFIG, storage);
  const tm = new TutorialManager(CONFIG, sm);
  const seenNames = new Set();
  const seenSubtitles = new Set();

  for (let id = 1; id <= 5; id += 1) {
    const lvl = CONFIG.LEVELS[id - 1];
    assert.ok(lvl.name && !seenNames.has(lvl.name), `Unique chamber name for CH-0${id}`);
    assert.ok(lvl.subtitle && !seenSubtitles.has(lvl.subtitle), `Unique subtitle for CH-0${id}`);
    seenNames.add(lvl.name);
    seenSubtitles.add(lvl.subtitle);

    const intro = tm.getChamberIntro(id);
    assert.strictEqual(intro.code, `CH-0${id}`);
    assert.ok(intro.objective.length > 20, `${intro.code} has detailed objective`);
    assert.ok(intro.difficultyDescription.length > 20, `${intro.code} has difficulty description`);
    assert.ok(intro.gridLabel.includes('×'), `${intro.code} includes grid dimension label`);
    assert.ok(intro.bumperSummary.includes('MOV'), `${intro.code} includes bumper breakdown`);
    assert.ok(intro.anodeSummary.includes('ANODE'), `${intro.code} includes thermal breakdown`);
  }
});

// 8. UIController populates improved Chamber Intro telemetry & preserves existing progression
test('08 UIController renders upgraded intro telemetry fields cleanly', () => {
  const storage = makeMemoryStorage();
  const pm = new ProgressManager(CONFIG, storage);
  const sm = new SettingsManager(CONFIG, storage);
  const am = new AudioManager(CONFIG, sm);
  const tm = new TutorialManager(CONFIG, sm);
  const canvas = document.createElement('canvas');
  const scene = new GameplayScene(CONFIG);
  const engine = new GameEngine(canvas, CONFIG, null, scene, pm, sm, am, tm);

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
    onStartChamberFromIntro: (skip) => engine.startChamberFromIntro(skip),
    onCloseChamberIntro: () => engine.closeChamberIntro(),
    getChamberIntro: (id) => engine.getChamberIntroData(id),
    onUiSound: (t) => engine.playUiSound(t),
  });

  engine.openChamberIntro(1);
  ui.sync(engine.getState());
  assert.strictEqual(domElements['chamber-intro-screen'].classList.contains('is-hidden'), false);
  assert.strictEqual(domElements['intro-stat-grid'].textContent, '9×5');
  assert.strictEqual(domElements['intro-stat-optics'].textContent, '1 MOV / 1 FIX');
  assert.strictEqual(domElements['intro-stat-anodes'].textContent, '1 ANODE');
  assert.ok(domElements['intro-difficulty-desc'].textContent.length > 15);
});

console.log(`ALL LEVEL DESIGN & BALANCING TESTS PASSED (${passed}/${passed} suites)`);
