'use strict';

const assert = require('assert');

// Minimal DOM/window shim so PuzzleBoard and GameplayScene run cleanly in Node
global.window = global;
global.document = {
  createElement() {
    const noop = () => {};
    const noopGrad = () => ({ addColorStop: noop });
    return {
      width: 0,
      height: 0,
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
        };
      },
    };
  },
};

const CONFIG = require('../js/config.js');
require('../js/board.js');
const {
  TargetReceiver,
  checkReceiverIntersection,
  validateReceiverEntry,
  activateReceiver,
  deactivateReceiver,
  resetReceiver,
} = require('../js/entities.js');
const { LaserBeam } = require('../js/laser.js');
const { GameplayScene } = require('../js/scene.js');

function assertNear(actual, expected, eps, msg) {
  assert.ok(
    Math.abs(actual - expected) <= eps,
    `${msg}: expected ${expected} +/- ${eps}, got ${actual}`
  );
}

function makeReceiver(x, y, options = {}) {
  const rx = new TargetReceiver({
    col: options.col || 0,
    row: options.row || 0,
    cellSize: options.cellSize || 64,
    orientation: options.orientation || 'UP',
    acceptedDirection: options.acceptedDirection || 'DOWN',
    angularTolerance:
      typeof options.angularTolerance === 'number' ? options.angularTolerance : 15,
  });
  rx.position.x = x;
  rx.position.y = y;
  return rx;
}

