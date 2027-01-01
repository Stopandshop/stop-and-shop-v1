// ============================================================
// Stop & Shop — 📊 التقارير الشاملة (بعد pos-extras.js و pos-tools.js)
// الأرقام من أرشيف الفواتير على هالجهاز + فواتير باقي الأجهزة من السحابة.
// كل يوم بينجاب من السحابة مرة وحدة بس وبيتعلّم «كامل»، حتى ما نصرف من حصة Firebase.
// ============================================================
const REP_DAYS_KEY = 'stopshop_report_days_v1', REP_MAX_READS = 8000;
const REP_TABS = [['sum', '📊 الملخص'], ['profit', '💹 الأرباح'], ['items', '🏆 الأصناف'], ['staff', '👥 الموظفين'], ['order', '🛒 لازم ينطلب'], ['clients', '⭐ الزباين']];
const REP_PERIODS = [['today', 'اليوم'], ['yest', 'مبارح'], ['week', 'آخر 7 أيام'], ['month', 'هالشهر'], ['last', 'الشهر الماضي']];
const rep = { tab: 'sum', p: 'today', from: '', to: '', items: 'qty', sales: [], prev: null, run: 0, busy: '', why: '', waiting: [], points: null, csv: null };

const repN = v => (Math.round((Number(v) || 0) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 });
const repUSD = v => `<bdi>${v < -0.004 ? '-' : ''}$${Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</bdi>`;
const repDate = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const repAdd = (key, n) => { const d = repDate(key); d.setDate(d.getDate() + n); return localDateKey(d); };
const repShort = key => key.slice(8) + '/' + key.slice(5, 7);

function repRange() {
    const t = localDateKey(new Date());
    if (rep.p === 'yest') return [repAdd(t, -1), repAdd(t, -1)];
    if (rep.p === 'week') return [repAdd(t, -6), t];
    if (rep.p === 'month') return [t.slice(0, 8) + '01', t];
    if (rep.p === 'last') { const end = repAdd(t.slice(0, 8) + '01', -1); return [end.slice(0, 8) + '01', end]; }
    if (rep.p === 'custom') return [rep.from, rep.to];
    return [t, t];
}
function repDays(from, to) { const out = []; for (let d = from; d <= to && out.length < 800; d = repAdd(d, 1)) out.push(d); return out; }

// ---------- ☁️ فواتير باقي الأجهزة ----------
function repMarks() { const m = xReadMarks(); return { done: m.done || {}, cur: m.cur || {} }; }
function xReadMarks() { try { return JSON.parse(localStorage.getItem(REP_DAYS_KEY) || '{}') || {}; } catch (e) { return {}; } }
function repSaveMarks(m) { try { localStorage.setItem(REP_DAYS_KEY, JSON.stringify(m)); } catch (e) { console.warn('report days', e); } }
// أيام الرفع اللازمة: فاتورة انباعت بلا نت ممكن ترتفع تاني يوم
function repNeeded(from, to) { const t = localDateKey(new Date()), end = repAdd(to, 1); return repDays(from, end < t ? end : t); }
function repMissing(from, to) {
    const m = repMarks(), t = localDateKey(new Date());
    return repNeeded(from, to).filter(d => !m.done[d] && !(d === t && m.cur[d]));
}
async function repFetchDay(day) {
    const m = repMarks(), start = repDate(day), end = repDate(repAdd(day, 1)), PAGE = 500;
    let last = null, ms = (m.cur[day] && m.cur[day].ms) || 0, reads = 0, size;
    do {
        let q = db.collection('sales').where('time', '>=', ms > 0 ? new Date(ms) : start).where('time', '<', end).orderBy('time', 'asc');
        if (last) q = q.startAfter(last);
        const snap = await cloudWithin(q.limit(PAGE).get({ source: 'server' }), 30000);
        size = snap.docs.length;
        reads += Math.max(1, size);
        const list = snap.docs.map(InvoiceStore.fromCloud).filter(Boolean);
        await InvoiceStore.put(list);
        if (size) last = snap.docs[size - 1];
        // ما منعلّم اليوم «كامل» إلا إذا انحفظت الفواتير عن جد
        if (list.length) {
            const x = list[list.length - 1], at = Date.parse(x.date);
            if (!(await InvoiceStore.list(new Date(at - 1000), new Date(at + 1000), 5000)).some(s => s.invoiceNumber === x.invoiceNumber)) throw new Error('ما انحفظت الفواتير عالجهاز');
        }
    } while (size === PAGE);
    const time = last && last.data().time, m2 = repMarks();
    if (Date.now() > end.getTime() + 5 * 60000) { m2.done[day] = 1; delete m2.cur[day]; }
    else m2.cur[day] = { ms: time && time.toMillis ? time.toMillis() : ms, at: Date.now() };
    repSaveMarks(m2);
    return reads;
}
// الأحدث أول. all = كبسة الزر: كل الأيام الناقصة (بحد أقصى حتى ما تخلص حصة اليوم)
async function repSync(all) {
    const run = rep.run, [from, to] = repRange(), today = localDateKey(new Date());
    if (!navigator.onLine) { rep.why = 'offline'; return false; }
    let days = repMissing(from, to);
    if (rep.p === 'today') days = [...new Set([...days, ...repMissing(repAdd(today, -1), today)])]; // للمقارنة مع مبارح
    if (!all && days.length > 3) days = days.filter(d => d >= repAdd(today, -1));
    const cur = repMarks().cur[today];
    if (repNeeded(from, to).includes(today) && !days.includes(today) && (all || !cur || Date.now() - cur.at > 2 * 60000)) days.push(today);
    days.sort().reverse();
    rep.why = '';
    let reads = 0, n = 0;
    try {
        if (to === today) db.collection('pos_status').where('lastSeenMs', '>=', repDate(today).getTime()).get({ source: 'server' }).then(s => {
            rep.waiting = s.docs.filter(d => d.id !== POS_DEVICE_ID && Number(d.data().pendingCount) > 0).map(d => ({ who: d.data().employee || 'كاشير', n: Number(d.data().pendingCount) }));
            if (run === rep.run) repStatus();
        }).catch(e => console.warn('report devices', e));
        for (const d of days) {
            if (run !== rep.run) return false;
            rep.busy = days.length > 1 ? `⏳ عم نجيب فواتير باقي الأجهزة: ${++n} من ${days.length}` : '⏳ عم نجيب فواتير باقي الأجهزة...';
            repStatus();
            reads += await repFetchDay(d);
            if (reads >= REP_MAX_READS && n < days.length) { rep.why = 'cap'; break; }
        }
    } catch (e) { console.warn('report cloud', e); rep.why = cloudWhy(e); }
    if (run === rep.run) rep.busy = '';
    return days.length > 0;
}
function repStatus() {
    const el = document.getElementById('rep-src');
    if (!el) return;
    const [from, to] = repRange(), miss = repMissing(from, to), btn = t => ` <button type="button" class="rep-btn" onclick="repRefresh(true)">${t}</button>`;
    const wait = to === localDateKey(new Date()) ? rep.waiting.map(w => `<div>⚠️ كاشير «${xEsc(w.who)}» عندو ${w.n} فاتورة ما انرفعت: المجموع ناقص</div>`).join('') : '';
    const why = rep.why === 'cap' ? '<div>وقفنا هون لليوم حتى ما تخلص حصة Firebase. فيك تكمّل بكرا.</div>' : rep.why && rep.why !== 'offline' ? `<div>السبب: ${xEsc(rep.why)}</div>` : '';
    el.className = rep.busy ? '' : miss.length || wait || rep.why ? 'warn' : 'ok';
    el.innerHTML = rep.busy ? rep.busy
        : rep.why === 'offline' ? '📴 بلا نت: هودي الفواتير المحفوظة على هالجهاز بس.' + btn('🔄 جرّب')
        : miss.length ? `⚠️ ${miss.length === 1 ? 'في يوم' : `في ${miss.length} أيام`} بعد ما جبنا فواتيرو من باقي الأجهزة، يعني الأرقام ممكن تكون ناقصة.${btn('☁️ جيبهن')}${why}${wait}`
        : '☁️ فواتير كل الأجهزة' + btn('🔄 حدّث') + why + wait;
}

