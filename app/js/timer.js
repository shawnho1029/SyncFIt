/**
 * Rest & Standalone Timer Engine
 * - Timestamp-based countdown (drift-free)
 * - Screen Wake Lock API while running or ringing
 * - Continuous looping alarm chime + vibration on finish until user taps Square Stop (■)
 *   (Note: In browser/PWA, Web Audio plays via Android's Media volume stream)
 */

function getNativeAlarm() {
  try {
    if (window.Capacitor?.isNativePlatform?.()) {
      return window.Capacitor.Plugins?.RestAlarm || null;
    }
  } catch {
    // Ignore when not running inside Capacitor
  }
  return null;
}

export class TimerEngine {
  constructor(onTick, onAlarmStart, onAlarmStop = null) {
    this.onTick = onTick;
    this.onAlarmStart = onAlarmStart;
    this.onAlarmStop = onAlarmStop;
    this.totalSec = 60;
    this.remainingSec = 60;
    this.status = 'idle'; // 'idle' | 'running' | 'paused' | 'ringing'
    this.endTimeMs = null;
    this.label = '計時';
    this.contextText = '';
    this._tickInterval = null;
    this._alarmInterval = null;
    this._ringingSyncInterval = null;
    this._nativeStopListenerBound = false;
    this._wakeLock = null;
    this._audioCtx = null;
    this._soundEnabled = true;
    this._vibrateEnabled = true;
    this._webTone = 'classic';
  }

  setAlarmOptions(enableSound, enableVibrate) {
    this._soundEnabled = enableSound;
    this._vibrateEnabled = enableVibrate;
  }

  setWebTone(tone) {
    this._webTone = ['classic', 'bell', 'pulse', 'soft'].includes(tone) ? tone : 'classic';
  }

  previewWebTone(tone) {
    this._playSingleAlarmBurst(tone || this._webTone, true);
  }

