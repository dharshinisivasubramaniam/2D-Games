/**
 * Laser Viaduct — Gameplay Scene
 * Phase 6: Interactive bumper manipulation, continuous laser retracing,
 * and accurate laser-to-receiver detection & activation.
 */
(function (global) {
  'use strict';

  class GameplayScene {
    constructor(config) {
      this.config = config;
      this.levelConfig = null;
      this.isInitialized = false;
      this.sceneTime = 0;

      const ns = global.LaserViaduct || {};
      this.board = ns.PuzzleBoard ? new ns.PuzzleBoard(config) : null;

      this.emitter = null;
      this.receiver = null;
      this.bumpers = [];
      this.laser = null;

      this.selectedBumper = null;
      this.hoveredBumper = null;
      this.dragState = {
        active: false,
        bumper: null,
        originCol: -1,
        originRow: -1,
        offsetX: 0,
        offsetY: 0,
        previewX: 0,
        previewY: 0,
        targetCol: -1,
        targetRow: -1,
        snapX: 0,
        snapY: 0,
        isValid: false,
        reason: 'VALID',
      };

      // Pre-allocated board bounds for ray termination
      this.boardBounds = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
      this.lastGeometrySignature = '';

      // Extensible registries for entities, colliders, and effects
      this.entities = [];
      this.colliders = [];
      this.effects = [];

      // Pre-allocated hovered grid cell state (avoids per-frame allocations)
      this.hoveredCell = {
        active: false,
        col: -1,
        row: -1,
        isChasm: false,
      };
    }

    initializeLevel(levelConfig) {
      this.destroyGameplay();

      const ns = global.LaserViaduct || {};
      this.levelConfig = levelConfig || this.config.LEVELS[0];
      this.sceneTime = 0;

      if (!this.board && ns.PuzzleBoard) {
        this.board = new ns.PuzzleBoard(this.config);
      }

      if (this.board) {
        this.board.initializeBoard(this.levelConfig);
        this.syncBoardBounds();
      }

      if (ns.LaserEmitter && this.levelConfig.emitter) {
        this.emitter = new ns.LaserEmitter(this.levelConfig.emitter);
        this.emitter.syncScreenPosition(this.board);
      }

      if (ns.TargetReceiver && this.levelConfig.receiver) {
        const rxCfg = (this.config && this.config.RECEIVER) || {};
        const receiverOpts = {
          housingRadiusRatio: rxCfg.HOUSING_RADIUS_RATIO,
          apertureRadiusRatio: rxCfg.APERTURE_RADIUS_RATIO,
          angularTolerance: rxCfg.DEFAULT_ANGULAR_TOLERANCE_DEG,
          activationSpeed: rxCfg.ACTIVATION_SPEED,
          deactivationSpeed: rxCfg.DEACTIVATION_SPEED,
          ...this.levelConfig.receiver,
        };
        this.receiver = new ns.TargetReceiver(receiverOpts);
        this.receiver.syncScreenPosition(this.board);
        this.resetReceiver();
      }

      const animSpeed =
        (this.config.INTERACTION && this.config.INTERACTION.ROTATION_ANIM_SPEED) || 540;

      if (ns.Bumper && Array.isArray(this.levelConfig.bumpers)) {
        for (let i = 0; i < this.levelConfig.bumpers.length; i++) {
          const bumperOpts = {
            ...this.levelConfig.bumpers[i],
            rotationAnimSpeed: animSpeed,
          };
          const bumper = new ns.Bumper(bumperOpts);
          bumper.syncScreenPosition(this.board);
          this.bumpers.push(bumper);
          this.entities.push(bumper);
        }
      }

      if (this.emitter) {
        this.entities.push(this.emitter);
      }
      if (this.receiver) {
        this.entities.push(this.receiver);
      }

      this.hoveredCell.active = false;
      this.hoveredCell.col = -1;
      this.hoveredCell.row = -1;
      this.hoveredCell.isChasm = false;
      this.isInitialized = true;

      this.initializeLaser();
    }

    syncBoardBounds() {
      if (!this.board) return;
      this.boardBounds.minX = this.board.originX;
      this.boardBounds.minY = this.board.originY;
      this.boardBounds.maxX = this.board.originX + this.board.boardWidth;
      this.boardBounds.maxY = this.board.originY + this.board.boardHeight;
    }

    computeGeometrySignature() {
      let sig = `${this.boardBounds.minX},${this.boardBounds.minY},${this.boardBounds.maxX},${this.boardBounds.maxY}`;
      if (this.emitter) {
        sig += `|E:${this.emitter.position.x.toFixed(2)},${this.emitter.position.y.toFixed(2)},${this.emitter.rotation.toFixed(5)},${this.emitter.active}`;
      }
      if (this.receiver) {
        sig += `|R:${this.receiver.position.x.toFixed(2)},${this.receiver.position.y.toFixed(2)},${this.receiver.orientationAngle.toFixed(5)},${this.receiver.angularTolerance},${this.receiver.cellSize}`;
      }
      for (let i = 0; i < this.bumpers.length; i++) {
        const b = this.bumpers[i];
        sig += `|B${i}:${b.position.x.toFixed(2)},${b.position.y.toFixed(2)},${b.width.toFixed(2)},${b.height.toFixed(2)},${b.rotation.toFixed(3)}`;
      }
      return sig;
    }

    initializeLaser() {
      const ns = global.LaserViaduct || {};
      if (!ns.LaserBeam || !this.emitter) {
        this.laser = null;
        this.deactivateReceiver();
        return;
      }

      if (!this.laser) {
        this.laser = new ns.LaserBeam(this.config);
      }

      this.retraceLaser();
    }

    setEmitterDirection(direction) {
      if (!this.emitter) return false;
      this.emitter.setDirection(direction);
      this.retraceLaser();
      return true;
    }

    syncLaserToEmitter() {
      if (!this.laser || !this.emitter) return;
      const nozzle = this.emitter.getNozzlePosition();
      const dir = this.emitter.getDirectionVector();
      this.laser.initialize({
        origin: nozzle,
        direction: dir,
        color: this.emitter.color,
        active: this.emitter.active,
      });
    }

    retraceLaser() {
      if (!this.laser) return;
      this.syncLaserToEmitter();
      this.laser.trace(this.bumpers, this.boardBounds);
      this.lastGeometrySignature = this.computeGeometrySignature();
      this.updateReceiverState();
    }

    /* =========================================================
       Receiver Detection & Activation (Phase 06)
       ========================================================= */
    checkReceiverIntersection() {
      if (!this.laser || !this.receiver) return null;
      const ns = global.LaserViaduct || {};
      const fn =
        ns.ReceiverSystem && ns.ReceiverSystem.checkReceiverIntersection;
      if (typeof fn === 'function') {
        return fn(this.laser.segments, this.receiver);
      }
      return null;
    }

    validateReceiverEntry(intersection) {
      if (!this.receiver || !intersection) {
        return { valid: false, reason: 'NO_INTERSECTION', angleDeg: Infinity };
      }
      const ns = global.LaserViaduct || {};
      const fn = ns.ReceiverSystem && ns.ReceiverSystem.validateReceiverEntry;
      if (typeof fn === 'function') {
        return fn(intersection, this.receiver);
      }
      return { valid: false, reason: 'MISSING_VALIDATOR', angleDeg: Infinity };
    }

    activateReceiver(hitInfo) {
      if (!this.receiver) return false;
      this.receiver.activateReceiver(hitInfo);
      return true;
    }

    deactivateReceiver() {
      if (!this.receiver) return false;
      this.receiver.deactivateReceiver();
      return true;
    }

    resetReceiver() {
      if (!this.receiver) return false;
      this.receiver.resetReceiver();
      return true;
    }

    isReceiverConnected() {
      return Boolean(this.receiver && this.receiver.isConnected && this.receiver.active);
    }

    updateReceiverState() {
      if (!this.receiver) return false;
      const intersection = this.checkReceiverIntersection();
      if (intersection) {
        const entry = this.validateReceiverEntry(intersection);
        if (entry && entry.valid) {
          this.activateReceiver(intersection);
          return true;
        }
      }
      this.deactivateReceiver();
      return false;
    }

    updateLaser(deltaTime) {
      if (!this.laser) return;

      const currentSignature = this.computeGeometrySignature();
      if (currentSignature !== this.lastGeometrySignature) {
        this.retraceLaser();
      }

      this.laser.update(deltaTime);
    }

    renderLaser(ctx) {
      if (this.laser) {
        this.laser.render(ctx);
      }
    }

    resetLaser() {
      if (!this.laser) {
        this.initializeLaser();
        return;
      }
      this.laser.reset();
      this.retraceLaser();
    }

    /* =========================================================
       Bumper Selection, Dragging & Rotation
       ========================================================= */
    findBumperAtPoint(x, y) {
      const pad =
        (this.config.INTERACTION && this.config.INTERACTION.BUMPER_HIT_PADDING) || 8;
      for (let i = this.bumpers.length - 1; i >= 0; i--) {
        const bumper = this.bumpers[i];
        if (bumper.containsPoint(x, y, pad)) {
          return bumper;
        }
      }
      return null;
    }

    selectBumper(bumper) {
      if (this.selectedBumper && this.selectedBumper !== bumper) {
        this.selectedBumper.isSelected = false;
      }
      if (bumper && bumper.isMovable()) {
        bumper.isSelected = true;
        this.selectedBumper = bumper;
      } else {
        this.selectedBumper = null;
      }
    }

    clearSelection() {
      if (this.selectedBumper) {
        this.selectedBumper.isSelected = false;
        this.selectedBumper = null;
      }
    }

    beginDrag(bumper, pointerX, pointerY) {
      if (!bumper || !bumper.isMovable()) return;

      this.selectBumper(bumper);
      bumper.isDragSource = true;

      this.dragState.active = true;
      this.dragState.bumper = bumper;
      this.dragState.originCol = bumper.position.col;
      this.dragState.originRow = bumper.position.row;
      this.dragState.offsetX = pointerX - bumper.position.x;
      this.dragState.offsetY = pointerY - bumper.position.y;
      this.dragState.previewX = bumper.position.x;
      this.dragState.previewY = bumper.position.y;
      this.dragState.targetCol = bumper.position.col;
      this.dragState.targetRow = bumper.position.row;
      this.dragState.snapX = bumper.position.x;
      this.dragState.snapY = bumper.position.y;
      this.dragState.isValid = true;
      this.dragState.reason = 'VALID';
    }

    updateDrag(pointerX, pointerY) {
      if (!this.dragState.active || !this.dragState.bumper || !this.board) return;

      const ns = global.LaserViaduct || {};
      const validate = ns.EntityHelpers && ns.EntityHelpers.validateBumperPlacement;

      const previewX = pointerX - this.dragState.offsetX;
      const previewY = pointerY - this.dragState.offsetY;
      this.dragState.previewX = previewX;
      this.dragState.previewY = previewY;

      const hit = this.board.screenToGrid(previewX, previewY);
      this.dragState.targetCol = hit.col;
      this.dragState.targetRow = hit.row;

      if (!hit.inside) {
        this.dragState.isValid = false;
        this.dragState.reason = 'OUT_OF_BOUNDS';
        return;
      }

      const snapCoords = this.board.gridToScreen(hit.col, hit.row);
      this.dragState.snapX = snapCoords.centerX;
      this.dragState.snapY = snapCoords.centerY;

      if (typeof validate === 'function') {
        const result = validate(
          hit.col,
          hit.row,
          this.dragState.bumper,
          this.board,
          this.emitter,
          this.receiver,
          this.bumpers
        );
        this.dragState.isValid = result.valid;
        this.dragState.reason = result.reason;
      }
    }

    commitDrag() {
      if (!this.dragState.active || !this.dragState.bumper) return;

      const bumper = this.dragState.bumper;
      const moved =
        this.dragState.targetCol !== this.dragState.originCol ||
        this.dragState.targetRow !== this.dragState.originRow;

      if (this.dragState.isValid && moved) {
        bumper.position.col = this.dragState.targetCol;
        bumper.position.row = this.dragState.targetRow;
        bumper.syncScreenPosition(this.board);
        this.spawnPlacementEffect(bumper.position.x, bumper.position.y);
        this.retraceLaser();
      }

      bumper.isDragSource = false;
      this.dragState.active = false;
      this.dragState.bumper = null;
    }

    cancelDrag() {
      if (!this.dragState.active) return;
      if (this.dragState.bumper) {
        this.dragState.bumper.isDragSource = false;
      }
      this.dragState.active = false;
      this.dragState.bumper = null;
    }

    rotateSelectedBumper(deltaDeg) {
      if (!this.selectedBumper || !this.selectedBumper.isMovable() || this.dragState.active) {
        return false;
      }
      if (this.selectedBumper.rotateBy(deltaDeg)) {
        this.spawnPlacementEffect(
          this.selectedBumper.position.x,
          this.selectedBumper.position.y
        );
        this.retraceLaser();
        return true;
      }
      return false;
    }

    spawnPlacementEffect(x, y) {
      const ns = global.LaserViaduct || {};
      if (!ns.PlacementEffect || !this.board) return;
      this.effects.push(
        new ns.PlacementEffect(x, y, this.board.cellSize * 0.42, '34, 211, 238')
      );
    }

    handleEscape() {
      if (this.dragState.active) {
        this.cancelDrag();
        this.clearSelection();
        return true;
      }
      if (this.selectedBumper) {
        this.clearSelection();
        return true;
      }
      return false;
    }

    handlePointerInteraction(inputManager) {
      if (!inputManager || !this.board) return;

      const pointer = inputManager.getPointer();

      // Update hovered grid cell
      if (pointer.insideCanvas) {
        const hit = this.board.screenToGrid(pointer.x, pointer.y);
        if (hit.inside) {
          this.hoveredCell.active = true;
          this.hoveredCell.col = hit.col;
          this.hoveredCell.row = hit.row;
          this.hoveredCell.isChasm = hit.isChasm;
        } else {
          this.hoveredCell.active = false;
          this.hoveredCell.col = -1;
          this.hoveredCell.row = -1;
          this.hoveredCell.isChasm = false;
        }
      } else {
        this.hoveredCell.active = false;
      }

      // Hover state over bumpers when not actively dragging
      if (!this.dragState.active) {
        const hitBumper = pointer.insideCanvas
          ? this.findBumperAtPoint(pointer.x, pointer.y)
          : null;

        if (this.hoveredBumper && this.hoveredBumper !== hitBumper) {
          this.hoveredBumper.isHovered = false;
        }
        this.hoveredBumper = hitBumper;
        if (hitBumper) {
          hitBumper.isHovered = true;
        }

        if (hitBumper) {
          inputManager.setCursor(hitBumper.isMovable() ? 'grab' : 'not-allowed');
        } else {
          inputManager.setCursor('default');
        }
      }

      // Start selection / drag on primary mouse press (using exact mousedown coordinates)
      if (pointer.justPressed && pointer.button === 0 && pointer.insideCanvas) {
        const hitBumper = this.findBumperAtPoint(pointer.pressX, pointer.pressY);
        if (hitBumper && hitBumper.isMovable()) {
          this.beginDrag(hitBumper, pointer.pressX, pointer.pressY);
          inputManager.setCursor('grabbing');
        } else {
          this.clearSelection();
        }
      }

      // Update active drag preview
      if (this.dragState.active && pointer.isDown) {
        this.updateDrag(pointer.x, pointer.y);
        inputManager.setCursor('grabbing');
      }

      // Commit or revert on mouse release
      if (this.dragState.active && (pointer.justReleased || !pointer.isDown)) {
        this.commitDrag();
        inputManager.setCursor(
          this.hoveredBumper && this.hoveredBumper.isMovable() ? 'grab' : 'default'
        );
      }
    }

    handleKeyboardInteraction(inputManager) {
      if (!inputManager || this.dragState.active) return;

      if (this.selectedBumper && inputManager.wasKeyJustPressed('KeyR')) {
        const step =
          (this.config.INTERACTION && this.config.INTERACTION.ROTATION_STEP_DEG) || 45;
        const delta = inputManager.isShiftDown() ? -step : step;
        this.rotateSelectedBumper(delta);
      }
    }

    handleViewportResize() {
      if (!this.isInitialized || !this.board) return;
      this.board.computeLayoutMetrics();
      this.syncBoardBounds();
      for (let i = 0; i < this.entities.length; i++) {
        if (typeof this.entities[i].syncScreenPosition === 'function') {
          this.entities[i].syncScreenPosition(this.board);
        }
      }
      this.resetLaser();
    }

    updateGameplay(deltaTime, inputManager) {
      if (!this.isInitialized) return;

      this.sceneTime += deltaTime;

      this.handlePointerInteraction(inputManager);
      this.handleKeyboardInteraction(inputManager);

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.update === 'function') {
          entity.update(deltaTime);
        }
      }

      // Update placement confirmation effects and prune finished ones
      for (let i = this.effects.length - 1; i >= 0; i--) {
        const effect = this.effects[i];
        if (effect && typeof effect.update === 'function') {
          effect.update(deltaTime);
        }
        if (effect && effect.finished) {
          this.effects.splice(i, 1);
        }
      }

      this.updateLaser(deltaTime);
    }

    renderEnvironment(ctx, settings, elapsedTime) {
      if (!this.isInitialized || !this.board) return;
      this.board.renderBoard(ctx, {
        showGrid: settings ? settings.showGrid : true,
        ambientEffects: settings ? settings.ambientEffects : true,
        hoveredCell: this.dragState.active ? null : this.hoveredCell,
        elapsedTime,
      });
    }

    renderGameplay(ctx) {
      if (!this.isInitialized) return;

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.render === 'function') {
          entity.render(ctx);
        }
      }

      this.renderLaser(ctx);
    }

    renderEffects(ctx) {
      if (!this.isInitialized) return;

      for (let i = 0; i < this.effects.length; i++) {
        const effect = this.effects[i];
        if (effect && typeof effect.render === 'function') {
          effect.render(ctx);
        }
      }

      // Render drag snap highlight and translucent placement preview
      if (this.dragState.active && this.dragState.bumper && this.board) {
        const cs = this.board.cellSize;
        const { targetCol, targetRow, isValid, reason, previewX, previewY, bumper } =
          this.dragState;

        if (targetCol >= 0 && targetRow >= 0) {
          const coords = this.board.gridToScreen(targetCol, targetRow);
          ctx.save();
          ctx.fillStyle = isValid
            ? 'rgba(34, 211, 238, 0.14)'
            : 'rgba(239, 68, 68, 0.16)';
          ctx.strokeStyle = isValid
            ? 'rgba(34, 211, 238, 0.85)'
            : 'rgba(245, 158, 11, 0.9)';
          ctx.lineWidth = 1.75;
          if (!isValid) {
            ctx.setLineDash([5, 4]);
          }
          ctx.fillRect(coords.x + 2, coords.y + 2, cs - 4, cs - 4);
          ctx.strokeRect(coords.x + 2, coords.y + 2, cs - 4, cs - 4);
          ctx.restore();
        }

        const drawX = isValid && targetCol >= 0 ? this.dragState.snapX : previewX;
        const drawY = isValid && targetRow >= 0 ? this.dragState.snapY : previewY;
        bumper.renderPreview(ctx, drawX, drawY, isValid);

        if (!isValid) {
          ctx.save();
          ctx.font = '600 9px "JetBrains Mono", Consolas, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'bottom';
          ctx.fillStyle = '#fb923c';
          ctx.fillText(reason.replace(/_/g, ' '), drawX, drawY - cs * 0.42);
          ctx.restore();
        }
      }
    }

    renderHud(ctx) {
      if (!this.isInitialized || !this.levelConfig || !this.board) return;

      const { LOGICAL_WIDTH: w, LOGICAL_HEIGHT: h } = this.config.CANVAS;
      const p = this.config.PALETTE;
      const barY = h - 22;

      ctx.save();
      ctx.font = '500 11px "JetBrains Mono", Consolas, monospace';
      ctx.textBaseline = 'middle';

      // Left calibration telemetry: board dimensions & difficulty
      ctx.textAlign = 'left';
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      const segCount = this.laser ? this.laser.segments.length : 0;
      const dimsLabel = `GRID ${this.board.cols}x${this.board.rows}  //  CLASS: ${(this.levelConfig.difficulty || 'STANDARD').toUpperCase()}  //  SEGMENTS: ${segCount}`;
      ctx.fillText(dimsLabel, 28, barY);

      // Right calibration telemetry: hovered grid cell readout
      ctx.textAlign = 'right';
      if (this.dragState.active && this.dragState.targetCol >= 0) {
        const colStr = String(this.dragState.targetCol).padStart(2, '0');
        const rowStr = String(this.dragState.targetRow).padStart(2, '0');
        ctx.fillStyle = this.dragState.isValid ? p.cyanElectric : p.tungstenWarm;
        ctx.fillText(
          `PLACE [${colStr}, ${rowStr}] // ${this.dragState.isValid ? 'VALID' : this.dragState.reason}`,
          w - 28,
          barY
        );
      } else if (this.hoveredCell.active) {
        const colStr = String(this.hoveredCell.col).padStart(2, '0');
        const rowStr = String(this.hoveredCell.row).padStart(2, '0');
        const zone = this.hoveredCell.isChasm ? 'CHASM VOID' : 'PLATFORM';
        ctx.fillStyle = this.hoveredCell.isChasm ? p.tungstenWarm : p.cyanElectric;
        ctx.fillText(`CELL [${colStr}, ${rowStr}] // ${zone}`, w - 28, barY);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.45)';
        ctx.fillText('CELL [--, --] // STANDBY', w - 28, barY);
      }

      ctx.restore();
    }

    resetGameplay() {
      if (!this.isInitialized) return;
      this.resetReceiver();
      if (this.board) {
        this.board.resetBoard();
      }
      this.initializeLevel(this.levelConfig);
      this.resetLaser();
    }

    destroyGameplay() {
      this.cancelDrag();
      this.clearSelection();
      if (this.hoveredBumper) {
        this.hoveredBumper.isHovered = false;
        this.hoveredBumper = null;
      }
      if (this.laser) {
        this.laser.reset();
        this.laser = null;
      }
      this.resetReceiver();
      this.emitter = null;
      this.receiver = null;
      this.bumpers.length = 0;
      this.entities.length = 0;
      this.colliders.length = 0;
      this.effects.length = 0;
      this.lastGeometrySignature = '';
      this.hoveredCell.active = false;
      this.hoveredCell.col = -1;
      this.hoveredCell.row = -1;
      this.hoveredCell.isChasm = false;
      this.sceneTime = 0;
      this.isInitialized = false;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { GameplayScene };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.GameplayScene = GameplayScene;
  }
})(typeof window !== 'undefined' ? window : globalThis);