// ---------- 🧮 الحساب ----------
// الفاتورة الملغاة ما بتنحسب أبداً. إذا كانت من فترة قبل، إلغاؤها بينطرح متل المرتجع
function repClean(sales) {
    const sold = new Set(sales.filter(s => !s.isRefund).map(s => String(s.invoiceNumber)));
    const isVoid = s => s.isRefund && String(s.invoiceNumber).startsWith('VOID-') && sold.has(String(s.refundOf));
    const voided = new Set(sales.filter(isVoid).map(s => String(s.refundOf)));
    return { list: sales.filter(s => !isVoid(s) && !voided.has(String(s.invoiceNumber))), voids: sales.filter(s => voided.has(String(s.invoiceNumber))) };
}
const repBack = s => s.isRefund || (Number(s.totalUSD) || 0) < 0;
const repDebt = s => repBack(s) ? 0 : Math.min(Number(s.totalUSD) || 0, Math.max(0, Number((s.debt && s.debt.amountUSD) || (s.paymentMeta && s.paymentMeta.debtUSD)) || 0));
function repTotals(list) {
    const t = { count: 0, gross: 0, net: 0, netLBP: 0, backs: 0, backUSD: 0, disc: 0, cash: 0, wish: 0, card: 0, debt: 0, ws: 0 };
    list.forEach(s => {
        const usd = Number(s.totalUSD) || 0;
        t.net += usd; t.netLBP += Number(s.totalLBP) || 0;
        if (repBack(s)) { t.backs++; t.backUSD += Math.abs(usd); return; }
        t.count++; t.gross += usd; t.disc += Number(s.discountUSD) || 0;
        const debt = repDebt(s), kind = payKind(s.paymentMeta && s.paymentMeta.method), part = kind ? Math.min(usd - debt, wishCashOf(s.paymentMeta)) : 0;
        t.debt += debt;
        if (kind) { t[kind === 'Wish' ? 'wish' : 'card'] += usd - debt - part; t.cash += part; } else t.cash += usd - debt;
        if (s.saleType === 'wholesale') t.ws += usd;
    });
    return t;
}
// كل صنف: الكمية والمبيع والكلفة، بعد الخصم وبعد طرح المرتجع
function repItems(list) {
    const byId = new Map(), byBc = new Map(), map = new Map();
    (products || []).forEach(p => { byId.set(String(p.id), p); if (p.barcode) byBc.set(String(p.barcode), p); });
    list.forEach(s => {
        const items = s.items || [], total = Math.abs(Number(s.totalUSD) || 0), sign = repBack(s) ? -1 : 1;
        const gross = items.reduce((n, it) => n + (Number(it.price) || 0) * (Number(it.qty) || 1), 0), ratio = gross > 0 ? Math.min(1, total / gross) : 0;
        items.forEach(it => {
            const p = it.isManual ? null : byId.get(String(it.productId || '')) || byBc.get(String(it.barcode || '')), key = p ? 'p' + p.id : String(it.barcode || it.name || '?');
            const q = Number(it.qty) || 1, r = map.get(key) || { name: (p && p.name) || it.name || 'صنف', p, cat: (p && p.category) || 'بلا قسم', qty: 0, grams: 0, loose: true, rev: 0, cost: 0, known: 0 };
            const fix = p && p.costFix, rev = (Number(it.price) || 0) * q * ratio * sign;
            // كلفة صلّحناها من التقرير بتمشي عالفواتير اللي قبل التصليح كمان
            const unit = fix && fix.cost > 0 && Date.parse(s.date) < fix.at ? fix.cost : Number(ProductSync.costUSD(Number(it.cost) || Number(p && p.cost) || 0, it.price, rate)) || 0;
            r.qty += q * sign; r.rev += rev;
            if (it.grams > 0) r.grams += it.grams * sign; else r.loose = false;
            if (unit > 0) { r.cost += unit * q * sign; r.known += rev; }
            map.set(key, r);
        });
    });
    return [...map.values()].map(r => ({ ...r, profit: r.known - r.cost }));
}
const repQty = r => r.loose && r.grams ? repN(r.grams / 1000) + ' كلغ' : repN(r.qty);
function repProfit(items) {
    const t = { known: 0, cost: 0, blank: 0 };
    items.forEach(r => { t.known += r.known; t.cost += r.cost; t.blank += r.rev - r.known; });
    t.profit = t.known - t.cost;
    t.margin = t.known > 0 ? t.profit / t.known * 100 : 0;
    return t;
}

