/* 시드 기반 절차적 맵 생성기
 * 같은 시드 + 같은 길이 → 언제나 같은 코스.
 * 코스는 여러 "지형(바이옴)" 구간을 위에서 아래로 이어 붙여 만든다.
 * 모든 장애물 사이 간격은 공 지름보다 넉넉하게 유지해서 공이 영영 끼는 자리가 생기지 않게 한다.
 */
(function (MR) {
  'use strict';

  const W = 540;        // 코스 폭 (월드 단위)
  const R = 10;         // 공 반지름
  const T = 3;          // 선(벽/장애물) 반두께
  const GAP = 3.2 * R;  // 장애물 사이 최소 간격
  const DEG = Math.PI / 180;

  const BIOMES = {
    zigzag:   { name: '지그재그 계곡', w: 10 },
    pegs:     { name: '핀볼 숲',       w: 10 },
    funnel:   { name: '깔때기 협곡',   w: 8 },
    spinners: { name: '풍차 평원',     w: 9 },
    wipers:   { name: '시계추 회랑',   w: 6 },
    bumpers:  { name: '범퍼 동굴',     w: 7 },
    splitter: { name: '갈림길',        w: 6 },
    chaos:    { name: '부서진 다리',   w: 8 },
    bowl:     { name: '둥근 깔때기',   w: 7 },
    gate:     { name: '회전문',        w: 5 },
  };

  const LENGTHS = { short: 7, normal: 11, long: 16 };

  // ---------- 기하 유틸 ----------
  function distPointSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const cx = ax + dx * t, cy = ay + dy * t;
    return Math.hypot(px - cx, py - cy);
  }
  function segsIntersect(a, b) {
    function orient(px, py, qx, qy, rx, ry) { return (qx - px) * (ry - py) - (qy - py) * (rx - px); }
    const d1 = orient(a.ax, a.ay, a.bx, a.by, b.ax, b.ay);
    const d2 = orient(a.ax, a.ay, a.bx, a.by, b.bx, b.by);
    const d3 = orient(b.ax, b.ay, b.bx, b.by, a.ax, a.ay);
    const d4 = orient(b.ax, b.ay, b.bx, b.by, a.bx, a.by);
    return (d1 * d2 < 0) && (d3 * d4 < 0);
  }
  // 두 도형(선분 캡슐 / 원) 표면 사이 거리
  function shapeGap(s1, s2) {
    if (s1.type === 'seg' && s2.type === 'seg') {
      if (segsIntersect(s1, s2)) return -1;
      const d = Math.min(
        distPointSeg(s1.ax, s1.ay, s2.ax, s2.ay, s2.bx, s2.by),
        distPointSeg(s1.bx, s1.by, s2.ax, s2.ay, s2.bx, s2.by),
        distPointSeg(s2.ax, s2.ay, s1.ax, s1.ay, s1.bx, s1.by),
        distPointSeg(s2.bx, s2.by, s1.ax, s1.ay, s1.bx, s1.by));
      return d - s1.t - s2.t;
    }
    if (s1.type === 'circle' && s2.type === 'circle') {
      return Math.hypot(s1.x - s2.x, s1.y - s2.y) - s1.r - s2.r;
    }
    const c = s1.type === 'circle' ? s1 : s2;
    const s = s1.type === 'circle' ? s2 : s1;
    return distPointSeg(c.x, c.y, s.ax, s.ay, s.bx, s.by) - c.r - s.t;
  }
  function shapeYRange(s) {
    if (s.type === 'seg') return [Math.min(s.ay, s.by) - s.t, Math.max(s.ay, s.by) + s.t];
    return [s.y - s.r, s.y + s.r];
  }

  // ---------- 맵 빌더 ----------
  class Builder {
    constructor() {
      this.segs = [];
      this.circles = [];
      this.rotors = [];
      this.shapes = []; // 간격 검사용 (벽 제외)
      this.queues = []; // 공이 줄 서서 기다리는 구역 (끼임 구출 제외)
    }
    // 새 도형이 기존 도형과 gap 이상 떨어져 있는지
    fits(shape, gap) {
      const [y0, y1] = shapeYRange(shape);
      for (const o of this.shapes) {
        const [o0, o1] = shapeYRange(o);
        if (o1 < y0 - gap - 4 || o0 > y1 + gap + 4) continue;
        if (shapeGap(shape, o) < gap) return false;
      }
      return true;
    }
    // 선분 끝점들이 벽과 충분히 떨어져 있는지 (벽에 붙은 끝점은 attached로 표시)
    wallOk(shape, gap) {
      if (shape.type === 'circle') return shape.x - shape.r - T >= gap && W - shape.x - shape.r - T >= gap;
      const pts = [[shape.ax, shape.attachA], [shape.bx, shape.attachB]];
      for (const [x, attached] of pts) {
        if (attached) continue;
        if (x - shape.t - T < gap || W - x - shape.t - T < gap) return false;
      }
      return true;
    }
    seg(ax, ay, bx, by, opts) {
      opts = opts || {};
      const s = {
        type: 'seg', ax, ay, bx, by, t: opts.t || T,
        e: opts.e != null ? opts.e : 0.32, kind: opts.kind || 'ramp',
        attachA: !!opts.attachA, attachB: !!opts.attachB, active: true,
      };
      this.segs.push(s);
      if (!opts.noShape) this.shapes.push(s);
      return s;
    }
    circle(x, y, r, opts) {
      opts = opts || {};
      const c = { type: 'circle', x, y, r, e: opts.e != null ? opts.e : 0.45, kind: opts.kind || 'peg', hit: 0 };
      this.circles.push(c);
      this.shapes.push(c);
      return c;
    }
    rotor(cx, cy, len, opts) {
      const ro = {
        cx, cy, len, arms: opts.arms || 2, t: opts.t || 4,
        mode: opts.mode || 'spin', omega: opts.omega || 2, angle: opts.angle || 0,
        base: opts.base || 0, amp: opts.amp || 0, freq: opts.freq || 0, phase: opts.phase || 0,
        wheel: !!opts.wheel, segs: [],
      };
      this.rotors.push(ro);
      // 회전 반경 전체를 차지하는 원으로 간격 검사
      this.shapes.push({ type: 'circle', x: cx, y: cy, r: len + ro.t });
      // 중심 축
      this.circles.push({ type: 'circle', x: cx, y: cy, r: 6, e: 0.3, kind: 'hub', hit: 0 });
      return ro;
    }
  }

  // ---------- 지형 생성기들 ----------
  const gen = {};

  gen.zigzag = function (b, rng, y0) {
    const n = rng.int(2, 4);
    const a = rng.range(14, 22) * DEG;
    const L = W * rng.range(0.6, 0.74);
    let side = rng.sign();
    let y = y0, endY = y0;
    for (let i = 0; i < n; i++) {
      const drop = L * Math.tan(a);
      if (side < 0) b.seg(0, y, L, y + drop, { attachA: true });
      else b.seg(W, y, W - L, y + drop, { attachA: true });
      endY = y + drop;
      const spacing = Math.max(rng.range(90, 125), (2 * L - W) * Math.tan(a) + 4.2 * R + 2 * T);
      y += spacing;
      side = -side;
    }
    return endY + 55;
  };

  gen.pegs = function (b, rng, y0) {
    const rows = rng.int(6, 10);
    const dx = rng.range(50, 62);
    const dy = dx * rng.range(0.8, 1.0);
    const pegR = rng.range(3.5, 6);
    const bumpy = rng.chance(0.35);
    let lastY = y0;
    for (let r = 0; r < rows; r++) {
      const y = y0 + 16 + r * dy;
      const offset = (r % 2) * dx / 2 + rng.range(-3, 3);
      const startX = ((W % dx) / 2) + offset;
      for (let x = startX; x < W; x += dx) {
        const g = Math.min(x, W - x) - pegR - T;
        if (g < 2.7 * R) continue;
        if (rng.chance(0.08)) continue;
        if (bumpy && rng.chance(0.07)) {
          const c = { type: 'circle', x, y, r: 11 };
          if (b.fits(c, GAP) && b.wallOk(c, GAP)) { b.circle(x, y, 11, { kind: 'bumper', e: 0.9 }); continue; }
        }
        b.circle(x, y, pegR, { kind: 'peg', e: 0.45 });
      }
      lastY = y;
    }
    return lastY + 55;
  };

  function funnelAt(b, rng, y0, cxHint) {
    const gap = rng.range(5.5 * R, 8 * R);
    let cx = cxHint != null ? cxHint : rng.range(W * 0.25, W * 0.75);
    cx = Math.max(gap / 2 + 4 * R, Math.min(W - gap / 2 - 4 * R, cx));
    const ang = rng.range(24, 33) * DEG;
    const leftLen = cx - gap / 2, rightLen = W - cx - gap / 2;
    const hL = leftLen * Math.tan(ang), hR = rightLen * Math.tan(ang);
    const yb = y0 + Math.max(hL, hR);
    b.seg(0, yb - hL, cx - gap / 2, yb, { attachA: true });
    b.seg(W, yb - hR, cx + gap / 2, yb, { attachA: true });
    let end = yb + 45;
    if (rng.chance(0.55)) {
      const bx = cx + rng.range(-8, 8), by = yb + 58, br = rng.range(10, 14);
      b.circle(bx, by, br, { kind: 'bumper', e: 0.9 });
      end = by + br + 50;
    }
    return end;
  }

  gen.funnel = function (b, rng, y0) {
    const k = rng.int(1, 2);
    let y = y0;
    for (let i = 0; i < k; i++) y = funnelAt(b, rng, y) + 10;
    return y;
  };

  function rotorRows(b, rng, y0, mode) {
    const rows = rng.int(2, 3);
    let y = y0;
    for (let row = 0; row < rows; row++) {
      const k = mode === 'swing' ? rng.int(1, 3) : rng.int(1, 3);
      const spacing = W / k;
      const maxLen = spacing / 2 - 2.9 * R - T - 4;
      const len = Math.min(maxLen, mode === 'swing' ? rng.range(70, 110) : rng.range(55, 88));
      const cy = mode === 'swing' ? y + 10 : y + len + 10;
      let placedBottom = cy + len;
      for (let i = 0; i < k; i++) {
        let cx = spacing * (i + 0.5);
        const slack = spacing / 2 - len - 2.9 * R - T - 2;
        if (slack > 0) cx += rng.range(-slack, slack) * 0.6;
        if (mode === 'swing') {
          b.rotor(cx, cy, len, {
            arms: 1, mode: 'swing', t: 4.5,
            base: Math.PI / 2, amp: rng.range(45, 70) * DEG,
            freq: rng.range(1.4, 2.6), phase: rng.range(0, Math.PI * 2),
          });
        } else {
          b.rotor(cx, cy, len, {
            arms: rng.pick([2, 2, 3, 4]), mode: 'spin', t: 4,
            omega: rng.range(1.3, 3.2) * rng.sign(), angle: rng.range(0, Math.PI),
          });
        }
      }
      y = placedBottom + 2 * R + 30;
    }
    return y + 20;
  }

  gen.spinners = function (b, rng, y0) { return rotorRows(b, rng, y0, 'spin'); };
  gen.wipers = function (b, rng, y0) {
    // 진자 위쪽으로 공을 가운데로 모아 주는 짧은 가이드
    let y = y0;
    if (rng.chance(0.5)) {
      const gl = W * rng.range(0.18, 0.26), a = rng.range(22, 30) * DEG;
      b.seg(0, y, gl, y + gl * Math.tan(a), { attachA: true });
      b.seg(W, y, W - gl, y + gl * Math.tan(a), { attachA: true });
      y += gl * Math.tan(a) + 45;
    }
    return rotorRows(b, rng, y, 'swing');
  };

  gen.bumpers = function (b, rng, y0) {
    const h = rng.range(300, 420);
    const m = rng.int(7, 11);
    let placed = 0, bottom = y0;
    for (let tries = 0; tries < 300 && placed < m; tries++) {
      const r = rng.range(14, 24);
      const x = rng.range(r + T + 3.4 * R, W - r - T - 3.4 * R);
      const y = rng.range(y0 + r, y0 + h - r);
      const c = { type: 'circle', x, y, r };
      if (!b.fits(c, 3.4 * R)) continue;
      b.circle(x, y, r, { kind: 'bumper', e: 0.95 });
      placed++;
      bottom = Math.max(bottom, y + r);
    }
    return bottom + 50;
  };

  gen.splitter = function (b, rng, y0) {
    const cx = rng.range(W * 0.42, W * 0.58);
    let w = rng.range(0.2 * W, 0.3 * W);
    w = Math.min(w, cx - 4.4 * R, W - cx - 4.4 * R);
    const ang = rng.range(22, 34) * DEG;
    const h = w * Math.tan(ang);
    b.seg(cx, y0, cx - w, y0 + h);
    b.seg(cx, y0, cx + w, y0 + h);
    let y = y0 + h + 40;
    // 양쪽 통로에 핀 몇 개
    if (rng.chance(0.5)) {
      for (const side of [-1, 1]) {
        const px = side < 0 ? (cx - w) / 2 : (cx + w + W) / 2;
        const c = { type: 'circle', x: px, y: y0 + h * 0.6, r: 5 };
        if (b.fits(c, GAP) && b.wallOk(c, GAP)) b.circle(c.x, c.y, 5);
      }
    }
    if (rng.chance(0.7)) y = funnelAt(b, rng, y + 10, W / 2 + rng.range(-60, 60));
    return y;
  };

  gen.chaos = function (b, rng, y0) {
    const h = rng.range(360, 500);
    const count = rng.int(9, 14);
    let placed = 0, bottom = y0;
    for (let tries = 0; tries < 400 && placed < count; tries++) {
      const len = rng.range(50, 100);
      const ang = rng.range(16, 34) * DEG * rng.sign();
      const cx = rng.range(0, W), cy = rng.range(y0 + 20, y0 + h - 20);
      const hx = Math.cos(ang) * len / 2, hy = Math.sin(ang) * len / 2;
      const s = { type: 'seg', ax: cx - hx, ay: cy - hy, bx: cx + hx, by: cy + hy, t: T };
      if (!b.wallOk(s, GAP)) continue;
      if (!b.fits(s, GAP)) continue;
      b.seg(s.ax, s.ay, s.bx, s.by);
      placed++;
      bottom = Math.max(bottom, s.ay, s.by);
    }
    // 조각 사이에 핀 몇 개 뿌리기
    const pegs = rng.int(3, 8);
    for (let i = 0, tries = 0; i < pegs && tries < 100; tries++) {
      const c = { type: 'circle', x: rng.range(40, W - 40), y: rng.range(y0, y0 + h), r: 5 };
      if (b.fits(c, GAP) && b.wallOk(c, GAP)) { b.circle(c.x, c.y, 5); i++; }
    }
    return bottom + 55;
  };

  /* 회전문: 깔때기로 모은 공을, 일정한 속도로 도는 바퀴가 한 칸에 하나씩 실어
   * 아래쪽 한 줄 통로로 내려보낸다. 바퀴 아래쪽은 둥근 덮개로 감싸서 공이 통로로만 나간다. */
  gen.gate = function (b, rng, y0) {
    const N = rng.pick([6, 7, 8]);                        // 칸 수
    const t = 4;
    const L = (R + t) / Math.sin(Math.PI / N) + R * 0.45; // 칸 하나에 공 하나만 들어가는 날개 길이
    const rr = L + t + T + 5;                             // 덮개 반지름 (날개 끝과 5 간격)
    const cw = 2 * R + 4 + 2 * T;                         // 통로 폭: 공 한 개
    const cx = rng.range(W * 0.3, W * 0.7);
    const alpha = rng.range(26, 32) * DEG;                // 입구 반각 (위쪽 기준)
    const thOut = Math.asin((cw / 2) / rr);               // 출구 반각 (아래쪽 기준)
    const ang = rng.range(24, 30) * DEG;
    const plx = cx - rr * Math.sin(alpha), prx = cx + rr * Math.sin(alpha);
    const hL = plx * Math.tan(ang), hR = (W - prx) * Math.tan(ang);
    const lipY = y0 + Math.max(hL, hR);
    const cy = lipY + rr * Math.cos(alpha);
    // 깔때기
    b.seg(0, lipY - hL, plx, lipY, { attachA: true });
    b.seg(W, lipY - hR, prx, lipY, { attachA: true });
    // 바퀴 덮개 (입구 아래부터 출구까지 원호)
    const n = 10;
    for (const side of [-1, 1]) {
      let px = cx + side * rr * Math.sin(alpha), py = cy - rr * Math.cos(alpha);
      for (let i = 1; i <= n; i++) {
        const ph = alpha + (Math.PI - thOut - alpha) * (i / n);
        const x = cx + side * rr * Math.sin(ph), y = cy - rr * Math.cos(ph);
        b.seg(px, py, x, y, { kind: 'housing', e: 0.2 });
        px = x; py = y;
      }
    }
    // 한 줄 통로
    const outY = cy + rr * Math.cos(thOut);
    const chuteLen = rng.range(60, 110);
    b.seg(cx - cw / 2, outY, cx - cw / 2, outY + chuteLen, { kind: 'chute' });
    b.seg(cx + cw / 2, outY, cx + cw / 2, outY + chuteLen, { kind: 'chute' });
    b.rotor(cx, cy, L, {
      arms: N, mode: 'spin', t, wheel: true,
      omega: rng.range(2.0, 2.6) * rng.sign(), angle: rng.range(0, Math.PI),
    });
    b.queues.push({
      x0: 0, x1: W, y0: y0 - 30, y1: cy,
      shake: { x0: plx - 30, x1: prx + 30, y0: lipY - 45, y1: lipY + 6 },
    });
    return outY + chuteLen + 60;
  };

  /* 둥근 깔때기: 원호 모양 그릇. 공이 양쪽을 오가다 가운데 구멍으로 빠진다 */
  gen.bowl = function (b, rng, y0) {
    const gap = rng.range(5 * R, 6.5 * R);
    const cx = rng.range(W * 0.4, W * 0.6);
    const Rb = Math.max(cx, W - cx) * rng.range(1.0, 1.12);
    const thG = Math.asin(Math.min(0.99, (gap / 2 + T) / Rb));
    const thL = Math.asin(Math.min(1, cx / Rb));
    const thR = Math.asin(Math.min(1, (W - cx) / Rb));
    const yc = y0 - Rb * Math.cos(Math.max(thL, thR));
    const n = 16;
    for (const side of [-1, 1]) {
      const thW = side < 0 ? thL : thR;
      let px = cx + side * Rb * Math.sin(thW), py = yc + Rb * Math.cos(thW);
      for (let i = 1; i <= n; i++) {
        const th = thW + (thG - thW) * (i / n);
        const x = cx + side * Rb * Math.sin(th), y = yc + Rb * Math.cos(th);
        b.seg(px, py, x, y, { attachA: i === 1, e: 0.25 });
        px = x; py = y;
      }
    }
    const bottom = yc + Rb * Math.cos(thG);
    let end = bottom + 50;
    if (rng.chance(0.5)) {
      const by = bottom + 62, br = rng.range(9, 13);
      b.circle(cx + rng.range(-6, 6), by, br, { kind: 'bumper', e: 0.9 });
      end = by + br + 50;
    }
    return end;
  };

  /* 벽 선반: 벽을 타고 수직으로 떨어지는 공을 안쪽으로 밀어 준다. 다른 장애물과 겹치지 않는 자리에만 놓는다 */
  function wallLedges(b, rng, yStart, yEnd) {
    let y = yStart;
    let side = rng.sign();
    while (y < yEnd) {
      for (let k = 0; k < 2; k++) {
        const len = rng.range(38, 72);
        const a = rng.range(24, 36) * DEG;
        const wy = y + rng.range(-25, 25);
        const x0 = side < 0 ? 0 : W;
        const x1 = side < 0 ? len * Math.cos(a) : W - len * Math.cos(a);
        const s = { type: 'seg', ax: x0, ay: wy, bx: x1, by: wy + len * Math.sin(a), t: T, attachA: true };
        if (s.by < yEnd && b.fits(s, GAP) && b.wallOk(s, GAP)) b.seg(s.ax, s.ay, s.bx, s.by, { attachA: true, kind: 'ledge' });
        side = -side;
      }
      y += rng.range(70, 115);
    }
  }

  // ---------- 전체 맵 ----------
  function generate(seed, opts) {
    opts = opts || {};
    const lengthKey = LENGTHS[opts.length] ? opts.length : 'normal';
    const seedStr = String(seed).trim() || '0';
    const rng = new MR.RNG(seedStr + '|' + lengthKey);
    const b = new Builder();

    const sections = LENGTHS[lengthKey] + rng.int(0, 1);
    const biomes = [];
    let y = 90;
    let prev = null;
    // 회전문은 코스마다 한 번은 꼭 나온다 (첫 구간 제외)
    const gateAt = rng.int(1, Math.max(1, sections - 2));
    for (let i = 0; i < sections; i++) {
      const choices = Object.keys(BIOMES)
        .filter(k => k !== prev && k !== 'gate' && !(i === 0 && (k === 'wipers' || k === 'splitter')))
        .map(k => ({ w: BIOMES[k].w, v: k }));
      const kind = i === gateAt ? 'gate' : rng.weighted(choices);
      const y0 = y;
      y = gen[kind](b, rng.fork('s' + i), y0);
      biomes.push({ kind, name: BIOMES[kind].name, y0, y1: y });
      prev = kind;
      y += rng.range(30, 70);
    }

    wallLedges(b, rng.fork('ledges'), 150, y - 40);

    const finishY = y + 60;
    const floorY = finishY + 300;
    const top = -4000;

    // 바깥 벽 (간격 검사 대상 아님)
    const wallE = 0.25;
    b.seg(0, top, 0, floorY, { kind: 'wall', e: wallE, noShape: true, t: T });
    b.seg(W, top, W, floorY, { kind: 'wall', e: wallE, noShape: true, t: T });
    b.seg(0, floorY, W, floorY, { kind: 'floor', e: 0.2, noShape: true, t: T });
    // 출발 게이트 (경기 시작 시 열린다)
    const gate = b.seg(0, 0, W, 0, { kind: 'gate', e: 0.1, noShape: true, t: T });

    return {
      seed: seedStr,
      seedInt: rng.seed,
      length: lengthKey,
      width: W,
      ballR: R,
      segs: b.segs,
      circles: b.circles,
      rotors: b.rotors,
      biomes,
      queues: b.queues,
      gate,
      finishY,
      floorY,
      top,
    };
  }

  // 같은 맵을 새로 시작할 수 있도록 상태 초기화용 깊은 복사
  function cloneMap(map) {
    return generate(map.seed, { length: map.length });
  }

  // 시드에서 지형 이름 목록만 빠르게 얻기 (미리보기용)
  MR.MapGen = { generate, cloneMap, W, R, T, BIOMES, LENGTHS, shapeGap };
})(globalThis.MR = globalThis.MR || {});
