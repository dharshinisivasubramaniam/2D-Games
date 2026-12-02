/**
 * Laser Viaduct — Gameplay Scene
 * Phase 4: Integrates PuzzleBoard, Entities, and continuous LaserBeam propagation.
 * Note: Receiver activation, bumper dragging, and win/loss progression belong to later phases.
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
        this.receiver = new ns.TargetReceiver(this.levelConfig.receiver);
        this.receiver.syncScreenPosition(this.board);
      }

      if (ns.Bumper && Array.isArray(this.levelConfig.bumpers)) {
        for (let i = 0; i < this.levelConfig.bumpers.length; i++) {
          const bumper = new ns.Bumper(this.levelConfig.bumpers[i]);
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
        return;
      }

      if (!this.laser) {
        this.laser = new ns.LaserBeam(this.config);
      }

      this.syncLaserToEmitter();
      this.laser.trace(this.bumpers, this.boardBounds);
      this.lastGeometrySignature = this.computeGeometrySignature();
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

    updateLaser(deltaTime) {
      if (!this.laser) return;

      const currentSignature = this.computeGeometrySignature();
      if (currentSignature !== this.lastGeometrySignature) {
        this.syncLaserToEmitter();
        this.laser.trace(this.bumpers, this.boardBounds);
        this.lastGeometrySignature = currentSignature;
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
      this.syncLaserToEmitter();
      this.laser.trace(this.bumpers, this.boardBounds);
      this.lastGeometrySignature = this.computeGeometrySignature();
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

      if (inputManager && this.board) {
        const pointer = inputManager.getPointer();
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
      }

      for (let i = 0; i < this.entities.length; i++) {
        const entity = this.entities[i];
        if (entity && typeof entity.update === 'function') {
          entity.update(deltaTime);
        }
      }

      this.updateLaser(deltaTime);
    }

    renderEnvironment(ctx, settings, elapsedTime) {
      if (!this.isInitialized || !this.board) return;
      this.board.renderBoard(ctx, {
        showGrid: settings ? settings.showGrid : true,
        ambientEffects: settings ? settings.ambientEffects : true,
        hoveredCell: this.hoveredCell,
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
      const dimsLabel = `GRID ${this.board.cols}x${this.board.rows}  //  CLASS: ${(this.levelConfig.difficulty || 'STANDARD').toUpperCase()}  //  BEAM SEGMENTS: ${segCount}`;
      ctx.fillText(dimsLabel, 28, barY);

      // Right calibration telemetry: hovered grid cell readout
      ctx.textAlign = 'right';
      if (this.hoveredCell.active) {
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
      if (this.board) {
        this.board.resetBoard();
      }
      this.initializeLevel(this.levelConfig);
      this.resetLaser();
    }

    destroyGameplay() {
      if (this.laser) {
        this.laser.reset();
        this.laser = null;
      }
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

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.GameplayScene = GameplayScene;
})(window);
