// ============================================================
// Stop & Shop — أدوات الكاشير الإضافية (بعد pos-extras.js)
// ✖️ كمية سريعة · ⚖️ ملصقات الميزان · 💸 المصاريف · ⏰ الصلاحية · 📦 استلام بضاعة
// 🏷️ ملصقات الأسعار المتغيرة · 🚚 ديون الموردين · 📲 ملخص النهار · 🔄 تبديل بلا فاتورة
// 🎁 صرف النقاط · 🖥️ شاشة الزبون · 🖨️ الطباعة المباشرة
// ============================================================

const T_LS = {
    moves: 'stopshop_stock_moves_v1',
    scale: 'stopshop_scale_v1',
    priceQueue: 'stopshop_price_label_queue_v1',
    ownerWa: 'stopshop_owner_whatsapp',
    pointsRate: 'stopshop_points_rate_v1',
    cdEnabled: 'stopshop_cd_enabled',
    cdData: 'stopshop_customer_display_v1',
    expiryDays: 'stopshop_expiry_days_v1'
};
function tRead(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
function tWrite(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { console.warn('ls full', k, e); return false; } }
function tId(prefix) { return prefix + '-' + Date.now().toString(36).toUpperCase() + '-' + Math.random().toString(36).slice(2, 6).toUpperCase(); }
function tFindProduct(id) { return (products || []).find(p => String(p.id) === String(id)) || null; }

// ============================================================
// ⚖️ بيع فلت بلا ميزان باركود (كاجو، لوز...): بالغرام أو بالمبلغ
// looseGrams عالصنف = السعر هو لكم غرام. إذا محطوط، النافذة بتفتح لحالها لما ينكبس رقم الصنف
// ============================================================
const LOOSE_SIZES = [[100, 'نص وقية'], [200, 'وقية'], [300, 'وقية ونص'], [400, 'وقيتين'], [500, 'نص كيلو'], [1000, 'كيلو']];
const qtyText = it => it && it.grams > 0 ? `${it.grams} غ` : String(Math.round((Number(it && it.qty) || 0) * 1000) / 1000);
let looseNow = null; // { p, index, base, src }

function guessGrams(name) {
    const n = String(name || '').replace(/[٠-٩]/g, d => String(d.charCodeAt(0) - 0x660));
    if (/نصف? *كيلو/.test(n)) return 500;
    if (/وقي[ةه]/.test(n)) return 200;
    const g = n.match(/(\d+)\s*(غ|غرام|جرام|gr?)(?![\u0621-\u064Aa-z])/i);
    if (g) return Number(g[1]);
    const k = n.match(/(\d*)\s*(كيلو|كلغ|كغ|كيلغ|kg|ك)(?![\u0621-\u064Aa-z])/i);
    return k ? (Number(k[1]) || 1) * 1000 : 0;
}
// أصناف رقمها قصير (من عنا، مش باركود معمل) وإلها وزن: بيطلع حدها زر ⚖️
function canBeLoose(p) {
    return !!p && !p.isManual && (ProductSync.looseGrams(p) > 0 || (/^\d{1,4}$/.test(String(p.barcode || '').trim()) && (guessGrams(p.name) > 0 || p.category === 'مكسرات')));
}
// سعر الوقية المكتوب لحالو (دولار لـ 200 غ). ما بيمشي عالجملة ولا إذا تغيّر السعر باليد
const ozOf = (p, price) => price === (parseFloat(p.price) || 0) ? Number(p.ouncePrice) || 0 : 0;
function looseMath(price, base, grams, lbp, oz = 0) {
    const kg = price * 1000 / base;
    if (oz * 5 > kg * 1.001) { // تحت الكيلو بسعر الوقية، وما بتتخطى سعر الكيلو
        let usd = lbp / xRate();
        if (lbp > 0) grams = usd >= kg ? usd / kg * 1000 : Math.min(1000, usd / oz * 200);
        else usd = grams >= 1000 ? kg * grams / 1000 : Math.min(kg, oz * grams / 200);
        const qty = Math.round(grams / base * 10000) / 10000;
        return { qty, grams: Math.round(grams), lbp: Math.round(usd * xRate() / 500) * 500, price: qty > 0 ? usd / qty : price };
    }
    const qty = Math.round((lbp > 0 ? lbp / xRate() / price : grams / base) * 10000) / 10000;
    return { price, qty, grams: lbp > 0 ? Math.round(qty * base) : Math.round(grams), lbp: Math.round(qty * price * xRate() / 500) * 500 };
}
function putLoose(p, m, index = -1) {
    const old = cart[index], line = { ...p, price: m.price, looseTier: m.price, retailPrice: parseFloat(p.price) || 0, qty: m.qty, grams: m.grams, isWeighed: true, scaleLabel: m.grams + ' غ' };
    if (old && old.grams) cart[index] = { ...old, price: m.price, looseTier: m.price, qty: m.qty, grams: m.grams, scaleLabel: m.grams + ' غ' };
    else if (old && old.qty <= 1) cart[index] = line;
    else { if (old) old.qty--; cart.push(line); index = cart.length - 1; }
    lastAddedIndex = index;
    const left = p.stock !== undefined ? getTotalAvailablePieces(p) : Infinity;
    if (m.qty > left && !(left <= 0 && ProductSync.isKilo(p))) showToast(`⚠️ ${p.name}: بالنظام باقي ${Math.round(left * 100) / 100} بس`, 'warning');
    renderCart();
    clearBarcodeInput();
    focusBarcodeInput();
}

function openLoose(p, index = -1) {
    const line = cart[index], normal = resolveUnitPriceForCurrentMode(p);
    // سعر مغيّر باليد عالفاتورة بيضل متل ما هو
    const price = line && Number(line.price) > 0 && line.price !== line.looseTier ? Number(line.price) : normal;
    if (!(price > 0)) { showToast(`⚠️ ${p.name}: ما إلو سعر`, 'error'); return; }
    looseNow = { p, index, price, oz: ozOf(p, price), base: ProductSync.looseGrams(p) || guessGrams(p.name) || 200, src: 'g' };
    const input = 'width:100%;box-sizing:border-box;padding:10px;border:2px solid #cbd5e1;border-radius:12px;font:900 1.5rem Cairo,sans-serif;text-align:center;';
    xModal('looseModal', `⚖️ ${xEsc(p.name)}`, `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;">
            <label style="font-weight:800;">بكم ليرة؟<input id="loose-l" inputmode="decimal" autocomplete="off" placeholder="100 = 100 ألف" oninput="looseTyped('l')" onkeydown="looseKey(event)" style="${input}"></label>
            <label style="font-weight:800;">أو كم غرام؟<input id="loose-g" inputmode="decimal" autocomplete="off" oninput="looseTyped('g')" onkeydown="looseKey(event)" style="${input}"></label>
        </div>
        <div id="loose-out" style="text-align:center;font-weight:900;font-size:1.2rem;color:#0f766e;min-height:1.8em;margin:8px 0;"></div>
        <div id="loose-sizes" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;"></div>
        <button type="button" onclick="saveLoose()" style="${X_BTN}background:#0f766e;width:100%;margin-top:10px;padding:12px;font-size:1.05rem;">✓ ${line && line.grams ? 'عدّل' : 'حطها عالفاتورة'} (Enter)</button>
        <div style="margin-top:10px;font-size:.84rem;color:#475569;font-weight:700;display:flex;gap:12px;flex-wrap:wrap;align-items:center;">
            <label><input type="checkbox" id="loose-auto" checked> افتح هالنافذة لحالها لهالصنف</label>
            <label>السعر هو لـ <input id="loose-base" type="number" min="1" value="${looseNow.base}" oninput="looseTyped()" style="width:70px;padding:3px;border:1px solid #cbd5e1;border-radius:8px;text-align:center;font-weight:800;"> غرام</label>
            ${looseNow.base === 1000 && p.id ? `<a href="#" onclick="editOunce();return false;" style="color:#0f766e;">✎ سعر الوقية: ${p.ouncePrice > 0 ? xLBP(p.ouncePrice).toLocaleString() : 'الكيلو ÷ 5'}</a>` : ''}
        </div>`, 480);
    const g = document.getElementById('loose-g');
    if (line && line.grams) g.value = line.grams;
    looseTyped(line && line.grams ? 'g' : '');
    setTimeout(() => { const i = document.getElementById('loose-l'); if (i) { i.focus(); i.select(); } }, 30); // الزبون بيطلب بالمبلغ أكتر
}
const looseVal = id => { const v = parseReviewAmount(document.getElementById(id).value); return v ? v.n : 0; };
// رقم من 1 لـ 6 لحالو = الزر اللي عليه هالرقم (ما حدا بيشتري بـ 1000 ليرة أو بـ 5 غرام)
function loosePick() {
    const v = document.getElementById(looseNow.src === 'l' ? 'loose-l' : 'loose-g').value.trim();
    return /^[1-6]$/.test(v) || /^[١-٦]$/.test(v) ? LOOSE_SIZES[looseVal(looseNow.src === 'l' ? 'loose-l' : 'loose-g') - 1] : null;
}
function looseResult() {
    const s = looseNow, base = Number(document.getElementById('loose-base').value) || s.base, pick = loosePick();
    if (pick) return { base, empty: false, pick, ...looseMath(s.price, base, pick[0], 0, s.oz) };
    let lbp = s.src === 'l' ? looseVal('loose-l') : 0;
    if (lbp > 0 && lbp < 5000) lbp *= 1000; // 100 = 100 ألف
    const grams = s.src === 'l' ? 0 : looseVal('loose-g');
    return { base, empty: !(lbp > 0 || grams > 0), ...looseMath(s.price, base, grams, lbp, s.oz) };
}
function looseTyped(src) {
    if (src) looseNow.src = src;
    const r = looseResult(), out = document.getElementById('loose-out');
    if (looseNow.src === 'l') document.getElementById('loose-g').value = r.empty ? '' : r.grams;
    else document.getElementById('loose-l').value = r.empty ? '' : r.lbp.toLocaleString('en-US');
    document.querySelectorAll('#loose-sizes button').forEach((b, i) => { b.style.background = r.pick === LOOSE_SIZES[i] ? '#5eead4' : '#f0fdfa'; });
    out.textContent = r.pick ? `${r.pick[1]} (${r.grams} غ) = ${r.lbp.toLocaleString()} ل.ل` : r.empty ? 'Enter = ' + (r.base === 200 ? 'وقية' : r.base + ' غ') : looseNow.src === 'l' ? `زين ${r.grams} غرام بـ ${r.lbp.toLocaleString()} ل.ل` : `${r.grams} غرام = ${r.lbp.toLocaleString()} ل.ل`;
    if (src && document.getElementById('loose-sizes').childElementCount) return;
    document.getElementById('loose-sizes').innerHTML = LOOSE_SIZES.map(([g, t], i) => `<button type="button" onclick="saveLoose(${g})" style="background:#f0fdfa;border:2px solid #99f6e4;border-radius:12px;padding:8px;cursor:pointer;font-family:inherit;font-weight:900;color:#134e4a;"><kbd style="background:#0f766e;color:#fff;border-radius:7px;padding:1px 8px;font:900 .95rem Cairo,sans-serif;">${i + 1}</kbd> ${t}<br><small style="color:#64748b;">${looseMath(looseNow.price, r.base, g, 0, looseNow.oz).lbp.toLocaleString()} ل.ل</small></button>`).join('');
}
function looseKey(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) saveLoose();
}
function saveLoose(grams = 0) {
    const s = looseNow;
    if (!s) return;
    let r = looseResult();
    if (grams || r.empty) r = { base: r.base, ...looseMath(s.price, r.base, grams || r.base, 0, s.oz) };
    if (!(r.qty > 0) || r.qty > 9999) { showToast('⚠️ الوزن مش صحيح', 'warning'); return; }
    const keep = ProductSync.isKilo(s.p) ? 1000 : document.getElementById('loose-auto').checked ? r.base : 0;
    looseNow = null;
    xCloseModal('looseModal');
    putLoose(s.p, r, s.index);
    if (s.p.id && s.p.looseGrams !== keep && (keep || ProductSync.looseGrams(s.p))) saveProductFields(s.p.id, { looseGrams: keep });
}
async function editOunce() {
    const s = looseNow;
    if (!s || !(await verifyReportsArchivePin('أدخل الرمز السري لتعديل سعر الوقية:'))) return;
    const typed = prompt(`سعر الوقية بالليرة لـ "${s.p.name}"\n(0 = الكيلو ÷ 5)`, s.p.ouncePrice > 0 ? xLBP(s.p.ouncePrice) : '');
    if (typed === null) return;
    const v = parseReviewAmount(typed);
    let lbp = v ? v.n : Number(typed) === 0 ? 0 : -1;
    if (lbp > 0 && lbp < 5000) lbp *= 1000;
    if (lbp < 0 || lbp > 5e6) { showToast('⚠️ الرقم مش صحيح', 'warning'); return; }
    const f = { ouncePrice: Math.round(lbp / xRate() * 10000) / 10000 };
    Object.assign(s.p, f);
    saveProductFields(s.p.id, f);
    openLoose(s.p, s.index);
}

// ============================================================
// 📋 أسعار ورقة الميزان (29/12/2026): مرة وحدة، والبطاقة بتختفي لما تنحفظ
// [الكود، سعر النظام بالألف حسب الورقة، سعر الوقية بالألف إذا مش الكيلو ÷ 5]
// ============================================================
const SHEET = [['0113', 1200], ['0114', 900], ['0117', 500, 110], ['0131', 325], ['0141', 380, 80], ['0142', 390, 80], ['098', 380, 80], ['099', 380, 80],
    ['182', 420, 90], ['068', 290, 70], ['0159', 280, 60], ['29', 1300], ['5', 1400], ['3', 800], ['6', 675], ['16', 1440], ['17', 1440], ['175', 600, 0, true]];
function sheetRows() {
    return SHEET.map(([code, k, oz, exact]) => {
        const p = findMatchingProduct(code);
        if (!p || !(p.price > 0)) return null;
        const now = p.price * xRate(), to = k * 1000, usd = v => Math.round(v / xRate() * 10000) / 10000, f = {};
        // النظام أغلى من الورقة: منتركو (إلا 175: سعرو مؤكد 600,000 للوقية)
        if (now < to - 1000 || (exact && xLBP(p.price) !== to)) Object.assign(f, { price: usd(to), priceLBP: to });
        if (oz && Math.abs((Number(p.ouncePrice) || 0) * xRate() - oz * 1000) > 500) f.ouncePrice = usd(oz * 1000);
        return Object.keys(f).length ? { p, code, f, now: xLBP(p.price), to, oz } : null;
    }).filter(Boolean);
}
async function openSheetPrices() {
    if (!(await verifyReportsArchivePin('أدخل الرمز السري لتعديل الأسعار:'))) return;
    const n = v => v.toLocaleString('en-US');
    xModal('sheetModal', '📋 أسعار ورقة الميزان', `
        <p style="margin-top:0;font-weight:700;color:#475569;">شيل الصح عن أي سعر ما بدك ياه. الأسعار اللي النظام فيها أغلى من الورقة متروكة.</p>
        ${sheetRows().map(r => `<label style="display:flex;gap:10px;align-items:center;padding:7px 0;border-bottom:1px solid #e2e8f0;font-weight:700;">
            <input type="checkbox" data-sheet="${r.code}" checked style="width:20px;height:20px;">
            <span style="width:46px;color:#64748b;">${r.code}</span><span style="flex:1;">${xEsc(r.p.name)}</span>
            <span style="text-align:left;">${r.f.price ? `<s style="color:#94a3b8;">${n(r.now)}</s> ← <b style="color:#0f766e;">${n(r.to)}</b>${r.now * 1.5 < r.to ? ' <span style="color:#dc2626;">⚠️ فرق كبير</span>' : ''}` : ''}${r.f.ouncePrice ? `<div>الوقية: ${n(r.oz * 1000)}</div>` : ''}</span></label>`).join('')}
        <button type="button" onclick="saveSheetPrices()" style="${X_BTN}background:#0f766e;width:100%;margin-top:10px;padding:12px;font-size:1.05rem;">💾 احفظ اللي عليهم صح</button>`, 620);
}
function saveSheetPrices() {
    const on = new Set([...document.querySelectorAll('[data-sheet]:checked')].map(x => x.dataset.sheet));
    const rows = sheetRows().filter(r => on.has(r.code));
    rows.forEach(r => { const f = { ...r.f, updatedAt: Date.now() }; Object.assign(r.p, f); saveProductFields(r.p.id, f); });
    localStorage.setItem('stopshop_sheet_prices_done2', '1');
    xCloseModal('sheetModal');
    showToast(`✅ انحفظت أسعار ${rows.length} صنف`, 'success');
}

