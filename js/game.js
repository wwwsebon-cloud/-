/* 게임 컨트롤러: 메인 루프, 카메라, 실시간 순위표, 미니맵, 카운트다운, 슬로모션, 타이틀 데모 */
(function (MR) {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const SPEEDS = [1, 2, 4, 0.5];
  const ROW_H = 40;

  const Game = {
    renderer: null,
    mode: 'idle',          // 'attract' | 'race' | 'idle'
    race: null,
    map: null,
    entries: null,
    config: null,
    settings: null,
    speedIdx: 0,
    camMode: 'leader',     // 'leader' | 'last' | 'ball' | 'free'
    focus: null,
    countdown: 0,
    lastCount: null,
    paused: false,
    slowmo: 1,
    slowHold: 0,
    timeMs: 0,
    onEnd: null,
    _endTimer: 0,
    _lastTs: 0,
    _boardT: 0,
    _miniT: 0,
    _rows: new Map(),
    _mini: null,
    _boardOpen: false,

    init(settings) {
      this.settings = settings;
      this.renderer = new MR.Renderer($('view'));
      window.addEventListener('resize', () => { this.renderer.resize(); this._layout(); this._buildMinimap(); });
      this._bindInput();
      this._bindHud();
      requestAnimationFrame((ts) => this._loop(ts));
    },

    _layout() {
      const r = this.renderer;
      const wide = window.innerWidth > 900;
      if (this.mode === 'race') {
        r.inset = { left: wide ? 256 : 0, right: wide ? 76 : 0, top: 0, bottom: 0 };
      } else if (this.mode === 'attract') {
        r.inset = { left: wide ? window.innerWidth * 0.45 : 0, right: 0, top: 0, bottom: 0 };
      } else {
        r.inset = { left: 0, right: 0, top: 0, bottom: 0 };
      }
    },

    // ---------- 타이틀 데모 경기 ----------
    async startAttract() {
      this.mode = 'attract';
      this._layout();
      const seed = MR.randomSeed();
      const map = MR.MapGen.generate(seed, { length: 'short' });
      const entries = [];
      for (let i = 0; i < 26; i++) {
        const av = { type: 'gen', seed: MR.Avatar.randomAvatarSeed() };
        entries.push({ id: 'demo' + i, name: MR.Avatar.randomName(), sprites: await MR.Avatar.buildSprites(av) });
      }
      if (this.mode !== 'attract') return;
      this.map = map;
      this.race = new MR.Race(map, entries, { mode: 'race', pace: 0.7 });
      this.race.world.onHit = null;
      this.camMode = 'leader';
      this.focus = null;
      this.paused = false;
      this.slowmo = 1;
      this.countdown = 1.2;
      this.renderer.particles = [];
      this.renderer.cam = { x: map.width / 2, y: -60, zoom: 1 };
      this.attractSeed = seed;
      if (this.onAttract) this.onAttract(seed);
    },

    stopAll() {
      this.mode = 'idle';
      this.race = null;
      this._layout();
    },

    // ---------- 실제 경기 ----------
    startRace(map, entries, config) {
      this.mode = 'race';
      this.map = map;
      this.entries = entries;
      this.config = config;
      this.race = new MR.Race(map, entries, { mode: config.mode, winners: config.winners, pace: 0.7 });
      this.race.world.onHit = (kind, ball, imp, obj) => this._onHit(kind, ball, imp, obj);
      this.camMode = 'leader';
      this.focus = null;
      this.paused = false;
      this.slowmo = 1;
      this.slowHold = 0;
      this.countdown = 3.999;
      this.lastCount = null;
      this._endTimer = 0;
      this._boardOpen = false;
      this.speedIdx = SPEEDS.indexOf(this.settings.speed);
      if (this.speedIdx < 0) this.speedIdx = 0;
      this.renderer.particles = [];
      this.renderer.rings = [];
      this._layout();
      const hopperMid = (this.race.hopperTop + 0) / 2;
      this.renderer.cam = { x: map.width / 2, y: hopperMid + 120, zoom: window.innerWidth < 640 ? 1.3 : 1 };
      this._order = null;
      this.renderer.clampCam(map);
      this._buildBoard();
      this._buildMinimap();
      this._updateHud(true);
      $('hud-result').hidden = true;
      $('countdown').textContent = '';
    },

    _onHit(kind, ball, imp, obj) {
      if (kind === 'bumper') this.renderer.ring(obj.x, obj.y, obj.r);
      if (!this.settings.sound) return;
      const r = this.renderer, s = r.scale(this.map);
      const sy = (ball.y - r.cam.y) * s + r.viewCenterY();
      if (sy < -50 || sy > r.h + 50) return;
      MR.Sound.tick(imp, kind);
    },

    // ---------- 루프 ----------
    _loop(ts) {
      requestAnimationFrame((t) => this._loop(t));
      const dtReal = Math.min(0.05, (ts - (this._lastTs || ts)) / 1000);
      this._lastTs = ts;
      if (this.mode === 'idle' || !this.race) return;
      if (document.getElementById('screen-setup').classList.contains('active')) return;
      this.timeMs += dtReal * 1000;
      if (this.mode === 'attract') this._tickAttract(dtReal);
      else this._tickRace(dtReal);
      this.renderer.updateFx(dtReal * (this.mode === 'race' ? this.slowmo : 1));
      const standings = this.race.standings();
      this.renderer.draw({
        map: this.map, race: this.race, timeMs: this.timeMs,
        focus: this.mode === 'race' ? this._focusBall() : null,
        labels: this.mode === 'attract' ? 'top' : this.settings.labels,
        standings,
      });
    },

    _tickAttract(dt) {
      const race = this.race;
      if (race.state === 'ready') {
        race.advance(dt);
        this.countdown -= dt;
        if (this.countdown <= 0) race.start();
      } else {
        race.advance(dt * 1.15);
      }
      const lead = race.leader();
      if (lead) this.renderer.follow(this.map, lead.x, lead.y + 90, dt);
      for (const e of race.events) {
        if (e.type === 'finish' && e.rank === 1) this.renderer.burst(e.ball.x, e.ball.y, 50, ['#111', '#e8b100', '#999']);
      }
      race.events.length = 0;
      if (race.state === 'done' || race.elapsed > 70 || (race.finishCount > 6 && race.elapsed > 30)) {
        this.startAttract();
      }
    },

    _tickRace(dt) {
      const race = this.race;
      if (this.paused) { this._updateHud(false); return; }

      // 카운트다운
      if (race.state === 'ready') {
        race.advance(dt);
        this.countdown -= dt;
        const n = Math.ceil(this.countdown);
        if (n !== this.lastCount) {
          this.lastCount = n;
          const el = $('countdown');
          el.classList.remove('pop'); void el.offsetWidth;
          if (n > 0 && n <= 3) { el.textContent = String(n); el.classList.add('pop'); if (this.settings.sound) MR.Sound.count(n); }
          else if (n <= 0) { el.textContent = 'GO!'; el.classList.add('pop'); if (this.settings.sound) MR.Sound.count(0); }
        }
        if (this.countdown <= 0) race.start();
        const hopperMid = this.race.hopperTop / 2;
        this.renderer.follow(this.map, this.map.width / 2, hopperMid + 130, dt);
        this._updateHud(false);
        return;
      }

      // 결승 직전 슬로모션
      let targetSlow = 1;
      if (this.settings.slowmo && race.state === 'running') {
        if (race.mode === 'race' && race.finishCount === 0) {
          const lead = race.leader();
          if (lead && this.map.finishY - lead.y < 170 && lead.vy > 0) targetSlow = 0.3;
        } else if (race.mode === 'last') {
          const remain = race.balls.length - race.finishCount;
          if (remain === race.winners + 1) {
            const lead = race.leader();
            if (lead && this.map.finishY - lead.y < 150) targetSlow = 0.3;
          }
        }
      }
      if (this.slowHold > 0) { this.slowHold -= dt; targetSlow = Math.min(targetSlow, 0.35); }
      this.slowmo += (targetSlow - this.slowmo) * Math.min(1, dt * 6);

      const speed = SPEEDS[this.speedIdx] * this.slowmo;
      race.advance(dt * speed, 60);

      this._handleEvents();
      this._updateCamera(dt);
      this._updateHud(false);

      if (race.state === 'done') {
        this._endTimer += dt;
        if (this._endTimer > 1.4 && this.onEnd) {
          const cb = this.onEnd;
          this._endTimer = -1e9;
          cb(race);
        }
      }
    },

    _handleEvents() {
      const race = this.race;
      const many = race.balls.length > 24;
      for (const e of race.events) {
        if (e.type === 'finish') {
          const b = e.ball;
          if (e.rank === 1) {
            this.renderer.burst(b.x, b.y, 90, ['#111111', '#e8b100', '#a7adb4', '#c9793b', '#ffffff']);
            this.slowHold = race.mode === 'race' ? 0.6 : 0;
          }
          if (this.settings.sound) MR.Sound.finish(e.rank);
          const show = !many || e.rank <= Math.max(3, race.winners) || race.mode === 'last';
          if (show && (!many || e.rank <= 5)) {
            MR.UI.toast(`${e.rank}위  ${b.entry.name}  ${MR.fmtTime(e.time)}`, b.entry.sprites.thumb);
          }
          if (race.mode === 'race' && e.rank === race.winners && race.balls.length > race.winners) {
            $('hud-result').hidden = false;
          }
        } else if (e.type === 'nudge') {
          this.renderer.ring(e.ball.x, e.ball.y, e.ball.r);
        } else if (e.type === 'end') {
          if (this.settings.sound) MR.Sound.fanfare();
          if (race.mode === 'last') {
            const remain = race.balls.filter(b => !b.finished);
            if (remain.length) MR.UI.toast(`당첨: ${remain.map(b => b.entry.name).join(', ')}`, remain[0].entry.sprites.thumb);
          }
        }
      }
      race.events.length = 0;
    },

    _focusBall() {
      const race = this.race;
      if (!race) return null;
      if (this.camMode === 'ball' && this.focus) return this.focus;
      if (this.camMode === 'leader') return race.leader() || race.standings()[0];
      if (this.camMode === 'last') return race.last() || race.standings()[race.balls.length - 1];
      return this.focus;
    },

    _updateCamera(dt) {
      if (this.camMode === 'free') return;
      const b = this._focusBall();
      if (!b) return;
      const look = Math.max(-40, Math.min(140, b.vy * 0.15));
      this.renderer.follow(this.map, b.x, b.y + 60 + look, dt);
    },

    // ---------- HUD ----------
    _bindHud() {
      $('hud-speed').addEventListener('click', () => {
        this.speedIdx = (this.speedIdx + 1) % SPEEDS.length;
        this.settings.speed = SPEEDS[this.speedIdx];
        MR.UI.saveSettings();
        this._updateHud(true);
      });
      $('hud-cam').addEventListener('click', () => {
        const order = ['leader', 'last'];
        const i = order.indexOf(this.camMode);
        this.camMode = order[(i + 1) % order.length];
        this.focus = null;
        this.renderer.cam.zoom = Math.max(1, this.renderer.cam.zoom);
        this._updateHud(true);
      });
      $('hud-sound').addEventListener('click', () => {
        this.settings.sound = !this.settings.sound;
        MR.Sound.enabled = this.settings.sound;
        MR.Sound.unlock();
        MR.UI.saveSettings();
        this._updateHud(true);
      });
      $('hud-result').addEventListener('click', () => {
        if (!this.race) return;
        this.race.forceEnd();
        this._endTimer = 2;
      });
      $('hud-exit').addEventListener('click', () => MR.UI.confirmExit());
      $('zoom-in').addEventListener('click', () => this._zoom(1.25));
      $('zoom-out').addEventListener('click', () => this._zoom(0.8));
      $('board-more').addEventListener('click', () => {
        this._boardOpen = !this._boardOpen;
        this._applyBoardMode();
      });
      $('minimap').addEventListener('pointerdown', (ev) => {
        if (!this._mini || !this.map) return;
        const rect = ev.currentTarget.getBoundingClientRect();
        const y = (ev.clientY - rect.top - this._mini.oy) / this._mini.s + this._mini.startY;
        this.camMode = 'free';
        this.renderer.cam.y = y;
        this.renderer.clampCam(this.map);
        this._updateHud(true);
      });
      document.addEventListener('keydown', (ev) => {
        if (this.mode !== 'race' || !$('screen-race').classList.contains('active')) return;
        if (ev.target && /INPUT|TEXTAREA/.test(ev.target.tagName)) return;
        if (ev.code === 'Space' || ev.key === 'p') { ev.preventDefault(); this.togglePause(); }
        else if (ev.key === '+' || ev.key === '=') this._zoom(1.25);
        else if (ev.key === '-') this._zoom(0.8);
        else if (ev.key === 'f') { this.camMode = 'leader'; this._updateHud(true); }
      });
    },

    togglePause() {
      if (!this.race || this.race.state === 'done') return;
      this.paused = !this.paused;
      const el = $('countdown');
      el.classList.remove('pop');
      el.style.fontSize = this.paused ? 'clamp(40px, 10vw, 80px)' : '';
      el.textContent = this.paused ? '일시정지' : '';
    },

    _zoom(k) {
      const c = this.renderer.cam;
      c.zoom = Math.max(0.45, Math.min(3.2, c.zoom * k));
      if (this.map) this.renderer.clampCam(this.map);
    },

    _applyBoardMode() {
      const small = window.innerWidth <= 640;
      const board = $('board');
      board.classList.toggle('compact', small && !this._boardOpen);
      $('board-more').textContent = this._boardOpen ? '접기' : '전체 순위';
    },

    _buildBoard() {
      const list = $('board-list');
      list.innerHTML = '';
      const inner = document.createElement('div');
      inner.className = 'board-inner';
      inner.style.height = this.race.balls.length * ROW_H + 'px';
      this._rows = new Map();
      for (const b of this.race.balls) {
        const row = document.createElement('div');
        row.className = 'brow';
        row.innerHTML = `<span class="rk"></span><img alt=""><span class="nm"></span><span class="st"></span><span class="medal"></span>`;
        row.querySelector('img').src = b.entry.sprites.thumb;
        row.querySelector('.nm').textContent = b.entry.name;
        row.addEventListener('click', () => {
          this.camMode = 'ball';
          this.focus = b;
          this._updateHud(true);
        });
        inner.appendChild(row);
        this._rows.set(b, { el: row, rk: row.querySelector('.rk'), st: row.querySelector('.st'), md: row.querySelector('.medal'), last: '' });
      }
      list.appendChild(inner);
      this._applyBoardMode();
    },

    _updateHud(force) {
      const race = this.race;
      if (!race || this.mode !== 'race') return;
      $('hud-timer').textContent = MR.fmtTime(race.elapsed);
      const now = performance.now();
      if (!force && now - this._boardT < 260) { this._drawMinimap(now); return; }
      this._boardT = now;

      const total = race.balls.length;
      const remain = total - race.finishCount;
      $('hud-sub').textContent = race.mode === 'race'
        ? `레이스 · 완주 ${race.finishCount}/${total}`
        : `꼴찌 뽑기 · 남은 공 ${remain}`;
      $('hud-speed').textContent = SPEEDS[this.speedIdx] + '×';
      $('hud-cam').textContent = { leader: '선두', last: '꼴찌', ball: '선택', free: '자유' }[this.camMode];
      $('hud-sound').textContent = this.settings.sound ? '소리 켬' : '소리 끔';

      const st = this._stableOrder(race);
      const focus = this._focusBall();
      st.forEach((b, i) => {
        const r = this._rows.get(b);
        if (!r) return;
        const status = b.finished ? MR.fmtTime(b.finishTime) : Math.round(b.progress * 100) + '%';
        const key = i + '|' + status + '|' + (b === focus);
        if (r.last === key) return;
        r.last = key;
        r.el.style.transform = `translateY(${i * ROW_H}px)`;
        r.rk.textContent = i + 1;
        r.st.textContent = status;
        r.el.classList.toggle('done', b.finished);
        r.el.classList.toggle('focus', b === focus);
        r.md.style.background = i < 3 ? MR.MEDAL[i] : 'transparent';
      });

      const ft = $('follow-tag');
      if (focus && race.state !== 'ready') {
        const place = st.indexOf(focus) + 1;
        const label = { leader: '선두', last: '꼴찌', ball: '추적', free: '추적' }[this.camMode];
        ft.textContent = this.camMode === 'free' ? '자유 시점 · 순위표에서 공을 누르면 따라가요' : `${label} · ${focus.entry.name} · ${place}위`;
      } else ft.textContent = '';
      this._drawMinimap(now, true);
    },

    /* 순위표 순서: 이전 순서를 유지하다가 확실히 앞섰을 때만 자리를 바꿔 깜빡임을 줄인다 */
    _stableOrder(race) {
      const prev = this._order && this._order.length === race.balls.length ? this._order.slice() : race.standings();
      const ahead = (a, b) => {
        if (a.finished || b.finished) {
          if (a.finished && b.finished) return a.rank < b.rank;
          return a.finished;
        }
        return a.y > b.y + 12;
      };
      for (let i = 1; i < prev.length; i++) {
        let j = i;
        while (j > 0 && ahead(prev[j], prev[j - 1])) {
          const t = prev[j]; prev[j] = prev[j - 1]; prev[j - 1] = t; j--;
        }
      }
      this._order = prev;
      return prev;
    },

    // ---------- 미니맵 ----------
    _buildMinimap() {
      const el = $('minimap');
      if (!this.map || this.mode !== 'race') return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      el.width = Math.round(w * dpr); el.height = Math.round(h * dpr);
      const startY = -300;
      const totalH = this.map.floorY - startY;
      const s = Math.min((w - 6) / this.map.width, (h - 6) / totalH);
      const thumb = MR.drawMapThumb(this.map, this.map.width * s, { startY, dpr, minLine: 0.8 });
      this._mini = { el, dpr, w, h, s, startY, thumb, ox: (w - this.map.width * s) / 2, oy: (h - totalH * s) / 2 };
    },

    _drawMinimap(now, force) {
      const m = this._mini;
      if (!m || !this.race) return;
      if (!force && now - this._miniT < 60) return;
      this._miniT = now;
      const g = m.el.getContext('2d');
      g.setTransform(m.dpr, 0, 0, m.dpr, 0, 0);
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, m.w, m.h);
      g.drawImage(m.thumb.canvas, m.ox, m.oy, m.thumb.width, m.thumb.height);
      // 현재 화면 영역
      const r = this.renderer, s = r.scale(this.map);
      const top = r.cam.y - r.viewCenterY() / s, bottom = r.cam.y + (r.h - r.viewCenterY()) / s;
      const y0 = m.oy + (top - m.startY) * m.s, y1 = m.oy + (bottom - m.startY) * m.s;
      g.fillStyle = 'rgba(17,17,17,0.12)';
      g.fillRect(0, y0, m.w, y1 - y0);
      g.strokeStyle = '#111'; g.lineWidth = 1;
      g.strokeRect(0.5, y0, m.w - 1, y1 - y0);
      const focus = this._focusBall();
      for (const b of this.race.balls) {
        const x = m.ox + b.x * m.s, y = m.oy + (b.y - m.startY) * m.s;
        g.fillStyle = b.finished ? '#9a9a94' : '#111111';
        g.fillRect(x - 1.5, y - 1.5, 3, 3);
      }
      if (focus) {
        const x = m.ox + focus.x * m.s, y = m.oy + (focus.y - m.startY) * m.s;
        g.fillStyle = '#e8b100'; g.strokeStyle = '#111';
        g.beginPath(); g.arc(x, y, 4, 0, Math.PI * 2); g.fill(); g.stroke();
      }
    },

    // ---------- 입력: 드래그/휠/핀치/탭 ----------
    _bindInput() {
      const cv = $('view');
      const pointers = new Map();
      let drag = null, pinch = null;
      cv.addEventListener('pointerdown', (e) => {
        if (this.mode !== 'race') return;
        cv.setPointerCapture(e.pointerId);
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 1) drag = { x: e.clientX, y: e.clientY, cx: this.renderer.cam.x, cy: this.renderer.cam.y, moved: false };
        else if (pointers.size === 2) {
          const [a, b] = [...pointers.values()];
          pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: this.renderer.cam.zoom };
          drag = null;
        }
      });
      cv.addEventListener('pointermove', (e) => {
        if (!pointers.has(e.pointerId) || !this.map) return;
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pinch && pointers.size === 2) {
          const [a, b] = [...pointers.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          this.renderer.cam.zoom = Math.max(0.45, Math.min(3.2, pinch.z * d / pinch.d));
          this.renderer.clampCam(this.map);
        } else if (drag) {
          const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
          if (!drag.moved && Math.hypot(dx, dy) > 6) { drag.moved = true; this.camMode = 'free'; this._updateHud(true); }
          if (drag.moved) {
            const s = this.renderer.scale(this.map);
            this.renderer.cam.x = drag.cx - dx / s;
            this.renderer.cam.y = drag.cy - dy / s;
            this.renderer.clampCam(this.map);
          }
        }
      });
      const up = (e) => {
        if (!pointers.has(e.pointerId)) return;
        pointers.delete(e.pointerId);
        if (drag && !drag.moved && this.race && this.map) {
          // 탭: 가까운 공을 따라가기
          const w = this.renderer.toWorld(this.map, e.clientX, e.clientY);
          let best = null, bd = 30;
          for (const b of this.race.balls) {
            const d = Math.hypot(b.x - w.x, b.y - w.y);
            if (d < bd) { bd = d; best = b; }
          }
          if (best) { this.camMode = 'ball'; this.focus = best; this._updateHud(true); }
        }
        if (pointers.size < 2) pinch = null;
        if (pointers.size === 0) drag = null;
      };
      cv.addEventListener('pointerup', up);
      cv.addEventListener('pointercancel', up);
      cv.addEventListener('wheel', (e) => {
        if (this.mode !== 'race' || !this.map) return;
        e.preventDefault();
        // Ctrl/Shift + 휠(트랙패드 핀치 포함) = 확대·축소, 그냥 휠 = 위아래 둘러보기
        if (e.shiftKey || e.ctrlKey) { this._zoom(e.deltaY < 0 ? 1.1 : 0.9); return; }
        this.camMode = 'free';
        this.renderer.cam.y += e.deltaY / this.renderer.scale(this.map);
        this.renderer.clampCam(this.map);
        this._updateHud(true);
      }, { passive: false });
    },
  };

  MR.Game = Game;
})(globalThis.MR = globalThis.MR || {});
