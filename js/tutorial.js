/**
 * Laser Viaduct — Interactive Tutorial & Onboarding Manager
 * Phase 14: Progressive 7-step training flow, real player action validation,
 * persistence via SettingsManager, and chamber introduction briefings.
 */
(function (global) {
  'use strict';

  class TutorialManager {
    constructor(config, settingsManager) {
      this.config = config || {};
      this.settingsManager = settingsManager || null;
      const tutCfg = this.config.TUTORIAL || {};
      this.enabled = tutCfg.ENABLED !== undefined ? Boolean(tutCfg.ENABLED) : true;
      this.steps = Array.isArray(tutCfg.STEPS) ? tutCfg.STEPS : [];

      this.active = false;
      this.paused = false;
      this.stepIndex = 0;
      this.stepCompleted = false;
      this.completedStepTokens = new Set();
      this.focusPulse = 0;

      this.completed = false;
      this.skipped = false;
      this.showOnboarding = true;

      this.onChange = null;
      this.onComplete = null;

      this.syncFromSettings();
    }

    syncFromSettings() {
      if (!this.settingsManager) return;
      const saved = this.settingsManager.getSettings();
      this.completed = Boolean(saved.tutorialCompleted);
      this.skipped = Boolean(saved.tutorialSkipped);
      this.showOnboarding =
        saved.showOnboarding !== undefined ? Boolean(saved.showOnboarding) : true;
    }

    persistStatus() {
      if (!this.settingsManager) return;
      const current = this.settingsManager.getSettings();
      this.settingsManager.saveSettings({
        ...current,
        tutorialCompleted: this.completed,
        tutorialSkipped: this.skipped,
        showOnboarding: this.showOnboarding,
      });
    }

    setHandlers(handlers) {
      const h = handlers || {};
      this.onChange = typeof h.onChange === 'function' ? h.onChange : null;
      this.onComplete = typeof h.onComplete === 'function' ? h.onComplete : null;
    }

    notify() {
      if (typeof this.onChange === 'function') {
        this.onChange(this.getState());
      }
    }

    shouldShowWelcome(progress) {
      if (!this.enabled || this.steps.length === 0) return false;
      if (this.completed || this.skipped || !this.showOnboarding) return false;
      if (progress && Number(progress.totalCompleted) > 0) return false;
      return true;
    }

    getTotalSteps() {
      return this.steps.length;
    }

    getCurrentStep() {
      if (this.stepIndex < 0 || this.stepIndex >= this.steps.length) {
        return null;
      }
      return this.steps[this.stepIndex];
    }

    isActive() {
      return Boolean(this.active);
    }

    isPaused() {
      return Boolean(this.paused);
    }

    isCompleted() {
      return Boolean(this.completed);
    }

    isSkipped() {
      return Boolean(this.skipped);
    }

    startTutorial() {
      if (!this.enabled || this.steps.length === 0) return false;
      this.active = true;
      this.paused = false;
      this.stepIndex = 0;
      this.stepCompleted = false;
      this.completedStepTokens.clear();
      this.focusPulse = 0;
      this.notify();
      return true;
    }

    restartTutorial() {
      return this.startTutorial();
    }

    setPaused(paused) {
      if (!this.active) {
        this.paused = false;
        return;
      }
      const next = Boolean(paused);
      if (this.paused === next) return;
      this.paused = next;
      this.notify();
    }

    advanceStep() {
      if (!this.active) return false;
      if (this.stepIndex < this.steps.length - 1) {
        this.stepIndex += 1;
        this.stepCompleted = false;
        this.focusPulse = 0;
        const step = this.getCurrentStep();
        if (step && step.type === 'complete') {
          this.completed = true;
          this.skipped = false;
          this.persistStatus();
          if (typeof this.onComplete === 'function') {
            this.onComplete(this.getState());
          }
        }
        this.notify();
        return true;
      }
      return this.completeTutorial();
    }

    continueStep() {
      if (!this.active) return false;
      const step = this.getCurrentStep();
      if (!step) return false;
      if (step.type === 'acknowledge' || step.type === 'complete' || this.stepCompleted) {
        return this.advanceStep();
      }
      return false;
    }

    repeatStep() {
      if (!this.active) return false;
      const step = this.getCurrentStep();
      if (!step) return false;
      const token = `${this.stepIndex}:${step.key}`;
      this.completedStepTokens.delete(token);
      this.stepCompleted = false;
      this.focusPulse = 0;
      this.notify();
      return true;
    }

    skipStep() {
      if (!this.active) return false;
      return this.advanceStep();
    }

    skipTutorial() {
      this.active = false;
      this.paused = false;
      this.stepIndex = 0;
      this.stepCompleted = false;
      this.completedStepTokens.clear();
      this.skipped = true;
      this.persistStatus();
      this.notify();
      return true;
    }

    completeTutorial() {
      this.active = false;
      this.paused = false;
      this.stepIndex = Math.max(0, this.steps.length - 1);
      this.stepCompleted = true;
      this.completed = true;
      this.skipped = false;
      this.persistStatus();
      if (typeof this.onComplete === 'function') {
        this.onComplete(this.getState());
      }
      this.notify();
      return true;
    }

    exitTutorial() {
      const wasActive = this.active;
      this.active = false;
      this.paused = false;
      this.stepIndex = 0;
      this.stepCompleted = false;
      this.completedStepTokens.clear();
      if (wasActive) {
        this.notify();
      }
      return wasActive;
    }

    recordPlayerAction(actionName, meta) {
      if (!this.active || this.paused) return false;
      const step = this.getCurrentStep();
      if (!step || step.type !== 'action') return false;
      if (meta && (meta.valid === false || meta.locked === true)) {
        return false;
      }
      if (actionName !== step.requiredEvent) {
        return false;
      }

      const token = `${this.stepIndex}:${step.key}`;
      if (this.completedStepTokens.has(token)) {
        return false;
      }

      this.completedStepTokens.add(token);
      this.stepCompleted = true;
      this.advanceStep();
      return true;
    }

    update(deltaTime) {
      if (!this.active || this.paused) return;
      if (typeof deltaTime === 'number' && Number.isFinite(deltaTime) && deltaTime > 0) {
        this.focusPulse += deltaTime * 3.2;
      }
    }

    getChamberIntro(levelConfigOrId) {
      const levels = Array.isArray(this.config.LEVELS) ? this.config.LEVELS : [];
      const lvl =
        typeof levelConfigOrId === 'object' && levelConfigOrId !== null
          ? levelConfigOrId
          : levels.find((l) => l.id === Number(levelConfigOrId)) || levels[0];
      if (!lvl) {
        return {
          id: 1,
          code: 'CH-01',
          name: 'Tube Array I',
          subtitle: 'Calibration Span',
          difficulty: 'Calibration',
          objective: 'Direct the laser beam into the target receiver.',
          hazard: 'Monitor Glass Anode temperature.',
          anodeCount: 0,
        };
      }
      const intros = this.config.CHAMBER_INTROS || {};
      const custom = intros[lvl.id] || {};
      const anodes = Array.isArray(lvl.anodes) ? lvl.anodes : [];
      const bumpers = Array.isArray(lvl.bumpers) ? lvl.bumpers : [];
      const movableCount = bumpers.filter((b) => b && b.type === 'movable').length;
      const fixedCount = bumpers.length - movableCount;
      const rows = lvl.board && lvl.board.rows ? lvl.board.rows : 5;
      const cols = lvl.board && lvl.board.cols ? lvl.board.cols : 9;
      return {
        id: lvl.id,
        code: lvl.code || `CH-0${lvl.id}`,
        name: lvl.name || `Chamber ${lvl.id}`,
        subtitle: lvl.subtitle || '',
        difficulty: lvl.difficulty || 'Standard',
        difficultyRank: lvl.difficultyRank || lvl.id || 1,
        difficultyDescription:
          custom.difficultyDescription ||
          lvl.difficultyDescription ||
          'Optical reflection and thermal safety calibration.',
        objective:
          lvl.objective ||
          custom.objective ||
          `Align optics across ${lvl.subtitle || 'the chamber'} to energize the receiver.`,
        hazard:
          custom.hazard ||
          (anodes.length > 0
            ? `${anodes.length} Glass Anode thermal hazard(s) active.`
            : 'Standard reflector calibration.'),
        gridLabel: `${cols}×${rows}`,
        bumperSummary: `${movableCount} MOV / ${fixedCount} FIX`,
        anodeSummary: `${anodes.length} ANODE${anodes.length === 1 ? '' : 'S'}`,
        bounceSummary: `${lvl.targetBounces || bumpers.length}+ BOUNCES`,
        anodeCount: anodes.length,
        movableCount,
        fixedCount,
        parMoves: lvl.parMoves || movableCount || 1,
      };
    }

    getState() {
      const step = this.getCurrentStep();
      return {
        active: this.active,
        paused: this.paused,
        completed: this.completed,
        skipped: this.skipped,
        showOnboarding: this.showOnboarding,
        stepIndex: this.stepIndex,
        totalSteps: this.steps.length,
        stepNumber: this.steps.length > 0 ? this.stepIndex + 1 : 0,
        stepId: step ? step.id : 0,
        stepKey: step ? step.key : '',
        stepType: step ? step.type : '',
        title: step ? step.title : '',
        instruction: step ? step.instruction : '',
        actionLabel: step ? step.actionLabel : '',
        focusTarget: step ? step.focusTarget : 'none',
        keys: step && Array.isArray(step.keys) ? [...step.keys] : [],
        stepCompleted: this.stepCompleted,
        focusPulse: this.focusPulse,
      };
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { TutorialManager };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.TutorialManager = TutorialManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);
