/**
 * Laser Viaduct — Centralized Web Audio Synthesizer & Sound Manager
 * Phase 13: Subtle vacuum-laboratory ambience, procedural SFX, cooldowns,
 * user-gesture unlock, independent gain channels, and safe error handling.
 */
(function (global) {
  'use strict';

  function clampUnit(value, fallback) {
    const num = Number(value);
    if (!Number.isFinite(num)) return fallback;
    return Math.max(0, Math.min(1, num));
  }

  function nowMs() {
    if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
      return performance.now();
    }
    return Date.now();
  }

  class AudioManager {
    constructor(config, options) {
      const cfg = (config && config.AUDIO) || {};
      const opts = options || {};

      this.config = config || null;
      this.contextFactory =
        typeof opts.contextFactory === 'function' ? opts.contextFactory : null;
      this.customContext = opts.audioContext || null;

      this.enabled = cfg.ENABLED !== undefined ? Boolean(cfg.ENABLED) : true;
      this.masterVolume = clampUnit(cfg.DEFAULT_MASTER_VOLUME, 0.75);
      this.musicVolume = clampUnit(cfg.DEFAULT_MUSIC_VOLUME, 0.45);
      this.effectsVolume = clampUnit(cfg.DEFAULT_EFFECTS_VOLUME, 0.8);
      this.ambientVolume = clampUnit(cfg.DEFAULT_AMBIENT_VOLUME, 0.35);
      this.muted = Boolean(cfg.DEFAULT_MUTED);
      this.ambientEnabled =
        cfg.DEFAULT_AMBIENT_ENABLED !== undefined
          ? Boolean(cfg.DEFAULT_AMBIENT_ENABLED)
          : true;

      this.cooldownMs =
        typeof cfg.SFX_COOLDOWN_MS === 'number' && cfg.SFX_COOLDOWN_MS >= 0
          ? cfg.SFX_COOLDOWN_MS
          : 65;
      this.ambientFadeDuration =
        typeof cfg.AMBIENT_FADE_DURATION === 'number' && cfg.AMBIENT_FADE_DURATION >= 0
          ? cfg.AMBIENT_FADE_DURATION
          : 0.45;
      this.transitionDuration =
        typeof cfg.TRANSITION_DURATION === 'number' && cfg.TRANSITION_DURATION >= 0
          ? cfg.TRANSITION_DURATION
          : 0.18;
      this.maxConcurrentSfx =
        typeof cfg.MAX_CONCURRENT_SFX === 'number' && cfg.MAX_CONCURRENT_SFX > 0
          ? cfg.MAX_CONCURRENT_SFX
          : 10;

      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.ambientGain = null;

      this.initialized = false;
      this.unlocked = false;
      this.available = true;
      this.paused = false;
      this.ambientRequested = false;
      this.ambientNodes = null;

      this.activeVoices = 0;
      this.voiceExpiries = [];
      this.lastPlayedAt = new Map();
      this.playCount = 0;
      this.suppressedCount = 0;
      this.lastError = '';
      this.recentEvents = [];

      this.unlockBound = this.handleUserUnlock.bind(this);
      this.unlockAttached = false;
    }

    attachUnlockListeners(target) {
      const host = target || (typeof window !== 'undefined' ? window : null);
      if (!host || typeof host.addEventListener !== 'function' || this.unlockAttached) {
        return false;
      }
      this.unlockHost = host;
      host.addEventListener('pointerdown', this.unlockBound, { passive: true });
      host.addEventListener('keydown', this.unlockBound, { passive: true });
      this.unlockAttached = true;
      return true;
    }

    detachUnlockListeners() {
      if (!this.unlockAttached || !this.unlockHost || typeof this.unlockHost.removeEventListener !== 'function') {
        return;
      }
      this.unlockHost.removeEventListener('pointerdown', this.unlockBound);
      this.unlockHost.removeEventListener('keydown', this.unlockBound);
      this.unlockAttached = false;
      this.unlockHost = null;
    }

    handleUserUnlock() {
      this.unlock();
    }

    ensureContext() {
      if (!this.available) return false;
      if (this.ctx) return true;

      try {
        let context = this.customContext;
        if (!context && this.contextFactory) {
          context = this.contextFactory();
        }
        if (!context) {
          const AudioCtx =
            (typeof global !== 'undefined' && (global.AudioContext || global.webkitAudioContext)) ||
            null;
          if (!AudioCtx) {
            this.available = false;
            return false;
          }
          context = new AudioCtx();
        }

        const masterGain = context.createGain();
        const musicGain = context.createGain();
        const sfxGain = context.createGain();
        const ambientGain = context.createGain();

        musicGain.connect(masterGain);
        sfxGain.connect(masterGain);
        ambientGain.connect(musicGain);
        masterGain.connect(context.destination);

        this.ctx = context;
        this.masterGain = masterGain;
        this.musicGain = musicGain;
        this.sfxGain = sfxGain;
        this.ambientGain = ambientGain;
        this.initialized = true;

        this.syncGains(true);
        return true;
      } catch (err) {
        this.available = false;
        this.initialized = false;
        this.lastError = err && err.message ? err.message : 'AUDIO_INIT_FAILED';
        return false;
      }
    }

    init() {
      return this.ensureContext();
    }

    unlock() {
      if (!this.ensureContext()) {
        return false;
      }
      this.unlocked = true;
      try {
        if (this.ctx.state === 'suspended' && typeof this.ctx.resume === 'function') {
          const res = this.ctx.resume();
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        }
      } catch (err) {
        this.lastError = err && err.message ? err.message : 'AUDIO_RESUME_FAILED';
      }
      if (this.ambientRequested && !this.paused && this.shouldPlayAmbient()) {
        this.startAmbient();
      }
      return true;
    }

    isPlaybackAllowed() {
      return Boolean(this.enabled && !this.muted && this.available);
    }

    shouldPlayAmbient() {
      return Boolean(this.isPlaybackAllowed() && this.ambientEnabled && !this.paused);
    }

    setParam(param, value, fadeSeconds) {
      if (!param || !this.ctx) return;
      const t = typeof this.ctx.currentTime === 'number' ? this.ctx.currentTime : 0;
      const safe = Math.max(0, Number.isFinite(value) ? value : 0);
      try {
        if (fadeSeconds > 0 && typeof param.setTargetAtTime === 'function') {
          param.setTargetAtTime(safe, t, Math.max(0.015, fadeSeconds * 0.3));
        } else {
          param.value = safe;
        }
      } catch (_) {
        param.value = safe;
      }
    }

    syncGains(immediate) {
      if (!this.ctx) return;
      const fade = immediate ? 0 : this.transitionDuration;
      const masterTarget = this.enabled && !this.muted ? this.masterVolume : 0;
      const sfxTarget = this.effectsVolume;
      const musicTarget = this.musicVolume;
      const ambientTarget = this.shouldPlayAmbient() && this.ambientRequested ? this.ambientVolume : 0;

      if (this.masterGain) this.setParam(this.masterGain.gain, masterTarget, fade);
      if (this.sfxGain) this.setParam(this.sfxGain.gain, sfxTarget, fade);
      if (this.musicGain) this.setParam(this.musicGain.gain, musicTarget, fade);
      if (this.ambientGain) {
        this.setParam(
          this.ambientGain.gain,
          ambientTarget,
          immediate ? 0 : this.ambientFadeDuration
        );
      }
    }

    setMasterVolume(volume) {
      this.masterVolume = clampUnit(volume, this.masterVolume);
      this.syncGains(false);
      return this.masterVolume;
    }

    setMusicVolume(volume) {
      this.musicVolume = clampUnit(volume, this.musicVolume);
      this.syncGains(false);
      return this.musicVolume;
    }

    setEffectsVolume(volume) {
      this.effectsVolume = clampUnit(volume, this.effectsVolume);
      this.syncGains(false);
      return this.effectsVolume;
    }

    setAudioEnabled(enabled) {
      this.enabled = Boolean(enabled);
      this.syncGains(false);
      if (!this.enabled) {
        this.stopAmbient();
      } else if (this.ambientRequested && !this.paused && this.unlocked) {
        this.startAmbient();
      }
      return this.enabled;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
      this.syncGains(false);
      if (this.muted) {
        if (this.ambientGain) this.setParam(this.ambientGain.gain, 0, 0.08);
      } else if (this.ambientRequested && !this.paused && this.unlocked && this.ambientEnabled) {
        this.startAmbient();
      }
      return this.muted;
    }

    toggleMute() {
      return this.setMuted(!this.muted);
    }

    setAmbientEnabled(enabled) {
      this.ambientEnabled = Boolean(enabled);
      if (!this.ambientEnabled) {
        this.stopAmbient();
      } else if (this.ambientRequested && !this.paused && this.unlocked && this.isPlaybackAllowed()) {
        this.startAmbient();
      }
      this.syncGains(false);
      return this.ambientEnabled;
    }

    applySettings(settings) {
      if (!settings || typeof settings !== 'object') return;
      if (settings.audioEnabled !== undefined) {
        this.enabled = Boolean(settings.audioEnabled);
      }
      if (settings.muted !== undefined) {
        this.muted = Boolean(settings.muted);
      }
      if (settings.masterVolume !== undefined) {
        this.masterVolume = clampUnit(settings.masterVolume, this.masterVolume);
      }
      if (settings.musicVolume !== undefined) {
        this.musicVolume = clampUnit(settings.musicVolume, this.musicVolume);
      }
      if (settings.effectsVolume !== undefined) {
        this.effectsVolume = clampUnit(settings.effectsVolume, this.effectsVolume);
      }
      if (settings.ambientAudio !== undefined) {
        this.ambientEnabled = Boolean(settings.ambientAudio);
      }

      this.syncGains(false);
      if (!this.shouldPlayAmbient() || !this.ambientRequested) {
        if (!this.ambientEnabled || !this.enabled) {
          this.stopAmbient();
        }
      } else if (this.unlocked) {
        this.startAmbient();
      }
    }

    startAmbient() {
      this.ambientRequested = true;
      if (!this.shouldPlayAmbient() || !this.unlocked) {
        return false;
      }
      if (!this.ensureContext()) {
        return false;
      }
      if (this.ambientNodes) {
        this.syncGains(false);
        return true;
      }

      try {
        const ctx = this.ctx;
        const oscLow = ctx.createOscillator();
        const oscFifth = ctx.createOscillator();
        const subGain = ctx.createGain();
        const fifthGain = ctx.createGain();
        const filter =
          typeof ctx.createBiquadFilter === 'function' ? ctx.createBiquadFilter() : null;

        oscLow.type = 'sine';
        oscLow.frequency.value = 55; // A1 calm lab base hum
        oscFifth.type = 'triangle';
        oscFifth.frequency.value = 82.41; // E2 gentle fifth harmonic

        subGain.gain.value = 0.68;
        fifthGain.gain.value = 0.22;

        if (filter) {
          filter.type = 'lowpass';
          filter.frequency.value = 210;
          oscLow.connect(subGain);
          oscFifth.connect(fifthGain);
          subGain.connect(filter);
          fifthGain.connect(filter);
          filter.connect(this.ambientGain);
        } else {
          oscLow.connect(subGain);
          oscFifth.connect(fifthGain);
          subGain.connect(this.ambientGain);
          fifthGain.connect(this.ambientGain);
        }

        const startT = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
        oscLow.start(startT);
        oscFifth.start(startT);

        this.ambientNodes = { oscLow, oscFifth, subGain, fifthGain, filter };
        this.syncGains(false);
        return true;
      } catch (err) {
        this.lastError = err && err.message ? err.message : 'AMBIENT_START_FAILED';
        this.ambientNodes = null;
        return false;
      }
    }

    stopAmbient() {
      if (!this.ambientNodes) return;
      const nodes = this.ambientNodes;
      this.ambientNodes = null;
      try {
        if (nodes.oscLow && typeof nodes.oscLow.stop === 'function') nodes.oscLow.stop();
        if (nodes.oscFifth && typeof nodes.oscFifth.stop === 'function') nodes.oscFifth.stop();
        if (nodes.oscLow && typeof nodes.oscLow.disconnect === 'function') nodes.oscLow.disconnect();
        if (nodes.oscFifth && typeof nodes.oscFifth.disconnect === 'function') nodes.oscFifth.disconnect();
        if (nodes.filter && typeof nodes.filter.disconnect === 'function') nodes.filter.disconnect();
      } catch (_) {}
      if (this.ambientGain) {
        this.setParam(this.ambientGain.gain, 0, 0.05);
      }
    }

    setPaused(paused) {
      const next = Boolean(paused);
      if (this.paused === next) return;
      this.paused = next;
      this.syncGains(false);
    }

    stopSceneAudio() {
      this.ambientRequested = false;
      this.paused = false;
      this.stopAmbient();
      this.syncGains(false);
    }

    pruneExpiredVoices() {
      const t = nowMs();
      for (let i = this.voiceExpiries.length - 1; i >= 0; i--) {
        if (this.voiceExpiries[i] <= t) {
          this.voiceExpiries.splice(i, 1);
        }
      }
      this.activeVoices = this.voiceExpiries.length;
    }

    recordEvent(type, played) {
      if (played) {
        this.playCount += 1;
      } else {
        this.suppressedCount += 1;
      }
      this.recentEvents.push({
        type,
        played,
        time: nowMs(),
      });
      if (this.recentEvents.length > 24) {
        this.recentEvents.shift();
      }
    }

    canTriggerSfx(type, bypassCooldown) {
      if (!this.isPlaybackAllowed()) return false;
      this.pruneExpiredVoices();
      if (this.activeVoices >= this.maxConcurrentSfx) return false;

      const t = nowMs();
      const cooldown =
        type === 'laser_reflection'
          ? Math.max(this.cooldownMs, 85)
          : (type === 'anode_heating' ? Math.max(this.cooldownMs, 420) : this.cooldownMs);
      if (!bypassCooldown) {
        const last = this.lastPlayedAt.get(type);
        if (typeof last === 'number' && t - last < cooldown) {
          return false;
        }
      }
      this.lastPlayedAt.set(type, t);
      return true;
    }

    scheduleTone(freqStart, freqEnd, durationSec, options) {
      if (!this.ctx || !this.sfxGain) return false;
      const opts = options || {};
      const ctx = this.ctx;
      const baseTime =
        (typeof ctx.currentTime === 'number' ? ctx.currentTime : 0) +
        (opts.delay || 0);
      const gainPeak = Math.max(0.01, Math.min(0.45, opts.gain || 0.14));

      try {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = opts.wave || 'sine';

        if (typeof osc.frequency.setValueAtTime === 'function') {
          osc.frequency.setValueAtTime(freqStart, baseTime);
        } else {
          osc.frequency.value = freqStart;
        }
        if (
          freqEnd !== freqStart &&
          typeof osc.frequency.exponentialRampToValueAtTime === 'function'
        ) {
          osc.frequency.exponentialRampToValueAtTime(
            Math.max(20, freqEnd),
            baseTime + Math.max(0.02, durationSec)
          );
        }

        if (typeof env.gain.setValueAtTime === 'function') {
          env.gain.setValueAtTime(0.0001, baseTime);
          env.gain.linearRampToValueAtTime(gainPeak, baseTime + Math.min(0.018, durationSec * 0.25));
          env.gain.exponentialRampToValueAtTime(0.0001, baseTime + Math.max(0.03, durationSec));
        } else {
          env.gain.value = gainPeak;
        }

        osc.connect(env);
        env.connect(this.sfxGain);

        const expiryMs = nowMs() + (Math.max(0.035, durationSec) + (opts.delay || 0)) * 1000 + 25;
        this.voiceExpiries.push(expiryMs);
        this.activeVoices = this.voiceExpiries.length;
        let cleaned = false;
        const cleanup = () => {
          if (cleaned) return;
          cleaned = true;
          const idx = this.voiceExpiries.indexOf(expiryMs);
          if (idx !== -1) {
            this.voiceExpiries.splice(idx, 1);
          }
          this.activeVoices = this.voiceExpiries.length;
          try {
            if (typeof osc.disconnect === 'function') osc.disconnect();
            if (typeof env.disconnect === 'function') env.disconnect();
          } catch (_) {}
        };
        osc.onended = cleanup;

        osc.start(baseTime);
        if (typeof osc.stop === 'function') {
          osc.stop(baseTime + Math.max(0.035, durationSec + 0.015));
        }
        return true;
      } catch (err) {
        this.lastError = err && err.message ? err.message : 'PLAYBACK_FAILED';
        return false;
      }
    }

    playSound(type, opts) {
      const options = opts || {};
      if (!this.isPlaybackAllowed()) {
        this.recordEvent(type, false);
        return false;
      }
      if (!this.unlocked && !this.customContext && !this.contextFactory) {
        // Wait for permitted browser user interaction before initializing Web Audio
        this.recordEvent(type, false);
        return false;
      }
      if (!this.ensureContext()) {
        this.recordEvent(type, false);
        return false;
      }
      if (!this.canTriggerSfx(type, Boolean(options.bypassCooldown))) {
        this.recordEvent(type, false);
        return false;
      }

      let ok = false;
      switch (type) {
        case 'ui_click':
          ok = this.scheduleTone(760, 980, 0.05, { wave: 'sine', gain: 0.1 });
          break;
        case 'menu_nav':
          ok = this.scheduleTone(520, 720, 0.08, { wave: 'triangle', gain: 0.11 });
          break;
        case 'emitter_select':
          ok =
            this.scheduleTone(440, 660, 0.11, { wave: 'sine', gain: 0.13 }) &&
            this.scheduleTone(880, 990, 0.09, { wave: 'sine', gain: 0.05, delay: 0.03 });
          break;
        case 'emitter_rotate': {
          const pitchShift = typeof options.angleDeg === 'number' ? (options.angleDeg % 360) * 0.45 : 0;
          ok = this.scheduleTone(520 + pitchShift, 640 + pitchShift, 0.065, {
            wave: 'triangle',
            gain: 0.11,
          });
          break;
        }
        case 'bumper_select':
          ok = this.scheduleTone(410, 520, 0.06, { wave: 'triangle', gain: 0.1 });
          break;
        case 'bumper_rotate':
          ok =
            this.scheduleTone(360, 540, 0.075, { wave: 'triangle', gain: 0.12 }) &&
            this.scheduleTone(720, 620, 0.045, { wave: 'sine', gain: 0.05, delay: 0.02 });
          break;
        case 'bumper_invalid':
          ok =
            this.scheduleTone(190, 145, 0.08, { wave: 'triangle', gain: 0.14 }) &&
            this.scheduleTone(165, 120, 0.09, { wave: 'triangle', gain: 0.12, delay: 0.07 });
          break;
        case 'laser_activate':
          ok =
            this.scheduleTone(240, 540, 0.15, { wave: 'sine', gain: 0.12 }) &&
            this.scheduleTone(720, 1080, 0.11, { wave: 'sine', gain: 0.05, delay: 0.04 });
          break;
        case 'laser_disconnect':
          ok = this.scheduleTone(380, 210, 0.11, { wave: 'sine', gain: 0.1 });
          break;
        case 'laser_reflection':
          ok = this.scheduleTone(980, 1340, 0.065, { wave: 'sine', gain: 0.085 });
          break;
        case 'receiver_activate':
          ok =
            this.scheduleTone(523.25, 659.25, 0.18, { wave: 'sine', gain: 0.14 }) &&
            this.scheduleTone(783.99, 1046.5, 0.2, { wave: 'sine', gain: 0.11, delay: 0.07 });
          break;
        case 'anode_heating':
          ok = this.scheduleTone(195, 235, 0.1, { wave: 'sine', gain: 0.05 });
          break;
        case 'anode_warning':
          ok =
            this.scheduleTone(440, 520, 0.09, { wave: 'triangle', gain: 0.12 }) &&
            this.scheduleTone(440, 520, 0.09, { wave: 'triangle', gain: 0.1, delay: 0.1 });
          break;
        case 'anode_critical':
          ok =
            this.scheduleTone(587, 700, 0.08, { wave: 'triangle', gain: 0.13 }) &&
            this.scheduleTone(622, 740, 0.08, { wave: 'triangle', gain: 0.12, delay: 0.09 }) &&
            this.scheduleTone(659, 784, 0.09, { wave: 'triangle', gain: 0.11, delay: 0.18 });
          break;
        case 'level_complete':
          ok =
            this.scheduleTone(523.25, 523.25, 0.14, { wave: 'sine', gain: 0.13 }) &&
            this.scheduleTone(659.25, 659.25, 0.16, { wave: 'sine', gain: 0.12, delay: 0.09 }) &&
            this.scheduleTone(783.99, 783.99, 0.18, { wave: 'sine', gain: 0.12, delay: 0.18 }) &&
            this.scheduleTone(1046.5, 1046.5, 0.28, { wave: 'sine', gain: 0.14, delay: 0.27 });
          break;
        case 'overheat_failure':
          ok =
            this.scheduleTone(320, 82, 0.3, { wave: 'sawtooth', gain: 0.11 }) &&
            this.scheduleTone(160, 58, 0.34, { wave: 'triangle', gain: 0.12, delay: 0.05 });
          break;
        case 'pause':
          ok = this.scheduleTone(480, 320, 0.095, { wave: 'sine', gain: 0.11 });
          break;
        case 'resume':
          ok = this.scheduleTone(320, 480, 0.095, { wave: 'sine', gain: 0.11 });
          break;
        default:
          ok = false;
      }

      this.recordEvent(type, ok);
      return ok;
    }

    getStats() {
      this.pruneExpiredVoices();
      return {
        initialized: this.initialized,
        unlocked: this.unlocked,
        available: this.available,
        enabled: this.enabled,
        muted: this.muted,
        paused: this.paused,
        ambientEnabled: this.ambientEnabled,
        ambientActive: Boolean(this.ambientNodes),
        masterVolume: this.masterVolume,
        musicVolume: this.musicVolume,
        effectsVolume: this.effectsVolume,
        activeVoices: this.activeVoices,
        playCount: this.playCount,
        suppressedCount: this.suppressedCount,
        lastError: this.lastError,
        recentEvents: [...this.recentEvents],
      };
    }

    destroy() {
      this.detachUnlockListeners();
      this.stopAmbient();
      this.lastPlayedAt.clear();
      if (this.ctx && typeof this.ctx.close === 'function') {
        try {
          const res = this.ctx.close();
          if (res && typeof res.catch === 'function') {
            res.catch(() => {});
          }
        } catch (_) {}
      }
      this.ctx = null;
      this.masterGain = null;
      this.musicGain = null;
      this.sfxGain = null;
      this.ambientGain = null;
      this.initialized = false;
      this.unlocked = false;
      this.voiceExpiries.length = 0;
      this.activeVoices = 0;
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { AudioManager };
  }

  if (global) {
    global.LaserViaduct = global.LaserViaduct || {};
    global.LaserViaduct.AudioManager = AudioManager;
  }
})(typeof window !== 'undefined' ? window : globalThis);
