/* core.js - semua algoritma ditulis manual (tanpa pustaka pengolahan citra).
   Citra direpresentasikan sebagai { w, h, data } dengan data RGBA 8-bit,
   indeks piksel (x, y) = (y * w + x) * 4. */
(function (root) {
  'use strict';
  const clamp = v => v < 0 ? 0 : v > 255 ? 255 : Math.round(v);

  function create(w, h) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let i = 3; i < data.length; i += 4) data[i] = 255;
    return { w, h, data };
  }
  /* Terapkan f ke setiap kanal R, G, B (operasi titik). */
  function mapRGB(img, f) {
    const out = create(img.w, img.h);
    for (let i = 0; i < img.data.length; i += 4)
      for (let c = 0; c < 3; c++) out.data[i + c] = clamp(f(img.data[i + c], i, c));
    return out;
  }
  function fromPlane(p, w, h) {
    const out = create(w, h);
    for (let i = 0; i < w * h; i++)
      out.data[i * 4] = out.data[i * 4 + 1] = out.data[i * 4 + 2] = p[i];
    return out;
  }
  function plane(img, c) {
    const p = new Uint8ClampedArray(img.w * img.h);
    for (let i = 0; i < p.length; i++) p[i] = img.data[i * 4 + c];
    return p;
  }

  /* ---------- 1. Konversi warna ---------- */
  const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;
  function grayPlane(img) {
    const p = new Uint8ClampedArray(img.w * img.h), d = img.data;
    for (let i = 0; i < p.length; i++) p[i] = Math.round(luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]));
    return p;
  }
  const grayscale = img => fromPlane(grayPlane(img), img.w, img.h);
  function threshold(img, T) {
    return fromPlane(grayPlane(img).map(v => v > T ? 255 : 0), img.w, img.h);
  }
  function rgbToHsvPixel(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0;
    if (d !== 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return [h, max === 0 ? 0 : d / max, max];
  }
  function hsv(img) {
    const n = img.w * img.h, H = new Uint8ClampedArray(n), S = new Uint8ClampedArray(n), V = new Uint8ClampedArray(n);
    const all = create(img.w, img.h), d = img.data;
    for (let i = 0; i < n; i++) {
      const [h, s, v] = rgbToHsvPixel(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      H[i] = Math.round(h * 255 / 360); S[i] = Math.round(s * 255); V[i] = Math.round(v * 255);
      all.data[i * 4] = H[i]; all.data[i * 4 + 1] = S[i]; all.data[i * 4 + 2] = V[i];
    }
    return { all, H: fromPlane(H, img.w, img.h), S: fromPlane(S, img.w, img.h), V: fromPlane(V, img.w, img.h) };
  }
  /* ITU-R BT.601 rentang penuh (dipakai JPEG/JFIF). */
  function rgbToYCbCrPixel(r, g, b) {
    return [luma(r, g, b),
      128 - 0.168736 * r - 0.331264 * g + 0.5 * b,
      128 + 0.5 * r - 0.418688 * g - 0.081312 * b];
  }
  const ycbcrToRgbPixel = (y, cb, cr) => [
    y + 1.402 * (cr - 128),
    y - 0.344136 * (cb - 128) - 0.714136 * (cr - 128),
    y + 1.772 * (cb - 128)];
  function ycbcr(img) {
    const n = img.w * img.h, P = [0, 1, 2].map(() => new Uint8ClampedArray(n));
    const all = create(img.w, img.h), d = img.data;
    for (let i = 0; i < n; i++) {
      const v = rgbToYCbCrPixel(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      for (let c = 0; c < 3; c++) { P[c][i] = clamp(v[c]); all.data[i * 4 + c] = P[c][i]; }
    }
    return { all, Y: fromPlane(P[0], img.w, img.h), Cb: fromPlane(P[1], img.w, img.h), Cr: fromPlane(P[2], img.w, img.h) };
  }

  /* ---------- 2. Operasi piksel ---------- */
  /* B boleh berupa citra berukuran sama atau sebuah konstanta. */
  function arithmetic(a, b, op, opt = {}) {
    const k = typeof b === 'number', scale = opt.scale ?? 128;
    return mapRGB(a, (x, i, c) => {
      const y = k ? b : b.data[i + c];
      switch (op) {
        case 'add': return x + y;
        case 'sub': return opt.absolute ? Math.abs(x - y) : x - y;
        case 'mul': return k ? x * y : x * y / 255;
        case 'div': return k ? x / (y || 1) : x / (y || 1) * scale;
      }
    });
  }
  function logic(a, b, op) {
    return mapRGB(a, (x, i, c) => {
      if (op === 'not') return 255 - x;
      const y = b.data[i + c];
      return op === 'and' ? x & y : op === 'or' ? x | y : x ^ y;
    });
  }
  const brightness = (img, b) => mapRGB(img, v => v + b);
  const contrast = (img, a) => mapRGB(img, v => a * (v - 128) + 128);
  const negative = img => mapRGB(img, v => 255 - v);

  /* ---------- Histogram & statistik ---------- */
  function histogram(p) {
    const h = new Array(256).fill(0);
    for (let i = 0; i < p.length; i++) h[p[i]]++;
    return h;
  }
  function cdf(h) {
    const n = h.reduce((a, b) => a + b, 0);
    let s = 0;
    return h.map(v => (s += v) / n);
  }
  function stats(p) {
    const h = histogram(p), n = p.length;
    let mean = 0, v = 0, ent = 0, min = 255, max = 0;
    for (let i = 0; i < 256; i++) {
      if (!h[i]) continue;
      mean += i * h[i] / n;
      ent -= (h[i] / n) * Math.log2(h[i] / n);
      if (i < min) min = i;
      if (i > max) max = i;
    }
    for (let i = 0; i < 256; i++) v += (i - mean) ** 2 * h[i] / n;
    return { min, max, mean, std: Math.sqrt(v), entropy: ent };
  }
  function otsu(p) {
    const h = histogram(p), n = p.length;
    const total = h.reduce((s, v, i) => s + i * v, 0);
    let w0 = 0, sum0 = 0, best = -1, T = 0;
    for (let t = 0; t < 256; t++) {
      w0 += h[t]; sum0 += t * h[t];
      const w1 = n - w0;
      if (!w0 || !w1) continue;
      const between = w0 * w1 * (sum0 / w0 - (total - sum0) / w1) ** 2;
      if (between > best) { best = between; T = t; }
    }
    return T;
  }
  /* Adaptive mean threshold, rata-rata lokal dihitung dengan integral image.
     Di tepi citra, jendela dipotong agar tetap berada di dalam citra. */
  function adaptiveThreshold(img, size, C) {
    const { w, h } = img, p = grayPlane(img), W = w + 1;
    const I = new Float64Array(W * (h + 1));
    for (let y = 0; y < h; y++) {
      let row = 0;
      for (let x = 0; x < w; x++) {
        row += p[y * w + x];
        I[(y + 1) * W + x + 1] = I[y * W + x + 1] + row;
      }
    }
    const r = size >> 1, out = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
      const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      const sum = I[y1 * W + x1] - I[y0 * W + x1] - I[y1 * W + x0] + I[y0 * W + x0];
      out[y * w + x] = p[y * w + x] > sum / ((x1 - x0) * (y1 - y0)) - C ? 255 : 0;
    }
    return fromPlane(out, w, h);
  }

  /* ---------- 3. Metode histogram ---------- */
  function stretchLUT(p, clip = 0) {
    const h = histogram(p), limit = p.length * clip / 100;
    let lo = 0, hi = 255, s = 0;
    while (lo < 255 && s + h[lo] <= limit) s += h[lo++];
    s = 0;
    while (hi > 0 && s + h[hi] <= limit) s += h[hi--];
    return Array.from({ length: 256 }, (_, r) => hi > lo ? clamp((r - lo) * 255 / (hi - lo)) : r);
  }
  function stretch(img, clip, perChannel) {
    if (!perChannel) {
      const p = grayPlane(img), lut = stretchLUT(p, clip);
      return fromPlane(p.map(v => lut[v]), img.w, img.h);
    }
    const luts = [0, 1, 2].map(c => stretchLUT(plane(img, c), clip));
    return mapRGB(img, (v, i, c) => luts[c][v]);
  }
  /* z = G^-1(T(r)): cari z yang CDF-nya paling dekat dengan CDF r. */
  function matchLUT(src, ref) {
    const T = cdf(histogram(src)), G = cdf(histogram(ref));
    return T.map(s => {
      let z = 0, best = Infinity;
      for (let k = 0; k < 256; k++) {
        const d = Math.abs(G[k] - s);
        if (d < best - 1e-12) { best = d; z = k; }
      }
      return z;
    });
  }
  function match(img, ref, perChannel) {
    if (!perChannel) {
      const p = grayPlane(img), lut = matchLUT(p, grayPlane(ref));
      return fromPlane(p.map(v => lut[v]), img.w, img.h);
    }
    const luts = [0, 1, 2].map(c => matchLUT(plane(img, c), plane(ref, c)));
    return mapRGB(img, (v, i, c) => luts[c][v]);
  }

  /* ---------- 4. Transformasi geometri (pemetaan mundur) ---------- */
  function sample(img, x, y, interp) {
    const { w, h, data } = img;
    if (x < -0.5 || y < -0.5 || x >= w - 0.5 || y >= h - 0.5) return null;
    if (interp === 'nearest') {
      const i = (Math.floor(y + 0.5) * w + Math.floor(x + 0.5)) * 4;
      return [data[i], data[i + 1], data[i + 2]];
    }
    const x0 = Math.floor(x), y0 = Math.floor(y), a = x - x0, b = y - y0;
    const X0 = Math.max(0, x0), X1 = Math.min(w - 1, x0 + 1), Y0 = Math.max(0, y0), Y1 = Math.min(h - 1, y0 + 1);
    return [0, 1, 2].map(c =>
      data[(Y0 * w + X0) * 4 + c] * (1 - a) * (1 - b) + data[(Y0 * w + X1) * 4 + c] * a * (1 - b) +
      data[(Y1 * w + X0) * 4 + c] * (1 - a) * b + data[(Y1 * w + X1) * 4 + c] * a * b);
  }
  function warp(img, W, H, inverse, interp) {
    const out = create(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [sx, sy] = inverse(x, y), v = sample(img, sx, sy, interp);
      if (v) out.data.set([clamp(v[0]), clamp(v[1]), clamp(v[2])], (y * W + x) * 4);
    }
    return out;
  }
  const translate = (img, tx, ty) => warp(img, img.w, img.h, (x, y) => [x - tx, y - ty], 'nearest');
  function rotate(img, deg, interp, expand) {
    const t = deg * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
    const W = expand ? Math.ceil(Math.abs(img.w * c) + Math.abs(img.h * s) - 1e-9) : img.w;
    const H = expand ? Math.ceil(Math.abs(img.w * s) + Math.abs(img.h * c) - 1e-9) : img.h;
    const cx = (img.w - 1) / 2, cy = (img.h - 1) / 2, CX = (W - 1) / 2, CY = (H - 1) / 2;
    /* sudut positif = berlawanan arah jarum jam (sumbu y layar ke bawah) */
    return warp(img, W, H, (x, y) => [
      c * (x - CX) - s * (y - CY) + cx,
      s * (x - CX) + c * (y - CY) + cy], interp);
  }
  function scale(img, sx, sy, interp) {
    const W = Math.max(1, Math.round(img.w * sx)), H = Math.max(1, Math.round(img.h * sy));
    return warp(img, W, H, (x, y) => [
      Math.min(img.w - 1, Math.max(0, (x + 0.5) / sx - 0.5)),
      Math.min(img.h - 1, Math.max(0, (y + 0.5) / sy - 0.5))], interp);
  }
  const flip = (img, mode) => warp(img, img.w, img.h, (x, y) => [
    mode === 'v' ? x : img.w - 1 - x,
    mode === 'h' ? y : img.h - 1 - y], 'nearest');

  /* ---------- Fitur pilihan: perbaikan intensitas ---------- */
  const gamma = (img, g) => {
    const lut = Array.from({ length: 256 }, (_, r) => clamp(255 * Math.pow(r / 255, g)));
    return mapRGB(img, v => lut[v]);
  };
  /* gamma otomatis: memetakan rata-rata kecerahan ke 0.5 */
  function autoGamma(img) {
    const m = stats(grayPlane(img)).mean / 255;
    return Math.min(4, Math.max(0.25, Math.log(0.5) / Math.log(Math.min(0.99, Math.max(0.01, m)))));
  }
  function equalizeLUT(p) {
    const h = histogram(p), n = p.length;
    let s = 0;
    const acc = h.map(v => s += v), min = acc.find(v => v > 0);
    return acc.map((v, r) => n === min ? r : clamp((v - min) / (n - min) * 255));
  }
  /* Citra warna: hanya luminansi (Y) yang diekualisasi, Cb dan Cr dipertahankan. */
  function equalize(img) {
    const Y = grayPlane(img), lut = equalizeLUT(Y), out = create(img.w, img.h), d = img.data;
    for (let i = 0; i < Y.length; i++) {
      const [, cb, cr] = rgbToYCbCrPixel(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      const rgb = ycbcrToRgbPixel(lut[Y[i]], cb, cr);
      for (let c = 0; c < 3; c++) out.data[i * 4 + c] = clamp(rgb[c]);
    }
    return out;
  }

  const api = {
    clamp, create, mapRGB, fromPlane, plane, grayPlane, grayscale, threshold, hsv, rgbToHsvPixel,
    ycbcr, rgbToYCbCrPixel, arithmetic, logic, brightness, contrast, negative, histogram, cdf,
    stats, otsu, adaptiveThreshold, stretch, stretchLUT, match, matchLUT, translate, rotate,
    scale, flip, gamma, autoGamma, equalize, equalizeLUT
  };
  root.PCD = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