// ---------- 🛠️ تصليح الكلفة ----------
// أول شي الليرة بخانة الدولار (من كل الأصناف)، بعدها اللي انباعوا بخسارة، بعدها اللي بلا كلفة
function repCostFixes(items) {
    const out = [], seen = new Set();
    (products || []).forEach(p => {
        const c = Number(p.cost) || 0, ok = Number(ProductSync.costUSD(c, p.price, rate)) || 0;
        if (ok !== c) { out.push({ k: 'lbp', p, name: p.name, ok }); seen.add(String(p.id)); }
    });
    const free = r => !r.p || !seen.has(String(r.p.id));
    items.filter(r => r.known && r.profit < -0.01 && free(r)).sort((a, b) => a.profit - b.profit).forEach(r => { out.push({ k: 'loss', p: r.p, name: r.name, r }); if (r.p) seen.add(String(r.p.id)); });
    items.filter(r => r.rev - r.known > 0.01 && free(r)).sort((a, b) => (b.rev - b.known) - (a.rev - a.known)).forEach(r => out.push({ k: 'none', p: r.p, name: r.name, r }));
    return out;
}
const repUnit = v => '<bdi>$' + (Number(v) || 0).toLocaleString('en-US', { maximumFractionDigits: v < 0.1 ? 4 : 2 }) + '</bdi>';
function repFixTable(items) {
    const all = repCostFixes(items), lbp = all.filter(x => x.k === 'lbp');
    if (!all.length) return '';
    const why = x => {
        if (x.k === 'lbp') return '<span class="rep-bad">مكتوبة بالليرة</span>';
        if (x.k === 'none') return `بلا كلفة · انباع بـ ${repUSD(x.r.rev - x.r.known)}`;
        const c = Number(x.p && x.p.cost) || 0, low = x.p && c > (Number(x.p.price) || 0) + 0.004;
        return `<span class="rep-bad">خسارة ${repUSD(-x.r.profit)}</span> · ${low ? 'سعرو أقل من كلفتو' : 'انباع بأقل من كلفتو'}`;
    };
    return `<div class="rep-box" style="margin-bottom:14px;"><h4>🛠️ ${all.length} صنف بدها تصليح</h4>
        ${lbp.length ? `<p class="rep-hint">${lbp.length} منهم كلفتهم مكتوبة بالليرة بخانة الدولار. <button type="button" class="rep-btn" data-fixall="1" style="background:#0f766e;color:#fff;">✓ صلّح الـ ${lbp.length} سوا</button></p>` : ''}
        <div style="max-height:340px;overflow:auto;"><table class="rep-t"><thead><tr><th>الصنف</th><th>الباركود</th><th>السعر</th><th>الكلفة هلق</th><th>المشكلة</th><th>الكلفة الصح</th></tr></thead><tbody>${all.slice(0, 80).map(x => `<tr><td class="n">${xEsc(x.name)}</td><td><bdi>${xEsc((x.p && x.p.barcode) || '-')}</bdi></td><td>${x.p ? repUnit(x.p.price) : '-'}</td><td>${x.p && Number(x.p.cost) ? repUnit(x.p.cost) : '-'}</td><td>${why(x)}</td>
            <td style="white-space:nowrap;">${x.p ? `<input type="number" min="0" step="any" data-fix="${xEsc(String(x.p.id))}" value="${x.ok ? +x.ok.toFixed(4) : ''}" placeholder="$ أو ل.ل" aria-label="الكلفة الصح" style="width:100px;padding:7px;border:1px solid #94a3b8;border-radius:8px;font:inherit;"> <button type="button" class="rep-btn" data-fixone="1">حفظ</button>` : 'صنف يدوي'}</td></tr>`).join('')}</tbody></table></div>
        ${all.length > 80 ? `<p class="rep-hint">أول 80. صلّحهم وبيطلع الباقي.</p>` : ''}</div>`;
}
// بيحفظ الكلفة بس، ما بيلمس السعر
function repSaveCosts(list) {
    const at = Date.now(), rows = list.map(([p, cost]) => [p, { cost, costFix: { at, cost } }]);
    rows.forEach(([p, f]) => Object.assign(p, f));
    try { ProductSync.putLocal(rows.map(([p, f]) => ({ id: String(p.id), ...f }))); } catch (e) { console.warn(e); }
    refreshProductsOverlay();
    for (let i = 0; i < rows.length; i += 400) {
        const b = db.batch();
        rows.slice(i, i + 400).forEach(([p, f]) => b.set(db.collection('products').doc(String(p.id)), { ...f, ...ProductSync.stamp() }, { merge: true }));
        b.commit().catch(e => showToast('⚠️ الكلفة ما انحفظت بالسحابة: ' + cloudWhy(e), 'error'));
    }
}
function repFixOne(btn) {
    const inp = btn.parentElement.querySelector('[data-fix]'), p = products.find(x => String(x.id) === inp.dataset.fix), v = parseFloat(inp.value);
    if (!p || !(v > 0)) { showToast('⚠️ اكتب الكلفة', 'warning'); inp.focus(); return; }
    const cost = Number(ProductSync.costUSD(v, p.price, rate));
    if (cost >= 500) { showToast('⚠️ الكلفة طالعة كتير', 'warning'); inp.focus(); return; }
    repSaveCosts([[p, cost]]);
    showToast(`✅ كلفة «${p.name}» صارت $${+cost.toFixed(4)}${cost > Number(p.price) ? ' — بعدها أعلى من السعر!' : ''}`, cost > Number(p.price) ? 'warning' : 'success');
    const row = btn.closest('tr'), dirty = [...document.querySelectorAll('#rep-body [data-fix]')].some(i => i !== inp && !i.disabled && i.value !== i.defaultValue);
    if (dirty) { inp.disabled = true; btn.disabled = true; btn.textContent = '✓'; row.style.opacity = '.55'; } // ما منمحي أرقام تانية عم تنكتب
    else repKeepScroll();
}
function repFixAll() {
    const list = repCostFixes([]).filter(x => x.k === 'lbp');
    repSaveCosts(list.map(x => [x.p, x.ok]));
    showToast(`✅ تصلّحت كلفة ${list.length} صنف`, 'success');
    repKeepScroll();
}
function repKeepScroll() {
    const body = document.getElementById('rep-body'), top = body.scrollTop, in1 = body.querySelector('[data-fix]'), t2 = in1 ? in1.closest('div').scrollTop : 0;
    repRender();
    body.scrollTop = top;
    const in2 = body.querySelector('[data-fix]');
    if (in2) in2.closest('div').scrollTop = t2;
}

