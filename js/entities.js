/**
 * Laser Viaduct — Laboratory Optical Entities
 * Phase 10: LaserEmitter (8-way interactive control & smooth rotation),
 * TargetReceiver, GlassAnode, and angled Bumper entities.
 */
(function (global) {
  'use strict';

  const EMITTER_DIRECTIONS = Object.freeze([
    'RIGHT',
    'DOWN_RIGHT',
    'DOWN',
    'DOWN_LEFT',
    'LEFT',
    'UP_LEFT',
    'UP',
    'UP_RIGHT',
  ]);

  const DIRECTION_TO_RAD = Object.freeze({
    RIGHT: 0,
    DOWN_RIGHT: Math.PI * 0.25,
    DOWN: Math.PI * 0.5,
    DOWN_LEFT: Math.PI * 0.75,
    LEFT: Math.PI,
    UP_LEFT: -Math.PI * 0.75,
    UP: -Math.PI * 0.5,
    UP_RIGHT: -Math.PI * 0.25,
  });

  function normalizeAngleRad(rad) {
    const twoPi = Math.PI * 2;
    let r = rad % twoPi;
    if (r <= -Math.PI) r += twoPi;
    if (r > Math.PI) r -= twoPi;
    return r;
  }

  function shortestAngleDeltaRad(fromRad, toRad) {
    return normalizeAngleRad(toRad - fromRad);
  }

  function getEmitterDirectionFromAngleDeg(deg) {
    const norm = ((deg % 360) + 360) % 360;
    const index = ((Math.round(norm / 45) % 8) + 8) % 8;
    return EMITTER_DIRECTIONS[index];
  }

  function createPosition(col, row) {
    return { col: col || 0, row: row || 0, x: 0, y: 0 };
  }

  function normalizeDirVector(x, y, fallback) {
    const len = Math.hypot(x, y);
    if (len <= 1e-9) {
      return fallback ? { x: fallback.x, y: fallback.y } : { x: 1, y: 0 };
    }
    return { x: x / len, y: y / len };
  }

  function resolveDirectionVector(direction, fallback) {
    const fb = fallback || { x: 0, y: 1 };
    if (
      direction &&
      typeof direction === 'object' &&
      typeof direction.x === 'number' &&
      typeof direction.y === 'number'
    ) {
      return normalizeDirVector(direction.x, direction.y, fb);
    }
    if (typeof direction === 'number' && Number.isFinite(direction)) {
      return normalizeDirVector(Math.cos(direction), Math.sin(direction), fb);
    }
    if (typeof direction === 'string') {
      const key = direction.toUpperCase();
      if (key in DIRECTION_TO_RAD) {
        const rad = DIRECTION_TO_RAD[key];
        return normalizeDirVector(Math.cos(rad), Math.sin(rad), fb);
      }
    }
    return { x: fb.x, y: fb.y };
  }

  class LaserEmitter {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.active = opts.active !== undefined ? Boolean(opts.active) : true;
      this.color = opts.color || '#22d3ee';
      this.cellSize = opts.cellSize || 64;
      this.pulsePhase = 0;
      this.animSpeed =
        typeof opts.animSpeed === 'number' && opts.animSpeed > 0 ? opts.animSpeed : 3.0;
      this.flashDuration =
        typeof opts.flashDuration === 'number' && opts.flashDuration > 0 ? opts.flashDuration : 0.28;
      this.direction = 'RIGHT';
      this.rotation = 0;
      this.visualRotation = 0;
      this.rotationAnimSpeed =
        typeof opts.rotationAnimSpeed === 'number' ? opts.rotationAnimSpeed : 540;
      this.isSelected = Boolean(opts.isSelected);
      this.isHovered = false;
      this.selectionAlpha = this.isSelected ? 1 : 0;
      this.selectionPulse = 0;
      this.alignmentPulse = 0;
      this.emissionFlash = 0;

      if (typeof opts.rotation === 'number') {
        this.setRotation(opts.rotation, true);
      } else {
        this.setDirection(opts.direction || 'RIGHT', true);
      }
      this.visualRotation = this.rotation;
    }

    setDirection(direction, immediate) {
      if (direction && typeof direction === 'object' && typeof direction.x === 'number' && typeof direction.y === 'number') {
        const len = Math.hypot(direction.x, direction.y);
        if (len > 1e-9) {
          this.rotation = normalizeAngleRad(Math.atan2(direction.y, direction.x));
          this.direction = { x: direction.x / len, y: direction.y / len };
          if (immediate) {
            this.visualRotation = this.rotation;
          }
          return;
        }
      }

      const key = typeof direction === 'string' ? direction.toUpperCase() : 'RIGHT';
      const resolved = key in DIRECTION_TO_RAD ? key : 'RIGHT';
      this.direction = resolved;
      this.rotation = DIRECTION_TO_RAD[resolved];
      if (immediate) {
        this.visualRotation = this.rotation;
      }
    }

    setRotation(radians, immediate) {
      this.rotation = normalizeAngleRad(typeof radians === 'number' ? radians : 0);
      this.direction = {
        x: Math.cos(this.rotation),
        y: Math.sin(this.rotation),
      };
      if (immediate) {
        this.visualRotation = this.rotation;
      }
    }

    getAngleDeg() {
      const raw = normalizeAngleDeg((this.rotation * 180) / Math.PI);
      const snapped = Math.round(raw);
      return Math.abs(raw - snapped) < 1e-4 ? (snapped % 360) : raw;
    }

    getDirectionName() {
      if (typeof this.direction === 'string' && this.direction in DIRECTION_TO_RAD) {
        return this.direction;
      }
      return getEmitterDirectionFromAngleDeg(this.getAngleDeg());
    }

    rotateBy(deltaDeg, immediate) {
      if (typeof deltaDeg !== 'number' || !Number.isFinite(deltaDeg)) {
        return false;
      }
      const nextDir = getEmitterDirectionFromAngleDeg(this.getAngleDeg() + deltaDeg);
      const prevRotation = this.rotation;
      this.direction = nextDir;
      this.rotation = DIRECTION_TO_RAD[nextDir];
      if (immediate) {
        this.visualRotation = this.rotation;
      }
      this.triggerAlignmentPulse();
      return Math.abs(shortestAngleDeltaRad(prevRotation, this.rotation)) > 1e-6;
    }

    alignToDirection(direction, immediate) {
      const key = typeof direction === 'string' ? direction.toUpperCase() : '';
      if (!(key in DIRECTION_TO_RAD)) {
        return false;
      }
      const targetRad = DIRECTION_TO_RAD[key];
      const changed = Math.abs(shortestAngleDeltaRad(this.rotation, targetRad)) > 1e-6;
      this.direction = key;
      this.rotation = targetRad;
      if (immediate) {
        this.visualRotation = this.rotation;
      }
      if (changed) {
        this.triggerAlignmentPulse();
      }
      return changed;
    }

    containsPoint(x, y, padding) {
      if (typeof x !== 'number' || typeof y !== 'number') return false;
      const pad = typeof padding === 'number' ? padding : 8;
      const hitRadius = this.cellSize * 0.36 + pad;
      const dx = x - this.position.x;
      const dy = y - this.position.y;
      return dx * dx + dy * dy <= hitRadius * hitRadius;
    }

    selectEmitter() {
      this.isSelected = true;
      return true;
    }

    deselectEmitter() {
      this.isSelected = false;
      return false;
    }

    isEmitterSelected() {
      return Boolean(this.isSelected);
    }

    triggerAlignmentPulse() {
      this.alignmentPulse = 1;
      this.emissionFlash = 1;
    }

    getDirectionVector() {
      const dx = Math.cos(this.rotation);
      const dy = Math.sin(this.rotation);
      const len = Math.hypot(dx, dy) || 1;
      return { x: dx / len, y: dy / len };
    }

    getNozzlePosition() {
      const nozzleOffset = this.cellSize * 0.32 * 0.95;
      return {
        x: this.position.x + Math.cos(this.rotation) * nozzleOffset,
        y: this.position.y + Math.sin(this.rotation) * nozzleOffset,
      };
    }

    syncScreenPosition(board) {
      if (!board) return;
      const coords = board.gridToScreen(this.position.col, this.position.row);
      this.position.x = coords.centerX;
      this.position.y = coords.centerY;
      this.cellSize = coords.cellSize;
    }

    update(deltaTime) {
      if (!(typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0)) {
        return;
      }
      this.pulsePhase += deltaTime * this.animSpeed;

      const targetSelectionAlpha = this.isSelected ? 1 : 0;
      const selStep = deltaTime * 8.5;
      if (this.selectionAlpha < targetSelectionAlpha) {
        this.selectionAlpha = Math.min(1, this.selectionAlpha + selStep);
      } else if (this.selectionAlpha > targetSelectionAlpha) {
        this.selectionAlpha = Math.max(0, this.selectionAlpha - selStep);
      }

      if (this.isSelected || this.selectionAlpha > 0.01) {
        this.selectionPulse += deltaTime * 3.5;
      }
      if (this.alignmentPulse > 0) {
        this.alignmentPulse = Math.max(0, this.alignmentPulse - deltaTime * 3.4);
      }
      if (this.emissionFlash > 0) {
        this.emissionFlash = Math.max(
          0,
          this.emissionFlash - deltaTime / Math.max(0.05, this.flashDuration)
        );
      }

      const delta = shortestAngleDeltaRad(this.visualRotation, this.rotation);
      if (Math.abs(delta) <= 0.002) {
        this.visualRotation = this.rotation;
      } else {
        const speedRad = (this.rotationAnimSpeed * Math.PI) / 180;
        const maxStep = speedRad * deltaTime;
        if (Math.abs(delta) <= maxStep) {
          this.visualRotation = this.rotation;
        } else {
          this.visualRotation = normalizeAngleRad(
            this.visualRotation + Math.sign(delta) * maxStep
          );
        }
      }
    }

    renderDirectionPreview(ctx, guideLength) {
      if (!ctx || !this.isSelected) return;
      const cs = this.cellSize || 64;
      const len = typeof guideLength === 'number' && guideLength > 0 ? guideLength : cs * 2.1;
      const dir = this.getDirectionVector();
      const startOffset = cs * 0.32 * 0.95;
      const startX = this.position.x + dir.x * startOffset;
      const startY = this.position.y + dir.y * startOffset;
      const endX = startX + dir.x * len;
      const endY = startY + dir.y * len;

      ctx.save();
      const grad = ctx.createLinearGradient(startX, startY, endX, endY);
      grad.addColorStop(0, 'rgba(34, 211, 238, 0.42)');
      grad.addColorStop(0.65, 'rgba(56, 189, 248, 0.22)');
      grad.addColorStop(1, 'rgba(34, 211, 238, 0)');

      ctx.strokeStyle = grad;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();

      // Predicted trajectory guide chevron along logical alignment
      const tipX = startX + dir.x * Math.min(len * 0.58, cs * 1.15);
      const tipY = startY + dir.y * Math.min(len * 0.58, cs * 1.15);
      ctx.setLineDash([]);
      ctx.translate(tipX, tipY);
      ctx.rotate(this.rotation);
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
      ctx.lineWidth = 1.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-5, -4);
      ctx.lineTo(1, 0);
      ctx.lineTo(-5, 4);
      ctx.stroke();

      ctx.restore();
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const cs = this.cellSize;
      const radius = cs * 0.32;
      const pulse = this.active ? 0.72 + 0.28 * Math.sin(this.pulsePhase) : 0.35;

      ctx.save();
      ctx.translate(x, y);

      // Smoothly fading hover or selection turntable ring (unrotated)
      if (this.selectionAlpha > 0.01 || this.isHovered) {
        const selWave = 0.58 + 0.22 * Math.sin(this.selectionPulse);
        const ringAlpha = Math.max(
          this.isHovered ? 0.34 : 0,
          selWave * this.selectionAlpha
        );
        ctx.strokeStyle = `rgba(34, 211, 238, ${ringAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.25 + 0.6 * this.selectionAlpha;
        ctx.beginPath();
        ctx.arc(0, 0, cs * 0.41, 0, Math.PI * 2);
        ctx.stroke();

        if (this.selectionAlpha > 0.05) {
          ctx.strokeStyle = `rgba(56, 189, 248, ${(0.35 * this.selectionAlpha).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, cs * 0.47, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Subtle optical alignment pulse when rotated
      if (this.alignmentPulse > 0) {
        const p = 1 - this.alignmentPulse;
        const pulseR = radius * (1.1 + p * 0.65);
        ctx.strokeStyle = `rgba(34, 211, 238, ${(this.alignmentPulse * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.arc(0, 0, pulseR, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.rotate(this.visualRotation);

      // Base mounting plate
      ctx.fillStyle = '#0d1526';
      ctx.strokeStyle = this.isSelected
        ? 'rgba(34, 211, 238, 0.85)'
        : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Emitter barrel housing pointing along local +X (visualRotation direction)
      const barrelW = radius * 0.95;
      const barrelH = radius * 0.58;
      ctx.fillStyle = '#1b2840';
      ctx.strokeStyle = this.isSelected
        ? 'rgba(34, 211, 238, 0.85)'
        : 'rgba(56, 189, 248, 0.55)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.rect(0, -barrelH * 0.5, barrelW, barrelH);
      ctx.fill();
      ctx.stroke();

      // Rear tungsten stabilizer accent
      ctx.fillStyle = 'rgba(245, 158, 11, 0.85)';
      ctx.fillRect(-radius * 0.65, -3, 5, 6);

      // Glowing cyan core
      const glowRadius = radius * 0.68;
      const coreGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, glowRadius);
      coreGrad.addColorStop(0, '#e0faff');
      coreGrad.addColorStop(0.38, this.color);
      coreGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');

      ctx.globalAlpha = pulse;
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.fillStyle = this.active ? this.color : '#475569';
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.28, 0, Math.PI * 2);
      ctx.fill();

      // Subtle nozzle glow while emitting + brief emission flash on rotation
      if (this.active) {
        const nozzleR = radius * (0.45 + 0.4 * (this.emissionFlash || 0));
        const nozzleAlpha = 0.28 + 0.14 * Math.sin(this.pulsePhase) + 0.52 * (this.emissionFlash || 0);
        const nozzleGrad = ctx.createRadialGradient(barrelW, 0, 0.5, barrelW, 0, nozzleR);
        nozzleGrad.addColorStop(0, `rgba(224, 250, 255, ${Math.min(0.95, nozzleAlpha).toFixed(3)})`);
        nozzleGrad.addColorStop(0.5, `rgba(34, 211, 238, ${Math.min(0.6, nozzleAlpha * 0.55).toFixed(3)})`);
        nozzleGrad.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = nozzleGrad;
        ctx.beginPath();
        ctx.arc(barrelW, 0, nozzleR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Direction indicator chevron
      const tipX = barrelW + radius * 0.42;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.85 * pulse;
      ctx.beginPath();
      ctx.moveTo(tipX - 6, -5);
      ctx.lineTo(tipX, 0);
      ctx.lineTo(tipX - 6, 5);
      ctx.stroke();

      ctx.restore();

      // Current angle & orientation readout when emitter is selected
      if (this.isSelected) {
        ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(34, 211, 238, 0.95)';
        ctx.fillText(
          `${this.getDirectionName()} · ${Math.round(this.getAngleDeg())}°`,
          0,
          -cs * 0.49
        );
      }

      ctx.restore();
    }
  }

  class TargetReceiver {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.isConnected = Boolean(opts.isConnected);
      this.active = opts.active !== undefined ? Boolean(opts.active) : this.isConnected;
      this.color = opts.color || '#22d3ee';
      this.cellSize = opts.cellSize || 64;

      this.housingRadiusRatio =
        typeof opts.housingRadiusRatio === 'number' ? opts.housingRadiusRatio : 0.34;
      this.apertureRadiusRatio =
        typeof opts.apertureRadiusRatio === 'number' ? opts.apertureRadiusRatio : 0.22;
      this.angularTolerance =
        typeof opts.angularTolerance === 'number'
          ? opts.angularTolerance
          : (typeof opts.toleranceDeg === 'number' ? opts.toleranceDeg : 15);

      this.activationSpeed = opts.activationSpeed || 4.5;
      this.deactivationSpeed = opts.deactivationSpeed || 6.0;

      this.pulsePhase = 0;
      this.activationProgress = this.isConnected ? 1 : 0;
      this.successBoost = 0;
      this.isRejected = false;
      this.rejectionReason = '';
      this.rejectionPulse = 0;
      this.ringCooldown = 0;
      this.particleCooldown = 0;
      this.activationRings = [];
      this.particles = [];
      this.lastHitPoint = null;

      this.orientation = 'UP';
      this.orientationVector = { x: 0, y: -1 };
      this.orientationAngle = -Math.PI * 0.5;
      this.acceptedDirection = 'DOWN';
      this.acceptedDirectionVector = { x: 0, y: 1 };

      this.configureDirections(opts);
    }

    configureDirections(opts) {
      const hasOrientation = opts.orientation !== undefined;
      const hasAccepted =
        opts.acceptedDirection !== undefined || opts.incomingDirection !== undefined;
      const acceptedInput =
        opts.acceptedDirection !== undefined ? opts.acceptedDirection : opts.incomingDirection;

      if (hasOrientation) {
        this.setOrientation(opts.orientation, !hasAccepted);
      }
      if (hasAccepted) {
        this.setAcceptedDirection(acceptedInput, !hasOrientation);
      }
    }

    setOrientation(orientation, syncAccepted) {
      const vec = resolveDirectionVector(orientation, { x: 0, y: -1 });
      this.orientation = orientation || 'UP';
      this.orientationVector = vec;
      this.orientationAngle = Math.atan2(vec.y, vec.x);

      if (syncAccepted) {
        this.acceptedDirectionVector = { x: -vec.x, y: -vec.y };
        this.acceptedDirection = this.acceptedDirectionVector;
      }
    }

    setAcceptedDirection(direction, syncOrientation) {
      const vec = resolveDirectionVector(direction, { x: 0, y: 1 });
      this.acceptedDirection = direction || 'DOWN';
      this.acceptedDirectionVector = vec;

      if (syncOrientation) {
        this.orientationVector = { x: -vec.x, y: -vec.y };
        this.orientationAngle = Math.atan2(
          this.orientationVector.y,
          this.orientationVector.x
        );
        this.orientation = this.orientationVector;
      }
    }

    setAngularTolerance(degrees) {
      if (typeof degrees === 'number' && Number.isFinite(degrees) && degrees >= 0) {
        this.angularTolerance = degrees;
      }
    }

    getHousingRadius() {
      return this.cellSize * this.housingRadiusRatio;
    }

    getApertureRadius() {
      return this.cellSize * this.apertureRadiusRatio;
    }

    getOrientationVector() {
      return { x: this.orientationVector.x, y: this.orientationVector.y };
    }

    getAcceptedDirectionVector() {
      return { x: this.acceptedDirectionVector.x, y: this.acceptedDirectionVector.y };
    }

    syncScreenPosition(board) {
      if (!board) return;
      const coords = board.gridToScreen(this.position.col, this.position.row);
      this.position.x = coords.centerX;
      this.position.y = coords.centerY;
      this.cellSize = coords.cellSize;
    }

    activateReceiver(hitInfo) {
      const wasConnected = this.isConnected;
      this.isConnected = true;
      this.active = true;
      this.isRejected = false;
      this.rejectionReason = '';
      this.lastHitPoint =
        hitInfo && hitInfo.point
          ? { x: hitInfo.point.x, y: hitInfo.point.y }
          : null;

      if (!wasConnected) {
        this.spawnRecognitionRing(false);
        this.spawnRecognitionRing(true);
        this.spawnActivationParticles(10);
        this.ringCooldown = 0.85;
        this.particleCooldown = 0.14;
      }
    }

    deactivateReceiver() {
      this.isConnected = false;
      this.active = false;
      this.lastHitPoint = null;
    }

    setRejectedState(rejected, reason) {
      if (this.isConnected && this.active) {
        this.isRejected = false;
        this.rejectionReason = '';
        return false;
      }
      this.isRejected = Boolean(rejected);
      this.rejectionReason = this.isRejected ? String(reason || 'INVALID_DIRECTION') : '';
      return this.isRejected;
    }

    getVisualState() {
      if (this.isConnected && this.active) {
        return this.activationProgress >= 0.85 ? 'CONNECTED' : 'DETECTING';
      }
      if (this.isRejected) {
        return 'REJECTED';
      }
      if (this.activationProgress > 0.02) {
        return 'DEACTIVATING';
      }
      return 'INACTIVE';
    }

    resetReceiver() {
      this.isConnected = false;
      this.active = false;
      this.activationProgress = 0;
      this.successBoost = 0;
      this.isRejected = false;
      this.rejectionReason = '';
      this.rejectionPulse = 0;
      this.pulsePhase = 0;
      this.ringCooldown = 0;
      this.particleCooldown = 0;
      this.activationRings.length = 0;
      this.particles.length = 0;
      this.lastHitPoint = null;
    }

    spawnSuccessBurst() {
      const outerR = this.getHousingRadius();
      this.successBoost = 1;
      this.activationRings.push({
        radius: this.getApertureRadius() * 0.7,
        maxRadius: outerR * 2.35,
        age: 0,
        duration: 0.9,
        isTungsten: false,
      });
      this.activationRings.push({
        radius: this.getApertureRadius() * 0.9,
        maxRadius: outerR * 1.9,
        age: 0,
        duration: 0.75,
        isTungsten: true,
      });
      this.spawnActivationParticles(12);
    }

    spawnRecognitionRing(isTungstenAccent) {
      const outerR = this.getHousingRadius();
      this.activationRings.push({
        radius: this.getApertureRadius() * 0.75,
        maxRadius: outerR * (isTungstenAccent ? 1.45 : 1.7),
        age: 0,
        duration: isTungstenAccent ? 0.65 : 0.85,
        isTungsten: Boolean(isTungstenAccent),
      });
    }

    spawnActivationParticles(count) {
      const maxParticles = 24;
      const cs = this.cellSize;
      const apertureR = this.getApertureRadius();

      for (let i = 0; i < count; i++) {
        if (this.particles.length >= maxParticles) break;
        const angle = (Math.PI * 2 * i) / Math.max(1, count) + (Math.random() - 0.5) * 0.5;
        const speed = cs * (0.28 + Math.random() * 0.36);
        const startDist = apertureR * (0.25 + Math.random() * 0.45);
        this.particles.push({
          x: Math.cos(angle) * startDist,
          y: Math.sin(angle) * startDist,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          radius: 1.2 + Math.random() * 1.4,
          age: 0,
          duration: 0.45 + Math.random() * 0.35,
          isTungsten: i % 4 === 0,
        });
      }
    }

    update(deltaTime) {
      if (deltaTime <= 0) return;

      this.pulsePhase += deltaTime * (this.isConnected ? 3.8 : 2.1);
      if (this.isRejected) {
        this.rejectionPulse += deltaTime * 3.0;
      }

      const targetProgress = this.isConnected ? 1 : 0;
      if (this.activationProgress < targetProgress) {
        this.activationProgress = Math.min(
          1,
          this.activationProgress + deltaTime * this.activationSpeed
        );
      } else if (this.activationProgress > targetProgress) {
        this.activationProgress = Math.max(
          0,
          this.activationProgress - deltaTime * this.deactivationSpeed
        );
      }

      if (this.isConnected && this.active) {
        this.ringCooldown -= deltaTime;
        if (this.ringCooldown <= 0) {
          this.spawnRecognitionRing(false);
          this.ringCooldown = 1.15;
        }

        this.particleCooldown -= deltaTime;
        if (this.particleCooldown <= 0) {
          this.spawnActivationParticles(1);
          this.particleCooldown = 0.22;
        }
      }

      for (let i = this.activationRings.length - 1; i >= 0; i--) {
        const ring = this.activationRings[i];
        ring.age += deltaTime;
        if (ring.age >= ring.duration) {
          this.activationRings.splice(i, 1);
        }
      }

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const pt = this.particles[i];
        pt.age += deltaTime;
        pt.x += pt.vx * deltaTime;
        pt.y += pt.vy * deltaTime;
        pt.vx *= 0.96;
        pt.vy *= 0.96;
        if (pt.age >= pt.duration) {
          this.particles.splice(i, 1);
        }
      }
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const outerR = this.getHousingRadius();
      const apertureR = this.getApertureRadius();
      const act = this.activationProgress;
      const boost = this.successBoost || 0;
      const wave = 0.5 + 0.5 * Math.sin(this.pulsePhase);

      ctx.save();
      ctx.translate(x, y);

      // Success sequence ambient receiver glow
      if (boost > 0.01) {
        const boostR = outerR * (1.8 + 0.3 * wave);
        const boostGlow = ctx.createRadialGradient(0, 0, apertureR * 0.4, 0, 0, boostR);
        boostGlow.addColorStop(0, `rgba(34, 211, 238, ${(0.34 * boost).toFixed(3)})`);
        boostGlow.addColorStop(0.55, `rgba(56, 189, 248, ${(0.16 * boost).toFixed(3)})`);
        boostGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
        ctx.fillStyle = boostGlow;
        ctx.beginPath();
        ctx.arc(0, 0, boostR, 0, Math.PI * 2);
        ctx.fill();
      }

      // Expanding recognition rings (cyan + tungsten)
      for (let i = 0; i < this.activationRings.length; i++) {
        const ring = this.activationRings[i];
        const t = ring.age / ring.duration;
        const eased = 1 - Math.pow(1 - t, 2);
        const r = ring.radius + (ring.maxRadius - ring.radius) * eased;
        const alpha = (1 - t) * 0.65;
        ctx.strokeStyle = ring.isTungsten
          ? `rgba(245, 158, 11, ${alpha.toFixed(3)})`
          : `rgba(34, 211, 238, ${alpha.toFixed(3)})`;
        ctx.lineWidth = ring.isTungsten ? 1.5 : 2;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Outer recognition halo (idle amber -> restrained warning amber on rejection -> bright pulsing cyan active)
      const rejWave = 0.5 + 0.5 * Math.sin(this.rejectionPulse || 0);
      const haloR = outerR + 3 + wave * (2.5 + 2.5 * act);
      if (this.isRejected && act <= 0.05) {
        ctx.strokeStyle = `rgba(245, 158, 11, ${(0.34 + 0.24 * rejWave).toFixed(3)})`;
        ctx.lineWidth = 2.0;
      } else {
        ctx.strokeStyle =
          act > 0.05
            ? `rgba(34, 211, 238, ${(0.18 + act * (0.28 + 0.25 * wave)).toFixed(3)})`
            : `rgba(245, 158, 11, ${(0.14 + 0.14 * wave).toFixed(3)})`;
        ctx.lineWidth = 1.5 + act * 0.6;
      }
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // Restrained directional warning arc when beam arrives from invalid direction / casing
      if (this.isRejected && act <= 0.05) {
        ctx.strokeStyle = `rgba(251, 146, 60, ${(0.42 + 0.22 * rejWave).toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, outerR + 7, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Dark metallic outer housing
      ctx.fillStyle = act > 0.5 ? '#0f1c32' : '#0b1220';
      ctx.strokeStyle =
        act > 0.05
          ? `rgba(34, 211, 238, ${(0.35 + act * 0.5).toFixed(3)})`
          : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Directional armored rear shroud & front aperture entry bezel
      ctx.save();
      ctx.rotate(this.orientationAngle);

      // Rear armored casing arc (protects sides & back; open toward +localX front)
      ctx.strokeStyle =
        act > 0.05
          ? `rgba(148, 163, 184, ${(0.42 + act * 0.25).toFixed(3)})`
          : 'rgba(100, 116, 139, 0.55)';
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.88, Math.PI * 0.34, Math.PI * 1.66);
      ctx.stroke();

      // Subtle rear tungsten indicator diodes (dim standby -> warm tungsten glow when active)
      const diodeAngles = [Math.PI * 0.78, Math.PI * 1.22];
      for (let i = 0; i < diodeAngles.length; i++) {
        const da = diodeAngles[i];
        const dx = Math.cos(da) * outerR * 0.78;
        const dy = Math.sin(da) * outerR * 0.78;
        if (act > 0.05) {
          ctx.fillStyle = `rgba(245, 158, 11, ${(0.3 + act * 0.45).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(dx, dy, 4.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = act > 0.05 ? '#fbbf24' : 'rgba(245, 158, 11, 0.35)';
        ctx.beginPath();
        ctx.arc(dx, dy, 2.0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Front optical aperture entry chevron ticks
      const frontX = outerR * 0.92;
      ctx.strokeStyle =
        act > 0.05
          ? `rgba(34, 211, 238, ${(0.55 + act * 0.45).toFixed(3)})`
          : 'rgba(56, 189, 248, 0.42)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(frontX - 5, -apertureR * 0.65);
      ctx.lineTo(frontX, -apertureR * 0.45);
      ctx.moveTo(frontX - 5, apertureR * 0.65);
      ctx.lineTo(frontX, apertureR * 0.45);
      ctx.stroke();

      ctx.restore();

      // Four diagonal collector prongs
      ctx.strokeStyle =
        act > 0.05
          ? `rgba(56, 189, 248, ${(0.35 + act * 0.4).toFixed(3)})`
          : 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1.75;
      for (let i = 0; i < 4; i++) {
        const angle = Math.PI * 0.25 + i * (Math.PI * 0.5);
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        ctx.beginPath();
        ctx.moveTo(c * (apertureR * 0.92), s * (apertureR * 0.92));
        ctx.lineTo(c * (outerR * 0.9), s * (outerR * 0.9));
        ctx.stroke();
      }

      // Optical aperture radial illumination (dim when inactive, bright cyan when active)
      const coreGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, apertureR * 1.15);
      const centerAlpha = 0.16 + act * (0.72 + 0.12 * wave);
      const midAlpha = 0.08 + act * 0.42;
      coreGlow.addColorStop(
        0,
        act > 0.2
          ? `rgba(224, 250, 255, ${centerAlpha.toFixed(3)})`
          : `rgba(56, 189, 248, ${centerAlpha.toFixed(3)})`
      );
      coreGlow.addColorStop(0.55, `rgba(34, 211, 238, ${midAlpha.toFixed(3)})`);
      coreGlow.addColorStop(1, 'rgba(34, 211, 238, 0)');
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, apertureR * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // Optical aperture boundary ring + precision rotating collimator ticks when active
      ctx.strokeStyle =
        act > 0.05
          ? `rgba(34, 211, 238, ${(0.45 + act * 0.55).toFixed(3)})`
          : `rgba(245, 158, 11, ${(0.28 + 0.18 * wave).toFixed(3)})`;
      ctx.lineWidth = 1.5 + act * 0.5;
      ctx.beginPath();
      ctx.arc(0, 0, apertureR * 0.72, 0, Math.PI * 2);
      ctx.stroke();

      if (act > 0.08) {
        const tickCount = 6;
        const baseSpin = this.pulsePhase * 0.35;
        ctx.strokeStyle = `rgba(186, 230, 253, ${(0.35 + act * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1.25;
        for (let t = 0; t < tickCount; t++) {
          const ang = baseSpin + (Math.PI * 2 * t) / tickCount;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          ctx.beginPath();
          ctx.moveTo(ca * (apertureR * 0.76), sa * (apertureR * 0.76));
          ctx.lineTo(ca * (apertureR * 0.96), sa * (apertureR * 0.96));
          ctx.stroke();
        }
      }

      // Inner crystal core
      ctx.fillStyle = act > 0.05 ? '#22d3ee' : '#334155';
      ctx.globalAlpha = act > 0.05 ? 0.8 + 0.2 * wave : 0.45 + 0.2 * wave;
      ctx.beginPath();
      ctx.arc(0, 0, apertureR * (0.3 + act * 0.1), 0, Math.PI * 2);
      ctx.fill();

      // Controlled luminous particles
      for (let i = 0; i < this.particles.length; i++) {
        const pt = this.particles[i];
        const t = pt.age / pt.duration;
        const alpha = (1 - t) * 0.85;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = pt.isTungsten ? '#fbbf24' : '#e0faff';
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.radius * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  /* =========================================================
     Receiver Detection & Validation Helpers (Phase 06)
     ========================================================= */
  function intersectSegmentCircle(x1, y1, x2, y2, cx, cy, radius) {
    if (!(radius > 0)) return null;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const length = Math.hypot(dx, dy);
    if (length <= 1e-9) return null;

    const ux = dx / length;
    const uy = dy / length;
    const mx = x1 - cx;
    const my = y1 - cy;

    const b = mx * ux + my * uy;
    const c = mx * mx + my * my - radius * radius;
    const discriminant = b * b - c;

    if (discriminant < 0) return null;

    const sqrtDisc = Math.sqrt(Math.max(0, discriminant));
    const sEnterRaw = -b - sqrtDisc;
    const sExitRaw = -b + sqrtDisc;

    const s0 = Math.max(0, sEnterRaw);
    const s1 = Math.min(length, sExitRaw);

    if (s0 > s1 + 1e-9) return null;

    const sClosest = Math.max(0, Math.min(length, -b));
    const closestX = x1 + ux * sClosest;
    const closestY = y1 + uy * sClosest;
    const closestDist = Math.hypot(closestX - cx, closestY - cy);

    return {
      enterDist: s0,
      exitDist: s1,
      closestDist,
      length,
      dir: { x: ux, y: uy },
      enterPoint: { x: x1 + ux * s0, y: y1 + uy * s0 },
      exitPoint: { x: x1 + ux * s1, y: y1 + uy * s1 },
      startsInside: sEnterRaw <= 1e-6,
    };
  }

  function checkReceiverIntersection(segmentsOrBeam, receiver) {
    if (!receiver || !receiver.position) return null;

    const segments = Array.isArray(segmentsOrBeam)
      ? segmentsOrBeam
      : (segmentsOrBeam && Array.isArray(segmentsOrBeam.segments) ? segmentsOrBeam.segments : null);

    if (!segments || segments.length === 0) return null;

    const cx = receiver.position.x;
    const cy = receiver.position.y;
    const apertureRadius =
      typeof receiver.getApertureRadius === 'function'
        ? receiver.getApertureRadius()
        : (receiver.cellSize || 64) * 0.22;
    const housingRadius =
      typeof receiver.getHousingRadius === 'function'
        ? receiver.getHousingRadius()
        : (receiver.cellSize || 64) * 0.34;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg) continue;

      const apertureHit = intersectSegmentCircle(
        seg.startX,
        seg.startY,
        seg.endX,
        seg.endY,
        cx,
        cy,
        apertureRadius
      );

      if (!apertureHit) {
        continue;
      }

      const housingHit = intersectSegmentCircle(
        seg.startX,
        seg.startY,
        seg.endX,
        seg.endY,
        cx,
        cy,
        housingRadius
      );

      return {
        intersected: true,
        segmentIndex: i,
        segment: seg,
        point: apertureHit.enterPoint,
        entryPoint: apertureHit.enterPoint,
        exitPoint: apertureHit.exitPoint,
        housingEntryPoint: housingHit ? housingHit.enterPoint : apertureHit.enterPoint,
        distanceToCenter: apertureHit.closestDist,
        incomingDirection: apertureHit.dir,
        startsInsideAperture: apertureHit.startsInside,
      };
    }

    return null;
  }

  function validateReceiverEntry(incomingOrHit, receiver) {
    if (!receiver || !incomingOrHit) {
      return { valid: false, reason: 'NO_INTERSECTION', angleDeg: Infinity };
    }

    const dirInput =
      incomingOrHit.incomingDirection !== undefined
        ? incomingOrHit.incomingDirection
        : incomingOrHit;

    const dir = resolveDirectionVector(dirInput, null);
    if (
      !dirInput ||
      (typeof dirInput === 'object' && Math.hypot(dirInput.x || 0, dirInput.y || 0) <= 1e-9)
    ) {
      return { valid: false, reason: 'INVALID_VECTOR', angleDeg: Infinity };
    }

    const accepted =
      typeof receiver.getAcceptedDirectionVector === 'function'
        ? receiver.getAcceptedDirectionVector()
        : resolveDirectionVector(receiver.acceptedDirection, { x: 0, y: 1 });

    const dot = Math.max(-1, Math.min(1, dir.x * accepted.x + dir.y * accepted.y));
    const angleDeg = (Math.acos(dot) * 180) / Math.PI;
    const toleranceDeg =
      typeof receiver.angularTolerance === 'number' ? receiver.angularTolerance : 15;

    if (angleDeg > toleranceDeg + 1e-6) {
      return { valid: false, reason: 'INVALID_DIRECTION', angleDeg };
    }

    // Verify entry occurred through the front-facing optical dish rather than rear casing
    if (
      incomingOrHit.housingEntryPoint &&
      !incomingOrHit.startsInsideAperture &&
      receiver.position
    ) {
      const orient =
        typeof receiver.getOrientationVector === 'function'
          ? receiver.getOrientationVector()
          : resolveDirectionVector(receiver.orientation, { x: 0, y: -1 });
      const ex = incomingOrHit.housingEntryPoint.x - receiver.position.x;
      const ey = incomingOrHit.housingEntryPoint.y - receiver.position.y;
      const frontDot = ex * orient.x + ey * orient.y;
      if (frontDot <= 1e-6) {
        return { valid: false, reason: 'OUTER_HOUSING_BLOCKED', angleDeg };
      }
    }

    return { valid: true, reason: 'VALID', angleDeg };
  }

  function activateReceiver(receiver, hitInfo) {
    if (!receiver || typeof receiver.activateReceiver !== 'function') return false;
    receiver.activateReceiver(hitInfo);
    return true;
  }

  function deactivateReceiver(receiver) {
    if (!receiver || typeof receiver.deactivateReceiver !== 'function') return false;
    receiver.deactivateReceiver();
    return true;
  }

  function resetReceiver(receiver) {
    if (!receiver || typeof receiver.resetReceiver !== 'function') return false;
    receiver.resetReceiver();
    return true;
  }

  function normalizeAngleDeg(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function shortestAngleDelta(fromDeg, toDeg) {
    return ((toDeg - fromDeg + 540) % 360) - 180;
  }

  function isPointInRotatedBumper(px, py, bumper, padding) {
    if (!bumper || !bumper.position) return false;
    const pad = typeof padding === 'number' ? padding : 8;
    const rad = ((bumper.rotation || 0) * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const vx = -uy;
    const vy = ux;

    const dx = px - bumper.position.x;
    const dy = py - bumper.position.y;
    const localX = dx * ux + dy * uy;
    const localY = dx * vx + dy * vy;

    const halfW = (bumper.width || 0) * 0.5 + pad;
    const halfH = (bumper.height || 0) * 0.5 + pad;

    return Math.abs(localX) <= halfW && Math.abs(localY) <= halfH;
  }

  function validateBumperPlacement(col, row, movingBumper, board, emitter, receiver, bumpers) {
    if (!board || col < 0 || col >= board.cols || row < 0 || row >= board.rows) {
      return { valid: false, reason: 'OUT_OF_BOUNDS' };
    }

    if (typeof board.isChasmCell === 'function' && board.isChasmCell(col, row)) {
      return { valid: false, reason: 'CHASM' };
    }

    if (emitter && emitter.position.col === col && emitter.position.row === row) {
      return { valid: false, reason: 'OCCUPIED' };
    }

    if (receiver && receiver.position.col === col && receiver.position.row === row) {
      return { valid: false, reason: 'OCCUPIED' };
    }

    if (Array.isArray(bumpers)) {
      for (let i = 0; i < bumpers.length; i++) {
        const other = bumpers[i];
        if (other && other !== movingBumper && other.position.col === col && other.position.row === row) {
          return { valid: false, reason: 'OCCUPIED' };
        }
      }
    }

    if (Array.isArray(arguments[7])) {
      const anodes = arguments[7];
      for (let i = 0; i < anodes.length; i++) {
        const anode = anodes[i];
        if (anode && anode.position && anode.position.col === col && anode.position.row === row) {
          return { valid: false, reason: 'OCCUPIED' };
        }
      }
    }

    return { valid: true, reason: 'VALID' };
  }

  class Bumper {
    constructor(options) {
      const opts = options || {};
      this.id = opts.id || '';
      this.position = createPosition(opts.col, opts.row);
      this.cellSize = opts.cellSize || 64;
      this.width = typeof opts.width === 'number' ? opts.width : this.cellSize * 0.76;
      this.height = typeof opts.height === 'number' ? opts.height : Math.max(6, Math.round(this.cellSize * 0.12));
      this.rotation = normalizeAngleDeg(typeof opts.rotation === 'number' ? opts.rotation : 45);
      this.visualRotation = this.rotation;
      this.rotationAnimSpeed = opts.rotationAnimSpeed || 540;
      this.type = opts.type || 'fixed';
      this.locked = Boolean(opts.locked);

      this.isSelected = false;
      this.isHovered = false;
      this.isDragSource = false;
      this.selectionPulse = 0;
      this.alignmentPulse = 0;
      this.invalidPulse = 0;
      this.invalidReason = '';
    }

    isLocked() {
      return Boolean(this.locked || this.type !== 'movable');
    }

    setLocked(locked) {
      this.locked = Boolean(locked);
      return this.isLocked();
    }

    isMovable() {
      return this.type === 'movable' && !this.locked;
    }

    containsPoint(x, y, padding) {
      return isPointInRotatedBumper(x, y, this, padding);
    }

    triggerInvalidFeedback(reason) {
      this.invalidPulse = 1;
      this.invalidReason = reason ? String(reason) : 'INVALID';
    }

    triggerAlignmentPulse() {
      this.alignmentPulse = 1;
      this.emissionFlash = 1;
    }

    rotateBy(deltaDeg, immediate) {
      if (this.isLocked()) {
        this.triggerInvalidFeedback('LOCKED');
        return false;
      }
      if (typeof deltaDeg !== 'number' || !Number.isFinite(deltaDeg) || deltaDeg === 0) {
        return false;
      }
      this.rotation = normalizeAngleDeg(this.rotation + deltaDeg);
      if (immediate) {
        this.visualRotation = this.rotation;
      }
      this.triggerAlignmentPulse();
      return true;
    }

    syncScreenPosition(board) {
      if (!board) return;
      const coords = board.gridToScreen(this.position.col, this.position.row);
      this.position.x = coords.centerX;
      this.position.y = coords.centerY;
      this.cellSize = coords.cellSize;
      this.width = coords.cellSize * 0.76;
      this.height = Math.max(6, Math.round(coords.cellSize * 0.12));
    }

    update(deltaTime) {
      if (!(typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0)) {
        return;
      }
      if (this.isSelected) {
        this.selectionPulse += deltaTime * 3.5;
      }
      if (this.alignmentPulse > 0) {
        this.alignmentPulse = Math.max(0, this.alignmentPulse - deltaTime * 3.4);
      }
      if (this.invalidPulse > 0) {
        this.invalidPulse = Math.max(0, this.invalidPulse - deltaTime * 2.4);
        if (this.invalidPulse === 0) {
          this.invalidReason = '';
        }
      }

      const delta = shortestAngleDelta(this.visualRotation, this.rotation);
      if (Math.abs(delta) <= 0.1) {
        this.visualRotation = this.rotation;
      } else {
        const maxStep = this.rotationAnimSpeed * deltaTime;
        if (Math.abs(delta) <= maxStep) {
          this.visualRotation = this.rotation;
        } else {
          this.visualRotation = normalizeAngleDeg(
            this.visualRotation + Math.sign(delta) * maxStep
          );
        }
      }
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const rad = (this.visualRotation * Math.PI) / 180;
      const halfW = this.width * 0.5;
      const halfH = this.height * 0.5;
      const locked = this.isLocked();
      const movable = !locked;
      const hasInvalid = this.invalidPulse > 0;

      ctx.save();
      ctx.translate(x, y);

      if (this.isDragSource) {
        ctx.globalAlpha = 0.28;
      }

      // Hover / Selection turntable ring (distinct cyan vs tungsten-amber for locked/invalid)
      if (this.isSelected || this.isHovered || hasInvalid) {
        const ringAlpha = hasInvalid
          ? Math.max(0.35, this.invalidPulse * 0.85)
          : (this.isSelected
              ? 0.55 + 0.22 * Math.sin(this.selectionPulse)
              : 0.34);
        if (hasInvalid) {
          ctx.strokeStyle = `rgba(239, 68, 68, ${ringAlpha.toFixed(3)})`;
        } else if (locked) {
          ctx.strokeStyle = `rgba(245, 158, 11, ${ringAlpha.toFixed(3)})`;
        } else {
          ctx.strokeStyle = `rgba(34, 211, 238, ${ringAlpha.toFixed(3)})`;
        }
        ctx.lineWidth = this.isSelected || hasInvalid ? 1.85 : 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, this.cellSize * 0.37, 0, Math.PI * 2);
        ctx.stroke();

        if (this.isSelected) {
          ctx.strokeStyle = locked
            ? 'rgba(245, 158, 11, 0.34)'
            : 'rgba(56, 189, 248, 0.34)';
          ctx.lineWidth = 1;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.arc(0, 0, this.cellSize * 0.43, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
      }

      // Subtle optical alignment ripple when rotated
      if (this.alignmentPulse > 0) {
        const p = 1 - this.alignmentPulse;
        const r = this.cellSize * (0.31 + p * 0.19);
        ctx.strokeStyle = `rgba(34, 211, 238, ${(this.alignmentPulse * 0.65).toFixed(3)})`;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Precision turntable socket beneath the angled bumper wall
      ctx.strokeStyle = movable
        ? 'rgba(34, 211, 238, 0.26)'
        : 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, this.cellSize * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(rad);

      // Selection, hover, or invalid rotated housing outline
      if (this.isSelected || this.isHovered || hasInvalid) {
        if (hasInvalid) {
          ctx.strokeStyle = `rgba(248, 113, 113, ${Math.max(0.45, this.invalidPulse).toFixed(3)})`;
        } else if (locked) {
          ctx.strokeStyle = this.isSelected
            ? 'rgba(245, 158, 11, 0.88)'
            : 'rgba(245, 158, 11, 0.48)';
        } else {
          ctx.strokeStyle = this.isSelected
            ? 'rgba(34, 211, 238, 0.92)'
            : 'rgba(56, 189, 248, 0.52)';
        }
        ctx.lineWidth = this.isSelected || hasInvalid ? 1.5 : 1;
        ctx.strokeRect(-halfW - 4, -halfH - 4, this.width + 8, this.height + 8);
      }

      // Orientation normal ticks on selected bumper
      if (this.isSelected && !this.isDragSource) {
        ctx.strokeStyle = locked
          ? 'rgba(245, 158, 11, 0.55)'
          : 'rgba(34, 211, 238, 0.65)';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(0, -halfH - 2);
        ctx.lineTo(0, -halfH - 8);
        ctx.moveTo(0, halfH + 2);
        ctx.lineTo(0, halfH + 8);
        ctx.stroke();
      }

      // Subtle reflective cyan edge aura
      ctx.fillStyle = movable && this.isHovered
        ? 'rgba(34, 211, 238, 0.22)'
        : 'rgba(34, 211, 238, 0.14)';
      ctx.fillRect(-halfW - 1, -halfH - 2, this.width + 2, this.height + 4);

      // Metallic bumper wall body with subtle precision gradient sheen
      const bodyGrad = ctx.createLinearGradient(-halfW, -halfH, halfW, halfH);
      if (locked) {
        bodyGrad.addColorStop(0, '#161f30');
        bodyGrad.addColorStop(0.5, '#1e293d');
        bodyGrad.addColorStop(1, '#141c2b');
      } else {
        bodyGrad.addColorStop(0, '#1c283d');
        bodyGrad.addColorStop(0.5, '#263652');
        bodyGrad.addColorStop(1, '#1a2538');
      }
      ctx.fillStyle = bodyGrad;
      ctx.strokeStyle = movable && this.isSelected
        ? '#38bdf8'
        : (locked && (this.isSelected || this.isHovered) ? '#f59e0b' : '#64748b');
      ctx.lineWidth = 1.2;
      ctx.fillRect(-halfW, -halfH, this.width, this.height);
      ctx.strokeRect(-halfW, -halfH, this.width, this.height);

      // Glowing cyan optical mirror edges (top & bottom reflective faces + crisp inner prism sheen)
      ctx.strokeStyle = movable ? '#22d3ee' : '#38bdf8';
      ctx.lineWidth = 1.85;
      ctx.beginPath();
      ctx.moveTo(-halfW + 2, -halfH);
      ctx.lineTo(halfW - 2, -halfH);
      ctx.moveTo(-halfW + 2, halfH);
      ctx.lineTo(halfW - 2, halfH);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(224, 250, 255, 0.45)';
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      ctx.moveTo(-halfW + 5, -halfH + 1.5);
      ctx.lineTo(halfW - 5, -halfH + 1.5);
      ctx.stroke();

      // Locked clamp end-caps on locked/fixed mounts
      if (locked) {
        ctx.fillStyle = 'rgba(245, 158, 11, 0.78)';
        ctx.fillRect(-halfW, -halfH - 1.5, 4, this.height + 3);
        ctx.fillRect(halfW - 4, -halfH - 1.5, 4, this.height + 3);
      }

      // Center mount pin (tungsten for locked/fixed, cyan for movable)
      ctx.fillStyle = movable ? '#22d3ee' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Subtle orientation / lock degree indicator for selected bumper
      if (this.isSelected && !this.isDragSource) {
        ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = hasInvalid
          ? 'rgba(248, 113, 113, 0.95)'
          : (locked ? 'rgba(245, 158, 11, 0.95)' : 'rgba(34, 211, 238, 0.92)');
        const tag = locked
          ? `${Math.round(this.rotation)}° · LOCKED`
          : `${Math.round(this.rotation)}°`;
        ctx.fillText(tag, 0, -this.cellSize * 0.44);
      }

      ctx.restore();
    }

    renderPreview(ctx, previewX, previewY, isValid) {
      if (!ctx) return;
      const rad = (this.visualRotation * Math.PI) / 180;
      const halfW = this.width * 0.5;
      const halfH = this.height * 0.5;

      ctx.save();
      ctx.translate(previewX, previewY);
      ctx.globalAlpha = 0.72;

      // Turntable ring preview
      ctx.strokeStyle = isValid
        ? 'rgba(34, 211, 238, 0.7)'
        : 'rgba(245, 158, 11, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, this.cellSize * 0.34, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(rad);

      ctx.fillStyle = isValid
        ? 'rgba(34, 211, 238, 0.22)'
        : 'rgba(239, 68, 68, 0.22)';
      ctx.strokeStyle = isValid ? '#22d3ee' : '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.fillRect(-halfW, -halfH, this.width, this.height);
      ctx.strokeRect(-halfW, -halfH, this.width, this.height);

      ctx.restore();
    }
  }

  class PlacementEffect {
    constructor(x, y, radius, color) {
      this.x = x;
      this.y = y;
      this.startRadius = radius * 0.45;
      this.endRadius = radius * 1.15;
      this.color = color || '34, 211, 238';
      this.age = 0;
      this.duration = 0.35;
      this.finished = false;
    }

    update(deltaTime) {
      this.age += deltaTime;
      if (this.age >= this.duration) {
        this.age = this.duration;
        this.finished = true;
      }
    }

    render(ctx) {
      if (!ctx || this.finished) return;
      const t = this.age / this.duration;
      const eased = 1 - Math.pow(1 - t, 2);
      const r = this.startRadius + (this.endRadius - this.startRadius) * eased;
      const alpha = (1 - t) * 0.65;

      ctx.save();
      ctx.strokeStyle = `rgba(${this.color}, ${alpha.toFixed(3)})`;
      ctx.lineWidth = 2 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  /* =========================================================
     Glass Anode Thermal Hazard & Laser Exposure (Phase 09)
     ========================================================= */
  class GlassAnode {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.cellSize = opts.cellSize || 64;
      this.radiusRatio =
        typeof opts.radiusRatio === 'number' ? opts.radiusRatio : 0.28;
      this.radius =
        typeof opts.radius === 'number'
          ? opts.radius
          : this.cellSize * this.radiusRatio;

      this.ambientTemperature =
        typeof opts.ambientTemperature === 'number' ? opts.ambientTemperature : 22;
      this.maxTemperature =
        typeof opts.maxTemperature === 'number' ? opts.maxTemperature : 100;
      this.heatingRate =
        typeof opts.heatingRate === 'number' ? opts.heatingRate : 28;
      this.coolingRate =
        typeof opts.coolingRate === 'number' ? opts.coolingRate : 14;
      this.temperatureDecayRate =
        typeof opts.temperatureDecayRate === 'number' ? opts.temperatureDecayRate : 0.35;

      this.warningThreshold =
        typeof opts.warningThreshold === 'number' ? opts.warningThreshold : 60;
      this.criticalThreshold =
        typeof opts.criticalThreshold === 'number' ? opts.criticalThreshold : 85;
      this.overheatThreshold =
        typeof opts.overheatThreshold === 'number'
          ? opts.overheatThreshold
          : this.maxTemperature;

      this.temperature =
        typeof opts.temperature === 'number'
          ? opts.temperature
          : this.ambientTemperature;
      this.heatExposure = 0;
      this.isOverheated = false;
      this.isWarning = false;
      this.isCritical = false;
      this.isActive = opts.isActive !== undefined ? Boolean(opts.isActive) : true;
      this.cooldownProgress = 0;
      this.thermalState = 'NORMAL';
      this.pulsePhase = 0;
      this.visualIntensity =
        typeof opts.visualIntensity === 'number' && opts.visualIntensity > 0
          ? opts.visualIntensity
          : 1.0;

      this.checkThermalState();
    }

    getVisualMode() {
      if (this.isOverheated) return 'OVERHEATED';
      if (this.isCritical) return 'CRITICAL';
      if (this.isWarning) return 'WARNING';
      if (this.heatExposure > 0) return 'HEATING';
      return 'NORMAL';
    }

    getVisualSummary() {
      const mode = this.getVisualMode();
      const baseGlow = 0.14 + this.cooldownProgress * 0.5;
      return {
        thermalState: this.thermalState,
        visualMode: mode,
        heatProgress: this.cooldownProgress,
        intensity: Number((baseGlow * this.visualIntensity).toFixed(3)),
      };
    }

    syncScreenPosition(board) {
      if (!board) return;
      const coords = board.gridToScreen(this.position.col, this.position.row);
      this.position.x = coords.centerX;
      this.position.y = coords.centerY;
      this.cellSize = coords.cellSize;
      this.radius = coords.cellSize * this.radiusRatio;
    }

    setHeatExposure(exposure) {
      this.heatExposure =
        typeof exposure === 'number' && Number.isFinite(exposure) && exposure > 0
          ? exposure
          : 0;
    }

    applyHeat(amount) {
      if (!(typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) {
        return this.temperature;
      }
      this.temperature = Math.min(this.maxTemperature, this.temperature + amount);
      this.checkThermalState();
      return this.temperature;
    }

    applyCooling(amount) {
      if (!(typeof amount === 'number' && Number.isFinite(amount) && amount > 0)) {
        return this.temperature;
      }
      this.temperature = Math.max(this.ambientTemperature, this.temperature - amount);
      this.checkThermalState();
      return this.temperature;
    }

    updateTemperature(deltaTime) {
      if (!(typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0)) {
        return this.temperature;
      }

      if (this.isOverheated || !this.isActive) {
        this.checkThermalState();
        return this.temperature;
      }

      if (this.heatExposure > 0) {
        const heatDelta = this.heatingRate * this.heatExposure * deltaTime;
        this.applyHeat(heatDelta);
      } else if (this.temperature > this.ambientTemperature) {
        // Exact analytical integration of dT/dt = -coolingRate - decayRate*(T - ambient)
        // Guarantees deltaTime step-size invariance (single step dt == N steps dt/N)
        const excess0 = this.temperature - this.ambientTemperature;
        const k = Math.max(0, this.temperatureDecayRate);
        const c = Math.max(0, this.coolingRate);
        let nextExcess;
        if (k > 1e-9) {
          nextExcess = (excess0 + c / k) * Math.exp(-k * deltaTime) - c / k;
        } else {
          nextExcess = excess0 - c * deltaTime;
        }
        const nextTemp = this.ambientTemperature + Math.max(0, nextExcess);
        const coolingAmount = Math.max(0, this.temperature - nextTemp);
        this.applyCooling(coolingAmount);
      } else {
        this.checkThermalState();
      }

      return this.temperature;
    }

    checkThermalState() {
      const span = Math.max(1e-6, this.overheatThreshold - this.ambientTemperature);
      const clampedExcess = Math.max(0, this.temperature - this.ambientTemperature);
      this.cooldownProgress = Math.max(0, Math.min(1, clampedExcess / span));

      if (this.temperature >= this.overheatThreshold) {
        this.isOverheated = true;
        this.isCritical = true;
        this.isWarning = false;
        this.thermalState = 'OVERHEATED';
      } else if (this.temperature >= this.criticalThreshold) {
        this.isOverheated = false;
        this.isCritical = true;
        this.isWarning = false;
        this.thermalState = 'CRITICAL';
      } else if (this.temperature >= this.warningThreshold) {
        this.isOverheated = false;
        this.isCritical = false;
        this.isWarning = true;
        this.thermalState = 'WARNING';
      } else {
        this.isOverheated = false;
        this.isCritical = false;
        this.isWarning = false;
        this.thermalState = 'NORMAL';
      }

      return this.thermalState;
    }

    resetTemperature() {
      this.temperature = this.ambientTemperature;
      this.heatExposure = 0;
      this.isOverheated = false;
      this.isWarning = false;
      this.isCritical = false;
      this.isActive = true;
      this.cooldownProgress = 0;
      this.pulsePhase = 0;
      this.thermalState = 'NORMAL';
    }

    isSafe() {
      return !this.isOverheated && this.temperature < this.warningThreshold;
    }

    update(deltaTime) {
      if (!(deltaTime > 0)) return;
      const mode = this.getVisualMode();
      const pulseSpeed =
        mode === 'OVERHEATED'
          ? 7.5
          : (mode === 'CRITICAL'
              ? 5.6
              : (mode === 'WARNING' ? 3.2 : (mode === 'HEATING' ? 2.5 : 1.7)));
      this.pulsePhase += deltaTime * pulseSpeed;
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const r = this.radius;
      const heat = this.cooldownProgress;
      const wave = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      const mode = this.getVisualMode();
      const visScale = this.visualIntensity || 1.0;

      let ringRgb = '34, 211, 238';
      let filamentColor = 'rgba(245, 158, 11, 0.55)';
      let glowRgb = '34, 211, 238';
      let glowAlpha = (0.12 + 0.1 * wave) * visScale;

      if (mode === 'HEATING') {
        ringRgb = '56, 189, 248';
        filamentColor = '#f59e0b';
        glowRgb = '245, 158, 11';
        glowAlpha = (0.16 + heat * 0.28 + 0.08 * wave) * visScale;
      } else if (mode === 'WARNING') {
        ringRgb = '245, 158, 11';
        filamentColor = '#fbbf24';
        glowRgb = '245, 158, 11';
        glowAlpha = (0.28 + 0.2 * wave) * visScale;
      } else if (mode === 'CRITICAL') {
        ringRgb = '239, 68, 68';
        filamentColor = '#fb923c';
        glowRgb = '239, 68, 68';
        glowAlpha = (0.4 + 0.28 * wave) * visScale;
      } else if (mode === 'OVERHEATED') {
        ringRgb = '248, 113, 113';
        filamentColor = '#fef08a';
        glowRgb = '239, 68, 68';
        glowAlpha = (0.55 + 0.28 * wave) * visScale;
      }

      ctx.save();
      ctx.translate(x, y);

      // Temperature-dependent outer thermal halo
      const haloR = r * (1.3 + heat * 0.45 + wave * (0.08 + heat * 0.12));
      const halo = ctx.createRadialGradient(0, 0, r * 0.25, 0, 0, haloR);
      halo.addColorStop(0, `rgba(${glowRgb}, ${Math.min(0.88, glowAlpha).toFixed(3)})`);
      halo.addColorStop(1, `rgba(${glowRgb}, 0)`);
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Socket ring
      ctx.strokeStyle = `rgba(${ringRgb}, ${(0.28 + 0.42 * heat + 0.16 * wave).toFixed(3)})`;
      ctx.lineWidth = this.isCritical || this.isOverheated ? 1.8 : 1.25;
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.12, 0, Math.PI * 2);
      ctx.stroke();

      // Cylindrical glass anode silhouette
      const cylW = r * 1.05;
      const cylH = r * 1.48;
      const capH = Math.max(3, cylH * 0.16);

      // Glass tube interior (scorched darkened amber tint when overheated)
      ctx.fillStyle = mode === 'OVERHEATED'
        ? 'rgba(38, 14, 16, 0.92)'
        : 'rgba(13, 22, 38, 0.85)';
      ctx.strokeStyle = `rgba(${ringRgb}, ${(0.45 + 0.45 * heat).toFixed(3)})`;
      ctx.lineWidth = 1.4;
      ctx.fillRect(-cylW * 0.5, -cylH * 0.5, cylW, cylH);
      ctx.strokeRect(-cylW * 0.5, -cylH * 0.5, cylW, cylH);

      // Warm tungsten filament inside glass cylinder (fracture gap when overheated)
      ctx.strokeStyle = filamentColor;
      ctx.lineWidth = 1.6 + heat * 1.1;
      ctx.beginPath();
      if (mode === 'OVERHEATED') {
        ctx.moveTo(0, -cylH * 0.32);
        ctx.lineTo(-cylW * 0.16, -cylH * 0.08);
        ctx.moveTo(cylW * 0.16, cylH * 0.08);
        ctx.lineTo(0, cylH * 0.32);
      } else {
        ctx.moveTo(0, -cylH * 0.32);
        ctx.lineTo(-cylW * 0.16, -cylH * 0.1);
        ctx.lineTo(cylW * 0.16, cylH * 0.1);
        ctx.lineTo(0, cylH * 0.32);
      }
      ctx.stroke();

      // Subtle filament core glow
      const coreGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 0.72);
      const amberAlpha = 0.12 + heat * 0.55;
      coreGlow.addColorStop(0, `rgba(${this.isCritical || this.isOverheated ? '251, 146, 60' : '245, 158, 11'}, ${amberAlpha.toFixed(3)})`);
      coreGlow.addColorStop(1, 'rgba(245, 158, 11, 0)');
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
      ctx.fill();

      // Metallic top & bottom anode end-caps
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
      ctx.lineWidth = 1;
      ctx.fillRect(-cylW * 0.56, -cylH * 0.5, cylW * 1.12, capH);
      ctx.strokeRect(-cylW * 0.56, -cylH * 0.5, cylW * 1.12, capH);
      ctx.fillRect(-cylW * 0.56, cylH * 0.5 - capH, cylW * 1.12, capH);
      ctx.strokeRect(-cylW * 0.56, cylH * 0.5 - capH, cylW * 1.12, capH);

      // Transparent specular glass highlight stripe
      ctx.strokeStyle = 'rgba(224, 250, 255, 0.34)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-cylW * 0.28, -cylH * 0.3);
      ctx.lineTo(-cylW * 0.28, cylH * 0.3);
      ctx.stroke();

      // Overheated ring indicator
      if (this.isOverheated) {
        ctx.strokeStyle = `rgba(248, 113, 113, ${(0.55 + 0.4 * wave).toFixed(3)})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, r * (1.28 + 0.12 * wave), 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  function checkAnodeIntersection(segmentsOrBeam, anode) {
    if (!anode || !anode.position || !anode.isActive) return null;

    const segments = Array.isArray(segmentsOrBeam)
      ? segmentsOrBeam
      : (segmentsOrBeam && Array.isArray(segmentsOrBeam.segments) ? segmentsOrBeam.segments : null);

    if (!segments || segments.length === 0) return null;

    const cx = anode.position.x;
    const cy = anode.position.y;
    const radius =
      typeof anode.radius === 'number' && anode.radius > 0
        ? anode.radius
        : (anode.cellSize || 64) * 0.28;

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      if (!seg) continue;

      const hit = intersectSegmentCircle(
        seg.startX,
        seg.startY,
        seg.endX,
        seg.endY,
        cx,
        cy,
        radius
      );
      if (hit) {
        return {
          intersected: true,
          segmentIndex: i,
          segment: seg,
          point: hit.enterPoint,
          distanceToCenter: hit.closestDist,
          exposure: 1,
        };
      }
    }

    return null;
  }

  const exportsObj = {
    EMITTER_DIRECTIONS,
    DIRECTION_TO_RAD,
    LaserEmitter,
    TargetReceiver,
    Bumper,
    GlassAnode,
    PlacementEffect,
    normalizeAngleDeg,
    shortestAngleDelta,
    normalizeAngleRad,
    shortestAngleDeltaRad,
    getEmitterDirectionFromAngleDeg,
    isPointInRotatedBumper,
    validateBumperPlacement,
    resolveDirectionVector,
    intersectSegmentCircle,
    checkReceiverIntersection,
    validateReceiverEntry,
    activateReceiver,
    deactivateReceiver,
    resetReceiver,
    checkAnodeIntersection,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.LaserEmitter = LaserEmitter;
    global.LaserViaduct.TargetReceiver = TargetReceiver;
    global.LaserViaduct.Bumper = Bumper;
    global.LaserViaduct.GlassAnode = GlassAnode;
    global.LaserViaduct.PlacementEffect = PlacementEffect;
    global.LaserViaduct.EntityHelpers = exportsObj;
    global.LaserViaduct.ReceiverSystem = exportsObj;
    global.LaserViaduct.ThermalSystem = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
