/**
 * Laser Viaduct — Configuration & Initial State Constants
 * Phase 2: Core Game Loop and Scene Architecture
 */
(function (global) {
  'use strict';

  const CONFIG = Object.freeze({
    TITLE: 'LASER VIADUCT',
    VERSION: '0.2.0',
    PHASE_LABEL: 'PHASE 02 — CORE LOOP & ARCHITECTURE',

    CANVAS: Object.freeze({
      LOGICAL_WIDTH: 1280,
      LOGICAL_HEIGHT: 720,
      GRID_SIZE: 64,
      PARTICLE_COUNT: 32,
      MAX_DPR: 2,
    }),

    LOOP: Object.freeze({
      MAX_DELTA_TIME: 0.05,
    }),

    PALETTE: Object.freeze({
      navyDeep: '#060a14',
      navyMid: '#0b1324',
      charcoalPanel: '#101726',
      gridLine: 'rgba(34, 211, 238, 0.055)',
      gridSubLine: 'rgba(56, 189, 248, 0.025)',
      cyanElectric: '#22d3ee',
      neonBlue: '#38bdf8',
      tungstenWarm: '#f59e0b',
      purpleSubtle: '#8b5cf6',
      chasmEdge: 'rgba(56, 189, 248, 0.22)',
      chasmFloor: '#04070f',
      textMuted: 'rgba(148, 163, 184, 0.45)',
    }),

    SCREENS: Object.freeze({
      MAIN_MENU: 'MAIN_MENU',
      LEVEL_SELECT: 'LEVEL_SELECT',
      GAMEPLAY: 'GAMEPLAY',
      PAUSED: 'PAUSED',
      LEVEL_COMPLETE: 'LEVEL_COMPLETE',
      GAME_OVER: 'GAME_OVER',
    }),

    LEVELS: Object.freeze([
      Object.freeze({
        id: 1,
        code: 'CH-01',
        name: 'Tube Array I',
        subtitle: 'Calibration Span',
      }),
      Object.freeze({
        id: 2,
        code: 'CH-02',
        name: 'Vacuum Relay',
        subtitle: 'Dual Chasm',
      }),
      Object.freeze({
        id: 3,
        code: 'CH-03',
        name: 'Filament Drift',
        subtitle: 'Angled Vault',
      }),
      Object.freeze({
        id: 4,
        code: 'CH-04',
        name: 'Cryo Conduit',
        subtitle: 'Split Viaduct',
      }),
      Object.freeze({
        id: 5,
        code: 'CH-05',
        name: 'Core Singularity',
        subtitle: 'Final Aperture',
      }),
    ]),

    createInitialState() {
      return {
        currentScreen: 'MAIN_MENU',
        currentLevel: 1,
        unlockedLevels: [1],
        gameStarted: false,
        isPaused: false,
        isSettingsOpen: false,
        score: 0,
        settings: {
          showGrid: true,
          ambientEffects: true,
          audioEnabled: true,
        },
      };
    },
  });

  global.LaserViaduct = global.LaserViaduct || {};
  global.LaserViaduct.CONFIG = CONFIG;
})(window);
