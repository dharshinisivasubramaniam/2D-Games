/**
 * Laser Viaduct — UI Controller
 * Manages DOM screen transitions, level cards, HUD telemetry, and modal overlays.
 */
(function (global) {
  'use strict';

  const LOCK_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>' +
    '<path d="M7 11V7a5 5 0 0 1 10 0v4"></path>' +
    '</svg>';

  const UNLOCKED_ICON_SVG =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="4"></circle>' +
    '</svg>';

  class UIController {
    constructor(config, handlers) {
      this.config = config;
      this.handlers = handlers;
      this.elements = this.cacheElements();
      this.lastRenderedLevelSignature = '';
      this.bindEvents();
      this.setFooterMetadata();
    }

    cacheElements() {
      return {
        menuScreen: document.getElementById('menu-screen'),
        gameHud: document.getElementById('game-hud'),
        hudHints: document.getElementById('hud-hints'),
        pauseScreen: document.getElementById('pause-screen'),
        levelCompleteScreen: document.getElementById('level-complete-screen'),
        gameOverScreen: document.getElementById('game-over-screen'),
        settingsModal: document.getElementById('settings-modal'),
        levelSection: document.querySelector('.level-section'),
        levelGrid: document.getElementById('level-grid'),
        unlockedCounter: document.getElementById('unlocked-counter'),
        hudLevel: document.getElementById('hud-level'),
        hudScore: document.getElementById('hud-score'),
        hudChamberTitle: document.getElementById('hud-chamber-title'),
        hudTargetStatus: document.getElementById('hud-target-status'),
        hudTargetText: document.getElementById('hud-target-text'),
        completeChamberLabel: document.getElementById('complete-chamber-label'),
        completeStatusText: document.getElementById('complete-status-text'),
        completeFinalScore: document.getElementById('complete-final-score'),
        completeMoves: document.getElementById('complete-moves'),
        completeRotations: document.getElementById('complete-rotations'),
        footerVersion: document.getElementById('footer-version'),
        footerPhase: document.getElementById('footer-phase'),
        btnPlay: document.getElementById('btn-play'),
        btnSettings: document.getElementById('btn-settings'),
        btnCloseSettings: document.getElementById('btn-close-settings'),
        btnDoneSettings: document.getElementById('btn-done-settings'),
        btnPause: document.getElementById('btn-pause'),
        btnBackMenu: document.getElementById('btn-back-menu'),
        btnResume: document.getElementById('btn-resume'),
        btnPauseMenu: document.getElementById('btn-pause-menu'),
        btnReplayLevel: document.getElementById('btn-replay-level'),
        btnNextLevel: document.getElementById('btn-next-level'),
        btnCompleteMenu: document.getElementById('btn-complete-menu'),
        btnRetryLevel: document.getElementById('btn-retry-level'),
        btnGameOverMenu: document.getElementById('btn-gameover-menu'),
        toggleGrid: document.getElementById('toggle-grid'),
        toggleAmbient: document.getElementById('toggle-ambient'),
        toggleAudio: document.getElementById('toggle-audio'),
      };
    }

    bindEvents() {
      const el = this.elements;

      el.btnPlay.addEventListener('click', () => {
        this.handlers.onPlay();
      });

      el.btnSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(true);
      });

      el.btnCloseSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(false);
      });

      el.btnDoneSettings.addEventListener('click', () => {
        this.handlers.onSettingsVisibilityChange(false);
      });

      el.settingsModal.addEventListener('click', (event) => {
        if (event.target === el.settingsModal) {
          this.handlers.onSettingsVisibilityChange(false);
        }
      });

      el.btnPause.addEventListener('click', () => {
        this.handlers.onTogglePause();
      });

      el.btnResume.addEventListener('click', () => {
        this.handlers.onTogglePause();
      });

      el.btnBackMenu.addEventListener('click', () => {
        this.handlers.onReturnToMenu();
      });

      el.btnPauseMenu.addEventListener('click', () => {
        this.handlers.onReturnToMenu();
      });

      if (el.btnReplayLevel) {
        el.btnReplayLevel.addEventListener('click', () => {
          this.handlers.onRetryLevel();
        });
      }

      if (el.btnNextLevel) {
        el.btnNextLevel.addEventListener('click', () => {
          if (!el.btnNextLevel.disabled) {
            this.handlers.onNextLevel();
          }
        });
      }

      if (el.btnCompleteMenu) {
        el.btnCompleteMenu.addEventListener('click', () => {
          this.handlers.onReturnToMenu();
        });
      }

      if (el.btnRetryLevel) {
        el.btnRetryLevel.addEventListener('click', () => {
          this.handlers.onRetryLevel();
        });
      }

      if (el.btnGameOverMenu) {
        el.btnGameOverMenu.addEventListener('click', () => {
          this.handlers.onReturnToMenu();
        });
      }

      el.toggleGrid.addEventListener('change', (event) => {
        this.handlers.onSettingChange('showGrid', event.target.checked);
      });

      el.toggleAmbient.addEventListener('change', (event) => {
        this.handlers.onSettingChange('ambientEffects', event.target.checked);
      });

      el.toggleAudio.addEventListener('change', (event) => {
        this.handlers.onSettingChange('audioEnabled', event.target.checked);
      });
    }

    setFooterMetadata() {
      if (this.elements.footerVersion) {
        this.elements.footerVersion.textContent =
          `${this.config.TITLE} v${this.config.VERSION}`;
      }
      if (this.elements.footerPhase) {
        this.elements.footerPhase.textContent = this.config.PHASE_LABEL;
      }
    }

    toggleOverlay(element, isVisible) {
      if (!element) return;
      element.classList.toggle('is-hidden', !isVisible);
      element.setAttribute('aria-hidden', String(!isVisible));
    }

    renderLevels(state) {
      const { levelGrid, unlockedCounter } = this.elements;
      if (!levelGrid) return;

      const signature = `${state.currentLevel}|${state.unlockedLevels.join(',')}`;
      if (signature === this.lastRenderedLevelSignature) {
        return;
      }
      this.lastRenderedLevelSignature = signature;

      levelGrid.innerHTML = '';

      this.config.LEVELS.forEach((level) => {
        const isUnlocked = state.unlockedLevels.includes(level.id);
        const isSelected = state.currentLevel === level.id;

        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'level-card';
        button.setAttribute('role', 'listitem');
        button.dataset.levelId = String(level.id);

        if (!isUnlocked) {
          button.classList.add('is-locked');
          button.disabled = true;
          button.setAttribute('aria-disabled', 'true');
          button.setAttribute('aria-label', `${level.code} ${level.name} (Locked)`);
        } else {
          button.setAttribute('aria-label', `${level.code} ${level.name}`);
          if (isSelected) {
            button.classList.add('is-selected');
          }
          button.addEventListener('click', () => {
            this.handlers.onSelectLevel(level.id);
          });
        }

        button.innerHTML = `
          <div class="level-card__top">
            <span class="level-card__code">${level.code}</span>
            <span class="level-card__badge" aria-hidden="true">
              ${isUnlocked ? UNLOCKED_ICON_SVG : LOCK_ICON_SVG}
            </span>
          </div>
          <div>
            <div class="level-card__name">${level.name}</div>
            <div class="level-card__sub">${isUnlocked ? level.subtitle : 'Locked'}</div>
          </div>
        `;

        levelGrid.appendChild(button);
      });

      if (unlockedCounter) {
        unlockedCounter.textContent =
          `${state.unlockedLevels.length} / ${this.config.LEVELS.length} UNLOCKED`;
      }
    }

    sync(state) {
      const SCREENS = this.config.SCREENS;
      const screen = state.currentScreen;

      const isMenuVisible =
        screen === SCREENS.MAIN_MENU || screen === SCREENS.LEVEL_SELECT;
      const isGameplayHudVisible =
        screen === SCREENS.GAMEPLAY ||
        screen === SCREENS.PAUSED ||
        screen === SCREENS.LEVEL_COMPLETE ||
        screen === SCREENS.GAME_OVER;

      this.toggleOverlay(this.elements.menuScreen, isMenuVisible);
      this.toggleOverlay(this.elements.gameHud, isGameplayHudVisible);
      this.toggleOverlay(this.elements.hudHints, screen === SCREENS.GAMEPLAY);
      this.toggleOverlay(this.elements.pauseScreen, screen === SCREENS.PAUSED);
      this.toggleOverlay(this.elements.levelCompleteScreen, screen === SCREENS.LEVEL_COMPLETE);
      this.toggleOverlay(this.elements.gameOverScreen, screen === SCREENS.GAME_OVER);
      this.toggleOverlay(this.elements.settingsModal, state.isSettingsOpen);

      if (this.elements.levelSection) {
        this.elements.levelSection.classList.toggle(
          'is-focused',
          screen === SCREENS.LEVEL_SELECT
        );
      }

      this.renderLevels(state);

      const activeLevel =
        this.config.LEVELS.find((lvl) => lvl.id === state.currentLevel) ||
        this.config.LEVELS[0];

      if (this.elements.hudLevel) {
        this.elements.hudLevel.textContent = String(state.currentLevel).padStart(2, '0');
      }
      if (this.elements.hudScore) {
        this.elements.hudScore.textContent = String(state.score).padStart(4, '0');
      }
      if (this.elements.hudChamberTitle && activeLevel) {
        this.elements.hudChamberTitle.textContent =
          `${activeLevel.code} // ${activeLevel.name}`;
      }

      const isTargetConnected = Boolean(state.targetConnected);
      if (this.elements.hudTargetStatus) {
        this.elements.hudTargetStatus.classList.toggle('is-connected', isTargetConnected);
        this.elements.hudTargetStatus.classList.toggle('is-disconnected', !isTargetConnected);
      }
      if (this.elements.hudTargetText) {
        this.elements.hudTargetText.textContent = isTargetConnected
          ? 'TARGET: CONNECTED'
          : 'TARGET: DISCONNECTED';
      }

      const isCompletedLock = Boolean(
        state.levelCompleted ||
        state.completionTriggered ||
        screen === SCREENS.LEVEL_COMPLETE
      );

      if (this.elements.btnPause) {
        this.elements.btnPause.disabled = isCompletedLock;
      }
      if (this.elements.btnSettings) {
        this.elements.btnSettings.disabled = isCompletedLock;
      }

      if (this.elements.completeChamberLabel && activeLevel) {
        this.elements.completeChamberLabel.textContent =
          `${activeLevel.code} // ${activeLevel.name}`;
      }
      if (this.elements.completeStatusText) {
        this.elements.completeStatusText.textContent =
          'COMPLETED // OPTICAL LINK STABILIZED';
      }
      if (this.elements.completeFinalScore) {
        this.elements.completeFinalScore.textContent =
          String(state.finalScore || 0).padStart(4, '0');
      }
      if (this.elements.completeMoves) {
        this.elements.completeMoves.textContent = String(state.successfulMoves || 0);
      }
      if (this.elements.completeRotations) {
        this.elements.completeRotations.textContent = String(state.successfulRotations || 0);
      }
      if (this.elements.btnNextLevel) {
        this.elements.btnNextLevel.disabled = true;
        this.elements.btnNextLevel.setAttribute('aria-disabled', 'true');
      }

      this.elements.toggleGrid.checked = state.settings.showGrid;
      this.elements.toggleAmbient.checked = state.settings.ambientEffects;
      this.elements.toggleAudio.checked = state.settings.audioEnabled;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { UIController };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.UIController = UIController;
  }
})(typeof window !== 'undefined' ? window : globalThis);