function runTests() {
  // 1. Direct laser-to-aperture intersection
  {
    const rx = makeReceiver(300, 300, {
      cellSize: 64,
      orientation: 'UP',
      acceptedDirection: 'DOWN',
    });
    const segs = [{ startX: 300, startY: 100, endX: 300, endY: 400 }];
    const hit = checkReceiverIntersection(segs, rx);

    assert.ok(hit && hit.intersected, 'direct vertical segment intersects aperture');
    assert.strictEqual(hit.segmentIndex, 0);
    assertNear(hit.point.x, 300, 1e-6, 'entry x');
    assertNear(hit.point.y, 300 - rx.getApertureRadius(), 1e-6, 'entry y on aperture rim');
    assertNear(hit.distanceToCenter, 0, 1e-6, 'passes through center');

    // Beam terminating right inside the aperture center also intersects
    const endpointSegs = [{ startX: 300, startY: 100, endX: 300, endY: 300 }];
    const hitEndpoint = checkReceiverIntersection(endpointSegs, rx);
    assert.ok(hitEndpoint && hitEndpoint.intersected, 'segment ending at aperture center intersects');
  }

  // 2. Laser missing the receiver
  {
    const rx = makeReceiver(300, 300, { cellSize: 64 });
    // Far parallel beam
    const missFar = checkReceiverIntersection(
      [{ startX: 420, startY: 100, endX: 420, endY: 400 }],
      rx
    );
    assert.strictEqual(missFar, null, 'far parallel laser misses receiver');

    // Beam aimed directly at receiver but terminating before reaching aperture
    const stopShort = checkReceiverIntersection(
      [{ startX: 300, startY: 100, endX: 300, endY: 300 - rx.getApertureRadius() - 5 }],
      rx
    );
    assert.strictEqual(stopShort, null, 'beam stopping short of aperture misses receiver');
  }

  // 3. Laser passing near the receiver without hitting it (including outer housing rim & same cell)
  {
    const rx = makeReceiver(300, 300, { cellSize: 64 });
    const apertureR = rx.getApertureRadius(); // ~14.08
    const housingR = rx.getHousingRadius(); // ~21.76

    // Passes inside same grid cell (dx = 26 < cellSize*0.5 = 32) but outside housing & aperture
    const nearCell = checkReceiverIntersection(
      [{ startX: 300 + 26, startY: 100, endX: 300 + 26, endY: 400 }],
      rx
    );
    assert.strictEqual(nearCell, null, 'same-cell near miss does not trigger grid-proximity hit');

    // Clips outer metallic housing rim (between apertureR and housingR) without entering aperture
    const rimX = 300 + (apertureR + housingR) * 0.5;
    const outerHousingOnly = checkReceiverIntersection(
      [{ startX: rimX, startY: 100, endX: rimX, endY: 400 }],
      rx
    );
    assert.strictEqual(
      outerHousingOnly,
      null,
      'hitting outer housing outside aperture must not trigger intersection'
    );
  }

  // 4. Correct incoming direction
  {
    const rx = makeReceiver(300, 300, {
      orientation: 'UP',
      acceptedDirection: 'DOWN',
      angularTolerance: 15,
    });
    const hit = checkReceiverIntersection(
      [{ startX: 300, startY: 100, endX: 300, endY: 400 }],
      rx
    );
    const entry = validateReceiverEntry(hit, rx);
    assert.strictEqual(entry.valid, true, 'exact DOWN incoming beam is valid');
    assertNear(entry.angleDeg, 0, 1e-6, 'angle error is 0 deg');

    // Also test a RIGHT-accepting receiver (facing LEFT)
    const rxRight = makeReceiver(300, 300, {
      orientation: 'LEFT',
      acceptedDirection: 'RIGHT',
      angularTolerance: 15,
    });
    const hitRight = checkReceiverIntersection(
      [{ startX: 100, startY: 300, endX: 400, endY: 300 }],
      rxRight
    );
    const entryRight = validateReceiverEntry(hitRight, rxRight);
    assert.strictEqual(entryRight.valid, true, 'exact RIGHT incoming beam is valid');
  }

  // 5. Incorrect incoming direction
  {
    const rx = makeReceiver(300, 300, {
      orientation: 'UP',
      acceptedDirection: 'DOWN',
      angularTolerance: 15,
    });

    // Opposite direction (UP into rear housing)
    const hitOpposite = checkReceiverIntersection(
      [{ startX: 300, startY: 400, endX: 300, endY: 100 }],
      rx
    );
    assert.ok(hitOpposite, 'geometry intersects circle');
    const entryOpposite = validateReceiverEntry(hitOpposite, rx);
    assert.strictEqual(entryOpposite.valid, false, 'opposite direction rejected');
    assertNear(entryOpposite.angleDeg, 180, 1e-6, 'opposite angle is 180 deg');

    // Perpendicular direction (RIGHT into side housing)
    const hitSide = checkReceiverIntersection(
      [{ startX: 100, startY: 300, endX: 400, endY: 300 }],
      rx
    );
    const entrySide = validateReceiverEntry(hitSide, rx);
    assert.strictEqual(entrySide.valid, false, 'perpendicular direction rejected');
    assertNear(entrySide.angleDeg, 90, 1e-6, 'perpendicular angle is 90 deg');
  }

  // 6. Angular tolerance boundaries
  {
    const rx = makeReceiver(300, 300, {
      orientation: 'UP',
      acceptedDirection: 'DOWN',
      angularTolerance: 15,
    });

    const degToVec = (degOffset) => {
      // 0 deg offset = DOWN (0, 1)
      const rad = (degOffset * Math.PI) / 180;
      return { x: Math.sin(rad), y: Math.cos(rad) };
    };

    const inside = validateReceiverEntry(degToVec(14.9), rx);
    assert.strictEqual(inside.valid, true, '14.9 deg within 15 deg tolerance');

    const exactBoundary = validateReceiverEntry(degToVec(15), rx);
    assert.strictEqual(exactBoundary.valid, true, '15.0 deg exact boundary accepted');

    const outside = validateReceiverEntry(degToVec(15.1), rx);
    assert.strictEqual(outside.valid, false, '15.1 deg outside 15 deg tolerance rejected');
  }

  // 7. Receiver activation
  {
    const rx = makeReceiver(300, 300);
    assert.strictEqual(rx.isConnected, false, 'initially disconnected');
    assert.strictEqual(rx.active, false, 'initially inactive');

    activateReceiver(rx, { point: { x: 300, y: 286 } });
    assert.strictEqual(rx.isConnected, true, 'isConnected becomes true');
    assert.strictEqual(rx.active, true, 'active becomes true');
    assert.ok(rx.activationRings.length >= 1, 'spawns activation recognition rings');
    assert.ok(rx.particles.length >= 1, 'spawns activation particles');

    rx.update(0.25);
    assert.ok(rx.activationProgress > 0.5, 'smooth activation progress advances');
  }

  // 8. Receiver deactivation after changing bumper geometry + no redundant recalc when static
  {
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    assert.strictEqual(scene.isReceiverConnected(), false, 'Level 1 starts disconnected');

    // Track updateReceiverState calls to confirm no unnecessary recalculation when geometry is unchanged
    let recalcCount = 0;
    const origUpdateReceiver = scene.updateReceiverState.bind(scene);
    scene.updateReceiverState = function () {
      recalcCount += 1;
      return origUpdateReceiver();
    };

    // Update frames with unchanged geometry -> should NOT recalculate receiver
    scene.updateLaser(0.016);
    scene.updateLaser(0.016);
    assert.strictEqual(recalcCount, 0, 'skips receiver recalculation when geometry unchanged');

    // Rotate movable bumper at (1,1) from 45 -> 135 deg (+90) to solve Level 1
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90);
    assert.strictEqual(recalcCount, 1, 'recalculates once after bumper rotation');
    assert.strictEqual(scene.isReceiverConnected(), true, 'Level 1 activates on valid path');

    // Move bumper away via drag -> breaks laser path -> receiver deactivates
    const targetCoords = scene.board.gridToScreen(2, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(targetCoords.centerX, targetCoords.centerY);
    scene.commitDrag();
    assert.strictEqual(recalcCount, 2, 'recalculates once after bumper movement');
    assert.strictEqual(scene.isReceiverConnected(), false, 'receiver deactivates when path breaks');
    assert.strictEqual(scene.receiver.active, false);

    // Move bumper back to (1,1) -> activates again
    const origCoords = scene.board.gridToScreen(1, 1);
    scene.beginDrag(movable, movable.position.x, movable.position.y);
    scene.updateDrag(origCoords.centerX, origCoords.centerY);
    scene.commitDrag();
    assert.strictEqual(scene.isReceiverConnected(), true, 'receiver reactivates when moved back');

    // Change emitter direction -> recalculates and deactivates
    scene.setEmitterDirection('RIGHT');
    assert.strictEqual(scene.isReceiverConnected(), false, 'emitter direction change updates receiver');
  }

  // 9. Receiver reset (direct helper and GameplayScene.resetGameplay)
  {
    const rx = makeReceiver(300, 300);
    activateReceiver(rx, { point: { x: 300, y: 286 } });
    rx.update(0.3);
    assert.strictEqual(rx.isConnected, true);

    deactivateReceiver(rx);
    assert.strictEqual(rx.isConnected, false);
    assert.strictEqual(rx.active, false);

    activateReceiver(rx, { point: { x: 300, y: 286 } });
    rx.update(0.3);
    resetReceiver(rx);
    assert.strictEqual(rx.isConnected, false);
    assert.strictEqual(rx.active, false);
    assert.strictEqual(rx.activationProgress, 0);
    assert.strictEqual(rx.activationRings.length, 0);
    assert.strictEqual(rx.particles.length, 0);

    // Scene resetGameplay clears activation cleanly
    const scene = new GameplayScene(CONFIG);
    scene.initializeLevel(CONFIG.LEVELS[0]);
    const movable = scene.bumpers.find((b) => b.isMovable());
    scene.selectBumper(movable);
    scene.rotateSelectedBumper(90);
    assert.strictEqual(scene.isReceiverConnected(), true);

    scene.resetGameplay();
    assert.strictEqual(scene.isReceiverConnected(), false, 'resetGameplay clears receiver state');
    assert.strictEqual(scene.receiver.activationProgress, 0);
  }

  // 10. All five level configurations: initially disconnected + valid geometric solution path
  {
    const initialState = CONFIG.createInitialState();
    assert.deepStrictEqual(initialState.unlockedLevels, [1], 'level progression lock preserved');
    assert.strictEqual(CONFIG.LEVELS.length, 5, '5 levels preserved');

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

    for (let i = 0; i < CONFIG.LEVELS.length; i++) {
      const lvl = CONFIG.LEVELS[i];
      assert.ok(lvl.receiver && lvl.receiver.orientation, `level ${lvl.id} has receiver orientation`);
      assert.ok(lvl.receiver.acceptedDirection, `level ${lvl.id} has acceptedDirection`);
      assert.strictEqual(
        typeof lvl.receiver.angularTolerance,
        'number',
        `level ${lvl.id} has angularTolerance`
      );

      const scene = new GameplayScene(CONFIG);
      scene.initializeLevel(lvl);
      assert.strictEqual(
        scene.isReceiverConnected(),
        false,
        `level ${lvl.id} (${lvl.code}) starts disconnected`
      );

      const moves = levelSolutions[lvl.id];
      for (let m = 0; m < moves.length; m++) {
        const move = moves[m];
        const bumper = scene.bumpers[move.idx];
        assert.ok(bumper && bumper.isMovable(), `level ${lvl.id} bumper ${move.idx} is movable`);
        bumper.position.col = move.col;
        bumper.position.row = move.row;
        bumper.rotation = move.rotation;
        bumper.visualRotation = move.rotation;
        bumper.syncScreenPosition(scene.board);
      }
      scene.retraceLaser();
      assert.strictEqual(
        scene.isReceiverConnected(),
        true,
        `level ${lvl.id} (${lvl.code}) activates receiver along valid bumper path`
      );
    }
  }

  console.log('ALL_RECEIVER_TESTS_PASSED (10 test suites)');
}

runTests();
