/* 간단한 2D 구슬 물리 엔진
 * - 공: 원
 * - 정적 장애물: 선분 캡슐, 원(핀/범퍼)
 * - 움직이는 장애물: 회전 막대(풍차), 진자
 * 고정 시간 간격(1/240초)으로 계산해서 결과가 안정적이다.
 */
(function (MR) {
  'use strict';

  const GRAVITY = 980;
  const MAX_V = 1050;
  const FRICTION = 0.004;   // 접촉 시 접선 속도 감쇠
  const AIR = 0.04;         // 공기 저항
  const BALL_E = 0.28;      // 공끼리 반발
  const BUMPER_KICK = 330;  // 범퍼가 튕겨 내는 최소 속도
  const BIN_H = 64;

  class World {
    constructor(map) {
      this.map = map;
      this.W = map.width;
      this.R = map.ballR;
      this.time = 0;
      this.balls = [];
      this.sorted = [];
      this.onHit = null; // (kind, ball, impact, obj) => void
      this.iterations = 2;
      this._buildBins();
    }

    _buildBins() {
      const m = this.map;
      this.binTop = m.top - 200;
      this.binCount = Math.ceil((m.floorY + 400 - this.binTop) / BIN_H) + 1;
      this.bins = new Array(this.binCount);
      for (let i = 0; i < this.binCount; i++) this.bins[i] = [];
      const pad = this.R + 2;
      const add = (obj, y0, y1) => {
        const i0 = Math.max(0, Math.floor((y0 - pad - this.binTop) / BIN_H));
        const i1 = Math.min(this.binCount - 1, Math.floor((y1 + pad - this.binTop) / BIN_H));
        for (let i = i0; i <= i1; i++) this.bins[i].push(obj);
      };
      for (const s of m.segs) add(s, Math.min(s.ay, s.by) - s.t, Math.max(s.ay, s.by) + s.t);
      for (const c of m.circles) add(c, c.y - c.r, c.y + c.r);
    }

    addBall(x, y, data) {
      const b = {
        x, y, vx: 0, vy: 0, r: this.R, rot: Math.random() * Math.PI * 2, spin: 0,
        contact: false, data: data || null,
      };
      this.balls.push(b);
      this.sorted.push(b);
      return b;
    }

    _updateRotors() {
      const t = this.time;
      for (const ro of this.map.rotors) {
        let ang, w;
        if (ro.mode === 'swing') {
          const ph = ro.freq * t + ro.phase;
          ang = ro.base + ro.amp * Math.sin(ph);
          w = ro.amp * ro.freq * Math.cos(ph);
        } else {
          ang = ro.angle + ro.omega * t;
          w = ro.omega;
        }
        ro.curAngle = ang;
        ro.curOmega = w;
        if (ro.segs.length !== ro.arms) {
          ro.segs = [];
          for (let i = 0; i < ro.arms; i++) ro.segs.push({ ax: ro.cx, ay: ro.cy, bx: 0, by: 0 });
        }
        for (let i = 0; i < ro.arms; i++) {
          const a = ang + (i * Math.PI * 2) / ro.arms;
          const s = ro.segs[i];
          s.bx = ro.cx + Math.cos(a) * ro.len;
          s.by = ro.cy + Math.sin(a) * ro.len;
        }
      }
    }

    step(dt) {
      this.time += dt;
      this._updateRotors();
      const balls = this.balls;
      const drag = 1 - AIR * dt;

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.frozen) continue;
        b.vy += GRAVITY * dt;
        b.vx *= drag; b.vy *= drag;
        const sp2 = b.vx * b.vx + b.vy * b.vy;
        if (sp2 > MAX_V * MAX_V) {
          const k = MAX_V / Math.sqrt(sp2);
          b.vx *= k; b.vy *= k;
        }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.contact = false;
      }

      for (let it = 0; it < this.iterations; it++) {
        this._ballBall();
        this._ballStatic(it === 0);
      }

      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        // 안전장치: 벽 밖으로 못 나가게
        if (b.x < b.r + 3) { b.x = b.r + 3; if (b.vx < 0) b.vx = -b.vx * 0.3; }
        if (b.x > this.W - b.r - 3) { b.x = this.W - b.r - 3; if (b.vx > 0) b.vx = -b.vx * 0.3; }
        if (b.contact) b.spin = b.vx / b.r;
        b.rot += b.spin * dt;
      }
    }

    _ballBall() {
      const arr = this.sorted;
      // 거의 정렬된 상태라 삽입 정렬이 빠르다
      for (let i = 1; i < arr.length; i++) {
        const v = arr[i];
        let j = i - 1;
        while (j >= 0 && arr[j].y > v.y) { arr[j + 1] = arr[j]; j--; }
        arr[j + 1] = v;
      }
      const n = arr.length;
      for (let i = 0; i < n; i++) {
        const a = arr[i];
        for (let j = i + 1; j < n; j++) {
          const b = arr[j];
          const dy = b.y - a.y;
          const minD = a.r + b.r;
          if (dy >= minD) break;
          const dx = b.x - a.x;
          if (dx >= minD || dx <= -minD) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 >= minD * minD) continue;
          let d = Math.sqrt(d2), nx, ny;
          if (d < 1e-6) { nx = Math.random() - 0.5; ny = 0.5; d = 0; const l = Math.hypot(nx, ny); nx /= l; ny /= l; }
          else { nx = dx / d; ny = dy / d; }
          const pen = (minD - d) * 0.5;
          a.x -= nx * pen; a.y -= ny * pen;
          b.x += nx * pen; b.y += ny * pen;
          const rvn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
          if (rvn < 0) {
            const jimp = -(1 + BALL_E) * rvn * 0.5;
            a.vx -= jimp * nx; a.vy -= jimp * ny;
            b.vx += jimp * nx; b.vy += jimp * ny;
            if (this.onHit && rvn < -260) this.onHit('ball', a, -rvn, b);
          }
          a.contact = b.contact = true;
        }
      }
    }

    _ballStatic(report) {
      const balls = this.balls;
      const rotors = this.map.rotors;
      for (let i = 0; i < balls.length; i++) {
        const b = balls[i];
        if (b.frozen) continue;
        const bi = Math.floor((b.y - this.binTop) / BIN_H);
        if (bi >= 0 && bi < this.binCount) {
          const list = this.bins[bi];
          for (let k = 0; k < list.length; k++) {
            const o = list[k];
            if (o.type === 'seg') {
              if (!o.active) continue;
              const imp = this._collideSeg(b, o.ax, o.ay, o.bx, o.by, o.t, o.e, null);
              if (imp > 0 && report && this.onHit && imp > 220) this.onHit(o.kind, b, imp, o);
            } else {
              this._collideCircle(b, o, report);
            }
          }
        }
        for (let k = 0; k < rotors.length; k++) {
          const ro = rotors[k];
          const dx = b.x - ro.cx, dy = b.y - ro.cy;
          const lim = ro.len + ro.t + b.r;
          if (dx * dx + dy * dy > lim * lim) continue;
          for (let s = 0; s < ro.segs.length; s++) {
            const sg = ro.segs[s];
            const imp = this._collideSeg(b, sg.ax, sg.ay, sg.bx, sg.by, ro.t, 0.35, ro);
            if (imp > 0 && report && this.onHit && imp > 220) this.onHit('rotor', b, imp, ro);
          }
        }
      }
    }

    // 선분 캡슐과 충돌. 충돌 시 접근 속도(>0) 반환
    _collideSeg(b, ax, ay, bx, by, t, e, rotor) {
      const dx = bx - ax, dy = by - ay;
      const l2 = dx * dx + dy * dy;
      let tt = l2 > 0 ? ((b.x - ax) * dx + (b.y - ay) * dy) / l2 : 0;
      tt = tt < 0 ? 0 : tt > 1 ? 1 : tt;
      const cx = ax + dx * tt, cy = ay + dy * tt;
      let nx = b.x - cx, ny = b.y - cy;
      const minD = b.r + t;
      const d2 = nx * nx + ny * ny;
      if (d2 >= minD * minD) return 0;
      let d = Math.sqrt(d2);
      if (d < 1e-6) { nx = 0; ny = -1; d = 0; } else { nx /= d; ny /= d; }
      const pen = minD - d;
      b.x += nx * pen; b.y += ny * pen;
      b.contact = true;
      let svx = 0, svy = 0;
      if (rotor) {
        svx = -rotor.curOmega * (cy - rotor.cy);
        svy = rotor.curOmega * (cx - rotor.cx);
      }
      let rvx = b.vx - svx, rvy = b.vy - svy;
      const vn = rvx * nx + rvy * ny;
      if (vn >= 0) return 0;
      rvx -= (1 + e) * vn * nx;
      rvy -= (1 + e) * vn * ny;
      const tx = -ny, ty = nx;
      const vt = rvx * tx + rvy * ty;
      rvx -= vt * FRICTION * tx;
      rvy -= vt * FRICTION * ty;
      b.vx = rvx + svx; b.vy = rvy + svy;
      return -vn;
    }

    _collideCircle(b, c, report) {
      const dx = b.x - c.x, dy = b.y - c.y;
      const minD = b.r + c.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= minD * minD) return;
      let d = Math.sqrt(d2), nx, ny;
      if (d < 1e-6) { nx = 0; ny = -1; d = 0; } else { nx = dx / d; ny = dy / d; }
      const pen = minD - d;
      b.x += nx * pen; b.y += ny * pen;
      b.contact = true;
      const vn = b.vx * nx + b.vy * ny;
      if (vn >= 0) return;
      b.vx -= (1 + c.e) * vn * nx;
      b.vy -= (1 + c.e) * vn * ny;
      if (c.kind === 'bumper') {
        const out = b.vx * nx + b.vy * ny;
        if (out < BUMPER_KICK) { b.vx += (BUMPER_KICK - out) * nx; b.vy += (BUMPER_KICK - out) * ny; }
        c.hit = 1;
        if (report && this.onHit) this.onHit('bumper', b, Math.max(-vn, 300), c);
      } else {
        const tx = -ny, ty = nx;
        const vt = b.vx * tx + b.vy * ty;
        b.vx -= vt * FRICTION * tx; b.vy -= vt * FRICTION * ty;
        if (report && this.onHit && -vn > 220) this.onHit(c.kind, b, -vn, c);
      }
    }
  }

  MR.World = World;
  MR.Physics = { GRAVITY, MAX_V };
})(globalThis.MR = globalThis.MR || {});
