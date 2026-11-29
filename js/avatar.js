/* 아바타: 랜덤 얼굴 생성기 + 업로드 이미지(GIF 포함) → 원형 스프라이트 */
(function (MR) {
  'use strict';

  const SPRITE = 96;   // 공에 쓰는 스프라이트 크기
  const INK = '#141414';

  const ADJ = ['용감한', '졸린', '배고픈', '반짝이는', '수줍은', '날쌘', '느긋한', '화난', '행복한', '엉뚱한',
    '조용한', '시끄러운', '말랑한', '단단한', '번개같은', '꼬마', '대왕', '신비한', '전설의', '평범한',
    '구르는', '쫄깃한', '바삭한', '새침한', '든든한', '삐딱한', '똑똑한', '무서운', '귀여운', '수상한'];
  const NOUN = ['감자', '펭귄', '고양이', '두부', '만두', '수달', '햄스터', '거북이', '판다', '오리',
    '호랑이', '토끼', '고구마', '젤리', '도토리', '부엉이', '너구리', '문어', '메추리', '식빵',
    '라면', '복숭아', '여우', '코알라', '달팽이', '구슬', '찐빵', '두더지', '고등어', '참새'];

  function randomName(rng) {
    const r = rng || { pick: a => a[Math.floor(Math.random() * a.length)] };
    return r.pick(ADJ) + ' ' + r.pick(NOUN);
  }

  function randomAvatarSeed() {
    return Math.random().toString(36).slice(2, 10);
  }

  // ---------- 랜덤 얼굴 그리기 ----------
  function drawGenerated(seed, size) {
    const rng = new MR.RNG('avatar:' + seed);
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const s = size / 100; // 100 단위 좌표계
    g.scale(s, s);

    const hue = rng.range(0, 360);
    const sat = rng.range(60, 85);
    const lig = rng.range(52, 68);
    const base = `hsl(${hue},${sat}%,${lig}%)`;
    const hue2 = (hue + rng.pick([30, 150, 180, 210, 330])) % 360;
    const alt = `hsl(${hue2},${sat}%,${rng.range(55, 75)}%)`;

    // 배경
    g.fillStyle = base;
    g.fillRect(0, 0, 100, 100);
    const pattern = rng.weighted([{ w: 5, v: 'solid' }, { w: 2, v: 'split' }, { w: 2, v: 'stripes' },
      { w: 2, v: 'dots' }, { w: 1, v: 'band' }]);
    g.fillStyle = alt;
    if (pattern === 'split') {
      g.beginPath(); g.moveTo(0, 0); g.lineTo(100, 0); g.lineTo(0, 100); g.closePath();
      g.globalAlpha = 0.55; g.fill(); g.globalAlpha = 1;
    } else if (pattern === 'stripes') {
      g.globalAlpha = 0.35;
      for (let x = -100; x < 200; x += 18) {
        g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 9, 0); g.lineTo(x + 109, 100); g.lineTo(x + 100, 100); g.fill();
      }
      g.globalAlpha = 1;
    } else if (pattern === 'dots') {
      g.globalAlpha = 0.45;
      for (let y = 8; y < 100; y += 16) for (let x = (y % 32 ? 8 : 16); x < 100; x += 16) {
        g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    } else if (pattern === 'band') {
      g.fillRect(0, 70, 100, 30);
    }

    const ink = INK;
    g.fillStyle = ink;
    g.strokeStyle = ink;
    g.lineCap = 'round';
    g.lineJoin = 'round';

    const eyeY = rng.range(40, 48);
    const eyeDX = rng.range(13, 19);
    const eyes = rng.pick(['dot', 'dot', 'oval', 'happy', 'closed', 'x', 'shades', 'cyclops', 'wide', 'sleepy']);
    const mouthY = eyeY + rng.range(17, 24);
    const mouth = rng.pick(['smile', 'smile', 'open', 'flat', 'cat', 'tongue', 'o', 'grin', 'wavy', 'fang']);

    // 눈썹
    if (rng.chance(0.25) && eyes !== 'shades') {
      g.lineWidth = 3.5;
      const tilt = rng.pick([-1, 1]) * rng.range(2, 5);
      for (const sd of [-1, 1]) {
        g.beginPath();
        g.moveTo(50 + sd * (eyeDX - 7), eyeY - 11 + tilt * (sd < 0 ? -1 : 1) * 0.5);
        g.lineTo(50 + sd * (eyeDX + 6), eyeY - 11 - tilt * (sd < 0 ? -1 : 1) * 0.5);
        g.stroke();
      }
    }

    // 볼터치
    if (rng.chance(0.4)) {
      g.fillStyle = 'rgba(255,90,110,0.45)';
      for (const sd of [-1, 1]) { g.beginPath(); g.ellipse(50 + sd * (eyeDX + 9), mouthY - 6, 6, 4, 0, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = ink;
    }

    g.lineWidth = 4;
    for (const sd of eyes === 'cyclops' ? [0] : [-1, 1]) {
      const ex = 50 + sd * eyeDX, ey = eyeY;
      switch (eyes) {
        case 'dot': g.beginPath(); g.arc(ex, ey, 4.5, 0, Math.PI * 2); g.fill(); break;
        case 'oval':
          g.beginPath(); g.ellipse(ex, ey, 5, 7.5, 0, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(ex + 1.5, ey - 3, 1.8, 0, Math.PI * 2); g.fill(); g.fillStyle = ink;
          break;
        case 'happy': g.beginPath(); g.arc(ex, ey + 3, 6, Math.PI * 1.1, Math.PI * 1.9); g.stroke(); break;
        case 'closed': g.beginPath(); g.moveTo(ex - 6, ey); g.lineTo(ex + 6, ey); g.stroke(); break;
        case 'sleepy': g.beginPath(); g.arc(ex, ey - 2, 6, Math.PI * 0.1, Math.PI * 0.9); g.stroke(); break;
        case 'x':
          g.beginPath(); g.moveTo(ex - 5, ey - 5); g.lineTo(ex + 5, ey + 5); g.moveTo(ex + 5, ey - 5); g.lineTo(ex - 5, ey + 5); g.stroke();
          break;
        case 'wide':
          g.fillStyle = '#fff'; g.beginPath(); g.arc(ex, ey, 8, 0, Math.PI * 2); g.fill();
          g.lineWidth = 2.5; g.stroke(); g.lineWidth = 4;
          g.fillStyle = ink; g.beginPath(); g.arc(ex + rng.range(-2, 2), ey + 1, 3.6, 0, Math.PI * 2); g.fill();
          break;
        case 'cyclops':
          g.fillStyle = '#fff'; g.beginPath(); g.arc(50, ey, 13, 0, Math.PI * 2); g.fill();
          g.lineWidth = 3; g.stroke(); g.lineWidth = 4;
          g.fillStyle = ink; g.beginPath(); g.arc(50, ey + 1, 6, 0, Math.PI * 2); g.fill();
          g.fillStyle = '#fff'; g.beginPath(); g.arc(52, ey - 2, 2, 0, Math.PI * 2); g.fill(); g.fillStyle = ink;
          break;
        case 'shades':
          if (sd < 0) {
            g.beginPath();
            g.roundRect ? g.roundRect(50 - eyeDX - 10, ey - 7, 20, 13, 4) : g.rect(50 - eyeDX - 10, ey - 7, 20, 13);
            g.roundRect ? g.roundRect(50 + eyeDX - 10, ey - 7, 20, 13, 4) : g.rect(50 + eyeDX - 10, ey - 7, 20, 13);
            g.fill();
            g.lineWidth = 3; g.beginPath(); g.moveTo(50 - eyeDX + 8, ey - 3); g.lineTo(50 + eyeDX - 8, ey - 3); g.stroke(); g.lineWidth = 4;
            g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(50 - eyeDX - 6, ey - 4, 5, 2.5); g.fillStyle = ink;
          }
          break;
      }
    }

    // 입
    const mw = rng.range(9, 14);
    g.lineWidth = 4;
    switch (mouth) {
      case 'smile': g.beginPath(); g.arc(50, mouthY - 6, mw, Math.PI * 0.2, Math.PI * 0.8); g.stroke(); break;
      case 'open':
        g.beginPath(); g.moveTo(50 - mw, mouthY - 3); g.quadraticCurveTo(50, mouthY + 14, 50 + mw, mouthY - 3); g.closePath(); g.fill();
        g.fillStyle = '#ff6b81'; g.beginPath(); g.ellipse(50, mouthY + 4, mw * 0.45, 2.6, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = ink;
        break;
      case 'flat': g.beginPath(); g.moveTo(50 - mw * 0.7, mouthY); g.lineTo(50 + mw * 0.7, mouthY); g.stroke(); break;
      case 'cat':
        g.lineWidth = 3.2;
        g.beginPath(); g.arc(50 - 5, mouthY - 2, 5, 0, Math.PI); g.arc(50 + 5, mouthY - 2, 5, 0, Math.PI); g.stroke();
        break;
      case 'tongue':
        g.beginPath(); g.arc(50, mouthY - 5, mw, Math.PI * 0.15, Math.PI * 0.85); g.stroke();
        g.fillStyle = '#ff6b81'; g.beginPath(); g.ellipse(50 + 3, mouthY + 4, 4.5, 6, 0, 0, Math.PI * 2); g.fill();
        g.lineWidth = 2.5; g.stroke(); g.fillStyle = ink;
        break;
      case 'o': g.lineWidth = 3.5; g.beginPath(); g.ellipse(50, mouthY, 4.5, 5.5, 0, 0, Math.PI * 2); g.stroke(); break;
      case 'grin':
        g.fillStyle = '#fff'; g.beginPath();
        g.roundRect ? g.roundRect(50 - mw, mouthY - 5, mw * 2, 10, 4) : g.rect(50 - mw, mouthY - 5, mw * 2, 10);
        g.fill(); g.lineWidth = 3; g.stroke();
        g.beginPath(); g.moveTo(50 - mw, mouthY); g.lineTo(50 + mw, mouthY);
        for (let x = 50 - mw + 5; x < 50 + mw; x += 5) { g.moveTo(x, mouthY - 5); g.lineTo(x, mouthY + 5); }
        g.lineWidth = 1.6; g.stroke(); g.fillStyle = ink;
        break;
      case 'wavy':
        g.lineWidth = 3.2; g.beginPath(); g.moveTo(50 - mw, mouthY);
        for (let i = 1; i <= 4; i++) g.quadraticCurveTo(50 - mw + (i - 0.5) * mw / 2, mouthY + (i % 2 ? -4 : 4), 50 - mw + i * mw / 2, mouthY);
        g.stroke();
        break;
      case 'fang':
        g.beginPath(); g.arc(50, mouthY - 6, mw, Math.PI * 0.2, Math.PI * 0.8); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(50 + 2, mouthY + 2.5); g.lineTo(50 + 8, mouthY + 1.5); g.lineTo(50 + 5, mouthY + 9); g.closePath();
        g.fill(); g.lineWidth = 1.8; g.stroke(); g.fillStyle = ink;
        break;
    }

    // 장식
    const deco = rng.weighted([{ w: 6, v: 'none' }, { w: 1, v: 'crown' }, { w: 1, v: 'leaf' }, { w: 1, v: 'bow' }, { w: 1, v: 'scar' }]);
    if (deco === 'crown') {
      g.fillStyle = '#ffd23f'; g.beginPath();
      g.moveTo(34, 22); g.lineTo(38, 8); g.lineTo(44, 16); g.lineTo(50, 5); g.lineTo(56, 16); g.lineTo(62, 8); g.lineTo(66, 22); g.closePath();
      g.fill(); g.lineWidth = 2.5; g.stroke();
    } else if (deco === 'leaf') {
      g.fillStyle = '#3ecf6e'; g.beginPath(); g.ellipse(56, 14, 9, 5, -0.5, 0, Math.PI * 2); g.fill(); g.lineWidth = 2.5; g.stroke();
      g.beginPath(); g.moveTo(50, 22); g.lineTo(50, 10); g.stroke();
    } else if (deco === 'bow') {
      g.fillStyle = '#ff5c8a';
      g.beginPath(); g.moveTo(66, 16); g.lineTo(56, 9); g.lineTo(56, 23); g.closePath(); g.fill(); g.lineWidth = 2; g.stroke();
      g.beginPath(); g.moveTo(66, 16); g.lineTo(76, 9); g.lineTo(76, 23); g.closePath(); g.fill(); g.stroke();
      g.beginPath(); g.arc(66, 16, 3, 0, Math.PI * 2); g.fill(); g.stroke();
    } else if (deco === 'scar') {
      g.lineWidth = 2.2; g.beginPath(); g.moveTo(24, 30); g.lineTo(36, 42);
      for (let i = 0; i < 3; i++) { g.moveTo(26 + i * 4, 38 - i * 0 - 4 + i * 4); g.lineTo(32 + i * 4, 32 + i * 4); }
      g.stroke();
    }
    return c;
  }

  // ---------- 원형 스프라이트 ----------
  function circleSprite(src, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.save();
    g.beginPath(); g.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2); g.closePath(); g.clip();
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, size, size);
    const sw = src.width || src.naturalWidth, sh = src.height || src.naturalHeight;
    const side = Math.min(sw, sh);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, (sw - side) / 2, (sh - side) / 2, side, side, 0, 0, size, size);
    g.restore();
    return c;
  }

  function dataURLToBuffer(url) {
    const comma = url.indexOf(',');
    const bin = atob(url.slice(comma + 1));
    const u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return u8.buffer;
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('이미지를 불러오지 못했어요'));
      img.src = src;
    });
  }

  const cache = new Map();

  /* avatar → { frames:[canvas], delays:[ms], total, thumb(dataURL or src), animated } */
  async function buildSprites(avatar) {
    const key = avatar.type === 'gen' ? 'g:' + avatar.seed : 'i:' + (avatar.key || avatar.src.length + ':' + avatar.src.slice(-64));
    if (cache.has(key)) return cache.get(key);
    let result;
    if (avatar.type === 'gen') {
      const art = drawGenerated(avatar.seed, SPRITE);
      const spr = circleSprite(art, SPRITE);
      result = { frames: [spr], delays: [1000], total: 1000, thumb: spr.toDataURL(), animated: false };
    } else if (avatar.gif) {
      try {
        const frames = MR.GIF.decodeFrames(dataURLToBuffer(avatar.src), SPRITE, 90);
        const spr = frames.map(f => circleSprite(f.canvas, SPRITE));
        const delays = frames.map(f => f.delay);
        result = { frames: spr, delays, total: delays.reduce((a, b) => a + b, 0), thumb: avatar.src, animated: spr.length > 1 };
      } catch (e) {
        const img = await loadImage(avatar.src);
        const spr = circleSprite(img, SPRITE);
        result = { frames: [spr], delays: [1000], total: 1000, thumb: avatar.src, animated: false };
      }
    } else {
      const img = await loadImage(avatar.src);
      const spr = circleSprite(img, SPRITE);
      result = { frames: [spr], delays: [1000], total: 1000, thumb: avatar.src, animated: false };
    }
    cache.set(key, result);
    return result;
  }

  function frameAt(sprites, ms) {
    if (!sprites.animated) return sprites.frames[0];
    let t = ms % sprites.total;
    for (let i = 0; i < sprites.delays.length; i++) {
      if (t < sprites.delays[i]) return sprites.frames[i];
      t -= sprites.delays[i];
    }
    return sprites.frames[0];
  }

  /* 업로드 파일 → avatar 객체. 일반 이미지는 256px로 줄여 저장 용량을 아낀다. */
  async function fromFile(file) {
    if (!/^image\//.test(file.type)) throw new Error('이미지 파일만 올릴 수 있어요');
    if (file.size > 8 * 1024 * 1024) throw new Error('8MB 이하 파일만 올릴 수 있어요');
    const src = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(new Error('파일을 읽지 못했어요'));
      fr.readAsDataURL(file);
    });
    const key = Math.random().toString(36).slice(2);
    if (file.type === 'image/gif') {
      return { type: 'image', gif: true, src, key };
    }
    const img = await loadImage(src);
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const out = Math.min(256, side);
    const c = document.createElement('canvas');
    c.width = c.height = out;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, out, out);
    return { type: 'image', gif: false, src: c.toDataURL('image/png'), key };
  }

  MR.Avatar = { drawGenerated, buildSprites, frameAt, fromFile, randomName, randomAvatarSeed, SPRITE };
})(globalThis.MR = globalThis.MR || {});
