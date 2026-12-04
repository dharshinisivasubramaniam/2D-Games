/**
 * Laser Viaduct — Laboratory Puzzle Board System
 * Phase 3: Grid coordinate mapping, responsive board centering, chasm/platform
 * terrain rendering, and calibration markings.
 */
(function (global) {
  'use strict';

  class PuzzleBoard {
    constructor(config) {
      this.config = config;
      this.levelConfig = null;
      this.rows = 0;
      this.cols = 0;
      this.cellSize = config.CANVAS.GRID_SIZE;
      this.originX = 0;
      this.originY = 0;
      this.boardWidth = 0;
      this.boardHeight = 0;
      this.isInitialized = false;

      // 2D grid flags: 0 = metallic platform, 1 = chasm void
      this.chasmGrid = [];
      this.tungstenBeacons = [];

      this.baseCache = null;
      this.gridCache = null;
      this.tungstenGlowSprite = null;
    }

    initializeBoard(levelConfig) {
      this.levelConfig = levelConfig || this.config.LEVELS[0];
      const dims = this.levelConfig.board || { rows: 5, cols: 9 };
      this.rows = dims.rows;
      this.cols = dims.cols;

      this.computeLayoutMetrics();
      this.buildChasmGrid(this.levelConfig.chasmRegions || []);
      this.buildTungstenBeacons();
      this.buildBoardCaches();

      this.isInitialized = true;
    }

    resetBoard() {
      if (!this.levelConfig) return;
      this.initializeBoard(this.levelConfig);
    }

    computeLayoutMetrics() {
      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const { PADDING_TOP, PADDING_BOTTOM, PADDING_X, MAX_CELL_SIZE } = this.config.BOARD;

      const availW = w - PADDING_X * 2;
      const availH = h - PADDING_TOP - PADDING_BOTTOM;

      this.cellSize = Math.floor(
        Math.min(availW / this.cols, availH / this.rows, MAX_CELL_SIZE)
      );
      this.boardWidth = this.cellSize * this.cols;
      this.boardHeight = this.cellSize * this.rows;

      this.originX = Math.round((w - this.boardWidth) * 0.5);
      this.originY = Math.round(PADDING_TOP + (availH - this.boardHeight) * 0.5);
    }

    buildChasmGrid(chasmRegions) {
      this.chasmGrid = [];
      for (let r = 0; r < this.rows; r++) {
        const rowArr = new Uint8Array(this.cols);
        this.chasmGrid.push(rowArr);
      }

      for (let i = 0; i < chasmRegions.length; i++) {
        const region = chasmRegions[i];
        const startCol = Math.max(0, region.col);
        const startRow = Math.max(0, region.row);
        const endCol = Math.min(this.cols, region.col + region.width);
        const endRow = Math.min(this.rows, region.row + region.height);

        for (let r = startRow; r < endRow; r++) {
          for (let c = startCol; c < endCol; c++) {
            this.chasmGrid[r][c] = 1;
          }
        }
      }
    }

    isChasmCell(col, row) {
      if (row < 0 || row >= this.rows || col < 0 || col >= this.cols) {
        return false;
      }
      return this.chasmGrid[row][col] === 1;
    }

    gridToScreen(col, row, out) {
      const target = out || {};
      const x = this.originX + col * this.cellSize;
      const y = this.originY + row * this.cellSize;
      target.x = x;
      target.y = y;
      target.centerX = x + this.cellSize * 0.5;
      target.centerY = y + this.cellSize * 0.5;
      target.cellSize = this.cellSize;
      return target;
    }

    screenToGrid(screenX, screenY) {
      const relX = screenX - this.originX;
      const relY = screenY - this.originY;

      if (
        relX < 0 ||
        relY < 0 ||
        relX >= this.boardWidth ||
        relY >= this.boardHeight
      ) {
        return { col: -1, row: -1, inside: false, isChasm: false };
      }

      const col = Math.floor(relX / this.cellSize);
      const row = Math.floor(relY / this.cellSize);
      return {
        col,
        row,
        inside: true,
        isChasm: this.isChasmCell(col, row),
      };
    }

    buildTungstenBeacons() {
      const pad = 16;
      const left = this.originX - pad;
      const right = this.originX + this.boardWidth + pad;
      const top = this.originY + this.boardHeight * 0.25;
      const bottom = this.originY + this.boardHeight * 0.75;

      this.tungstenBeacons = [
        { x: left, y: top },
        { x: left, y: bottom },
        { x: right, y: top },
        { x: right, y: bottom },
      ];
    }

    createOffscreenCanvas(width, height) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      return canvas;
    }

    buildBoardCaches() {
      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const p = this.config.PALETTE;
      const framePad = 14;

      // 1. Static industrial laboratory board base (housing, platforms, chasms, markings)
      const base = this.createOffscreenCanvas(w, h);
      const ctx = base.getContext('2d');

      const fx = this.originX - framePad;
      const fy = this.originY - framePad;
      const fw = this.boardWidth + framePad * 2;
      const fh = this.boardHeight + framePad * 2;

      // Outer vacuum chamber bezel
      ctx.fillStyle = 'rgba(11, 17, 30, 0.88)';
      ctx.fillRect(fx, fy, fw, fh);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(fx, fy, fw, fh);

      // Corner structural mounting brackets
      const bracketLen = 14;
      ctx.strokeStyle = p.cyanElectric;
      ctx.lineWidth = 2;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(fx, fy + bracketLen);
      ctx.lineTo(fx, fy);
      ctx.lineTo(fx + bracketLen, fy);
      // Top-right
      ctx.moveTo(fx + fw - bracketLen, fy);
      ctx.lineTo(fx + fw, fy);
      ctx.lineTo(fx + fw, fy + bracketLen);
      // Bottom-left
      ctx.moveTo(fx, fy + fh - bracketLen);
      ctx.lineTo(fx, fy + fh);
      ctx.lineTo(fx + bracketLen, fy + fh);
      // Bottom-right
      ctx.moveTo(fx + fw - bracketLen, fy + fh);
      ctx.lineTo(fx + fw, fy + fh);
      ctx.lineTo(fx + fw, fy + fh - bracketLen);
      ctx.stroke();

      // Render cells: metallic platforms vs. deep chasm voids
      const cs = this.cellSize;
      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          const x = this.originX + c * cs;
          const y = this.originY + r * cs;

          if (this.isChasmCell(c, r)) {
            this.drawChasmTile(ctx, x, y, cs, c, r);
          } else {
            this.drawPlatformTile(ctx, x, y, cs);
          }
        }
      }

      // Draw crisp platform-to-chasm boundary rails
      this.drawChasmBoundaryRails(ctx);

      // Outer board perimeter line
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.32)';
      ctx.lineWidth = 1.25;
      ctx.strokeRect(this.originX, this.originY, this.boardWidth, this.boardHeight);

      // Laboratory calibration axis markings
      this.drawCalibrationMarkings(ctx);

      // Tungsten beacon sockets along side rails
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i < this.tungstenBeacons.length; i++) {
        const b = this.tungstenBeacons[i];
        ctx.beginPath();
        ctx.arc(b.x, b.y, 7, 0, Math.PI * 2);
        ctx.stroke();
      }

      this.baseCache = base;

      // 2. Separate glowing cyan grid overlay cache
      const gridCanvas = this.createOffscreenCanvas(w, h);
      const gCtx = gridCanvas.getContext('2d');
      gCtx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
      gCtx.lineWidth = 1;
      gCtx.beginPath();
      for (let c = 1; c < this.cols; c++) {
        const x = this.originX + c * cs;
        gCtx.moveTo(x, this.originY);
        gCtx.lineTo(x, this.originY + this.boardHeight);
      }
      for (let r = 1; r < this.rows; r++) {
        const y = this.originY + r * cs;
        gCtx.moveTo(this.originX, y);
        gCtx.lineTo(this.originX + this.boardWidth, y);
      }
      gCtx.stroke();

      // Subtle cyan intersection crosshairs on platform vertices
      gCtx.strokeStyle = 'rgba(34, 211, 238, 0.34)';
      gCtx.beginPath();
      for (let r = 1; r < this.rows; r++) {
        for (let c = 1; c < this.cols; c++) {
          const x = this.originX + c * cs;
          const y = this.originY + r * cs;
          gCtx.moveTo(x - 3, y);
          gCtx.lineTo(x + 3, y);
          gCtx.moveTo(x, y - 3);
          gCtx.lineTo(x, y + 3);
        }
      }
      gCtx.stroke();
      this.gridCache = gridCanvas;

      // 3. Tungsten beacon glow sprite (40x40)
      if (!this.tungstenGlowSprite) {
        const sprite = this.createOffscreenCanvas(40, 40);
        const sCtx = sprite.getContext('2d');
        const grad = sCtx.createRadialGradient(20, 20, 1, 20, 20, 18);
        grad.addColorStop(0, 'rgba(245, 158, 11, 0.65)');
        grad.addColorStop(1, 'rgba(245, 158, 11, 0)');
        sCtx.fillStyle = grad;
        sCtx.beginPath();
        sCtx.arc(20, 20, 18, 0, Math.PI * 2);
        sCtx.fill();

        sCtx.fillStyle = 'rgba(251, 191, 36, 0.95)';
        sCtx.beginPath();
        sCtx.arc(20, 20, 2.5, 0, Math.PI * 2);
        sCtx.fill();
        this.tungstenGlowSprite = sprite;
      }
    }

    drawPlatformTile(ctx, x, y, cs) {
      const p = this.config.PALETTE;

      // Dark metallic base plate
      ctx.fillStyle = p.platformBase;
      ctx.fillRect(x, y, cs, cs);

      // Subtle inner brushed metal plate bevel
      const inset = 3;
      ctx.fillStyle = 'rgba(22, 33, 54, 0.65)';
      ctx.fillRect(x + inset, y + inset, cs - inset * 2, cs - inset * 2);

      // Top/left specular rim
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + inset, y + cs - inset);
      ctx.lineTo(x + inset, y + inset);
      ctx.lineTo(x + cs - inset, y + inset);
      ctx.stroke();

      // Subtle corner rivets
      ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
      const rOff = 7;
      ctx.fillRect(x + rOff, y + rOff, 2, 2);
      ctx.fillRect(x + cs - rOff - 2, y + rOff, 2, 2);
      ctx.fillRect(x + rOff, y + cs - rOff - 2, 2, 2);
      ctx.fillRect(x + cs - rOff - 2, y + cs - rOff - 2, 2, 2);
    }

    drawChasmTile(ctx, x, y, cs, col, row) {
      // Abyssal vacuum void
      ctx.fillStyle = this.config.PALETTE.chasmCell;
      ctx.fillRect(x, y, cs, cs);

      // Subtle inner depth shadow if bordering a platform above
      if (row > 0 && !this.isChasmCell(col, row - 1)) {
        const dropGrad = ctx.createLinearGradient(x, y, x, y + cs * 0.45);
        dropGrad.addColorStop(0, 'rgba(2, 4, 10, 0.92)');
        dropGrad.addColorStop(1, 'rgba(2, 4, 10, 0)');
        ctx.fillStyle = dropGrad;
        ctx.fillRect(x, y, cs, cs * 0.45);
      }

      // Faint purple/blue depth strut diagonal
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.07)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 8, y + cs - 8);
      ctx.lineTo(x + cs - 8, y + 8);
      ctx.stroke();
    }

    drawChasmBoundaryRails(ctx) {
      const cs = this.cellSize;
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();

      for (let r = 0; r < this.rows; r++) {
        for (let c = 0; c < this.cols; c++) {
          if (this.isChasmCell(c, r)) continue;
          const x = this.originX + c * cs;
          const y = this.originY + r * cs;

          if (c > 0 && this.isChasmCell(c - 1, r)) {
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + cs);
          }
          if (c < this.cols - 1 && this.isChasmCell(c + 1, r)) {
            ctx.moveTo(x + cs, y);
            ctx.lineTo(x + cs, y + cs);
          }
          if (r > 0 && this.isChasmCell(c, r - 1)) {
            ctx.moveTo(x, y);
            ctx.lineTo(x + cs, y);
          }
          if (r < this.rows - 1 && this.isChasmCell(c, r + 1)) {
            ctx.moveTo(x, y + cs);
            ctx.lineTo(x + cs, y + cs);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    }

    drawCalibrationMarkings(ctx) {
      const cs = this.cellSize;
      ctx.save();
      ctx.font = '500 10px "JetBrains Mono", Consolas, monospace';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.42)';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      for (let c = 0; c < this.cols; c++) {
        const cx = this.originX + c * cs + cs * 0.5;
        ctx.fillText(String(c).padStart(2, '0'), cx, this.originY - 24);
      }

      ctx.textAlign = 'right';
      for (let r = 0; r < this.rows; r++) {
        const ry = this.originY + r * cs + cs * 0.5;
        ctx.fillText(String(r).padStart(2, '0'), this.originX - 24, ry);
      }
      ctx.restore();
    }

    renderBoard(ctx, options) {
      if (!this.isInitialized || !ctx) return;

      const showGrid = !options || options.showGrid !== false;
      const hoveredCell = options ? options.hoveredCell : null;
      const elapsedTime = options && typeof options.elapsedTime === 'number'
        ? options.elapsedTime
        : 0;
      const ambientEffects = !options || options.ambientEffects !== false;

      if (this.baseCache) {
        ctx.drawImage(this.baseCache, 0, 0);
      }

      if (showGrid && this.gridCache) {
        ctx.drawImage(this.gridCache, 0, 0);
      }

      // Animated warm tungsten perimeter beacons
      const pulse = ambientEffects
        ? 0.65 + 0.35 * Math.sin(elapsedTime * 2.1)
        : 0.78;
      if (this.tungstenGlowSprite) {
        const prevAlpha = ctx.globalAlpha;
        ctx.globalAlpha = pulse;
        for (let i = 0; i < this.tungstenBeacons.length; i++) {
          const b = this.tungstenBeacons[i];
          ctx.drawImage(this.tungstenGlowSprite, b.x - 20, b.y - 20);
        }
        ctx.globalAlpha = prevAlpha;
      }

      // Highlight hovered grid cell
      if (hoveredCell && hoveredCell.active) {
        const x = this.originX + hoveredCell.col * this.cellSize;
        const y = this.originY + hoveredCell.row * this.cellSize;
        const cs = this.cellSize;

        ctx.save();
        if (hoveredCell.isChasm) {
          ctx.fillStyle = 'rgba(245, 158, 11, 0.08)';
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.45)';
          ctx.setLineDash([4, 4]);
        } else {
          ctx.fillStyle = 'rgba(34, 211, 238, 0.1)';
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.72)';
        }
        ctx.lineWidth = 1.5;
        ctx.fillRect(x + 2, y + 2, cs - 4, cs - 4);
        ctx.strokeRect(x + 2, y + 2, cs - 4, cs - 4);
        ctx.restore();
      }
    }
  }

  const VALID_DIRECTIONS = new Set([
    'UP',
    'UP_RIGHT',
    'RIGHT',
    'DOWN_RIGHT',
    'DOWN',
    'DOWN_LEFT',
    'LEFT',
    'UP_LEFT',
  ]);

  function isIntInRange(val, min, max) {
    return typeof val === 'number' && Number.isInteger(val) && val >= min && val <= max;
  }

  function validateLevelConfig(levelConfig, _config) {
    const errors = [];
    const warnings = [];
    if (!levelConfig || typeof levelConfig !== 'object') {
      return { valid: false, errors: ['Level configuration object is missing'], warnings, stats: null };
    }

    const board = levelConfig.board || {};
    const rows = board.rows;
    const cols = board.cols;
    if (!isIntInRange(rows, 3, 24) || !isIntInRange(cols, 3, 24)) {
      errors.push('Invalid board dimensions');
      return { valid: false, errors, warnings, stats: null };
    }

    const chasmCells = new Set();
    let chasmCount = 0;
    const regions = Array.isArray(levelConfig.chasmRegions) ? levelConfig.chasmRegions : [];
    for (let i = 0; i < regions.length; i++) {
      const r = regions[i];
      if (
        !r ||
        !isIntInRange(r.col, 0, cols - 1) ||
        !isIntInRange(r.row, 0, rows - 1) ||
        !isIntInRange(r.width, 1, cols) ||
        !isIntInRange(r.height, 1, rows) ||
        r.col + r.width > cols ||
        r.row + r.height > rows
      ) {
        errors.push(`Chasm region ${i} is out of board bounds`);
        continue;
      }
      for (let rr = r.row; rr < r.row + r.height; rr++) {
        for (let cc = r.col; cc < r.col + r.width; cc++) {
          const key = `${cc},${rr}`;
          if (!chasmCells.has(key)) {
            chasmCells.add(key);
            chasmCount += 1;
          }
        }
      }
    }

    const occupied = new Map();
    const registerEntity = (kind, entity) => {
      if (!entity || !isIntInRange(entity.col, 0, cols - 1) || !isIntInRange(entity.row, 0, rows - 1)) {
        errors.push(`${kind} position is out of bounds`);
        return;
      }
      const key = `${entity.col},${entity.row}`;
      if (chasmCells.has(key)) {
        errors.push(`${kind} at (${key}) cannot be inside a chasm region`);
      }
      if (occupied.has(key)) {
        errors.push(`${kind} overlaps existing ${occupied.get(key)} at (${key})`);
      } else {
        occupied.set(key, kind);
      }
    };

    const emitter = levelConfig.emitter;
    registerEntity('emitter', emitter);
    if (emitter && emitter.direction && !VALID_DIRECTIONS.has(String(emitter.direction).toUpperCase())) {
      errors.push(`Invalid emitter direction: ${emitter.direction}`);
    }

    const receiver = levelConfig.receiver;
    registerEntity('receiver', receiver);
    if (receiver) {
      if (receiver.orientation && !VALID_DIRECTIONS.has(String(receiver.orientation).toUpperCase())) {
        errors.push(`Invalid receiver orientation: ${receiver.orientation}`);
      }
      if (receiver.acceptedDirection && !VALID_DIRECTIONS.has(String(receiver.acceptedDirection).toUpperCase())) {
        errors.push(`Invalid receiver acceptedDirection: ${receiver.acceptedDirection}`);
      }
      if (typeof receiver.angularTolerance !== 'number' || receiver.angularTolerance <= 0) {
        errors.push('Receiver angularTolerance must be positive');
      }
    }

    const bumpers = Array.isArray(levelConfig.bumpers) ? levelConfig.bumpers : [];
    let movableCount = 0;
    let fixedCount = 0;
    for (let i = 0; i < bumpers.length; i++) {
      const b = bumpers[i];
      registerEntity(`bumper[${i}]`, b);
      if (b) {
        if (b.type === 'movable') movableCount += 1;
        else if (b.type === 'fixed') fixedCount += 1;
        else errors.push(`bumper[${i}] has invalid type "${b.type}"`);

        if (typeof b.rotation !== 'number' || !Number.isFinite(b.rotation)) {
          errors.push(`bumper[${i}] has invalid rotation`);
        }
      }
    }
    if (bumpers.length === 0) {
      errors.push('Level must define at least one bumper');
    } else if (movableCount === 0) {
      warnings.push('Level has no movable bumpers');
    }

    const anodes = Array.isArray(levelConfig.anodes) ? levelConfig.anodes : [];
    for (let i = 0; i < anodes.length; i++) {
      const a = anodes[i];
      registerEntity(`anode[${i}]`, a);
      if (a) {
        if (typeof a.heatingRate !== 'number' || a.heatingRate <= 0) {
          errors.push(`anode[${i}] must have positive heatingRate`);
        }
        if (typeof a.coolingRate !== 'number' || a.coolingRate <= 0) {
          errors.push(`anode[${i}] must have positive coolingRate`);
        }
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      stats: {
        rows,
        cols,
        cellCount: rows * cols,
        chasmCount,
        bumperCount: bumpers.length,
        movableCount,
        fixedCount,
        anodeCount: anodes.length,
      },
    };
  }

  function validateAllLevels(config) {
    const cfg = config || {};
    const levels = Array.isArray(cfg.LEVELS) ? cfg.LEVELS : [];
    const results = levels.map((lvl) => ({
      id: lvl && lvl.id,
      code: lvl && lvl.code,
      ...validateLevelConfig(lvl, cfg),
    }));
    const valid = results.every((r) => r.valid);
    return { valid, results };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { PuzzleBoard, validateLevelConfig, validateAllLevels };
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.PuzzleBoard = PuzzleBoard;
  global.LaserViaduct.validateLevelConfig = validateLevelConfig;
  global.LaserViaduct.validateAllLevels = validateAllLevels;
})(typeof window !== 'undefined' ? window : globalThis);
