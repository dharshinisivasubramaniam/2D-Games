/**
 * Laser Viaduct — Application Entry Point
 * Phase 2: Bootstraps InputManager, GameplayScene, GameEngine, and UIController.
 */
(function (global) {
  'use strict';

  function bootstrap() {
    const namespace = global.LaserViaduct || {};
    const { CONFIG, InputManager, GameplayScene, GameEngine, UIController } = namespace;

    const canvas = document.getElementById('game-canvas');
    if (
      !canvas ||
      !CONFIG ||
      !InputManager ||
      !GameplayScene ||
      !GameEngine ||
      !UIController
    ) {
      console.error(
        'Laser Viaduct failed to initialize: missing required modules or canvas element.'
      );
      return;
    }

    const inputManager = new InputManager(canvas, CONFIG);
    const gameplayScene = new GameplayScene(CONFIG);
    const engine = new GameEngine(canvas, CONFIG, inputManager, gameplayScene);

    const ui = new UIController(CONFIG, {
      onPlay: () => engine.startGame(),
      onSelectLevel: (levelId) => engine.selectLevel(levelId),
      onTogglePause: () => engine.togglePause(),
      onReturnToMenu: () => engine.returnToMenu(),
      onNextLevel: () => {
        const state = engine.getState();
        const nextLevelId = state.currentLevel + 1;
        if (state.unlockedLevels.includes(nextLevelId)) {
          engine.startGame(nextLevelId);
        } else {
          engine.returnToMenu();
        }
      },
      onRetryLevel: () => engine.retryLevel(),
      onSettingsVisibilityChange: (isOpen) => engine.setSettingsOpen(isOpen),
      onSettingChange: (key, value) => engine.updateSetting(key, value),
    });

    engine.init((nextState) => {
      ui.sync(nextState);
    });

    namespace.input = inputManager;
    namespace.scene = gameplayScene;
    namespace.engine = engine;
    namespace.ui = ui;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap);
  } else {
    bootstrap();
  }
})(window);
