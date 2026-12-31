/* compress.js - RLE, Huffman (lossless) dan DCT + kuantisasi (lossy). */
(function (root) {
  'use strict';

  /* ---------- Run-Length Encoding: pasangan (panjang 1..255, nilai) ---------- */
  function rleEncode(p) {
    const out = [];
    for (let i = 0; i < p.length;) {
      let n = 1;
      while (n < 255 && i + n < p.length && p[i + n] === p[i]) n++;
      out.push(n, p[i]);
      i += n;
    }
    return Uint8Array.from(out);
  }
  function rleDecode(e) {
    const out = [];
    for (let i = 0; i < e.length; i += 2) for (let k = 0; k < e[i]; k++) out.push(e[i + 1]);
    return Uint8Array.from(out);
  }

  /* ---------- Huffman ---------- */
  function huffmanCodes(freq) { // freq: Map simbol -> frekuensi
    const nodes = [...freq].map(([s, f]) => ({ s, f }));
    if (nodes.length === 1) return new Map([[nodes[0].s, '0']]);
    while (nodes.length > 1) {
      nodes.sort((a, b) => b.f - a.f);
      const a = nodes.pop(), b = nodes.pop();
      nodes.push({ f: a.f + b.f, l: a, r: b });
    }
    const codes = new Map();
    (function walk(n, c) {
      if (!n.l) return codes.set(n.s, c);
      walk(n.l, c + '0'); walk(n.r, c + '1');
    })(nodes[0], '');
    return codes;
  }
  const count = arr => {
    const m = new Map();
    for (const v of arr) m.set(v, (m.get(v) || 0) + 1);
    return m;
  };
  function huffman(p) {
    const freq = count(p), codes = huffmanCodes(freq);
    let bits = 0;
    for (const [s, f] of freq) bits += f * codes.get(s).length;
    /* ukuran = data terkode + tabel panjang kode kanonik (256 byte) */
    return { freq, codes, bits, bytes: Math.ceil(bits / 8) + 256, avg: bits / p.length };
  }
  function huffmanRoundTrip(p, codes) {
    const inverse = new Map([...codes].map(([s, c]) => [c, s]));
    const stream = Array.from(p, v => codes.get(v)).join('');
    let cur = '', k = 0;
    for (const bit of stream) {
      cur += bit;
      if (inverse.has(cur)) {
        if (inverse.get(cur) !== p[k++]) return false;
        cur = '';
      }
    }
    return k === p.length;
  }

  /* ---------- DCT 8x8 + kuantisasi ---------- */
  const Q50 = [
    16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55,
    14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62,
    18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92,
    49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
  function qTable(quality) {
    const S = quality < 50 ? Math.floor(5000 / quality) : 200 - 2 * quality;
    return Q50.map(q => Math.min(255, Math.max(1, Math.floor((q * S + 50) / 100))));
  }
  const COS = [];
  for (let u = 0; u < 8; u++) {
    COS.push([]);
    for (let x = 0; x < 8; x++)
      COS[u].push(Math.sqrt((u ? 2 : 1) / 8) * Math.cos((2 * x + 1) * u * Math.PI / 16));
  }
  /* F = C f C^T, dan kebalikannya f = C^T F C */
  function transform(block, inverse) {
    const tmp = new Array(64), out = new Array(64);
    const k = (i, j) => inverse ? COS[j][i] : COS[i][j];
    for (let y = 0; y < 8; y++) for (let u = 0; u < 8; u++) {
      let s = 0;
      for (let x = 0; x < 8; x++) s += block[y * 8 + x] * k(u, x);
      tmp[y * 8 + u] = s;
    }
    for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) {
      let s = 0;
      for (let y = 0; y < 8; y++) s += tmp[y * 8 + u] * k(v, y);
      out[v * 8 + u] = s;
    }
    return out;
  }
  const ZIGZAG = [];
  for (let s = 0; s < 15; s++) {
    const cells = [];
    for (let y = 0; y < 8; y++) { const x = s - y; if (x >= 0 && x < 8) cells.push(y * 8 + x); }
    if (s % 2 === 0) cells.reverse();
    ZIGZAG.push(...cells);
  }
  const bitLen = v => v === 0 ? 0 : Math.floor(Math.log2(Math.abs(v))) + 1;

  function dct(p, w, h, quality, pick) {
    const Q = qTable(quality), out = new Uint8ClampedArray(w * h);
    const dcSym = [], acSym = [];
    let prevDC = 0, extra = 0, zeros = 0, total = 0, detail = null;
    for (let by = 0; by < h; by += 8) for (let bx = 0; bx < w; bx += 8) {
      const block = new Array(64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)
        block[y * 8 + x] = p[Math.min(h - 1, by + y) * w + Math.min(w - 1, bx + x)] - 128;
      const F = transform(block, false);
      const q = F.map((v, i) => Math.round(v / Q[i]));
      const rec = transform(q.map((v, i) => v * Q[i]), true);
      for (let y = 0; y < 8 && by + y < h; y++) for (let x = 0; x < 8 && bx + x < w; x++)
        out[(by + y) * w + bx + x] = Math.round(rec[y * 8 + x] + 128);

      /* pengodean entropi gaya JPEG: DC diferensial, AC (run, size) */
      const diff = q[0] - prevDC; prevDC = q[0];
      dcSym.push(bitLen(diff)); extra += bitLen(diff);
      let run = 0;
      for (let i = 1; i < 64; i++) {
        const v = q[ZIGZAG[i]];
        if (v === 0) { run++; continue; }
        while (run > 15) { acSym.push(0xF0); run -= 16; }
        acSym.push(run * 16 + bitLen(v)); extra += bitLen(v); run = 0;
      }
      if (run) acSym.push(0x00); // End Of Block
      zeros += q.filter(v => v === 0).length; total += 64;
      if (pick && bx === pick.bx && by === pick.by)
        detail = { original: block.map(v => v + 128), F, Q, q, rec: rec.map(v => Math.max(0, Math.min(255, Math.round(v + 128)))) };
    }
    let bits = extra, table = 0;
    for (const sym of [dcSym, acSym]) {
      const h2 = huffman(sym);
      bits += h2.bits;
      table += 16 + h2.freq.size;
    }
    return { plane: out, bytes: Math.ceil(bits / 8) + table + 64, zeroRatio: zeros / total, detail };
  }

  function quality(a, b) {
    let se = 0;
    for (let i = 0; i < a.length; i++) se += (a[i] - b[i]) ** 2;
    const mse = se / a.length;
    return { mse, psnr: mse === 0 ? Infinity : 10 * Math.log10(255 * 255 / mse) };
  }

  const api = { rleEncode, rleDecode, huffman, huffmanRoundTrip, qTable, transform, dct, quality, ZIGZAG };
  root.Compress = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
