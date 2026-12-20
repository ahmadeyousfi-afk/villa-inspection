// يبني ملف PDF بمقاس A4 داخل الجهاز: نص عربي حقيقي (HarfBuzz) وليس صورة للصفحة.
// كل القياسات بالمليمتر من أعلى يسار الصفحة، وأحجام الخط بالنقطة.
window.buildReport = (() => {
  const L = window.PDFLib, PT = 72 / 25.4, W = 210, H = 297, M = 16, CW = W - 2 * M, R = W - M;
  const C = { ink: '#2a2420', sand: '#d9c5a7', mute: '#6f665f', line: '#dcdad5', paper: '#f5f5f3', white: '#ffffff', red: '#e0261b', soft: '#e4dccf', rule: '#8d806c' };
  const P = {
    h: { name: 'عالية', bg: '#a62a1f', dot: '#d8503f', note: 'تمس السلامة أو تسرب المياه، أو تحتاج تشخيصًا قبل غيرها' },
    m: { name: 'متوسطة', bg: '#8c5d0c', dot: '#dca240', note: 'خلل في الاستخدام أو التركيب يلزم إصلاحه' },
    l: { name: 'عادية', bg: '#56666b', dot: '#9fb0b5', note: 'تشطيب أو نظافة' },
  };
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const dateText = s => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(s || ''); return m ? `${+m[3]} ${MONTHS[m[2] - 1]} ${m[1]}` : ''; };
  const plural = n => n === 1 ? 'ملاحظة واحدة' : n === 2 ? 'ملاحظتان' : n % 100 >= 3 && n % 100 <= 10 ? `${n} ملاحظات` : `${n} ملاحظة`;
  const num = v => String(Math.round(v * 1000) / 1000);
  const rgb = h => [1, 3, 5].map(i => num(parseInt(h.slice(i, i + 2), 16) / 255)).join(' ');
  const hex4 = n => n.toString(16).padStart(4, '0');
  const bytes = async u => { const r = await fetch(u); if (!r.ok) throw Error(`تعذر تحميل ${u}`); return new Uint8Array(await r.arrayBuffer()); };
  const sum = (a, f) => a.reduce((q, x) => q + f(x), 0);

  // رمز مثل 1174-B ينقلب داخل السطر العربي، فنعزله ونبقي ترتيبه
  const AR = /[\u0600-\u06ff]/, dirOf = s => AR.test(s) ? undefined : 'ltr', iso = s => s && !AR.test(s) ? `\u2066${s}\u2069` : s;

  // ---------- الخطوط ----------
  const FONT = { T: ['alexandria-200', 'Alexandria-ExtraLight'], D: ['alexandria-300', 'Alexandria-Light'], N: ['plex-400', 'IBMPlexSansArabic'], B: ['plex-600', 'IBMPlexSansArabic-SemiBold'] };
  let env;
  const load = () => env ||= (async () => {
    const [wasm, cover, band, strip, ...data] = await Promise.all(['vendor/hb.wasm', 'img/cover.jpg', 'img/band.jpg', 'img/strip.jpg', ...Object.values(FONT).map(f => `fonts/${f[0]}.ttf`)].map(bytes));
    const mod = await createHarfBuzz({ wasmBinary: wasm }), fonts = {};
    // hb.js لا يصدّر هذه النوافذ على الذاكرة، وتتبدل إن كبرت الذاكرة
    for (const [n, T] of [["HEAPU8", Uint8Array], ["HEAPU32", Uint32Array], ["HEAP32", Int32Array], ["HEAPF32", Float32Array]]) if (!mod[n]) Object.defineProperty(mod, n, { get: () => new T(mod.wasmMemory.buffer) });
    const hb = hbjs(mod);
    Object.keys(FONT).forEach((k, i) => {
      const face = hb.createFace(hb.createBlob(data[i]), 0);
      const table = n => { const a = face.reference_table(n); return new DataView(a.buffer, a.byteOffset, a.byteLength); };
      const nh = table('hhea').getUint16(34), hm = table('hmtx'), ng = table('maxp').getUint16(4);
      const adv = Array.from({ length: ng }, (_, g) => hm.getUint16(Math.min(g, nh - 1) * 4));
      fonts[k] = { font: hb.createFont(face), data: data[i], adv, upem: face.upem, cache: new Map() };
    });
    return { hb, fonts, img: { cover, band, strip }, bidi: bidi_js() };
  })().catch(e => { env = null; throw e; });

  const clean = s => String(s ?? '').replace(/[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D]/gu, m => /[©®™]/.test(m) ? m : '').replace(/\r/g, '').replace(/[^\S\n]+/g, ' ').trim();

  async function build(rep, getPhoto, progress = () => {}) {
    const { hb, fonts, img, bidi } = await load();
    const used = { T: new Map(), D: new Map(), N: new Map(), B: new Map() };

    const shape = (k, text, rtl) => {
      const F = fonts[k], key = (rtl ? 'r' : 'l') + text; let v = F.cache.get(key);
      if (!v) {
        const b = hb.createBuffer(); b.addText(text); b.setClusterLevel(1); b.guessSegmentProperties(); b.setDirection(rtl ? 'rtl' : 'ltr');
        hb.shape(F.font, b); const g = b.json().filter(x => x.g); b.destroy();
        const starts = [...new Set(g.map(x => x.cl))].sort((a, z) => a - z);
        g.forEach(x => { x.u = text.slice(x.cl, starts[starts.indexOf(x.cl) + 1] ?? text.length); });
        v = { g, w: sum(g, x => x.ax) / F.upem }; F.cache.set(key, v);
      }
      return v;
    };
    // تقسيم السطر إلى مقاطع حسب الاتجاه، ثم ترتيبها كما تُرى
    const runs = (k, text, base = 'rtl') => {
      const lv = bidi.getEmbeddingLevels(text, base).levels, out = [];
      for (let i = 0, j; i < text.length; i = j) { for (j = i + 1; j < text.length && lv[j] === lv[i]; j++); out.push({ l: lv[i], s: text.slice(i, j) }); }
      for (let m = Math.max(0, ...out.map(r => r.l)); m > 0; m--)
        for (let i = 0; i < out.length; i++) if (out[i].l >= m) { let j = i; while (j < out.length && out[j].l >= m) j++; out.splice(i, j - i, ...out.slice(i, j).reverse()); i = j; }
      return out.map(r => shape(k, r.s, r.l % 2 === 1));
    };
    const width = (k, s, text, base) => text ? sum(runs(k, text, base), r => r.w) * s / PT : 0;
    const wrap = (text, k, s, w) => {
      const out = [], sp = width(k, s, ' ');
      for (const par of clean(text).split('\n')) {
        let line = '', lw = 0;
        for (let word of par.split(' ').filter(Boolean)) {
          let ww = width(k, s, word);
          while (ww > w && word.length > 1) { // كلمة أطول من السطر، مثل رابط
            let n = word.length - 1; while (n > 1 && width(k, s, word.slice(0, n)) > w) n--;
            if (line) out.push(line); out.push(word.slice(0, n)); line = ''; lw = 0; word = word.slice(n); ww = width(k, s, word);
          }
          if (line && lw + sp + ww > w) { out.push(line); line = ''; lw = 0; }
          lw += (line ? sp : 0) + ww; line += (line ? ' ' : '') + word;
        }
        if (line) out.push(line);
      }
      return out;
    };
    // فقرة مقيسة مسبقًا: ارتفاعها معروف قبل رسمها، فلا يُقص شيء
    const para = (text, k, s, w, { lh = 1.5, color = C.ink, align = 'r', base } = {}) => {
      const lines = wrap(text, k, s, w), step = s * lh / PT;
      return { h: lines.length * step, n: lines.length, draw: (p, x, y) => lines.forEach((t, i) => write(p, t, k, s, x, y + i * step + step / 2 + s * .33 / PT, { color, align, base })) };
    };
    const cut = (lines, n) => lines.length > n ? [...lines.slice(0, n - 1), lines[n - 1] + '…'] : lines;

    // ---------- أوامر الرسم ----------
    const pages = []; let pg;
    const X = x => num(x * PT), Y = y => num((H - y) * PT);
    const makePage = bg => { const p = { o: [], img: new Set() }; rect(p, 0, 0, W, H, bg || C.paper); return p; };
    const newPage = bg => { pg = makePage(bg); pages.push(pg); return pg; };
    const rect = (p, x, y, w, h, c) => p.o.push(`${rgb(c)} rg ${X(x)} ${Y(y + h)} ${num(w * PT)} ${num(h * PT)} re f`);
    const line = (p, x1, x2, y, c = C.line, t = .2) => p.o.push(`${rgb(c)} RG ${num(t * PT)} w ${X(x1)} ${Y(y)} m ${X(x2)} ${Y(y)} l S`);
    const dot = (p, x, y, r, c) => {
      const k = r * .5523, pt = (a, b) => `${X(x + a)} ${Y(y + b)}`;
      p.o.push(`${rgb(c)} rg ${pt(r, 0)} m ${pt(r, k)} ${pt(k, r)} ${pt(0, r)} c ${pt(-k, r)} ${pt(-r, k)} ${pt(-r, 0)} c ${pt(-r, -k)} ${pt(-k, -r)} ${pt(0, -r)} c ${pt(k, -r)} ${pt(r, -k)} ${pt(r, 0)} c f`);
    };
    const write = (p, text, k, s, x, y, { color = C.ink, align = 'r', base } = {}) => {
      if (!text) return;
      const F = fonts[k], rs = runs(k, text, base), w = sum(rs, r => r.w) * s / PT, q = 1000 / F.upem, out = [];
      const x0 = align === 'r' ? x - w : align === 'c' ? x - w / 2 : x;
      let tj = '', hex = '', rise = 0, pend = 0;
      const endHex = () => { if (hex) tj += `<${hex}>`; hex = ''; }, endTj = () => { endHex(); if (tj) out.push(`[${tj}] TJ`); tj = ''; };
      const kern = () => { if (Math.abs(pend) > .01) { endHex(); tj += num(-pend) + ' '; } pend = 0; };
      for (const r of rs) for (const g of r.g) {
        if (!used[k].get(g.g)) used[k].set(g.g, g.u);
        pend += g.dx * q; kern();
        if (g.dy !== rise) { endTj(); rise = g.dy; out.push(`${num(rise / F.upem * s)} Ts`); }
        hex += hex4(g.g); pend += (g.ax - g.dx - F.adv[g.g]) * q;
      }
      endTj(); if (rise) out.push('0 Ts');
      p.o.push(`BT ${rgb(color)} rg /${k} ${s} Tf 1 0 0 1 ${X(x0)} ${Y(y)} Tm ${out.join(' ')} ET`);
    };
    const image = (p, im, x, y, w, h, clip) => {
      p.img.add(im); const [cx, cy, cw, ch] = clip || [x, y, w, h];
      p.o.push(`q ${X(cx)} ${Y(cy + ch)} ${num(cw * PT)} ${num(ch * PT)} re W n ${num(w * PT)} 0 0 ${num(h * PT)} ${X(x)} ${Y(y + h)} cm /${im.name} Do Q`);
    };
    const coverFit = (p, im, x, y, w, h) => { const k = Math.max(w / im.w, h / im.h), iw = im.w * k, ih = im.h * k; image(p, im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih, [x, y, w, h]); };
    const frame = (p, m, x, y, w, h) => { // أركان حمراء حول موضع العيب
      const a = x + m.x * w, b = y + m.y * h, c = a + m.w * w, d = b + m.h * h, k = Math.min(6, (c - a) / 3, (d - b) / 3);
      const s = [[a, b + k, a, b, a + k, b], [c - k, b, c, b, c, b + k], [c, d - k, c, d, c - k, d], [a + k, d, a, d, a, d - k]]
        .map(q => `${X(q[0])} ${Y(q[1])} m ${X(q[2])} ${Y(q[3])} l ${X(q[4])} ${Y(q[5])} l`).join(' ');
      p.o.push(`${rgb(C.white)} RG ${num(1.3 * PT)} w ${s} S ${rgb(C.red)} RG ${num(.7 * PT)} w ${s} S`);
    };

    // ---------- البيانات ----------
    const doc = await L.PDFDocument.create({ updateMetadata: false });
    let ni = 0; const embed = async b => { const e = await doc.embedJpg(b); return { e, w: e.width, h: e.height, name: 'I' + ++ni }; };
    const art = { cover: await embed(img.cover), band: await embed(img.band), strip: await embed(img.strip) };
    const v = Object.fromEntries(Object.entries(rep.v).map(([k, x]) => [k, typeof x === 'string' ? clean(x) : x]));
    const rank = { h: 0, m: 1, l: 2 };
    const secs = rep.sections.filter(s => s.items.length).map((s, i) => ({
      no: i + 1, name: clean(s.name) || 'قسم آخر',
      items: [...s.items].sort((a, b) => rank[a.p] - rank[b.p]).map(x => ({ ...x, id: `${i + 1}.1`, t: clean(x.t) || 'ملاحظة دون عنوان' })),
    }));
    const all = secs.flatMap(s => s.items), want = sum(all, x => x.photos.length);
    let done = 0;
    for (const it of all) {
      const ok = [];
      for (const ph of it.photos) {
        const b = await getPhoto(ph.id); if (b) ok.push({ ...ph, im: await embed(b) }); else it.lost = true;
        progress(++done, want); await new Promise(r => setTimeout(r));
      }
      it.photos = ok;
    }
    const nPhotos = sum(all, x => x.photos.length);
    const stampBytes = rep.stamp && await getPhoto(rep.stamp), stamp = stampBytes && await embed(stampBytes);
    const count = (a, p) => a.filter(x => x.p === p).length;

    // ---------- بطاقات الملاحظات ----------
    const GAP = 3.5, HALF = (CW - GAP) / 2;
    const ST = {
      hi: { id: 28, t: 16, dt: 9, dd: 11, px: 8, py: 6, idf: 'T' },
      full: { id: 16, t: 13, dt: 9, dd: 10.5, px: 7, py: 5, idf: 'D' },
      half: { id: 16, t: 10.5, dt: 8, dd: 9, px: 3.5, py: 3, idf: 'D' },
    };
    const textCol = (it, w, st, cont) => {
      const s = ST[st], half = st === 'half', iw = w - 2 * s.px, parts = [], idH = s.id * 1.15 / PT, top = s.py; let h = top + idH + 1;
      const tagS = half ? 8.5 : 10, tag = (half ? '' : 'أولوية ') + P[it.p].name;
      const add = (o, gap) => { parts.push([o, h]); h += o.h + gap; };
      add(para(it.t + (cont ? ' (تابع)' : ''), 'B', s.t, iw, { lh: 1.45 }), half ? 1.2 : 2.2);
      if (!cont) for (const [k, x, b] of [['المكان', it.place], ['الرصد', it.obs], [clean(it.tool) || 'قراءة الجهاز', it.reading, 1], ['الإجراء', it.a]]) if (clean(x)) {
        add(para(k, 'N', s.dt, iw, { lh: 1.4, color: C.mute }), 0); add(para(x, b ? 'B' : 'N', s.dd, iw), half ? 1 : 1.8);
      }
      return { h: h + s.py - 1, draw: (p, x, y) => {
        const r = x + w - s.px, tw = width('B', tagS, tag) + (half ? 4.4 : 7), th = tagS * 1.65 / PT;
        write(p, it.id, s.idf, s.id, r, y + top + idH * .78, { color: it.p === 'h' ? P.h.bg : C.ink, base: 'ltr' });
        rect(p, x + s.px, y + top + (idH - th) / 2, tw, th, P[it.p].bg);
        write(p, tag, 'B', tagS, x + s.px + tw / 2, y + top + idH / 2 + tagS * .3 / PT, { color: C.white, align: 'c' });
        for (const [o, dy] of parts) o.draw(p, r, y + dy);
      } };
    };
    const asp = ph => Math.min(2.6, Math.max(.42, ph.im.w / ph.im.h));
    const shot = (p, ph, x, y, w, h) => { coverFit(p, ph.im, x, y, w, h); if (ph.mark) frame(p, ph.mark, x, y, w, h); };
    const cap = (ph, w) => clean(ph.d) ? para(ph.d, 'N', 8.5, w - 3, { lh: 1.45, color: C.mute }) : { h: 0, draw() {} };
    const capH = cs => { const m = Math.max(...cs.map(c => c.h)); return m ? m + 2.2 : 0; };

    const halfCard = it => { // صورة طولية واحدة ونص قصير: بطاقتان في الصف
      const ph = it.photos[0]; if (it.p === 'h' || it.photos.length !== 1 || asp(ph) > .95) return null;
      const pw = 41.25, hh = pw / asp(ph), c = cap(ph, pw), t = textCol(it, HALF - pw, 'half'), ph2 = hh + capH([c]);
      return t.h > ph2 + 14 ? null : { h: Math.max(t.h, ph2), draw: (p, x, y, h) => { rect(p, x, y, HALF, h, C.white); shot(p, ph, x + HALF - pw, y, pw, hh); c.draw(p, x + HALF - 1.5, y + hh + 1); t.draw(p, x, y); } };
    };
    const mate = (q, a) => q.findIndex(x => x.p === a.p && halfCard(x));
    const card = it => { // تعيد كتلًا متتالية؛ لا تنقسم الملاحظة إلا بين صفوف صورها عند الكثرة
      const ph = it.photos, st = it.p === 'h' ? 'hi' : 'full', g = 1.5, total = sum(ph, asp);
      if (!ph.length) { const t = textCol(it, CW, 'full'); return [{ h: t.h, draw: (p, y) => { rect(p, M, y, CW, t.h, C.white); t.draw(p, M, y); } }]; }
      for (const base of [st === 'hi' ? 78 : 62, 54]) { // الصور يمينًا والنص بجانبها
        const hh = Math.min(base, (ph.length === 1 ? 90 : 114) / total), pw = total * hh + g * (ph.length - 1);
        if (hh < 44 && ph.length > 1 || CW - pw < 60) continue;
        const cs = ph.map(x => cap(x, asp(x) * hh)), t = textCol(it, CW - pw, st), h = Math.max(t.h, hh + capH(cs));
        if (h > 235) break;
        return [{ h, draw: (p, y) => { rect(p, M, y, CW, h, C.white); let x = R; ph.forEach((q, i) => { const w = asp(q) * hh; shot(p, q, x - w, y, w, hh); cs[i].draw(p, x - 1.5, y + hh + 1); x -= w + g; }); t.draw(p, M, y); } }];
      }
      const pad = ST[st].px, iw = CW - 2 * pad, k = Math.max(1, Math.ceil(total * 50 / iw - .15)), rows = [[]]; let acc = 0;
      for (const q of ph) { if (rows.at(-1).length && rows.length < k && acc + asp(q) / 2 > total / k * rows.length) rows.push([]); rows.at(-1).push(q); acc += asp(q); }
      const t = textCol(it, CW, st), ct = textCol(it, CW, 'full', true);
      return rows.map((row, i) => {
        const hh = Math.min(74, (iw - g * (row.length - 1)) / sum(row, asp)), cs = row.map(x => cap(x, asp(x) * hh)), rh = hh + capH(cs) + (i === rows.length - 1 ? pad : 2.5);
        const body = (p, y, head) => {
          const y0 = y + (head ? head.h : 0); rect(p, M, y - (head ? 0 : .1), CW, y0 - y + rh + (head ? 0 : .1), C.white); if (head) head.draw(p, M, y);
          let x = R - pad; row.forEach((q, j) => { const w = asp(q) * hh; shot(p, q, x - w, y0, w, hh); cs[j].draw(p, x - 1.5, y0 + hh + 1); x -= w + g; });
        };
        return i ? { h: rh, hTop: rh + ct.h, draw: (p, y, atTop) => body(p, y, atTop && ct) } : { h: rh + t.h, draw: (p, y) => body(p, y, t) };
      });
    };
    const rowsOf = items => {
      const out = [], q = [...items];
      while (q.length) {
        const a = q.shift(), ha = halfCard(a), j = ha ? mate(q, a) : -1;
        if (j >= 0) { const hb2 = halfCard(q.splice(j, 1)[0]), h = Math.max(ha.h, hb2.h); out.push([{ h, draw: (p, y) => { ha.draw(p, M + HALF + GAP, y, h); hb2.draw(p, M, y, h); } }]); }
        else out.push(card(a));
      }
      return out;
    };
    // اقتران البطاقات قد يقدّم ملاحظة على أخرى، فيأتي الترقيم حسب ترتيب الظهور
    for (const s of secs) {
      const q = [...s.items], order = [];
      while (q.length) { const a = q.shift(), j = halfCard(a) ? mate(q, a) : -1; order.push(a); if (j >= 0) order.push(q.splice(j, 1)[0]); }
      order.forEach((x, j) => { x.id = `${s.no}.${j + 1}`; }); s.items = order;
    }
    const lost = all.filter(x => x.lost).map(x => `${x.id} ${x.t}`);

    const secHead = (p, s, y, big, label) => {
      const ns = big ? 30 : 24, ts = big ? 20 : 17, nw = width('T', ns, String(s.no)), lw = width('N', 10, label);
      write(p, String(s.no), 'T', ns, R, y, { color: C.sand });
      write(p, cut(wrap(s.name, 'D', ts, CW - nw - lw - 14), 1)[0], 'D', ts, R - nw - 5, y, { color: C.white });
      write(p, label, 'N', 10, M, y, { color: C.white, align: 'l' });
    };

    // ---------- الغلاف ----------
    newPage('#0e0e0e'); image(pg, art.cover, 0, 0, W, H);
    write(pg, 'تقرير فحص فيلا', 'D', 30, 190, 46, { color: C.white });
    const where = [v.project, v.city].filter(Boolean).join('، ');
    if (v.villa) {
      let s = 170; while (s > 20 && width('T', s, v.villa) > 168) s -= 2;
      write(pg, v.villa, 'T', s, 191, 54 + s * .74 / PT, { color: C.sand, base: dirOf(v.villa) }); para(where, 'N', 15, 168, { color: C.white }).draw(pg, 190, 64 + s * .74 / PT);
    } else para(where, 'N', 17, 168, { color: C.white }).draw(pg, 190, 54);
    const facts = [['العميل', v.client], ['الفاحص', v.inspector], ['تاريخ الفحص', dateText(v.date)], ['الإصدار', v.status], ['رقم التقرير', v.number, 'ltr']].filter(x => x[1]);
    facts.forEach(([k, x, base = dirOf(x)], i) => {
      const xr = i % 2 ? 98 : 190, y = 277 - (Math.ceil(facts.length / 2) - Math.floor(i / 2)) * 21;
      line(pg, xr - 78, xr, y, C.rule); write(pg, k, 'N', 9.5, xr, y + 6.5, { color: C.sand });
      let s = 13; while (s > 8 && wrap(x, 'B', s, 78).length > 1) s -= .5;
      write(pg, cut(wrap(x, 'B', s, 78), 1)[0], 'B', s, xr, y + 13.4, { color: C.white, base });
    });

    // ---------- الملاحظات: تُرسم أولًا لمعرفة أرقام الصفحات ----------
    const sumPg = newPage(), find = [], BOTTOM = 279.5; let y = 0;
    const open = (s, label) => { find.push(newPage()); image(pg, art.strip, 0, 0, W, 52, [0, 0, W, 28]); secHead(pg, s, 20, true, label); y = 36; };
    secs.forEach((s, si) => rowsOf(s.items).forEach((blocks, j) => {
      const h0 = blocks[0].h;
      if (j === 0) {
        if (si === 0 || y + 22.5 + h0 > BOTTOM) open(s, plural(s.items.length));
        else { y += 1.5; image(pg, art.strip, 0, y - 18, W, 52, [0, y, W, 16]); secHead(pg, s, y + 10.8, false, plural(s.items.length)); y += 21; }
        s.pg = pg;
      } else if (y + h0 > BOTTOM) open(s, 'تابع');
      blocks.forEach((b, i) => {
        const brk = i > 0 && y + b.h > BOTTOM; if (brk) open(s, 'تابع');
        b.draw(pg, y, brk); y += brk ? b.hTop : b.h;
      });
      y += GAP;
    }));

    // ---------- الخلاصة ----------
    image(sumPg, art.band, 0, 0, W, 122); write(sumPg, 'الخلاصة', 'D', 17, R, 24, { color: C.sand }); write(sumPg, 'قرار الفاحص', 'N', 11, R, 38, { color: C.sand });
    let ds = 33, dp = null; const decide = () => para(v.decision || 'لم يُحدد بعد', 'D', ds, CW, { lh: 1.4, color: C.white });
    while ((dp = decide()).n > (ds > 24 ? 1 : 2) && ds > 14) ds--;
    dp.draw(sumPg, R, 41);
    ['h', 'm', 'l'].forEach((k, i) => {
      const cw = (CW - 16) / 3, xr = R - i * (cw + 8); line(sumPg, xr - cw, xr, 75, C.rule);
      write(sumPg, String(count(all, k)), 'T', 36, xr, 90, { color: C.white }); dot(sumPg, xr - 1.5, 96.6, 1.5, P[k].dot);
      write(sumPg, 'أولوية ' + P[k].name, 'B', 11, xr - 5, 98, { color: C.white }); para(P[k].note, 'N', 9, cw, { color: C.soft }).draw(sumPg, xr, 101);
    });
    const high = all.filter(x => x.p === 'h'), pick = high.length ? high : all.slice(0, 4), shown = pick.slice(0, 8);
    write(sumPg, high.length ? 'ما يُعالج أولًا' : all.length ? 'أبرز الملاحظات' : 'لم تُسجل ملاحظات في هذا الفحص', 'D', 15, R, 136);
    if (pick.length > 8) write(sumPg, `تُعرض 8 من ${pick.length}، والبقية في أقسامها`, 'N', 9.5, M, 136, { color: C.mute, align: 'l' });
    const big = shown.length <= 4, cols = big ? 2 : shown.length <= 6 ? 3 : 4, tw = (CW - 4 * (cols - 1)) / cols, th = big ? 44 : 41;
    shown.forEach((x, i) => {
      const xl = R - (i % cols) * (tw + 4) - tw, yy = 142 + Math.floor(i / cols) * 68, ts = big ? 11.5 : 10, step = ts * 1.45 / PT;
      rect(sumPg, xl, yy, tw, th, '#e6e1d9');
      if (x.photos[0]) coverFit(sumPg, x.photos[0].im, xl, yy, tw, th); else write(sumPg, 'دون صورة', 'N', 9, xl + tw / 2, yy + th / 2, { color: C.mute, align: 'c' });
      const idw = width('B', ts, x.id, 'ltr') + 2, ls = cut(wrap(x.t, 'B', ts, tw - idw - 2), 2), y1 = yy + th + 5.6;
      write(sumPg, x.id, 'B', ts, xl + tw, y1, { color: P[x.p].bg, base: 'ltr' }); ls.forEach((t, n) => write(sumPg, t, 'B', ts, xl + tw - idw, y1 + n * step));
      cut(wrap(x.a, 'N', 9, tw - 2), 2).forEach((t, n) => write(sumPg, t, 'N', 9, xl + tw, y1 + ls.length * step + .2 + n * 4.6, { color: C.mute }));
    });

    // ---------- بيانات الفحص ----------
    const info = [makePage()], late = []; let ip = info[0], iy = 60;
    image(ip, art.strip, 0, 0, W, 52); write(ip, 'بيانات الفحص', 'D', 27, R, 45, { color: C.white });
    const room = h => { if (iy + h > 277) { ip = makePage(); info.push(ip); iy = 20; } };
    const put = (h, draw, gap = 0) => { room(h); draw(ip, iy); iy += h + gap; };
    const h2 = (t, next) => { room(9 + next); put(9, (p, q) => write(p, t, 'D', 15, R, q + 6)); };
    const kw = (CW - 12) / 2;
    const kv = a => a.filter(x => clean(x[1])).map(([k, x, base]) => { const o = para(x, 'B', 10.5, kw - 32, { base: base || dirOf(x) }); return { k, o, h: Math.max(o.h, 5.6) + 2.2 }; });
    const shots = nPhotos === 1 ? 'صورة واحدة من الموقع' : nPhotos === 2 ? 'صورتان من الموقع' : nPhotos ? `${nPhotos} ${nPhotos <= 10 ? 'صور' : 'صورة'} من الموقع` : '';
    const KA = kv([['اسم العميل', v.client], ['جوال العميل', v.phone, 'ltr'], ['رقم الفيلا', v.villa], ['رقم القطعة', v.plot], ['نموذج الفيلا', v.model], ['المساحة', v.area], ['عدد الأدوار', v.floors], ['عمر المبنى', v.age], ['المشروع أو الحي', v.project], ['المدينة', v.city]]);
    const KB = kv([['الاسم', v.inspector], ['الصفة', v.role], ['رقم الاعتماد', v.license, 'ltr'], ['رقم التواصل', v.iphone, 'ltr'], ['تاريخ الفحص', dateText(v.date)], ['رقم التقرير', v.number, 'ltr'], ['أجهزة الفحص', [...(v.devices || []), v.otherDevices].filter(Boolean).join('، ')], ['التوثيق', shots]]);
    put(11 + Math.max(sum(KA, x => x.h), sum(KB, x => x.h)), (p, y0) => [[KA, 'العميل والعقار', R], [KB, 'الفاحص والفحص', M + kw]].forEach(([a, t, xr]) => {
      if (!a.length) return; write(p, t, 'D', 15, xr, y0 + 6); let q = y0 + 11;
      for (const r of a) { write(p, r.k, 'N', 10.5, xr, q + 5, { color: C.mute }); r.o.draw(p, xr - 32, q + 1); q += r.h; line(p, xr - kw, xr, q); }
    }), 8);
    if (v.summary) { const o = para(v.summary, 'N', 10.5, CW, { lh: 1.65 }); h2('رأي الفاحص', o.h); put(o.h, (p, q) => o.draw(p, R, q), 7); }
    if (secs.length) {
      const max = Math.max(...secs.map(s => s.items.length)), mid = { color: C.mute, align: 'c' };
      h2(`توزيع الملاحظات (${all.length})`, 14);
      put(6, (p, q) => { write(p, 'القسم', 'N', 9, R, q + 4, { color: C.mute }); write(p, 'العدد', 'N', 9, M + 26, q + 4, mid); write(p, 'الصفحة', 'N', 9, M + 8, q + 4, mid); line(p, M, R, q + 6); });
      for (const s of secs) put(7.2, (p, q) => {
        write(p, String(s.no), 'B', 10, R, q + 5, { color: C.mute }); write(p, cut(wrap(s.name, 'N', 10, 50), 1)[0], 'N', 10, R - 6, q + 5);
        let x = R - 62; for (const k of ['h', 'm', 'l']) { const w = count(s.items, k) / max * 76; if (w) { rect(p, x - w + .25, q + 2.4, w - .5, 2.6, P[k].bg); x -= w; } }
        write(p, String(s.items.length), 'N', 10, M + 26, q + 5, { align: 'c' }); line(p, M, R, q + 7.2);
        late.push(() => write(p, String(2 + info.length + find.indexOf(s.pg) + 1), 'N', 10, M + 8, q + 5, { align: 'c' }));
      });
      put(6, (p, q) => { let x = R; for (const k of ['h', 'm', 'l']) { const t = 'أولوية ' + P[k].name; dot(p, x - 1.3, q + 3.6, 1.3, P[k].bg); write(p, t, 'N', 9, x - 4.2, q + 4.7); x -= width('N', 9, t) + 12; } }, 6);
    }
    const limits = ['يصف حالة العناصر التي أمكن الوصول إليها ومعاينتها في تاريخ الفحص.', 'لا يشمل ما هو مخفي داخل الجدران أو تحت الأرضيات، ولا ما يظهر بعد تاريخ الفحص.', 'لا يُعد تقييمًا لسعر العقار ولا ضمانًا لحالته المستقبلية.', ...(all.some(x => x.photos.some(q => q.mark)) ? ['الإطارات الحمراء على الصور أُضيفت عند إعداد التقرير لبيان موضع الملاحظة.'] : []), 'الأولويات إرشادية، ويُحدد أسلوب الإصلاح وتكلفته بعد معاينة المختص.'].map(t => para(t, 'N', 10, CW - 5, { lh: 1.55 }));
    const limH = 9 + sum(limits, o => o.h + .7), drawLimits = (p, y0) => { write(p, 'حدود التقرير', 'D', 15, R, y0 + 6); let q = y0 + 9; for (const o of limits) { dot(p, R - 1, q + 2.8, .55, C.ink); o.draw(p, R - 5, q); q += o.h + .7; } };
    const limHere = iy + limH <= 280; if (limHere) drawLimits(ip, iy);

    // ---------- متابعة الإصلاح والاعتماد ----------
    let fp, col, colY, lim;
    const fuPage = first => {
      fp = newPage(); col = 0; colY = first ? [48, 48] : [20, 20]; lim = 274;
      if (first) { write(fp, 'متابعة الإصلاح', 'D', 27, R, 30); write(fp, 'تُعبأ عند إعادة الكشف، بعلامة واحدة لكل ملاحظة تم إصلاحها.', 'N', 12, R, 39, { color: C.mute }); }
    };
    fuPage(all.length > 0);
    const air = all.length > 36 ? .6 : 1.5, fu = secs.map(s => ({ s, rows: s.items.map(x => { const o = para(x.t, 'N', 9.6, kw - 16, { lh: 1.45 }); return { x, o, h: o.h + air }; }) }));
    const half = sum(fu, f => 12 + sum(f.rows, r => r.h)) / 2; if (half + 14 < 226) lim = Math.max(100, 48 + half + 10); // موازنة العمودين
    for (const { s, rows } of fu) {
      rows.forEach(({ x, o, h }, i) => {
        let brk = !i; const need = h + (i ? 0 : 7.5 + (rows[1]?.h || 0));
        if (colY[col] + need > (col ? 274 : lim)) { brk = true; if (col) fuPage(false); else col = 1; }
        const xr = col ? M + kw : R;
        if (brk) { write(fp, String(s.no), 'B', 11.5, xr, colY[col] + 5, { color: C.mute }); write(fp, cut(wrap(s.name + (i ? ' (تابع)' : ''), 'B', 11.5, kw - 9), 1)[0], 'B', 11.5, xr - 6, colY[col] + 5); colY[col] += 7.5; }
        const q = colY[col]; fp.o.push(`${rgb('#8d8177')} RG .8 w ${X(xr - 3.8)} ${Y(q + 4.7)} ${num(3.8 * PT)} ${num(3.8 * PT)} re S`);
        write(fp, x.id, 'N', 9.6, xr - 6.2, q + 4, { color: C.mute, base: 'ltr' }); o.draw(fp, xr - 15, q + .5); colY[col] += h; line(fp, xr - kw, xr, colY[col]);
      });
      colY[col] += air * 3;
    }
    let q = Math.max(...colY) + 5;
    if (!limHere) { if (q + limH > (q + limH + 8 > 232 ? 274 : 232)) { newPage(); fp = pg; q = 24; } drawLimits(fp, q); q += limH + 8; }
    late.forEach(f => f()); pages.splice(2, 0, ...info);
    if (q > 236) { newPage(); fp = pg; q = 24; } else if (all.length) q = Math.max(q, 228);
    line(fp, M, R, q, C.ink, .3); write(fp, 'اعتماد الفاحص', 'D', 15, R, q + 9);
    [['الاسم', v.inspector], ['رقم الاعتماد', v.license, 'ltr'], ['التاريخ', dateText(v.date)]].filter(x => x[1]).forEach(([k, x, base], i) => { write(fp, k, 'N', 10.5, R, q + 18 + i * 7, { color: C.mute }); write(fp, x, 'B', 10.5, R - 32, q + 18 + i * 7, { base }); });
    if (stamp) { const k = Math.min(60 / stamp.w, 36 / stamp.h); rect(fp, M, q + 4, stamp.w * k, stamp.h * k, C.white); image(fp, stamp, M, q + 4, stamp.w * k, stamp.h * k); }
    else { line(fp, M, M + 60, q + 32, '#8d8177'); write(fp, 'التوقيع أو الختم', 'N', 9, M + 30, q + 37, { color: C.mute, align: 'c' }); }

    // ---------- التذييل ----------
    const foot = cut(wrap(['تقرير فحص فيلا سكنية', v.villa && `فيلا ${iso(v.villa)}`, v.number && `رقم ${iso(v.number)}`].filter(Boolean).join(' · '), 'N', 8.5, 85), 1)[0];
    pages.forEach((p, i) => { if (!i) return; const o = { color: C.mute }; write(p, foot, 'N', 8.5, R, 287, o); write(p, v.status, 'N', 8.5, 80, 287, { ...o, align: 'c' }); write(p, `${i + 1} / ${pages.length}`, 'N', 8.5, M, 287, { ...o, align: 'l', base: 'ltr' }); });

    // ---------- كتابة الملف ----------
    const cx = doc.context, nm = L.PDFName.of, ref = {}, str = L.PDFString.of, u16 = s => Array.from({ length: s.length }, (_, i) => hex4(s.charCodeAt(i))).join('');
    for (const k of Object.keys(used)) {
      if (!used[k].size) continue;
      const F = fonts[k], name = FONT[k][1], map = [...used[k]].filter(x => x[1]), bf = [];
      for (let i = 0; i < map.length; i += 100) { const c = map.slice(i, i + 100); bf.push(`${c.length} beginbfchar\n${c.map(([g, u]) => `<${hex4(g)}> <${u16(u)}>`).join('\n')}\nendbfchar`); }
      const file = cx.register(cx.flateStream(F.data, { Length1: F.data.length }));
      const desc = cx.register(cx.obj({ Type: 'FontDescriptor', FontName: name, Flags: 4, FontBBox: [-1000, -500, 2000, 1200], ItalicAngle: 0, Ascent: 1000, Descent: -400, CapHeight: 700, StemV: 80, FontFile2: file }));
      const cid = cx.register(cx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: name, CIDSystemInfo: { Registry: str('Adobe'), Ordering: str('Identity'), Supplement: 0 }, FontDescriptor: desc, CIDToGIDMap: 'Identity', W: [0, F.adv.map(a => a * 1000 / F.upem)] }));
      const tu = cx.register(cx.flateStream(`/CIDInit /ProcSet findresource begin 12 dict begin begincmap /CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def /CMapName /Adobe-Identity-UCS def /CMapType 2 def 1 begincodespacerange <0000> <ffff> endcodespacerange\n${bf.join('\n')}\nendcmap CMapName currentdict /CMap defineresource pop end end`));
      ref[k] = cx.register(cx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: name, Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: tu }));
    }
    for (const p of pages) {
      const page = doc.addPage([W * PT, H * PT]);
      page.node.set(nm('Contents'), cx.register(cx.flateStream(p.o.join('\n'))));
      page.node.set(nm('Resources'), cx.obj({ Font: ref, XObject: Object.fromEntries([...p.img].map(i => [i.name, i.e.ref])) }));
    }
    const title = `تقرير فحص فيلا${v.villa ? ' ' + v.villa : ''}${v.project ? ' - ' + v.project : ''}`;
    doc.setTitle(title, { showInWindowTitleBar: true }); if (v.inspector) doc.setAuthor(v.inspector); doc.setLanguage('ar'); doc.setCreationDate(new Date());
    doc.catalog.getOrCreateViewerPreferences().setReadingDirection(L.ReadingDirection.R2L);
    const out = await doc.save();
    return { blob: new Blob([out], { type: 'application/pdf' }), pages: pages.length, name: title.replace(/[\\/:*?"<>|\n]+/g, ' ').slice(0, 110) + '.pdf', lost, notes: all.length, photos: nPhotos };
  }
  return Object.assign(build, { load, plural, dateText });
})();
