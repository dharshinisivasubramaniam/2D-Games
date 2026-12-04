/**
 * Laser Viaduct — Input Manager
 * Unified keyboard and canvas pointer input layer with single-bind protection.
 */
(function (global) {
  'use strict';

  class InputManager {
    constructor(canvas, config) {
      this.canvas = canvas;
      this.config = config;
      this.isAttached = false;
      this.escapeHandler = null;

      this.pointer = {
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

      this.keysDown = new Set();
      this.justPressedKeys = new Set();
      this.justReleasedKeys = new Set();
      this.modifiers = {
        shift: false,
      };

      // Bind handlers once to avoid per-frame or duplicate listener allocations
      this.onMouseMove = this.handleMouseMove.bind(this);
      this.onMouseDown = this.handleMouseDown.bind(this);
      this.onMouseUp = this.handleMouseUp.bind(this);
      this.onMouseLeave = this.handleMouseLeave.bind(this);
      this.onTouchStart = this.handleTouchStart.bind(this);
      this.onTouchMove = this.handleTouchMove.bind(this);
      this.onTouchEnd = this.handleTouchEnd.bind(this);
      this.onKeyDown = this.handleKeyDown.bind(this);
      this.onKeyUp = this.handleKeyUp.bind(this);
      this.onWindowBlur = this.handleWindowBlur.bind(this);
    }

    attach() {
      if (this.isAttached || !this.canvas) {
        return;
      }

      window.addEventListener('mousemove', this.onMouseMove);
      this.canvas.addEventListener('mousedown', this.onMouseDown);
      window.addEventListener('mouseup', this.onMouseUp);
      this.canvas.addEventListener('mouseleave', this.onMouseLeave);
      this.canvas.addEventListener('touchstart', this.onTouchStart, { passive: false });
      window.addEventListener('touchmove', this.onTouchMove, { passive: false });
      window.addEventListener('touchend', this.onTouchEnd);
      window.addEventListener('touchcancel', this.onTouchEnd);
      document.addEventListener('keydown', this.onKeyDown);
      document.addEventListener('keyup', this.onKeyUp);
      window.addEventListener('blur', this.onWindowBlur);

      this.isAttached = true;
    }

    detach() {
      if (!this.isAttached || !this.canvas) {
        return;
      }

      window.removeEventListener('mousemove', this.onMouseMove);
      this.canvas.removeEventListener('mousedown', this.onMouseDown);
      window.removeEventListener('mouseup', this.onMouseUp);
      this.canvas.removeEventListener('mouseleave', this.onMouseLeave);
      this.canvas.removeEventListener('touchstart', this.onTouchStart);
      window.removeEventListener('touchmove', this.onTouchMove);
      window.removeEventListener('touchend', this.onTouchEnd);
      window.removeEventListener('touchcancel', this.onTouchEnd);
      document.removeEventListener('keydown', this.onKeyDown);
      document.removeEventListener('keyup', this.onKeyUp);
      window.removeEventListener('blur', this.onWindowBlur);

      this.isAttached = false;
      this.resetTransientState();
    }

    destroy() {
      this.escapeHandler = null;
      this.detach();
    }

    setEscapeHandler(handler) {
      this.escapeHandler = typeof handler === 'function' ? handler : null;
    }

    updatePointerPosition(clientX, clientY) {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const { LOGICAL_WIDTH, LOGICAL_HEIGHT } = this.config.CANVAS;
      const normX = (clientX - rect.left) / rect.width;
      const normY = (clientY - rect.top) / rect.height;

      this.pointer.x = Math.max(0, Math.min(LOGICAL_WIDTH, normX * LOGICAL_WIDTH));
      this.pointer.y = Math.max(0, Math.min(LOGICAL_HEIGHT, normY * LOGICAL_HEIGHT));
      this.pointer.insideCanvas =
        normX >= 0 && normX <= 1 && normY >= 0 && normY <= 1;
    }

    handleMouseMove(event) {
      this.updatePointerPosition(event.clientX, event.clientY);
    }

    handleMouseDown(event) {
      this.updatePointerPosition(event.clientX, event.clientY);
      if (!this.pointer.isDown) {
        this.pointer.justPressed = true;
        this.pointer.pressX = this.pointer.x;
        this.pointer.pressY = this.pointer.y;
      }
      this.pointer.isDown = true;
      this.pointer.button = event.button;
    }

    handleMouseUp(event) {
      this.updatePointerPosition(event.clientX, event.clientY);
      if (this.pointer.isDown) {
        this.pointer.justReleased = true;
      }
      this.pointer.isDown = false;
      this.pointer.button = event.button;
    }

    handleMouseLeave() {
      this.pointer.insideCanvas = false;
    }

    handleTouchStart(event) {
      if (!event || !event.touches || event.touches.length === 0) return;
      if (event.cancelable) event.preventDefault();
      const touch = event.touches[0];
      this.handleMouseDown({ clientX: touch.clientX, clientY: touch.clientY, button: 0 });
    }

    handleTouchMove(event) {
      if (!event || !event.touches || event.touches.length === 0) return;
      if (this.pointer.isDown && event.cancelable) event.preventDefault();
      const touch = event.touches[0];
      this.handleMouseMove({ clientX: touch.clientX, clientY: touch.clientY });
    }

    handleTouchEnd(event) {
      const touch =
        (event && event.changedTouches && event.changedTouches[0]) ||
        (event && event.touches && event.touches[0]);
      if (touch) {
        this.handleMouseUp({ clientX: touch.clientX, clientY: touch.clientY, button: 0 });
      } else {
        if (this.pointer.isDown) {
          this.pointer.justReleased = true;
        }
        this.pointer.isDown = false;
        this.pointer.button = 0;
      }
    }

    handleKeyDown(event) {
      const code = event.code || event.key;
      this.modifiers.shift = Boolean(event.shiftKey);
      if (!this.keysDown.has(code)) {
        this.justPressedKeys.add(code);
      }
      this.keysDown.add(code);

      if (event.key === 'Escape' && !event.repeat && this.escapeHandler) {
        this.escapeHandler(event);
      }
    }

    handleKeyUp(event) {
      const code = event.code || event.key;
      this.modifiers.shift = Boolean(event.shiftKey);
      if (this.keysDown.has(code)) {
        this.justReleasedKeys.add(code);
      }
      this.keysDown.delete(code);
    }

    handleWindowBlur() {
      this.resetTransientState();
    }

    resetTransientState() {
      this.pointer.isDown = false;
      this.pointer.justPressed = false;
      this.pointer.justReleased = false;
      this.pointer.button = -1;
      this.modifiers.shift = false;
      this.keysDown.clear();
      this.justPressedKeys.clear();
      this.justReleasedKeys.clear();
    }

    endFrame() {
      this.pointer.justPressed = false;
      this.pointer.justReleased = false;
      this.justPressedKeys.clear();
      this.justReleasedKeys.clear();
    }

    getPointer() {
      return this.pointer;
    }

    isKeyDown(code) {
      return this.keysDown.has(code);
    }

    isShiftDown() {
      return (
        this.modifiers.shift ||
        this.keysDown.has('ShiftLeft') ||
        this.keysDown.has('ShiftRight')
      );
    }

    wasKeyJustPressed(code) {
      return this.justPressedKeys.has(code);
    }

    wasKeyJustReleased(code) {
      return this.justReleasedKeys.has(code);
    }

    setCursor(cursorStyle) {
      if (this.canvas && this.canvas.style.cursor !== cursorStyle) {
        this.canvas.style.cursor = cursorStyle;
      }
    }
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.InputManager = InputManager;
})(window);