// ---------- 🖼️ الرسم ----------
const REP_CSS = `.rep-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:14px}.rep-kpi{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px}.rep-kpi small{display:block;color:#475569;font-weight:700;font-size:.84rem}.rep-kpi strong{display:block;font-size:1.55rem;line-height:1.45;color:#0f172a}.rep-kpi.main{background:#0f766e;border-color:#0f766e}.rep-kpi.main *{color:#fff!important}.rep-kpi em{font-style:normal;font-size:.8rem;font-weight:700;color:#475569}
.rep-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(330px,1fr));gap:12px;margin-bottom:14px}.rep-box{border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;min-width:0;background:#fff}.rep-box h4{margin:0 0 8px;font-size:1rem;color:#1e293b}
.rep-row{display:grid;grid-template-columns:110px 1fr auto;gap:10px;align-items:center;padding:5px 0;font-weight:700;font-size:.92rem}.rep-track{height:12px;border-radius:4px;background:#f1f5f9;overflow:hidden}.rep-track i{display:block;height:100%;background:#0f766e;border-radius:4px}
.rep-cols{display:flex;align-items:flex-end;gap:2px;height:150px;border-bottom:1px solid #cbd5e1}.rep-cols button{flex:1;min-width:0;height:100%;padding:0;border:0;background:none;display:flex;align-items:flex-end;justify-content:center;cursor:pointer;font:inherit}.rep-cols i{display:block;width:100%;max-width:34px;background:#0f766e;border-radius:4px 4px 0 0}.rep-cols button:hover i,.rep-cols button:focus-visible i{background:#134e4a}
.rep-axis{display:flex;gap:2px;font-size:.72rem;color:#475569;font-weight:700}.rep-axis span{flex:1;min-width:0;text-align:center;white-space:nowrap;overflow:visible}.rep-tip{min-height:1.7em;font-weight:800;color:#0f172a;font-size:.9rem}
.rep-t{width:100%;border-collapse:collapse;font-size:.92rem}.rep-t th{background:#f1f5f9;color:#334155;padding:8px 10px;text-align:right;position:sticky;top:0;white-space:nowrap}.rep-t td{padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right}.rep-t td.n{font-weight:800;overflow-wrap:anywhere}.rep-good{color:#0f766e;font-weight:800}.rep-bad{color:#be123c;font-weight:800}
.rep-note{background:#fffbeb;border:1px solid #fcd34d;border-radius:12px;padding:9px 12px;margin:0 0 12px;font-weight:700;font-size:.9rem;color:#78350f}.rep-empty{text-align:center;color:#64748b;font-weight:700;padding:30px}.rep-hint{color:#64748b;font-size:.84rem;font-weight:700;margin:8px 0}`;
const REP_UI_CSS = `#reportsCenterModal .reports-shell{max-width:1120px;height:92vh;max-height:92vh;padding:16px 20px;gap:9px;font-family:Cairo,sans-serif}.rep-top{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.rep-top h3{margin:0;margin-inline-end:auto;color:#1e293b;font-size:1.2rem}
.rep-btn{border:0;border-radius:10px;background:#e2e8f0;color:#1e293b;padding:7px 13px;font:800 .88rem Cairo,sans-serif;cursor:pointer}.rep-btn[aria-pressed=true]{background:#1e293b;color:#fff}.rep-tabs{display:flex;gap:4px;border-bottom:2px solid #e2e8f0;overflow-x:auto}.rep-tabs button{flex:1;white-space:nowrap;border:0;background:none;padding:9px 10px;font:800 .95rem Cairo,sans-serif;color:#475569;cursor:pointer;border-bottom:4px solid transparent}.rep-tabs button[aria-selected=true]{color:#0f766e;border-color:#0f766e}
.rep-top input{border:1px solid #cbd5e1;border-radius:10px;padding:5px 8px;font:700 .85rem Cairo,sans-serif;width:auto;margin:0}#rep-src{font-size:.86rem;font-weight:700;color:#475569}#rep-src.warn{background:#fffbeb;border:1px solid #fcd34d;color:#78350f;border-radius:10px;padding:6px 10px}#rep-src .rep-btn{padding:2px 10px;font-size:.8rem}#rep-body{flex:1;overflow:auto;min-height:0}`;
function repEmpty(t = 'ما في مبيعات بهالفترة') { return `<p class="rep-empty">${t}</p>`; }
function repTable(heads, rows, csvName, csvRows) {
    rep.csv = { filename: csvName, headers: heads, rows: csvRows };
    return rows.length ? `<table class="rep-t"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td${i === 1 ? ' class="n"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>` : '';
}
function repBars(rows) {
    const max = Math.max(...rows.map(r => r[1]), 0.01);
    return rows.map(([name, v, extra]) => `<div class="rep-row"><span>${name}</span><span class="rep-track"><i style="width:${Math.max(0, v / max * 100).toFixed(1)}%"></i></span><span>${repUSD(v)}${extra ? ` <small style="color:#64748b;">${extra}</small>` : ''}</span></div>`).join('');
}
// عواميد: كبسة أو وقفة عالعامود بتبيّن الرقم فوق
function repCols(rows) {
    const max = Math.max(...rows.map(r => r.v), 0.01), best = rows.reduce((a, b) => b.v > a.v ? b : a), step = Math.ceil(rows.length / 12);
    const tip = r => `${r.full}: ${repUSD(r.v)}${r.note ? ' · ' + r.note : ''}`;
    return `<div class="rep-tip">الأعلى — ${tip(best)}</div><div class="rep-cols">${rows.map(r => `<button type="button" data-tip="${xEsc(tip(r))}" aria-label="${xEsc(tip(r).replace(/<[^>]+>/g, ''))}"><i style="height:${r.v > 0 ? Math.max(2, r.v / max * 100).toFixed(1) : 0}%"></i></button>`).join('')}</div><div class="rep-axis">${rows.map((r, i) => `<span>${i % step ? '' : r.k}</span>`).join('')}</div>`;
}
const REP_VIEWS = {
    sum() {
        const t = repTotals(rep.clean.list), items = repItems(rep.clean.list), pr = repProfit(items);
        if (!t.count && !t.backs) { rep.csv = null; return repEmpty(); }
        const [from, to] = repRange();
        const vs = (now, was) => { if (!rep.prev || !(was > 0)) return ''; const d = Math.round((now - was) / was * 100); return `<em>${d >= 0 ? '▲' : '▼'} <bdi>${Math.abs(d)}%</bdi> ${d >= 0 ? 'أكتر' : 'أقل'} من ${rep.prev.label}</em>`; };
        rep.csv = { filename: 'summary.csv', headers: ['البند', 'القيمة ($)'], rows: [['صافي المبيعات', t.net], ['ربح البضاعة', pr.profit], ['عدد الفواتير', t.count], ['كاش', t.cash], ['Wish', t.wish], ['بطاقة', t.card], ['بالدين', t.debt], ['منها جملة', t.ws], ['المرتجع', t.backUSD], ['الخصومات', t.disc]].map(([a, b]) => [a, a === 'عدد الفواتير' ? b : b.toFixed(2)]) };
        const pays = [['💵 كاش', t.cash], ['📱 Wish', t.wish], ['💳 بطاقة', t.card], ['📒 بالدين', t.debt]].map(r => [...r, t.gross > 0 ? `<bdi>${Math.round(r[1] / t.gross * 100)}%</bdi>` : '']);
        const cats = new Map(); items.forEach(r => cats.set(r.cat, (cats.get(r.cat) || 0) + r.rev));
        const top = [...cats].filter(c => c[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 6);
        const sold = rep.clean.list.filter(s => !repBack(s)), days = repDays(from, to), used = new Set(sold.map(s => localDateKey(s.date))).size || 1;
        const hours = Array.from({ length: 24 }, () => [0, 0]);
        sold.forEach(s => { const h = hours[new Date(s.date).getHours()]; h[0] += Number(s.totalUSD) || 0; h[1]++; });
        const a = hours.findIndex(h => h[1]), b = 23 - [...hours].reverse().findIndex(h => h[1]);
        const hourCols = a < 0 ? '' : repCols(hours.slice(a, b + 1).map((h, i) => ({ k: a + i, full: `الساعة ${a + i}:00`, v: h[0] / used, note: `${Math.round(h[1] / used * 10) / 10} فاتورة` })));
        let dayCols = '';
        if (days.length > 1) {
            const byMonth = days.length > 45, sum = new Map(days.map(d => [byMonth ? d.slice(0, 7) : d, [0, 0]]));
            rep.clean.list.forEach(s => { const k = localDateKey(s.date), x = sum.get(byMonth ? k.slice(0, 7) : k); if (x) { x[0] += Number(s.totalUSD) || 0; if (!repBack(s)) x[1]++; } });
            dayCols = `<div class="rep-box" style="margin-bottom:14px;"><h4>📅 صافي المبيع ${byMonth ? 'كل شهر' : 'كل يوم'}</h4>${repCols([...sum].map(([k, x]) => ({ k: byMonth ? k.slice(5) : k.slice(8), full: byMonth ? `<bdi>${k}</bdi>` : repDate(k).toLocaleDateString('ar-LB', { weekday: 'long' }) + ` <bdi>${repShort(k)}</bdi>`, v: Math.max(0, x[0]), note: `${x[1]} فاتورة` })))}</div>`;
        }
        return `<div class="rep-kpis"><div class="rep-kpi main"><small>صافي المبيعات</small><strong>${repUSD(t.net)}</strong><em><bdi>${Math.round(t.netLBP).toLocaleString('en-US')}</bdi> ل.ل</em> ${vs(t.net, rep.prev && rep.prev.t.net)}</div>
            <div class="rep-kpi"><small>💹 ربح البضاعة (قبل المصاريف)</small><strong style="color:#0f766e;">${repUSD(pr.profit)}</strong><em>الهامش <bdi>${pr.margin.toFixed(1)}%</bdi>${pr.blank > 0.5 ? ` · بلا كلفة: ${repUSD(pr.blank)}` : ''}</em></div>
            <div class="rep-kpi"><small>🧾 عدد الفواتير</small><strong>${t.count.toLocaleString('en-US')}</strong>${vs(t.count, rep.prev && rep.prev.t.count)}</div>
            <div class="rep-kpi"><small>متوسط الفاتورة</small><strong>${repUSD(t.count ? t.gross / t.count : 0)}</strong>${days.length > 1 ? `<em>معدّل اليوم ${repUSD(t.net / used)}</em>` : ''}</div></div>
            <div class="rep-two"><div class="rep-box"><h4>كيف دفعوا الزباين؟</h4>${repBars(pays)}
                <div class="rep-hint">↩️ مرتجع: ${t.backs} — ${repUSD(t.backUSD)} · 🏷️ خصومات: ${repUSD(t.disc)} · 📦 منها جملة: ${repUSD(t.ws)}${rep.clean.voids.length ? ` · 🗑️ ملغاة (مش محسوبة): ${rep.clean.voids.length}` : ''}</div></div>
            <div class="rep-box"><h4>أكتر الأقسام مبيعاً</h4>${top.length ? repBars(top.map(([c, v]) => [xEsc(c), v])) : repEmpty('ما في أصناف مسجّلة')}</div></div>
            ${dayCols}${hourCols ? `<div class="rep-box"><h4>⏰ المبيع حسب الساعة${days.length > 1 ? ' (معدّل اليوم)' : ''}</h4>${hourCols}</div>` : ''}`;
    },
    profit() {
        const items = repItems(rep.clean.list), t = repProfit(items), rows = items.filter(r => r.known).sort((a, b) => b.profit - a.profit);
        const pct = r => r.known > 0 ? (r.profit / r.known * 100).toFixed(1) + '%' : '—';
        const line = (r, i) => [i + 1, xEsc(r.name), repQty(r), repUSD(r.known), repUSD(r.cost), `<span class="${r.profit < 0 ? 'rep-bad' : 'rep-good'}">${repUSD(r.profit)}</span>`, `<bdi>${pct(r)}</bdi>`];
        const table = repTable(['#', 'الصنف', 'الكمية', 'المبيع', 'الكلفة', 'الربح', 'الهامش'], rows.slice(0, 100).map(line), 'profit.csv', rows.map((r, i) => [i + 1, r.name, repQty(r), r.known.toFixed(2), r.cost.toFixed(2), r.profit.toFixed(2), pct(r)]));
        if (!items.length) return repEmpty();
        return `<div class="rep-kpis"><div class="rep-kpi main"><small>ربح البضاعة</small><strong>${repUSD(t.profit)}</strong><em>قبل المصاريف والإيجار والمعاشات</em></div><div class="rep-kpi"><small>المبيع (اللي إلو كلفة)</small><strong>${repUSD(t.known)}</strong></div><div class="rep-kpi"><small>الكلفة</small><strong>${repUSD(t.cost)}</strong></div><div class="rep-kpi"><small>هامش الربح</small><strong><bdi>${t.margin.toFixed(1)}%</bdi></strong></div></div>
            ${t.blank > 0.01 ? `<div class="rep-note">⚠️ مبيع بـ ${repUSD(t.blank)} لأصناف ما إلها سعر كلفة، فما انحسبت بالربح.</div>` : ''}${repFixTable(items)}${table}${rows.length > 100 ? '<p class="rep-hint">أول 100 صنف. الباقي بملف Excel.</p>' : ''}`;
    },
    items() {
        const modes = [['qty', 'بالعدد'], ['rev', 'بالمصاري'], ['cat', 'حسب القسم'], ['slow', '😴 ما انباعوا']], items = repItems(rep.clean.list);
        const pick = `<div class="rep-top" style="margin-bottom:10px;">${modes.map(([k, t]) => `<button type="button" class="rep-btn" data-items="${k}" aria-pressed="${rep.items === k}">${t}</button>`).join('')}</div>`;
        if (rep.items === 'cat') {
            const m = new Map(), all = items.reduce((n, r) => n + r.rev, 0) || 1;
            items.forEach(r => { const c = m.get(r.cat) || { rev: 0, known: 0, profit: 0, n: 0 }; c.rev += r.rev; c.known += r.known; c.profit += r.profit; c.n++; m.set(r.cat, c); });
            const rows = [...m].sort((a, b) => b[1].rev - a[1].rev);
            return pick + (repTable(['#', 'القسم', 'عدد الأصناف', 'المبيع', 'من المجموع', 'الربح'], rows.map(([c, x], i) => [i + 1, xEsc(c), x.n, repUSD(x.rev), `<bdi>${(x.rev / all * 100).toFixed(1)}%</bdi>`, repUSD(x.profit)]), 'categories.csv', rows.map(([c, x], i) => [i + 1, c, x.n, x.rev.toFixed(2), (x.rev / all * 100).toFixed(1) + '%', x.profit.toFixed(2)])) || repEmpty());
        }
        if (rep.items === 'slow') {
            const sold = new Set(items.filter(r => r.p && r.qty > 0).map(r => String(r.p.id)));
            const rows = (products || []).filter(p => p.active !== false && Number(p.stock) > 0 && !sold.has(String(p.id)) && !ProductSync.isUncountedSinceReset(p))
                .map(p => ({ p, v: Number(p.stock) * (Number(p.cost) || Number(p.price) || 0) })).sort((a, b) => b.v - a.v);
            return pick + `<p class="rep-hint">أصناف مجرودة وموجودة بالمحل، وما انباع منها شي بهالفترة. اختار فترة طويلة (متل «هالشهر») ليكون إلها معنى.</p>` +
                (repTable(['#', 'الصنف', 'الباركود', 'الموجود', 'السعر', 'مصاري نايمة'], rows.slice(0, 100).map((r, i) => [i + 1, xEsc(r.p.name), `<bdi>${xEsc(r.p.barcode || '-')}</bdi>`, repN(r.p.stock), repUSD(r.p.price), repUSD(r.v)]), 'not_sold.csv', rows.map((r, i) => [i + 1, r.p.name, r.p.barcode || '', Number(r.p.stock), Number(r.p.price || 0).toFixed(2), r.v.toFixed(2)])) || repEmpty('✓ كل الأصناف المجرودة انباع منها')) +
                (rows.length > 100 ? `<p class="rep-hint">أول 100 من ${rows.length}. الباقي بملف Excel.</p>` : '');
        }
        const by = rep.items === 'rev' ? 'rev' : 'qty', rows = items.filter(r => r.qty > 0).sort((a, b) => b[by] - a[by]);
        return pick + (repTable(['#', 'الصنف', 'القسم', 'الكمية', 'المبيع', 'الربح'], rows.slice(0, 100).map((r, i) => [i + 1, xEsc(r.name), xEsc(r.cat), repQty(r), repUSD(r.rev), r.known ? repUSD(r.profit) : '—']), 'top_items.csv', rows.map((r, i) => [i + 1, r.name, r.cat, repQty(r), r.rev.toFixed(2), r.known ? r.profit.toFixed(2) : ''])) || repEmpty()) +
            (rows.length > 100 ? `<p class="rep-hint">أول 100 من ${rows.length}. الباقي بملف Excel.</p>` : '');
    },
    staff() {
        const m = new Map(), of = s => { const k = s.employee || 'غير محدد'; if (!m.has(k)) m.set(k, { list: [], voids: 0 }); return m.get(k); };
        rep.clean.list.forEach(s => of(s).list.push(s)); rep.clean.voids.forEach(s => of(s).voids++);
        const rows = [...m].map(([n, x]) => ({ n, v: x.voids, ...repTotals(x.list) })).sort((a, b) => b.net - a.net);
        return (repTable(['#', 'الموظف', 'الفواتير', 'صافي المبيع', 'متوسط الفاتورة', 'خصومات', 'مرتجع', 'بالدين', 'ملغاة'],
            rows.map((r, i) => [i + 1, xEsc(r.n), r.count, `<span class="rep-good">${repUSD(r.net)}</span>`, repUSD(r.count ? r.gross / r.count : 0), repUSD(r.disc), `${r.backs} — ${repUSD(r.backUSD)}`, repUSD(r.debt), r.v]), 'staff.csv',
            rows.map((r, i) => [i + 1, r.n, r.count, r.net.toFixed(2), (r.count ? r.gross / r.count : 0).toFixed(2), r.disc.toFixed(2), r.backUSD.toFixed(2), r.debt.toFixed(2), r.v])) || repEmpty()) + '<p class="rep-hint">المرتجع بينحسب على الموظف اللي عمل الإرجاع.</p>';
    },
    // 🛒 اللي وصل للحد الأدنى، مقسوم حسب آخر مورّد. الكمية المقترحة حسب المبيع بالفترة
    order() {
        let general = 3;
        try { const t = parseInt(JSON.parse(localStorage.getItem('stopshop_inventory_settings_v1') || '{}').threshold, 10); if (Number.isFinite(t)) general = t; } catch (e) {}
        const sold = new Map(repItems(rep.clean.list).filter(r => r.p).map(r => [String(r.p.id), Math.max(0, r.qty)]));
        const low = (products || []).filter(p => p.active !== false && !p.isManual && p.trackStock !== false && p.unitType !== 'pack' && !ProductSync.isUncountedSinceReset(p)).map(p => {
            const min = p.minStock !== undefined && p.minStock !== null && p.minStock !== '' ? Number(p.minStock) || 0 : general, st = getTotalAvailablePieces(p), n = sold.get(String(p.id)) || 0;
            return { p, min, st, sold: Math.round(n * 100) / 100, suggest: Math.max(1, Math.ceil(Math.max(min * 2, n) - st)), supplier: String(p.lastSupplier || '').trim() || 'بلا مورّد محدد' };
        }).filter(x => x.st <= x.min).sort((a, b) => a.supplier.localeCompare(b.supplier, 'ar') || b.sold - a.sold);
        const groups = new Map(); low.forEach(x => groups.set(x.supplier, [...(groups.get(x.supplier) || []), x]));
        window.__reorderGroups = groups;
        const heads = ['#', 'الصنف', 'الباركود', 'الموجود', 'انباع بالفترة', 'اطلب'];
        const html = [...groups].map(([sup, list], g) => `<div class="rep-box" style="margin-bottom:12px;"><div class="rep-top"><h4 style="margin:0;margin-inline-end:auto;">🚚 ${xEsc(sup)} — ${list.length} صنف</h4><button type="button" class="rep-btn" style="background:#15803d;color:#fff;" onclick="shareReorderGroup(${g})">📲 بعت الطلبية واتساب</button></div>${repTable(heads, list.slice(0, 150).map((x, i) => [i + 1, xEsc(x.p.name || '-'), `<bdi>${xEsc(x.p.barcode || '-')}</bdi>`, `<span class="rep-bad">${repN(x.st)}</span>`, repN(x.sold), `<b><bdi>+${x.suggest}</bdi></b>`]), '', [])}${list.length > 150 ? `<p class="rep-hint">أول 150 من ${list.length}. الباقي بملف Excel.</p>` : ''}</div>`).join('');
        rep.csv = { filename: 'to_order.csv', headers: ['المورّد', 'الصنف', 'الباركود', 'الموجود', 'انباع بالفترة', 'اطلب'], rows: low.map(x => [x.supplier, x.p.name || '', x.p.barcode || '', x.st, x.sold, x.suggest]) };
        return `<p class="rep-hint">بس الأصناف المجرودة. الكمية المقترحة محسوبة من مبيع الفترة المختارة فوق.</p>` + (html || repEmpty('✓ ما في نواقص بالأصناف المجرودة'));
    },
    clients() {
        const m = new Map();
        rep.clean.list.forEach(s => {
            const phone = String(s.customerPhone || (s.debt && s.debt.phone) || ''), name = (s.debt && s.debt.name) || s.wholesaleName || '', key = name ? 'n' + name.trim().toLowerCase() : phone;
            if (!key) return;
            const c = m.get(key) || { name: name || phone, phone, list: [], last: '' };
            c.phone = c.phone || phone; c.list.push(s); if (s.date > c.last) c.last = s.date;
            m.set(key, c);
        });
        const rows = [...m.values()].map(c => ({ ...c, ...repTotals(c.list) })).sort((a, b) => b.net - a.net), day = d => `<bdi>${new Date(d).toLocaleDateString('en-GB')}</bdi>`;
        const table = repTable(['#', 'الزبون', 'الرقم', 'الفواتير', 'صافي المشتريات', 'منها بالدين', 'آخر مرة'], rows.slice(0, 100).map((c, i) => [i + 1, xEsc(c.name), `<bdi>${xEsc(c.phone || '—')}</bdi>`, c.count, `<span class="rep-good">${repUSD(c.net)}</span>`, repUSD(c.debt), day(c.last)]), 'customers.csv', rows.map((c, i) => [i + 1, c.name, c.phone, c.count, c.net.toFixed(2), c.debt.toFixed(2), new Date(c.last).toLocaleDateString('en-GB')]));
        const pts = rep.points ? (rep.points.length ? `<div class="rep-box" style="margin-top:14px;"><h4>🎁 أكتر الزباين نقاط</h4>${repBarsPoints(rep.points)}</div>` : '<p class="rep-hint">ما في زباين عندن نقاط</p>') : '<button type="button" class="rep-btn" style="margin-top:12px;" onclick="repLoadPoints()">🎁 مين عندو أكتر نقاط؟</button>';
        return `<p class="rep-hint">الزباين اللي انكتب رقمن أو اسمن عالفاتورة (نقاط، دين، أو جملة).</p>` + (table || repEmpty('ما في فواتير بإسم زبون بهالفترة')) + pts;
    }
};
function repBarsPoints(list) { return `<table class="rep-t"><tbody>${list.map((u, i) => `<tr><td>${i + 1}</td><td class="n"><bdi>${xEsc(u.phone)}</bdi></td><td>${repN(u.points)} نقطة</td></tr>`).join('')}</tbody></table>`; }
async function repLoadPoints() {
    try {
        const s = await cloudWithin(db.collection('users').orderBy('totalPoints', 'desc').limit(25).get(), 12000);
        rep.points = s.docs.map(d => ({ phone: d.id, points: Number(d.data().totalPoints) || 0 })).filter(u => u.points > 0);
        repRender();
    } catch (e) { console.warn('points', e); showToast('⚠️ ما قدرنا نجيب النقاط: ' + cloudWhy(e), 'warning'); }
}

// ---------- 🪟 النافذة ----------
async function openReportsCenterModal() {
    if (!(await verifyReportsArchivePin())) return;
    const modal = document.getElementById('reportsCenterModal');
    if (!modal) return;
    if (!document.getElementById('rep-css')) {
        const st = document.createElement('style'); st.id = 'rep-css'; st.textContent = REP_CSS + REP_UI_CSS; document.head.appendChild(st);
        const tip = e => { const b = e.target.closest && e.target.closest('[data-tip]'); if (b) b.closest('.rep-box').querySelector('.rep-tip').innerHTML = b.dataset.tip; };
        ['pointerover', 'focusin', 'click'].forEach(ev => modal.addEventListener(ev, tip));
        modal.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.fix) { e.preventDefault(); e.target.parentElement.querySelector('[data-fixone]').click(); } });
        modal.addEventListener('click', e => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.tab) { rep.tab = b.dataset.tab; repRender(); }
            else if (b.dataset.period) { rep.p = b.dataset.period; repRefresh(); }
            else if (b.dataset.items) { rep.items = b.dataset.items; repRender(); }
            else if (b.dataset.fixall) repFixAll();
            else if (b.dataset.fixone) repFixOne(b);
        });
    }
    modal.style.display = 'flex';
    rep.points = null;
    await repRefresh();
}
function closeReportsCenterModal() {
    rep.run++; rep.busy = '';
    const modal = document.getElementById('reportsCenterModal');
    if (modal) modal.style.display = 'none';
    focusBarcodeInput();
}
function repCustom() {
    let a = document.getElementById('rep-from').value, b = document.getElementById('rep-to').value;
    if (!a || !b) return;
    if (a > b) [a, b] = [b, a];
    Object.assign(rep, { p: 'custom', from: a, to: b });
    repRefresh();
}
async function repLoad() {
    const run = rep.run, [from, to] = repRange(), today = localDateKey(new Date());
    const sales = await InvoiceStore.list(repDate(from), repDate(repAdd(to, 1)), 100000);
    if (run !== rep.run) return false;
    rep.sales = sales; rep.clean = repClean(sales); rep.prev = null;
    // المقارنة بس إذا فواتير الفترة اللي قبل كاملة. وإذا اليوم بعدو ما خلص: لنفس الساعة
    const len = repDays(from, to).length;
    let pf = repAdd(from, -len), pt = repAdd(to, -len), label = rep.p === 'today' ? 'مبارح لنفس الساعة' : rep.p === 'yest' ? 'اليوم اللي قبلو' : `الـ ${len} يوم اللي قبل`;
    if (rep.p === 'month' || rep.p === 'last') { const e = repAdd(from, -1); pf = e.slice(0, 8) + '01'; pt = rep.p === 'last' ? e : [e, pf.slice(0, 8) + to.slice(8)].sort()[0]; label = 'الشهر اللي قبل'; }
    if (len <= 62 && !repMissing(pf, pt).length && !repMissing(from, to).length) {
        let end = repDate(repAdd(pt, 1));
        if (to === today) { const n = new Date(); end = repDate(pt); end.setHours(n.getHours(), n.getMinutes(), n.getSeconds()); }
        const before = await InvoiceStore.list(repDate(pf), end, 100000);
        if (run !== rep.run) return false;
        const t = repTotals(repClean(before).list);
        if (t.count) rep.prev = { t, label };
    }
    return true;
}
async function repRefresh(all) {
    const run = ++rep.run, [from, to] = repRange();
    rep.busy = '⏳ عم نحسب...'; rep.why = '';
    document.getElementById('rep-periods').innerHTML = REP_PERIODS.map(([k, t]) => `<button type="button" class="rep-btn" data-period="${k}" aria-pressed="${rep.p === k}">${t}</button>`).join('');
    const a = document.getElementById('rep-from'), b = document.getElementById('rep-to');
    a.value = from; b.value = to; a.max = b.max = localDateKey(new Date());
    if (!all) document.getElementById('rep-body').innerHTML = '<p class="rep-empty">⏳ عم نحسب...</p>';
    repStatus();
    if (!(await repLoad())) return;
    repRender(); // فوراً من الجهاز، وبعدها باقي الأجهزة
    const got = await repSync(all);
    if (run !== rep.run) return;
    if (got && !(await repLoad())) return;
    rep.busy = '';
    repRender();
}
function repRender() {
    const body = document.getElementById('rep-body');
    if (!body || !rep.clean) return;
    document.getElementById('rep-tabs').innerHTML = REP_TABS.map(([k, t]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${rep.tab === k}">${t}</button>`).join('');
    body.innerHTML = REP_VIEWS[rep.tab]();
    repStatus();
}
function repTitle() { const [from, to] = repRange(), f = d => d.split('-').reverse().join('/'); return `${REP_TABS.find(t => t[0] === rep.tab)[1].replace(/^\S+ /, '')} — ${from === to ? f(from) : `من ${f(from)} لـ ${f(to)}`}`; }
function exportActiveReportCSV() {
    if (!rep.csv || !rep.csv.rows.length) { showToast('⚠️ ما في شي ينحفظ', 'warning'); return; }
    // خانة بتبلّش بـ = أو + أو @: Excel بيفهمها معادلة
    const cell = v => { let t = String(v ?? ''); if (/^[=+@]/.test(t)) t = "'" + t; return `"${t.replace(/"/g, '""')}"`; };
    const [from, to] = repRange(), a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + [rep.csv.headers, ...rep.csv.rows].map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv;charset=utf-8;' }));
    a.download = `${from}${from === to ? '' : '_' + to}_${rep.csv.filename}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    showToast('📥 نزل الملف ' + a.download, 'success');
}
function printActiveReport() {
    if (!rep.clean) return;
    const miss = repMissing(...repRange()).length;
    xPrintWindow(repTitle(), `@page{size:A4;margin:10mm}body{margin:0 auto;max-width:190mm;font-size:10pt}h1{font-size:17pt;margin:4mm 0}.rep-t tr,.rep-box,.rep-kpis{break-inside:avoid}.rep-t th{position:static}button.rep-btn{display:none}${REP_CSS}`,
        `<h1>STOP &amp; SHOP — ${repTitle()}</h1>${miss ? `<p class="rep-note">⚠️ ${miss} يوم فواتير باقي الأجهزة ناقصة</p>` : ''}${document.getElementById('rep-body').innerHTML}`);
}
