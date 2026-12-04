/**
 * Laser Viaduct — Persistent Player Progress Manager
 * Phase 8: Versioned localStorage save system with sequential unlocking,
 * best-score tracking, and strict data integrity validation.
 */
(function (global) {
  'use strict';

  const DEFAULT_STORAGE_KEY = 'laser_viaduct_progress_v1';
  const DEFAULT_SETTINGS_KEY = 'laser_viaduct_settings_v1';
  const DEFAULT_ACHIEVEMENTS_KEY = 'laser_viaduct_achievements_v1';
  const SAVE_VERSION = 1;

  function clampUnit(val, fallback) {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(1, Number(n.toFixed(3))));
  }

  function resolveStorage(customStorage) {
    if (customStorage && typeof customStorage.getItem === 'function' && typeof customStorage.setItem === 'function') {
      return customStorage;
    }
    try {
      if (typeof global !== 'undefined' && global.localStorage) {
        return global.localStorage;
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  function cloneProgress(progress) {
    return {
      version: progress.version,
      unlockedLevels: [...progress.unlockedLevels],
      completedLevels: [...progress.completedLevels],
      bestScores: { ...progress.bestScores },
      totalCompleted: progress.totalCompleted,
      gameCompleted: progress.gameCompleted,
      lastPlayedLevel: progress.lastPlayedLevel,
    };
  }

  class ProgressManager {
    constructor(config, storage) {
      this.config = config || {};
      const storageCfg = this.config.STORAGE || {};
      this.storageKey = storageCfg.PROGRESS_KEY || DEFAULT_STORAGE_KEY;
      this.saveVersion = storageCfg.SAVE_VERSION || SAVE_VERSION;
      this.storage = resolveStorage(storage);

      const levels = Array.isArray(this.config.LEVELS) ? this.config.LEVELS : [];
      this.validLevelIds = levels
        .map((lvl) => Number(lvl.id))
        .filter((id) => Number.isInteger(id) && id > 0)
        .sort((a, b) => a - b);

      if (this.validLevelIds.length === 0) {
        this.validLevelIds = [1, 2, 3, 4, 5];
      }
      this.validLevelSet = new Set(this.validLevelIds);
      this.firstLevelId = this.validLevelIds[0];
      this.lastLevelId = this.validLevelIds[this.validLevelIds.length - 1];

      this.lastSerialized = null;
      this.progress = this.createDefaultProgress();
      this.loadProgress();
    }

    createDefaultProgress() {
      return {
        version: this.saveVersion,
        unlockedLevels: [this.firstLevelId],
        completedLevels: [],
        bestScores: {},
        totalCompleted: 0,
        gameCompleted: false,
        lastPlayedLevel: this.firstLevelId,
      };
    }

    isValidLevelId(levelId) {
      return Number.isInteger(levelId) && this.validLevelSet.has(levelId);
    }

    sanitizeProgress(raw) {
      const defaults = this.createDefaultProgress();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return defaults;
      }

      // Extract raw completed level set (only valid integer IDs)
      const rawCompletedSet = new Set();
      if (Array.isArray(raw.completedLevels)) {
        for (let i = 0; i < raw.completedLevels.length; i++) {
          const id = Number(raw.completedLevels[i]);
          if (this.isValidLevelId(id)) {
            rawCompletedSet.add(id);
          }
        }
      }

      // Enforce sequential completion: level k cannot be completed unless k-1 is completed
      const completedLevels = [];
      for (let i = 0; i < this.validLevelIds.length; i++) {
        const id = this.validLevelIds[i];
        if (rawCompletedSet.has(id)) {
          completedLevels.push(id);
        } else {
          break;
        }
      }

      // Enforce sequential unlocking: level 1 always unlocked; level k unlocked iff k-1 is completed
      const unlockedLevels = [this.firstLevelId];
      const rawUnlockedSet = new Set(
        Array.isArray(raw.unlockedLevels)
          ? raw.unlockedLevels.map((v) => Number(v)).filter((id) => this.isValidLevelId(id))
          : []
      );

      for (let i = 0; i < completedLevels.length; i++) {
        const completedId = completedLevels[i];
        const nextIdx = this.validLevelIds.indexOf(completedId) + 1;
        if (nextIdx > 0 && nextIdx < this.validLevelIds.length) {
          const nextId = this.validLevelIds[nextIdx];
          // Unlock next sequential level if it was unlocked or its predecessor is completed
          if (rawUnlockedSet.has(nextId) || completedLevels.includes(completedId)) {
            if (!unlockedLevels.includes(nextId)) {
              unlockedLevels.push(nextId);
            }
          }
        }
      }

      // Validate bestScores: non-negative finite numbers for valid level IDs only
      const bestScores = {};
      if (raw.bestScores && typeof raw.bestScores === 'object' && !Array.isArray(raw.bestScores)) {
        for (let i = 0; i < this.validLevelIds.length; i++) {
          const id = this.validLevelIds[i];
          const key = String(id);
          if (Object.prototype.hasOwnProperty.call(raw.bestScores, key)) {
            const val = Number(raw.bestScores[key]);
            if (Number.isFinite(val) && val >= 0) {
              bestScores[key] = Math.round(val);
            }
          }
        }
      }

      const totalCompleted = completedLevels.length;
      const gameCompleted = completedLevels.includes(this.lastLevelId);

      const rawLast = Number(raw.lastPlayedLevel);
      const lastPlayedLevel = unlockedLevels.includes(rawLast)
        ? rawLast
        : this.firstLevelId;

      return {
        version: this.saveVersion,
        unlockedLevels,
        completedLevels,
        bestScores,
        totalCompleted,
        gameCompleted,
        lastPlayedLevel,
      };
    }

    loadProgress() {
      const defaults = this.createDefaultProgress();
      if (!this.storage) {
        this.progress = defaults;
        this.lastSerialized = null;
        return cloneProgress(this.progress);
      }

      let rawString = null;
      try {
        rawString = this.storage.getItem(this.storageKey);
      } catch (_) {
        this.progress = defaults;
        this.lastSerialized = null;
        return cloneProgress(this.progress);
      }

      if (!rawString || typeof rawString !== 'string') {
        this.progress = defaults;
        this.lastSerialized = null;
        return cloneProgress(this.progress);
      }

      try {
        const parsed = JSON.parse(rawString);
        const sanitized = this.sanitizeProgress(parsed);
        this.progress = sanitized;
        const normalizedStr = JSON.stringify(sanitized);
        this.lastSerialized = normalizedStr;
        if (normalizedStr !== rawString) {
          this.writeSerialized(normalizedStr);
        }
      } catch (_) {
        // Corrupted JSON falls back safely to defaults
        this.progress = defaults;
        this.lastSerialized = null;
      }

      return cloneProgress(this.progress);
    }

    writeSerialized(serialized) {
      if (!this.storage) return false;
      if (serialized === this.lastSerialized) {
        return false;
      }
      try {
        this.storage.setItem(this.storageKey, serialized);
        this.lastSerialized = serialized;
        return true;
      } catch (_) {
        return false;
      }
    }

    saveProgress(customProgress) {
      if (customProgress !== undefined) {
        this.progress = this.sanitizeProgress(customProgress);
      } else {
        this.progress = this.sanitizeProgress(this.progress);
      }
      const serialized = JSON.stringify(this.progress);
      this.writeSerialized(serialized);
      return cloneProgress(this.progress);
    }

    isLevelUnlocked(levelId) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id)) return false;
      return this.progress.unlockedLevels.includes(id);
    }

    isLevelCompleted(levelId) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id)) return false;
      return this.progress.completedLevels.includes(id);
    }

    getBestScore(levelId) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id)) return 0;
      const val = this.progress.bestScores[String(id)];
      return typeof val === 'number' && Number.isFinite(val) ? val : 0;
    }

    unlockLevel(levelId) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id)) {
        return false;
      }
      if (this.progress.unlockedLevels.includes(id)) {
        return false;
      }

      const idx = this.validLevelIds.indexOf(id);
      if (idx > 0) {
        const prevId = this.validLevelIds[idx - 1];
        // Never unlock a level without completing its previous level
        if (!this.progress.completedLevels.includes(prevId)) {
          return false;
        }
      }

      this.progress.unlockedLevels.push(id);
      this.progress.unlockedLevels.sort((a, b) => a - b);
      this.saveProgress();
      return true;
    }

    completeLevel(levelId, score) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id) || !this.isLevelUnlocked(id)) {
        return {
          valid: false,
          newlyCompleted: false,
          unlockedNextLevelId: null,
          isNewBest: false,
          gameCompleted: this.progress.gameCompleted,
          progress: cloneProgress(this.progress),
        };
      }

      let changed = false;
      let newlyCompleted = false;
      if (!this.progress.completedLevels.includes(id)) {
        this.progress.completedLevels.push(id);
        this.progress.completedLevels.sort((a, b) => a - b);
        this.progress.totalCompleted = this.progress.completedLevels.length;
        newlyCompleted = true;
        changed = true;
      }

      let isNewBest = false;
      const numericScore = Number(score);
      if (Number.isFinite(numericScore) && numericScore >= 0) {
        const roundedScore = Math.round(numericScore);
        const key = String(id);
        const prevBest = this.progress.bestScores[key];
        if (prevBest === undefined || roundedScore > prevBest) {
          this.progress.bestScores[key] = roundedScore;
          isNewBest = true;
          changed = true;
        }
      }

      let unlockedNextLevelId = null;
      const idx = this.validLevelIds.indexOf(id);
      if (idx >= 0 && idx + 1 < this.validLevelIds.length) {
        const nextId = this.validLevelIds[idx + 1];
        if (!this.progress.unlockedLevels.includes(nextId)) {
          this.progress.unlockedLevels.push(nextId);
          this.progress.unlockedLevels.sort((a, b) => a - b);
          unlockedNextLevelId = nextId;
          changed = true;
        }
      }

      const allDone = this.progress.completedLevels.includes(this.lastLevelId);
      if (this.progress.gameCompleted !== allDone) {
        this.progress.gameCompleted = allDone;
        changed = true;
      }

      if (this.progress.lastPlayedLevel !== id) {
        this.progress.lastPlayedLevel = id;
        changed = true;
      }

      if (changed) {
        this.saveProgress();
      }

      return {
        valid: true,
        newlyCompleted,
        unlockedNextLevelId,
        isNewBest,
        gameCompleted: this.progress.gameCompleted,
        progress: cloneProgress(this.progress),
      };
    }

    setLastPlayedLevel(levelId) {
      const id = Number(levelId);
      if (!this.isValidLevelId(id) || !this.isLevelUnlocked(id)) {
        return false;
      }
      if (this.progress.lastPlayedLevel === id) {
        return false;
      }
      this.progress.lastPlayedLevel = id;
      this.saveProgress();
      return true;
    }

    getProgress() {
      return cloneProgress(this.progress);
    }

    resetProgress() {
      this.progress = this.createDefaultProgress();
      const serialized = JSON.stringify(this.progress);
      if (this.storage) {
        try {
          this.storage.setItem(this.storageKey, serialized);
          this.lastSerialized = serialized;
        } catch (_) {
          this.lastSerialized = null;
        }
      } else {
        this.lastSerialized = null;
      }
      return cloneProgress(this.progress);
    }
  }

  class SettingsManager {
    constructor(config, storage) {
      this.config = config || {};
      const storageCfg = this.config.STORAGE || {};
      this.storageKey = storageCfg.SETTINGS_KEY || DEFAULT_SETTINGS_KEY;
      this.storage = resolveStorage(storage);
      this.lastSerialized = null;
      this.settings = this.createDefaultSettings();
      this.loadSettings();
    }

    createDefaultSettings() {
      const audioCfg = this.config.AUDIO || {};
      return {
        showGrid: true,
        ambientEffects: true,
        audioEnabled: audioCfg.ENABLED !== undefined ? Boolean(audioCfg.ENABLED) : true,
        masterVolume: clampUnit(
          audioCfg.DEFAULT_MASTER_VOLUME,
          0.75
        ),
        musicVolume: clampUnit(
          audioCfg.DEFAULT_MUSIC_VOLUME,
          0.45
        ),
        effectsVolume: clampUnit(
          audioCfg.DEFAULT_EFFECTS_VOLUME,
          0.8
        ),
        ambientAudio: audioCfg.DEFAULT_AMBIENT_ENABLED !== undefined
          ? Boolean(audioCfg.DEFAULT_AMBIENT_ENABLED)
          : true,
        muted: Boolean(audioCfg.DEFAULT_MUTED),
        tutorialCompleted: false,
        tutorialSkipped: false,
        showOnboarding: true,
        showChamberIntros: true,
      };
    }

    sanitizeSettings(raw) {
      const defaults = this.createDefaultSettings();
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        return defaults;
      }
      return {
        showGrid: raw.showGrid !== undefined ? Boolean(raw.showGrid) : defaults.showGrid,
        ambientEffects:
          raw.ambientEffects !== undefined ? Boolean(raw.ambientEffects) : defaults.ambientEffects,
        audioEnabled:
          raw.audioEnabled !== undefined ? Boolean(raw.audioEnabled) : defaults.audioEnabled,
        masterVolume: clampUnit(raw.masterVolume, defaults.masterVolume),
        musicVolume: clampUnit(raw.musicVolume, defaults.musicVolume),
        effectsVolume: clampUnit(raw.effectsVolume, defaults.effectsVolume),
        ambientAudio:
          raw.ambientAudio !== undefined ? Boolean(raw.ambientAudio) : defaults.ambientAudio,
        muted: raw.muted !== undefined ? Boolean(raw.muted) : defaults.muted,
        tutorialCompleted:
          raw.tutorialCompleted !== undefined
            ? Boolean(raw.tutorialCompleted)
            : defaults.tutorialCompleted,
        tutorialSkipped:
          raw.tutorialSkipped !== undefined
            ? Boolean(raw.tutorialSkipped)
            : defaults.tutorialSkipped,
        showOnboarding:
          raw.showOnboarding !== undefined
            ? Boolean(raw.showOnboarding)
            : defaults.showOnboarding,
        showChamberIntros:
          raw.showChamberIntros !== undefined
            ? Boolean(raw.showChamberIntros)
            : defaults.showChamberIntros,
      };
    }

    loadSettings() {
      const defaults = this.createDefaultSettings();
      if (!this.storage) {
        this.settings = defaults;
        this.lastSerialized = null;
        return { ...this.settings };
      }

      let rawString = null;
      try {
        rawString = this.storage.getItem(this.storageKey);
      } catch (_) {
        this.settings = defaults;
        return { ...this.settings };
      }

      if (!rawString || typeof rawString !== 'string') {
        this.settings = defaults;
        return { ...this.settings };
      }

      try {
        const parsed = JSON.parse(rawString);
        this.settings = this.sanitizeSettings(parsed);
        const norm = JSON.stringify(this.settings);
        this.lastSerialized = norm;
        if (norm !== rawString) {
          this.writeSerialized(norm);
        }
      } catch (_) {
        this.settings = defaults;
        this.lastSerialized = null;
      }

      return { ...this.settings };
    }

    writeSerialized(serialized) {
      if (!this.storage || serialized === this.lastSerialized) return false;
      try {
        this.storage.setItem(this.storageKey, serialized);
        this.lastSerialized = serialized;
        return true;
      } catch (_) {
        return false;
      }
    }

    saveSettings(nextSettings) {
      this.settings = this.sanitizeSettings(nextSettings !== undefined ? nextSettings : this.settings);
      const serialized = JSON.stringify(this.settings);
      this.writeSerialized(serialized);
      return { ...this.settings };
    }

    getSettings() {
      return { ...this.settings };
    }
  }

  class AchievementsStorage {
    constructor(config, storage) {
      this.config = config || {};
      const storageCfg = this.config.STORAGE || {};
      this.storageKey = storageCfg.ACHIEVEMENTS_KEY || DEFAULT_ACHIEVEMENTS_KEY;
      this.saveVersion = storageCfg.SAVE_VERSION || SAVE_VERSION;
      this.storage = resolveStorage(storage);
      this.lastSerialized = null;
    }

    loadRaw() {
      if (!this.storage) return null;
      try {
        const raw = this.storage.getItem(this.storageKey);
        if (!raw || typeof raw !== 'string') return null;
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return null;
        }
        this.lastSerialized = raw;
        return parsed;
      } catch (_) {
        this.lastSerialized = null;
        return null;
      }
    }

    saveRaw(payload) {
      if (!this.storage || !payload || typeof payload !== 'object') return false;
      try {
        const serialized = JSON.stringify({
          version: this.saveVersion,
          ...payload,
        });
        if (serialized === this.lastSerialized) return true;
        this.storage.setItem(this.storageKey, serialized);
        this.lastSerialized = serialized;
        return true;
      } catch (_) {
        return false;
      }
    }

    clearRaw() {
      this.lastSerialized = null;
      if (!this.storage) return false;
      try {
        if (typeof this.storage.removeItem === 'function') {
          this.storage.removeItem(this.storageKey);
        } else {
          this.storage.setItem(this.storageKey, '');
        }
        return true;
      } catch (_) {
        return false;
      }
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      ProgressManager,
      SettingsManager,
      AchievementsStorage,
      DEFAULT_STORAGE_KEY,
      DEFAULT_SETTINGS_KEY,
      DEFAULT_ACHIEVEMENTS_KEY,
      SAVE_VERSION,
    };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.ProgressManager = ProgressManager;
    global.LaserViaduct.SettingsManager = SettingsManager;
    global.LaserViaduct.AchievementsStorage = AchievementsStorage;
  }
})(typeof window !== 'undefined' ? window : globalThis);
