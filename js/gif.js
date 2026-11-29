/* 움직이는 GIF 디코더 — 모든 프레임을 꺼내서 공 안에서 애니메이션되게 한다.
 * 외부 라이브러리 없이 GIF89a 를 직접 해석한다 (LZW 압축 해제, 인터레이스, 프레임 합성 처리).
 */
(function (MR) {
  'use strict';

  function lzwDecode(minCodeSize, data, pixelCount) {
    const MAX = 4096;
    const out = new Uint8Array(pixelCount);
    const prefix = new Int16Array(MAX);
    const suffix = new Uint8Array(MAX);
    const stack = new Uint8Array(MAX + 1);
    const clear = 1 << minCodeSize;
    const eoi = clear + 1;
    let codeSize = minCodeSize + 1;
    let codeMask = (1 << codeSize) - 1;
    let avail = clear + 2;
    let oldCode = -1;
    let datum = 0, bits = 0, first = 0, top = 0, pi = 0, bi = 0;
    for (let c = 0; c < clear; c++) { prefix[c] = 0; suffix[c] = c; }

    while (pi < pixelCount) {
      if (top === 0) {
        if (bits < codeSize) {
          if (bi >= data.length) break;
          datum += data[bi++] << bits;
          bits += 8;
          continue;
        }
        let code = datum & codeMask;
        datum >>= codeSize;
        bits -= codeSize;
        if (code > avail || code === eoi) break;
        if (code === clear) {
          codeSize = minCodeSize + 1;
          codeMask = (1 << codeSize) - 1;
          avail = clear + 2;
          oldCode = -1;
          continue;
        }
        if (oldCode === -1) {
          stack[top++] = suffix[code];
          oldCode = code;
          first = code;
          continue;
        }
        const inCode = code;
        if (code === avail) { stack[top++] = first; code = oldCode; }
        while (code > clear) { stack[top++] = suffix[code]; code = prefix[code]; }
        first = suffix[code] & 0xff;
        stack[top++] = first;
        if (avail < MAX) {
          prefix[avail] = oldCode;
          suffix[avail] = first;
          avail++;
          if ((avail & codeMask) === 0 && avail < MAX) { codeSize++; codeMask += avail; }
        }
        oldCode = inCode;
      }
      top--;
      out[pi++] = stack[top];
    }
    return out;
  }

  function parse(buffer) {
    const u8 = new Uint8Array(buffer);
    let p = 0;
    const sig = String.fromCharCode(u8[0], u8[1], u8[2]);
    if (sig !== 'GIF') throw new Error('GIF 파일이 아니에요');
    p = 6;
    const width = u8[p] | (u8[p + 1] << 8);
    const height = u8[p + 2] | (u8[p + 3] << 8);
    const packed = u8[p + 4];
    p += 7;
    let gct = null;
    if (packed & 0x80) {
      const size = 3 * (1 << ((packed & 7) + 1));
      gct = u8.subarray(p, p + size);
      p += size;
    }
    const frames = [];
    let gce = null;

    function readSubBlocks() {
      const chunks = [];
      let total = 0;
      while (p < u8.length) {
        const len = u8[p++];
        if (len === 0) break;
        chunks.push(u8.subarray(p, p + len));
        total += len;
        p += len;
      }
      const out = new Uint8Array(total);
      let o = 0;
      for (const c of chunks) { out.set(c, o); o += c.length; }
      return out;
    }

    while (p < u8.length) {
      const block = u8[p++];
      if (block === 0x3b) break; // 끝
      if (block === 0x21) {
        const label = u8[p++];
        if (label === 0xf9) {
          p++; // block size (4)
          const pk = u8[p];
          gce = {
            disposal: (pk >> 2) & 7,
            transparent: (pk & 1) ? u8[p + 3] : -1,
            delay: (u8[p + 1] | (u8[p + 2] << 8)) * 10,
          };
          p += 4;
          readSubBlocks();
        } else {
          readSubBlocks();
        }
      } else if (block === 0x2c) {
        const x = u8[p] | (u8[p + 1] << 8);
        const y = u8[p + 2] | (u8[p + 3] << 8);
        const w = u8[p + 4] | (u8[p + 5] << 8);
        const h = u8[p + 6] | (u8[p + 7] << 8);
        const pk = u8[p + 8];
        p += 9;
        let lct = null;
        if (pk & 0x80) {
          const size = 3 * (1 << ((pk & 7) + 1));
          lct = u8.subarray(p, p + size);
          p += size;
        }
        const interlaced = !!(pk & 0x40);
        const minCode = u8[p++];
        const data = readSubBlocks();
        frames.push({
          x, y, w, h, interlaced, minCode, data,
          palette: lct || gct,
          disposal: gce ? gce.disposal : 0,
          transparent: gce ? gce.transparent : -1,
          delay: gce && gce.delay >= 20 ? gce.delay : 100,
        });
        gce = null;
      } else {
        break; // 알 수 없는 블록 — 여기까지만 사용
      }
    }
    return { width, height, frames };
  }

  function deinterlace(pixels, w, h) {
    const out = new Uint8Array(pixels.length);
    const passes = [[0, 8], [4, 8], [2, 4], [1, 2]];
    let row = 0;
    for (const [start, step] of passes) {
      for (let y = start; y < h; y += step) {
        out.set(pixels.subarray(row * w, row * w + w), y * w);
        row++;
      }
    }
    return out;
  }

  /* GIF → [{canvas, delay}] , 각 프레임은 outSize×outSize 로 축소된 정사각형(가운데 자르기) */
  function decodeFrames(buffer, outSize, maxFrames) {
    const gif = parse(buffer);
    const W = gif.width, H = gif.height;
    if (!W || !H || !gif.frames.length) throw new Error('프레임이 없는 GIF예요');
    maxFrames = maxFrames || 120;
    const full = document.createElement('canvas');
    full.width = W; full.height = H;
    const fctx = full.getContext('2d');
    const img = fctx.createImageData(W, H);
    const buf = img.data;
    let saved = null;
    const result = [];
    const side = Math.min(W, H);
    const sx = (W - side) / 2, sy = (H - side) / 2;

    // 프레임이 너무 많으면 건너뛰며 사용
    const stride = Math.max(1, Math.ceil(gif.frames.length / maxFrames));
    for (let fi = 0; fi < gif.frames.length; fi++) {
      const f = gif.frames[fi];
      if (f.disposal === 3) saved = new Uint8ClampedArray(buf);
      let px = lzwDecode(f.minCode, f.data, f.w * f.h);
      if (f.interlaced) px = deinterlace(px, f.w, f.h);
      const pal = f.palette;
      if (pal) {
        for (let yy = 0; yy < f.h; yy++) {
          const ty = f.y + yy;
          if (ty >= H) break;
          for (let xx = 0; xx < f.w; xx++) {
            const tx = f.x + xx;
            if (tx >= W) continue;
            const ci = px[yy * f.w + xx];
            if (ci === f.transparent) continue;
            const o = (ty * W + tx) * 4;
            buf[o] = pal[ci * 3];
            buf[o + 1] = pal[ci * 3 + 1];
            buf[o + 2] = pal[ci * 3 + 2];
            buf[o + 3] = 255;
          }
        }
      }
      if (fi % stride === 0) {
        fctx.putImageData(img, 0, 0);
        const c = document.createElement('canvas');
        c.width = c.height = outSize;
        const cx = c.getContext('2d');
        cx.imageSmoothingQuality = 'high';
        cx.drawImage(full, sx, sy, side, side, 0, 0, outSize, outSize);
        result.push({ canvas: c, delay: f.delay * stride });
      }
      if (f.disposal === 2) {
        for (let yy = f.y; yy < Math.min(H, f.y + f.h); yy++) {
          for (let xx = f.x; xx < Math.min(W, f.x + f.w); xx++) {
            const o = (yy * W + xx) * 4;
            buf[o] = buf[o + 1] = buf[o + 2] = buf[o + 3] = 0;
          }
        }
      } else if (f.disposal === 3 && saved) {
        buf.set(saved);
      }
    }
    return result;
  }

  MR.GIF = { parse, decodeFrames, lzwDecode };
})(globalThis.MR = globalThis.MR || {});
