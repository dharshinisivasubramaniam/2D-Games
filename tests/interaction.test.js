'use strict';

const assert = require('assert');
const {
  Bumper,
  normalizeAngleDeg,
  shortestAngleDelta,
  isPointInRotatedBumper,
  validateBumperPlacement,
} = require('../js/entities.js');

function runTests() {
  // 1. Angle normalization & shortest delta
  {
    assert.strictEqual(normalizeAngleDeg(45), 45);
    assert.strictEqual(normalizeAngleDeg(135), 135);
    assert.strictEqual(normalizeAngleDeg(360), 0);
    assert.strictEqual(normalizeAngleDeg(-45), 315);
    assert.strictEqual(shortestAngleDelta(315, 45), 90);
    assert.strictEqual(shortestAngleDelta(45, 315), -90);
  }

  // 2. Fixed vs movable bumper rotation & smooth visual interpolation
  {
    const fixed = new Bumper({ col: 7, row: 1, rotation: 45, type: 'fixed' });
    assert.strictEqual(fixed.isMovable(), false);
    assert.strictEqual(fixed.rotateBy(45), false);
    assert.strictEqual(fixed.rotation, 45, 'fixed bumper must never rotate');

    const movable = new Bumper({
      col: 1,
      row: 1,
      rotation: 135,
      type: 'movable',
      rotationAnimSpeed: 360,
    });
    assert.strictEqual(movable.isMovable(), true);

    // Clockwise (+45)
    assert.strictEqual(movable.rotateBy(45), true);
    assert.strictEqual(movable.rotation, 180, 'logical rotation updates immediately');
    assert.strictEqual(movable.visualRotation, 135, 'visual rotation starts smooth transition');

    movable.update(0.05); // +18 deg at 360 deg/s
    assert.strictEqual(movable.visualRotation, 153);
    movable.update(0.2); // finishes converging to 180
    assert.strictEqual(movable.visualRotation, 180);

    // Counterclockwise (-45) back to 135, then -90 to 45
    movable.rotateBy(-45);
    assert.strictEqual(movable.rotation, 135);
    movable.rotateBy(-90);
    assert.strictEqual(movable.rotation, 45);
  }

  // 3. Accurate rotated geometry hit-testing
  {
    const b45 = new Bumper({ col: 0, row: 0, rotation: 45, width: 60, height: 8, type: 'movable' });
    b45.position.x = 200;
    b45.position.y = 200;

    // Center hit
    assert.strictEqual(isPointInRotatedBumper(200, 200, b45, 8), true);

    // Point along 45-deg arm (+22, +22) inside halfW=30
    assert.strictEqual(isPointInRotatedBumper(220, 220, b45, 8), true);

    // Off-axis point perpendicular to 45-deg bar (+22, -22) distance ~31px > halfH+pad=12
    assert.strictEqual(isPointInRotatedBumper(222, 178, b45, 8), false);

    // Same point SHOULD hit a 135-deg bumper (arm lies along (+1, -1))
    const b135 = new Bumper({ col: 0, row: 0, rotation: 135, width: 60, height: 8, type: 'movable' });
    b135.position.x = 200;
    b135.position.y = 200;
    assert.strictEqual(isPointInRotatedBumper(218, 182, b135, 8), true);
  }

  // 4. Placement validation: bounds, chasm, overlap with emitter/receiver/other bumper
  {
    const mockBoard = {
      cols: 9,
      rows: 5,
      isChasmCell(col, row) {
        return col >= 3 && col <= 5;
      },
    };
    const emitter = { position: { col: 1, row: 3 } };
    const receiver = { position: { col: 7, row: 3 } };
    const moving = new Bumper({ col: 1, row: 1, rotation: 135, type: 'movable' });
    const fixed = new Bumper({ col: 7, row: 1, rotation: 45, type: 'fixed' });
    const bumpers = [moving, fixed];

    // Valid open platform cell
    assert.deepStrictEqual(
      validateBumperPlacement(2, 2, moving, mockBoard, emitter, receiver, bumpers),
      { valid: true, reason: 'VALID' }
    );

    // Same cell as moving bumper itself is valid
    assert.deepStrictEqual(
      validateBumperPlacement(1, 1, moving, mockBoard, emitter, receiver, bumpers),
      { valid: true, reason: 'VALID' }
    );

    // Out of bounds
    assert.deepStrictEqual(
      validateBumperPlacement(-1, 2, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OUT_OF_BOUNDS' }
    );
    assert.deepStrictEqual(
      validateBumperPlacement(9, 2, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OUT_OF_BOUNDS' }
    );
    assert.deepStrictEqual(
      validateBumperPlacement(2, 5, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OUT_OF_BOUNDS' }
    );

    // Chasm void
    assert.deepStrictEqual(
      validateBumperPlacement(4, 2, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'CHASM' }
    );

    // Overlaps with emitter, receiver, or another bumper
    assert.deepStrictEqual(
      validateBumperPlacement(1, 3, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OCCUPIED' }
    );
    assert.deepStrictEqual(
      validateBumperPlacement(7, 3, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OCCUPIED' }
    );
    assert.deepStrictEqual(
      validateBumperPlacement(7, 1, moving, mockBoard, emitter, receiver, bumpers),
      { valid: false, reason: 'OCCUPIED' }
    );
  }

  console.log('ALL_INTERACTION_TESTS_PASSED (4 test suites)');
}

runTests();
