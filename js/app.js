/* app.js - antarmuka. Setiap fitur = satu entri pada daftar OPS. */
(function () {
  'use strict';
  const P = window.PCD, K = window.Compress;
  const $ = s => document.querySelector(s);
  const src = { A: null, B: null };
  const MAX_SIDE = 800;

  /* ---------- parameter ---------- */
  const R = (id, label, min, max, value, step = 1) => ({ id, label, type: 'range', min, max, value, step });
  const S = (id, label, options) => ({ id, label, type: 'select', options, value: options[0][0] });
  const C = (id, label, value = false) => ({ id, label, type: 'check', value });
  const interp = S('interp', 'Interpolasi', [['bilinear', 'Bilinear'], ['nearest', 'Nearest neighbor']]);
  const orig = () => ({ title: 'Citra asli', img: src.A, hist: true });

  /* Citra B diubah ukurannya mengikuti citra A */
  const B = () => P.scale(src.B, src.A.w / src.B.w, src.A.h / src.B.h, 'bilinear');

  const OPS = [
    /* ===== Konversi warna ===== */
    { g: 'Konversi warna', id: 'gray', name: 'Grayscale',
      desc: 'Menggabungkan tiga kanal menjadi satu nilai keabuan dengan bobot sesuai kepekaan mata (paling peka terhadap hijau).',
      f: 'Y = 0.299 R + 0.587 G + 0.114 B',
      run: () => [orig(), { title: 'Grayscale', img: P.grayscale(src.A), hist: true }] },
    { g: 'Konversi warna', id: 'biner', name: 'Biner (thresholding)',
      desc: 'Citra keabuan dipisah menjadi hitam dan putih berdasarkan satu nilai ambang T.',
      f: 'g(x,y) = 255 jika Y(x,y) > T, selain itu 0',
      params: [R('T', 'Ambang T', 0, 255, 128)],
      run: p => [orig(), { title: 'Biner, T = ' + p.T, img: P.threshold(src.A, p.T), hist: true }] },
    { g: 'Konversi warna', id: 'hsv', name: 'HSV',
      desc: 'Memisahkan warna (Hue), kejenuhan (Saturation) dan kecerahan (Value). H 0–360° dan S,V 0–1 diskalakan ke 0–255 agar bisa ditampilkan.',
      f: 'V = max(R,G,B)      S = (V − min)/V  (0 jika V = 0)\nH = 60 × ((G−B)/Δ mod 6) jika V=R;  60 × ((B−R)/Δ + 2) jika V=G;  60 × ((R−G)/Δ + 4) jika V=B',
      run: () => { const r = P.hsv(src.A); return [orig(), { title: 'Gabungan HSV (warna semu)', img: r.all }, { title: 'Kanal H', img: r.H, hist: true }, { title: 'Kanal S', img: r.S, hist: true }, { title: 'Kanal V', img: r.V, hist: true }]; } },
    { g: 'Konversi warna', id: 'ycbcr', name: 'YCbCr',
      desc: 'Memisahkan luminansi (Y) dari krominansi biru (Cb) dan merah (Cr). Dipakai pada JPEG dan video.',
      f: 'Y  =       0.299 R    + 0.587 G    + 0.114 B\nCb = 128 − 0.168736 R − 0.331264 G + 0.5 B\nCr = 128 + 0.5 R      − 0.418688 G − 0.081312 B',
      run: () => { const r = P.ycbcr(src.A); return [orig(), { title: 'Gabungan YCbCr (warna semu)', img: r.all }, { title: 'Kanal Y', img: r.Y, hist: true }, { title: 'Kanal Cb', img: r.Cb, hist: true }, { title: 'Kanal Cr', img: r.Cr, hist: true }]; } },

    /* ===== Operasi piksel ===== */
    { g: 'Operasi piksel', id: 'arit', name: 'Aritmetika',
      desc: 'Operasi per piksel antara citra A dan citra B (atau konstanta). Hasil di luar 0–255 dipotong (clipping).',
      f: 'tambah: A + B      kurang: A − B  (atau |A − B|)\nkali:   A × B / 255  (konstanta: A × k)\nbagi:   A / B × s    (konstanta: A / k); pembagi 0 dianggap 1',
      params: [S('op', 'Operasi', [['add', 'Penjumlahan'], ['sub', 'Pengurangan'], ['mul', 'Perkalian'], ['div', 'Pembagian']]),
        S('with', 'Operand', [['img', 'Citra B'], ['const', 'Konstanta k']]),
        R('k', 'k (tambah/kurang)', 0, 255, 50), R('m', 'k (kali/bagi)', 0.1, 4, 1.5, 0.1), R('s', 's (bagi citra)', 1, 255, 128), C('absolute', 'Selisih mutlak')],
      run: p => {
        const useImg = p.with === 'img', b = useImg ? B() : (p.op === 'mul' || p.op === 'div' ? p.m : p.k);
        const out = { title: 'Hasil', img: P.arithmetic(src.A, b, p.op, { scale: p.s, absolute: p.absolute }), hist: true };
        return useImg ? [orig(), { title: 'Citra B (disamakan ukurannya)', img: b }, out] : [orig(), out];
      } },
    { g: 'Operasi piksel', id: 'logika', name: 'Logika',
      desc: 'Operasi bit pada nilai 8-bit. Dengan citra biner, hasilnya mudah dibaca sebagai operasi himpunan (irisan, gabungan, komplemen).',
      f: 'AND: A & B    OR: A | B    XOR: A ^ B    NOT: 255 − A',
      params: [S('op', 'Operasi', [['and', 'AND'], ['or', 'OR'], ['not', 'NOT'], ['xor', 'XOR']]), C('bin', 'Binerkan dulu (T = 128)')],
      run: p => {
        let a = src.A, b = B();
        if (p.bin) { a = P.threshold(a, 128); b = P.threshold(b, 128); }
        const list = [{ title: 'A', img: a }];
        if (p.op !== 'not') list.push({ title: 'B', img: b });
        return list.concat({ title: p.op.toUpperCase(), img: P.logic(a, b, p.op), hist: true });
      } },
    { g: 'Operasi piksel', id: 'bright', name: 'Brightness',
      desc: 'Menggeser seluruh intensitas. Histogram bergeser ke kanan (lebih terang) atau kiri (lebih gelap).',
      f: 'g = clip(f + b)', params: [R('b', 'b', -255, 255, 50)],
      run: p => [orig(), { title: 'b = ' + p.b, img: P.brightness(src.A, p.b), hist: true }] },
    { g: 'Operasi piksel', id: 'contrast', name: 'Contrast',
      desc: 'Merentangkan (a > 1) atau merapatkan (a < 1) intensitas di sekitar titik tengah 128.',
      f: 'g = clip(a × (f − 128) + 128)', params: [R('a', 'a', 0, 3, 1.5, 0.1)],
      run: p => [orig(), { title: 'a = ' + p.a, img: P.contrast(src.A, p.a), hist: true }] },
    { g: 'Operasi piksel', id: 'neg', name: 'Image negative',
      desc: 'Membalik intensitas. Berguna untuk melihat detail terang pada latar gelap, misalnya citra medis.',
      f: 'g = 255 − f',
      run: () => [orig(), { title: 'Negatif', img: P.negative(src.A), hist: true }] },
    { g: 'Operasi piksel', id: 'global', name: 'Global thresholding',
      desc: 'Satu ambang untuk seluruh citra, diatur manual atau dihitung dengan metode Otsu (memaksimalkan varians antarkelas).',
      f: 'σ²_B(T) = w0(T) w1(T) [μ0(T) − μ1(T)]²      T* = argmax σ²_B(T)',
      params: [C('otsu', 'Otsu otomatis', true), R('T', 'Ambang manual', 0, 255, 128)],
      run: p => { const T = p.otsu ? P.otsu(P.grayPlane(src.A)) : p.T;
        return [{ title: 'Grayscale', img: P.grayscale(src.A), hist: true }, { title: (p.otsu ? 'Otsu' : 'Manual') + ', T = ' + T, img: P.threshold(src.A, T), hist: true }]; } },
    { g: 'Operasi piksel', id: 'adaptive', name: 'Adaptive thresholding',
      desc: 'Ambang dihitung per piksel dari rata-rata tetangganya, sehingga tahan terhadap pencahayaan tidak merata.',
      f: 'T(x,y) = rata-rata jendela N×N − C        g = 255 jika f > T(x,y), selain itu 0',
      params: [R('n', 'Ukuran jendela N', 3, 99, 31, 2), R('C', 'C', -30, 30, 7)],
      run: p => [{ title: 'Grayscale', img: P.grayscale(src.A), hist: true },
        { title: 'Pembanding: global Otsu', img: P.threshold(src.A, P.otsu(P.grayPlane(src.A))) },
        { title: 'Adaptif', img: P.adaptiveThreshold(src.A, p.n, p.C), hist: true }] },

    /* ===== Histogram ===== */
    { g: 'Histogram', id: 'hist', name: 'Analisis histogram',
      desc: 'Histogram menunjukkan sebaran intensitas. Versi ternormalisasi menyatakan peluang tiap tingkat keabuan, sehingga bisa dibandingkan antar citra beda ukuran.',
      f: 'h(r_k) = n_k        p(r_k) = n_k / (M × N)        Σ p(r_k) = 1',
      run: () => [{ title: 'Grayscale', img: P.grayscale(src.A), hist: true },
        { title: 'RGB', img: src.A, hist: 'rgb' },
        { title: 'Ternormalisasi', img: P.grayscale(src.A), hist: 'norm' }] },
    { g: 'Histogram', id: 'match', name: 'Histogram matching',
      desc: 'Mengubah sebaran intensitas citra A agar menyerupai citra referensi B, melalui fungsi distribusi kumulatif (CDF). Untuk hasil yang bermakna, pilih foto (misalnya Kucing) sebagai Citra B.',
      f: 's = T(r) = CDF_A(r)        z = argmin_z | CDF_B(z) − s |',
      params: [C('rgb', 'Per kanal RGB')],
      run: p => [{ title: 'Sumber (A)', img: p.rgb ? src.A : P.grayscale(src.A), hist: p.rgb ? 'rgb' : true },
        { title: 'Referensi (B)', img: p.rgb ? src.B : P.grayscale(src.B), hist: p.rgb ? 'rgb' : true },
        { title: 'Hasil matching', img: P.match(src.A, src.B, p.rgb), hist: p.rgb ? 'rgb' : true }] },
    { g: 'Histogram', id: 'stretch', name: 'Histogram stretching',
      desc: 'Merentangkan intensitas terendah–tertinggi ke 0–255. Persentase clip membuang piksel ekstrem (outlier) sebelum merentang.',
      f: 's = (r − r_min) / (r_max − r_min) × 255',
      params: [R('clip', 'Clip tiap ujung (%)', 0, 10, 1, 0.5), C('rgb', 'Per kanal RGB')],
      run: p => [{ title: 'Sebelum', img: p.rgb ? src.A : P.grayscale(src.A), hist: p.rgb ? 'rgb' : true },
        { title: 'Sesudah', img: P.stretch(src.A, p.clip, p.rgb), hist: p.rgb ? 'rgb' : true }] },

    /* ===== Geometri ===== */
    { g: 'Transformasi geometri', id: 'translasi', name: 'Translasi',
      desc: 'Menggeser posisi piksel. Area tanpa sumber diisi hitam.', f: "x' = x + tx        y' = y + ty",
      params: [R('tx', 'tx', -400, 400, 80), R('ty', 'ty', -400, 400, 50)],
      run: p => [orig(), { title: 'Hasil', img: P.translate(src.A, p.tx, p.ty) }] },
    { g: 'Transformasi geometri', id: 'rotasi', name: 'Rotasi',
      desc: 'Memutar citra terhadap pusatnya (sudut positif = berlawanan arah jarum jam). Dihitung dengan pemetaan mundur agar tidak ada lubang.',
      f: 'x = cosθ (x\'−cx\') − sinθ (y\'−cy\') + cx\ny = sinθ (x\'−cx\') + cosθ (y\'−cy\') + cy',
      params: [R('deg', 'Sudut (°)', -180, 180, 30), interp, C('expand', 'Perbesar kanvas', true)],
      run: p => [orig(), { title: p.deg + '°', img: P.rotate(src.A, p.deg, p.interp, p.expand) }] },
    { g: 'Transformasi geometri', id: 'scaling', name: 'Scaling',
      desc: 'Memperbesar atau memperkecil. Nearest neighbor cepat tetapi bergerigi; bilinear lebih halus.',
      f: "x' = sx × x        y' = sy × y",
      params: [R('sx', 'sx', 0.1, 3, 1.5, 0.1), R('sy', 'sy', 0.1, 3, 1.5, 0.1), interp],
      run: p => [orig(), { title: 'Hasil', img: P.scale(src.A, p.sx, p.sy, p.interp) }] },
    { g: 'Transformasi geometri', id: 'flip', name: 'Flipping',
      desc: 'Mencerminkan citra.', f: "horizontal: x' = W−1−x      vertikal: y' = H−1−y",
      params: [S('mode', 'Arah', [['h', 'Horizontal'], ['v', 'Vertikal'], ['b', 'Keduanya']])],
      run: p => [orig(), { title: 'Hasil', img: P.flip(src.A, p.mode) }] },

    /* ===== Perbaikan citra (fitur pilihan) ===== */
    { g: 'Perbaikan citra (pilihan)', id: 'banding', name: 'Gamma vs Equalization',
      desc: 'Membandingkan dua metode perbaikan intensitas: Gamma Correction (kurva pangkat yang diatur pengguna) dan Histogram Equalization (otomatis dari CDF citra). Coba sampel "Kopi (kurang cahaya)" dan "Bulan (kontras rendah)".',
      f: 'Gamma:         s = 255 × (r/255)^γ            (γ < 1 mencerahkan, γ > 1 menggelapkan)\nEqualization:  s = round( (cdf(r) − cdf_min) / (M×N − cdf_min) × 255 )   pada kanal Y',
      params: [C('auto', 'Gamma otomatis', true), R('g', 'γ manual', 0.2, 3, 0.6, 0.05)],
      run: p => {
        const g = p.auto ? P.autoGamma(src.A) : p.g;
        return [orig(), { title: 'Gamma correction, γ = ' + g.toFixed(2), img: P.gamma(src.A, g), hist: true },
          { title: 'Histogram equalization', img: P.equalize(src.A), hist: true }];
      },
      extra: outs => table(['Citra', 'Rata-rata', 'Std. deviasi (kontras)', 'Entropi (bit)', 'Piksel 0 atau 255'],
        outs.map(o => { const y = P.grayPlane(o.img), s = P.stats(y), h = P.histogram(y);
          return [o.title, s.mean.toFixed(1), s.std.toFixed(1), s.entropy.toFixed(3), ((h[0] + h[255]) / y.length * 100).toFixed(2) + '%']; })) },

    /* ===== Kompresi (bonus) ===== */
    { g: 'Pemampatan (bonus)', id: 'lossless', name: 'RLE vs Huffman',
      desc: 'Dua metode lossless pada citra grayscale: data hasil dekompresi identik dengan aslinya.',
      f: 'rasio = ukuran asli / ukuran terkompresi        entropi H = −Σ p log2 p  (batas bawah bit/piksel Huffman)',
      params: [C('bin', 'Pakai citra biner (Otsu)')],
      run: p => {
        let img = P.grayscale(src.A);
        if (p.bin) img = P.threshold(img, P.otsu(P.plane(img, 0)));
        return [{ title: 'Citra yang dimampatkan', img, hist: true }];
      },
      extra: outs => {
        const d = P.plane(outs[0].img, 0), n = d.length;
        const rle = K.rleEncode(d), h = K.huffman(d);
        const back = K.rleDecode(rle), okR = back.length === n && back.every((v, i) => v === d[i]);
        const okH = K.huffmanRoundTrip(d, h.codes);
        const row = (name, bytes, ok) => [name, bytes.toLocaleString('id-ID'), (n / bytes).toFixed(2) + ' : 1', (bytes * 8 / n).toFixed(2), ok];
        const top = [...h.freq].sort((a, b) => b[1] - a[1]).slice(0, 8);
        return table(['Metode', 'Ukuran (byte)', 'Rasio', 'Bit/piksel', 'Dekompresi identik'],
          [row('Tanpa kompresi', n, '-'), row('RLE', rle.length, okR ? 'Ya' : 'Tidak'), row('Huffman', h.bytes, okH ? 'Ya' : 'Tidak')]) +
          `<small>Entropi citra: ${P.stats(d).entropy.toFixed(3)} bit/piksel. Panjang kode Huffman rata-rata: ${h.avg.toFixed(3)} bit/piksel.</small><h3>8 simbol paling sering</h3>` +
          table(['Nilai piksel', 'Frekuensi', 'Kode Huffman'], top.map(([s, f]) => [s, f.toLocaleString('id-ID'), h.codes.get(s)]));
      } },
    { g: 'Pemampatan (bonus)', id: 'dct', name: 'DCT + kuantisasi',
      desc: 'Metode lossy inti JPEG: citra dibagi blok 8×8, diubah ke domain frekuensi, lalu koefisien dibagi tabel kuantisasi dan dibulatkan. Ukuran dihitung dengan pengodean run-length + Huffman gaya JPEG.',
      f: 'F(u,v) = α(u) α(v) Σx Σy f(x,y) cos[(2x+1)uπ/16] cos[(2y+1)vπ/16]\nFq(u,v) = round( F(u,v) / Q(u,v) )        PSNR = 10 log10(255² / MSE)',
      params: [R('q', 'Kualitas', 1, 100, 50)],
      run: p => {
        const y = P.grayPlane(src.A), w = src.A.w, h = src.A.h;
        const r = K.dct(y, w, h, p.q, { bx: (w >> 4) * 8, by: (h >> 4) * 8 });
        const img = P.fromPlane(r.plane, w, h);
        const diff = P.fromPlane(y.map((v, i) => Math.min(255, Math.abs(v - r.plane[i]) * 8)), w, h);
        return [{ title: 'Grayscale asli', img: P.fromPlane(y, w, h) }, { title: 'Rekonstruksi, kualitas ' + p.q, img }, { title: 'Selisih × 8', img: diff, r, y }];
      },
      extra: (outs, p) => {
        const { r, y } = outs[2], q = K.quality(y, r.plane), n = y.length, d = r.detail;
        const grid = (title, a, dp = 0) => `<div><b>${title}</b><table>${Array.from({ length: 8 }, (_, i) => '<tr>' + a.slice(i * 8, i * 8 + 8).map(v => `<td>${(+v.toFixed(dp) || 0).toFixed(dp)}</td>`).join('') + '</tr>').join('')}</table></div>`;
        return table(['Kualitas', 'Ukuran (byte)', 'Rasio', 'Bit/piksel', 'MSE', 'PSNR (dB)', 'Koefisien nol'],
          [[p.q, r.bytes.toLocaleString('id-ID'), (n / r.bytes).toFixed(2) + ' : 1', (r.bytes * 8 / n).toFixed(2), q.mse.toFixed(2), q.psnr.toFixed(2), (r.zeroRatio * 100).toFixed(1) + '%']]) +
          (d ? `<div class="blocks scroll">${grid('Blok 8×8 asli', d.original)}${grid('Koefisien DCT', d.F)}${grid('Tabel kuantisasi Q', d.Q)}${grid('Terkuantisasi', d.q)}${grid('Rekonstruksi', d.rec)}</div>` : '');
      } }
  ];

  /* ---------- tampilan ---------- */
  function table(head, rows) {
    return `<div class="scroll"><table><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  function draw(canvas, img) {
    canvas.width = img.w; canvas.height = img.h;
    canvas.getContext('2d').putImageData(new ImageData(img.data, img.w, img.h), 0, 0);
  }
  function drawHist(canvas, img, mode) {
    const W = 512, H = 220, ctx = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    const series = mode === 'rgb'
      ? [['#e0484d', P.plane(img, 0)], ['#2f9e57', P.plane(img, 1)], ['#3b76d9', P.plane(img, 2)]]
      : [['#7d8c87', P.grayPlane(img)]];
    const hists = series.map(([, p]) => P.histogram(p));
    const peak = Math.max(...hists.flat()), n = img.w * img.h;
    hists.forEach((h, s) => {
      ctx.fillStyle = series[s][0];
      ctx.globalAlpha = mode === 'rgb' ? 0.6 : 1;
      h.forEach((v, i) => { const bh = v / peak * (H - 24); ctx.fillRect(i * 2, H - bh, 2, bh); });
    });
    ctx.globalAlpha = 1; ctx.fillStyle = '#7d8c87'; ctx.font = '18px system-ui';
    ctx.fillText(mode === 'norm' ? 'p maks = ' + (peak / n).toFixed(4) : 'maks = ' + peak + ' piksel', 6, 18);
    ctx.textAlign = 'right'; ctx.fillText('0 … 255', W - 6, 18);
  }

  let current = OPS[0];
  const values = {};

  function render() {
    const op = current, p = values[op.id];
    const box = $('#outputs'), extra = $('#extra');
    box.textContent = ''; extra.textContent = '';
    if (!src.A || !src.B) return;
    const outs = op.run(p);
    outs.forEach(o => {
      const fig = document.createElement('figure');
      fig.innerHTML = '<figcaption><span></span><button type="button">Unduh PNG</button></figcaption><canvas class="img"></canvas>';
      fig.querySelector('span').textContent = o.title;
      const cv = fig.querySelector('canvas');
      draw(cv, o.img);
      fig.querySelector('button').onclick = () => cv.toBlob(b => {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(b); a.download = op.id + '.png'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      });
      if (o.hist) {
        const h = document.createElement('canvas'); h.className = 'hist';
        drawHist(h, o.img, o.hist);
        const s = P.stats(P.grayPlane(o.img));
        const info = document.createElement('small');
        info.textContent = `${o.img.w}×${o.img.h} · min ${s.min} · maks ${s.max} · rata-rata ${s.mean.toFixed(1)} · std ${s.std.toFixed(1)} · entropi ${s.entropy.toFixed(2)}`;
        fig.append(h, info);
      }
      box.append(fig);
    });
    if (op.extra) extra.innerHTML = op.extra(outs, p);
  }

  let timer;
  const later = () => { clearTimeout(timer); timer = setTimeout(render, 80); };

  function select(op) {
    current = op;
    document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.id === op.id));
    $('#title').textContent = op.name;
    $('#desc').textContent = op.desc;
    $('#formula').textContent = op.f;
    const box = $('#params'); box.textContent = '';
    const v = values[op.id] ||= Object.fromEntries((op.params || []).map(p => [p.id, p.value]));
    (op.params || []).forEach(p => {
      const label = document.createElement('label');
      const el = document.createElement(p.type === 'select' ? 'select' : 'input');
      el.name = p.id;
      if (p.type === 'select') p.options.forEach(([val, text]) => el.add(new Option(text, val)));
      else if (p.type === 'range') Object.assign(el, { type: 'range', min: p.min, max: p.max, step: p.step });
      else el.type = 'checkbox';
      if (p.type === 'check') el.checked = v[p.id]; else el.value = v[p.id];
      const out = document.createElement('output');
      if (p.type === 'range') out.textContent = v[p.id];
      el.addEventListener('input', () => {
        v[p.id] = p.type === 'check' ? el.checked : p.type === 'range' ? Number(el.value) : el.value;
        if (p.type === 'range') out.textContent = v[p.id];
        later();
      });
      label.append(p.label, el);
      if (p.type === 'range') label.append(out);
      box.append(label);
    });
    render();
  }

  /* ---------- sumber citra ---------- */
  function load(slot, url, done) {
    const im = new Image();
    im.onload = () => {
      const k = Math.min(1, MAX_SIDE / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // latar PNG transparan
      ctx.drawImage(im, 0, 0, c.width, c.height);
      src[slot] = { w: c.width, h: c.height, data: ctx.getImageData(0, 0, c.width, c.height).data };
      draw($('#thumb' + slot), src[slot]);
      done && done();
      render();
    };
    im.onerror = () => alert('Berkas tidak bisa dibaca sebagai gambar.');
    im.src = url;
  }
  const names = Object.keys(window.SAMPLES);
  ['A', 'B'].forEach((slot, i) => {
    const sel = $('#sample' + slot);
    names.forEach(n => sel.add(new Option(n, n)));
    sel.value = names[i === 0 ? 0 : names.length - 1];
    sel.onchange = () => load(slot, window.SAMPLES[sel.value]);
    $('#file' + slot).onchange = e => {
      const f = e.target.files[0];
      if (!f) return;
      const url = URL.createObjectURL(f);
      load(slot, url, () => URL.revokeObjectURL(url));
    };
    sel.onchange();
  });

  let group = '';
  OPS.forEach(op => {
    if (op.g !== group) { const h = document.createElement('h3'); h.textContent = group = op.g; $('#nav').append(h); }
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = op.name; b.dataset.id = op.id;
    b.onclick = () => select(op);
    $('#nav').append(b);
  });
  select(OPS[0]);
})();
