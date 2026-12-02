/**
 * Laser Viaduct — Laboratory Optical Entities
 * Phase 3: LaserEmitter, TargetReceiver, and angled Bumper entities.
 * Note: Beam propagation, reflection math, and collision detection are deferred to later phases.
 */
(function (global) {
  'use strict';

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

  function createPosition(col, row) {
    return { col: col || 0, row: row || 0, x: 0, y: 0 };
  }

  class LaserEmitter {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.active = opts.active !== undefined ? Boolean(opts.active) : true;
      this.color = opts.color || '#22d3ee';
      this.cellSize = opts.cellSize || 64;
      this.pulsePhase = 0;
      this.direction = 'RIGHT';
      this.rotation = 0;

      if (typeof opts.rotation === 'number') {
        this.setRotation(opts.rotation);
      } else {
        this.setDirection(opts.direction || 'RIGHT');
      }
    }

    setDirection(direction) {
      if (direction && typeof direction === 'object' && typeof direction.x === 'number' && typeof direction.y === 'number') {
        const len = Math.hypot(direction.x, direction.y);
        if (len > 1e-9) {
          this.rotation = Math.atan2(direction.y, direction.x);
          this.direction = { x: direction.x / len, y: direction.y / len };
          return;
        }
      }

      const key = typeof direction === 'string' ? direction.toUpperCase() : 'RIGHT';
      const resolved = key in DIRECTION_TO_RAD ? key : 'RIGHT';
      this.direction = resolved;
      this.rotation = DIRECTION_TO_RAD[resolved];
    }

    setRotation(radians) {
      this.rotation = typeof radians === 'number' ? radians : 0;
      this.direction = {
        x: Math.cos(this.rotation),
        y: Math.sin(this.rotation),
      };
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
      this.pulsePhase += deltaTime * 2.6;
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const cs = this.cellSize;
      const radius = cs * 0.32;
      const pulse = this.active ? 0.72 + 0.28 * Math.sin(this.pulsePhase) : 0.35;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.rotation);

      // Base mounting plate
      ctx.fillStyle = '#0d1526';
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Emitter barrel housing pointing along local +X (rotation direction)
      const barrelW = radius * 0.95;
      const barrelH = radius * 0.58;
      ctx.fillStyle = '#1b2840';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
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

      // Direction indicator chevron (no beam propagation in Phase 3)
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
    }
  }

  class TargetReceiver {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.active = opts.active !== undefined ? Boolean(opts.active) : true;
      this.color = opts.color || '#38bdf8';
      this.isConnected = Boolean(opts.isConnected);
      this.cellSize = opts.cellSize || 64;
      this.pulsePhase = 0;
    }

    syncScreenPosition(board) {
      if (!board) return;
      const coords = board.gridToScreen(this.position.col, this.position.row);
      this.position.x = coords.centerX;
      this.position.y = coords.centerY;
      this.cellSize = coords.cellSize;
    }

    update(deltaTime) {
      this.pulsePhase += deltaTime * 2.4;
    }

    render(ctx) {
      if (!ctx) return;
      const { x, y } = this.position;
      const cs = this.cellSize;
      const outerR = cs * 0.34;
      const wave = 0.5 + 0.5 * Math.sin(this.pulsePhase);
      const accentColor = this.isConnected ? '#22d3ee' : '#f59e0b';

      ctx.save();
      ctx.translate(x, y);

      // Pulsing outer recognition halo
      ctx.strokeStyle = this.isConnected
        ? `rgba(34, 211, 238, ${0.25 + 0.35 * wave})`
        : `rgba(245, 158, 11, ${0.2 + 0.32 * wave})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, outerR + 3 + wave * 3, 0, Math.PI * 2);
      ctx.stroke();

      // Receiver dish housing
      ctx.fillStyle = '#0c1424';
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, outerR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Four diagonal collector prongs
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 4; i++) {
        const angle = (Math.PI * 0.25) + i * (Math.PI * 0.5);
        const c = Math.cos(angle);
        const s = Math.sin(angle);
        ctx.beginPath();
        ctx.moveTo(c * (outerR * 0.55), s * (outerR * 0.55));
        ctx.lineTo(c * (outerR * 0.96), s * (outerR * 0.96));
        ctx.stroke();
      }

      // Inner pulsing aperture ring & crystal core
      const coreGlow = ctx.createRadialGradient(0, 0, 1, 0, 0, outerR * 0.65);
      coreGlow.addColorStop(0, this.isConnected ? 'rgba(34, 211, 238, 0.7)' : 'rgba(56, 189, 248, 0.45)');
      coreGlow.addColorStop(1, 'rgba(56, 189, 248, 0)');
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.65, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = accentColor;
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.44, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = this.active ? this.color : '#475569';
      ctx.globalAlpha = 0.65 + 0.35 * wave;
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }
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

    return { valid: true, reason: 'VALID' };
  }

  class Bumper {
    constructor(options) {
      const opts = options || {};
      this.position = createPosition(opts.col, opts.row);
      this.cellSize = opts.cellSize || 64;
      this.width = typeof opts.width === 'number' ? opts.width : this.cellSize * 0.76;
      this.height = typeof opts.height === 'number' ? opts.height : Math.max(6, Math.round(this.cellSize * 0.12));
      this.rotation = normalizeAngleDeg(typeof opts.rotation === 'number' ? opts.rotation : 45);
      this.visualRotation = this.rotation;
      this.rotationAnimSpeed = opts.rotationAnimSpeed || 540;
      this.type = opts.type || 'fixed';

      this.isSelected = false;
      this.isHovered = false;
      this.isDragSource = false;
      this.selectionPulse = 0;
    }

    isMovable() {
      return this.type === 'movable';
    }

    containsPoint(x, y, padding) {
      return isPointInRotatedBumper(x, y, this, padding);
    }

    rotateBy(deltaDeg) {
      if (!this.isMovable()) return false;
      this.rotation = normalizeAngleDeg(this.rotation + deltaDeg);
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
      if (this.isSelected) {
        this.selectionPulse += deltaTime * 3.5;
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
      const isMovable = this.isMovable();

      ctx.save();
      ctx.translate(x, y);

      if (this.isDragSource) {
        ctx.globalAlpha = 0.28;
      }

      // Hover / Selection turntable ring
      if (isMovable && (this.isSelected || this.isHovered)) {
        const ringAlpha = this.isSelected
          ? 0.55 + 0.2 * Math.sin(this.selectionPulse)
          : 0.32;
        ctx.strokeStyle = `rgba(34, 211, 238, ${ringAlpha})`;
        ctx.lineWidth = this.isSelected ? 1.75 : 1.25;
        ctx.beginPath();
        ctx.arc(0, 0, this.cellSize * 0.36, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Precision turntable socket beneath the angled bumper wall
      ctx.strokeStyle = isMovable
        ? 'rgba(34, 211, 238, 0.26)'
        : 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(0, 0, this.cellSize * 0.3, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.rotate(rad);

      // Selection or hover rotated outline
      if (isMovable && (this.isSelected || this.isHovered)) {
        ctx.strokeStyle = this.isSelected
          ? 'rgba(34, 211, 238, 0.92)'
          : 'rgba(56, 189, 248, 0.52)';
        ctx.lineWidth = this.isSelected ? 1.5 : 1;
        ctx.strokeRect(-halfW - 4, -halfH - 4, this.width + 8, this.height + 8);
      }

      // Subtle reflective cyan edge aura
      ctx.fillStyle = isMovable && this.isHovered
        ? 'rgba(34, 211, 238, 0.22)'
        : 'rgba(34, 211, 238, 0.14)';
      ctx.fillRect(-halfW - 1, -halfH - 2, this.width + 2, this.height + 4);

      // Metallic bumper wall body
      ctx.fillStyle = '#1e293b';
      ctx.strokeStyle = isMovable && this.isSelected ? '#38bdf8' : '#64748b';
      ctx.lineWidth = 1.2;
      ctx.fillRect(-halfW, -halfH, this.width, this.height);
      ctx.strokeRect(-halfW, -halfH, this.width, this.height);

      // Glowing cyan optical mirror edges (top & bottom reflective faces)
      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.75;
      ctx.beginPath();
      ctx.moveTo(-halfW + 2, -halfH);
      ctx.lineTo(halfW - 2, -halfH);
      ctx.moveTo(-halfW + 2, halfH);
      ctx.lineTo(halfW - 2, halfH);
      ctx.stroke();

      // Center mount pin (tungsten for fixed, cyan for movable)
      ctx.fillStyle = isMovable ? '#22d3ee' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(0, 0, 2.6, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      // Subtle rotation degree indicator for selected movable bumper
      if (this.isSelected && isMovable && !this.isDragSource) {
        ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillStyle = 'rgba(34, 211, 238, 0.9)';
        ctx.fillText(`${Math.round(this.rotation)}°`, 0, -this.cellSize * 0.39);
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

  const exportsObj = {
    LaserEmitter,
    TargetReceiver,
    Bumper,
    PlacementEffect,
    normalizeAngleDeg,
    shortestAngleDelta,
    isPointInRotatedBumper,
    validateBumperPlacement,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.LaserEmitter = LaserEmitter;
    global.LaserViaduct.TargetReceiver = TargetReceiver;
    global.LaserViaduct.Bumper = Bumper;
    global.LaserViaduct.PlacementEffect = PlacementEffect;
    global.LaserViaduct.EntityHelpers = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
