/* 시드 기반 난수 생성기 — 같은 시드는 항상 같은 결과를 만든다 */
(function (MR) {
  'use strict';

  // 문자열 → 32비트 정수 해시 (cyrb53 축약)
  function hashString(str) {
    let h1 = 0xdeadbeef ^ 0, h2 = 0x41c6ce57 ^ 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str.charCodeAt(i);
      h1 = Math.imul(h1 ^ ch, 2654435761);
      h2 = Math.imul(h2 ^ ch, 1597334677);
    }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h1 ^ h2) >>> 0;
  }

  // 시드 입력(숫자 또는 아무 문자열)을 정수로 바꾼다
  function seedToInt(seed) {
    const s = String(seed).trim();
    if (/^-?\d{1,15}$/.test(s)) {
      const n = Number(s);
      return (n ^ Math.floor(n / 4294967296)) >>> 0;
    }
    return hashString(s);
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class RNG {
    constructor(seed) {
      this.seed = typeof seed === 'number' ? seed >>> 0 : seedToInt(seed);
      this._next = mulberry32(this.seed);
    }
    next() { return this._next(); }
    range(a, b) { return a + (b - a) * this._next(); }
    int(a, b) { return a + Math.floor((b - a + 1) * this._next()); }
    chance(p) { return this._next() < p; }
    pick(arr) { return arr[Math.floor(this._next() * arr.length)]; }
    sign() { return this._next() < 0.5 ? -1 : 1; }
    weighted(items) { // [{w, v}]
      let total = 0;
      for (const it of items) total += it.w;
      let r = this._next() * total;
      for (const it of items) { if ((r -= it.w) <= 0) return it.v; }
      return items[items.length - 1].v;
    }
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(this._next() * (i + 1));
        const t = arr[i]; arr[i] = arr[j]; arr[j] = t;
      }
      return arr;
    }
    fork(label) { return new RNG(hashString(this.seed + ':' + label)); }
  }

  // 마인크래프트 느낌의 랜덤 시드 (부호 있는 9~10자리 숫자)
  function randomSeed() {
    const n = Math.floor(Math.random() * 2147483647) + 1;
    return String(Math.random() < 0.5 ? -n : n);
  }

  MR.hashString = hashString;
  MR.seedToInt = seedToInt;
  MR.RNG = RNG;
  MR.randomSeed = randomSeed;
})(globalThis.MR = globalThis.MR || {});
