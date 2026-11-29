/* 효과음(WebAudio 합성)과 저장소(localStorage + IndexedDB) */
(function (MR) {
  'use strict';

  // ---------- 효과음 ----------
  const Sound = {
    ctx: null, master: null, enabled: true, volume: 0.6, _lastTick: 0, _ticks: 0,
    unlock() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    },
    setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; },
    tone(freq, dur, type, gain, when, slideTo) {
      if (!this.enabled || !this.ctx) return;
      const t = this.ctx.currentTime + (when || 0);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain || 0.2, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); o.stop(t + dur + 0.02);
    },
    // 충돌음: 너무 자주 나지 않게 제한
    tick(intensity, kind) {
      if (!this.enabled || !this.ctx) return;
      const now = this.ctx.currentTime;
      if (now - this._lastTick > 0.05) { this._lastTick = now; this._ticks = 0; }
      if (this._ticks >= 3) return;
      this._ticks++;
      const k = Math.min(1, intensity / 900);
      if (kind === 'bumper') this.tone(520 + Math.random() * 120, 0.12, 'square', 0.05 + k * 0.05, 0, 900);
      else if (kind === 'rotor') this.tone(180 + Math.random() * 40, 0.06, 'triangle', 0.05 + k * 0.06);
      else this.tone(900 + Math.random() * 700, 0.035, 'sine', 0.025 + k * 0.05);
    },
    count(n) { this.tone(n > 0 ? 660 : 1320, n > 0 ? 0.14 : 0.45, 'square', 0.12); },
    finish(rank) {
      if (rank === 1) { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, 0.22, 'square', 0.1, i * 0.09)); }
      else this.tone(880 + Math.max(0, 6 - rank) * 60, 0.15, 'triangle', 0.08);
    },
    fanfare() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => this.tone(f, 0.25, 'square', 0.09, i * 0.12)); },
    click() { this.tone(1200, 0.03, 'sine', 0.05); },
  };

  // ---------- localStorage (실패해도 동작) ----------
  const LS = {
    get(key, fallback) {
      try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
    },
    set(key, value) {
      try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
    },
  };

  // ---------- IndexedDB: 업로드 이미지 저장 ----------
  const mem = new Map();
  let dbPromise = null;
  function db() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open('marble-race', 1);
        req.onupgradeneeded = () => req.result.createObjectStore('images');
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (e) { resolve(null); }
    });
    return dbPromise;
  }
  const ImageStore = {
    async put(id, value) {
      mem.set(id, value);
      const d = await db();
      if (!d) return;
      try { d.transaction('images', 'readwrite').objectStore('images').put(value, id); } catch (e) { /* 메모리에만 유지 */ }
    },
    async get(id) {
      if (mem.has(id)) return mem.get(id);
      const d = await db();
      if (!d) return null;
      return new Promise((resolve) => {
        try {
          const req = d.transaction('images').objectStore('images').get(id);
          req.onsuccess = () => { if (req.result) mem.set(id, req.result); resolve(req.result || null); };
          req.onerror = () => resolve(null);
        } catch (e) { resolve(null); }
      });
    },
    async remove(id) {
      mem.delete(id);
      const d = await db();
      if (!d) return;
      try { d.transaction('images', 'readwrite').objectStore('images').delete(id); } catch (e) { /* 무시 */ }
    },
    async clear() {
      mem.clear();
      const d = await db();
      if (!d) return;
      try { d.transaction('images', 'readwrite').objectStore('images').clear(); } catch (e) { /* 무시 */ }
    },
  };

  function fmtTime(sec) {
    if (sec == null || !isFinite(sec)) return '--:--.-';
    const m = Math.floor(sec / 60);
    const s = sec - m * 60;
    return String(m).padStart(2, '0') + ':' + s.toFixed(1).padStart(4, '0');
  }

  function escapeHTML(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  MR.Sound = Sound;
  MR.LS = LS;
  MR.ImageStore = ImageStore;
  MR.fmtTime = fmtTime;
  MR.escapeHTML = escapeHTML;
})(globalThis.MR = globalThis.MR || {});
