{
  const $ = s => document.querySelector(s), app = $('#app');
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const PRI = { h: 'عالية', m: 'متوسطة', l: 'عادية' }, { plural, dateText } = buildReport;
  const inClaude = typeof window.claude?.use === 'function';
  const downloads = inClaude ? window.claude.use('downloads').catch(() => null) : null;
  // متاح داخل رابط Claude فقط: الرابط العام لا يملك وصولًا إلى نموذج ذكاء اصطناعي
  let ai = null, aiImages = false, aiBusy = null;
  if (inClaude) window.claude.use('sample').then(async s => { if (!s) return; try { aiImages = !!(await s.limits())?.images; } catch { aiImages = false; } ai = s; if (shown === 'note') draw(true); }).catch(() => {});

  // أقسام التقرير، ولكل قسم ملاحظات جاهزة: العنوان، الإجراء، الأولوية
  const SECTIONS = {
    'الخزان والسباكة والصرف': [['ميول تصريف المياه', 'مراجعة الميول كاملة وتصحيح ما يلزم.', 'h'], ['رجوع المياه في كراسي دورات المياه', 'مراجعة الوزن والميول ومعالجة الرجوع.', 'h'], ['عزل مدخل الخزان', 'تنفيذ العزل عند مدخل الخزان.', 'h'], ['منسوب الصفاية غير موزون', 'وزن الصفاية وضبط منسوبها.', 'm'], ['صفاية المغاسل لا تعمل', 'ضبط المغاسل وإصلاح الصفاية.', 'm'], ['فلاتر البزبوز غير مركّبة', 'تركيب الفلاتر الناقصة.', 'm'], ['نظافة الخزان وتعقيمه', 'تنظيف الخزان وتعقيمه.', 'm'], ['نظافة الصفايات', 'تنظيف الصفايات.', 'l']],
    'السطح والعزل': [['رطوبة تحت بلاط السطح', 'تحديد مصدر الرطوبة ومعالجته.', 'h'], ['الفوم العازل دون طلاء', 'طلاء الفوم العازل.', 'm'], ['فواصل التمدد', 'تركيب فواصل التمدد.', 'm'], ['جلسة سور السطح غير موزونة', 'وزن جلسة السور.', 'm'], ['فتحات غير مغلقة حول المواسير', 'إغلاق الفتحات حول المواسير.', 'm']],
    'الكهرباء': [['نظام التأريض (الإيرث) لا يعمل', 'إصلاح التأريض وإعادة اختباره.', 'h'], ['علبة كهرباء مفتوحة وسلك مكشوف', 'استكمال التركيب وتغطية العلبة.', 'h'], ['تثبيت لوحة القواطع', 'مراجعة تثبيت اللوحة وإغلاق محيطها.', 'm'], ['فراغ حول مفتاح الكهرباء', 'إغلاق الفراغ ومعالجة الجدار حول المفتاح.', 'm']],
    'الأبواب': [['باب الكراج لا يعمل', 'إصلاح باب الكراج وتجربته.', 'm'], ['قفل الباب الخارجي', 'مراجعة القفل واستكمال توصيله.', 'm'], ['أقفال الأبواب', 'مراجعة الأقفال.', 'm'], ['مسامير الأبواب', 'مراجعة المسامير.', 'm'], ['أبواب خشب متضررة', 'حصر الأبواب المتضررة وإصلاحها أو استبدالها.', 'm'], ['تشطيب الأبواب', 'مراجعة التشطيب.', 'l']],
    'الشبابيك': [['منسوب الشبابيك غير موزون', 'وزن منسوب الشبابيك.', 'm'], ['تطبيل في جلسات الشبابيك', 'معالجة الجلسات المطبّلة.', 'm'], ['فراغ حول الشباك دون سيليكون', 'تركيب السيليكون حول الشباك.', 'm'], ['أقفال الشبابيك', 'مراجعة الأقفال.', 'm'], ['سلك الناموس غير مكتمل', 'استكمال تركيب سلك الناموس.', 'm'], ['غطاء المسمار ناقص', 'تركيب بصمة (غطاء) المسمار.', 'l'], ['نظافة الشبابيك', 'تنظيف الشبابيك ومجاريها.', 'l']],
    'البلاط والأرضيات': [['تطبيل في البلاط', 'مراجعة البلاط كاملًا ومعالجة المتضرر.', 'm'], ['تسنين في البلاط', 'مراجعة المناسيب ومعالجة التسنين.', 'm'], ['بلاط مكسّر', 'مراجعة البلاط المكسّر وتغييره.', 'm'], ['منسوب الإنترلوك', 'مراجعة الميزان مع منسوب الإنترلوك.', 'm'], ['السكلو (النعلة) مكسّر', 'تغيير السكلو المكسّر.', 'l'], ['نقص في الترويبة', 'مراجعة الترويبة كاملة.', 'l']],
    'الجدران والدهانات': [['تشققات (كركات) في الجدار', 'تحديد نوع التشققات وسببها قبل معالجتها.', 'h'], ['تطبيل في اللياسة', 'فحص اللياسة بالطرق ومعالجة المواضع المطبّلة.', 'm'], ['لياسة غير مكتملة', 'استكمال اللياسة.', 'l'], ['الزوايا', 'تعديل الزوايا.', 'l'], ['الدهانات', 'تعديل الدهانات.', 'l']],
  };
  const DEVICES = ['كاميرا حرارية', 'فاحص أفياش', 'ميزان ليزر', 'جهاز قياس الرطوبة'];
  const DECISIONS = ['مقبولة', 'مقبولة بعد إصلاح الملاحظات', 'غير مقبولة ويُعاد الكشف'];
  const SELF = ['inspector', 'role', 'iphone', 'license', 'city', 'devices']; // تُحفظ للتقرير التالي

  // خيارات يضيفها الفاحص بنفسه، وتبقى على جهازه لكل التقارير
  const OWN = { devices: { base: DEVICES, max: 40, add: 'جهاز آخر', hint: 'اكتب اسم الجهاز' }, decision: { base: DECISIONS, max: 60, add: 'قرار آخر', hint: 'اكتب نص القرار' },
    room: { base: ['المجلس', 'الصالة', 'المطبخ', 'غرفة نوم', 'دورة مياه', 'المدخل', 'الدرج', 'الكراج', 'الحوش', 'المخزن'], max: 40, add: 'مكان آخر', hint: 'مثال: غرفة الغسيل' },
    section: { base: Object.keys(SECTIONS), max: 40, add: 'قسم آخر', hint: 'مثال: التكييف' } };
  const FLOORS = ['الأرضي', 'الأول', 'الثاني', 'السطح', 'الخارج'];
  let own = { devices: [], decision: [], room: [], section: [], defects: [] };
  const options = k => [...new Set([...OWN[k].base, ...own[k], ...(k === 'section' ? rep.sections.map(s => s.name) : k === 'room' ? [note?.room] : [rep.v[k]].flat()).filter(Boolean)])];
  const saveOwn = () => db.put('kv', 'own', JSON.parse(JSON.stringify(own))).catch(() => warn('تعذر حفظ الخيار على هذا الجهاز، لكنه باقٍ في هذا التقرير.'));
  const select = (k, t, on) => { if (k === 'decision') rep.v.decision = on ? t : rep.v.decision === t ? '' : rep.v.decision; else { const d = new Set(rep.v.devices); on ? d.add(t) : d.delete(t); rep.v.devices = options('devices').filter(x => d.has(x)); } };
  const addOwn = (k, text) => {
    const t = text.replace(/\s+/g, ' ').trim().slice(0, OWN[k].max); if (!t) return false;
    if (!OWN[k].base.includes(t) && !own[k].includes(t)) { own[k].push(t); saveOwn(); }
    if (k === 'decision') rep.v.decision = t; else if (k === 'room') note.room = t; else if (k === 'section') setSection(t); else if (!rep.v.devices.includes(t)) rep.v.devices = [...rep.v.devices, t];
    touch(); return true;
  };
  // ما كُتب ولم يُضغط له «إضافة» لا يضيع عند الانتقال أو الإصدار
  const commitOwn = () => { if (rep) for (const k in OWN) { const i = document.getElementById('own-' + k); if (i && (note || !['room', 'section'].includes(k)) && addOwn(k, i.value)) i.value = ''; } };
  const adopt = r => { // تقارير قديمة كُتبت فيها الأجهزة الأخرى نصًا واحدًا
    for (const t of (r.v.otherDevices || '').split(/[،,]/).map(x => x.trim()).filter(Boolean)) if (!r.v.devices.includes(t)) r.v.devices.push(t);
    r.v.otherDevices = ''; r.inbox ||= []; return r;
  };
  const picker = k => { const o = OWN[k], multi = k === 'devices'; return `<div class="chips" ${multi ? '' : 'role="radiogroup"'}>${options(k).map(t => { const l = `<label><input type="${multi ? 'checkbox' : 'radio'}" name="${k}" ${multi ? `data-dev="${esc(t)}"` : `data-k="decision" value="${esc(t)}"`} ${(multi ? rep.v.devices.includes(t) : rep.v.decision === t) ? 'checked' : ''}>${esc(t)}</label>`; return o.base.includes(t) ? l : `<span class="own">${l}<button type="button" data-rmown="${k}" data-t="${esc(t)}" aria-label="حذف ${esc(t)}">حذف</button></span>`; }).join('')}</div><label class="lab" for="own-${k}" style="margin-top:12px">${o.add}</label>${addRow(k)}`; };
  const addRow = k => `<div class="add"><input id="own-${k}" data-own="${k}" aria-label="${OWN[k].add}" maxlength="${OWN[k].max}" placeholder="${OWN[k].hint}" autocomplete="off" enterkeyhint="done"><button type="button" data-addown="${k}">إضافة</button></div>`;

  // ---------- تصنيف العيب ----------
  const PLACE = { 'السطح': 'السطح', 'الخارج': 'خارج المبنى' };
  const placeOf = n => [n.floor && (PLACE[n.floor] || 'الدور ' + n.floor), n.room, n.place].filter(x => x?.trim()).join('، ');
  const isDraft = n => rep.inbox.includes(n);
  const secName = n => isDraft(n) ? n.s || '' : rep.sections.find(s => s.items.includes(n))?.name || '';
  const ready = n => !!(n.t.trim() && secName(n));
  const section = t => { let s = rep.sections.find(x => x.name === t); if (!s) rep.sections.push(s = { id: uid(), name: t, custom: true, items: [] }); return s; };
  const setSection = (t, auto) => { note.auto = !!auto; if (isDraft(note)) { note.s = t; return; } if (!t || secName(note) === t) return; const to = section(t); for (const s of rep.sections) s.items = s.items.filter(x => x !== note); to.items.push(note); };
  // الكلمات التي تدل على القسم، والأخص قبل الأعم
  const HINTS = [['الخزان والسباكة والصرف', 'خزان صفاي مغسل مغاسل صرف كرسي كراسي بزبوز صنبور ماسور مواسير تسريب تسرب ميول سباك سيفون سخان محبس'], ['السطح والعزل', 'سطح عزل عازل فوم تمدد'], ['الشبابيك', 'شباك شبابيك نافذ نوافذ ناموس زجاج'], ['الكهرباء', 'كهرب فيش افياش مقبس مقابس مفتاح مفاتيح اناره لمب تاريض ايرث قاطع قواطع طبلون لوحه سلك اسلاك'], ['الأبواب', 'باب ابواب قفل اقفال كراج مفصل'], ['البلاط والأرضيات', 'بلاط سيراميك رخام ترويب تسنين سكلو نعله انترلوك ارضي'], ['الجدران والدهانات', 'كرك تشقق شقوق شرخ شروخ لياس دهان طلا زوايا زاوي جدار جدران سقف']].map(([s, w]) => [s, w.split(' ')]);
  const words = t => (t || '').normalize('NFC').replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').split(/[^\u0621-\u064aA-Za-z0-9]+/).filter(Boolean).map(w => [w, w.replace(/^(وال|بال|فال|كال|لل|ال)(?=..)/, '')]);
  const hit = (w, k) => w.some(f => f.startsWith(k));
  const guess = t => { const w = words(t); return HINTS.find(([, ks]) => w.some(x => ks.some(k => hit(x, k))))?.[0] || ''; };
  const POOL = Object.entries(SECTIONS).flatMap(([s, a]) => a.map(([t, act, p]) => ({ t, s, a: act, p })));
  const pool = () => [...own.defects.map(x => ({ ...x, own: true })), ...POOL];
  const STOP = new Set(['غير', 'عند', 'على', 'الى', 'الي', 'مع', 'بعد', 'قبل', 'تحت', 'فوق', 'داخل', 'خارج', 'كامل', 'جميع', 'يوجد', 'فيه', 'فيها', 'هذا', 'هذه']);
  let sugs = [];
  const suggest = n => {
    const t = n.t.trim(), s = secName(n), all = pool(), q = words(t).map(w => w[1]).filter(w => w.length > 2 && !STOP.has(w));
    if (all.some(x => x.t === t)) return [];
    if (!q.length) return s ? all.filter(x => x.s === s).slice(0, 12) : [...own.defects.slice(0, 4).map(x => ({ ...x, own: true })), ...Object.keys(SECTIONS).map(k => POOL.find(x => x.s === k))];
    return all.map(x => { const w = words(x.t); return [x, q.filter(k => w.some(f => hit(f, k))).length]; }).filter(x => x[1]).sort((a, b) => b[1] - a[1]).slice(0, 6).map(x => x[0]);
  };
  const sugHtml = () => { sugs = suggest(note); return sugs.length ? `<span class="lab">${note.t.trim() ? 'هل تقصد؟' : 'عيوب متكررة، اختر أو اكتب'}</span><div class="chips">${sugs.map((x, i) => { const b = `<button type="button" class="pill" data-sug="${i}">${esc(x.t)}</button>`; return x.own ? `<span class="own">${b}<button type="button" data-rmdef="${i}" aria-label="حذف ${esc(x.t)} من القائمة">حذف</button></span>` : b; }).join('')}</div>` : ''; };
  const pills = (k, opts, curr) => `<div class="chips" role="group">${opts.map(t => { const b = `<button type="button" class="pill" data-pill="${k}" data-v="${esc(t)}" aria-pressed="${t === curr}">${esc(t)}</button>`; const mine = OWN[k] && own[k].includes(t) && !(k === 'section' && rep.sections.some(s => s.name === t && s.items.length)); return mine ? `<span class="own">${b}<button type="button" data-rmown="${k}" data-t="${esc(t)}" aria-label="حذف ${esc(t)}">حذف</button></span>` : b; }).join('')}</div>`;
  const secHtml = () => pills('section', options('section'), secName(note));
  const remember = n => { const t = n.t.trim(); if (!t || POOL.some(x => x.t === t)) return; own.defects = [{ t, s: secName(n), a: n.a.trim(), p: n.p }, ...own.defects.filter(x => x.t !== t)].slice(0, 60); saveOwn(); };
  const aiPrompt = (n, count) => `أنت فاحص مباني سكنية في السعودية، تكتب ملاحظة واحدة في تقرير فحص فيلا بالعربية الفصحى المهنية الموجزة.
${count ? `أمامك ${count === 1 ? 'صورة واحدة' : count + ' صور'} لعيب واحد التقطها الفاحص في الموقع، بالترتيب.` : 'لا توجد صور لهذا العيب؛ اعتمد على كلام الفاحص وحده.'}
ما كتبه الفاحص بسرعة، وقد يكون عاميًا أو ناقصًا: «${n.t.trim() || 'لم يكتب شيئًا'}»
${[['القسم الحالي', secName(n)], ['المكان', placeOf(n)], ['الأولوية الحالية', PRI[n.p]], ['الإجراء الذي كتبه', n.a.trim()], ['الرصد الذي كتبه', n.obs.trim()], ['قراءة الجهاز', [n.tool, n.reading].filter(x => x?.trim()).join(': ')]].filter(x => x[1]).map(([k, v]) => `${k}: ${v}`).join('\n')}
الأقسام المتاحة: ${options('section').join('، ')}

القواعد:
- اعتمد على ما يظهر في الصور وما قاله الفاحص فقط. لا تخترع قياسات ولا أسبابًا خفية؛ إن ذكرت سببًا محتملًا فقل «يُحتمل» أو «يلزم التحقق».
- إن عارضت الصورة كلام الفاحص فقدّم كلام الفاحص واذكر الفرق في note.
- لا تذكر اسم أي شخص ولا رقمًا لا يظهر.

أعد JSON فقط بهذه الحقول:
{"t": "عنوان العيب في 2 إلى 7 كلمات، مثل: تشققات في لياسة الجدار",
 "s": "القسم، منسوخًا حرفيًا من الأقسام المتاحة",
 "p": "h إذا مسّ السلامة أو تسرّب الماء أو سيتلف عناصر أخرى، m إذا أثّر في الاستخدام أو احتاج إصلاحًا، l إذا كان تشطيبًا أو نظافة",
 "obs": "الرصد: جملة أو جملتان تصفان ما يظهر بدقة: نوع العيب وموضعه في الصورة وامتداده",
 "a": "الإجراء المطلوب: جملة موجزة تبدأ بمصدر، مثل: إزالة اللياسة المتضررة وإعادة تنفيذها بعد معالجة السبب.",
 "d": [${count ? `وصف قصير لكل صورة بالترتيب، ${count} عناصر بالضبط` : ''}],
 "ok": true أو false (false إذا لم يظهر في الصور عيب واضح ولم يكتب الفاحص ما يكفي),
 "note": "ملاحظة قصيرة للفاحص إن لزم، وإلا نص فارغ"}`;
  const aiRun = async () => {
    const n = note, r = rep, btn = $('#ai'), msg = t => { if (note === n && $('#ai-msg')) { $('#ai-msg').textContent = t; $('#ai-msg').hidden = !t; } };
    if (!ai || aiBusy) return; aiBusy = n; btn.disabled = true; btn.textContent = 'جارٍ قراءة الصورة…'; msg('');
    try {
      const blobs = aiImages ? (await Promise.all(n.photos.slice(0, 4).map(p => db.get('photos', p.id)))).filter(Boolean).map(b => new Blob([b], { type: 'image/jpeg' })) : [];
      const o = await ai.json(aiPrompt(n, blobs.length), { images: blobs.length ? blobs : undefined, modelTier: 'default' });
      const str = (x, m) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim().slice(0, m) : '';
      if (!o || typeof o !== 'object' || (!o.ok && !str(o.t, 110))) throw { code: 'unclear', text: str(o?.note, 200) };
      const before = { t: n.t, p: n.p, obs: n.obs, a: n.a, s: secName(n), d: n.photos.map(p => p.d) };
      if (str(o.t, 110)) n.t = str(o.t, 110); if (PRI[o.p]) n.p = o.p; if (str(o.obs, 500)) n.obs = str(o.obs, 500); if (str(o.a, 350)) n.a = str(o.a, 350);
      if (Array.isArray(o.d)) n.photos.slice(0, blobs.length).forEach((p, i) => { const d = str(o.d[i], 140); if (d && !p.d.trim()) p.d = d; });
      const s = str(o.s, 40); if (s && options('section').includes(s)) { const keep = note; note = n; setSection(s); note = keep; }
      touch(); aiBusy = null;
      if (rep === r && note === n) { await draw(true); msg(str(o.note, 200) ? 'ملاحظة: ' + str(o.note, 200) : ''); }
      toast('كُتبت التفاصيل، راجعها قبل الحفظ', () => { Object.assign(n, { t: before.t, p: before.p, obs: before.obs, a: before.a }); n.photos.forEach((p, i) => { if (i < before.d.length) p.d = before.d[i]; }); const keep = note; note = n; setSection(before.s); note = keep; touch(); if (note === n) draw(true); });
    } catch (e) {
      aiBusy = null; console.error(e);
      if (e?.code === 'not_granted') { ai = null; if (note === n) draw(true); return; }
      if (note === n && $('#ai')) { $('#ai').disabled = false; $('#ai').textContent = aiLabel(n); }
      msg(e?.code === 'rate_limited' ? 'وصلت حد الاستخدام مؤقتًا. اكتب العيب بنفسك، أو حاول بعد قليل.' : e?.code === 'unclear' ? (e.text || 'لم يتضح عيب في الصورة. اكتب العيب باختصار ثم حاول مرة أخرى.') : 'تعذرت كتابة التفاصيل الآن. بياناتك كما هي؛ حاول مرة أخرى.');
    }
  };
  const aiLabel = n => aiBusy === n ? 'جارٍ قراءة الصورة…' : n.photos.length && aiImages ? 'اكتب التفاصيل من الصورة' : 'صِغ العيب بأسلوب التقرير';
  const aiHtml = n => ai && (n.photos.length && aiImages || n.t.trim()) ? `<div class="ai-box"><button type="button" id="ai" ${aiBusy ? 'disabled' : ''}>${aiLabel(n)}</button><p class="hint">${n.photos.length && aiImages ? 'تُرسل الصور وما كتبته إلى Claude ليكتب العنوان والرصد والإجراء، وتراجعها أنت.' : 'يُرسل ما كتبته إلى Claude ليصوغه، وتراجعه أنت.'}</p><p id="ai-msg" class="hint" role="status" hidden></p></div>` : '';
  const imgs = n => n === 2 ? 'صورتان' : n > 2 ? `${n} ${n % 100 >= 3 && n % 100 <= 10 ? 'صور' : 'صورة'}` : 'صورة واحدة';

  // ---------- التخزين على الجهاز ----------
  let idb = null; const mem = { reports: new Map(), photos: new Map(), kv: new Map() };
  const openDb = () => new Promise((ok, no) => {
    const r = indexedDB.open('villa-inspection', 1);
    r.onupgradeneeded = () => ['reports', 'photos', 'kv'].forEach(n => r.result.createObjectStore(n));
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(Error('blocked'));
  });
  const tx = (store, mode, fn) => new Promise((ok, no) => {
    const t = idb.transaction(store, mode), q = fn(t.objectStore(store));
    t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || q?.error);
  });
  const db = {
    get: (s, k) => idb ? tx(s, 'readonly', o => o.get(k)) : Promise.resolve(mem[s].get(k)),
    put: (s, k, v) => idb ? tx(s, 'readwrite', o => o.put(v, k)) : Promise.resolve(mem[s].set(k, v)),
    del: (s, k) => idb ? tx(s, 'readwrite', o => o.delete(k)) : Promise.resolve(mem[s].delete(k)),
    all: s => idb ? tx(s, 'readonly', o => o.getAll()) : Promise.resolve([...mem[s].values()]),
    keys: s => idb ? tx(s, 'readonly', o => o.getAllKeys()) : Promise.resolve([...mem[s].keys()]),
  };
  const warn = t => { $('#warn').textContent = t; $('#warn').hidden = !t; };

  let rep = null, note = null, result = null, timer = 0, dirty = false, busy = false;
  const flush = async () => {
    clearTimeout(timer); if (!dirty || !rep) return; dirty = false; rep.updated = Date.now();
    try {
      await db.put('reports', rep.id, JSON.parse(JSON.stringify(rep)));
      const me = { stamp: rep.stamp || '' }; SELF.forEach(k => { me[k] = rep.v[k]; }); await db.put('kv', 'me', me);
      $('#saved').textContent = idb ? 'حُفظ على الجهاز' : '';
    } catch (e) { dirty = true; $('#saved').textContent = ''; warn('تعذر حفظ آخر تعديل على هذا الجهاز. قد تكون المساحة ممتلئة؛ أصدر التقرير قبل إغلاق الصفحة.'); }
  };
  const touch = () => { dirty = true; result = null; $('#saved').textContent = 'جارٍ الحفظ…'; clearTimeout(timer); timer = setTimeout(flush, 350); };
  document.addEventListener('visibilitychange', () => document.hidden && flush()); addEventListener('pagehide', flush);

  // ---------- الصور ----------
  const urls = new Map();
  const photoUrl = async id => { if (!urls.has(id)) { const b = await db.get('photos', id); if (!b) return ''; urls.set(id, URL.createObjectURL(new Blob([b], { type: 'image/jpeg' }))); } return urls.get(id); };
  const paint = () => app.querySelectorAll('img[data-ph]').forEach(async i => { const u = await photoUrl(i.dataset.ph); if (u) i.src = u; else i.alt = 'الصورة غير موجودة'; });
  const decode = async f => {
    try { return await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch { /* متصفح قديم */ }
    const u = URL.createObjectURL(f); try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); }
  };
  const shrink = async (f, max) => {
    const im = await decode(f), iw = im.width || im.naturalWidth, ih = im.height || im.naturalHeight, k = Math.min(1, max / Math.max(iw, ih)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(iw * k)); c.height = Math.max(1, Math.round(ih * k)); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height); im.close?.();
    const b = await new Promise(r => c.toBlob(r, 'image/jpeg', .8)); if (!b) throw Error('encode');
    const out = { w: c.width, h: c.height, b: await b.arrayBuffer() }; c.width = c.height = 0; return out;
  };
  let pickFor = null;
  let pickDone = null;
  const pick = (how, fn, after) => { pickFor = fn; pickDone = after || null; const i = $(how); i.value = ''; i.click(); };
  for (const id of ['#cam', '#gal']) $(id).addEventListener('change', async e => {
    const files = [...e.target.files], fn = pickFor, after = pickDone, bad = []; if (!files.length || !fn) return;
    for (const [i, f] of files.entries()) {
      $('#saved').textContent = `تجهيز الصورة ${i + 1} من ${files.length}`;
      let s; try { s = await shrink(f, 1400); } catch { bad.push(f.name); continue; }
      const pid = uid(); try { await db.put('photos', pid, s.b); } catch { warn('لا توجد مساحة كافية على الجهاز لحفظ الصورة. احذف تقارير قديمة ثم أعد المحاولة.'); break; }
      fn({ id: pid, w: s.w, h: s.h, d: '', mark: null });
    }
    touch(); await flush(); if (bad.length) warn(`تعذر فتح ${bad.length === 1 ? 'الصورة' : 'الصور'}: ${bad.join('، ')}. احفظها بصيغة JPG ثم أضفها.`); else if (idb) warn('');
    if (after) after(); else draw(true);
  });

  // ---------- عناصر متكررة ----------
  const field = (k, label, v, { tag = 'input', cls = '', attr = '' } = {}) => `<label class="f ${cls}"><span>${label}</span>${tag === 'textarea' ? `<textarea id="f-${k}" data-k="${k}" ${attr}>${esc(v)}</textarea>` : `<input id="f-${k}" data-k="${k}" value="${esc(v)}" autocomplete="off" ${attr}>`}</label>`;
  const radio = (name, vals, cur, cls = '') => `<div class="chips ${cls}" role="radiogroup">${vals.map(([v, t, c = '']) => `<label class="${c}"><input type="radio" name="${name}" data-k="${name}" value="${esc(v)}" ${v === cur ? 'checked' : ''}>${esc(t)}</label>`).join('')}</div>`;
  const items = () => rep.sections.flatMap(s => s.items);
  const name = r => r.v.villa ? `فيلا \u2068${r.v.villa}\u2069` : 'فيلا دون رقم';
  let undo = null, tt = 0, keepToast = false;
  const toast = (t, fn) => { undo = fn; $('#toast span').textContent = t; $('#toast').hidden = false; clearTimeout(tt); tt = setTimeout(() => { $('#toast').hidden = true; }, 7000); };
  $('#toast button').onclick = () => { $('#toast').hidden = true; undo?.(); };
  const ask = (h, p) => new Promise(ok => { const d = $('#ask'); $('#ask-h').textContent = h; $('#ask-p').textContent = p; d.returnValue = ''; $('#ask-yes').onclick = () => d.close('y'); $('#ask-no').onclick = () => d.close(''); d.onclose = () => ok(d.returnValue === 'y'); d.showModal(); });

  // ---------- الشاشات ----------
  const V = {
    async home() {
      const list = (await db.all('reports')).sort((a, b) => b.updated - a.updated);
      return `<section class="hero"><h2>صوّر العيب وصنّفه، واستلم التقرير جاهزًا</h2><p>البيانات والصور تبقى على هذا الجهاز، ولا تُرسل إلى أي مكان.</p><button id="new" class="main" type="button">تقرير جديد</button></section>
      <h2>التقارير المحفوظة</h2>${list.length ? `<ul class="list">${list.map(r => `<li><button class="go" type="button" data-open="${r.id}"><b>${esc(name(r))}</b><small>${esc([r.v.project, r.v.client, dateText(r.v.date)].filter(Boolean).join(' · ') || 'لم تُعبأ البيانات بعد')}</small><small>${[r.sections.some(s => s.items.length) ? plural(r.sections.reduce((a, s) => a + s.items.length, 0)) : 'دون عيوب', r.inbox?.length ? `تنتظر التصنيف: ${r.inbox.length}` : ''].filter(Boolean).join(' · ')}</small></button><button class="link del" type="button" data-kill="${r.id}" aria-label="حذف ${esc(name(r))}">حذف</button></li>`).join('')}</ul>` : '<p class="hint">لا توجد تقارير على هذا الجهاز بعد.</p>'}`;
    },
    info() {
      const v = rep.v, tel = 'type="tel" inputmode="tel" dir="ltr"';
      return `<fieldset><legend>العقار</legend><div class="grid">${field('villa', 'رقم الفيلا', v.villa, { attr: 'dir="auto" maxlength="20"' })}${field('project', 'المشروع أو الحي', v.project, { cls: 'all', attr: 'maxlength="60"' })}${field('city', 'المدينة', v.city, { attr: 'maxlength="40"' })}</div></fieldset>
      <fieldset><legend>العميل</legend><div class="grid">${field('client', 'اسم العميل', v.client, { cls: 'all', attr: 'maxlength="70"' })}${field('phone', 'جوال العميل (اختياري)', v.phone, { cls: 'all', attr: tel })}</div></fieldset>
      <fieldset><legend>الفحص</legend><div class="grid">${field('date', 'تاريخ الفحص', v.date, { attr: 'type="date"' })}${field('number', 'رقم التقرير (اختياري)', v.number, { attr: 'dir="ltr" maxlength="30"' })}<div class="all"><span class="lab">أجهزة الفحص المستخدمة</span>${picker('devices')}</div></div></fieldset>
      <fieldset><legend>الفاحص</legend><p class="hint" style="margin-bottom:10px">تُحفظ هذه الخانات للتقرير التالي.</p><div class="grid">${field('inspector', 'اسم الفاحص', v.inspector, { cls: 'all', attr: 'maxlength="70"' })}${field('role', 'الصفة', v.role, { attr: 'maxlength="50"' })}${field('license', 'رقم الاعتماد', v.license, { attr: 'dir="ltr" maxlength="40"' })}${field('iphone', 'رقم التواصل', v.iphone, { cls: 'all', attr: tel })}<div class="all"><span class="lab">التوقيع أو الختم (اختياري)</span><div class="stamp">${rep.stamp ? `<img data-ph="${rep.stamp}" alt="التوقيع أو الختم"><button type="button" id="stamp-x">إزالة</button>` : '<button type="button" id="stamp">إضافة صورة</button>'}</div></div></div></fieldset>
      <div class="foot"><div class="wrap"><button class="main" type="button" data-go="notes">التالي: صوّر العيوب</button></div></div>`;
    },
    notes() {
      const c = p => items().filter(x => x.p === p).length, q = rep.inbox, full = rep.sections.filter(s => s.items.length);
      return `<section class="shoot"><h2>${items().length || q.length ? 'أضف عيبًا' : 'ابدأ بتصوير العيب'}</h2><p>تطلع لك الصورة، فتكتب العيب وتصنّفه ثم تنتقل إلى التالية.</p><div class="take"><button type="button" id="n-cam" class="main">صوّر الآن</button><button type="button" id="n-gal">صور من المعرض</button></div><button type="button" id="n-text" class="link">عيب دون صورة</button></section>
      ${q.length ? `<section class="wait-box"><div class="wait-h"><h2>تنتظر التصنيف <b>${q.length}</b></h2><button type="button" class="main" id="sort">صنّفها</button></div><div class="strip">${q.map((n, i) => `<button type="button" data-note="${n.id}" aria-label="تصنيف ${i + 1}${n.t ? ': ' + esc(n.t) : ''}">${n.photos[0] ? `<img data-ph="${n.photos[0].id}" alt="">` : '<i>دون صورة</i>'}</button>`).join('')}</div></section>` : ''}
      ${full.length ? `<div class="tot">${Object.keys(PRI).map(p => `<span class="${p}"><b>${c(p)}</b>${PRI[p]}</span>`).join('')}</div>` : ''}
      ${full.map(s => `<section class="sec"><header><h3>${esc(s.name)}</h3><small>${s.items.length}</small></header>${s.items.map(n => `<button class="note" type="button" data-note="${n.id}">${n.photos[0] ? `<img data-ph="${n.photos[0].id}" alt="">` : '<i class="no">دون صورة</i>'}<span><b>${esc(n.t || 'عيب دون وصف')}</b><small>${esc([placeOf(n), n.photos.length > 1 ? imgs(n.photos.length) : ''].filter(Boolean).join(' · '))}</small></span><em class="${n.p}">${PRI[n.p]}</em></button>`).join('')}</section>`).join('')}
      <div class="foot"><div class="wrap"><button class="main" type="button" data-go="issue">التالي: إصدار التقرير</button></div></div>`;
    },
    note() {
      const n = note, draft = isDraft(n), q = rep.inbox, last = draft && n.photos.length && !n.t.trim() && items().find(x => x.id === rep.last), one = n.photos.length === 1;
      const prev = items().find(x => x.id === rep.last && x !== n && placeOf(x)), same = prev && !n.floor && !n.room && !n.place;
      const desc = (p, i) => field('d-' + p.id, one ? 'وصف الصورة' : `وصف الصورة ${i + 1}`, p.d, { attr: `data-d="${p.id}" maxlength="140"` });
      return `${draft && q.length > 1 ? `<p class="count"><b>${q.indexOf(n) + 1}</b> من ${q.length} تنتظر التصنيف</p>` : ''}
      <div class="shots ${one ? 'one' : ''}">${n.photos.map((p, i) => `<div class="shot"><figure><button type="button" class="pic" data-mark="${p.id}" aria-label="تحديد موضع العيب على الصورة ${i + 1}"><img data-ph="${p.id}" width="${p.w}" height="${p.h}" style="width:auto;height:auto" alt="صورة ${i + 1}">${p.mark ? `<i class="box" style="${boxCss(p.mark)}"></i>` : ''}</button></figure>${one ? '' : desc(p, i)}<div class="row"><button type="button" data-mark="${p.id}">${p.mark ? 'تعديل الإطار' : 'حدّد مكان العيب'}</button>${i ? `<button type="button" data-first="${p.id}">جعلها الأولى</button>` : ''}${draft && one ? '' : `<button type="button" class="del" data-rmph="${p.id}">حذف</button>`}</div></div>`).join('')}</div>
      ${aiHtml(n)}
      ${last ? `<button type="button" id="merge" class="merge">نفس العيب السابق: ${esc(last.t)}</button>` : ''}
      <div class="stack">
      <div>${field('t', 'ما العيب؟', n.t, { attr: 'maxlength="110" placeholder="اكتب العيب، مثال: بلاط مكسّر" enterkeyhint="done"' })}<div id="sug">${sugHtml()}</div></div>
      <div><span class="lab">القسم</span><div id="secs">${secHtml()}</div><details class="more"><summary>قسم آخر</summary>${addRow('section')}</details></div>
      <div><span class="lab">الأولوية</span>${radio('p', Object.entries(PRI).map(([k, t]) => [k, t, k]), n.p, 'pri')}</div>
      <div><span class="lab">الدور</span>${same ? `<button type="button" id="same" class="merge">نفس المكان السابق: ${esc(placeOf(prev))}</button>` : ''}${pills('floor', FLOORS, n.floor)}</div>
      <div><span class="lab">المكان</span>${pills('room', options('room'), n.room)}<details class="more"><summary>مكان آخر</summary>${addRow('room')}</details></div>
      ${field('a', 'الإجراء المطلوب', n.a, { tag: 'textarea', attr: 'maxlength="350"' })}
      <div class="take"><button type="button" id="p-cam">صورة ثانية للعيب</button><button type="button" id="p-gal">إضافة من المعرض</button></div>
      <details class="more" ${n.obs || n.reading || n.place || (one && n.photos[0].d) ? 'open' : ''}><summary>تفاصيل أكثر (اختياري)</summary><div class="stack">
      ${field('obs', 'الرصد: ماذا رأيت؟', n.obs, { tag: 'textarea', attr: 'maxlength="500"' })}${one ? desc(n.photos[0], 0) : ''}
      ${field('place', 'تفصيل المكان', n.place, { attr: 'maxlength="60" placeholder="مثال: خلف الباب"' })}
      <div class="grid">${field('tool', 'جهاز القياس', n.tool, { attr: 'maxlength="40" list="devs"' })}${field('reading', 'القراءة', n.reading, { attr: 'maxlength="80"' })}</div><datalist id="devs">${options('devices').map(d => `<option value="${esc(d)}">`).join('')}</datalist></div></details>
      <div><button type="button" id="rmnote" class="link del">${draft && n.photos.length ? 'حذف الصورة' : 'حذف العيب'}</button></div></div>
      <div class="foot"><div class="wrap"><p id="need" role="alert" hidden></p><button class="main" type="button" id="done">${draft && q.length > 1 ? 'حفظ والتالي' : 'حفظ'}</button><button type="button" id="next-cam">صوّر عيبًا جديدًا</button></div></div>`;
    },
    issue() {
      const v = rep.v, all = items(), miss = [['villa', 'رقم الفيلا'], ['client', 'اسم العميل'], ['inspector', 'اسم الفاحص'], ['date', 'تاريخ الفحص']].filter(x => !v[x[0]]).map(x => `<li><a href="#info" data-focus="f-${x[0]}">${x[1]}</a></li>`);
      if (!all.length) miss.push('<li><a href="#notes">لم تُصنّف أي عيب</a></li>');
      if (rep.inbox.length) miss.push(`<li><a href="#notes">عيوب تنتظر التصنيف ولن تظهر في التقرير: ${rep.inbox.length}</a></li>`);
      all.filter(n => !n.t.trim()).forEach(n => miss.push(`<li><a href="#note" data-note="${n.id}">عيب دون وصف</a></li>`));
      const np = all.reduce((a, n) => a + n.photos.length, 0);
      return `${miss.length ? `<div class="miss"><b>ينقص التقرير</b><ul>${miss.join('')}</ul><p class="hint">يمكنك الإصدار الآن، وتُترك الخانات الناقصة خارج التقرير.</p></div>` : ''}
      <div class="stack"><div><span class="sech">قرار الفاحص</span><div style="height:10px"></div>${picker('decision')}</div>
      <div><span class="lab">نوع النسخة</span>${radio('status', [['النسخة النهائية', 'النسخة النهائية'], ['مسودة', 'مسودة']], v.status)}</div>
      ${field('summary', 'رأي الفاحص أو ملاحظة عامة (اختياري)', v.summary, { tag: 'textarea', attr: 'maxlength="700"' })}</div>
      <div style="margin-top:26px"><button id="make" class="main make" type="button" ${busy ? 'disabled' : ''}>إصدار التقرير PDF</button><p class="hint" style="margin-top:8px">${all.length ? plural(all.length) : 'دون ملاحظات'}، وعدد الصور ${np}.</p><div id="out" aria-live="polite">${resultHtml()}</div></div>`;
    },
  };
  const boxCss = m => `left:${m.x * 100}%;top:${m.y * 100}%;width:${m.w * 100}%;height:${m.h * 100}%`;
  const canShare = r => { try { return !inClaude && !!navigator.canShare?.({ files: [new File([r.blob], r.name, { type: 'application/pdf' })] }); } catch { return false; } };
  const size = b => b > 1e6 ? `${(b / 1e6).toFixed(1)} ميجابايت` : `${Math.ceil(b / 1e3)} كيلوبايت`;
  const resultHtml = () => result ? `<div class="done"><h2>التقرير جاهز</h2><p>${esc(result.name)}<br>عدد الصفحات ${result.pages}، والحجم ${size(result.blob.size)}</p><div class="acts"><button id="save" class="main" type="button">حفظ الملف</button>${canShare(result) ? '<button id="share" type="button">مشاركة</button>' : ''}</div><p id="save-msg" role="status" style="margin:12px 0 0"></p></div>${result.lost.length ? `<p class="err">صور لم يُعثر عليها في هذه الملاحظات: ${esc(result.lost.join('، '))}. أضفها من جديد ثم أعد الإصدار.</p>` : ''}` : '';

  // ---------- التنقل ----------
  const view = () => { const h = location.hash.slice(1); return rep && V[h] && h !== 'home' && (h !== 'note' || note) ? h : rep && h === 'note' ? 'notes' : 'home'; };
  let shown = '';
  const draw = async keep => {
    if (shown !== 'home' && rep && location.hash === '#notes') tidy();
    const w = view(), y = scrollY; if (w === 'home') { await flush(); rep = note = null; $('#saved').textContent = ''; sessionStorageSet('open', ''); }
    const html = await V[w](); app.innerHTML = html; shown = w;
    $('#title').textContent = w === 'home' ? 'تقرير فحص الفلل' : w === 'note' ? isDraft(note) ? 'صنّف العيب' : 'تعديل العيب' : name(rep);
    $('#back').hidden = w === 'home'; $('#tabs').hidden = w === 'home' || w === 'note';
    document.querySelectorAll('#tabs a').forEach(a => a.dataset.tab === w ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    paint(); scrollTo(0, keep === true ? y : 0);
  };
  const go = h => { if (location.hash === '#' + h) draw(); else location.hash = h; };
  const sessionStorageSet = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* غير متاح */ } };
  addEventListener('hashchange', () => { commitOwn(); flush(); if (!keepToast) $('#toast').hidden = true; keepToast = false; sessionStorageSet('note', note && location.hash === '#note' ? note.id : ''); draw(); });
  $('#back').onclick = () => go(shown === 'note' ? 'notes' : 'home');
  const everything = () => [...items(), ...rep.inbox];
  const openNote = id => { note = everything().find(n => n.id === id) || null; sessionStorageSet('note', note?.id || ''); go('note'); };
  const newDraft = photos => { const n = { id: uid(), s: '', t: '', p: 'm', floor: '', room: '', place: '', obs: '', a: '', tool: '', reading: '', photos }; rep.inbox.push(n); touch(); return n; };
  const shoot = how => { let first = null; const r = rep; pick(how, p => { const n = newDraft([p]); first ||= n.id; }, () => { if (rep === r && first) openNote(first); }); };
  // تصنيف مكتمل ينتقل إلى قسمه، وغير المكتمل يبقى منتظرًا
  const file = n => { if (!ready(n)) return false; if (isDraft(n)) { const to = section(n.s); rep.inbox = rep.inbox.filter(x => x !== n); delete n.s; delete n.auto; to.items.push(n); } rep.last = n.id; remember(n); touch(); return true; };
  const goNext = at => { const q = rep.inbox; if (q.length) openNote(q[at < q.length ? at : 0].id); else { note = null; go('notes'); } };
  const refresh = () => { $('#sug').innerHTML = sugHtml(); $('#secs').innerHTML = secHtml(); $('#need').hidden = true; };
  const isEmpty = n => !n.photos.length && !['t', 'place', 'obs', 'a', 'tool', 'reading'].some(k => n[k]?.trim());
  const tidy = () => { for (const s of rep.sections) s.items = s.items.filter(n => !isEmpty(n)); rep.inbox = rep.inbox.filter(n => !isEmpty(n)); };

  // ---------- الإدخال ----------
  app.addEventListener('input', e => {
    const t = e.target, k = t.dataset.k;
    if (t.dataset.d) note.photos.find(p => p.id === t.dataset.d).d = t.value;
    else if (t.dataset.dev) select('devices', t.dataset.dev, t.checked);
    else if (k) { (shown === 'note' ? note : rep.v)[k] = t.value; if (k === 'villa') $('#title').textContent = name(rep); if (k === 't' && shown === 'note') { if (isDraft(note) && (!note.s || note.auto)) setSection(guess(t.value), true); refresh(); } }
    else return;
    const had = result; touch(); if (had && shown === 'issue') $('#out').innerHTML = '';
  });
  app.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.own && !e.isComposing) { e.preventDefault(); app.querySelector(`[data-addown="${e.target.dataset.own}"]`).click(); } });
  app.addEventListener('click', async e => {
    const b = e.target.closest('button,a'); if (!b) return; const d = b.dataset;
    if (b.id === 'new') {
      const me = await db.get('kv', 'me') || {};
      rep = { id: uid(), created: Date.now(), updated: Date.now(), stamp: me.stamp || '', v: { villa: '', project: '', city: '', client: '', phone: '', date: today(), number: '', devices: [], otherDevices: '', inspector: '', role: 'فاحص مباني سكنية', license: '', iphone: '', decision: '', status: 'النسخة النهائية', summary: '' }, inbox: [], sections: [...Object.keys(SECTIONS), ...own.section].map(n => ({ id: uid(), name: n, items: [] })) };
      SELF.forEach(k => { if (me[k]) rep.v[k] = me[k]; }); if (me.otherDevices) { rep.v.otherDevices = me.otherDevices; adopt(rep); } sessionStorageSet('open', rep.id); touch(); navigator.storage?.persist?.().catch(() => {}); go('info');
    } else if (d.open) { rep = adopt(await db.get('reports', d.open)); result = null; sessionStorageSet('open', d.open); go(rep.v.villa ? 'notes' : 'info'); }
    else if (d.kill) { const r = await db.get('reports', d.kill); if (await ask(`حذف تقرير ${name(r)}؟`, 'تُحذف بياناته وصوره من هذا الجهاز، ولا يمكن استرجاعها.')) { await db.del('reports', d.kill); await sweep(); draw(true); } }
    else if (d.focus) { e.preventDefault(); location.hash = 'info'; setTimeout(() => document.getElementById(d.focus)?.focus(), 120); }
    else if (d.note) { e.preventDefault(); openNote(d.note); }
    else if (d.go) { if (d.go === 'issue' || d.go === 'notes') tidy(); go(d.go); }
    else if (b.id === 'ai') aiRun();
    else if (b.id === 'n-cam' || b.id === 'n-gal') shoot(b.id === 'n-cam' ? '#cam' : '#gal');
    else if (b.id === 'n-text') openNote(newDraft([]).id);
    else if (b.id === 'sort') goNext(0);
    else if (b.id === 'done') {
      commitOwn(); const n = note, at = Math.max(0, rep.inbox.indexOf(n)), draft = isDraft(n);
      if (!file(n)) { await draw(true); const m = $('#need'); m.textContent = !n.t.trim() ? 'اكتب العيب أو اختره أولًا.' : 'اختر القسم.'; m.hidden = false; if (!n.t.trim()) $('#f-t').focus(); else $('#secs').scrollIntoView({ block: 'center' }); return; }
      if (draft) goNext(at); else go('notes');
    }
    else if (b.id === 'next-cam') { commitOwn(); file(note); shoot('#cam'); draw(true); }
    else if (b.id === 'merge') { const n = note, r = rep, to = items().find(x => x.id === rep.last), at = rep.inbox.indexOf(n), ph = [...n.photos]; to.photos.push(...ph); rep.inbox.splice(at, 1); touch(); keepToast = true; const moves = !rep.inbox.length; goNext(at); if (!moves) keepToast = false; toast('أُضيفت الصورة للعيب السابق', () => { if (rep !== r) return; to.photos = to.photos.filter(p => !ph.includes(p)); rep.inbox.splice(at, 0, n); touch(); openNote(n.id); }); }
    else if (b.id === 'same') { const x = items().find(y => y.id === rep.last); ['floor', 'room', 'place'].forEach(k => { note[k] = x[k] || ''; }); touch(); draw(true); }
    else if (d.pill) { const k = d.pill, v = d.v, off = b.getAttribute('aria-pressed') === 'true'; if (k === 'section') { if (off && !isDraft(note)) return; setSection(off ? '' : v); refresh(); touch(); } else { note[k] = off ? '' : v; touch(); draw(true); } }
    else if (d.sug) { const x = sugs[d.sug], auto = !note.a.trim() || pool().some(y => y.a === note.a); note.t = x.t; note.p = x.p; if (auto) note.a = x.a; if (x.s) setSection(x.s); touch(); draw(true); }
    else if (d.rmdef) { const x = sugs[d.rmdef], i = own.defects.findIndex(y => y.t === x.t), [old] = own.defects.splice(i, 1); saveOwn(); refresh(); toast('حُذف من قائمتك', () => { own.defects.splice(i, 0, old); saveOwn(); if (shown === 'note') refresh(); }); }
    else if (b.id === 'p-cam' || b.id === 'p-gal') { const n = note; pick(b.id === 'p-cam' ? '#cam' : '#gal', p => n.photos.push(p)); }
    else if (b.id === 'stamp') { const r = rep; pick('#gal', p => { r.stamp = p.id; }); }
    else if (b.id === 'stamp-x') { rep.stamp = ''; touch(); draw(true); }
    else if (d.addown) { const i = document.getElementById('own-' + d.addown); if (addOwn(d.addown, i.value)) { await draw(true); document.getElementById('own-' + d.addown)?.focus({ preventScroll: true }); } else i.focus(); }
    else if (d.rmown) {
      const k = d.rmown, t = d.t, r = rep, i = own[k].indexOf(t), n = note, was = k === 'decision' ? rep.v.decision === t : k === 'room' ? n.room === t : k === 'section' ? secName(n) === t : rep.v.devices.includes(t);
      if (i >= 0) { own[k].splice(i, 1); saveOwn(); } if (k === 'room') { if (was) n.room = ''; } else if (k === 'section') { if (was) n.s = ''; rep.sections = rep.sections.filter(s => s.name !== t || s.items.length); } else select(k, t, false); touch(); draw(true);
      toast(`حُذف «${t}»`, () => { if (i >= 0) { own[k].splice(i, 0, t); saveOwn(); } if (rep === r) { if (was) { if (k === 'decision') rep.v.decision = t; else if (k === 'room') n.room = t; else if (k === 'section') n.s = t; else rep.v.devices.push(t); touch(); } draw(true); } });
    }
    else if (d.mark) mark(note.photos.find(p => p.id === d.mark));
    else if (d.first) { const i = note.photos.findIndex(p => p.id === d.first); note.photos.unshift(...note.photos.splice(i, 1)); touch(); draw(true); }
    else if (d.rmph) { const n = note, i = n.photos.findIndex(p => p.id === d.rmph), [p] = n.photos.splice(i, 1); touch(); draw(true); toast('حُذفت الصورة', () => { n.photos.splice(i, 0, p); touch(); draw(true); }); }
    else if (b.id === 'rmnote') { const n = note, r = rep, s = rep.sections.find(x => x.items.includes(n)), a = s ? s.items : rep.inbox, i = a.indexOf(n), more = !s && a.length > 1; a.splice(i, 1); touch(); keepToast = !more; if (more) goNext(i); else { note = null; go('notes'); } toast(!s && n.photos.length ? 'حُذفت الصورة' : 'حُذف العيب', () => { if (rep !== r) return; (s ? s.items : rep.inbox).splice(i, 0, n); touch(); draw(true); }); }
    else if (b.id === 'make') make();
    else if (b.id === 'save') save();
    else if (b.id === 'share') navigator.share({ files: [new File([result.blob], result.name, { type: 'application/pdf' })], title: result.name }).catch(x => { if (x.name !== 'AbortError') $('#save-msg').textContent = 'تعذرت المشاركة من هذا المتصفح. احفظ الملف ثم أرسله.'; });
  });

  // ---------- تحديد موضع العيب ----------
  let cur = null, mk = null, start = null; const stage = $('#stage');
  const showBox = () => { const b = $('#mk-box'); b.hidden = !mk; b.className = 'box'; if (mk) b.style.cssText = boxCss(mk); };
  const mark = async p => { cur = p; mk = p.mark && { ...p.mark }; $('#mk-img').src = await photoUrl(p.id); showBox(); $('#marker').showModal(); };
  const at = e => { const r = stage.getBoundingClientRect(), c = v => Math.min(1, Math.max(0, v)); return { x: c((e.clientX - r.left) / r.width), y: c((e.clientY - r.top) / r.height) }; };
  stage.onpointerdown = e => { e.preventDefault(); try { stage.setPointerCapture(e.pointerId); } catch { /* اختياري */ } start = at(e); };
  stage.onpointermove = e => { if (!start) return; const p = at(e); if (Math.abs(p.x - start.x) < .03 && Math.abs(p.y - start.y) < .03) return; mk = { x: Math.min(p.x, start.x), y: Math.min(p.y, start.y), w: Math.max(.05, Math.abs(p.x - start.x)), h: Math.max(.05, Math.abs(p.y - start.y)) }; mk.x = Math.min(mk.x, 1 - mk.w); mk.y = Math.min(mk.y, 1 - mk.h); start.moved = true; showBox(); };
  stage.onpointerup = stage.onpointercancel = e => { if (start && !start.moved && e.type === 'pointerup') { const s = .26; mk = { x: Math.min(1 - s, Math.max(0, start.x - s / 2)), y: Math.min(1 - s, Math.max(0, start.y - s / 2)), w: s, h: s }; showBox(); } start = null; };
  $('#mk-clear').onclick = () => { mk = null; showBox(); };
  $('#mk-ok').onclick = () => { cur.mark = mk; $('#marker').close(); touch(); draw(true); };

  // ---------- إصدار التقرير ----------
  const make = async () => {
    if (busy) return; busy = true; const typed = $('#own-decision')?.value.trim(); commitOwn(); if (typed) await draw(true); tidy(); await flush(); const btn = $('#make'), out = $('#out'), r = JSON.parse(JSON.stringify(rep)); r.sections.forEach(s => s.items.forEach(n => { n.place = placeOf(n); })); btn.disabled = true; btn.textContent = 'جارٍ إعداد التقرير…'; out.innerHTML = '<progress id="pg" max="1" value="0"></progress>';
    try { const res = await buildReport(r, id => db.get('photos', id), (a, b) => { const p = $('#pg'); if (p) { p.max = b; p.value = a; } }); if (rep?.id === r.id) result = res; if ($('#out')) $('#out').innerHTML = resultHtml(); $('.done')?.scrollIntoView({ block: 'center' }); }
    catch (e) { console.error(e); if ($('#out')) $('#out').innerHTML = `<p class="err">تعذر إعداد التقرير. ${navigator.onLine ? 'بياناتك محفوظة؛ أعد تحميل الصفحة ثم حاول مرة أخرى.' : 'الجهاز غير متصل بالإنترنت، وبياناتك محفوظة. حاول عند عودة الاتصال.'}<br><small dir="ltr">${esc(e?.message)}</small></p>`; }
    busy = false; if ($('#make')) { $('#make').disabled = false; $('#make').textContent = 'إصدار التقرير PDF'; }
  };
  const save = async () => {
    const msg = t => { const m = $('#save-msg'); if (m) m.textContent = t; }, r = result;
    if (!inClaude) { const u = URL.createObjectURL(r.blob), a = Object.assign(document.createElement('a'), { href: u, download: r.name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); return msg('ستجد الملف في مجلد التنزيلات.'); }
    msg('جارٍ تجهيز الحفظ…'); const d = await Promise.race([downloads, new Promise(x => setTimeout(x, 12000, null))]);
    if (!d) return msg('حفظ الملفات غير متاح لك من هذا الرابط. اطلب من صاحب النموذج الرابط العام.');
    try { await d.save({ filename: r.name, data: r.blob }); msg('حُفظ الملف.'); } catch (e) { console.error(e); msg('لم يُحفظ الملف. اضغط «حفظ الملف» ووافق على التنزيل.'); }
  };

  // حذف صور لم يعد يستخدمها أي تقرير
  const sweep = async () => { const keep = new Set(), me = await db.get('kv', 'me'); if (me?.stamp) keep.add(me.stamp); for (const r of await db.all('reports')) { if (r.stamp) keep.add(r.stamp); [...r.sections.flatMap(s => s.items), ...(r.inbox || [])].forEach(n => n.photos.forEach(p => keep.add(p.id))); } for (const k of await db.keys('photos')) if (!keep.has(k)) await db.del('photos', k); };

  (async () => {
    try { idb = await openDb(); } catch { warn('هذا المتصفح لا يسمح بحفظ المسودة. أكمل التقرير وأصدره قبل إغلاق الصفحة.'); }
    let last = '', ln = ''; try { last = sessionStorage.getItem('open'); ln = sessionStorage.getItem('note'); } catch { /* غير متاح */ }
    try { const o = await db.get('kv', 'own'); if (o) for (const k in own) own[k] = o[k] || []; } catch { /* تبقى الخيارات الأساسية */ }
    if (last) { rep = await db.get('reports', last) || null; if (rep) adopt(rep); if (rep && ln) note = everything().find(n => n.id === ln) || null; }
    else await sweep().catch(() => {});
    await draw(); buildReport.load().catch(() => {});
    if (!inClaude && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  })();
}
