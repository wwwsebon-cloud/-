/* 경기 진행: 출발대 배치, 게이트, 결승 판정, 순위, 끼인 공 구출 */
(function (MR) {
  'use strict';

  const STEP = 1 / 240;
  const STUCK_SEC = 2.4;
  const TIME_LIMIT = 6 * 60;

  class Race {
    /* entries: [{id, name, ...}]  opts: {mode: 'race'|'last', winners: n, rng} */
    constructor(map, entries, opts) {
      opts = opts || {};
      this.map = map;
      this.mode = opts.mode === 'last' ? 'last' : 'race';
      this.winners = Math.max(1, Math.min(opts.winners || 1, Math.max(1, entries.length - 1)));
      this.world = new MR.World(map);
      if (entries.length > 120) this.world.iterations = 3;
      this.state = 'ready';
      this.startTime = 0;
      this.finishCount = 0;
      this.events = [];
      this.acc = 0;
      this.endReason = null;
      // 체감 속도: 물리는 그대로 두고 시간을 느리게 흘린다 (1 = 원래 속도)
      this.pace = opts.pace || 1;
      this.balls = [];
      this._spawn(entries, opts.rng || Math.random);
    }

    _spawn(entries, rand) {
      const W = this.map.width, R = this.map.ballR;
      const cell = 2 * R + 3;
      const perRow = Math.floor((W - 16) / cell);
      const order = entries.slice();
      for (let i = order.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        const t = order[i]; order[i] = order[j]; order[j] = t;
      }
      const rows = Math.ceil(order.length / perRow);
      order.forEach((entry, i) => {
        const row = Math.floor(i / perRow);
        const col = i % perRow;
        const inRow = row === rows - 1 ? order.length - row * perRow : perRow;
        const rowW = inRow * cell;
        const x = (W - rowW) / 2 + (col + 0.5) * cell + (rand() - 0.5) * 2;
        const y = -R - 4 - row * (cell + 1);
        const b = this.world.addBall(x, y, null);
        b.entry = entry;
        b.finished = false;
        b.finishTime = null;
        b.rank = null;
        b.bestY = y;
        b.lastProg = 0;
        b.nudges = 0;
        b.progress = 0;
        this.balls.push(b);
      });
      this.hopperTop = -R - 4 - (rows - 1) * (cell + 1) - R;
    }

    get elapsed() { return this.state === 'ready' || this.state === 'countdown' ? 0 : (this.world.time - this.startTime) / this.pace; }

    start() {
      this.map.gate.active = false;
      this.state = 'running';
      this.startTime = this.world.time;
      for (const b of this.balls) { b.lastProg = this.world.time; b.bestY = b.y; }
    }

    /* 실제 경과 시간(초)을 받아 고정 간격으로 물리 진행. maxSteps 로 과부하 방지 */
    advance(dt, maxSteps) {
      this.acc += dt * this.pace;
      let steps = 0;
      const limit = maxSteps || 40;
      while (this.acc >= STEP && steps < limit) {
        this.world.step(STEP);
        this._post();
        this.acc -= STEP;
        steps++;
      }
      if (steps >= limit) this.acc = 0;
      return steps;
    }

    _post() {
      if (this.state !== 'running') return;
      const now = this.world.time;
      const finishY = this.map.finishY;
      let unfinished = 0;
      for (const b of this.balls) {
        if (b.finished) continue;
        if (b.y > finishY) {
          b.finished = true;
          b.finishTime = (now - this.startTime) / this.pace;
          b.rank = ++this.finishCount;
          b.progress = 1;
          this.events.push({ type: 'finish', ball: b, rank: b.rank, time: b.finishTime });
          continue;
        }
        unfinished++;
        b.progress = Math.max(0, Math.min(1, b.y / finishY));
        this._shake(b, now);
        if (b.y > b.bestY + 3) { b.bestY = b.y; b.lastProg = now; b.queueT = 0; }
        else if (this._inQueue(b) && (b.queueT = (b.queueT || 0) + STEP) < 40) {
          // 회전문 앞에서 줄 서는 중: 크게 튕기지 않고, 오래 멈추면 살짝만 흔들어 엉킴을 푼다
          if (now - b.lastProg > STUCK_SEC) {
            b.vx += (Math.random() - 0.5) * 160;
            b.vy -= 30 + Math.random() * 40;
            b.lastProg = now - STUCK_SEC * 0.4;
          }
        }
        else if (now - b.lastProg > STUCK_SEC) {
          // 끼었거나 멈춘 공 살짝 튕겨 주기 (반복될수록 조금 더 세게)
          const power = Math.min(1 + b.nudges * 0.15, 2.2);
          b.vx += (Math.random() - 0.5) * 520 * power;
          b.vy -= (160 + Math.random() * 220) * power;
          b.nudges++;
          b.lastProg = now - STUCK_SEC * 0.45;
          this.events.push({ type: 'nudge', ball: b });
        }
      }
      const elapsed = now - this.startTime;
      if (this.mode === 'race' && unfinished === 0) this._end('all');
      else if (this.mode === 'last' && unfinished <= this.winners) this._end('last');
      else if (elapsed > TIME_LIMIT) this._end('timeout');
    }

    // 회전문 입구 흔들기: 느리게 움직이는 공에 0.4초마다 작은 옆 방향 힘
    _shake(b, now) {
      const qs = this.map.queues;
      if (!qs) return;
      for (const q of qs) {
        const z = q.shake;
        if (!z || b.y < z.y0 || b.y > z.y1 || b.x < z.x0 || b.x > z.x1) continue;
        if (now - (b.shakeT || 0) < 0.4) return;
        if (b.vx * b.vx + b.vy * b.vy > 60 * 60) return;
        b.shakeT = now;
        b.vx += (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 110);
        b.vy -= 40 + Math.random() * 60;
        return;
      }
    }

    _inQueue(b) {
      const qs = this.map.queues;
      if (!qs) return false;
      for (const q of qs) if (b.y > q.y0 && b.y < q.y1 && b.x > q.x0 && b.x < q.x1) return true;
      return false;
    }

    _end(reason) {
      if (this.state === 'done') return;
      this.state = 'done';
      this.endReason = reason;
      // 끝난 순간의 순위와 진행도를 고정 (이후에도 공은 계속 굴러가므로)
      for (const b of this.balls) if (!b.finished) b.progress = Math.max(0, Math.min(1, b.y / this.map.finishY));
      this.finalOrder = this.standings();
      this.events.push({ type: 'end', reason });
    }

    // 사용자가 결과를 바로 보고 싶을 때
    forceEnd() { this._end('manual'); }

    /* 현재 순위: 완주한 공(도착순) → 나머지(진행도순) */
    standings() {
      const arr = this.balls.slice();
      arr.sort((a, b) => {
        if (a.finished && b.finished) return a.rank - b.rank;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.y - a.y;
      });
      return arr;
    }

    leader() {
      let best = null;
      for (const b of this.balls) {
        if (b.finished) continue;
        if (!best || b.y > best.y) best = b;
      }
      return best;
    }

    last() {
      let worst = null;
      for (const b of this.balls) {
        if (b.finished) continue;
        if (!worst || b.y < worst.y) worst = b;
      }
      return worst;
    }

    /* 결과 정리: 모드에 따라 당첨자 표시 */
    results() {
      const list = (this.finalOrder || this.standings()).map((b, i) => ({
        entry: b.entry, place: i + 1, finished: b.finished, time: b.finishTime, progress: b.progress, ball: b,
      }));
      const n = list.length;
      for (const r of list) {
        r.winner = this.mode === 'race' ? r.place <= this.winners : r.place > n - this.winners;
      }
      return list;
    }
  }

  MR.Race = Race;
  MR.Race.STEP = STEP;
})(globalThis.MR = globalThis.MR || {});
