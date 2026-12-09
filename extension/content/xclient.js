// x-client-transaction-id generator.
// Algorithm ported to JavaScript from the MIT-licensed Python package
// "XClientTransaction" (https://github.com/iSarabjitDhiman/XClientTransaction).
// Copyright (c) 2025 Sarabjit Dhiman. See THIRD_PARTY_NOTICES.md.
(function (N) {
  const KEYWORD = 'obfiowerehiring';
  const EXTRA_NUMBER = 3;
  const EPOCH = 1682924400;

  function b64ToBytes(s) {
    const bin = atob(s);
    const out = new Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64(bytes) {
    let s = '';
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/=+$/, '');
  }
  function floatToHex(x) {
    const result = [];
    let quotient = Math.trunc(x);
    let fraction = x - quotient;
    while (quotient > 0) {
      quotient = Math.trunc(x / 16);
      const remainder = Math.trunc(x - quotient * 16);
      result.unshift(remainder > 9 ? String.fromCharCode(remainder + 55) : String(remainder));
      x = quotient;
    }
    if (fraction === 0) return result.join('');
    result.push('.');
    let guard = 0;
    while (fraction > 0 && guard++ < 20) {
      fraction *= 16;
      const integer = Math.trunc(fraction);
      fraction -= integer;
      result.push(integer > 9 ? String.fromCharCode(integer + 55) : String(integer));
    }
    return result.join('');
  }
  function cubicCalc(a, b, m) {
    return 3 * a * (1 - m) * (1 - m) * m + 3 * b * (1 - m) * m * m + m * m * m;
  }
  function cubicValue(c, t) {
    if (t <= 0) {
      let g = 0;
      if (c[0] > 0) g = c[1] / c[0];
      else if (c[1] === 0 && c[2] > 0) g = c[3] / c[2];
      return g * t;
    }
    if (t >= 1) {
      let g = 0;
      if (c[2] < 1) g = (c[3] - 1) / (c[2] - 1);
      else if (c[2] === 1 && c[0] < 1) g = (c[1] - 1) / (c[0] - 1);
      return 1 + g * (t - 1);
    }
    let start = 0, end = 1, mid = 0;
    while (start < end) {
      mid = (start + end) / 2;
      const x = cubicCalc(c[0], c[2], mid);
      if (Math.abs(t - x) < 0.00001) return cubicCalc(c[1], c[3], mid);
      if (x < t) start = mid; else end = mid;
    }
    return cubicCalc(c[1], c[3], mid);
  }
  const lerp = (a, b, f) => a.map((v, i) => v * (1 - f) + b[i] * f);
  const solve = (v, min, max, rounding) => {
    const r = v * (max - min) / 255 + min;
    return rounding ? Math.floor(r) : Math.round(r * 100) / 100;
  };

  function animate(frames, targetTime) {
    const fromColor = [frames[0], frames[1], frames[2], 1];
    const toColor = [frames[3], frames[4], frames[5], 1];
    const toRotation = [solve(frames[6], 60, 360, true)];
    const curves = frames.slice(7).map((v, i) => solve(v, i % 2 ? -1 : 0, 1, false));
    const val = cubicValue(curves, targetTime);
    const color = lerp(fromColor, toColor, val).map((v) => Math.max(0, Math.min(255, v)));
    const rotation = lerp([0], toRotation, val);
    const rad = rotation[0] * Math.PI / 180;
    const matrix = [Math.cos(rad), -Math.sin(rad), Math.sin(rad), Math.cos(rad)];
    const parts = color.slice(0, 3).map((v) => Math.round(v).toString(16));
    for (const v of matrix) {
      let r = Math.round(v * 100) / 100;
      if (r < 0) r = -r;
      const hex = floatToHex(r);
      parts.push(hex.startsWith('.') ? ('0' + hex).toLowerCase() : (hex || '0'));
    }
    parts.push('0', '0');
    return parts.join('').replace(/[.-]/g, '');
  }

  // homeDoc: parsed Document of https://x.com/home; ondemandJs: text of ondemand.s.*.js
  function create(homeDoc, ondemandJs) {
    const idx = [];
    const re = /(\(\w{1}\[(\d{1,2})\],\s*16\))+/g;
    let m;
    while ((m = re.exec(ondemandJs))) idx.push(parseInt(m[2], 10));
    if (!idx.length) throw new Error('key byte indices not found');
    const rowIndexPos = idx[0];
    const byteIndices = idx.slice(1);
    const metaEl = homeDoc.querySelector("meta[name='twitter-site-verification']");
    if (!metaEl) throw new Error('site verification key not found');
    const key = metaEl.getAttribute('content');
    const keyBytes = b64ToBytes(key);
    const frameEls = homeDoc.querySelectorAll("[id^='loading-x-anim']");
    if (!frameEls.length) throw new Error('animation frames not found');
    const frame = frameEls[keyBytes[5] % 4];
    const pathEl = frame.children[0].children[1];
    const rows = pathEl.getAttribute('d').slice(9).split('C')
      .map((s) => s.replace(/[^\d]+/g, ' ').trim().split(/\s+/).map((n) => parseInt(n, 10)));
    const rowIndex = keyBytes[rowIndexPos] % 16;
    let frameTime = byteIndices.reduce((acc, i) => acc * (keyBytes[i] % 16), 1);
    frameTime = Math.round(frameTime / 10) * 10;
    const animationKey = animate(rows[rowIndex], frameTime / 4096);

    async function generate(method, path) {
      const now = Math.floor((Date.now() - EPOCH * 1000) / 1000);
      const timeBytes = [0, 1, 2, 3].map((i) => (now >> (i * 8)) & 0xff);
      const data = new TextEncoder().encode(`${method}!${path}!${now}${KEYWORD}${animationKey}`);
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', data)));
      const rnd = Math.floor(Math.random() * 256);
      const arr = [...keyBytes, ...timeBytes, ...hash.slice(0, 16), EXTRA_NUMBER];
      return bytesToB64([rnd, ...arr.map((b) => b ^ rnd)]);
    }
    return { generate };
  }

  N.xclient = { create, _animate: animate, _floatToHex: floatToHex };
})(window.NARABI);
