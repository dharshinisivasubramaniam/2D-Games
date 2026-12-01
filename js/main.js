/**
 * Laser Viaduct — Application Entry Point
 * Bootstraps configuration, game engine, and UI controller.
 */
(function (global) {
  'use strict';

  function bootstrap() {
    const namespace = global.LaserViaduct || {};
    const { CONFIG, GameEngine, UIController } = namespace;

    const canvas = document.getElementById('game-canvas');
    if (!canvas || !CONFIG || !GameEngine || !UIController) {
      console.error('Laser Viaduct failed to initialize: missing required modules or canvas element.');
      return;
    }

    const engine = new GameEngine(canvas, CONFIG);

    const ui = new UIController(CONFIG, {
      onPlay: () => engine.startGame(),
      onSelectLevel: (levelId) => engine.selectLevel(levelId),
      onTogglePause: () => engine.togglePause(),
      onReturnToMenu: () => engine.returnToMenu(),
      onSettingsVisibilityChange: (isOpen) => engine.setSettingsOpen(isOpen),
      onSettingChange: (key, value) => engine.updateSetting(key, value),
      onEscape: () => {
        const current = engine.getState();
        if (current.currentScreen === CONFIG.SCREENS.GAME) {
          engine.togglePause();
        }
      },
    });

    engine.init((nextState) => {
      ui.sync(nextState);
    });

    namespace.engine = engine;
    namespace.ui = ui;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
