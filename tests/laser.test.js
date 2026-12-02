'use strict';

const assert = require('assert');
const {
  LaserBeam,
  normalizeVector,
  reflectVector,
  intersectRayOBB,
  intersectRayBounds,
} = require('../js/laser.js');

const EPS = 1e-6;

function assertNear(actual, expected, msg) {
  assert.ok(
    Math.abs(actual - expected) <= EPS,
    `${msg}: expected ${expected}, got ${actual}`
  );
}

function makeBumper(x, y, rotation, width = 56, height = 8) {
  return {
    position: { x, y },
    width,
    height,
    rotation,
  };
}

function runTests() {
  // 1. Vector normalization & reflection formula R = D - 2(D·N)N
  {
    const n = normalizeVector(3, 4);
    assertNear(n.x, 0.6, 'normalize x');
    assertNear(n.y, 0.8, 'normalize y');

    // Horizontal ray hitting 45-deg surface normal (-1/sqrt2, 1/sqrt2) -> vertical DOWN (0, 1)
    const invSqrt2 = 1 / Math.sqrt(2);
    const r45 = reflectVector(1, 0, -invSqrt2, invSqrt2);
    assertNear(r45.x, 0, '45-deg reflection x');
    assertNear(r45.y, 1, '45-deg reflection y');

    // Horizontal ray hitting 135-deg surface normal (-1/sqrt2, -1/sqrt2) -> vertical UP (0, -1)
    const r135 = reflectVector(1, 0, -invSqrt2, -invSqrt2);
    assertNear(r135.x, 0, '135-deg reflection x');
    assertNear(r135.y, -1, '135-deg reflection y');

    // Diagonal ray (1, 1) hitting horizontal wall normal (0, -1) -> (1, -1)/sqrt2
    const rDiag = reflectVector(1, 1, 0, -1);
    assertNear(rDiag.x, invSqrt2, 'diagonal reflection x');
    assertNear(rDiag.y, -invSqrt2, 'diagonal reflection y');
  }

  // 2. Horizontal, vertical, and diagonal propagation without obstacles
  {
    const bounds = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
    const beamH = new LaserBeam(null, { origin: { x: 50, y: 200 }, direction: { x: 1, y: 0 } });
    beamH.trace([], bounds);
    assert.strictEqual(beamH.segments.length, 1);
    assertNear(beamH.segments[0].endX, 500, 'horizontal endX');
    assertNear(beamH.segments[0].endY, 200, 'horizontal endY');

    const beamV = new LaserBeam(null, { origin: { x: 120, y: 350 }, direction: { x: 0, y: -1 } });
    beamV.trace([], bounds);
    assert.strictEqual(beamV.segments.length, 1);
    assertNear(beamV.segments[0].endX, 120, 'vertical endX');
    assertNear(beamV.segments[0].endY, 0, 'vertical endY');

    const beamD = new LaserBeam(null, { origin: { x: 100, y: 100 }, direction: { x: 1, y: 1 } });
    beamD.trace([], bounds);
    assert.strictEqual(beamD.segments.length, 1);
    assertNear(beamD.segments[0].endX, 400, 'diagonal endX');
    assertNear(beamD.segments[0].endY, 400, 'diagonal endY');
  }

  // 3. Exact ray-vs-OBB intersection & nearest bumper selection (45-deg & 135-deg)
  {
    const nearBumper = makeBumper(200, 100, 45, 56, 8);
    const farBumper = makeBumper(350, 100, 135, 56, 8);

    const hitNear = intersectRayOBB(50, 100, 1, 0, nearBumper, 0.05);
    assert.ok(hitNear, 'should hit 45-deg bumper');
    // For height=8 (halfH=4) at 45 deg along y=100, entry x = 200 - 4*sqrt(2)
    assertNear(hitNear.point.x, 200 - 4 * Math.sqrt(2), '45-deg exact hit x');
    assertNear(hitNear.point.y, 100, '45-deg exact hit y');

    const bounds = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
    const beam = new LaserBeam(null, { origin: { x: 50, y: 100 }, direction: { x: 1, y: 0 } });
    beam.trace([farBumper, nearBumper], bounds);
    assert.strictEqual(beam.segments.length, 2, 'selects nearest bumper first');
    assert.strictEqual(beam.segments[0].hitBumper, nearBumper);
    assertNear(beam.segments[1].endY, 400, 'reflects downward to bottom bound');
  }

  // 4. Multiple consecutive reflections (Level 1 geometry path: UP -> 135° -> RIGHT -> 45° -> DOWN)
  {
    const b1 = makeBumper(100, 100, 135, 56, 8);
    const b2 = makeBumper(400, 100, 45, 56, 8);
    const bounds = { minX: 0, minY: 0, maxX: 500, maxY: 400 };
    const beam = new LaserBeam(null, { origin: { x: 100, y: 300 }, direction: { x: 0, y: -1 } });
    beam.trace([b1, b2], bounds);

    assert.strictEqual(beam.segments.length, 3, 'two bounces produce 3 segments');
    assertNear(beam.segments[0].endX, 100, 'seg 0 x');
    assertNear(beam.segments[2].endX, 100 + (400 - 100), 'seg 2 cancels thickness shift back to x=400');
    assertNear(beam.segments[2].endY, 400, 'seg 2 terminates at bottom bound');
  }

  // 5. No infinite reflection loops & maximum bounce limit enforced
  {
    // Two opposing horizontal mirrors forming an infinite trap
    const topMirror = makeBumper(200, 100, 0, 100, 8);
    const bottomMirror = makeBumper(200, 300, 0, 100, 8);
    const bounds = { minX: 0, minY: 0, maxX: 500, maxY: 500 };

    const beam = new LaserBeam(null, {
      origin: { x: 200, y: 200 },
      direction: { x: 0, y: -1 },
      maxBounces: 6,
      maxSegments: 20,
      maxDistance: 10000,
    });
    beam.trace([topMirror, bottomMirror], bounds);
    assert.strictEqual(beam.segments.length, 7, '6 bounces -> 7 segments max without hanging');
  }

  // 6. Maximum distance limit enforced
  {
    const bounds = { minX: 0, minY: 0, maxX: 2000, maxY: 2000 };
    const beam = new LaserBeam(null, {
      origin: { x: 10, y: 100 },
      direction: { x: 1, y: 0 },
      maxDistance: 250,
    });
    beam.trace([], bounds);
    assert.strictEqual(beam.segments.length, 1);
    assertNear(beam.totalDistance, 250, 'maxDistance caps total beam length');
    assertNear(beam.segments[0].endX, 260, 'maxDistance endX');
  }

  // 7. Maximum segments limit enforced
  {
    const topMirror = makeBumper(200, 100, 0, 100, 8);
    const bottomMirror = makeBumper(200, 300, 0, 100, 8);
    const beam = new LaserBeam(null, {
      origin: { x: 200, y: 200 },
      direction: { x: 0, y: -1 },
      maxBounces: 50,
      maxSegments: 3,
      maxDistance: 10000,
    });
    beam.trace([topMirror, bottomMirror], { minX: 0, minY: 0, maxX: 500, maxY: 500 });
    assert.strictEqual(beam.segments.length, 3, 'maxSegments caps segment count');
  }

  // 8. Bounds ray exit check
  {
    const t = intersectRayBounds(100, 100, 1, 0, { minX: 0, minY: 0, maxX: 300, maxY: 200 }, 0.05);
    assertNear(t, 200, 'ray exits right bound at distance 200');
  }

  console.log('ALL_LASER_MATH_TESTS_PASSED (8 test suites)');
}

runTests();