// ============================================================
// 🧾 فاتورة A4 مرتبة لأي فاتورة محفوظة (طباعة أو PDF)
// ============================================================
function printInvoiceSheet(i) {
    const s = window.archivedInvoicesCache?.[i];
    if (!s) return;
    const win = window.open('', '_blank', 'width=900,height=900');
    if (!win) { alert('المتصفح منع النافذة — اسمح بالنوافذ المنبثقة'); return; }
    win.document.write(invoiceSheetHTML(s));
    win.document.close();
}
function invoiceSheetHTML(s) {
    const items = s.items || [], m = s.paymentMeta || {}, usd = v => '$' + v.toFixed(2);
    const perUSD = s.totalUSD > 0 && s.totalLBP > 0 ? s.totalLBP / s.totalUSD : xRate(); // سعر الصرف وقت الفاتورة
    const lbp = v => (Math.round(v * perUSD / 500) * 500).toLocaleString('en-US');
    const lines = items.map(it => ({ it, price: Number(it.price) || 0, sum: (Number(it.price) || 0) * (Number(it.qty) || 1) }));
    const d = discountOf(s), both = (u, l) => `${usd(u)}</bdi></b><b><bdi>${l.toLocaleString('en-US')} ل.ل`;
    const day = new Date(s.date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const kind = payKind(m.method), who = s.wholesaleName || '';
    const row = (a, b, c = '') => `<div class="${c}"><span>${a}</span><b><bdi>${b}</bdi></b></div>`;
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة ${xEsc(s.invoiceNumber)}</title><style>
        @page{size:A4;margin:12mm}*{box-sizing:border-box}body{font-family:Cairo,Tahoma,Arial,sans-serif;margin:0 auto;max-width:186mm;color:#1e293b;font-size:11pt;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        header{display:flex;align-items:center;gap:5mm;border-bottom:1mm solid #0f766e;padding:4mm 0;margin-bottom:4mm}header img{width:22mm;height:22mm;object-fit:contain}header h1{margin:0;font-size:20pt}header p{margin:0;color:#475569}
        .no{margin-inline-start:auto;text-align:left}.no b{font-size:16pt;color:#0f766e}.who{margin-bottom:4mm;font-weight:700}.who span{display:inline-block;min-width:80mm;border-bottom:1px dotted #64748b;padding:0 2mm}
        table{width:100%;border-collapse:collapse}th{background:#0f766e;color:#fff;padding:2mm}td{border-bottom:1px solid #cbd5e1;padding:1.8mm 2mm}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f1f5f9}
        th,td{text-align:center;white-space:nowrap}.n{text-align:right;white-space:normal;font-weight:700;overflow-wrap:anywhere}.n small{display:block;color:#64748b;font-weight:400}
        .sum{margin:5mm auto 0 0;width:130mm;break-inside:avoid}.sum div{display:flex;justify-content:space-between;padding:1mm 3mm}.sum div>*{flex:1;white-space:nowrap}.sum b:last-child:not(:nth-child(2)){flex:1.4}.sum b{text-align:left}.sum .d{color:#be123c}.sum .t{background:#0f766e;color:#fff;font-size:15pt;font-weight:900;border-radius:2mm;padding:2mm 3mm;margin:1mm 0}
        footer{text-align:center;margin-top:8mm;font-weight:700;color:#475569}
        .bar{text-align:center;padding:12px;background:#f1f5f9}.bar button{font:900 17px Cairo,Tahoma;padding:10px 26px;border:0;border-radius:10px;background:#0f766e;color:#fff;cursor:pointer}.bar p{margin:6px 0 0;font-size:13px}
        @media print{.bar{display:none}}</style></head><body>
        <div class="bar"><button onclick="window.print()">🖨️ اطبع أو احفظ PDF</button><p>للورقة اختار طابعة A4، وللملف اختار Save as PDF. فيك تكتب اسم الزبون عالخط قبل الطباعة.<br>إذا طلعت عطابعة الإيصالات لحالها، اكبس Ctrl + Shift + P واختار الطابعة.</p></div>
        <header><img src="${xEsc(new URL('logo.jpg', location.href).href)}" alt=""><div><h1>STOP &amp; SHOP</h1><p>Mini Market</p></div><div class="no"><b>فاتورة</b><div><bdi>#${xEsc(s.invoiceNumber)}</bdi></div><div><bdi>${day}</bdi></div></div></header>
        <div class="who">الزبون: <span contenteditable="true">${xEsc(who)}</span>${s.customerPhone ? ` <bdi>${xEsc(s.customerPhone)}</bdi>` : ''}</div>
        <table><thead><tr><th>#</th><th class="n">الصنف</th><th>الكمية</th><th>السعر</th><th>المجموع $</th><th>المجموع ل.ل</th></tr></thead><tbody>${lines.map((l, k) =>
            `<tr><td>${k + 1}</td><td class="n">${xEsc(l.it.name || 'صنف')}${l.it.barcode ? `<small><bdi>${xEsc(l.it.barcode)}</bdi></small>` : ''}</td><td><bdi>${qtyText(l.it)}</bdi></td><td>${usd(l.price)}</td><td><b>${usd(l.sum)}</b></td><td>${lbp(l.sum)}</td></tr>`).join('')}</tbody></table>
        <div class="sum">${d ? row('قبل الخصم', both(d.before, d.beforeLBP)) + row(`الخصم <bdi>${d.pct}</bdi>`, '-' + both(d.disc, -d.discLBP), 'd') : ''}${row(d ? 'بعد الخصم' : 'المجموع', both(s.totalUSD, Number(s.totalLBP) || 0), 't')}${kind ? row('الدفع', kind === 'Wish' ? 'Wish Money' : 'بطاقة') : ''}${m.debtUSD > 0 ? row('باقي دين', m.debtLBP > 0 ? Number(m.debtLBP).toLocaleString('en-US') + ' ل.ل' : usd(Number(m.debtUSD))) : ''}</div>
        <footer>شكراً لزيارتكم</footer></body></html>`;
}

// ============================================================
// 📲 الفاتورة PDF عالواتساب. منرسمها هون بلا مكتبات، فبتشتغل بلا نت
// ============================================================
const INVOICE_LOGO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCACtALQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD3+iiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKrXeo2Vgoa8u4LcHoZZAmfzptpqun35xZ31tcEdRFKrH9DSur2K5JW5raFuiiimSFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFcD8RPHMnh9F0zTSv9ozLuaQjPkoehx3Y9q76vFdEiXxB8ZbqW7G9IbiWUK3/TP5UH4cH8Kwrykkox3Z6mVUKc5zrVVeMFe3fsh+k/C7V9eX+0de1B7eSb5tsgMsxz/eycL9Oam1T4Q3+nxfa9F1I3E8fzCNl8pz/usD1/L617DRS+q07WNHnuM57ppLtZW9DzP4e+Oru8vf7A1xmN6uVhmkGGYr1R/9oYPPfHr19Mrxb4nQLovjqw1W0/dyyqk7bePnRsZ/EYr2hW3KGHcZooSlrCXQnNKVO1PE0lZVFe3ZrcWiiiug8kKKKKACiiigAooooAKKKKACiiigAooooAKKKKACs/WtbsdA05r/AFGUxwKwXIUsST0AA71oVwHxfbHg+Bf716n/AKC1RUk4wckdWCoxr4iFKWzZZ/4Wt4Wx/wAfFz/4DNU0i+EvDECeKxaGA3eD56K7M3m/NyueM14AeQRXovivxZpGqfDvStLtZ2e9TyfMiKEeXsXByenXpiuKGJck3K11sfS4jJYUZ04UXLlk7S16fJfmdp/wtbwt/wA/Fz/4DNR/wtbwt/z8XP8A4DNXg9FZ/XKnkdX+rmD7y+9f5Hv1v/wifxDD3jWhuzZ/u90qvGVzzgcjNQj4qeFVG0XFzxx/x7NXFfDbxVpPh7T9Vi1KdonkYSRgIW34XGBjv9a88JySfU5rSWJaipRtd7nLRyWFStUpVXLkhbl1779LfcfR+geMtF8SzzQadO7TRLvZJIyh25xkZ681v14h8IWx4vuF/vWT/wDoSV7fXVQqOpDmZ4Oa4SGExLpU72stwooorY84KKKKACiiigAooooAKKKKACiiigAooooAK85+MbY8NWK+t4P/AEBq9GrzP4zNjR9LT1uWP5If8axxH8JnpZQr46n6njtFFFeOfowVoaZoWrayT/Zun3FyAcF0X5R9WPH610nw98Gr4m1CS6vQf7NtSA6jjzX67c+mOT+A717tBbw2sCQW8SRQxjCIigBR7CuqhhnUXNLRHgZnnccJP2VJc0uvZHz9/wAK48W/9Ak/9/4//iqX/hW/i3/oE/8AkeP/AOKr6Eorp+p0+7PH/wBZMX/LH7n/AJnlPw58G67oniSS+1K0W3gFu0YJlVixJHQAn0r1auU8WeMjoF1babY2EmoarcruigQ4AHqe/Y/keldLaSTS2cElxD5Mzxq0kW7OxiORnvg1vTpqnHlR5GMxlTF1fa1LX8iaiiitDlCiiigAooooAKKKKACiiigAooooAKKKKACvLvjQ3+haOvrNIfyUf416jXlPxob5NFX/AGpj+iVhif4TPVyRXx9P5/kzyeiiivIP0M9f07UpvCvwatr+wRftUzZ3kZCs7kbiO+Bj9K4A+NfE5JP9uXnPow/wr0eCzN98DFiAyy2RlX6o5b+leN17dL4F6H5jjW3iajf8z/M3f+E08T/9B28/76H+FH/CaeJ/+g7ef99D/CsKirOU7z4e319rHxDtrq/upLmaK2kAeQ5IGMAf+PH869vrxP4Qxb/FtzJ/zzs2/Vlr2ygAooooAKKKKACiiigAooooAKKKKACiiigAooooAK8i+M7f6Zo6ekcp/Va9drzD4q+H9X1e902fTrGW6jjjdH8rBKkkHkVhiU3SaR6uSThDHQlN2Wu/ozyCit3/AIQvxP8A9AK9/wC+P/r0f8IX4n/6AV7/AN8f/Xry/Zz7M+7+t4f/AJ+R+9HtHgOFLj4d6ZDKu6OS3ZGHqCWBrzPxB4Bs9AvRFP4lsreKTmFJ43Mm33C5/PivWPBthc6Z4P0yzvI/LuIocOmc7SSTj9a82+InhTXLnxZPf2ljPeW9wibGhXcU2qAVI7dM/jXsU1aCR+b4uSliJtbXf5kdt8JdQvLaO5tta06aCRdySIGIYexqhq/gAaCYxqniTTbZpPuKyOWI9cAE4969Q+HujX2h+E4bXUAUneR5fKJz5YY8L9e/41w/xK8K63eeKDqNnZz3lvNEir5I3GMqMEEdh3/E1ZznVfDzwla6FZyajHqEV/LeIAs0I/dhAeg9eev0rt65D4caLf6H4WEOoKY5pZmmEJPMakAYPvxnHvXX0AFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABWVf69BY6iunrbXV1dNCZzHboGKpnGTkjqRjjNatZV5okd7rllqUs7/6GCYolRR8xBBJbG7GD93OOBQBmxeOLGa2MwsNSXM32eJGhG6aXJBRBu5I2nOcAY605vG1iiYey1AXInNu9r5Q8xGCGTkbsY2gkEE01/C1lFY29iNRmhuVvZLy0nBUSLIxZiACMMMM3BHSoo/COlXzxyT3zahKLo3Vy0hRvPbaY8MAMBRggAdx9aB2e5rT+IrCDQIdZBkltZxGYRGnzyGQgKADjkkjrU13rFtYaK2qXaywwogZkZfnUkgBSB3yQOtZ3iDQtO1mztY5LtbaO2kMabQhTLDZt2njPOB3Bxils9Cih0C60S21OSVQ7BpJlSV03YYqwIwxOc/MM/NQFmLL4v062W9+1R3FvLZ2y3MsMoUOVYE4UbuW+U8fSornxpYWxmYWt9Nb2yobq4iiBS33ANhuc5AIJwDiqzeBtIZLu0eVpGnsI7VPNVHeFEDKHUkZB5/QVJN4Mgla4gXVLuK0vAhvLVCuJyFC5zjK7goBweaBFy28Wafda1/Zax3KymV4UlaP927ooYgEH+6Qa3ax9M8N2Gl6heX0cayXNzM0gkdBujBAGxT/d+WtigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAMrV9Kk1KSCSK4EEtuHaKTbuKSHGGx34DAj3qgnhh4lMMd0UtQSUjRmUj7+MkH+84P4V0lFS4pu5rGtOMeVPQxJNDludNWzurgSZuPNdsHJ6kY9wcH8KpP4ZvVR/KvlMkpDyv8yZlIwZPlPXjgHjB9q6iihwTGq81sc43h27FytxFqLpIFkDHJO4uxIPJ/hBGB0yOnpNomhz6bdfaLifzpGg8piXZiMMSMZ7c/nW7RRyq9wdebXKwoooqjEKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKACiiigAooooAKKKKAP/9k=';
async function invoicePdfPages(s) {
    const W = 1240, H = 1754, M = 80, R = W - M, G = '#c8102e', INK = '#17181d';
    const font = (px, w = 700) => `${w} ${px}px Cairo, Tahoma, Arial, sans-serif`;
    try { await Promise.race([Promise.all([400, 700, 900].map(w => document.fonts.load(font(30, w), 'فاتورة 12'))), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    const logo = new Image();
    await new Promise(r => { logo.onload = logo.onerror = r; logo.src = INVOICE_LOGO; });
    const usd = v => (v < 0 ? '-$' : '$') + Math.abs(v).toFixed(2), n = v => Number(v).toLocaleString('en-US'), ll = v => `\u2066${n(v)}\u2069 ل.ل`;
    const perUSD = !s.bills && s.totalUSD > 0 && s.totalLBP > 0 ? s.totalLBP / s.totalUSD : xRate(), m = s.paymentMeta || {}, d = s.bills ? null : discountOf(s), kind = payKind(m.method);
    const pages = [];
    let c, y;
    const text = (t, x, yy, px, { w = 700, color = '#1e293b', align = 'right', dir = 'rtl', max } = {}) => {
        c.font = font(px, w); c.fillStyle = color; c.textAlign = align; c.direction = dir;
        c.fillText(t, x, yy, max);
    };
    const wrap = (t, max, px) => { // 3 سطور بالكتير للاسم الطويل
        c.font = font(px); c.direction = 'rtl';
        const out = [''];
        String(t).split(/\s+/).forEach(word => {
            const next = (out[out.length - 1] + ' ' + word).trim();
            if (c.measureText(next).width <= max || !out[out.length - 1]) out[out.length - 1] = next; else out.push(word);
        });
        return out.length > 3 ? [...out.slice(0, 2), out[2] + '…'] : out;
    };
    const box = (x, yy, w, h, r) => { c.beginPath(); c.roundRect(x, yy, w, h, r); c.fill(); };
    const X = { no: R - 25, name: R - 65, qty: 625, price: 495, usd: 345, lbp: 175 };
    const head = () => {
        c.fillStyle = INK; box(M, y, R - M, 52, 12);
        const o = { color: '#fff', align: 'center' };
        text('#', X.no, y + 36, 25, o); text('الصنف', X.name, y + 36, 25, { color: '#fff' });
        text('الكمية', X.qty, y + 36, 25, o); text('السعر', X.price, y + 36, 25, o); text('المجموع $', X.usd, y + 36, 25, o); text('المجموع ل.ل', X.lbp, y + 36, 25, o);
        y += 52;
    };
    const page = () => {
        const cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        c = cv.getContext('2d');
        c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
        c.fillStyle = G; c.fillRect(0, 0, W, 16);
        pages.push(cv);
        y = M;
    };
    page();
    if (logo.naturalWidth) c.drawImage(logo, R - 130, y, 130, 130 * logo.naturalHeight / logo.naturalWidth);
    text('STOP & SHOP', R - 155, y + 65, 50, { w: 900, dir: 'ltr' });
    text('Mini Market', R - 155, y + 108, 28, { w: 400, color: '#475569', dir: 'ltr' });
    text(s.bills ? 'فاتورة غير مدفوعة' : 'فاتورة', M, y + 45, 44, { w: 900, color: G, align: 'left' });
    if (!s.bills) text('#' + s.invoiceNumber, M, y + 85, 26, { align: 'left', dir: 'ltr' });
    text(new Date(s.date).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }), M, y + 120, 26, { w: 400, align: 'left', dir: 'ltr' });
    y += 160;
    // الزبون عاليمين، وعدد الأصناف والقطع عالشمال
    const phone = s.customerPhone ? `\u2066${s.customerPhone}\u2069` : '', who = s.wholesaleName || phone, list = s.items || [];
    const pieces = list.reduce((a, it) => a + (it.grams ? 1 : Number(it.qty) || 1), 0);
    const word = (v, one, two, few, many) => v === 1 ? one : v === 2 ? two : `${n(v)} ${v % 100 >= 3 && v % 100 <= 10 ? few : many}`;
    const count = s.bills || !Number.isInteger(pieces) ? '' : `${word(list.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} · ${word(pieces, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}`;
    if (who || count) {
        const h = who && !s.bills ? 92 : 56;
        c.fillStyle = '#f4f4f6'; box(M, y, R - M, h, 14);
        if (s.bills) text('الزبون: ' + [s.wholesaleName, phone].filter(Boolean).join(' · '), R - 24, y + 38, 28, { color: INK, max: R - M - 48 });
        else if (who) {
            text('الزبون', R - 24, y + 34, 21, { w: 400, color: '#64748b' });
            text(who, R - 24, y + 72, 33, { w: 900, color: INK, max: 620 });
        }
        if (!s.bills && who && phone && who !== phone) text(phone, M + 24, y + (count ? 38 : 56), 26, { align: 'left', dir: 'ltr' });
        if (count) text(count, M + 24, y + (who ? (phone && who !== phone ? 74 : 56) : 37), 24, { w: 400, color: '#475569', align: 'left' });
        y += h + (s.bills ? 14 : 22);
    }
    head();
    (s.items || []).forEach((it, k) => {
        if (it.band) { // فاتورة الدين: عنوان كل فاتورة، وتحت أصنافها الباقي منها
            const h = it.end ? 50 : 56;
            if (y + h + (it.end ? 0 : 120) > H - M - 30) { page(); head(); }
            c.fillStyle = it.end ? '#fff1f2' : '#e5e7eb'; c.fillRect(M, y, R - M, h);
            const o = { w: 900, color: it.end ? '#be123c' : INK };
            text(it.band, R - 20, y + 37, 26, { ...o, max: 690 });
            text(it.side, M + 20, y + 37, 26, { ...o, align: 'left', max: 340 });
            y += h + (it.end ? 16 : 0);
            return;
        }
        const names = wrap(it.name || 'صنف', X.name - X.qty - 60, 27), price = Number(it.price) || 0, sum = price * (Number(it.qty) || 1);
        const h = names.length * 34 + (it.barcode ? 26 : 0) + 18, mid = y + h / 2 + 9;
        if (y + h > H - M - 30) { page(); head(); return row(); }
        row();
        function row() {
            const at = y, mm = at + h / 2 + 9, num = { align: 'center', dir: 'ltr', w: 400 };
            if (k % 2) { c.fillStyle = '#f8f8fa'; c.fillRect(M, at, R - M, h); }
            c.fillStyle = '#e2e3e8'; c.fillRect(M, at + h - 1, R - M, 1);
            text(String(it.no || k + 1), X.no, mm, 24, num);
            names.forEach((t, j) => text(t, X.name, at + 34 + j * 34, 27, { max: X.name - X.qty - 60 }));
            if (it.barcode) text(String(it.barcode), X.name, at + 28 + names.length * 34, 20, { w: 400, color: '#64748b', dir: 'ltr' });
            text(qtyText(it), X.qty, mm, 26, { align: 'center' });
            text(usd(price), X.price, mm, 25, num); text(usd(sum), X.usd, mm, 26, { ...num, w: 700 });
            text(n(Math.round(sum * perUSD / 500) * 500), X.lbp, mm, 25, num);
            y = at + h;
        }
    });
    const debt = m.debtUSD > 0 ? (m.debtLBP > 0 ? ll(m.debtLBP) : usd(Number(m.debtUSD))) : '';
    if (y + 330 > H - M) page();
    y += 25;
    const sums = (a, u, l, color, big) => {
        if (big) { c.fillStyle = G; box(M, y, 780, 68, 14); }
        const px = big ? 36 : 28, base = y + (big ? 47 : 32), o = { color: big ? '#fff' : color, w: big ? 900 : 700 };
        text(a, M + 760, base, px, o);
        if (u) text(u, M + 325, base, px, { ...o, align: 'left', dir: 'ltr' });
        if (l) text(l, M + 20, base, px, { ...o, align: 'left', max: 295 });
        y += big ? 80 : 46;
    };
    if (d) {
        sums('قبل الخصم', usd(d.before), ll(d.beforeLBP), '#1e293b');
        sums(`الخصم \u2066${d.pct}\u2069`, usd(-d.disc), ll(-d.discLBP), '#be123c');
    }
    sums(s.bills ? 'المطلوب دفعه' : d ? 'بعد الخصم' : 'المجموع', usd(s.totalUSD), ll(Number(s.totalLBP) || 0), '', true);
    if (kind) sums('الدفع', '', kind === 'Wish' ? 'Wish Money' : 'بطاقة', '#1e293b');
    if (debt) sums('باقي دين', '', debt, '#be123c');
    if (s.pointsEarned > 0) sums('نقاط هالفاتورة', '', `\u2066+${n(s.pointsEarned)}\u2069 نقطة`, '#b45309');
    text('شكراً لزيارتكم', W / 2, y + 62, 30, { align: 'center', color: INK });
    text('STOP & SHOP · Mini Market', W / 2, y + 98, 21, { align: 'center', w: 400, color: '#94a3b8', dir: 'ltr' });
    y += 98;
    if (pages.length > 1) pages.forEach((p, k) => { c = p.getContext('2d'); text(`${k + 1} / ${pages.length}`, W / 2, H - 40, 22, { align: 'center', w: 400, color: '#64748b', dir: 'ltr' }); });
    else if (!s.bills && y + 70 < H) { // فاتورة قصيرة: منقصّ الفراغ الأبيض، فبتبيّن كبيرة عالتلفون
        const cut = document.createElement('canvas');
        cut.width = W; cut.height = Math.round(Math.max(y + 70, 877));
        cut.getContext('2d').drawImage(pages[0], 0, 0);
        pages[0] = cut;
    }
    return pages;
}
// ملف PDF بسيط: كل صفحة صورة بعرض A4
function pagesToPdf(pages) {
    const enc = new TextEncoder(), parts = [], at = [];
    let size = 0;
    const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); size += b.length; };
    const obj = (id, dict, data) => {
        at[id] = size;
        add(`${id} 0 obj\n${dict}\n`);
        if (data) { add('stream\n'); add(data); add('\nendstream\n'); }
        add('endobj\n');
    };
    add('%PDF-1.4\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, `<</Type/Pages/Count ${pages.length}/Kids[${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
    pages.forEach((cv, i) => {
        const id = 3 + i * 3, jpg = Uint8Array.from(atob(cv.toDataURL('image/jpeg', 0.88).split(',')[1]), ch => ch.charCodeAt(0));
        const high = (595.28 * cv.height / cv.width).toFixed(2), draw = enc.encode(`q 595.28 0 0 ${high} 0 0 cm /I Do Q`);
        obj(id, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 ${high}]/Resources<</XObject<</I ${id + 1} 0 R>>>>/Contents ${id + 2} 0 R>>`);
        obj(id + 1, `<</Type/XObject/Subtype/Image/Width ${cv.width}/Height ${cv.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>`, jpg);
        obj(id + 2, `<</Length ${draw.length}>>`, draw);
    });
    const start = size, count = 3 + pages.length * 3;
    add(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<</Size ${count}/Root 1 0 R>>\nstartxref\n${start}\n%%EOF`);
    return new Blob(parts, { type: 'application/pdf' });
}
let invoiceWa = null;
async function invoicePdfFile(s) {
    return new File([pagesToPdf(await invoicePdfPages(s))], `${s.bills ? 'Unpaid' : 'Invoice'}-${String(s.invoiceNumber).replace(/[^\w-]/g, '')}.pdf`, { type: 'application/pdf' });
}
// زر «بعتها واتساب» بعد الحفظ
async function sendInvoicePdf(s, num) {
    invoiceWa = { s, file: await invoicePdfFile(s) };
    sendInvoiceChat(num);
}
async function openInvoiceWhatsApp(i) {
    const s = i && i.bills ? i : window.archivedInvoicesCache?.[i], box = document.getElementById('inv-wa');
    if (!s || !box) return;
    box.innerHTML = '<div style="padding:8px;text-align:center;font-weight:800;color:#15803d;">⏳ عم جهّز الملف...</div>';
    try {
        const file = await invoicePdfFile(s);
        if (!box.isConnected) return;
        invoiceWa = { s, file };
    } catch (e) {
        console.error('invoice pdf', e);
        box.innerHTML = '<div style="padding:8px;font-weight:800;color:#be123c;">⚠️ ما قدرت اعمل الملف. جرّب «طباعة A4» واختار Save as PDF</div>';
        return;
    }
    let share = false;
    try { share = !!navigator.canShare && navigator.canShare({ files: [invoiceWa.file] }); } catch (e) {}
    box.innerHTML = `<div style="border:2px solid #86efac;background:#f0fdf4;border-radius:12px;padding:9px;margin-top:8px;">
        <div style="display:flex;gap:8px;align-items:center;">
            <input id="inv-wa-phone" type="tel" dir="ltr" value="${xEsc(s.customerPhone || '')}" placeholder="رقم الزبون" aria-label="رقم الزبون" style="flex:1;min-width:0;padding:9px;border:1px solid #86efac;border-radius:10px;font:800 1rem Cairo;text-align:center;">
            <button type="button" onclick="chatInvoicePdf()" style="${X_BTN}background:#15803d;padding:10px 14px;">💬 افتح محادثته</button>
            ${share ? `<button type="button" onclick="shareInvoicePdf()" style="${X_BTN}background:#1d4ed8;padding:10px 14px;">📤 مشاركة الملف</button>` : ''}
        </div>
        <div style="font-size:.8rem;font-weight:700;color:#166534;margin-top:6px;">💬 الملف بينزل عالجهاز وبتفتح المحادثة: اسحبو لجوّا واكبس إرسال.${share ? '<br>📤 بتفتح لائحة: اختار WhatsApp والملف بيروح معها دغري.' : ''}</div></div>`;
    document.getElementById('inv-wa-phone').focus();
}
function downloadInvoicePdf() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(invoiceWa.file);
    a.download = invoiceWa.file.name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function chatInvoicePdf() {
    if (!invoiceWa) return;
    const { s } = invoiceWa, raw = document.getElementById('inv-wa-phone').value.trim(), digits = raw.replace(/\D/g, '');
    if (raw && digits.length < 7) { showToast('⚠️ الرقم ناقص', 'warning'); return; }
    // رقم من برّا لبنان بينكتب مع + أو 00
    const num = /^(\+|00)/.test(raw) ? digits.replace(/^00/, '') : formatLebanonWhatsAppNumber(raw);
    sendInvoiceChat(num);
}
function sendInvoiceChat(num) {
    const { s } = invoiceWa;
    const msg = `${s.bills ? `مرحبا ${s.wholesaleName}، هيدي فاتورة حسابك غير المدفوع عند Stop & Shop` : `مرحبا، هيدي فاتورتك من Stop & Shop\nرقم #${s.invoiceNumber}`}\nالمجموع: ${Number(s.totalLBP).toLocaleString('en-US')} ل.ل ($${Number(s.totalUSD).toFixed(2)})`;
    downloadInvoicePdf();
    if (num != null) window.open(`https://wa.me/${num}?text=${encodeURIComponent(msg)}`, '_blank');
    showToast('📄 نزل الملف ' + invoiceWa.file.name + (num != null ? '. اسحبو عالمحادثة' : ''), 'success');
}
async function shareInvoicePdf() {
    if (!invoiceWa) return;
    try { await navigator.share({ files: [invoiceWa.file], title: 'فاتورة Stop & Shop' }); }
    catch (e) {
        if (e && e.name === 'AbortError') return;
        downloadInvoicePdf();
        showToast('⚠️ المشاركة ما فتحت عهالجهاز. نزّلنا الملف، ابعتو من واتساب', 'warning');
    }
}

// ============================================================
// 🖨️ ورقة الميزان: كل أصناف الفلت بأسعار النظام، جاهزة للطباعة A4
// ============================================================
const SHEET_HIDE = 'stopshop_sheet_hidden';
const SHEET_GROUPS = ['مكسرات وبزورات', 'أجبان ولحوم باردة', 'أصناف تانية'];
function scaleSheetItems() {
    const clean = n => String(n || '').replace(/\(بالكيلو\)/, '').replace(/^\s*وقي[ةه]\s*/, '').replace(/(\s+|\s*1\s*)(كيلو|كلغ|كلغم|ك)\s*$/, '').replace(/\s*200\s*[غع]\s*$/, '').trim();
    return products.map(p => {
        const base = ProductSync.looseGrams(p), price = parseFloat(p.price) || 0;
        if ((base !== 200 && base !== 1000) || !(price > 0)) return null;
        const label = ProductSync.isKilo(p), oz = Number(p.ouncePrice) || 0, at = g => looseMath(price, base, g, 0, oz).lbp;
        const cat = String(p.category || '');
        return { id: String(p.id), code: label ? 'ملصق' : String(p.barcode), name: clean(p.name) || p.name, kilo: at(1000),
            ounce: label || /حبوب|مخبوزات/.test(cat) || /^ورق /.test(p.name) ? 0 : at(200),
            group: /مكسرات/.test(cat) || /^ذرة/.test(p.name) ? 0 : /أجبان|مجمدات/.test(cat) || /ماز[و]?ريلا|موز/.test(p.name) || label ? 1 : 2, label };
    }).filter(Boolean).sort((a, b) => a.group - b.group || a.label - b.label || a.name.localeCompare(b.name, 'ar'));
}
function openScaleSheet() {
    const hidden = new Set(tRead(SHEET_HIDE, [])), items = scaleSheetItems(), wait = sheetRows().length;
    const n = v => v ? v.toLocaleString('en-US') : '—';
    xModal('scaleSheet', '🖨️ ورقة الميزان', `
        ${wait ? `<div style="background:#fff7ed;border:2px solid #fdba74;border-radius:12px;padding:10px;margin-bottom:10px;font-weight:800;color:#9a3412;">⚠️ في ${wait} سعر بالنظام بعدو أرخص من الورقة القديمة، ورح ينطبع هيك. <a href="#" onclick="xCloseModal('scaleSheet');openSheetPrices();return false;">صلّحهم أول</a></div>` : ''}
        <button type="button" onclick="printScaleSheet()" style="${X_BTN}background:#0f766e;width:100%;padding:12px;font-size:1.05rem;">🖨️ افتح الورقة للطباعة</button>
        <p style="font-weight:700;color:#475569;margin:10px 0 4px;">شيل الصح عن أي صنف ما بدك ياه عالورقة (بينحفظ للمرة الجاية).</p>
        ${items.map((x, i) => `${!i || items[i - 1].group !== x.group ? `<h4 style="margin:12px 0 2px;color:#0f766e;">${SHEET_GROUPS[x.group]}</h4>` : ''}<label style="display:flex;gap:10px;align-items:center;padding:6px 0;border-bottom:1px solid #e2e8f0;font-weight:700;">
            <input type="checkbox" data-print="${xEsc(x.id)}" ${hidden.has(x.id) ? '' : 'checked'} style="width:19px;height:19px;"><span style="width:48px;color:#64748b;">${xEsc(x.code)}</span><span style="flex:1;">${xEsc(x.name)}</span><span>${n(x.kilo)}</span><span style="width:80px;text-align:left;color:#0f766e;">${n(x.ounce)}</span></label>`).join('')}`, 620);
}
function printScaleSheet() {
    const boxes = [...document.querySelectorAll('[data-print]')], off = boxes.filter(b => !b.checked).map(b => b.dataset.print), hide = new Set(off);
    tWrite(SHEET_HIDE, off);
    const items = scaleSheetItems().filter(x => !hide.has(x.id));
    if (!items.length) { showToast('⚠️ ما في أصناف عالورقة', 'warning'); return; }
    const win = window.open('', '_blank', 'width=900,height=900');
    if (!win) { alert('المتصفح منع النافذة — اسمح بالنوافذ المنبثقة'); return; }
    win.document.write(scaleSheetHTML(items));
    win.document.close();
    xCloseModal('scaleSheet');
}
function scaleSheetHTML(items) {
    const n = v => v ? v.toLocaleString('en-US') : '—', day = new Date().toLocaleDateString('en-GB');
    const page = g => {
        const list = items.filter(x => x.group === g);
        return list.length ? `<section><h1><span>STOP &amp; SHOP</span>${SHEET_GROUPS[g]}<small>${day}</small></h1><table><thead><tr><th class="c">الكود</th><th>الصنف</th><th class="p">سعر الكيلو</th><th class="p">سعر الوقية</th></tr></thead><tbody>${list.map(x =>
            `<tr><td class="c">${xEsc(x.code)}</td><td>${xEsc(x.name)}</td><td class="p">${n(x.kilo)}</td><td class="p">${n(x.ounce)}</td></tr>`).join('')}</tbody></table></section>` : '';
    };
    return `<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ورقة الميزان ${day}</title><style>
        @page{size:A4;margin:10mm}*{box-sizing:border-box}body{font-family:Cairo,Tahoma,Arial,sans-serif;margin:0 auto;max-width:190mm;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        section{break-after:page;padding-top:4mm}section:last-of-type{break-after:auto}h1{font-size:20pt;margin:0 0 4mm;display:flex;justify-content:space-between;align-items:center}h1 span{font-size:13pt}h1 small{font-size:11pt;color:#555}
        table{width:100%;border-collapse:collapse;font-size:15pt;font-weight:700}th{background:#4d9a2a;color:#fff;padding:2mm}td{border:1px solid #bbb;padding:1.7mm 3mm}tr{break-inside:avoid}tbody tr:nth-child(even){background:#ececec}
        .c,.p{text-align:center;white-space:nowrap}.c{width:24mm}td.c{font-size:17pt;font-weight:900}.p{width:40mm}td.p{direction:ltr}
        .bar{text-align:center;padding:12px;background:#f1f5f9}.bar button{font:900 17px Cairo,Tahoma;padding:10px 26px;border:0;border-radius:10px;background:#0f766e;color:#fff;cursor:pointer}.bar p{margin:6px 0 0;font-size:13px}
        @media print{.bar{display:none}}</style></head><body>
        <div class="bar"><button onclick="window.print()">🖨️ اطبع</button><p>اختار طابعة A4. إذا طلعت عطابعة الإيصالات لحالها، اكبس Ctrl + Shift + P واختار الطابعة.</p></div>${[0, 1, 2].map(page).join('')}</body></html>`;
}

function editLoose(i) { if (cart[i]) openLoose(liveOf(cart[i]), i); }

// ============================================================
// 🧀 ملصق جبنة فيه الوزن: سعر كيلو واحد لكل نوع بدل صنف لكل قطعة
// ============================================================
let kiloNow = null; // { l: الملصق, n: العدد, p: صنف موجود, key, guess, back }
const kiloLBP = (kg, grams) => looseMath(kg, 1000, grams).lbp;

// بترجّع true إذا الملصق انحسب بالكيلو (أو انفتحت نافذة إلو). false = كمّل متل العادي
function tryKiloLabel(raw, n = 1) {
    const l = ProductSync.kiloLabel(raw);
    if (!l || !Array.isArray(products) || !products.length) return false;
    const g = ProductSync.kiloGroups(products, l.key)[0] || { kilos: [], todo: [] };
    if (!g.kilos.length && findMatchingProduct(l.code)) return false; // القطعة مسجّلة، ولسا ما في سعر كيلو
    clearBarcodeInput();
    if (g.kilos.length + g.todo.length > 1 && g.kilos.length) askKilo(l, n, g);
    else if (g.kilos.length) putKilo(g.kilos[0], l.grams * n);
    else openKilo({ l, n, key: l.key, todo: g.todo, guess: g.todo[0] });
    return true;
}
function putKilo(p, grams) {
    putLoose(p, looseMath(resolveUnitPriceForCurrentMode(p), 1000, grams));
    showToast(`⚖️ ${p.name}: ${grams} غ`, 'success');
}

// نفس الرقم عند مورّدين: الموظف بيختار حسب المكتوب عالملصق
function askKilo(l, n, g) {
    const btn = (fn, name, sub) => `<button type="button" onclick="${fn}" style="display:block;width:100%;text-align:right;background:#f0fdfa;border:2px solid #99f6e4;border-radius:12px;padding:12px;margin-bottom:8px;cursor:pointer;font:900 1.05rem Cairo,sans-serif;color:#134e4a;">${name}<br><small style="color:#64748b;">${sub}</small></button>`;
    xModal('kiloAsk', '🧀 أي جبنة هيدي؟', `<p style="margin-top:0;font-weight:700;color:#475569;">في مورّدين بيستعملوا نفس الرقم. اختار اللي مجموعها قريب من «Total» عالملصق.</p>` +
        g.kilos.map((p, i) => btn(`pickKilo(${i})`, xEsc(p.name), `${l.grams} غ = ${kiloLBP(resolveUnitPriceForCurrentMode(p), l.grams).toLocaleString()} ل.ل · $${(resolveUnitPriceForCurrentMode(p) * l.grams / 1000).toFixed(2)}`)).join('') +
        g.todo.map((t, i) => btn(`pickKilo(${i}, true)`, xEsc(t.name), 'لسا بلا سعر كيلو — كبوس لتحطو')).join(''), 460);
    kiloNow = { l, n, g };
}
function pickKilo(i, todo) {
    const { l, n, g } = kiloNow;
    xCloseModal('kiloAsk');
    if (todo) openKilo({ l, n, key: l.key, todo: [g.todo[i]], guess: g.todo[i] });
    else putKilo(g.kilos[i], l.grams * n);
}

// أول مرة بينمسح هالنوع: اسم + سعر الكيلو
function openKilo(k) {
    kiloNow = k;
    const input = 'width:100%;box-sizing:border-box;padding:10px;border:2px solid #cbd5e1;border-radius:12px;font:900 1.15rem Cairo,sans-serif;';
    xModal('kiloModal', '🧀 جبنة بالوزن — مرة وحدة بس', `
        <p style="margin-top:0;font-weight:700;color:#475569;">حط سعر الكيلو، ومن هلق ورايح كل قطعة من هالنوع بتنحسب لحالها من وزنها.</p>
        ${k.todo.length > 1 ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">${k.todo.map((t, i) => `<button type="button" onclick="kiloFill(${i})" style="${X_BTN}background:#0f766e;">${xEsc(t.name)}</button>`).join('')}</div>` : ''}
        <label style="font-weight:800;">اسم الجبنة<input id="kilo-name" autocomplete="off" style="${input}"></label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:8px;">
            <label style="font-weight:800;">سعر البيع للكيلو $<input id="kilo-price" inputmode="decimal" autocomplete="off" oninput="kiloTyped()" style="${input}"></label>
            <label style="font-weight:800;">كلفة الكيلو $ (إذا بتعرفها)<input id="kilo-cost" inputmode="decimal" autocomplete="off" style="${input}"></label>
        </div>
        <div id="kilo-out" style="text-align:center;font-weight:900;font-size:1.1rem;color:#0f766e;min-height:1.8em;margin:10px 0;"></div>
        <button type="button" onclick="saveKiloFromLabel()" style="${X_BTN}background:#0f766e;width:100%;padding:12px;font-size:1.05rem;">✓ احفظ وحطها عالفاتورة (Enter)</button>
        <button type="button" onclick="kiloAsPiece()" style="background:none;border:0;color:#64748b;text-decoration:underline;cursor:pointer;margin-top:8px;font-family:inherit;">مش بالوزن؟ سجّل هالقطعة لحالها</button>`, 480);
    document.getElementById('kiloModal').addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) saveKiloFromLabel();
    });
    kiloFill(0);
    setTimeout(() => { const i = document.getElementById(k.guess ? 'kilo-price' : 'kilo-name'); if (i) { i.focus(); i.select(); } }, 30);
}
function kiloFill(i) {
    const t = kiloNow.guess = kiloNow.todo[i];
    document.getElementById('kilo-name').value = t ? t.name : '';
    document.getElementById('kilo-price').value = t ? t.price : '';
    kiloTyped();
}
const kiloNum = v => { const m = String(v || '').replace(/[٠-٩]/g, d => d.charCodeAt(0) - 0x660).replace(/[٫,]/g, '.').trim(); return /^\d+(\.\d+)?$/.test(m) ? Math.round(m * 100) / 100 : 0; };
function kiloTyped() {
    const kg = kiloNum(document.getElementById('kilo-price').value), g = kiloNow.l.grams;
    document.getElementById('kilo-out').innerHTML = kg > 0 ? `هالقطعة ${g} غ = ${kiloLBP(kg, g).toLocaleString()} ل.ل · <span dir="ltr">$${(kg * g / 1000).toFixed(2)}</span><br><small style="color:#64748b;">قارنها بـ «Total» عالملصق</small>` : '';
}
function kiloAsPiece() {
    const code = kiloNow.l.code;
    xCloseModal('kiloModal');
    openNewProductModal(code);
}
async function saveKiloFromLabel() {
    const k = kiloNow, val = id => document.getElementById(id).value;
    if (!k || k.busy) return;
    k.busy = true;
    const p = await saveKilo({ key: k.key, name: val('kilo-name'), price: kiloNum(val('kilo-price')), cost: ProductSync.costUSD(kiloNum(val('kilo-cost')), 0, xRate()), category: k.guess && k.guess.category });
    k.busy = false;
    if (!p) return;
    xCloseModal('kiloModal');
    putKilo(p, k.l.grams * k.n);
}

// بتحفظ صنف كيلو جديد أو بتعدّل سعر واحد موجود. بترجّع الصنف، أو null إذا في غلط
async function saveKilo({ p, key, name, price, cost, category }) {
    name = String(name || '').trim();
    const wrong = !name ? 'اكتب اسم الجبنة' : !(price > 0) ? 'اكتب سعر الكيلو بالدولار' : price > 100 ? 'سعر الكيلو طالع أكتر من 100 دولار' : ProductSync.entryProblem(name, price);
    if (wrong) { showToast('⚠️ ' + wrong, 'warning'); return null; }
    if (!/كيلو/.test(name)) name += ' (بالكيلو)';
    const f = { name, price, priceLBP: xLBP(price), looseGrams: 1000, ...(cost > 0 ? { cost } : {}) };
    if (p) {
        saveProductFields(p.id, { ...f, updatedAt: Date.now() });
        return Object.assign(p, f);
    }
    // رقم فاضي: 2701380 وبعدو 2701380-2...
    let id = key;
    for (let i = 2; findMatchingProduct(id) && i < 10; i++) id = key + '-' + i;
    if (findMatchingProduct(id)) { showToast('⚠️ هالرقم مستعمل كتير', 'error'); return null; }
    const ref = db.collection('products').doc(id);
    if (navigator.onLine) {
        const there = await Promise.race([ref.get({ source: 'server' }).catch(() => null), new Promise(r => setTimeout(() => r(null), 4000))]);
        if (there && there.exists) { showToast('⚠️ انضاف من جهاز تاني — استنّى شوي وامسح مرة تانية', 'warning'); return null; }
    }
    const data = { id, barcode: id, cost: 0, category: category || 'أجبان وألبان', stock: 0, isOutOfStock: true, unitType: 'piece', linkedPieceId: '', piecesPerBox: 0,
        soldCount: 0, image: '', oldPrice: null, createdAt: Date.now(), updatedAt: Date.now(), createdBy: currentEmployee || '', ...f };
    ref.set({ ...data, ...ProductSync.stamp() }).catch(e => showToast('❌ ما انرفع «' + name + '» عالسحابة: ' + (e.message || e), 'error'));
    const local = { ...data, syncAt: Date.now() };
    if (!products.some(x => x.id === id)) products.push(local);
    if (Array.isArray(productsBase) && productsBase !== products && !productsBase.some(x => x.id === id)) productsBase.push(local);
    rebuildProductIndexes();
    ProductSync.putLocal(local);
    return local;
}

// كل الأنواع بشاشة وحدة: أول تعبئة، وكل مرة بيتغيّر سعر
let kiloRows = [];
async function openKiloList() {
    if (!(await verifyReportsArchivePin('أدخل الرمز السري لتعديل أسعار الجبنة:'))) return;
    kiloRows = ProductSync.kiloGroups(products).flatMap(g => [...g.kilos.map(p => ({ key: g.key, p, name: p.name, price: p.price })),
        ...g.todo.map(t => ({ ...t, key: g.key, two: g.todo.length + g.kilos.length > 1 }))]).sort((a, b) => !!a.p - !!b.p || (b.count || 0) - (a.count || 0) || a.key.localeCompare(b.key));
    xModal('kiloList', '🧀 أسعار الجبنة بالكيلو', `
        <p style="margin-top:0;font-weight:700;color:#475569;">السعر المقترح محسوب من القطع اللي سعّرتها قبل. طابقو مع «Price $/kg» عالملصق، وEnter بيحفظ وبينزل عاللي بعدو.</p>
        ${kiloRows.map((r, i) => `<div style="display:flex;gap:8px;align-items:center;padding:7px 0;border-bottom:1px solid #e2e8f0;flex-wrap:wrap;">
            <span style="width:72px;color:#64748b;font-size:.8rem;">${r.key}</span>
            <input id="kl-n${i}" value="${xEsc(r.name)}" style="${X_INPUT}flex:1;min-width:190px;">
            <label style="font-weight:800;">$/كيلو <input id="kl-p${i}" value="${r.price}" inputmode="decimal" onkeydown="if(event.key==='Enter'){event.preventDefault();event.stopPropagation();if(!event.repeat)saveKiloRow(${i},true);}" style="${X_INPUT}width:78px;text-align:center;font-weight:900;"></label>
            <button type="button" id="kl-b${i}" onclick="saveKiloRow(${i})" style="${X_BTN}background:${r.p ? '#0f766e' : '#ea580c'};width:92px;">${r.p ? '✓ محفوظ' : '💾 احفظ'}</button>
            <small style="flex-basis:100%;color:#b45309;font-weight:700;">${r.mixed ? `⚠️ القطع القديمة كانت بأسعار مختلفة: من ${r.mixed[0].toFixed(1)} لـ ${r.mixed[1].toFixed(1)} $ للكيلو. ` : ''}${r.two ? '👥 نفس الرقم عند مورّدين' : ''}</small></div>`).join('') || '<p>ما في ملصقات جبنة بعد. امسح أول قطعة عالكاشير.</p>'}`, 760);
}
async function saveKiloRow(i, next) {
    const r = kiloRows[i], b = document.getElementById('kl-b' + i);
    if (!r || r.busy) return;
    r.busy = true;
    const p = await saveKilo({ p: r.p, key: r.key, category: r.category, name: document.getElementById('kl-n' + i).value, price: kiloNum(document.getElementById('kl-p' + i).value) });
    r.busy = false;
    if (!p) return;
    r.p = p;
    if (b) { b.textContent = '✓ محفوظ'; b.style.background = '#0f766e'; }
    const n = next && document.getElementById('kl-p' + (i + 1));
    if (n) { n.focus(); n.select(); }
}

// ============================================================
// ✖️ كمية سريعة: 12*باركود (وللفلت: 0.5*170 = نص، و100000*170 = بـ 100 ألف)
// ============================================================
function addProductWithQty(code, n) {
    if (n >= 1 && n <= 99 && n % 1 === 0 && tryKiloLabel(code, n)) return;
    const p = findMatchingProduct(code), price = p ? resolveUnitPriceForCurrentMode(p) : 0, piece = packPiece(p);
    if (piece) return addProductWithQty(piece.barcode || piece.name, n * p.piecesPerBox);
    if (canBeLoose(p) && price > 0 && n > 0 && (n >= 5000 || n % 1 || ProductSync.looseGrams(p) > 0)) {
        const base = ProductSync.looseGrams(p) || guessGrams(p.name) || 200;
        putLoose(p, looseMath(price, base, n * base, n >= 5000 ? n : 0, ozOf(p, price)));
        return;
    }
    n = Math.round(Number(n));
    if (!(n > 0) || n > 9999) { showToast('⚠️ الكمية مش صحيحة', 'warning'); return; }
    if (!p) {
        if (!tryAddScaleBarcode(code)) notifyUnknownBarcode(normalizeBarcodeValue(code));
        return;
    }
    addProduct(p.barcode || p.name);
    const idx = cart.findIndex(c => !c.isManual && !c.isWeighed && (c.id === p.id ||
        (c.barcode && p.barcode && normalizeBarcodeValue(c.barcode) === normalizeBarcodeValue(p.barcode))));
    if (idx < 0) return; // ما انضاف (مثلاً نفذ)
    if (n > 1) updateQtyManual(idx, (Number(cart[idx].qty) || 1) + n - 1);
    lastAddedIndex = idx;
    focusBarcodeInput();
}

// ============================================================
// ⚖️ ملصقات الميزان (EAN-13 بيبلّش بـ 2x)
// ============================================================
function getScaleSettings() {
    return Object.assign({ enabled: true, prefixes: '20,21,22,23,24,25,26,27,28,29', codeLen: 5, mode: 'weight', divisor: 1000, priceFactor: 1000 }, tRead(T_LS.scale, {}));
}

function parseScaleBarcode(raw) {
    const s = getScaleSettings();
    if (!s.enabled) return null;
    const code = String(raw || '').replace(/\s+/g, '');
    if (!/^\d{13}$/.test(code)) return null;
    const prefixes = String(s.prefixes).split(/[,\s]+/).filter(Boolean);
    if (!prefixes.includes(code.slice(0, 2))) return null;
    const len = Math.min(6, Math.max(4, parseInt(s.codeLen, 10) || 5));
    const item = code.slice(2, 2 + len);
    const valueStr = code.slice(2 + len, 12);
    const value = parseInt(valueStr, 10);
    if (!valueStr || !isFinite(value) || value <= 0) return null;
    return { item, value, settings: s };
}

function tryAddScaleBarcode(raw) {
    if (tryKiloLabel(raw)) return true;
    if (!tRead(T_LS.scale, null)) return false; // ما في ميزان بالمحل: باركود معمل بيبلّش بـ 2 هو صنف عادي
    const parsed = parseScaleBarcode(raw);
    if (!parsed) return false;
    const { item, value, settings } = parsed;
    const noZero = item.replace(/^0+/, '');
    const p = (products || []).find(x => String(x.plu || '') === item || String(x.plu || '') === noZero) ||
        findMatchingProduct(item) || (noZero && findMatchingProduct(noZero));
    if (!p) {
        showToast(`⚖️ ملصق ميزان لصنف رقم ${item} — ما في صنف باركودو ${noZero || item}. زيدو بهالرقم أوّل.`, 'warning');
        if (typeof playErrorBeep === 'function') playErrorBeep();
        return true; // منعتبرو انقرا (ما منفتح نافذة صنف جديد بالباركود الطويل)
    }
    const unitPrice = resolveUnitPriceForCurrentMode(p);
    let qty, label;
    if (settings.mode === 'price_lbp') {
        const lbp = value * (Number(settings.priceFactor) || 1);
        const usd = lbp / xRate();
        qty = unitPrice > 0 ? Math.round((usd / unitPrice) * 1000) / 1000 : 1;
        label = `${lbp.toLocaleString()} ل.ل`;
    } else if (settings.mode === 'price_usd') {
        const usd = value / 100;
        qty = unitPrice > 0 ? Math.round((usd / unitPrice) * 1000) / 1000 : 1;
        label = `$${usd.toFixed(2)}`;
    } else {
        qty = Math.round((value / (Number(settings.divisor) || 1000)) * 1000) / 1000;
        label = `${qty} كغ`;
    }
    if (!(qty > 0)) return false;
    cart.push({ ...p, price: unitPrice, retailPrice: parseFloat(p.price) || 0, qty, isWeighed: true, scaleLabel: label });
    lastAddedIndex = cart.length - 1;
    showToast(`⚖️ ${p.name}: ${label}`, 'success');
    renderCart();
    clearBarcodeInput();
    focusBarcodeInput();
    return true;
}

function openScaleSettings() {
    const s = getScaleSettings();
    xModal('scaleModal', '⚖️ إعدادات ملصقات الميزان', `
        <p style="font-size:.88rem;color:#475569;margin-top:0;">الميزان بيطبع باركود من 13 رقم بيبلّش بـ 2x: فيه رقم الصنف + الوزن أو السعر.
        <b>حطّ رقم الصنف (اللي على الميزان) كباركود للصنف بلوحة الإدارة</b>، وسعرو هو سعر الكيلو.</p>
        <label><input type="checkbox" id="sc-enabled" ${s.enabled ? 'checked' : ''}> مفعّل</label>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
            <label>البداية (مفصولة بفاصلة)<br><input id="sc-prefixes" value="${xEsc(s.prefixes)}" style="${X_INPUT}width:100%;"></label>
            <label>عدد أرقام الصنف<br><input id="sc-len" type="number" min="4" max="6" value="${s.codeLen}" style="${X_INPUT}width:100%;"></label>
            <label>شو بيطبع الميزان<br>
                <select id="sc-mode" style="${X_INPUT}width:100%;">
                    <option value="weight" ${s.mode === 'weight' ? 'selected' : ''}>الوزن (غرام)</option>
                    <option value="price_lbp" ${s.mode === 'price_lbp' ? 'selected' : ''}>السعر بالليرة</option>
                    <option value="price_usd" ${s.mode === 'price_usd' ? 'selected' : ''}>السعر بالدولار (سنت)</option>
                </select></label>
            <label>الوزن ÷ (غرام=1000)<br><input id="sc-div" type="number" value="${s.divisor}" style="${X_INPUT}width:100%;"></label>
            <label>سعر الليرة × (مثلاً 1000)<br><input id="sc-pf" type="number" value="${s.priceFactor}" style="${X_INPUT}width:100%;"></label>
        </div>
        <div style="margin-top:10px;display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <input id="sc-test" placeholder="جرّب: امسح ملصق ميزان هون" style="${X_INPUT}flex:1;" oninput="testScaleCode(this.value)">
            <button type="button" onclick="saveScaleSettings()" style="${X_BTN}background:#16a34a;">💾 احفظ</button>
        </div>
        <div id="sc-test-out" style="margin-top:6px;font-size:.88rem;font-weight:bold;"></div>`, 560);
}
function readScaleForm() {
    return {
        enabled: document.getElementById('sc-enabled').checked,
        prefixes: document.getElementById('sc-prefixes').value.trim() || '20',
        codeLen: parseInt(document.getElementById('sc-len').value, 10) || 5,
        mode: document.getElementById('sc-mode').value,
        divisor: Number(document.getElementById('sc-div').value) || 1000,
        priceFactor: Number(document.getElementById('sc-pf').value) || 1
    };
}
function saveScaleSettings() { tWrite(T_LS.scale, readScaleForm()); showToast('⚖️ انحفظت إعدادات الميزان', 'success'); xCloseModal('scaleModal'); }
function testScaleCode(v) {
    const saved = localStorage.getItem(T_LS.scale);
    tWrite(T_LS.scale, readScaleForm());
    const r = parseScaleBarcode(v);
    if (saved === null) localStorage.removeItem(T_LS.scale); else localStorage.setItem(T_LS.scale, saved);
    const out = document.getElementById('sc-test-out');
    if (!out) return;
    if (!r) { out.textContent = v.length >= 13 ? '❌ مش ملصق ميزان حسب الإعدادات' : ''; return; }
    const p = findMatchingProduct(r.item) || findMatchingProduct(r.item.replace(/^0+/, ''));
    out.textContent = `رقم الصنف: ${r.item} — القيمة: ${r.value} — ${p ? '✅ ' + p.name : '⚠️ ما في صنف بهالرقم'}`;
}

// ============================================================
// 💸 مصروف من الصندوق
// ============================================================
const EXPENSE_CATS = ['كهربا / اشتراك', 'مولّد', 'ديليفري', 'أغراض للمحل', 'معاش / يومية', 'إيجار', 'تصليح', 'غير شي'];

function saveExpense() {
    const a = readExpense(), category = document.getElementById('exp-cat').value;
    if (!a) { showToast('⚠️ اكتب المبلغ صح', 'warning'); document.getElementById('exp-amount').focus(); return; }
    if (!category) { showToast('⚠️ اختار على شو المصروف', 'warning'); return; }
    const entry = {
        kind: 'expense', id: tId('EXP'), employee: currentEmployee,
        amountUSD: a.usd, lbp: a.lbp,
        category,
        note: (document.getElementById('exp-note').value || '').trim().slice(0, 120),
        date: new Date().toISOString()
    };
    if (a.usd >= 100 && !confirm(`المبلغ كبير: $${a.usd.toFixed(2)} (${xLBP(a.usd).toLocaleString()} ل.ل) ${category}. متأكد؟`)) return;
    recordShiftSale(entry);
    // Firebase بيحفظها بالدور حتى لو ما في نت (الكتابة بتنرفع لحالها)
    try {
        db.collection('expenses').doc(entry.id).set({ ...entry, posDeviceId: typeof POS_DEVICE_ID !== 'undefined' ? POS_DEVICE_ID : '', savedAt: firebase.firestore.FieldValue.serverTimestamp() })
            .catch(e => console.warn('expense upload', e));
    } catch (e) {}
    showToast(`💸 انسجّل المصروف — بينطرح من الصندوق بإغلاق اليوم`, 'success');
    openExpenseModal();
}

// ============================================================
// ⏰ تواريخ الصلاحية
// ============================================================
const expiryWarned = new Set();
function expiryDaysSetting() { return Math.max(1, parseInt(tRead(T_LS.expiryDays, 30), 10) || 30); }
function daysUntil(dateStr) {
    if (!dateStr) return null;
    const d = new Date(dateStr + 'T00:00:00');
    if (isNaN(d)) return null;
    const t = new Date(xToday() + 'T00:00:00');
    return Math.round((d - t) / 86400000);
}
function warnIfExpiring(p) {
    if (!p || !p.expiryDate || expiryWarned.has(p.id)) return;
    const n = daysUntil(p.expiryDate);
    if (n === null) return;
    if (n < 0) { expiryWarned.add(p.id); showToast(`⛔ ${p.name}: منتهي الصلاحية (${p.expiryDate})!`, 'error'); if (typeof playErrorBeep === 'function') playErrorBeep(); }
    else if (n <= 7) { expiryWarned.add(p.id); showToast(`⏰ ${p.name}: بتخلص صلاحيتو بعد ${n} يوم`, 'warning'); }
}
function getExpiringList() {
    const lim = expiryDaysSetting();
    return (products || []).filter(p => p.expiryDate && p.active !== false && (Number(p.stock) || 0) > 0)
        .map(p => ({ p, n: daysUntil(p.expiryDate) }))
        .filter(x => x.n !== null && x.n <= lim)
        .sort((a, b) => a.n - b.n);
}

function openExpiryModal() {
    const list = getExpiringList();
    xModal('expiryModal', '⏰ تواريخ الصلاحية', `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
            <input id="exp-search" placeholder="امسح صنف لتحطّلو تاريخ صلاحية + Enter" style="${X_INPUT}flex:1;min-width:200px;" onkeydown="if(event.key==='Enter'){event.preventDefault();expiryPick();}">
            <label style="font-size:.85rem;">نبّهني قبل <input id="exp-days" type="number" min="1" value="${expiryDaysSetting()}" style="${X_INPUT}width:60px;" onchange="tWrite(T_LS.expiryDays, parseInt(this.value,10)||30);openExpiryModal();"> يوم</label>
        </div>
        <div id="exp-pick"></div>
        ${list.length ? `<table class="report-table" style="width:100%;">
            <thead><tr><th>الصنف</th><th>المخزون</th><th>الصلاحية</th><th>باقي</th><th></th></tr></thead>
            <tbody>${list.map(x => `<tr style="background:${x.n < 0 ? '#fee2e2' : x.n <= 7 ? '#fef3c7' : ''};">
                <td><b>${xEsc(x.p.name)}</b></td><td>${Number(x.p.stock) || 0}</td><td>${xEsc(x.p.expiryDate)}</td>
                <td style="font-weight:bold;color:${x.n < 0 ? '#dc2626' : '#b45309'};">${x.n < 0 ? 'خالص من ' + (-x.n) + ' يوم' : x.n === 0 ? 'اليوم!' : x.n + ' يوم'}</td>
                <td><button type="button" onclick="setExpiryFor('${xEsc(x.p.id)}')" style="${X_BTN}background:#475569;">✏️</button></td></tr>`).join('')}</tbody></table>`
            : '<p style="text-align:center;color:#64748b;">✓ ما في أصناف قرّبت تخلص صلاحيتها</p>'}
        <p style="font-size:.78rem;color:#64748b;">💡 أسهل شي: حطّ تاريخ الصلاحية وقت "استلام البضاعة".</p>`, 720);
    setTimeout(() => document.getElementById('exp-search')?.focus(), 50);
}
function expiryPick() {
    const res = xSearchProducts(document.getElementById('exp-search').value);
    const box = document.getElementById('exp-pick');
    if (res.length === 1) { setExpiryFor(res[0].id); return; }
    box.innerHTML = res.map(p => `<button type="button" onclick="setExpiryFor('${xEsc(p.id)}')" style="${X_BTN}background:#fff;color:#334155;border:1px solid #cbd5e1;margin:2px;">${xEsc(p.name)}</button>`).join('') || '<small>ما لقيت</small>';
}
async function setExpiryFor(id) {
    const p = tFindProduct(id);
    if (!p) return;
    const v = prompt(`تاريخ صلاحية "${p.name}" (مثلاً 2027-03-15)\nفاضي = شيل التاريخ:`, p.expiryDate || '');
    if (v === null) return;
    const val = v.trim();
    if (val && !/^\d{4}-\d{2}-\d{2}$/.test(val)) { alert('الصيغة: سنة-شهر-يوم، مثلاً 2027-03-15'); return; }
    await saveProductFields(p.id, { expiryDate: val || null });
    showToast(`⏰ ${p.name}: ${val || 'بلا تاريخ'}`, 'success');
    openExpiryModal();
}

// كتابة حقول صنف (بتنحفظ عالجهاز فوراً وبتنرفع لحالها لما يكون في نت)
async function saveProductFields(id, fields) {
    try { ProductSync.putLocal({ id: String(id), ...fields }); } catch (e) {}
    refreshProductsOverlay();
    try {
        const w = db.collection('products').doc(String(id)).set({ ...fields, ...ProductSync.stamp() }, { merge: true });
        w.catch(e => showToast('⚠️ ما انحفظ بالسحابة: ' + (e.message || e), 'error'));
        await Promise.race([w, new Promise(r => setTimeout(r, 4000))]);
    } catch (e) { console.warn(e); }
}

// ============================================================
// 📦 استلام بضاعة + 🔄 تبديل بلا فاتورة (حركات مخزون بتشتغل بلا نت)
// ============================================================
let recvLines = [];
let movesBusy = false, movesBackoffUntil = 0;

function getStockMoves() { return tRead(T_LS.moves, []); }
function setStockMoves(list) {
    if (!tWrite(T_LS.moves, list)) { showToast('⚠️ مساحة الجهاز ممتلئة!', 'error'); return false; }
    refreshProductsOverlay();
    updateToolsBadge();
    return true;
}

function knownSuppliers() {
    const s = new Set();
    (products || []).forEach(p => { if (p.lastSupplier) s.add(String(p.lastSupplier).trim()); });
    return [...s].filter(Boolean).sort((a, b) => a.localeCompare(b, 'ar')).slice(0, 200);
}

function openReceiveModal() {
    recvLines = [];
    xModal('receiveModal', '📦 استلام بضاعة (بتنضاف عالمخزون فوراً — حتى بلا نت)', `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <input id="recv-supplier" list="recv-sup-list" placeholder="اسم المورّد" style="${X_INPUT}flex:1;min-width:160px;">
            <datalist id="recv-sup-list">${knownSuppliers().map(s => `<option value="${xEsc(s)}">`).join('')}</datalist>
            <input id="recv-search" placeholder="امسح الصنف + Enter (أو 24*باركود)" style="${X_INPUT}flex:2;min-width:220px;" onkeydown="if(event.key==='Enter'){event.preventDefault();recvAddFromSearch();}">
        </div>
        <div id="recv-results"></div>
        <div id="recv-lines"></div>
        <div style="border-top:1px solid #e2e8f0;padding-top:8px;margin-top:8px;display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <b>مجموع الفاتورة: <span id="recv-total">$0.00</span></b>
            <label>دفعت هلق $ <input id="recv-paid" type="number" min="0" step="any" style="${X_INPUT}width:90px;" oninput="recvRender(false)"></label>
            <label><input type="checkbox" id="recv-drawer" checked> الدفعة من الصندوق</label>
            <span id="recv-debt" style="color:#7c3aed;font-weight:bold;"></span>
        </div>
        <button type="button" onclick="saveReceive()" style="${X_BTN}background:#16a34a;width:100%;margin-top:8px;padding:10px;font-size:.95rem;">💾 احفظ الاستلام وزيد المخزون</button>
        <p style="font-size:.78rem;color:#64748b;">💡 الباقي من فاتورة المورّد (إذا ما دفعتها كلها) بيصير دين بـ "ديون الموردين".</p>`, 900);
    setTimeout(() => document.getElementById('recv-search')?.focus(), 50);
    recvRender();
}

function recvAddProduct(p, qty = 1) {
    if (!p) return;
    const ex = recvLines.find(l => String(l.productId) === String(p.id));
    if (ex) ex.qty = Math.round((ex.qty + qty) * 1000) / 1000;
    else recvLines.push({ ...(ProductSync.looseGrams(p) > 0 ? { loose: true } : {}), productId: String(p.id), name: p.name || '', barcode: p.barcode || '', qty, cost: Number(p.cost) || 0, expiry: '', oldStock: Number(p.stock) || 0 });
    recvRender();
}
function recvAddFromSearch() {
    const input = document.getElementById('recv-search');
    let q = (input.value || '').trim(), qty = 1;
    const m = q.match(/^(\d+)\s*[*xX×]\s*(.+)$/);
    if (m) { qty = parseInt(m[1], 10) || 1; q = m[2].trim(); }
    // 🧀 ملصق جبنة: الوزن بيزيد عمخزون صنف الكيلو
    const l = ProductSync.kiloLabel(q), kilos = l ? (ProductSync.kiloGroups(products, l.key)[0] || { kilos: [] }).kilos : [];
    const res = kilos.length ? kilos : xSearchProducts(q);
    if (kilos.length) qty = qty * l.grams / 1000;
    const box = document.getElementById('recv-results');
    if (res.length === 1) { recvAddProduct(res[0], qty); input.value = ''; box.innerHTML = ''; input.focus(); return; }
    window.__recvPendingQty = qty;
    box.innerHTML = res.length ? res.map(p => `<button type="button" onclick="recvAddProduct(tFindProduct('${xEsc(p.id)}'), window.__recvPendingQty||1);document.getElementById('recv-results').innerHTML='';document.getElementById('recv-search').value='';document.getElementById('recv-search').focus();" style="${X_BTN}background:#fff;color:#334155;border:1px solid #cbd5e1;margin:2px;">${xEsc(p.name)}</button>`).join('')
        : `<small style="color:#dc2626;">ما لقيت "${xEsc(q)}" — زيدو كصنف جديد أوّل (من شاشة الكاشير)</small>`;
}
function recvTotal() { return xRound2(recvLines.reduce((s, l) => s + (Number(l.cost) || 0) * (Number(l.qty) || 0), 0)); }
function recvRender(full = true) {
    const total = recvTotal();
    const paid = Math.max(0, parseFloat(document.getElementById('recv-paid')?.value) || 0);
    const t = document.getElementById('recv-total'); if (t) t.textContent = `$${total.toFixed(2)} (${xLBP(total).toLocaleString()} ل.ل)`;
    const d = document.getElementById('recv-debt'); if (d) d.textContent = total - paid > 0.009 ? `📒 بيصير دين للمورّد: $${(total - paid).toFixed(2)}` : '';
    if (!full) return;
    const box = document.getElementById('recv-lines');
    if (!box) return;
    box.innerHTML = recvLines.length ? `<table class="report-table" style="width:100%;">
        <thead><tr><th>الصنف</th><th>المخزون هلق</th><th>الكمية</th><th>الكلفة للحبة $</th><th>الصلاحية</th><th>المجموع</th><th></th></tr></thead>
        <tbody>${recvLines.map((l, i) => `<tr>
            <td><b>${xEsc(l.name)}</b></td><td>${l.oldStock}</td>
            <td><input type="number" ${l.loose ? 'min="0" step="any"' : 'min="1"'} value="${l.qty}" style="${X_INPUT}width:70px;" onchange="recvLines[${i}].qty=${l.loose ? 'Math.round((parseFloat(this.value)||1)*1000)/1000' : 'Math.max(1,parseInt(this.value,10)||1)'};recvRender();"></td>
            <td><input type="number" min="0" step="any" value="${l.cost || ''}" style="${X_INPUT}width:80px;" onchange="recvLines[${i}].cost=ProductSync.costUSD(Math.max(0,parseFloat(this.value)||0),0,xRate());recvRender();"></td>
            <td><input type="date" value="${xEsc(l.expiry)}" style="${X_INPUT}" onchange="recvLines[${i}].expiry=this.value;"></td>
            <td>$${((Number(l.cost) || 0) * l.qty).toFixed(2)}</td>
            <td><button type="button" onclick="recvLines.splice(${i},1);recvRender();" style="${X_BTN}background:#dc2626;">✕</button></td></tr>`).join('')}</tbody></table>`
        : '<p style="text-align:center;color:#64748b;">امسح الأصناف اللي وصلت</p>';
}

function saveReceive() {
    if (!recvLines.length) { alert('ما في أصناف'); return; }
    const supplier = (document.getElementById('recv-supplier').value || '').trim().slice(0, 80);
    const total = recvTotal();
    const paid = Math.min(total, Math.max(0, parseFloat(document.getElementById('recv-paid').value) || 0));
    const fromDrawer = document.getElementById('recv-drawer').checked;
    if (total - paid > 0.009 && !supplier) { alert('اكتب اسم المورّد حتى ينسجّل الدين عليه'); return; }
    const pieces = Math.round(recvLines.reduce((s, l) => s + l.qty, 0) * 1000) / 1000;
    if (!confirm(`استلام ${recvLines.length} صنف (${pieces} قطعة)${supplier ? ' من ' + supplier : ''}\nالمجموع $${total.toFixed(2)} — دفعت $${paid.toFixed(2)}${total - paid > 0.009 ? `\nدين للمورّد: $${(total - paid).toFixed(2)}` : ''}\n\nمتأكد؟`)) return;
    const deltas = {};
    recvLines.forEach(l => { deltas[l.productId] = (deltas[l.productId] || 0) + l.qty; });
    const move = {
        id: tId('RCV'), type: 'receive', supplier, employee: currentEmployee, at: new Date().toISOString(),
        lines: recvLines.map(l => ({ productId: l.productId, name: l.name, barcode: l.barcode, qty: l.qty, cost: Number(l.cost) || 0, expiry: l.expiry || '' })),
        totalUSD: total, paidUSD: paid, fromDrawer, localDeltas: deltas
    };
    if (!setStockMoves([...getStockMoves(), move])) return;
    // الكلفة والصلاحية والمورّد عالجهاز فوراً (الكمية بتنحسب من الحركة نفسها)
    try {
        ProductSync.putLocal(move.lines.map(l => {
            const o = { id: l.productId, lastReceivedAt: Date.now() };
            if (l.cost > 0) o.cost = l.cost;
            if (l.expiry) o.expiryDate = l.expiry;
            if (supplier) o.lastSupplier = supplier;
            return o;
        }));
        refreshProductsOverlay();
    } catch (e) {}
    if (paid > 0 && fromDrawer) recordShiftSale({ kind: 'supplier_payment', employee: currentEmployee, amountUSD: paid, supplier, ref: move.id, date: new Date().toISOString() });
    showToast(`📦 انضافت البضاعة عالمخزون (${pieces} قطعة)`, 'success');
    xCloseModal('receiveModal');
    processStockMoves();
}

// 🔄 تبديل / إرجاع بلا فاتورة
let excLines = [];
function openExchangeModal() {
    excLines = [];
    xModal('exchangeModal', '🔄 تبديل أو إرجاع صنف بلا فاتورة', `
        <p style="margin-top:0;font-size:.88rem;color:#475569;">١) امسح الأصناف اللي رجّعها الزبون. ٢) احفظ (بترجع عالمخزون والمبلغ بينطرح من الصندوق). ٣) إذا بدو صنف تاني، امسحو عالفاتورة عادي.</p>
        <input id="exc-search" placeholder="امسح الصنف المرتجع + Enter" style="${X_INPUT}width:100%;" onkeydown="if(event.key==='Enter'){event.preventDefault();excAddFromSearch();}">
        <div id="exc-results"></div>
        <div id="exc-lines" style="margin-top:8px;"></div>
        <div id="exc-summary" style="margin-top:8px;font-weight:bold;"></div>
        <button type="button" onclick="saveExchange()" style="${X_BTN}background:#0f766e;width:100%;margin-top:8px;padding:10px;font-size:.95rem;">↩️ احفظ المرتجع</button>`, 720);
    setTimeout(() => document.getElementById('exc-search')?.focus(), 50);
    excRender();
}
function excAdd(p) {
    if (!p) return;
    const ex = excLines.find(l => String(l.productId) === String(p.id));
    if (ex) ex.qty++;
    else excLines.push({ productId: String(p.id), name: p.name || '', barcode: p.barcode || '', qty: 1, price: Number(p.price) || 0, cost: Number(p.cost) || 0 });
    excRender();
}
function excAddFromSearch() {
    const input = document.getElementById('exc-search');
    const res = xSearchProducts(input.value);
    const box = document.getElementById('exc-results');
    if (res.length === 1) { excAdd(res[0]); input.value = ''; box.innerHTML = ''; return; }
    box.innerHTML = res.map(p => `<button type="button" onclick="excAdd(tFindProduct('${xEsc(p.id)}'));document.getElementById('exc-results').innerHTML='';" style="${X_BTN}background:#fff;color:#334155;border:1px solid #cbd5e1;margin:2px;">${xEsc(p.name)}</button>`).join('') || '<small>ما لقيت</small>';
}
function excValue() { return xRound2(excLines.reduce((s, l) => s + l.price * l.qty, 0)); }
function excRender() {
    const box = document.getElementById('exc-lines');
    if (!box) return;
    box.innerHTML = excLines.length ? `<table class="report-table" style="width:100%;"><tbody>${excLines.map((l, i) => `<tr>
        <td><b>${xEsc(l.name)}</b></td>
        <td><input type="number" min="1" value="${l.qty}" style="${X_INPUT}width:60px;" onchange="excLines[${i}].qty=Math.max(1,parseInt(this.value,10)||1);excRender();"></td>
        <td>$<input type="number" min="0" step="0.01" value="${l.price}" style="${X_INPUT}width:80px;" onchange="excLines[${i}].price=Math.max(0,parseFloat(this.value)||0);excRender();"></td>
        <td>${xLBP(l.price * l.qty).toLocaleString()} ل.ل</td>
        <td><button type="button" onclick="excLines.splice(${i},1);excRender();" style="${X_BTN}background:#dc2626;">✕</button></td></tr>`).join('')}</tbody></table>` : '';
    const v = excValue();
    const cartNow = Array.isArray(cart) && cart.length ? getCurrentInvoiceTotals().totalUSD : 0;
    const s = document.getElementById('exc-summary');
    if (s) s.innerHTML = v > 0 ? `قيمة المرتجع: ${xMoney(v)}` + (cartNow > 0
        ? `<br>الفاتورة المفتوحة: ${xMoney(cartNow)} — ${cartNow >= v ? `الزبون بيدفع الفرق: ${xMoney(cartNow - v)}` : `رجّعلو: ${xMoney(v - cartNow)}`}`
        : `<br>إذا ما أخد شي: رجّعلو ${xMoney(v)}`) : '';
}
function saveExchange() {
    if (!excLines.length) { alert('امسح الصنف المرتجع'); return; }
    const v = excValue();
    if (!confirm(`↩️ مرتجع بلا فاتورة بقيمة $${v.toFixed(2)} (${xLBP(v).toLocaleString()} ل.ل)\nالأصناف بترجع عالمخزون والمبلغ بينطرح من الصندوق. متأكد؟`)) return;
    const id = tId('EXC');
    const deltas = {};
    excLines.forEach(l => { deltas[l.productId] = (deltas[l.productId] || 0) + l.qty; });
    const items = excLines.map(l => ({ productId: l.productId, name: l.name, barcode: l.barcode, qty: l.qty, price: l.price, cost: l.cost }));
    const move = { id, type: 'return', employee: currentEmployee, at: new Date().toISOString(), lines: items, valueUSD: v, valueLBP: xLBP(v), localDeltas: deltas };
    if (!setStockMoves([...getStockMoves(), move])) return;
    recordShiftSale({ invoiceNumber: id, employee: currentEmployee, isRefund: true, method: 'Cash', saleType: 'retail', totalUSD: -v, totalLBP: -xLBP(v), date: move.at });
    recordLocalSale({ invoiceNumber: id, refundOf: 'تبديل بلا فاتورة', isRefund: true, employee: currentEmployee, items, totalUSD: -v, totalLBP: -xLBP(v), date: move.at });
    showToast(`↩️ انسجّل المرتجع ($${v.toFixed(2)}) — إذا بدو صنف تاني امسحو عالفاتورة`, 'success');
    xCloseModal('exchangeModal');
    processStockMoves();
}

// ============================================================
// 🗑️ إلغاء فاتورة: بتنقص من الوردية والكميات بترجع فوراً (حتى بلا نت)، والسحابة بتتحدّث لحالها بعدين
// الفاتورة ما بتنمحى: بتضل بالمراجعة مكتوب عليها "ملغاة"
// ============================================================
let voidBusy = false;
const voidId = inv => 'VOID-' + inv;
function isVoidPending(inv) { return getStockMoves().some(m => m.type === 'void' && m.invoice === inv); }
function isInvoiceQueued(inv) {
    return getOfflineQueue().some(r => r && (String(r.id) === inv || String(r.invoicePayload?.invoiceNumber || '') === inv));
}
function voidLocalProduct(it) {
    const id = String(it.productId || it.id || ''), bc = String(it.barcode || '');
    return (id && products.find(p => String(p.id) === id)) || (bc && products.find(p => String(p.id) === bc || String(p.barcode || '') === bc)) || null;
}
function saveShiftEntries(list) {
    try { localStorage.setItem(SHIFT_LOG_KEY, JSON.stringify(list)); return true; } catch (e) { console.warn('shift log', e); return false; }
}

async function cancelInvoice(i) {
    const s = window.archivedInvoicesCache?.[i];
    if (!s || s.isRefund || voidBusy) return;
    const inv = String(s.invoiceNumber);
    voidBusy = true;
    try {
        if (!(await verifyReportsArchivePin())) return;
        const back = (await InvoiceStore.list(new Date(s.date), null, 50000)).filter(v => v.isRefund && v.refundOf === inv);
        if (isVoidPending(inv) || back.some(v => v.invoiceNumber === voidId(inv))) { alert('هالفاتورة ملغاة من قبل.'); return; }
        const partly = 'هالفاتورة مرجّع منها من قبل، ما فينا نلغيها كلها. رجّع الباقي من "إرجاع فاتورة".';
        if (back.length) { alert(partly); return; }
        // إذا في سحابة منتأكد إنو ما انرجعت من جهاز تاني. إذا ما في، منتأكد وقت الرفع
        let cloud = null;
        if (navigator.onLine && !isInvoiceQueued(inv)) {
            try { const d = await cloudWithin(db.collection('sales').doc(inv).get({ source: 'server' }), 4000); if (d.exists) cloud = d.data(); } catch (e) {}
        }
        if (cloud && (cloud.refunded || Object.keys(cloud.returnedQty || {}).length)) { alert(cloud.voided ? 'هالفاتورة ملغاة من قبل.' : partly); return; }

        const usd = Number(s.totalUSD) || 0, lbp = Number(s.totalLBP) || 0;
        const shift = getShiftEntries();
        const entry = shift.find(e => !e.isRefund && !e.kind && String(e.invoiceNumber) === inv);
        const debt = Math.min(usd, Math.max(0, Number(entry?.debtUSD ?? (cloud || s).debt?.amountUSD) || 0));
        const method = String((s.paymentMeta && s.paymentMeta.method) || entry?.method || 'Cash');
        const cash = Math.max(0, usd - debt), cashPart = wishCashBack(s, cash);
        const today = localDateKey(new Date()), sameDay = !!entry && localDateKey(entry.date) === today;
        const wishBack = sameDay ? Number(entry.wishChangeUSD) || 0 : 0; // الفاتورة الملغاة ما بتنحسب أبداً، فالباقي لازم يرجع عالصندوق
        const names = (s.items || []).slice(0, 8).map(it => `• ${it.name || 'صنف'} × ${qtyText(it)}`).join('\n') + ((s.items || []).length > 8 ? `\n... و${s.items.length - 8} أصناف كمان` : '');
        if (!confirm(`🗑️ إلغاء الفاتورة #${inv} كلها؟\n${names}\n\nالمجموع: $${usd.toFixed(2)} (${lbp.toLocaleString()} ل.ل)\n` +
            (debt > 0 ? `منها دين بينشال عن الزبون: $${debt.toFixed(2)}\n` : '') +
            (wishBack > 0 ? `الزبون حوّل $${(cash + wishBack).toFixed(2)} Wish وأخد $${wishBack.toFixed(2)} باقي كاش: خود منو الكاش ورجّعلو كل المبلغ Wish\n`
                : cash > 0 ? `رجّع للزبون إذا كان دفع: $${cash.toFixed(2)}${payKind(method) ? wishBackText(cash, cashPart, method) : ''}\n` : '') +
            `\n${sameDay ? 'بتنقص من الوردية' : 'هالفاتورة مش من وردية اليوم على هالجهاز: بتنطرح من وردية اليوم كمرتجع'}، والكميات بترجع للمخزون.`)) return;

        const at = new Date().toISOString(), deltas = {};
        const items = (s.items || []).map(it => ({ productId: it.productId || '', name: it.name || '', barcode: it.barcode || '', qty: Number(it.qty) || 1, price: Number(it.price) || 0, cost: Number(it.cost) || 0, isManual: !!it.isManual }));
        items.forEach(it => { const p = it.isManual ? null : voidLocalProduct(it); if (p) deltas[p.id] = (deltas[p.id] || 0) + it.qty; });
        const move = { id: voidId(inv), uid: tId('V'), type: 'void', invoice: inv, employee: currentEmployee, at, valueUSD: usd, valueLBP: lbp, cashPartUSD: cashPart, localDeltas: deltas };
        if (!setStockMoves([...getStockMoves(), move])) return;

        if (sameDay) {
            entry.voided = true; entry.voidedAt = at; entry.voidedBy = currentEmployee;
            if (!saveShiftEntries(shift)) {
                setStockMoves(getStockMoves().filter(m => m.uid !== move.uid));
                alert('⚠️ مساحة الجهاز ممتلئة، ما انلغت الفاتورة.');
                return;
            }
        } else {
            recordShiftSale({ invoiceNumber: move.id, employee: currentEmployee, isRefund: true, method, saleType: s.saleType || 'retail', totalUSD: -usd, totalLBP: -lbp, debtReducedUSD: debt, wishCashUSD: cashPart, date: at });
        }
        recordLocalSale({ invoiceNumber: move.id, refundOf: inv, isRefund: true, employee: currentEmployee, saleType: s.saleType, paymentMeta: { method, cashPartUSD: cashPart }, items, totalUSD: -usd, totalLBP: -lbp, date: at });
        if (addOnSale && addOnSale.root === inv) clearAddOn();
        showToast(`🗑️ انلغت الفاتورة #${inv}` + (cash > 0 ? ` — رجّع للزبون $${(cash + wishBack).toFixed(2)}${wishBack > 0 ? ` Wish وخود منو $${wishBack.toFixed(2)} كاش` : payKind(method) ? wishBackText(cash, cashPart, method) : ''}` : ''), 'success');
        await new Promise(r => setTimeout(r, 60));
        await renderReviewInvoices();
        processStockMoves();
    } finally { voidBusy = false; }
}

// طلعت الفاتورة مرجّعة من جهاز تاني: منرجّع الوردية متل ما كانت حتى ما تنطرح مرتين
async function undoLocalVoid(move) {
    saveShiftEntries(getShiftEntries().filter(e => e.invoiceNumber !== move.id).map(e => {
        if (e.voided && String(e.invoiceNumber) === move.invoice) { const { voided, voidedAt, voidedBy, ...rest } = e; return rest; }
        return e;
    }));
    try { localStorage.setItem(LOCAL_SALES_KEY, JSON.stringify(getLocalSalesJournal().filter(x => x.invoiceNumber !== move.id))); } catch (e) {}
    await InvoiceStore.remove(move.id);
    showToast(`⚠️ الفاتورة #${move.invoice} كانت مرجّعة أو ملغاة من جهاز تاني، فرجّعنا الوردية هون متل ما كانت`, 'warning');
}

// مستند كل صنف والكمية اللي بترجعلو (قبل المعاملة، لأن البحث بالباركود ما بيصير جوّاها)
async function stockRefsOf(items) {
    const byDoc = new Map();
    for (const it of (items || [])) {
        if (it.isManual) continue;
        const target = String(it.productId || it.id || it.barcode || '').trim(), bc = String(it.barcode || '').trim();
        if (!target) continue;
        let ref = db.collection('products').doc(target);
        if (!products.some(p => String(p.id) === target) && !(await ref.get()).exists) {
            const m = bc ? await db.collection('products').where('barcode', '==', bc).limit(2).get() : null;
            if (!m || m.size !== 1) continue;
            ref = m.docs[0].ref;
        }
        const prev = byDoc.get(ref.path);
        byDoc.set(ref.path, { ref, qty: (prev ? prev.qty : 0) + (Number(it.qty) || 1) });
    }
    return [...byDoc.values()];
}

// بترجع true إذا خلصت، و'conflict' إذا الفاتورة كانت مرجّعة من قبل
async function commitVoidMove(move) {
    const sales = db.collection('sales');
    let saleRef = sales.doc(move.invoice), first = await saleRef.get({ source: 'server' });
    if (!first.exists) {
        const q = await sales.where('invoiceNumber', '==', move.invoice).limit(1).get({ source: 'server' });
        if (q.empty) return true; // الفاتورة ما وصلت عالسحابة أبداً: ما في شي ينطرح هونيك
        first = q.docs[0]; saleRef = first.ref;
    }
    const list = await stockRefsOf(first.data().items), voidRef = sales.doc(move.id), now = () => firebase.firestore.FieldValue.serverTimestamp();
    let written = [], savedDebt = null;
    const result = await db.runTransaction(async tx => {
        written = []; savedDebt = null;
        const done = await tx.get(voidRef);
        if (done.exists) return done.data().voidUid === move.uid ? true : 'conflict';
        const fresh = await tx.get(saleRef);
        if (!fresh.exists) return true;
        const fd = fresh.data() || {};
        if (fd.refunded || Object.keys(fd.returnedQty || {}).length) return 'conflict';
        const snaps = await Promise.all(list.map(e => tx.get(e.ref)));

        // النقاط: اللي ربحها بتنشال، واللي صرفها بترجعلو
        const phone = String(fd.customerPhone || '').trim();
        const earned = parseInt(fd.pointsEarned, 10) || 0, spent = Math.max(0, parseInt(fd.pointsRedeemed, 10) || 0);
        const uRef = phone && !phone.includes('/') && (earned > 0 || spent > 0) ? db.collection('users').doc(phone) : null;
        const uSnap = uRef ? await tx.get(uRef) : null;
        const debt = fd.debt && Number(fd.debt.amountUSD) > 0 && (fd.debt.key || fd.debt.phone) ? fd.debt : null;
        const dRef = debt ? db.collection('debts').doc(String(debt.key || debt.phone)) : null;
        const dSnap = dRef ? await tx.get(dRef) : null;

        // ---- الكتابات ----
        snaps.forEach((sn, k) => {
            if (!sn.exists) return;
            const d = sn.data() || {}, stock = Math.max(0, Number(d.stock) || 0) + list[k].qty;
            tx.update(list[k].ref, { stock, isOutOfStock: false, soldCount: Math.max(0, (Number(d.soldCount) || 0) - list[k].qty), ...ProductSync.stamp() });
            written.push({ id: String(list[k].ref.id), stock, isOutOfStock: false });
        });
        let debtCut = 0;
        if (dSnap && dSnap.exists) {
            const dd = dSnap.data() || {}, entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [];
            debtCut = xRound2(Number(debt.amountUSD));
            entries.push({ type: 'refund', invoice: move.invoice, amountUSD: -debtCut, at: move.at, employee: move.employee });
            const next = { balanceUSD: Math.max(0, xRound2((Number(dd.balanceUSD) || 0) - debtCut)), entries, lastAt: move.at };
            savedDebt = { key: String(debt.key || debt.phone), data: { ...dd, ...next } };
            tx.update(dRef, { ...next, updatedAt: now() });
        }
        if (uSnap && uSnap.exists) {
            const ud = uSnap.data() || {}, prev = Math.max(0, Number(ud.totalPoints !== undefined ? ud.totalPoints : ud.points) || 0);
            const points = Math.max(0, prev - earned + spent);
            tx.update(uRef, { points, totalPoints: points });
            tx.set(db.collection('loyalty_public').doc(phone), { points, updatedAt: now() });
        }
        const returnedQty = {};
        (fd.items || []).forEach((it, i) => { returnedQty[i] = Number(it.qty) || 1; });
        tx.update(saleRef, { returnedQty, refundedUSD: Number(fd.totalUSD) || 0, pointsReturned: uSnap && uSnap.exists ? earned : 0, debtRefundedUSD: debtCut,
            refunded: true, refundedAt: now(), voided: true, voidedBy: move.employee || '', voidedAt: move.at });
        tx.set(voidRef, { invoiceNumber: move.id, voidUid: move.uid, refundOf: move.invoice, isRefund: true, isVoid: true, items: fd.items || [], employee: move.employee || '', paymentMeta: { method: (fd.paymentMeta && fd.paymentMeta.method) || 'Cash', ...(move.cashPartUSD > 0 ? { cashPartUSD: move.cashPartUSD } : {}) },
            totalUSD: -(Number(fd.totalUSD) || 0), totalLBP: -(Number(fd.totalLBP) || 0), date: move.at, time: now() });
        return true;
    });
    if (written.length) { try { ProductSync.putLocal(written); } catch (e) {} }
    if (savedDebt) noteDebtSaved(savedDebt.key, savedDebt.data);
    return result;
}

// ============================================================
// ↩️ إرجاع من فاتورة (صنف أو أكتر أو كلها): كل فواتير اليوم من الجهاز، حتى بلا نت.
// بتنزل من الوردية والكميات بترجع فوراً، والسحابة بتتحدّث لحالها بعدين متل الإلغاء
// ============================================================
let refundBusy = false, rfToday = null, rfAll = null, rfSale = null, rfPick = {}, rfRun = 0, rfTimer = null, rfFetchedAt = 0;
const rfQty = it => Number(it.qty) || 1;
const rfRound = n => Math.round(n * 10000) / 10000;
const rfSame = (a, b) => !!a && !!b && String(a.barcode || '') === String(b.barcode || '') && String(a.name || '') === String(b.name || '');

// فواتير + شو انرجع من كل وحدة
function rfIndex(list) {
    const back = new Map();
    list.forEach(s => { if (s.isRefund && s.refundOf) back.set(String(s.refundOf), [...(back.get(String(s.refundOf)) || []), s]); });
    return { back, sales: list.filter(s => !s.isRefund && Number(s.totalUSD) >= 0) };
}
// كم باقي من كل سطر، وكم انرجع مصاري من قبل
function rfState(s, back) {
    const items = s.items || [], records = back.get(String(s.invoiceNumber)) || [], cloud = s.returnedQty || {};
    const voided = records.some(r => String(r.invoiceNumber).startsWith('VOID-')) || isVoidPending(String(s.invoiceNumber));
    const gone = items.map(() => 0);
    records.forEach(r => (r.items || []).forEach(it => {
        let q = rfQty(it);
        if (it.line >= 0 && rfSame(items[it.line], it)) { gone[it.line] += q; return; }
        // مرتجع قديم بلا رقم السطر: السطر اللي السحابة بتقول إنو انرجع أولاً
        const lines = items.map((_, i) => i).filter(i => rfSame(items[i], it)).sort((a, b) => ((Number(cloud[b]) || 0) - gone[b]) - ((Number(cloud[a]) || 0) - gone[a]));
        for (const i of lines) { const t = Math.min(q, Math.max(0, rfQty(items[i]) - gone[i])); gone[i] += t; q -= t; if (q <= 0) break; }
    }));
    const left = items.map((it, i) => voided || s.refunded ? 0 : Math.max(0, rfRound(rfQty(it) - Math.max(gone[i], Number(cloud[i]) || 0))));
    const recUSD = xRound2(records.reduce((n, r) => n + Math.abs(Number(r.totalUSD) || 0), 0)), recLBP = records.reduce((n, r) => n + Math.abs(Number(r.totalLBP) || 0), 0);
    const backUSD = Math.max(recUSD, Number(s.refundedUSD) || 0);
    return { left, voided, backUSD, backLBP: backUSD > recUSD + 0.01 ? -1 : recLBP, some: !voided && items.some((it, i) => left[i] < rfQty(it)), done: !left.some(q => q > 0) };
}
// فاتورة اندفعت Wish وكاش: المرتجع بيرجع من الكاش أول، وبعدو Wish
const wishCashBack = (s, usd, before = 0) => xRound2(Math.min(usd, Math.max(0, wishCashOf(s.paymentMeta) - before)));
const wishBackText = (usd, cash, method) => cash > 0 ? ` (كاش $${cash.toFixed(2)}${usd - cash > 0.004 ? ` + ${payKind(method)} $${(usd - cash).toFixed(2)}` : ''})` : ` (${payKind(method) === 'Wish' ? 'Wish' : 'عالبطاقة'})`;
// قيمة المرتجع: سعر الصنف × الكمية بنفس نسبة خصم الفاتورة. وإذا رجع كل الباقي، بيرجع الباقي من المبلغ بالظبط
function rfMoney(s, st, pick) {
    const items = s.items || [], usdAll = Number(s.totalUSD) || 0, lbpAll = Number(s.totalLBP) || 0;
    const gross = items.reduce((n, it) => n + (Number(it.price) || 0) * rfQty(it), 0), ratio = gross > 0 ? Math.min(1, usdAll / gross) : 1;
    const picked = Object.entries(pick).reduce((n, [i, q]) => n + (Number(items[i]?.price) || 0) * q, 0);
    const full = st.left.every((q, i) => (pick[i] || 0) >= q), room = Math.max(0, xRound2(usdAll - st.backUSD));
    const usd = full ? room : Math.min(room, xRound2(picked * ratio));
    const lbp = full && st.backLBP >= 0 ? Math.max(0, lbpAll - st.backLBP) : usdAll > 0 ? Math.round(lbpAll * (usd / usdAll) / 500) * 500 : 0;
    // 📒 فاتورة دين: بينقص من الدين أولاً (قد ما باقي عليه)، والباقي كاش
    const debt = s.debt && Number(s.debt.amountUSD) > 0 ? s.debt : null, key = debt ? String(debt.key || debt.phone || '') : '';
    let debtCut = 0;
    if (key) {
        const known = xFindDebt(key), owes = known ? Math.max(0, Number(known.balanceUSD) || 0) : Infinity;
        debtCut = xRound2(Math.min(usd, Math.max(0, Number(debt.amountUSD) - st.backUSD), owes));
    }
    return { usd, lbp, debtCut, debtKey: key, cash: xRound2(usd - debtCut) };
}

function openRefundModal() {
    const modal = document.getElementById('refundModal');
    if (!modal) return;
    const input = document.getElementById('refund-search-input');
    input.value = '';
    rfSale = null; rfPick = {}; rfAll = null; rfToday = null;
    modal.style.display = 'flex';
    renderRefundSale();
    searchInvoicesForRefund();
    refreshRefundCloud();
    input.focus();
}
function closeRefundModal() {
    const modal = document.getElementById('refundModal');
    if (modal) modal.style.display = 'none';
    focusBarcodeInput();
}
const refundOpen = () => document.getElementById('refundModal')?.style.display === 'flex';

// فواتير الأجهزة التانية بالخلفية: أول مرة كل اليوم، وبعدها الجديد بس
async function refreshRefundCloud() {
    if (!navigator.onLine || Date.now() - rfFetchedAt < 60000) return;
    rfFetchedAt = Date.now();
    try {
        await fetchDayInvoices(localDateKey(new Date()), 20000);
        await reloadRefunds();
    } catch (e) { rfFetchedAt = 0; console.warn('refund cloud', e); }
}
async function reloadRefunds() {
    rfAll = rfToday = null;
    if (!refundOpen()) return;
    await searchInvoicesForRefund();
    if (rfSale) await pickRefundInvoice(rfSale.invoiceNumber, true);
}

function onRefundSearch() { clearTimeout(rfTimer); rfTimer = setTimeout(searchInvoicesForRefund, 200); }
async function onRefundSearchKey(e) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    clearTimeout(rfTimer);
    const found = await searchInvoicesForRefund();
    const q = document.getElementById('refund-search-input').value.trim();
    if (!found || !q) return;
    if (found.length === 1) pickRefundInvoice(found[0].invoiceNumber);
    else if (!found.length && navigator.onLine) { // فاتورة قديمة من جهاز تاني: بالرقم الكامل من السحابة
        try {
            const snap = await cloudWithin(db.collection('sales').where('invoiceNumber', '==', q.replace(/^#/, '').toUpperCase()).limit(2).get(), 8000);
            const list = snap.docs.map(InvoiceStore.fromCloud).filter(s => s && !s.isRefund);
            if (!list.length) { showToast('ما لقينا فاتورة بهالرقم', 'warning'); return; }
            await InvoiceStore.put(list);
            rfAll = null;
            await searchInvoicesForRefund();
            pickRefundInvoice(list[0].invoiceNumber);
        } catch (err) { console.warn('refund find', err); showToast('⚠️ ما قدرنا نفتّش بالسحابة هلق', 'warning'); }
    }
}

function rfMatches(s, q, amount) {
    const digits = /^\d+$/.test(q), id = String(s.invoiceNumber).toLowerCase();
    if (amount && matchesAmount(s, amount)) return true;
    if ((!digits || q.length > 3) && id.includes(q)) return true;
    if (digits && q.length > 5 && String(s.customerPhone || '').includes(q)) return true;
    if (!digits && [s.wholesaleName, s.debt && s.debt.name].some(n => n && xNormName(n).includes(q))) return true;
    return (s.items || []).some(it => digits ? String(it.barcode || '') === q : xNormName(it.name).includes(q));
}

async function searchInvoicesForRefund() {
    const run = ++rfRun, box = document.getElementById('refund-results-list'), count = document.getElementById('refund-count');
    if (!box) return null;
    const raw = document.getElementById('refund-search-input').value, q = xNormName(raw.replace(/^\s*#/, ''));
    const start = new Date(); start.setHours(0, 0, 0, 0);
    let data = q ? rfAll : rfToday;
    if (!data) {
        data = rfIndex(await InvoiceStore.list(q ? null : start, null, 50000));
        if (run !== rfRun) return null; // انكتب شي تاني بهالوقت
        if (q) rfAll = data; else rfToday = data;
    }
    const amount = q && /^[\d.,٠-٩٫٬\s$]+$/.test(q) ? parseReviewAmount(q) : null;
    const found = q ? data.sales.filter(s => rfMatches(s, q, amount)) : data.sales, MAX = 150, shown = q ? found.slice(0, MAX) : found;
    count.textContent = q ? (found.length ? `🔎 ${found.length} فاتورة من كل الأيام${found.length > MAX ? ` — ظاهر آخر ${MAX}` : ''}` : '')
        : `🧾 فواتير اليوم: ${found.length}${navigator.onLine ? '' : ' — 📴 بلا نت: فواتير هالجهاز'}`;
    const today = localDateKey(new Date());
    box.innerHTML = shown.length ? shown.map(s => {
        const st = rfState(s, data.back), at = new Date(s.date), id = xEsc(s.invoiceNumber);
        const when = at.toLocaleString('ar-LB', localDateKey(at) === today ? { hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' });
        const names = (s.items || []).slice(0, 4).map(it => it.name || 'صنف').join('، ') + ((s.items || []).length > 4 ? ` +${s.items.length - 4}` : '');
        const tag = st.voided ? '🗑️ ملغاة' : st.done ? '↩️ انرجعت كلها' : st.some ? '↩️ انرجع جزء' : '';
        return `<button type="button" class="rf-row${rfSale && rfSale.invoiceNumber === s.invoiceNumber ? ' on' : ''}${st.done ? ' done' : ''}" data-inv="${id}" onclick="pickRefundInvoice(this.dataset.inv)">
            <span class="rf-top"><b>${xEsc(when)}</b> <span class="rf-sum">${(Number(s.totalLBP) || 0).toLocaleString()} ل.ل <small>$${(Number(s.totalUSD) || 0).toFixed(2)}</small></span></span>
            <span class="rf-names">${xEsc(names)}</span>
            <span class="rf-id">#${id} — ${xEsc(s.employee || '')}${tag ? ` <b>${tag}</b>` : ''}</span></button>`;
    }).join('') : `<p style="text-align:center;color:#64748b;padding:20px 8px;">${q ? 'ما لقينا فاتورة. إذا معك رقمها الكامل اكتبو واكبس Enter.' : 'ما في فواتير اليوم بعد.'}</p>`;
    return found;
}

// اختيار فاتورة: keep = تحديث نفس الفاتورة بلا ما تضيع الكميات المختارة
async function pickRefundInvoice(inv, keep) {
    const find = d => d && d.sales.find(s => String(s.invoiceNumber) === String(inv));
    let data = find(rfToday) ? rfToday : find(rfAll) ? rfAll : null;
    if (!data) { data = rfAll = rfIndex(await InvoiceStore.list(null, null, 50000)); }
    const s = find(data);
    if (!s) return;
    if (!keep) rfPick = {};
    rfSale = { ...s, state: rfState(s, data.back) };
    rfSale.state.left.forEach((q, i) => { if (rfPick[i] > q) rfPick[i] = q; if (!(rfPick[i] > 0)) delete rfPick[i]; });
    document.querySelectorAll('#refund-results-list .rf-row').forEach(b => b.classList.toggle('on', b.dataset.inv === String(inv)));
    renderRefundSale();
    if (keep) return;
    // إذا في نت منتأكد (بالخلفية) إنو ما انرجع منها شي من جهاز تاني
    if (navigator.onLine && !isInvoiceQueued(String(inv))) {
        try {
            const d = await cloudWithin(db.collection('sales').doc(String(inv)).get({ source: 'server' }), 8000), c = d.exists ? InvoiceStore.fromCloud(d) : null;
            if (!c || !(c.refunded || Object.keys(c.returnedQty || {}).length)) return;
            await InvoiceStore.put([c]);
            if (rfSale && rfSale.invoiceNumber === s.invoiceNumber && !refundBusy) await reloadRefunds();
        } catch (e) {}
    }
}

function renderRefundSale() {
    const box = document.getElementById('refund-sale');
    if (!box) return;
    const s = rfSale;
    if (!s) { box.innerHTML = '<p class="rf-empty">👉 اختر الفاتورة من اللائحة، وبتطلع أصنافها هون</p>'; return; }
    const st = s.state, items = s.items || [];
    box.innerHTML = `<div class="rf-head"><b>#${xEsc(s.invoiceNumber)}</b>
            <span>${xEsc(new Date(s.date).toLocaleString('ar-LB', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }))}${s.debt && s.debt.name ? ' — 📒 ' + xEsc(s.debt.name) : s.wholesaleName ? ' — ' + xEsc(s.wholesaleName) : ''}</span></div>
        <div class="rf-lines">${items.map((it, i) => {
            const left = st.left[i], sold = rfQty(it);
            return `<div class="rf-line${left > 0 ? '' : ' done'}"><span class="rf-name"><b>${xEsc(it.name || 'صنف')}</b>
                <small>$${(Number(it.price) || 0).toFixed(2)} × ${it.grams > 0 ? `${sold} (${it.grams} غ)` : sold}${left < sold ? ` — باقي ${left}` : ''}</small></span>
                ${left > 0 ? `<button type="button" onclick="stepRefundQty(${i},-1)" aria-label="نقّص">−</button>
                <input type="number" id="rq-${i}" value="${rfPick[i] || 0}" min="0" max="${left}" step="any" onfocus="this.select()" oninput="setRefundQty(${i}, this.value)" onblur="this.value = rfPick[${i}] || 0">
                <button type="button" onclick="stepRefundQty(${i},1)" aria-label="زيد">+</button>` : `<em>${st.voided ? 'ملغاة' : 'انرجع'}</em>`}</div>`;
        }).join('')}</div>
        ${st.done ? `<p class="rf-empty">${st.voided ? '🗑️ هالفاتورة ملغاة' : '✓ كل أصناف هالفاتورة انرجعت'}</p>` : `<div class="rf-foot">
            <div id="rf-money"></div>
            <div style="display:flex;gap:8px;"><button type="button" onclick="pickAllRefund()" class="rf-all">${st.some ? 'اختار كل الباقي' : 'اختار كل الفاتورة'}</button>
            <button type="button" id="rf-go" onclick="submitRefund()">↩️ رجّع المختار</button></div></div>`}`;
    renderRefundMoney();
}
function renderRefundMoney() {
    const el = document.getElementById('rf-money'), go = document.getElementById('rf-go');
    if (!el || !rfSale) return;
    const any = Object.keys(rfPick).length > 0;
    go.disabled = !any;
    if (!any) { el.innerHTML = '<span style="color:#64748b;">كبّس + حد الصنف اللي رجّعو الزبون</span>'; return; }
    const m = rfMoney(rfSale, rfSale.state, rfPick);
    el.innerHTML = `بيرجع: <b>${m.lbp.toLocaleString()} ل.ل</b> ($${m.usd.toFixed(2)})` + (m.debtCut > 0 ? `<br><small>📒 $${m.debtCut.toFixed(2)} بينقصو من دينه${m.cash > 0 ? ` — وكاش $${m.cash.toFixed(2)}` : '، بلا كاش'}</small>` : '');
}
function setRefundQty(i, v) {
    const q = Math.max(0, Math.min(rfSale.state.left[i], rfRound(parseFloat(v) || 0)));
    if (q > 0) rfPick[i] = q; else delete rfPick[i];
    renderRefundMoney();
}
function stepRefundQty(i, d) {
    setRefundQty(i, (rfPick[i] || 0) + d);
    const el = document.getElementById('rq-' + i);
    if (el) el.value = rfPick[i] || 0;
}
function pickAllRefund() {
    rfPick = {};
    rfSale.state.left.forEach((q, i) => { if (q > 0) rfPick[i] = q; });
    renderRefundSale();
}

async function submitRefund() {
    if (refundBusy || !rfSale) return;
    refundBusy = true;
    try {
        const inv = String(rfSale.invoiceNumber), want = { ...rfPick };
        // من جديد من الجهاز: يمكن انرجع منها بشاشة تانية
        const data = rfIndex(await InvoiceStore.list(new Date(rfSale.date), null, 50000)), s = data.sales.find(x => String(x.invoiceNumber) === inv);
        if (!s) return;
        const st = rfState(s, data.back), picks = Object.entries(want).filter(([, q]) => q > 0);
        if (!picks.length) { showToast('اختار كمية لصنف واحد على الأقل', 'warning'); return; }
        if (picks.some(([i, q]) => q > st.left[i])) { showToast('⚠️ انرجع من هالفاتورة من قبل — شوف الباقي', 'warning'); await reloadRefunds(); return; }
        const m = rfMoney(s, st, want), items = s.items || [];
        const method = String((s.paymentMeta && s.paymentMeta.method) || getShiftEntries().find(e => !e.isRefund && !e.kind && String(e.invoiceNumber) === inv)?.method || 'Cash');
        const cashPart = wishCashBack(s, m.cash, st.backUSD);
        const names = picks.slice(0, 10).map(([i, q]) => `• ${items[i].name || 'صنف'} × ${q}`).join('\n') + (picks.length > 10 ? `\n... و${picks.length - 10} أصناف كمان` : '');
        if (!confirm(`↩️ إرجاع من الفاتورة #${inv}:\n${names}\n\nقيمة المرتجع: $${m.usd.toFixed(2)} (${m.lbp.toLocaleString()} ل.ل)\n` +
            (m.debtCut > 0 ? `بينقص من دينه: $${m.debtCut.toFixed(2)}\n` : '') + (m.cash > 0 ? `رجّع للزبون: $${m.cash.toFixed(2)}${payKind(method) ? wishBackText(m.cash, cashPart, method) : ''}\n` : '') +
            '\nبينطرح من وردية اليوم، والكميات بترجع للمخزون.')) return;

        const at = new Date().toISOString(), id = `RET-${inv}-R${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 5).toUpperCase().padEnd(3, '0')}`, deltas = {};
        const lines = picks.map(([i, q]) => { const it = items[i]; return { line: Number(i), productId: it.productId || '', name: it.name || '', barcode: it.barcode || '', qty: q, price: Number(it.price) || 0, cost: Number(it.cost) || 0, isManual: !!it.isManual }; });
        lines.forEach(it => { const p = it.isManual ? null : voidLocalProduct(it); if (p) deltas[p.id] = (deltas[p.id] || 0) + it.qty; });
        const move = { id, uid: id, type: 'refund', invoice: inv, employee: currentEmployee, at, lines, valueUSD: m.usd, valueLBP: m.lbp, cashPartUSD: cashPart, debtCut: m.debtCut, debtKey: m.debtKey,
            debtName: (s.debt && s.debt.name) || '', debtPhone: (s.debt && s.debt.phone) || '', localDeltas: deltas };
        if (!setStockMoves([...getStockMoves(), move])) return;
        recordShiftSale({ invoiceNumber: id, employee: currentEmployee, isRefund: true, method, saleType: s.saleType || 'retail', totalUSD: -m.usd, totalLBP: -m.lbp, debtReducedUSD: m.debtCut, wishCashUSD: cashPart, date: at });
        recordLocalSale({ invoiceNumber: id, refundOf: inv, isRefund: true, employee: currentEmployee, saleType: s.saleType, paymentMeta: { method, cashPartUSD: cashPart }, items: lines, totalUSD: -m.usd, totalLBP: -m.lbp, date: at });
        if (m.debtCut > 0) debtsChanged();
        showToast(`↩️ تم الإرجاع` + (m.cash > 0 ? ` — رجّع للزبون ${m.debtCut > 0 ? '$' + m.cash.toFixed(2) : m.lbp.toLocaleString() + ' ل.ل'}${payKind(method) ? wishBackText(m.cash, cashPart, method) : ''}` : '') + (m.debtCut > 0 ? ` — نقص دينه $${m.debtCut.toFixed(2)}` : ''), 'success');
        rfPick = {};
        await reloadRefunds();
        processStockMoves();
    } finally { refundBusy = false; }
}

// بترجع true إذا خلصت، و'conflict' إذا نفس الكمية انرجعت من جهاز تاني قبلنا
async function commitRefundMove(move) {
    const sales = db.collection('sales');
    let saleRef = sales.doc(move.invoice), first = await saleRef.get({ source: 'server' });
    if (!first.exists) {
        const q = await sales.where('invoiceNumber', '==', move.invoice).limit(1).get({ source: 'server' });
        if (q.empty) return true; // الفاتورة ما وصلت عالسحابة أبداً: ما في شي ينطرح هونيك
        first = q.docs[0]; saleRef = first.ref;
    }
    const list = await stockRefsOf(move.lines), backRef = sales.doc(move.id), now = () => firebase.firestore.FieldValue.serverTimestamp();
    let written = [], savedDebt = null;
    const result = await db.runTransaction(async tx => {
        written = []; savedDebt = null;
        if ((await tx.get(backRef)).exists) return true; // وصلت من قبل: ما بتنحسب مرتين
        const fresh = await tx.get(saleRef);
        if (!fresh.exists) return true;
        const fd = fresh.data() || {}, items = fd.items || [], before = fd.returnedQty || {}, returnedQty = { ...before }, lines = [];
        if (fd.refunded) return 'conflict';
        for (const l of move.lines) {
            const i = rfSame(items[l.line], l) ? l.line : items.findIndex(it => rfSame(it, l));
            if (i < 0 || l.qty > rfQty(items[i]) - (Number(returnedQty[i]) || 0) + 0.0005) return 'conflict';
            returnedQty[i] = rfRound((Number(returnedQty[i]) || 0) + l.qty);
            lines.push({ ...items[i], qty: l.qty, line: i });
        }
        const snaps = await Promise.all(list.map(e => tx.get(e.ref)));

        // النقاط اللي ربحها عالمرتجع بتنشال
        const saleUSD = Number(fd.totalUSD) || 0, prevUSD = Number(fd.refundedUSD) || 0, phone = String(fd.customerPhone || '').trim();
        const earned = parseInt(fd.pointsEarned, 10) || 0, already = parseInt(fd.pointsReturned, 10) || 0;
        const pts = earned > 0 && saleUSD > 0 ? Math.max(0, Math.round(earned * Math.min(1, (prevUSD + move.valueUSD) / saleUSD)) - already) : 0;
        const uRef = pts > 0 && phone && !phone.includes('/') ? db.collection('users').doc(phone) : null, uSnap = uRef ? await tx.get(uRef) : null;
        const dRef = move.debtCut > 0 && move.debtKey ? db.collection('debts').doc(String(move.debtKey)) : null, dSnap = dRef ? await tx.get(dRef) : null;

        // ---- الكتابات ----
        snaps.forEach((sn, k) => {
            if (!sn.exists) return;
            const d = sn.data() || {}, stock = rfRound(Math.max(0, Number(d.stock) || 0) + list[k].qty);
            tx.update(list[k].ref, { stock, isOutOfStock: false, soldCount: Math.max(0, rfRound((Number(d.soldCount) || 0) - list[k].qty)), ...ProductSync.stamp() });
            written.push({ id: String(list[k].ref.id), stock, isOutOfStock: false });
        });
        let debtCut = 0;
        if (dSnap && dSnap.exists) {
            const dd = dSnap.data() || {}, entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [], owes = Math.max(0, Number(dd.balanceUSD) || 0);
            debtCut = xRound2(Math.min(move.debtCut, owes));
            entries.push({ type: 'refund', op: move.id, invoice: move.invoice, amountUSD: -debtCut, at: move.at, employee: move.employee || '' });
            const next = { balanceUSD: xRound2(owes - debtCut), entries, lastAt: move.at };
            savedDebt = { key: String(move.debtKey), data: { ...dd, ...next } };
            tx.update(dRef, { ...next, updatedAt: now() });
        }
        let ptsBack = 0;
        if (uSnap && uSnap.exists) {
            const ud = uSnap.data() || {}, points = Math.max(0, (Number(ud.totalPoints !== undefined ? ud.totalPoints : ud.points) || 0) - pts);
            ptsBack = pts;
            tx.update(uRef, { points, totalPoints: points });
            tx.set(db.collection('loyalty_public').doc(phone), { points, updatedAt: now() });
        }
        const full = items.every((it, i) => (Number(returnedQty[i]) || 0) >= rfQty(it) - 0.0005);
        tx.update(saleRef, { returnedQty, refundedUSD: xRound2(prevUSD + move.valueUSD), pointsReturned: already + ptsBack,
            debtRefundedUSD: xRound2((Number(fd.debtRefundedUSD) || 0) + debtCut), refunded: full, refundedAt: now() });
        tx.set(backRef, { invoiceNumber: move.id, refundOf: move.invoice, isRefund: true, isPartial: !full || Object.keys(before).length > 0, items: lines,
            employee: move.employee || '', saleType: fd.saleType || 'retail', paymentMeta: { method: (fd.paymentMeta && fd.paymentMeta.method) || 'Cash', ...(move.cashPartUSD > 0 ? { cashPartUSD: move.cashPartUSD } : {}) },
            totalUSD: -move.valueUSD, totalLBP: -move.valueLBP, date: move.at, time: now() });
        return true;
    });
    if (written.length) { try { ProductSync.putLocal(written); } catch (e) {} }
    if (savedDebt) noteDebtSaved(savedDebt.key, savedDebt.data);
    return result;
}

// رفع حركات المخزون للسحابة (بالدور، وكل حركة مرة وحدة بس)
async function commitStockMove(move) {
    const moveRef = db.collection('stock_moves').doc(move.id);
    const lines = (move.lines || []).filter(l => l.productId && l.qty > 0);
    const written = [];
    const supKey = move.supplier ? 'sup_' + String(move.supplier).trim().replace(/[\/\s.#$\[\]]+/g, '_').slice(0, 80) : '';
    const owed = move.type === 'receive' ? xRound2((Number(move.totalUSD) || 0) - (Number(move.paidUSD) || 0)) : 0;
    await db.runTransaction(async tx => {
        written.length = 0;
        const done = await tx.get(moveRef);
        if (done.exists) return;
        const refs = lines.map(l => db.collection('products').doc(String(l.productId)));
        const snaps = await Promise.all(refs.map(r => tx.get(r)));
        const supRef = owed > 0.009 && supKey ? db.collection('supplier_debts').doc(supKey) : null;
        const supSnap = supRef ? await tx.get(supRef) : null;

        snaps.forEach((s, i) => {
            if (!s.exists) return;
            const d = s.data() || {};
            const l = lines[i];
            const next = rfRound(Math.max(0, Number(d.stock) || 0) + l.qty);
            const upd = { stock: next, isOutOfStock: false, ...ProductSync.stamp() };
            if (move.type === 'receive') {
                upd.lastReceivedAt = Date.now();
                if (l.cost > 0) upd.cost = l.cost;
                if (l.expiry) upd.expiryDate = l.expiry;
                if (move.supplier) upd.lastSupplier = move.supplier;
            } else {
                upd.soldCount = Math.max(0, (Number(d.soldCount) || 0) - l.qty);
            }
            tx.update(refs[i], upd);
            written.push({ id: String(refs[i].id), stock: next, isOutOfStock: false });
        });
        tx.set(moveRef, { ...move, localDeltas: null, posDeviceId: typeof POS_DEVICE_ID !== 'undefined' ? POS_DEVICE_ID : '', savedAt: firebase.firestore.FieldValue.serverTimestamp() });
        if (move.type === 'receive') {
            tx.set(db.collection('supplier_invoices').doc(move.id), {
                supplier: move.supplier || '', items: lines, totalUSD: move.totalUSD, paidUSD: move.paidUSD,
                employee: move.employee, date: move.at, source: 'cashier', savedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
        } else if (move.type === 'return') {
            tx.set(db.collection('sales').doc(move.id), {
                invoiceNumber: move.id, refundOf: 'تبديل بلا فاتورة', isRefund: true, isExchange: true,
                items: lines, employee: move.employee, totalUSD: -move.valueUSD, totalLBP: -move.valueLBP,
                date: move.at, time: firebase.firestore.FieldValue.serverTimestamp()
            });
        }
        if (supRef) {
            const sd = supSnap && supSnap.exists ? (supSnap.data() || {}) : {};
            const entries = Array.isArray(sd.entries) ? sd.entries.slice(-79) : [];
            entries.push({ type: 'invoice', ref: move.id, amountUSD: owed, totalUSD: move.totalUSD, at: move.at, employee: move.employee });
            tx.set(supRef, { name: move.supplier, balanceUSD: xRound2((Number(sd.balanceUSD) || 0) + owed), entries, lastAt: move.at, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        }
    });
    if (written.length) { try { ProductSync.putLocal(written); } catch (e) {} }
}

async function processStockMoves() {
    if (movesBusy || !navigator.onLine || Date.now() < movesBackoffUntil) return;
    if (typeof isStoreAuthed === 'function' && !isStoreAuthed()) return;
    const queue = getStockMoves();
    if (!queue.length) return;
    movesBusy = true;
    const doneIds = new Set();
    try {
        for (const m of queue) {
            // الإلغاء والإرجاع بينطرو لحد ما تنرفع الفاتورة نفسها (يمكن تكون وصلت عالسحابة ونحنا مش عارفين)
            if ((m.type === 'void' || m.type === 'refund') && isInvoiceQueued(m.invoice)) continue;
            try {
                const r = await Promise.race([m.type === 'void' ? commitVoidMove(m) : m.type === 'refund' ? commitRefundMove(m) : commitStockMove(m), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000))]);
                doneIds.add(m.id);
                if (r === 'conflict') { await undoLocalVoid(m); setStockMoves(getStockMoves().filter(x => x.id !== m.id)); if (m.debtCut > 0) debtsChanged(); reloadRefunds(); }
            } catch (e) {
                console.warn('stock move', m.id, e);
                if (/429|quota|exhausted/i.test(String(e && (e.code || e.message)))) { movesBackoffUntil = Date.now() + 15 * 60 * 1000; break; }
            }
        }
    } finally {
        movesBusy = false;
        if (doneIds.size) {
            setStockMoves(getStockMoves().filter(m => !doneIds.has(m.id)));
            showToast(`☁️ انرفعت ${doneIds.size} حركة مخزون (استلام/مرتجع/إلغاء)`, 'success');
        }
    }
}

// ============================================================
// 🚚 ديون الموردين
// ============================================================
let supCache = [];
async function openSupplierDebts() {
    if (!(await verifyReportsArchivePin())) return;
    xModal('supDebtModal', '🚚 ديون الموردين (شو عليّ)', `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <button type="button" onclick="addSupplierDebtManual()" style="${X_BTN}background:#7c3aed;">➕ دين يدوي لمورّد</button>
            <button type="button" onclick="loadSupplierDebts()" style="${X_BTN}background:#475569;">🔄 تحديث</button>
        </div>
        <div id="sup-list"><p style="text-align:center;color:#64748b;">جاري التحميل...</p></div>`, 800);
    loadSupplierDebts();
}
async function loadSupplierDebts() {
    try {
        if (!navigator.onLine) throw new Error('offline');
        const snap = await db.collection('supplier_debts').where('balanceUSD', '>', 0).get();
        supCache = snap.docs.map(d => ({ key: d.id, ...d.data() }));
        tWrite('stopshop_supplier_debts_cache_v1', supCache);
    } catch (e) {
        supCache = tRead('stopshop_supplier_debts_cache_v1', []);
        showToast('📴 عم نعرض آخر نسخة محفوظة', 'warning');
    }
    renderSupplierDebts();
}
function renderSupplierDebts() {
    const box = document.getElementById('sup-list');
    if (!box) return;
    const rows = supCache.filter(s => (Number(s.balanceUSD) || 0) > 0.009).sort((a, b) => b.balanceUSD - a.balanceUSD);
    const total = rows.reduce((s, r) => s + (Number(r.balanceUSD) || 0), 0);
    box.innerHTML = `<div style="font-weight:bold;margin-bottom:6px;">المجموع عليك: ${xMoney(total)}</div>` + (rows.length ? `<table class="report-table" style="width:100%;">
        <thead><tr><th>المورّد</th><th>عليك</th><th>آخر حركة</th><th></th></tr></thead>
        <tbody>${rows.map(r => `<tr><td><b>${xEsc(r.name || r.key)}</b></td><td style="color:#7c3aed;font-weight:900;">${xMoney(r.balanceUSD)}</td><td>${xFmtDate(r.lastAt)}</td>
            <td style="white-space:nowrap;"><button type="button" onclick="paySupplier('${xEsc(r.key)}')" style="${X_BTN}background:#16a34a;">💰 دفعة</button>
            <button type="button" onclick="supplierHistory('${xEsc(r.key)}')" style="${X_BTN}background:#475569;">📜</button></td></tr>`).join('')}</tbody></table>`
        : '<p style="text-align:center;color:#64748b;">✓ ما عليك ديون لموردين</p>');
}
async function supplierTx(key, name, deltaUSD, entry) {
    const ref = db.collection('supplier_debts').doc(key);
    return db.runTransaction(async tx => {
        const s = await tx.get(ref);
        const d = s.exists ? (s.data() || {}) : {};
        const next = Math.max(0, xRound2((Number(d.balanceUSD) || 0) + deltaUSD));
        const entries = Array.isArray(d.entries) ? d.entries.slice(-79) : [];
        entries.push(entry);
        tx.set(ref, { name: name || d.name || key, balanceUSD: next, entries, lastAt: entry.at, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return next;
    });
}
async function paySupplier(key) {
    const r = supCache.find(x => x.key === key);
    if (!r) return;
    const amt = xParseAmount(prompt(`💰 دفعة لـ ${r.name}\nعليك: $${Number(r.balanceUSD).toFixed(2)}\nالمبلغ بالدولار (أو بالليرة إذا رقم كبير):`, Number(r.balanceUSD).toFixed(2)));
    if (!amt) return;
    const usd = Math.min(amt.usd, Number(r.balanceUSD) || 0);
    const fromDrawer = confirm(`دفعت $${usd.toFixed(2)} لـ ${r.name}.\n\nOK = من الصندوق (بينطرح بإغلاق اليوم)\nCancel = من برّا الصندوق`);
    if (!navigator.onLine) { showToast('📴 بدها إنترنت', 'error'); return; }
    try {
        const next = await supplierTx(key, r.name, -usd, { type: 'payment', amountUSD: -usd, at: new Date().toISOString(), employee: currentEmployee, fromDrawer });
        if (fromDrawer) recordShiftSale({ kind: 'supplier_payment', employee: currentEmployee, amountUSD: usd, supplier: r.name, date: new Date().toISOString() });
        r.balanceUSD = next;
        renderSupplierDebts();
        showToast(`✅ انسجّلت الدفعة — باقي عليك $${next.toFixed(2)}`, 'success');
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}
async function addSupplierDebtManual() {
    const name = (prompt('اسم المورّد:', '') || '').trim().slice(0, 80);
    if (!name) return;
    const amt = xParseAmount(prompt('قيمة الدين اللي عليك (بالدولار أو بالليرة):', ''));
    if (!amt) return;
    const key = 'sup_' + name.replace(/[\/\s.#$\[\]]+/g, '_').slice(0, 80);
    try {
        await supplierTx(key, name, amt.usd, { type: 'manual', amountUSD: amt.usd, at: new Date().toISOString(), employee: currentEmployee });
        showToast('📒 انسجّل', 'success');
        loadSupplierDebts();
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}
function supplierHistory(key) {
    const r = supCache.find(x => x.key === key);
    if (!r) return;
    const lbl = { invoice: '📦 بضاعة', payment: '💰 دفعة', manual: '✍️ يدوي' };
    xModal('supHistModal', `📜 حساب ${xEsc(r.name)}`, `<table class="report-table" style="width:100%;"><tbody>${(r.entries || []).slice().reverse().map(e => `
        <tr><td>${xFmtDate(e.at)}</td><td>${lbl[e.type] || xEsc(e.type)}</td><td style="font-weight:bold;">${e.amountUSD < 0 ? '-' : '+'}$${Math.abs(Number(e.amountUSD) || 0).toFixed(2)}</td><td>${xEsc(e.ref || '')}</td></tr>`).join('')}</tbody></table>`, 600);
}

// ============================================================
// 🏷️ ملصقات تلقائية للأصناف اللي تغيّر سعرها
// ============================================================
let priceSnapshot = null;
function trackPriceChanges(list, changedIds) {
    if (!Array.isArray(list)) return;
    if (!priceSnapshot || !changedIds) {
        priceSnapshot = new Map(list.map(p => [String(p.id), Number(p.price) || 0]));
        return;
    }
    if (!changedIds.length) return;
    const byId = changedIds.length > 40 ? new Map(list.map(p => [String(p.id), p])) : null;
    const queue = tRead(T_LS.priceQueue, []);
    let added = 0;
    changedIds.forEach(id => {
        const p = byId ? byId.get(String(id)) : list.find(x => String(x.id) === String(id));
        if (!p) return;
        const now = Number(p.price) || 0;
        const old = priceSnapshot.get(String(id));
        priceSnapshot.set(String(id), now);
        // 🔔 إشعار للزبائن: صنف جديد أو سعر تغيّر
        // إذا الموقع بعت الإشعار بنفسو (pushNotifiedPrice = السعر الحالي) ما منبعتو مرة تانية
        const webSent = Number(p.pushNotifiedPrice) === now;
        if (old === undefined) { if (now > 0 && !webSent) pushQueueAdd('new', p, 0); return; }
        if (old === now || now <= 0) return;
        if (!webSent) pushQueueAdd(now < old ? 'down' : 'up', p, old);
        const i = queue.findIndex(q => q.id === String(id));
        const item = { id: String(id), name: p.name || '', barcode: p.barcode || '', price: now, oldPrice: old, at: new Date().toISOString() };
        if (i >= 0) queue[i] = { ...item, oldPrice: queue[i].oldPrice }; else { queue.push(item); added++; }
    });
    if (added) {
        tWrite(T_LS.priceQueue, queue.slice(-500));
        updateToolsBadge();
        if (added <= 3) showToast(`🏷️ تغيّر سعر ${added} صنف — ملصقاتن جاهزة بـ "أدوات إضافية"`, 'info');
    }
}
// ============================================================
// 🔔 إشعارات الزبائن التلقائية (صنف جديد / سعر نزل / سعر طلع)
// منجمّع التغييرات: بيطلع إشعار واحد بعد 5 دقايق هدوء (أو كل نص ساعة بالكتير)
// حتى إذا غيّرت 50 سعر، الزبون بيوصلو إشعار واحد مش 50
// ============================================================
const PUSH_LS = { queue: 'stopshop_push_queue_v1', auto: 'stopshop_push_auto_v1' };
function getPushAuto() {
    return Object.assign({ enabled: true, newP: true, down: true, up: true }, tRead(PUSH_LS.auto, {}));
}
function pushReady() { return !!(window.PushClient && PushClient.baseUrl() && PushClient.adminKey()); }

let pushNotReadyWarned = false;
function pushQueueAdd(type, p, oldPrice) {
    const s = getPushAuto();
    if (!s.enabled || p.active === false) return;
    if ((type === 'new' && !s.newP) || (type === 'down' && !s.down) || (type === 'up' && !s.up)) return;
    if (!pushReady()) {
        // كان يسكت بلا ولا كلمة — هلق منخبّر مرة وحدة
        if (!pushNotReadyWarned) {
            pushNotReadyWarned = true;
            showToast('🔔 تغيّر سعر/نزل صنف، بس إشعارات الزبائن مش مربوطة عهالكاشير — أدوات إضافية ← 🔔 إشعارات الزبائن', 'warning');
        }
        return;
    }
    const q = tRead(PUSH_LS.queue, { items: [], firstAt: 0, lastAt: 0 });
    const id = String(p.id);
    const prev = q.items.find(x => x.id === id);
    const img = typeof p.image === 'string' && /^https:\/\//.test(p.image) ? p.image : '';
    if (prev) {
        prev.price = Number(p.price) || 0;
        if (prev.type !== 'new') prev.type = prev.price < prev.oldPrice ? 'down' : prev.price > prev.oldPrice ? 'up' : 'same';
    } else {
        q.items.push({ id, type, name: String(p.name || '').slice(0, 60), price: Number(p.price) || 0, oldPrice: Number(oldPrice) || 0, image: img });
    }
    q.items = q.items.slice(-300);
    q.firstAt = q.firstAt || Date.now();
    q.lastAt = Date.now();
    tWrite(PUSH_LS.queue, q);
    clearTimeout(pushQueueAdd.t);
    pushQueueAdd.t = setTimeout(() => showToast(`🔔 ${q.items.length} تغيير بالدور — بينبعت إشعار للزبائن بعد ${PUSH_QUIET_MIN} دقايق إذا ما في تغييرات تانية`, 'info'), 800);
}
const PUSH_QUIET_MIN = 3;

function pushPriceText(usd) {
    const lbp = Math.round(xLBP(usd) / 500) * 500;
    return `${lbp.toLocaleString()} ل.ل`;
}

function buildPushMessage(items) {
    const news = items.filter(i => i.type === 'new');
    const downs = items.filter(i => i.type === 'down');
    const ups = items.filter(i => i.type === 'up');
    const all = [...news, ...downs, ...ups];
    if (!all.length) return null;
    if (all.length === 1) {
        const i = all[0];
        const m = i.type === 'new'
            ? { title: '🆕 صنف جديد بـ Stop & Shop', body: `${i.name} — ${pushPriceText(i.price)}` }
            : i.type === 'down'
                ? { title: '🔻 نزل السعر!', body: `${i.name}: كان ${pushPriceText(i.oldPrice)} وصار ${pushPriceText(i.price)}` }
                : { title: '🏷️ سعر جديد', body: `${i.name}: صار ${pushPriceText(i.price)}` };
        if (i.image) m.image = i.image;
        return Object.assign(m, { tag: 'p-' + i.id });
    }
    const parts = [];
    if (news.length) parts.push(`🆕 ${news.length} صنف جديد`);
    if (downs.length) parts.push(`🔻 ${downs.length} سعر نزل`);
    if (ups.length) parts.push(`🏷️ ${ups.length} سعر تغيّر`);
    const names = [...news, ...downs, ...ups].slice(0, 4).map(i => i.name).join('، ');
    const img = (news.find(i => i.image) || downs.find(i => i.image) || {}).image;
    const m = { title: '🛒 جديد بـ Stop & Shop', body: `${parts.join(' · ')}\n${names}${all.length > 4 ? '…' : ''}`, tag: 'digest' };
    if (img) m.image = img;
    return m;
}

let pushFlushBusy = false;
async function flushPushQueue(force) {
    if (pushFlushBusy || !navigator.onLine || !pushReady()) return;
    const q = tRead(PUSH_LS.queue, { items: [], firstAt: 0, lastAt: 0 });
    if (!q.items.length) return;
    const quiet = Date.now() - q.lastAt >= PUSH_QUIET_MIN * 60000;
    const tooLong = Date.now() - q.firstAt >= 30 * 60000;
    if (!force && !quiet && !tooLong) return;
    const msg = buildPushMessage(q.items);
    tWrite(PUSH_LS.queue, { items: [], firstAt: 0, lastAt: 0 });
    if (!msg) return;
    pushFlushBusy = true;
    try {
        // dedupe: إذا كاشيرين فاتحين، الإشعار ما بيطلع مرتين
        const sig = q.items.map(i => i.id + ':' + i.type + ':' + i.price).sort().join(',');
        let h = 5381;
        for (let i = 0; i < sig.length; i++) h = ((h * 33) ^ sig.charCodeAt(i)) >>> 0;
        msg.dedupe = 'auto-' + h.toString(36) + '-' + q.items.length;
        const r = await PushClient.broadcast(msg);
        if (r.sent) showToast(`🔔 انبعت إشعار لـ ${r.sent} زبون: ${msg.title}`, 'success');
        else if (!r.skipped) showToast('🔔 الإشعار جاهز بس ما في ولا تلفون مشترك كزبون لسا', 'warning');
    } catch (e) {
        console.warn('push', e);
        // منرجّع التغييرات عالطابور لنجرّب بعدين
        const cur = tRead(PUSH_LS.queue, { items: [], firstAt: 0, lastAt: 0 });
        tWrite(PUSH_LS.queue, { items: [...q.items, ...cur.items].slice(-300), firstAt: q.firstAt, lastAt: Date.now() });
    } finally { pushFlushBusy = false; }
}

function openPushSettings() {
    const s = getPushAuto();
    const q = tRead(PUSH_LS.queue, { items: [] });
    const url = window.PushClient ? PushClient.baseUrl() : '';
    const key = window.PushClient ? PushClient.adminKey() : '';
    const chk = (k, label) => `<label style="display:block;margin:4px 0;"><input type="checkbox" ${s[k] ? 'checked' : ''} onchange="pushSetAuto('${k}', this.checked)"> ${label}</label>`;
    xModal('pushSettings', '🔔 إشعارات الزبائن', `
        ${!window.PushClient ? '<p style="color:#dc2626;">ملف push-client.js ناقص</p>' : ''}
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:10px;">
            <b>⚙️ الربط مع السيرفر</b>
            <input id="push-url" value="${xEsc(url)}" placeholder="https://....workers.dev" style="${X_INPUT}width:100%;margin-top:6px;direction:ltr;">
            <input id="push-key" type="password" value="${xEsc(key)}" placeholder="كلمة سر الإشعارات (ADMIN_KEY)" style="${X_INPUT}width:100%;margin-top:6px;direction:ltr;">
            <div style="display:flex;gap:6px;margin-top:6px;flex-wrap:wrap;">
                <button type="button" onclick="pushSaveConfig()" style="${X_BTN}background:#16a34a;">💾 حفظ وفحص</button>
                <span id="push-status" style="align-self:center;font-size:.85rem;color:#475569;"></span>
            </div>
        </div>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;margin-bottom:10px;">
            <b>🤖 إشعارات تلقائية من هالجهاز</b>
            ${chk('enabled', 'شغّال (خلّيه شغّال على كاشير واحد بس)')}
            ${chk('newP', '🆕 لما ينزل صنف جديد')}
            ${chk('down', '🔻 لما سعر ينزل')}
            ${chk('up', '🏷️ لما سعر يطلع')}
            <small style="color:#64748b;">التغييرات بتتجمّع: إشعار واحد بعد ${PUSH_QUIET_MIN} دقايق من آخر تغيير (الكاشير لازم يكون مفتوح). هلق بالدور: <b>${q.items.length}</b>
            ${q.items.length ? `<a href="#" onclick="flushPushQueue(true);xCloseModal('pushSettings');return false;">ابعت هلق</a>` : ''}</small>
        </div>
        <div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:10px;">
            <b>✍️ إشعار يدوي لكل الزبائن</b> (عرض، عيد، ...)
            <input id="push-title" placeholder="العنوان: مثلاً 🎉 عروض الويكند" style="${X_INPUT}width:100%;margin-top:6px;">
            <textarea id="push-body" rows="2" placeholder="النص: مثلاً حسم 20% على كل المشروبات لحد الأحد" style="${X_INPUT}width:100%;margin-top:6px;font-family:inherit;"></textarea>
            <button type="button" onclick="pushSendManual()" style="${X_BTN}background:#e11d48;width:100%;margin-top:6px;padding:9px;">📣 ابعت لكل الزبائن</button>
        </div>`, 600);
    pushRefreshStatus();
}
function pushSetAuto(k, v) { const s = getPushAuto(); s[k] = !!v; tWrite(PUSH_LS.auto, s); }
async function pushRefreshStatus() {
    const el = document.getElementById('push-status');
    if (!el || !pushReady()) { if (el) el.textContent = 'مش مربوط بعد'; return; }
    el.textContent = '⏳ عم يفحص...';
    try {
        const r = await PushClient.stats();
        el.textContent = r.ok ? `✅ مربوط — ${r.customers} زبون مشترك · ${r.owners} جهاز إدارة` : '❌ ' + (r.error || 'في مشكلة');
    } catch (e) { el.textContent = '❌ ما قدرت أوصل للسيرفر'; }
}
function pushSaveConfig() {
    if (!window.PushClient) return;
    PushClient.setConfig(document.getElementById('push-url').value, document.getElementById('push-key').value);
    pushRefreshStatus();
}
async function pushSendManual() {
    const title = (document.getElementById('push-title').value || '').trim();
    const body = (document.getElementById('push-body').value || '').trim();
    if (!title && !body) { alert('اكتب عنوان أو نص'); return; }
    if (!pushReady()) { alert('اربط السيرفر أوّل (الرابط وكلمة السر)'); return; }
    if (!confirm(`ابعت لكل الزبائن؟\n\n${title}\n${body}`)) return;
    try {
        const r = await PushClient.broadcast({ title: title || 'Stop & Shop', body, tag: 'manual-' + Date.now() },
            n => { const el = document.getElementById('push-status'); if (el) el.textContent = `📤 انبعت لـ ${n}...`; });
        alert(`✅ انبعت لـ ${r.sent} زبون${r.removed ? ` (وانشال ${r.removed} اشتراك قديم)` : ''}`);
    } catch (e) { alert('⚠️ ' + (e.message || e)); }
}

function addChangedPriceLabels() {
    const queue = tRead(T_LS.priceQueue, []);
    if (!queue.length) { showToast('ما في أسعار تغيّرت', 'info'); return; }
    queue.forEach(q => addLabelProduct(tFindProduct(q.id) || q, 1));
    tWrite(T_LS.priceQueue, []);
    updateToolsBadge();
    if (!document.getElementById('labelsModal')) openLabelsModal();
    else renderLabelQueue();
    showToast(`🏷️ انضاف ${queue.length} صنف للملصقات`, 'success');
}

// ============================================================
// 📲 ملخص النهار عالواتساب
// ============================================================
function buildDailyReportText(s) {
    const today = s && s.dateKey ? s.dateKey : xToday();
    const journal = getLocalSalesJournal().filter(x => localDateKey(x.date) === today);
    let rev = 0, cost = 0;
    const soldIds = new Set();
    journal.forEach(x => {
        const items = x.items || [];
        const gross = items.reduce((a, i) => a + (Number(i.price) || 0) * (Number(i.qty) || 1), 0);
        const ratio = gross > 0 ? Math.min(1, Math.abs(Number(x.totalUSD) || 0) / gross) : 1;
        const sign = x.isRefund ? -1 : 1;
        items.forEach(i => {
            if (i.productId) soldIds.add(String(i.productId));
            const p = tFindProduct(i.productId);
            const c = Number(i.cost) || Number(p && p.cost) || 0;
            if (c <= 0) return;
            rev += (Number(i.price) || 0) * (Number(i.qty) || 1) * ratio * sign;
            cost += c * (Number(i.qty) || 1) * sign;
        });
    });
    const out = [...soldIds].map(tFindProduct).filter(p => p && (Number(p.stock) || 0) <= 0 && p.trackStock !== false).map(p => p.name).slice(0, 15);
    const L = v => `${xLBP(v).toLocaleString()} ل.ل ($${(Number(v) || 0).toFixed(2)})`;
    const lines = [
        `🛒 *Stop & Shop — ملخص ${today}*`,
        `👤 ${s ? s.employee : currentEmployee}`,
        '',
        `🧾 الفواتير: ${s ? s.invoices : journal.filter(x => !x.isRefund).length}`,
        s ? `💰 صافي المبيعات: ${L(s.netUSD)}` : '',
        s ? `💵 كاش: ${L(s.cashUSD)}` : '',
        s && s.wishUSD > 0 ? `📱 Wish: ${L(s.wishUSD)}` : '',
        s && s.cardUSD > 0 ? `💳 بطاقة: ${L(s.cardUSD)}` : '',
        s && s.wishChangeUSD > 0 ? `🔄 باقي كاش لزباين Wish: ${L(s.wishChangeUSD)}` : '',
        s && s.debtUSD > 0 ? `📒 دين جديد: ${L(s.debtUSD)}` : '',
        s && s.debtCollectedUSD > 0 ? `✅ تحصيل ديون: ${L(s.debtCollectedUSD)}${s.debtWishUSD > 0 ? ` (Wish $${s.debtWishUSD.toFixed(2)})` : ''}${s.debtCardUSD > 0 ? ` (بطاقة $${s.debtCardUSD.toFixed(2)})` : ''}` : '',
        s && s.expensesUSD > 0 ? `💸 مصاريف: ${L(s.expensesUSD)}` : '',
        s && s.supplierPaymentsUSD > 0 ? `🚚 دفعات موردين: ${L(s.supplierPaymentsUSD)}` : '',
        s && s.refundsUSD > 0 ? `↩️ مرتجعات: ${L(s.refundsUSD)}` : '',
        cost > 0 ? `💹 الربح التقريبي: ${L(rev - cost)}` : '',
        s && s.drawer && s.drawer.counted !== null && s.drawer.counted !== undefined
            ? `🧮 الصندوق: ${Math.abs(s.drawer.diff) < 0.5 ? 'مطابق ✓' : (s.drawer.diff > 0 ? 'زيادة ' : 'نقص ') + L(Math.abs(s.drawer.diff))}` : '',
        out.length ? `\n⛔ خلصوا اليوم: ${out.join('، ')}` : '',
        getExpiringList().filter(x => x.n <= 7).length ? `⏰ صلاحية قريبة: ${getExpiringList().filter(x => x.n <= 7).length} صنف` : ''
    ];
    return lines.filter(l => l !== '').join('\n');
}
function offerDailyWhatsAppReport(s) {
    let box = document.getElementById('wa-daily-offer');
    if (!box) {
        box = document.createElement('div');
        box.id = 'wa-daily-offer';
        box.style.cssText = 'position:fixed;bottom:18px;left:18px;z-index:10001;background:#fff;border:2px solid #25D366;border-radius:14px;padding:10px 12px;box-shadow:0 8px 24px rgba(0,0,0,.18);display:flex;gap:8px;align-items:center;font-family:Cairo,sans-serif;direction:rtl;';
        document.body.appendChild(box);
    }
    box.innerHTML = '';
    const b = document.createElement('button');
    b.textContent = '📲 بعت ملخص النهار عالواتساب';
    b.style.cssText = 'background:#25D366;color:#fff;border:none;border-radius:10px;padding:8px 12px;font-weight:800;cursor:pointer;font-family:inherit;';
    b.onclick = () => { box.remove(); sendDailyWhatsAppReport(s); };
    const c = document.createElement('button');
    c.textContent = '✕';
    c.style.cssText = 'background:#f1f5f9;border:none;border-radius:10px;padding:8px 10px;cursor:pointer;';
    c.onclick = () => box.remove();
    box.append(b, c);
    setTimeout(() => box.remove(), 120000);
}
async function sendDailyWhatsAppReport(s) {
    let num = localStorage.getItem(T_LS.ownerWa) || '';
    if (!num) {
        num = (prompt('رقم الواتساب اللي بيوصلو ملخص النهار (مثلاً 70123456):', '') || '').trim();
        if (!num) return;
        localStorage.setItem(T_LS.ownerWa, num);
    }
    const st = s || (typeof shiftStatsAllDevices === 'function' ? await shiftStatsAllDevices(xToday()) : null);
    window.open(xWhatsAppUrl(num, buildDailyReportText(st)), '_blank');
}

// ============================================================
// 🎁 صرف نقاط الولاء كخصم
// ============================================================
function getPointsRate() { return Math.max(1, parseInt(tRead(T_LS.pointsRate, 100), 10) || 100); }
async function redeemLoyaltyPoints() {
    if (window.pendingPointsRedeem) {
        window.pendingPointsRedeem = null;
        updateRedeemButton();
        renderCart(false);
        showToast('انلغى صرف النقاط', 'info');
        return;
    }
    if (wholesaleCustomer) { showToast('صرف النقاط مش للجملة', 'warning'); return; }
    if (!cart.length) { showToast('زيد أصناف عالفاتورة أوّل', 'warning'); return; }
    const phone = (document.getElementById('customer-phone')?.value || '').trim();
    if (!phone || phone.length < 6) { showToast('📱 اكتب رقم الزبون أوّل', 'warning'); document.getElementById('customer-phone')?.focus(); return; }
    let pts = (cachedCustomerLoyalty && cachedCustomerLoyalty.phone === phone) ? Number(cachedCustomerLoyalty.points) || 0 : 0;
    if (navigator.onLine) {
        try {
            const snap = await db.collection('users').doc(phone).get();
            if (snap.exists) { const d = snap.data() || {}; pts = Math.max(0, Number(d.totalPoints !== undefined ? d.totalPoints : d.points) || 0); }
            cachedCustomerLoyalty = { phone, points: pts };
        } catch (e) {}
    }
    const rateP = getPointsRate();
    const total = getCurrentInvoiceTotals().totalUSD;
    const maxByPoints = Math.floor(pts / rateP);
    const maxUSD = Math.min(maxByPoints, Math.floor(total));
    if (maxUSD < 1) { alert(`الزبون عندو ${pts} نقطة.\nكل ${rateP} نقطة = $1 — ما بيكفّي للصرف${Math.floor(total) < 1 ? ' (أو الفاتورة أقل من $1)' : ''}.`); return; }
    const ans = prompt(`🎁 الزبون عندو ${pts} نقطة (كل ${rateP} نقطة = $1)\nفيك تخصم لحد $${maxUSD} من هالفاتورة.\n\nقديش دولار بدو يصرف؟`, String(maxUSD));
    if (ans === null) return;
    const usd = Math.min(maxUSD, Math.max(0, Math.floor(parseFloat(ans) || 0)));
    if (usd < 1) return;
    window.pendingPointsRedeem = { phone, points: usd * rateP, usd };
    updateRedeemButton();
    renderCart(false);
    showToast(`🎁 انخصم $${usd} مقابل ${usd * rateP} نقطة`, 'success');
}
function updateRedeemButton() {
    const b = document.getElementById('redeem-points-btn');
    if (!b) return;
    const r = window.pendingPointsRedeem;
    b.textContent = r ? `✕ إلغاء صرف ${r.points} نقطة (-$${r.usd})` : '🎁 صرف نقاط الزبون كخصم';
    b.style.background = r ? '#fde68a' : '#fef3c7';
}
function posToolsReceiptRows() {
    const t = getCurrentInvoiceTotals();
    let html = '';
    if (t.redeemDiscountUSD > 0) html += `<div class="info-row" style="font-weight:bold;"><span>🎁 صرف ${t.redeemPoints} نقطة:</span> <span>-$${t.redeemDiscountUSD.toFixed(2)}</span></div>`;
    const weighed = (cart || []).filter(i => i.isWeighed && !i.grams);
    if (weighed.length) html += `<div class="info-row"><span>⚖️ أصناف بالوزن:</span> <span>${weighed.map(i => xEsc(i.scaleLabel || i.qty)).join('، ')}</span></div>`;
    return html;
}

// ============================================================
// 🖥️ شاشة الزبون (شاشة تانية)
// ============================================================
let cdTimer = null, cdThanksUntil = 0;
function openCustomerDisplay() {
    localStorage.setItem(T_LS.cdEnabled, '1');
    const w = window.open('customer-display.html', 'stopshop_customer_display', 'width=1100,height=720');
    if (!w) { alert('المتصفح منع النافذة — اسمح بالنوافذ المنبثقة'); return; }
    pushCustomerDisplay(true);
    showToast('🖥️ اسحب النافذة عالشاشة التانية واكبس F11 لتصير كاملة', 'info');
}
// شو كتب الكاشير بنافذة الدفع: "دفعت" و"الباقي إلك" بيطلعو للزبون دغري
const cdPaid = (usd, lbp) => [usd > 0 ? '$' + (usd % 1 ? usd.toFixed(2) : usd) : '', lbp > 0 ? Math.round(lbp).toLocaleString('en-US') + ' ل.ل' : ''].filter(Boolean).join(' + ');
function cdPayNow() {
    if (document.getElementById('calcModal')?.style.display !== 'flex') return null;
    const s = getCalcPaymentState();
    if (!s.hasInput) return null;
    const c = splitChange(s);
    return { paidText: cdPaid(s.usdIn, s.lbpIn), shortLBP: s.shortLBP, changeLBP: s.changeLBP, changeText: changeText({ changeLBP: s.changeLBP, changeCashUSD: c.usd, changeCashLBP: c.lbp }) };
}
window.addEventListener('load', () => { // فتح نافذة الدفع أو سكّرت (Esc، زر، حفظ)
    const m = document.getElementById('calcModal');
    let was = '';
    if (m) new MutationObserver(() => { if (m.style.display !== was) { was = m.style.display; pushCustomerDisplay(); } }).observe(m, { attributes: true, attributeFilter: ['style'] });
});
function pushCustomerDisplay(force) {
    if (!force && localStorage.getItem(T_LS.cdEnabled) !== '1') return;
    if (!force && (!cart || !cart.length) && Date.now() < cdThanksUntil) return;
    clearTimeout(cdTimer);
    cdTimer = setTimeout(() => {
        const t = getCurrentInvoiceTotals(), d = dueTotals(), before = d.prevUSD && (cart.length || billGroup.length) ? 1 : 0;
        tWrite(T_LS.cdData, {
            type: 'cart', at: Date.now(), rate: xRate(), pay: cdPayNow(), last: lastAddedIndex >= 0 && lastAddedIndex < cart.length ? lastAddedIndex + before : -1, wish: document.getElementById('wishPayModal')?.style.display === 'flex', via: payVia, ...(w => w && w.short > 0 ? { wishUSD: w.received, wishCashLBP: w.cashLBP } : {})(document.getElementById('wishPayModal')?.style.display === 'flex' && getWishState()),
            items: (before ? [{ name: billGroup.length ? `فواتير قبل (${billGroup.length})` : 'الفاتورة السابقة', qty: 1, label: '', totalUSD: d.prevUSD }] : []).concat((cart || []).map(i => ({ name: i.name || '', qty: i.qty, label: i.scaleLabel || '', totalUSD: xRound2((Number(i.price) || 0) * (Number(i.qty) || 0)) }))),
            subtotalUSD: t.subtotal + d.prevUSD, discountUSD: t.totalDiscountUSD, totalUSD: d.totalUSD, totalLBP: d.totalLBP,
            offers: (t.offerLines || []).map(o => `${o.name}: ${o.label}`)
        });
    }, 120);
}
function pushCustomerDisplayThanks(totalLBP, totalUSD, meta) {
    if (localStorage.getItem(T_LS.cdEnabled) !== '1') return;
    const change = meta && meta.changeLBP || 0;
    cdThanksUntil = Date.now() + (change > 0 ? 12000 : 8000);
    clearTimeout(cdTimer);
    tWrite(T_LS.cdData, {
        type: 'thanks', at: Date.now(), totalLBP, totalUSD,
        paidText: meta ? cdPaid(Number(meta.receivedCashUSD) || (meta.receivedLBP > 0 ? 0 : Number(meta.receivedUSD) || 0), Number(meta.receivedLBP) || 0) : '',
        savedUSD: cart && cart.length ? getCurrentInvoiceTotals().totalDiscountUSD : 0,
        changeLBP: change, changeText: meta && meta.changeLBP > 0 ? changeText(meta) : '', debtUSD: meta && meta.debtUSD || 0
    });
}

// ============================================================
// 🧰 لوحة الأدوات الإضافية
// ============================================================
function updateToolsBadge() {
    const b = document.getElementById('tools-alert-badge');
    if (!b) return;
    const n = getExpiringList().filter(x => x.n <= 7).length + tRead(T_LS.priceQueue, []).length + getStockMoves().length;
    b.textContent = n;
    b.style.display = n ? 'inline-block' : 'none';
}

function openToolsHub() {
    const expSoon = getExpiringList();
    const prices = tRead(T_LS.priceQueue, []).length;
    const moves = getStockMoves().length;
    const card = (icon, title, desc, fn, badge, color = '#334155') => `
        <button type="button" onclick="${fn}" style="text-align:right;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;cursor:pointer;font-family:Cairo,sans-serif;display:flex;gap:10px;align-items:flex-start;">
            <span style="font-size:1.6rem;">${icon}</span>
            <span style="flex:1;"><b style="color:${color};">${title}</b>${badge ? ` <span style="background:#ef4444;color:#fff;border-radius:999px;padding:0 7px;font-size:.75rem;">${badge}</span>` : ''}<br><small style="color:#64748b;">${desc}</small></span>
        </button>`;
    xModal('toolsHub', '🧰 أدوات إضافية', `
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px;">
            ${card('📦', 'استلام بضاعة', 'امسح البضاعة اللي وصلت: بتنضاف عالمخزون فوراً (حتى بلا نت)', "xCloseModal('toolsHub');openReceiveModal()", moves ? moves + ' بالدور' : '')}
            ${card('🔄', 'تبديل / إرجاع بلا فاتورة', 'الصنف بيرجع عالمخزون والفرق بالصندوق', "xCloseModal('toolsHub');openExchangeModal()")}
            ${card('⏰', 'تواريخ الصلاحية', 'الأصناف اللي خلصت أو قرّبت تخلص', "xCloseModal('toolsHub');openExpiryModal()", expSoon.length || '', expSoon.some(x => x.n < 0) ? '#dc2626' : '#334155')}
            ${card('🏷️', 'ملصقات الأسعار المتغيّرة', 'كل صنف تغيّر سعرو بيكون هون جاهز للطباعة', "xCloseModal('toolsHub');addChangedPriceLabels()", prices || '')}
            ${card('🚚', 'ديون الموردين', 'شو عليك لكل مورّد ودفعاتك', "xCloseModal('toolsHub');openSupplierDebts()")}
            ${card('💸', 'مصروف من الصندوق', 'كهربا، ديليفري، أغراض... بينطرح من الصندوق', "xCloseModal('toolsHub');openExpenseModal()")}
            ${card('📲', 'ملخص النهار عالواتساب', 'ابعت هلق (أو بيطلعلك لحالو لما تسكّر النهار)', "xCloseModal('toolsHub');sendDailyWhatsAppReport()")}
            ${card('🛵', 'التوصيل الجاري', 'طلبات الموقع: قبول ← تجهيز ← بالطريق ← وصل (الزبون بيتابع لحظة بلحظة)', "xCloseModal('toolsHub');openCashierDeliveries()", window.OrderStatus ? (OrderStatus.countActive(window.webRecentOrders) || '') : '', '#2563eb')}
            ${card('🔔', 'إشعارات الزبائن', 'صنف جديد أو سعر تغيّر = إشعار عتلفونات الزبائن (حتى لو التطبيق مسكّر)', "xCloseModal('toolsHub');openPushSettings()", '', '#e11d48')}
            ${card('🖥️', 'شاشة الزبون', 'افتحها عالشاشة التانية: الزبون بيشوف الأصناف والمجموع', "xCloseModal('toolsHub');openCustomerDisplay()")}
            ${card('🧀', 'أسعار الجبنة بالكيلو', 'سعر واحد لكل نوع، والوزن من الملصق', "xCloseModal('toolsHub');openKiloList()", '', '#0f766e')}
            ${!localStorage.getItem('stopshop_sheet_prices_done2') && sheetRows().length ? card('📋', 'أسعار ورقة الميزان', 'حط أسعار الورقة عالأصناف الأرخص منها', "xCloseModal('toolsHub');openSheetPrices()", sheetRows().length, '#0f766e') : ''}
            ${card('🖨️', 'ورقة الميزان', 'اطبع أسعار الفلت (كيلو ووقية) من النظام', "xCloseModal('toolsHub');openScaleSheet()", '', '#0f766e')}
            ${card('⚖️', 'إعدادات الميزان', 'ملصقات الوزن/السعر (2x...)', "xCloseModal('toolsHub');openScaleSettings()")}
            ${card('🎁', 'إعداد نقاط الولاء', `هلق: كل ${getPointsRate()} نقطة = $1`, "setPointsRate()")}
            ${card('🖨️', 'الطباعة المباشرة', 'الإيصال بيطلع بلا نافذة الطباعة', "showSilentPrintHelp()")}
            ${card('✖️', 'كمية سريعة', 'اكتب 12* وبعدين امسح الباركود = 12 حبة', "alert('بحقل الباركود: اكتب الكمية وبعدها * (نجمة) وبعدين امسح الصنف.\\nمثلاً: 12* وبعدين مسح = 12 حبة.\\nكمان بتشتغل بالاستلام: 24*باركود')")}
        </div>
        <div style="margin-top:10px;font-size:.8rem;color:#64748b;">📱 رقم واتساب الملخص: ${xEsc(localStorage.getItem(T_LS.ownerWa) || 'مش محدّد')}
            <a href="#" onclick="localStorage.removeItem('${T_LS.ownerWa}');openToolsHub();return false;">تغيير</a></div>`, 900);
}

async function setPointsRate() {
    if (!(await askPin('admin', 'الإدارة', 'رمز الإدارة، لتغيير سعر النقاط'))) return;
    const v = parseInt(prompt('كم نقطة = $1 خصم؟', String(getPointsRate())), 10);
    if (!(v >= 1)) return;
    tWrite(T_LS.pointsRate, v);
    showToast(`🎁 كل ${v} نقطة = $1`, 'success');
    openToolsHub();
}

function showSilentPrintHelp() {
    xModal('printHelp', '🖨️ الطباعة المباشرة (بلا نافذة الطباعة)', `
        <ol style="line-height:1.9;margin-top:0;">
            <li>تأكّد إنو <b>طابعة الإيصالات</b> هي الطابعة الافتراضية بالويندوز (Settings ← Printers ← Set as default).</li>
            <li>بـ Edge: Settings ← System ← <b>طفّي "Startup boost"</b> و <b>"Continue running background extensions"</b>.</li>
            <li>سكّر كل نوافذ Edge.</li>
            <li>افتح الكاشير من الملف <b>start-cashier.bat</b> (بنفس فولدر الكاشير). بيفتح Edge مع خيار الطباعة المباشرة.</li>
        </ol>
        <p style="color:#64748b;font-size:.85rem;">💡 الخيار بيشتغل بس إذا Edge كان مسكّر كلّياً قبل ما تفتح الملف. البيانات (المنتجات والفواتير) نفسها — نفس المتصفح ونفس الحساب.</p>`, 620);
}

// ============================================================
// تشغيل
// ============================================================
(function startPosTools() {
    const boot = () => {
        updateToolsBadge();
        processStockMoves();
        setInterval(() => { if (getStockMoves().length) processStockMoves(); }, 60000);
        setInterval(updateToolsBadge, 5 * 60 * 1000);
        setInterval(() => { try { flushPushQueue(false); } catch (e) {} }, 60000);
        window.addEventListener('online', () => setTimeout(processStockMoves, 3000));
        const tryAlert = () => {
            const list = getExpiringList();
            const bad = list.filter(x => x.n < 0).length, soon = list.filter(x => x.n >= 0 && x.n <= 7).length;
            if (bad || soon) showToast(`⏰ صلاحية: ${bad ? bad + ' صنف خالص' : ''}${bad && soon ? '، ' : ''}${soon ? soon + ' قرّب يخلص' : ''} — شوف "أدوات إضافية"`, bad ? 'error' : 'warning');
        };
        setTimeout(tryAlert, 15000);
    };
    if (document.readyState === 'complete') setTimeout(boot, 3000);
    else window.addEventListener('load', () => setTimeout(boot, 3000));
})();