  bindNativeListeners() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm || this._nativeStopListenerBound) return;
    this._nativeStopListenerBound = true;
    if (typeof nativeAlarm.addListener === 'function') {
      nativeAlarm.addListener('alarmStopped', () => this._handleNativeStopped());
    }
  }

  _handleNativeStopped() {
    if (this.status !== 'ringing' && this.status !== 'running') return;
    const wasRinging = this.status === 'ringing';
    this._stopLoop();
    this._stopAlarmLoop();
    this._stopRingingSyncPoll();
    this._releaseWakeLock();
    this.status = 'idle';
    this.endTimeMs = null;
    this.onTick(this.getSnapshot());
    if (wasRinging && this.onAlarmStop) this.onAlarmStop();
  }

  _startRingingSyncPoll() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm) return;
    this._stopRingingSyncPoll();
    this._ringingSyncInterval = setInterval(() => {
      if (this.status !== 'ringing') {
        this._stopRingingSyncPoll();
        return;
      }
      nativeAlarm
        .getState()
        .then((st) => {
          if (st && !st.isRinging && this.status === 'ringing') {
            this._handleNativeStopped();
          }
        })
        .catch(() => {});
    }, 1000);
  }

  _stopRingingSyncPoll() {
    if (this._ringingSyncInterval) {
      clearInterval(this._ringingSyncInterval);
      this._ringingSyncInterval = null;
    }
  }

  requestNativePermission() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm) return Promise.resolve();
    return nativeAlarm.requestPermissions().catch(() => {});
  }

  async syncFromNative() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm) return;
    try {
      const st = await nativeAlarm.getState();
      if (!st) return;
      if (st.isRinging) {
        this._stopLoop();
        this._stopAlarmLoop();
        this.status = 'ringing';
        this.remainingSec = 0;
        this.endTimeMs = null;
        if (st.label) this.label = st.label;
        if (typeof st.contextText === 'string') this.contextText = st.contextText;
        this._startRingingSyncPoll();
        this.onTick(this.getSnapshot());
      } else if (st.isScheduled && Number(st.endTimeMs) > Date.now()) {
        this._stopRingingSyncPoll();
        this.endTimeMs = Number(st.endTimeMs);
        this.remainingSec = Math.max(1, Math.ceil((this.endTimeMs - Date.now()) / 1000));
        this.totalSec = Math.max(this.totalSec, this.remainingSec);
        this.status = 'running';
        if (st.label) this.label = st.label;
        if (typeof st.contextText === 'string') this.contextText = st.contextText;
        this._loop();
        this.onTick(this.getSnapshot());
      } else if (!st.isRinging && !st.isScheduled && (this.status === 'running' || this.status === 'ringing')) {
        this._handleNativeStopped();
      }
    } catch {
      // Ignore bridge errors
    }
  }

  _scheduleNative() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm || !this.endTimeMs) return;
    nativeAlarm
      .schedule({
        endTimeMs: this.endTimeMs,
        label: this.label,
        contextText: this.contextText,
        enableSound: this._soundEnabled,
        enableVibrate: this._vibrateEnabled,
      })
      .catch(() => {});
  }

  _cancelNative() {
    const nativeAlarm = getNativeAlarm();
    if (!nativeAlarm) return;
    nativeAlarm.cancel().catch(() => {});
  }

  _ensureAudio() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !this._audioCtx) {
        this._audioCtx = new AC();
      }
      if (this._audioCtx && this._audioCtx.state === 'suspended') {
        this._audioCtx.resume();
      }
    } catch {
      // Ignore audio errors
    }
  }

  async _acquireWakeLock() {
    try {
      if ('wakeLock' in navigator && !this._wakeLock) {
        this._wakeLock = await navigator.wakeLock.request('screen');
        this._wakeLock.addEventListener('release', () => {
          this._wakeLock = null;
        });
      }
    } catch {
      // Ignore
    }
  }

  _releaseWakeLock() {
    try {
      if (this._wakeLock) {
        this._wakeLock.release();
        this._wakeLock = null;
      }
    } catch {
      // Ignore
    }
  }

  _playSingleAlarmBurst(overrideTone = null, forceSound = false) {
    if (!forceSound && this._vibrateEnabled && navigator.vibrate) {
      navigator.vibrate([300, 120, 300]);
    }
    if (!forceSound && !this._soundEnabled) return;
    try {
      this._ensureAudio();
      if (!this._audioCtx) return;
      const now = this._audioCtx.currentTime;
      const tone = overrideTone || this._webTone || 'classic';

      const patterns = {
        classic: { type: 'triangle', notes: [880, 1046.5, 880, 1046.5], step: 0.16, dur: 0.14, gain: 0.32 },
        bell: { type: 'sine', notes: [659.25, 987.77, 1318.5], step: 0.22, dur: 0.42, gain: 0.28 },
        pulse: { type: 'square', notes: [1174.66, 1174.66, 1567.98], step: 0.15, dur: 0.11, gain: 0.16 },
        soft: { type: 'sine', notes: [523.25, 659.25, 783.99], step: 0.2, dur: 0.28, gain: 0.25 },
      };
      const cfg = patterns[tone] || patterns.classic;

      cfg.notes.forEach((freq, idx) => {
        const start = now + idx * cfg.step;
        const osc = this._audioCtx.createOscillator();
        const gain = this._audioCtx.createGain();
        osc.type = cfg.type;
        osc.frequency.setValueAtTime(freq, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(cfg.gain, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + cfg.dur);
        osc.connect(gain);
        gain.connect(this._audioCtx.destination);
        osc.start(start);
        osc.stop(start + cfg.dur + 0.02);
      });
    } catch {
      // Ignore
    }
  }

  _startAlarmLoop() {
    this._stopAlarmLoop();
    this._playSingleAlarmBurst();
    this._alarmInterval = setInterval(() => {
      if (this.status !== 'ringing') {
        this._stopAlarmLoop();
        return;
      }
      this._playSingleAlarmBurst();
    }, 1150);
  }

  _stopAlarmLoop() {
    if (this._alarmInterval) {
      clearInterval(this._alarmInterval);
      this._alarmInterval = null;
    }
    if (navigator.vibrate) {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
  }

  start(seconds, label = '計時', contextText = '') {
    this._stopAlarmLoop();
    this._stopRingingSyncPoll();
    const sec = Math.max(1, Math.round(Number(seconds) || 60));
    this._ensureAudio();
    this.totalSec = sec;
    this.remainingSec = sec;
    this.label = label;
    this.contextText = contextText;
    this.status = 'running';
    this.endTimeMs = Date.now() + sec * 1000;
    this._acquireWakeLock();
    this._scheduleNative();
    this._loop();
    this.onTick(this.getSnapshot());
  }

  pause() {
    if (this.status !== 'running') return;
    this.remainingSec = Math.max(0, Math.ceil((this.endTimeMs - Date.now()) / 1000));
    this.status = 'paused';
    this.endTimeMs = null;
    this._stopLoop();
    this._cancelNative();
    this._releaseWakeLock();
    this.onTick(this.getSnapshot());
  }

  resume() {
    if (this.status !== 'paused' || this.remainingSec <= 0) return;
    this._ensureAudio();
    this.status = 'running';
    this.endTimeMs = Date.now() + this.remainingSec * 1000;
    this._acquireWakeLock();
    this._scheduleNative();
    this._loop();
    this.onTick(this.getSnapshot());
  }

  adjust(deltaSec) {
    if (this.status === 'idle' || this.status === 'ringing') return;
    if (this.status === 'running') {
      const nextRemaining = Math.max(1, Math.ceil((this.endTimeMs - Date.now()) / 1000) + deltaSec);
      this.endTimeMs = Date.now() + nextRemaining * 1000;
      this.remainingSec = nextRemaining;
      this.totalSec = Math.max(this.totalSec, nextRemaining);
      this._scheduleNative();
    } else if (this.status === 'paused') {
      this.remainingSec = Math.max(1, this.remainingSec + deltaSec);
      this.totalSec = Math.max(this.totalSec, this.remainingSec);
    }
    this.onTick(this.getSnapshot());
  }

  stop() {
    this._stopLoop();
    this._stopAlarmLoop();
    this._stopRingingSyncPoll();
    this._cancelNative();
    this._releaseWakeLock();
    this.status = 'idle';
    this.endTimeMs = null;
    this.onTick(this.getSnapshot());
  }

  _stopLoop() {
    if (this._tickInterval) {
      clearInterval(this._tickInterval);
      this._tickInterval = null;
    }
  }

  _loop() {
    this._stopLoop();
    this._tickInterval = setInterval(() => {
      if (this.status !== 'running' || !this.endTimeMs) return;
      const msLeft = this.endTimeMs - Date.now();
      if (msLeft <= 0) {
        const expiredEndTimeMs = this.endTimeMs;
        this.remainingSec = 0;
        this.status = 'ringing';
        this.endTimeMs = null;
        this._stopLoop();
        const nativeAlarm = getNativeAlarm();
        if (nativeAlarm) {
          nativeAlarm
            .triggerNow({
              endTimeMs: expiredEndTimeMs,
              label: this.label,
              contextText: this.contextText,
              enableSound: this._soundEnabled,
              enableVibrate: this._vibrateEnabled,
            })
            .then((res) => {
              if (this.status !== 'ringing') return;
              if (res?.alreadyDismissed) {
                this._handleNativeStopped();
                return;
              }
              this._startRingingSyncPoll();
              const snap = this.getSnapshot();
              this.onTick(snap);
              if (this.onAlarmStart) this.onAlarmStart(snap);
            })
            .catch(() => {
              if (this.status !== 'ringing') return;
              this._startRingingSyncPoll();
              const snap = this.getSnapshot();
              this.onTick(snap);
              if (this.onAlarmStart) this.onAlarmStart(snap);
            });
        } else {
          this._startAlarmLoop();
          const snap = this.getSnapshot();
          this.onTick(snap);
          if (this.onAlarmStart) this.onAlarmStart(snap);
        }
      } else {
        this.remainingSec = Math.ceil(msLeft / 1000);
        this.onTick(this.getSnapshot());
      }
    }, 200);
  }

  getSnapshot() {
    const progress = this.totalSec > 0 ? Math.max(0, Math.min(1, this.remainingSec / this.totalSec)) : 0;
    return {
      status: this.status,
      totalSec: this.totalSec,
      remainingSec: this.remainingSec,
      progress,
      label: this.label,
      contextText: this.contextText,
    };
  }
}

export function formatHMS(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const hh = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function formatShortMS(totalSec) {
  const s = Math.max(0, Math.round(Number(totalSec) || 0));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${mm}:${String(ss).padStart(2, '0')}`;
}
