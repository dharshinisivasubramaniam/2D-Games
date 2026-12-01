/**
 * Laser Viaduct — UI Controller
 * Manages DOM screens, level cards, HUD telemetry, and settings modal.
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
      this.settingsOpen = false;
      this.bindEvents();
      this.setFooterVersion();
    }

    cacheElements() {
      return {
        menuScreen: document.getElementById('menu-screen'),
        gameHud: document.getElementById('game-hud'),
        pauseScreen: document.getElementById('pause-screen'),
        settingsModal: document.getElementById('settings-modal'),
        levelGrid: document.getElementById('level-grid'),
        unlockedCounter: document.getElementById('unlocked-counter'),
        hudLevel: document.getElementById('hud-level'),
        hudScore: document.getElementById('hud-score'),
        hudChamberTitle: document.getElementById('hud-chamber-title'),
        footerVersion: document.getElementById('footer-version'),
        btnPlay: document.getElementById('btn-play'),
        btnSettings: document.getElementById('btn-settings'),
        btnCloseSettings: document.getElementById('btn-close-settings'),
        btnDoneSettings: document.getElementById('btn-done-settings'),
        btnPause: document.getElementById('btn-pause'),
        btnBackMenu: document.getElementById('btn-back-menu'),
        btnResume: document.getElementById('btn-resume'),
        btnPauseMenu: document.getElementById('btn-pause-menu'),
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
        this.openSettings();
      });

      el.btnCloseSettings.addEventListener('click', () => {
        this.closeSettings();
      });

      el.btnDoneSettings.addEventListener('click', () => {
        this.closeSettings();
      });

      el.settingsModal.addEventListener('click', (event) => {
        if (event.target === el.settingsModal) {
          this.closeSettings();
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

      el.toggleGrid.addEventListener('change', (event) => {
        this.handlers.onSettingChange('showGrid', event.target.checked);
      });

      el.toggleAmbient.addEventListener('change', (event) => {
        this.handlers.onSettingChange('ambientEffects', event.target.checked);
      });

      el.toggleAudio.addEventListener('change', (event) => {
        this.handlers.onSettingChange('audioEnabled', event.target.checked);
      });

      document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape') return;
        if (this.settingsOpen) {
          this.closeSettings();
          return;
        }
        this.handlers.onEscape();
      });
    }

    setFooterVersion() {
      if (this.elements.footerVersion) {
        this.elements.footerVersion.textContent =
          `${this.config.TITLE} v${this.config.VERSION}`;
      }
    }

    openSettings() {
      this.settingsOpen = true;
      this.handlers.onSettingsVisibilityChange(true);
      this.toggleOverlay(this.elements.settingsModal, true);
    }

    closeSettings() {
      this.settingsOpen = false;
      this.handlers.onSettingsVisibilityChange(false);
      this.toggleOverlay(this.elements.settingsModal, false);
    }

    toggleOverlay(element, isVisible) {
      if (!element) return;
      element.classList.toggle('is-hidden', !isVisible);
      element.setAttribute('aria-hidden', String(!isVisible));
    }

    renderLevels(state) {
      const { levelGrid, unlockedCounter } = this.elements;
      if (!levelGrid) return;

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
      const isMenu = state.currentScreen === this.config.SCREENS.MENU;
      const isGame = state.currentScreen === this.config.SCREENS.GAME;

      this.toggleOverlay(this.elements.menuScreen, isMenu);
      this.toggleOverlay(this.elements.gameHud, isGame);
      this.toggleOverlay(this.elements.pauseScreen, isGame && state.isPaused);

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

      this.elements.toggleGrid.checked = state.settings.showGrid;
      this.elements.toggleAmbient.checked = state.settings.ambientEffects;
      this.elements.toggleAudio.checked = state.settings.audioEnabled;
    }
  }

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.UIController = UIController;
})(window);
