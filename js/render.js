/* 캔버스 렌더러: 흰 바탕, 검은 장애물, 컬러 아바타 공 */
(function (MR) {
  'use strict';

  const INK = '#111111';
  const PAPER = '#ffffff';
  const OUTSIDE = '#efefec';
  const GRID = '#f1f1ee';
  const MUTE = '#9a9a94';
  const MEDAL = ['#e8b100', '#a7adb4', '#c9793b'];

  class Renderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.dpr = 1;
      this.w = 0; this.h = 0;
      this.inset = { left: 0, right: 0, top: 0, bottom: 0 };
      this.cam = { x: 270, y: 0, zoom: 1 };
      this.particles = [];
      this.rings = [];
      this.resize();
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = this.canvas.clientWidth || window.innerWidth;
      const h = this.canvas.clientHeight || window.innerHeight;
      this.dpr = dpr; this.w = w; this.h = h;
      this.canvas.width = Math.round(w * dpr);
      this.canvas.height = Math.round(h * dpr);
    }

    // 코스 폭이 화면에 맞도록 기본 배율 계산
    baseScale(map) {
      const vw = Math.max(120, this.w - this.inset.left - this.inset.right);
      const vh = Math.max(200, this.h - this.inset.top - this.inset.bottom);
      return Math.min(vw / (map.width + 24), vh / 620);
    }
    scale(map) { return this.baseScale(map) * this.cam.zoom; }

    viewCenterX() { return this.inset.left + (this.w - this.inset.left - this.inset.right) / 2; }
    viewCenterY() { return this.inset.top + (this.h - this.inset.top - this.inset.bottom) / 2; }

    toWorld(map, sx, sy) {
      const s = this.scale(map);
      return { x: (sx - this.viewCenterX()) / s + this.cam.x, y: (sy - this.viewCenterY()) / s + this.cam.y };
    }

    clampCam(map) {
      const s = this.scale(map);
      const halfW = (this.w - this.inset.left - this.inset.right) / 2 / s;
      if (halfW * 2 >= map.width + 24) this.cam.x = map.width / 2;
      else this.cam.x = Math.max(halfW - 12, Math.min(map.width - halfW + 12, this.cam.x));
      const halfH = (this.h - this.inset.top - this.inset.bottom) / 2 / s;
      this.cam.y = Math.max(-900, Math.min(map.floorY + 40 - halfH, this.cam.y));
    }

    // 카메라가 목표를 부드럽게 따라가게
    follow(map, tx, ty, dt, snap) {
      const k = snap ? 1 : 1 - Math.pow(0.0025, dt);
      this.cam.x += (tx - this.cam.x) * k;
      this.cam.y += (ty - this.cam.y) * k;
      this.clampCam(map);
    }

    burst(x, y, n, colors) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, sp = 120 + Math.random() * 420;
        this.particles.push({
          x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 250, life: 1.4 + Math.random() * 0.8,
          rot: Math.random() * 6, vr: (Math.random() - 0.5) * 14, size: 4 + Math.random() * 5,
          color: colors[i % colors.length],
        });
      }
    }
    ring(x, y, r) { this.rings.push({ x, y, r, life: 0.35 }); }

    updateFx(dt) {
      for (const p of this.particles) {
        p.vy += 700 * dt; p.vx *= 0.99; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt;
      }
      this.particles = this.particles.filter(p => p.life > 0);
      for (const r of this.rings) r.life -= dt;
      this.rings = this.rings.filter(r => r.life > 0);
    }

    /* opts: { race, map, timeMs, focus(ball), labels: 'auto'|'all'|'top', fade } */
    draw(opts) {
      const { map } = opts;
      const g = this.ctx;
      const s = this.scale(map);
      const cx = this.viewCenterX(), cy = this.viewCenterY();
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      g.fillStyle = OUTSIDE;
      g.fillRect(0, 0, this.w, this.h);

      // 월드 좌표로 변환
      g.save();
      g.translate(cx, cy);
      g.scale(s, s);
      g.translate(-this.cam.x, -this.cam.y);

      const vy0 = this.cam.y - cy / s - 40;
      const vy1 = this.cam.y + (this.h - cy) / s + 40;
      const vx0 = this.cam.x - cx / s, vx1 = this.cam.x + (this.w - cx) / s;

      // 코스 바탕
      g.fillStyle = PAPER;
      g.fillRect(0, Math.max(vy0, map.top), map.width, Math.min(vy1, map.floorY) - Math.max(vy0, map.top));

      // 옅은 모눈 (속도감)
      g.strokeStyle = GRID;
      g.lineWidth = 1 / s;
      g.beginPath();
      const step = 54;
      for (let y = Math.floor(vy0 / step) * step; y < vy1; y += step) { g.moveTo(0, y); g.lineTo(map.width, y); }
      for (let x = step; x < map.width; x += step) { g.moveTo(x, vy0); g.lineTo(x, vy1); }
      g.stroke();

      // 구간 이름
      g.fillStyle = MUTE;
      g.font = `600 ${11}px "IBM Plex Mono", ui-monospace, monospace`;
      g.textBaseline = 'top';
      map.biomes.forEach((bm, i) => {
        if (bm.y0 > vy1 || bm.y0 + 30 < vy0) return;
        g.fillText(String(i + 1).padStart(2, '0') + ' ' + bm.name, 10, bm.y0 - 34);
      });

      // 결승선
      const fy = map.finishY;
      if (fy > vy0 - 20 && fy < vy1 + 20) {
        const sq = 9;
        for (let i = 0; i * sq < map.width; i++) {
          for (let j = 0; j < 2; j++) {
            g.fillStyle = (i + j) % 2 ? PAPER : INK;
            g.fillRect(i * sq, fy - sq + j * sq, sq, sq);
          }
        }
        g.fillStyle = INK;
        g.font = `${28}px "Black Han Sans", "IBM Plex Sans KR", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'bottom';
        g.fillText('FINISH', map.width / 2, fy - 16);
        g.textAlign = 'left';
      }

      // 선분 장애물
      g.lineCap = 'round';
      g.strokeStyle = INK;
      for (const sg of map.segs) {
        const y0 = Math.min(sg.ay, sg.by), y1 = Math.max(sg.ay, sg.by);
        if (y1 < vy0 || y0 > vy1) continue;
        if (sg.kind === 'gate') {
          if (!sg.active) continue;
          g.lineWidth = 2 * sg.t;
          g.setLineDash([10, 8]);
          g.beginPath(); g.moveTo(sg.ax, sg.ay); g.lineTo(sg.bx, sg.by); g.stroke();
          g.setLineDash([]);
          continue;
        }
        g.lineWidth = 2 * sg.t;
        g.beginPath();
        if (sg.kind === 'wall') { g.moveTo(sg.ax, Math.max(sg.ay, vy0 - 50)); g.lineTo(sg.bx, Math.min(sg.by, vy1 + 50)); }
        else { g.moveTo(sg.ax, sg.ay); g.lineTo(sg.bx, sg.by); }
        g.stroke();
      }

      // 원형 장애물
      for (const c of map.circles) {
        if (c.y + c.r < vy0 || c.y - c.r > vy1) continue;
        if (c.kind === 'bumper') {
          const pulse = 1 + (c.hit || 0) * 0.18;
          if (c.hit) c.hit = Math.max(0, c.hit - 0.06);
          g.fillStyle = INK;
          g.beginPath(); g.arc(c.x, c.y, c.r * pulse, 0, Math.PI * 2); g.fill();
          g.fillStyle = PAPER;
          g.beginPath(); g.arc(c.x, c.y, c.r * pulse * 0.62, 0, Math.PI * 2); g.fill();
          g.fillStyle = INK;
          g.beginPath(); g.arc(c.x, c.y, c.r * pulse * 0.28, 0, Math.PI * 2); g.fill();
        } else if (c.kind === 'hub') {
          // 회전체에서 그림
        } else {
          g.fillStyle = INK;
          g.beginPath(); g.arc(c.x, c.y, c.r, 0, Math.PI * 2); g.fill();
        }
      }

      // 회전 장애물
      for (const ro of map.rotors) {
        if (ro.cy + ro.len < vy0 || ro.cy - ro.len > vy1) continue;
        g.lineWidth = 2 * ro.t;
        g.strokeStyle = INK;
        g.beginPath();
        for (const sg of ro.segs) { g.moveTo(sg.ax, sg.ay); g.lineTo(sg.bx, sg.by); }
        g.stroke();
        g.fillStyle = INK;
        g.beginPath(); g.arc(ro.cx, ro.cy, 8, 0, Math.PI * 2); g.fill();
        g.fillStyle = PAPER;
        g.beginPath(); g.arc(ro.cx, ro.cy, 3, 0, Math.PI * 2); g.fill();
      }

      // 효과
      for (const r of this.rings) {
        g.strokeStyle = `rgba(17,17,17,${r.life / 0.35 * 0.6})`;
        g.lineWidth = 2;
        g.beginPath(); g.arc(r.x, r.y, r.r + (1 - r.life / 0.35) * 18, 0, Math.PI * 2); g.stroke();
      }

      // 공
      const race = opts.race;
      if (race) this._drawBalls(g, race, opts, s, vy0, vy1, vx0, vx1);

      for (const p of this.particles) {
        g.save();
        g.translate(p.x, p.y); g.rotate(p.rot);
        g.globalAlpha = Math.min(1, p.life);
        g.fillStyle = p.color;
        g.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
        g.restore();
      }
      g.restore();
    }

    _drawBalls(g, race, opts, s, vy0, vy1, vx0, vx1) {
      const tms = opts.timeMs || 0;
      const focus = opts.focus;
      const balls = race.balls;
      let labelsAll = opts.labels === 'all';
      if (opts.labels === 'auto' && s * 10 >= 11) {
        // 화면에 공이 적을 때만 모든 이름표 표시 (많으면 상위권+추적 공만)
        let visible = 0;
        for (const b of balls) if (b.y > vy0 && b.y < vy1 && b.x > vx0 && b.x < vx1) visible++;
        labelsAll = visible <= 14;
      }
      const top3 = [];
      const standings = opts.standings || race.standings();
      for (let i = 0; i < Math.min(3, standings.length); i++) top3.push(standings[i]);

      for (const b of balls) {
        if (b.y + b.r < vy0 || b.y - b.r > vy1 || b.x + b.r < vx0 || b.x - b.r > vx1) continue;
        const spr = b.entry && b.entry.sprites ? MR.Avatar.frameAt(b.entry.sprites, tms) : null;
        g.save();
        g.translate(b.x, b.y);
        if (spr) {
          g.save();
          g.rotate(b.entry.sprites.animated ? 0 : b.rot);
          g.drawImage(spr, -b.r, -b.r, b.r * 2, b.r * 2);
          g.restore();
        } else {
          g.fillStyle = '#ccc';
          g.beginPath(); g.arc(0, 0, b.r, 0, Math.PI * 2); g.fill();
        }
        g.lineWidth = b === focus ? 2.6 : 1.4;
        g.strokeStyle = INK;
        g.beginPath(); g.arc(0, 0, b.r, 0, Math.PI * 2); g.stroke();
        g.restore();
      }

      // 이름표
      g.textAlign = 'center';
      g.textBaseline = 'bottom';
      const drawLabel = (b, strong, medal) => {
        if (b.y < vy0 || b.y > vy1) return;
        const name = b.entry ? b.entry.name : '';
        const px = (strong ? 12.5 : 11) / s;
        g.font = `${strong ? 700 : 600} ${px}px "IBM Plex Sans KR", sans-serif`;
        const tw = g.measureText(name).width;
        const padX = 4 / s, h = px * 1.35;
        const y = b.y - b.r - 4 / s;
        g.fillStyle = strong ? INK : 'rgba(255,255,255,0.88)';
        g.fillRect(b.x - tw / 2 - padX, y - h, tw + padX * 2, h);
        if (medal) { g.fillStyle = medal; g.fillRect(b.x - tw / 2 - padX, y - h, 3 / s, h); }
        g.fillStyle = strong ? PAPER : INK;
        g.fillText(name, b.x, y - px * 0.12);
      };
      if (labelsAll) {
        let count = 0;
        for (const b of balls) {
          if (b === focus || top3.includes(b)) continue;
          if (b.y < vy0 || b.y > vy1 || b.x < vx0 || b.x > vx1) continue;
          if (++count > 80) break;
          drawLabel(b, false, null);
        }
      }
      top3.forEach((b, i) => { if (b !== focus) drawLabel(b, false, MEDAL[i]); });
      if (focus) drawLabel(focus, true, null);
      g.textAlign = 'left';
    }
  }

  /* 맵 전체를 작은 캔버스에 그리기 (미니맵/미리보기 공용) */
  function drawMapThumb(map, width, opts) {
    opts = opts || {};
    const pad = opts.pad || 0;
    const startY = opts.startY != null ? opts.startY : -40;
    const endY = map.floorY;
    const s = (width - pad * 2) / map.width;
    const height = Math.ceil((endY - startY) * s) + pad * 2;
    const dpr = opts.dpr || 1;
    const c = document.createElement('canvas');
    c.width = Math.round(width * dpr); c.height = Math.round(height * dpr);
    const g = c.getContext('2d');
    g.scale(dpr, dpr);
    g.fillStyle = PAPER; g.fillRect(0, 0, width, height);
    g.translate(pad, pad);
    g.scale(s, s);
    g.translate(0, -startY);
    g.strokeStyle = INK; g.fillStyle = INK; g.lineCap = 'round';
    const minW = (opts.minLine || 1) / s;
    for (const sg of map.segs) {
      if (sg.kind === 'gate') continue;
      g.lineWidth = Math.max(2 * sg.t, minW);
      g.beginPath(); g.moveTo(sg.ax, Math.max(sg.ay, startY)); g.lineTo(sg.bx, sg.by); g.stroke();
    }
    for (const c2 of map.circles) {
      g.beginPath(); g.arc(c2.x, c2.y, Math.max(c2.r, minW), 0, Math.PI * 2); g.fill();
    }
    for (const ro of map.rotors) {
      g.lineWidth = Math.max(2 * ro.t, minW);
      g.beginPath();
      for (let i = 0; i < ro.arms; i++) {
        const a = (ro.mode === 'swing' ? ro.base : ro.angle) + (i * Math.PI * 2) / ro.arms;
        g.moveTo(ro.cx, ro.cy); g.lineTo(ro.cx + Math.cos(a) * ro.len, ro.cy + Math.sin(a) * ro.len);
      }
      g.stroke();
      if (ro.mode === 'spin') {
        g.lineWidth = minW * 0.8; g.setLineDash([4 / s, 4 / s]);
        g.beginPath(); g.arc(ro.cx, ro.cy, ro.len, 0, Math.PI * 2); g.stroke(); g.setLineDash([]);
      }
    }
    // 결승선
    const sq = Math.max(6, 3 / s);
    for (let i = 0; i * sq < map.width; i++) {
      g.fillStyle = i % 2 ? PAPER : INK;
      g.fillRect(i * sq, map.finishY - sq, sq, sq);
    }
    return { canvas: c, scale: s, startY, width, height, pad };
  }

  MR.Renderer = Renderer;
  MR.drawMapThumb = drawMapThumb;
  MR.MEDAL = MEDAL;
})(globalThis.MR = globalThis.MR || {});
