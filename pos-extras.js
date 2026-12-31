// ============================================================
// Stop & Shop — إضافات الكاشير
// 📒 دفتر الديون · 🏷️ ملصقات الباركود · 💹 تقرير الأرباح · 💾 النسخة الاحتياطية
// 🎁 العروض · 👥 الموظفين · 🌐 تنبيه طلبات الموقع
// بيستعمل متغيرات الكاشير (cart, products, db, rate, currentEmployee ...) من cashier.html
// ============================================================

// ---------- أدوات مشتركة ----------
function xEsc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function xRound2(n) { return Math.round((Number(n) || 0) * 100) / 100; }
function xRate() { return (typeof rate !== 'undefined' && Number(rate) > 0) ? Number(rate) : 90000; }
function xLBP(usd) { return Math.round(((Number(usd) || 0) * xRate()) / 500) * 500; }
function xMoney(usd) { return `$${(Number(usd) || 0).toFixed(2)} <small style="color:#64748b;">(${xLBP(usd).toLocaleString()} ل.ل)</small>`; }
function xToday() { return (typeof localDateKey === 'function') ? localDateKey(new Date()) : new Date().toISOString().slice(0, 10); }
function xCleanPhone(p) {
    let s = String(p || '').trim().replace(/[\s\-()]/g, '');
    const plus = s.startsWith('+');
    s = s.replace(/\D/g, '');
    return (plus ? '+' : '') + s;
}
function xValidPhone(p) { return /^\+?[0-9]{6,15}$/.test(p); }
function xFmtDate(iso) {
    const d = iso && iso.toDate ? iso.toDate() : new Date(iso);
    if (isNaN(d)) return '-';
    return d.toLocaleString('ar-LB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
async function xSha256(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
function xWhatsAppUrl(phone, text) {
    const num = (typeof formatLebanonWhatsAppNumber === 'function') ? formatLebanonWhatsAppNumber(phone) : String(phone).replace(/\D/g, '');
    return `https://wa.me/${num}?text=${encodeURIComponent(text)}`;
}

// نافذة عامة (بتتسكّر بـ Esc من الكاشير لأنها pos-x-modal)
function xModal(id, title, bodyHtml, width = 720) {
    document.getElementById(id)?.remove();
    const wrap = document.createElement('div');
    wrap.id = id;
    wrap.className = 'pos-x-modal';
    wrap.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,.55);z-index:10000;display:flex;align-items:center;justify-content:center;font-family:Cairo,sans-serif;direction:rtl;';
    wrap.innerHTML = `
        <div style="background:#fff;width:min(${width}px,96vw);max-height:92vh;display:flex;flex-direction:column;border-radius:14px;box-shadow:0 20px 50px rgba(0,0,0,.3);overflow:hidden;">
            <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-bottom:1px solid #e2e8f0;background:#f8fafc;">
                <h3 style="margin:0;font-size:1.05rem;color:#1e293b;">${title}</h3>
                <button type="button" data-x-close style="background:#e2e8f0;border:none;border-radius:8px;padding:6px 12px;cursor:pointer;font-weight:bold;">✕</button>
            </div>
            <div data-x-body style="padding:14px 16px;overflow:auto;">${bodyHtml}</div>
        </div>`;
    wrap.addEventListener('click', e => { if (e.target === wrap || e.target.closest('[data-x-close]')) xCloseModal(id); });
    document.body.appendChild(wrap);
    return wrap;
}
function xCloseModal(id) {
    document.getElementById(id)?.remove();
    if (typeof focusBarcodeInput === 'function') setTimeout(focusBarcodeInput, 30);
}
const X_BTN = 'border:none;border-radius:8px;padding:6px 10px;cursor:pointer;font-family:Cairo,sans-serif;font-weight:bold;font-size:.82rem;color:#fff;';
const X_INPUT = 'padding:7px 9px;border:1px solid #cbd5e1;border-radius:8px;font-family:Cairo,sans-serif;font-size:.9rem;box-sizing:border-box;';

// ============================================================
// 📒 دفتر الديون
// ============================================================
// كل شي عن الدين بيمشي من الجهاز: debtBase = آخر نسخة معروفة من السحابة، وفوقها الحركات اللي بعد ما انرفعت
const DEBT_BASE_KEY = 'stopshop_debts_cache_v1', DEBT_OPS_KEY = 'stopshop_debt_ops_v1', DEBT_SYNC_KEY = 'stopshop_debts_sync_v1';
let debtCache = [];          // اللي بينعرض (السحابة + المعلّق)
let debtBase = null;
let debtSyncing = null, debtSkipped = null, debtTriedAt = 0, debtBackoffUntil = 0, debtOpsBusy = false;

// 📒 الدين بيتسجّل بالاسم أو بالرقم: الحساب بالرقم مفتاحو الرقم، وبالاسم بس مفتاحو "n_" + الاسم
function xNormName(n) { return String(n || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function xDebtKeyForName(n) { return 'n_' + xNormName(n).replace(/[\/.#$\[\]]/g, '-').slice(0, 80); }
function xDebtKey(d) { return String((d && (d.key || d.phone)) || ''); }
function xDebtLabel(d) { return (d && (d.name || d.phone)) || '-'; }

function readDebtLS(k, def) { try { return JSON.parse(localStorage.getItem(k) || 'null') || def; } catch (e) { return def; } }
function getDebtOps() { return readDebtLS(DEBT_OPS_KEY, []); }
function setDebtOps(list) { try { localStorage.setItem(DEBT_OPS_KEY, JSON.stringify(list)); return true; } catch (e) { console.warn('debt ops', e); return false; } }
function debtBaseMap() {
    if (!debtBase) debtBase = new Map(readDebtLS(DEBT_BASE_KEY, []).map(d => [xDebtKey(d), d]));
    return debtBase;
}
function saveDebtBase() {
    const all = [...debtBaseMap().values()];
    try { localStorage.setItem(DEBT_BASE_KEY, JSON.stringify(all)); }
    catch (e) { // المساحة ضاقت: الأرصدة أهم من التفاصيل القديمة
        try { localStorage.setItem(DEBT_BASE_KEY, JSON.stringify(all.map(d => ({ ...d, entries: (d.entries || []).slice(-5) })))); } catch (_) { console.warn('debts copy', e); }
    }
}
function debtFromCloud(id, x) {
    const { updatedAt, ...d } = x || {};
    return { ...d, key: id, phone: d.phone !== undefined ? String(d.phone || '') : (id.startsWith('n_') ? '' : id) };
}
// حركة وصلت عالسحابة: منحدّث نسختنا من نفس الأرقام اللي انكتبت، بلا قراءة زيادة
function noteDebtSaved(key, data) {
    debtBaseMap().set(key, debtFromCloud(key, { ...(debtBaseMap().get(key) || {}), ...data }));
    if (debtSkipped) debtSkipped.add(key);
    saveDebtBase();
    debtsChanged();
}

// الرصيد = السحابة + فواتير الدين والحركات اللي بعدها عالجهاز (وكل حركة بتنحسب مرة وحدة)
function refreshDebtCache() {
    const map = new Map([...debtBaseMap()].map(([k, d]) => [k, { ...d }]));
    const add = (key, who, entry) => {
        const d = map.get(key) || { key, phone: String(who.phone || ''), name: who.name || '', balanceUSD: 0, entries: [] };
        d.name = d.name || who.name || '';
        d.balanceUSD = xRound2((Number(d.balanceUSD) || 0) + entry.amountUSD);
        d.entries = [...(d.entries || []), { ...entry, pending: true }];
        if (!(d.lastAt > entry.at)) d.lastAt = entry.at;
        d.pending = (d.pending || 0) + 1;
        map.set(key, d);
    };
    getOfflineQueue().forEach(r => {
        const p = r && r.invoicePayload, debt = p && p.debt, key = debt && String(debt.key || debt.phone || ''), inv = String((r && r.id) || (p && p.invoiceNumber) || '');
        if (!key || !(Number(debt.amountUSD) > 0) || (map.get(key)?.entries || []).some(e => e.type === 'sale' && e.invoice === inv)) return;
        add(key, debt, { type: 'sale', invoice: inv, amountUSD: Number(debt.amountUSD), totalUSD: Number(p.totalUSD) || 0, at: p.date, employee: p.employee || '',
            note: (p.items || []).map(i => `${i.name || 'صنف'} × ${qtyText(i)}`).join('، ').slice(0, 200) });
    });
    getDebtOps().forEach(o => {
        if ((map.get(o.key)?.entries || []).some(e => e.op === o.id)) return;
        add(o.key, o, { type: o.type, op: o.id, amountUSD: o.amountUSD, lbp: o.lbp || 0, note: o.note || '', at: o.at, employee: o.employee });
    });
    if (typeof getStockMoves === 'function') getStockMoves().filter(m => m.type === 'void').forEach(m => {
        for (const [key, d] of map) {
            const es = d.entries || [], sale = es.find(e => e.type === 'sale' && e.invoice === m.invoice);
            if (!sale) continue;
            if (!es.some(e => e.type === 'refund' && e.invoice === m.invoice)) add(key, d, { type: 'refund', invoice: m.invoice, amountUSD: -Number(sale.amountUSD), at: m.at, employee: m.employee });
            break;
        }
    });
    if (typeof getStockMoves === 'function') getStockMoves().filter(m => m.type === 'refund' && m.debtCut > 0 && m.debtKey).forEach(m => {
        if ((map.get(m.debtKey)?.entries || []).some(e => e.op === m.id)) return;
        add(m.debtKey, { name: m.debtName, phone: m.debtPhone }, { type: 'refund', op: m.id, invoice: m.invoice, amountUSD: -m.debtCut, at: m.at, employee: m.employee });
    });
    return debtCache = [...map.values()];
}
function xFindDebt(key) { return refreshDebtCache().find(d => xDebtKey(d) === key) || null; }
function xFindDebtByName(name) {
    const n = xNormName(name);
    return n ? refreshDebtCache().find(d => xNormName(d.name) === n) || null : null;
}
// شي تغيّر: منعيد رسم النوافذ المفتوحة بس
function debtsChanged() {
    if (document.getElementById('debt-list')) renderDebtBook();
    if (document.getElementById('debtPickModal')) renderDebtPick();
    if (document.getElementById('addDebtModal')) previewAddDebt();
}

function debtOnline() { return navigator.onLine && typeof isStoreAuthed === 'function' && isStoreAuthed(); }
function debtWithin(p, ms) { return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }
function debtQuota(e) {
    if (/429|quota|exhausted/i.test(String(e && (e.code || '')) + ' ' + String(e && e.message))) debtBackoffUntil = Date.now() + 15 * 60 * 1000;
}

// ☁️ بالخلفية: منجيب بس الحسابات اللي تغيّرت من آخر مرة (والدفتر كلو مرة باليوم). بترجع true إذا وصلت
function syncDebts(full) {
    if (debtSyncing) return full ? debtSyncing.then(() => syncDebts(true)) : debtSyncing;
    if (!debtOnline() || (!full && Date.now() < debtBackoffUntil)) return Promise.resolve(false);
    debtTriedAt = Date.now();
    debtSkipped = new Set();
    const mark = readDebtLS(DEBT_SYNC_KEY, {}), all = full || !mark.full || Date.now() - mark.full > 24 * 3600 * 1000;
    const col = db.collection('debts');
    const run = async () => {
        const snap = await debtWithin((all ? col.where('balanceUSD', '!=', 0) : col.where('updatedAt', '>', new Date((mark.cursor || 0) - 5000))).get({ source: 'server' }), 15000);
        const base = debtBaseMap(), seen = new Set();
        let cursor = Number(mark.cursor) || 0;
        snap.docs.forEach(doc => {
            const x = doc.data() || {}, t = x.updatedAt && x.updatedAt.toMillis ? x.updatedAt.toMillis() : 0;
            seen.add(doc.id);
            cursor = Math.max(cursor, t);
            if (!debtSkipped.has(doc.id)) base.set(doc.id, debtFromCloud(doc.id, x)); // انكتب عليه ونحنا عم نقرا: نسختنا أجدد
        });
        // اللي مش بالقراءة الكاملة صار رصيدو صفر: منخلّي اسمو للبحث
        if (all) base.forEach((d, k) => { if (!seen.has(k) && !debtSkipped.has(k)) base.set(k, { ...d, balanceUSD: 0, entries: (d.entries || []).slice(-10) }); });
        saveDebtBase();
        try { localStorage.setItem(DEBT_SYNC_KEY, JSON.stringify({ cursor: debtSkipped.size ? Number(mark.cursor) || 0 : cursor, full: all ? Date.now() : mark.full, at: Date.now() })); } catch (e) {}
        return true;
    };
    debtSyncing = run().catch(e => { console.warn('debts sync', e); debtQuota(e); return false; })
        .then(ok => { debtSyncing = null; debtSkipped = null; if (ok) debtsChanged(); return ok; });
    return debtSyncing;
}

// تسديد أو دين يدوي: بينحفظ عالجهاز فوراً، وبينرفع لحالو
function addDebtOp(who, type, amountUSD, extra = {}) {
    const op = { id: 'D' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), key: xDebtKey(who), phone: String(who.phone || ''), name: who.name || '',
        type, amountUSD: xRound2(amountUSD), lbp: extra.lbp || 0, note: extra.note || '', at: new Date().toISOString(), employee: currentEmployee,
        ...(extra.method ? { method: extra.method } : {}), ...(extra.changeUSD > 0 ? { changeUSD: extra.changeUSD } : {}) };
    if (!setDebtOps([...getDebtOps(), op])) { alert('⚠️ مساحة الجهاز ممتلئة، ما انحفظت الحركة.'); return null; }
    setTimeout(processDebtOps, 0);
    return op;
}
async function commitDebtOp(op) {
    const ref = db.collection('debts').doc(op.key);
    return db.runTransaction(async tx => {
        const s = await tx.get(ref), dd = s.exists ? (s.data() || {}) : {};
        if ((dd.entries || []).some(e => e.op === op.id)) return dd; // وصلت من قبل: ما منعيدها
        const entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [];
        entries.push({ type: op.type, op: op.id, amountUSD: op.amountUSD, lbp: op.lbp || 0, note: op.note || '', at: op.at, employee: op.employee || '',
            ...(op.method ? { method: op.method } : {}), ...(op.changeUSD > 0 ? { changeUSD: op.changeUSD } : {}) });
        const next = { phone: op.phone || dd.phone || '', name: dd.name || op.name || '', balanceUSD: xRound2((Number(dd.balanceUSD) || 0) + op.amountUSD),
            entries, lastAt: dd.lastAt > op.at ? dd.lastAt : op.at };
        tx.set(ref, { ...next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        return next;
    });
}
async function processDebtOps() {
    if (debtOpsBusy || !debtOnline() || Date.now() < debtBackoffUntil) return;
    debtOpsBusy = true;
    const tried = new Set();
    try {
        for (let op; (op = getDebtOps().find(o => !tried.has(o.id)));) {
            tried.add(op.id);
            try {
                const saved = await debtWithin(commitDebtOp(op), 25000);
                setDebtOps(getDebtOps().filter(o => o.id !== op.id));
                noteDebtSaved(op.key, saved);
            } catch (e) {
                console.warn('debt op', op.id, e);
                debtQuota(e);
                if (Date.now() < debtBackoffUntil) break;
            }
        }
    } finally { debtOpsBusy = false; }
}
function startDebts() {
    refreshDebtCache();
    setTimeout(() => { processDebtOps(); syncDebts(); }, 6000);
    setInterval(() => {
        if (getDebtOps().length) processDebtOps();
        if (document.visibilityState === 'visible' && Date.now() - debtTriedAt > 10 * 60 * 1000) syncDebts();
    }, 60000);
    window.addEventListener('online', () => setTimeout(() => { processDebtOps(); syncDebts(); }, 3000));
}

// ---------- نافذة وحدة: مين الزبون؟ (بالكيبورد أو بالكبس) ----------
let debtPick = null; // { sale, sel, index, rows }
const debtDigits = t => String(t || '').replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660));
function debtSaleAmounts() {
    const totals = getCurrentInvoiceTotals(), st = getCalcPaymentState();
    const amt = st.hasInput ? st.shortUSD : xRound2(totals.totalUSD + groupSum().usd), lbp = st.hasInput ? st.shortLBP : st.dueLBP;
    const paid = st.hasInput ? [st.usdIn > 0 ? `$${st.usdIn.toFixed(2)}` : '', st.lbpIn > 0 ? `${st.lbpIn.toLocaleString()} ل.ل` : ''].filter(Boolean).join(' + ') : '';
    return { st, amt, lbp, paid };
}
function openDebtPick(sale, who) {
    const a = sale ? debtSaleAmounts() : null;
    debtPick = { sale, sel: who || null, index: -1, rows: [], openedAt: performance.now() };
    const wrap = xModal('debtPickModal', sale ? '📒 عالدفتر: دين على مين؟' : '📒 دين يدوي: على مين؟', `
        ${a ? `<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:9px 12px;margin-bottom:10px;font-weight:bold;">
            <span>الفاتورة ${a.st.dueLBP.toLocaleString()} ل.ل${a.paid ? ` — دفع ${a.paid}` : ''}</span>
            <span style="color:#7c3aed;">دين: ${a.lbp.toLocaleString()} ل.ل ($${a.amt.toFixed(2)})</span></div>` : ''}
        <input id="dp-q" autocomplete="off" placeholder="🔍 اسم الزبون أو رقمو..." style="${X_INPUT}width:100%;font-size:1.1rem;font-weight:bold;" oninput="debtPickTyped()">
        <div id="dp-list" style="height:min(290px,38vh);overflow:auto;margin:8px 0;border:1px solid #e2e8f0;border-radius:10px;"></div>
        <input id="dp-name" maxlength="60" autocomplete="off" placeholder="اسم صاحب الرقم (اختياري)" style="${X_INPUT}width:100%;margin-bottom:8px;display:none;" oninput="debtPickNamed()">
        <button type="button" id="dp-save" onclick="saveDebtPick()" style="${X_BTN}width:100%;padding:12px;font-size:1rem;background:#7c3aed;"></button>`, 520);
    const q = wrap.querySelector('#dp-q');
    if (who) q.value = who.name || who.phone;
    renderDebtPick();
    setTimeout(() => { q.focus(); q.select(); }, 30);
    syncDebts(); // إذا جهاز تاني زاد عليه شي، الرصيد بيتصلّح قدامك
}
function debtPickRows() {
    const raw = (document.getElementById('dp-q')?.value || '').trim(), q = xNormName(debtDigits(raw)), num = q.replace(/[\s\-()+]/g, '').replace(/^0+/, '');
    const isNum = /^[\d\s+\-()]+$/.test(q) && num.length > 0;
    const rows = refreshDebtCache().filter(d => (d.name || d.phone) && (q ? xNormName(debtDigits(d.name)).includes(q) || (isNum && String(d.phone || '').replace(/\D/g, '').includes(num)) : Number(d.balanceUSD) > 0.009))
        .sort((x, y) => (q ? xNormName(y.name).startsWith(q) - xNormName(x.name).startsWith(q) : 0) || String(y.lastAt || '').localeCompare(String(x.lastAt || ''))).slice(0, 40);
    const phone = isNum ? xCleanPhone(q) : '';
    if (phone ? xValidPhone(phone) && !rows.some(d => d.phone === phone || xDebtKey(d) === phone) : raw && !isNum && !rows.some(d => xNormName(d.name) === xNormName(raw)))
        rows.push(phone ? { key: phone, phone, name: '', isNew: true } : { key: xDebtKeyForName(raw), phone: '', name: raw.slice(0, 60), isNew: true });
    return rows;
}
function renderDebtPick() {
    const box = document.getElementById('dp-list'), p = debtPick;
    if (!box || !p) return;
    p.rows = debtPickRows();
    if (p.sel) { // الرصيد ممكن تغيّر من جهاز تاني
        const fresh = debtCache.find(d => xDebtKey(d) === xDebtKey(p.sel));
        if (fresh) p.sel = { ...fresh, name: fresh.name || p.sel.name };
        p.index = p.rows.findIndex(d => xDebtKey(d) === xDebtKey(p.sel));
    } else p.index = Math.min(p.index, p.rows.length - 1);
    box.innerHTML = p.rows.length ? p.rows.map((d, i) => {
        const on = p.sel && i === p.index, bal = Number(d.balanceUSD) || 0;
        return `<button type="button" tabindex="-1" onclick="chooseDebtPick(${i})" style="display:flex;width:100%;justify-content:space-between;align-items:center;gap:10px;border:0;border-bottom:1px solid #f1f5f9;padding:9px 12px;cursor:pointer;font-family:Cairo,sans-serif;font-size:.95rem;text-align:right;background:${on ? '#ddd6fe' : i === p.index ? '#f1f5f9' : '#fff'};">
            <span>${on ? '✔ ' : ''}${d.isNew ? '➕ زبون جديد: ' : ''}<b>${xEsc(xDebtLabel(d))}</b>${d.phone && d.name ? ` <small style="color:#64748b;" dir="ltr">${xEsc(d.phone)}</small>` : ''}</span>
            ${d.isNew ? '' : `<span style="font-weight:bold;color:${bal > 0.009 ? '#7c3aed' : '#16a34a'};">${bal > 0.009 ? 'عليه' : bal < -0.009 ? 'إلو' : 'ما عليه شي'}${Math.abs(bal) > 0.009 ? ` $${Math.abs(bal).toFixed(2)}` : ''}</span>`}
        </button>`;
    }).join('') : `<p style="text-align:center;color:#64748b;padding:18px;">${document.getElementById('dp-q').value.trim() ? 'كمّل الاسم أو الرقم' : 'اكتب اسم الزبون'}</p>`;
    box.children[p.index]?.scrollIntoView?.({ block: 'nearest' });
    const nm = document.getElementById('dp-name'), btn = document.getElementById('dp-save');
    nm.style.display = p.sel && p.sel.phone && (!p.sel.name || p.sel.typed) ? 'block' : 'none';
    btn.disabled = !p.sel;
    btn.style.opacity = p.sel ? 1 : 0.45;
    if (!p.sel) btn.textContent = 'اختار الزبون';
    else if (!p.sale) btn.textContent = `كمّل: ${xDebtLabel(p.sel)}`;
    else {
        const old = Number(p.sel.balanceUSD) || 0, { amt } = debtSaleAmounts();
        btn.innerHTML = `📒 سجّل على ${xEsc(xDebtLabel(p.sel))} واطبع (Enter)<br><small>كان $${old.toFixed(2)} ← بيصير <span dir="ltr">$${xRound2(old + amt).toFixed(2)}</span></small>`;
    }
}
function debtPickTyped() { debtPick.sel = null; debtPick.index = document.getElementById('dp-q').value.trim() ? 0 : -1; renderDebtPick(); }
function debtPickNamed() { debtPick.sel.name = document.getElementById('dp-name').value.trim(); debtPick.sel.typed = true; renderDebtPick(); }
function chooseDebtPick(i) {
    const d = debtPick.rows[i];
    if (!d) return;
    debtPick.sel = { ...d };
    if (!debtPick.sale && d.name) { saveDebtPick(); return; }
    renderDebtPick();
    document.getElementById(d.phone && !d.name ? 'dp-name' : 'dp-q').focus();
}
async function saveDebtPick() {
    const p = debtPick;
    if (!p || !p.sel) return;
    debtPick = null;
    document.getElementById('debtPickModal')?.remove();
    if (p.sale) await finishDebtSale(p.sel);
    else openDebtMove(p.sel, 'manual');
}
// كيبورد نوافذ الدين: بترجع true إذا المفتاح إلها، حتى ما توصل الكبسة لشاشة الدفع اللي وراها
function debtKeys(e) {
    const pick = document.getElementById('debtPickModal'), add = document.getElementById('addDebtModal');
    if (!pick && !add) return false;
    const k = e.key;
    if (pick && debtPick && e.timeStamp < debtPick.openedAt) { e.preventDefault(); return true; } // نفس الكبسة اللي فتحت النافذة ما بتأكّدها
    if (k === 'Escape') { (pick || add).remove(); if (pick) debtPick = null; document.getElementById(pick ? 'modalReceivedLBP' : 'debt-search')?.focus(); }
    else if (/^F([1-9]|1[0-2])$/.test(k)) { if (k === 'F5' || k === 'F12') return true; }
    else if (k === 'Enter' && !e.repeat) {
        if (add) { if (document.activeElement?.id === 'add-debt-amount') saveAddDebt(); else return true; }
        else if (debtPick.sel) saveDebtPick();
        else chooseDebtPick(debtPick.index);
    }
    else if (pick && (k === 'ArrowDown' || k === 'ArrowUp')) {
        const n = debtPick.rows.length;
        debtPick.sel = null;
        if (n) debtPick.index = k === 'ArrowDown' ? (debtPick.index + 1) % n : (debtPick.index <= 0 ? n : debtPick.index) - 1;
        renderDebtPick();
    }
    else if (k !== 'Enter') return true;
    e.preventDefault();
    e.stopPropagation();
    return true;
}

// من حاسبة الدفع: الزبون ما دفع (أو دفع جزء) → الباقي بيصير دين عليه
function payAsDebt() {
    if (!Array.isArray(cart) || !cart.length) { showToast('⚠️ السلة فارغة!', 'warning'); return; }
    const totals = getCurrentInvoiceTotals();
    if (addOnSale && addOnSale.unpaid) {
        // القديمة مسجّلة بالوردية كأنها مدفوعة، فما فينا نحط منها دين على فاتورة الزيادة: بيطلع الصندوق غلط
        const s = getCalcPaymentState(), left = s.hasInput ? s.shortUSD : s.dueUSD;
        if (left > totals.totalUSD + 0.009) {
            alert(`الباقي ($${left.toFixed(2)}) أكبر من الزيادة ($${totals.totalUSD.toFixed(2)}).\n\nشيل علامة "ما دفع القديمة" وسجّل الزيادة لحالها دين، وبعدها زيد القديمة ($${addOnSale.prevUSD.toFixed(2)}) من دفتر الديون: ➕ زيد دين.`);
            return;
        }
    }
    if (debtSaleAmounts().amt <= 0) { alert('المبلغ المدفوع بيغطّي الفاتورة — ما في دين.'); return; }
    // إذا الزبون معروف من الفاتورة (رقم أو جملة) بيطلع مختار، وبتضل كبسة وحدة
    const phone = xCleanPhone(debtDigits(document.getElementById('customer-phone')?.value) || (wholesaleCustomer && wholesaleCustomer.phone) || '');
    const name = (wholesaleCustomer && wholesaleCustomer.name) || '';
    const who = xValidPhone(phone) ? xFindDebt(phone) || { key: phone, phone, name, isNew: true }
        : name ? xFindDebtByName(name) || { key: xDebtKeyForName(name), phone: '', name, isNew: true } : null;
    openDebtPick(true, who && { ...who, name: who.name || name });
}
async function finishDebtSale(who) {
    if (!cart.length) return;
    const { st, amt, lbp } = debtSaleAmounts();
    if (amt <= 0) return;
    const key = xDebtKey(who), phone = who.phone || '', name = who.name || '';
    const now = xFindDebt(key), oldBal = Number(now && now.balanceUSD) || 0;
    window.pendingDebtSale = { key, phone, name, amountUSD: amt };
    lastPaymentMeta = {
        method: wholesaleCustomer ? 'Wholesale Debt' : 'Debt',
        receivedUSD: st.paidUSD, receivedCashUSD: st.usdIn, receivedLBP: st.lbpIn,
        changeUSD: 0, changeLBP: 0,
        debtUSD: amt, debtLBP: lbp, debtName: name, debtPhone: phone,
        debtOldBalanceUSD: oldBal, debtNewBalanceUSD: xRound2(oldBal + amt)
    };
    // فاتورة الدين بتنطبع دايماً (حتى لو فتحنا الشاشة من F9)
    pendingShortcutAction = 'F10';
    await confirmCalcAndProceed({ fromDebt: true });
}

// تفاصيل الدين على الإيصال المطبوع: شو دفع، شو باقي عليه، وحسابو الكلّي
function receiptExtraRows() {
    const m = (typeof lastPaymentMeta !== 'undefined') ? lastPaymentMeta : null;
    const toolsRows = typeof posToolsReceiptRows === 'function' ? posToolsReceiptRows() : '';
    if (!m || !(m.debtUSD > 0)) return toolsRows;
    return toolsRows + receiptDebtRows(m);
}
function receiptDebtRows(m) {
    const paid = [];
    if (m.receivedCashUSD > 0) paid.push(`$${Number(m.receivedCashUSD).toFixed(2)}`);
    if (m.receivedLBP > 0) paid.push(`${Number(m.receivedLBP).toLocaleString()} ل.ل`);
    const lbp = v => xLBP(v).toLocaleString();
    return `
        <div style="border:1px dashed #000;padding:4px 5px;margin:4px 0;">
            <div class="info-row" style="font-weight:bold;"><span>📒 فاتورة عالحساب</span> <span>${xEsc(m.debtName || '')} ${xEsc(m.debtPhone || '')}</span></div>
            <div class="info-row"><span>💵 دفع هلق:</span> <span>${paid.length ? paid.join(' + ') : '0'}</span></div>
            <div class="info-row" style="font-weight:bold;font-size:12px;"><span>⏳ الباقي عليه من هالفاتورة:</span> <span>${Number(m.debtLBP || xLBP(m.debtUSD)).toLocaleString()} ل.ل ($${Number(m.debtUSD).toFixed(2)})</span></div>
            ${m.debtOldBalanceUSD > 0 ? `<div class="info-row"><span>حساب قديم:</span> <span>${lbp(m.debtOldBalanceUSD)} ل.ل ($${Number(m.debtOldBalanceUSD).toFixed(2)})</span></div>` : ''}
            <div class="info-row" style="font-weight:bold;font-size:12px;"><span>🧾 مجموع الحساب:</span> <span>${lbp(m.debtNewBalanceUSD || m.debtUSD)} ل.ل ($${Number(m.debtNewBalanceUSD || m.debtUSD).toFixed(2)})</span></div>
        </div>`;
}

function openDebtBook() {
    const modal = xModal('debtBookModal', '📒 دفتر الديون', `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <input id="debt-search" placeholder="🔍 فتّش بالاسم أو الرقم..." style="${X_INPUT}flex:1;min-width:180px;" oninput="renderDebtBook()">
            <button type="button" onclick="addManualDebt()" style="${X_BTN}background:#7c3aed;">➕ دين يدوي / قديم</button>
            <button type="button" onclick="printDebtReport()" style="${X_BTN}background:#0f766e;">🖨️ تقرير الديون</button>
            <button type="button" onclick="loadDebtBook()" style="${X_BTN}background:#475569;">🔄 تحديث</button>
        </div>
        <div id="debt-summary" style="margin-bottom:8px;font-weight:bold;color:#334155;"></div>
        <div id="debt-list"></div>`, 860);
    setTimeout(() => modal.querySelector('#debt-search')?.focus(), 50);
    renderDebtBook();   // فوراً من الجهاز
    processDebtOps();
    syncDebts();        // والتغييرات من باقي الأجهزة بتوصل بالخلفية
}

async function loadDebtBook() {
    processDebtOps();
    const ok = await syncDebts(true);
    showToast(ok ? '✅ الدفتر محدّث' : '📴 ما وصلنا للسحابة، عم نعرض الدفتر المحفوظ عالجهاز', ok ? 'success' : 'warning');
}

function renderDebtBook() {
    const list = document.getElementById('debt-list');
    if (!list) return;
    refreshDebtCache();
    const q = (document.getElementById('debt-search')?.value || '').trim().toLowerCase();
    const rows = debtCache
        .filter(d => (Number(d.balanceUSD) || 0) > 0.009)
        .filter(d => !q || String(d.name || '').toLowerCase().includes(q) || String(d.phone || '').includes(q))
        .sort((a, b) => (Number(b.balanceUSD) || 0) - (Number(a.balanceUSD) || 0));
    const total = debtCache.reduce((s, d) => s + Math.max(0, Number(d.balanceUSD) || 0), 0);
    const sum = document.getElementById('debt-summary');
    if (sum) sum.innerHTML = `مجموع الديون: ${xMoney(total)} — ${debtCache.filter(d => d.balanceUSD > 0.009).length} زبون`
        + (debtCache.some(d => d.pending) ? '<br><small style="color:#b45309;">⏳ في حركات محفوظة عالجهاز، وبتنرفع لحالها</small>' : '');
    list.innerHTML = rows.length ? `
        <table class="report-table" style="width:100%;">
            <thead><tr><th>الزبون</th><th>الرقم</th><th>الدين</th><th>آخر حركة</th><th></th></tr></thead>
            <tbody>${rows.map(d => `
                <tr>
                    <td><b>${xEsc(xDebtLabel(d))}</b>${d.pending ? ' ⏳' : ''}</td>
                    <td style="direction:ltr;">${d.phone ? xEsc(d.phone) : '<span style="color:#94a3b8;">—</span>'}</td>
                    <td style="color:#7c3aed;font-weight:900;">${xMoney(d.balanceUSD)}</td>
                    <td>${xFmtDate(d.lastAt)}</td>
                    <td style="white-space:nowrap;">
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="openAddDebt(this.dataset.k)" style="${X_BTN}background:#7c3aed;">➕ زيد دين</button>
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="payDebt(this.dataset.k)" style="${X_BTN}background:#16a34a;">💰 تسديد</button>
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="showDebtHistory(this.dataset.k)" style="${X_BTN}background:#475569;">📜 التفاصيل</button>
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="openDebtBill(this.dataset.k)" style="${X_BTN}background:#0f766e;">🧾 فاتورة</button>
                        ${d.phone ? `<button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="remindDebt(this.dataset.k)" style="${X_BTN}background:#25D366;">📲</button>` : ''}
                    </td>
                </tr>`).join('')}</tbody>
        </table>` : '<p style="text-align:center;color:#64748b;padding:20px;">✓ ما في ديون مسجّلة</p>';
}

// تحويل المبلغ: رقم صغير = دولار، رقم كبير (≥ 1000) = ليرة
function xParseAmount(raw) {
    const n = parseFloat(String(raw || '').replace(/[,\s]/g, ''));
    if (!isFinite(n) || n <= 0) return null;
    return n >= 1000 ? { usd: xRound2(n / xRate()), lbp: n, isLBP: true } : { usd: xRound2(n), lbp: xLBP(n), isLBP: false };
}

function payDebt(key) { openDebtMove(xFindDebt(key), 'payment'); }

async function addManualDebt() { openDebtPick(false); }

// ➕ زيادة دين (مع تفاصيل شو أخد) أو 💰 تسديد: نفس النافذة
function openAddDebt(key) { openDebtMove(xFindDebt(key), 'manual'); }
function openDebtMove(who, type) {
    if (!who) return;
    const pay = type === 'payment';
    const wrap = xModal('addDebtModal', `${pay ? '💰 تسديد من' : '➕ زيادة دين على'} ${xEsc(xDebtLabel(who))}`, `
        <div style="font-weight:bold;margin-bottom:10px;">الدين هلق: <span id="add-debt-now" style="color:#7c3aed;"></span></div>
        <label for="add-debt-amount" style="font-weight:bold;font-size:.88rem;">${pay ? 'قديش دفع؟' : 'المبلغ'}</label>
        <div style="display:flex;gap:8px;margin:3px 0 10px;">
            <input id="add-debt-amount" type="text" inputmode="decimal" autocomplete="off" oninput="previewAddDebt()" style="${X_INPUT}flex:1;min-width:0;font-size:1.1rem;font-weight:bold;">
            <select id="add-debt-cur" onchange="previewAddDebt()" style="${X_INPUT}font-weight:bold;"><option value="lbp">ل.ل</option><option value="usd">$</option></select>
            ${pay ? `<button type="button" onclick="payAllDebt()" style="${X_BTN}background:#0f766e;">دفع كلو</button>` : ''}
        </div>
        ${pay ? `<div id="debt-pay-how" role="group" aria-label="كيف دفع؟" style="display:flex;gap:8px;margin-bottom:10px;">${Object.entries(DEBT_PAY).map(([k, t]) => `<button type="button" data-how="${k}" onclick="setDebtPayHow('${k}')">${t[0]}</button>`).join('')}</div>` : ''}
        ${pay ? '' : `<label for="add-debt-note" style="font-weight:bold;font-size:.88rem;">التفاصيل (شو أخد؟)</label>
        <textarea id="add-debt-note" rows="3" maxlength="200" placeholder="مثلاً: 2 خبز، 1 لبنة، دخان" style="${X_INPUT}width:100%;margin:3px 0 10px;resize:vertical;"></textarea>`}
        <div id="add-debt-preview" style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:9px 12px;font-weight:bold;margin-bottom:10px;">اكتب المبلغ</div>
        <div style="display:flex;gap:8px;">
            <button type="button" id="add-debt-save" onclick="saveAddDebt()" style="${X_BTN}background:${pay ? '#16a34a' : '#7c3aed'};flex:1;padding:11px;font-size:.95rem;">💾 ${pay ? 'قبضت، سجّل' : 'سجّل الدين'}</button>
            ${pay && who.phone ? `<button type="button" onclick="saveAddDebt(true)" style="${X_BTN}background:#25D366;padding:11px;">سجّل + واتساب</button>` : ''}
        </div>
        ${pay ? '' : '<p style="font-size:.78rem;color:#64748b;margin:8px 0 0;">💡 من هون بيتسجّل المبلغ بس، والكميات ما بتنقص من المخزون. إذا عم ياخد أغراض هلق، امسحها عالكاشير واكبس "عالدفتر": بتنزاد على نفس الحساب.</p>'}`, 460);
    wrap._who = who;
    wrap._type = type;
    if (pay) setDebtPayHow('cash'); else previewAddDebt();
    setTimeout(() => wrap.querySelector('#add-debt-amount')?.focus(), 50);
}
// 💵 كيف دفع الدين: الكاش بس بيدخل عالصندوق
const DEBT_PAY = { cash: ['💵 كاش', '#15803d', ''], wish: ['📱 Wish', '#6d28d9', 'Wish Money'], card: ['💳 بطاقة', '#0e7490', 'Card'] };
function setDebtPayHow(how) {
    const wrap = document.getElementById('addDebtModal');
    if (!wrap) return;
    wrap._how = how;
    wrap.querySelectorAll('[data-how]').forEach(b => {
        const on = b.dataset.how === how, c = DEBT_PAY[b.dataset.how][1];
        b.setAttribute('aria-pressed', on);
        b.style.cssText = `${X_BTN}flex:1;padding:9px;border:2px solid ${c};background:${on ? c : '#fff'};color:${on ? '#fff' : c};`;
    });
    previewAddDebt();
    document.getElementById('add-debt-amount').focus();
}
function debtMoveNow(wrap) { return Number(xFindDebt(xDebtKey(wrap._who))?.balanceUSD) || 0; }
function payAllDebt() {
    document.getElementById('add-debt-cur').value = 'lbp';
    document.getElementById('add-debt-amount').value = xLBP(debtMoveNow(document.getElementById('addDebtModal'))).toLocaleString('en-US');
    previewAddDebt();
    document.getElementById('add-debt-amount').focus();
}

function readAddDebt() {
    const t = String(document.getElementById('add-debt-amount')?.value || '')
        .replace(/[٠-٩]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/٫/g, '.').replace(/[٬،\s]/g, ',');
    const isLBP = document.getElementById('add-debt-cur')?.value === 'lbp';
    // الفاصلة للآلاف بس (500,000)، وبالليرة كمان النقطة (500.000)
    const s = /^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '') : isLBP && /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t;
    if (!/^\d+(\.\d+)?$/.test(s)) return null;
    const n = Number(s), usd = isLBP ? xRound2(n / xRate()) : xRound2(n);
    return usd > 0 ? { usd, lbp: isLBP ? n : 0 } : null;
}

// شو بيتسجّل من التسديد: ما منقبض أكتر من الدين، والباقي بيرجع للزبون
function debtPayment(a, bal) {
    const all = a.usd > bal - 0.009 || (a.lbp > 0 && Math.abs(a.lbp - xLBP(bal)) < 1);
    const over = a.lbp > 0 ? Math.max(0, a.lbp - xLBP(bal)) : xRound2(Math.max(0, a.usd - bal));
    return { usd: all ? xRound2(bal) : a.usd, lbp: a.lbp > 0 ? a.lbp - over : 0, overUSD: a.lbp > 0 ? xRound2(over / xRate()) : over,
        back: over > 0 ? (a.lbp > 0 ? `${over.toLocaleString()} ل.ل` : `$${over.toFixed(2)}`) : '' };
}
function previewAddDebt() {
    const box = document.getElementById('add-debt-preview'), wrap = document.getElementById('addDebtModal');
    if (!box || !wrap) return;
    const a = readAddDebt(), bal = debtMoveNow(wrap), left = v => `<span style="color:#7c3aed;">${xMoney(v)}</span>`;
    document.getElementById('add-debt-now').innerHTML = xMoney(bal);
    if (!a) { box.textContent = 'اكتب المبلغ'; return; }
    if (wrap._type === 'payment') {
        const p = debtPayment(a, bal), how = wrap._how || 'cash';
        if (how === 'card' && p.back) { box.innerHTML = '<span style="color:#be123c;">⚠️ أكتر من الدين. عالبطاقة منسحب المبلغ بالضبط، اكبس «دفع كلو»</span>'; return; }
        box.innerHTML = `بيتسجّل دفع ${DEBT_PAY[how][0]}: ${xMoney(p.usd)}${how === 'cash' ? '' : ' <small>(ما بيدخل عالصندوق)</small>'}<br>بيبقى عليه: ${left(xRound2(bal - p.usd))}${p.back ? `<br><span style="color:#be123c;">رجّعلو الباقي${how === 'wish' ? ' كاش' : ''}: ${p.back}</span>` : ''}`;
    } else box.innerHTML = `زيادة: ${xMoney(a.usd)}<br>بيصير عليه: ${left(bal + a.usd)}`;
}

let addDebtBusy = false;
async function saveAddDebt(whatsapp) {
    const wrap = document.getElementById('addDebtModal');
    if (!wrap || addDebtBusy) return;
    const who = wrap._who, pay = wrap._type === 'payment', a = readAddDebt();
    if (!a) { showToast('⚠️ اكتب المبلغ صح', 'warning'); document.getElementById('add-debt-amount').focus(); return; }
    if (!pay && a.usd > 1000 && !confirm(`المبلغ كبير: $${a.usd.toFixed(2)} (${xLBP(a.usd).toLocaleString()} ل.ل). متأكد؟`)) return;
    addDebtBusy = true;
    try {
        let left;
        if (pay) {
            const bal = debtMoveNow(wrap), p = debtPayment(a, bal);
            if (!(p.usd > 0)) { showToast('ما عليه دين', 'warning'); return; }
            const how = wrap._how || 'cash', method = DEBT_PAY[how][2], changeUSD = how === 'wish' ? p.overUSD : 0;
            if (how === 'card' && p.back) { showToast('⚠️ المبلغ أكتر من الدين. عالبطاقة منسحب المبلغ بالضبط', 'warning'); return; }
            const op = addDebtOp(who, 'payment', -p.usd, { lbp: p.lbp, method, changeUSD });
            if (!op) return;
            recordShiftSale({ kind: 'debt_payment', employee: op.employee, phone: op.phone, debtName: op.name, amountUSD: p.usd, method: method || 'Cash', ...(changeUSD > 0 ? { wishChangeUSD: changeUSD } : {}), date: op.at });
            left = xRound2(bal - p.usd);
            showToast(`✅ انسجّل التسديد ${how === 'cash' ? '' : DEBT_PAY[how][0] + ' '}$${p.usd.toFixed(2)} — باقي عليه $${left.toFixed(2)}${p.back ? ` — رجّعلو ${p.back}` : ''}`, 'success');
            if (whatsapp === true && who.phone) window.open(xWhatsAppUrl(who.phone, `مرحبا ${who.name || ''} 👋\nوصلنا منك $${p.usd.toFixed(2)} — شكراً 🙏\nالباقي على حسابك عند Stop & Shop: $${left.toFixed(2)} (${xLBP(left).toLocaleString()} ل.ل)`), '_blank');
        } else {
            const note = document.getElementById('add-debt-note').value.trim().replace(/\s*\n\s*/g, '، ').slice(0, 200);
            if (!(await verifyReportsArchivePin()) || !wrap.isConnected) return;
            if (!addDebtOp(who, 'manual', a.usd, { lbp: a.lbp, note })) return;
            showToast(`📒 انزاد $${a.usd.toFixed(2)} على ${xDebtLabel(who)} — صار عليه $${debtMoveNow(wrap).toFixed(2)}`, 'success');
        }
        wrap.remove();
        renderDebtBook();
        if (document.getElementById('debtHistoryModal')) showDebtHistory(xDebtKey(who));
        else document.getElementById('debt-search')?.focus();
    } finally { addDebtBusy = false; }
}

// تفاصيل الحركة: شو أخد بالفاتورة، أو الملاحظة المكتوبة
function debtEntryDetails(e, sales) {
    const inv = e.type === 'sale' && sales.get(e.invoice);
    const items = inv && (inv.items || []).length ? inv.items.map(it => `${it.name || 'صنف'} × ${qtyText(it)}`).join('، ') : (e.note || '');
    return [items && `<b>${xEsc(items)}</b>`, e.lbp > 0 && `${Number(e.lbp).toLocaleString()} ل.ل`,
        e.type === 'sale' && Number(e.totalUSD) > Number(e.amountUSD) + 0.009 && `الفاتورة $${Number(e.totalUSD).toFixed(2)}، دفع منها $${(e.totalUSD - e.amountUSD).toFixed(2)}`,
        [e.invoice && '#' + xEsc(e.invoice), e.employee && xEsc(e.employee), e.pending && '⏳ بعد ما انرفعت'].filter(Boolean).join(' — ')].filter(Boolean).join('<br>');
}

async function showDebtHistory(key) {
    const d = xFindDebt(key);
    if (!d) return;
    const label = { sale: '🧾 فاتورة', payment: '💰 تسديد', manual: '✍️ يدوي', refund: '↩️ مرتجع' };
    const entries = (d.entries || []).slice().reverse();
    // أصناف الفواتير من أرشيف هالجهاز (بلا قراءات Firebase)
    const saleDates = entries.filter(e => e.type === 'sale' && e.at).map(e => new Date(e.at)).filter(t => !isNaN(t));
    const sales = new Map(saleDates.length ? (await InvoiceStore.list(new Date(Math.min(...saleDates) - 1000), null, 50000)).map(s => [s.invoiceNumber, s]) : []);
    xModal('debtHistoryModal', `📜 حساب ${xEsc(xDebtLabel(d))}`, `
        <div style="margin-bottom:8px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;gap:8px;"><span>الرصيد الحالي: <span style="color:#7c3aed;">${xMoney(d.balanceUSD)}</span></span>
            <button type="button" data-k="${xEsc(key)}" onclick="openDebtBill(this.dataset.k)" style="${X_BTN}background:#0f766e;margin-inline-start:auto;">🧾 فاتورة بالغير مدفوع</button>
            <button type="button" data-k="${xEsc(key)}" onclick="openAddDebt(this.dataset.k)" style="${X_BTN}background:#7c3aed;">➕ زيد دين</button></div>
        <table class="report-table" style="width:100%;">
            <thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>تفاصيل</th></tr></thead>
            <tbody>${entries.length ? entries.map(e => `
                <tr>
                    <td>${xFmtDate(e.at)}</td>
                    <td>${label[e.type] || xEsc(e.type)}${e.type === 'payment' && payKind(e.method) ? ` (${payKind(e.method)})` : ''}</td>
                    <td style="font-weight:bold;color:${(Number(e.amountUSD) || 0) < 0 ? '#16a34a' : '#7c3aed'};">${(Number(e.amountUSD) || 0) < 0 ? '-' : '+'}$${Math.abs(Number(e.amountUSD) || 0).toFixed(2)}</td>
                    <td style="font-size:.8rem;">${debtEntryDetails(e, sales)}</td>
                </tr>`).join('') : '<tr><td colspan="4" style="text-align:center;">ما في حركات</td></tr>'}</tbody>
        </table>
        <p style="font-size:.78rem;color:#64748b;">آخر 80 حركة بس بتنعرض.</p>`, 760);
}

// 🧾 شو بعدو مش مدفوع؟ المرتجع بينقص من فاتورتو، والتسديد بيسكّر الأقدم أول. المجموع دايماً = الرصيد
function unpaidBills(d) {
    let rest = xRound2(d.balanceUSD);
    const moves = (d.entries || []).map(e => ({ e, amt: Number(e.amountUSD) || 0 })).sort((a, b) => (Date.parse(a.e.at) || 0) - (Date.parse(b.e.at) || 0));
    const bills = moves.filter(x => x.amt > 0).map(x => ({ e: x.e, left: x.amt, back: 0 }));
    moves.filter(x => x.amt < 0 && x.e.type === 'refund' && x.e.invoice).forEach(x => {
        const b = bills.find(b => b.e.type === 'sale' && b.e.invoice === x.e.invoice);
        if (b) { const cut = Math.min(b.left, -x.amt); b.back = xRound2(b.back + cut); b.left = xRound2(b.left - cut); }
    });
    for (let i = bills.length - 1; i >= 0; i--) { bills[i].left = xRound2(Math.max(0, Math.min(bills[i].left, rest))); rest = xRound2(rest - bills[i].left); }
    return { bills: bills.filter(b => b.left > 0), old: Math.max(0, rest) };
}
// أصناف الفواتير: من أرشيف هالجهاز، والناقص (انباع عجهاز تاني) من السحابة
async function debtInvoices(bills) {
    const want = bills.filter(b => b.e.type === 'sale' && b.e.invoice), dates = want.map(b => Date.parse(b.e.at)).filter(Boolean);
    const map = new Map(dates.length ? (await InvoiceStore.list(new Date(Math.min(...dates) - 60000), null, 50000)).map(s => [s.invoiceNumber, s]) : []);
    const miss = want.map(b => String(b.e.invoice)).filter(n => !(map.get(n)?.items || []).length).slice(-40);
    if (miss.length && debtOnline()) await Promise.all(miss.map(async n => {
        try {
            const doc = await debtWithin(db.collection('sales').doc(n).get({ source: 'server' }), 6000), s = doc.exists ? InvoiceStore.fromCloud(doc) : null;
            if (s && (s.items || []).length) { map.set(n, s); InvoiceStore.put([s]); }
        } catch (e) { console.warn('debt invoice', n, e); }
    }));
    return map;
}
let debtBill = null; // { s, pages }
async function openDebtBill(key) {
    const d = xFindDebt(key);
    if (!d || !(d.balanceUSD > 0.009)) { showToast('✓ ما عليه شي', 'success'); return; }
    const modal = xModal('debtBillModal', `🧾 فاتورة بالغير مدفوع — ${xEsc(xDebtLabel(d))}`, '<p style="text-align:center;font-weight:800;">⏳ عم جهّز الفاتورة...</p>', 760);
    const { bills, old } = unpaidBills(d), sales = await debtInvoices(bills);
    const usd = v => `\u2066$${v.toFixed(2)}\u2069`, day = at => { const t = new Date(at); return isNaN(t) ? '' : `\u2066${t.toLocaleDateString('en-GB')}\u2069`; };
    const items = [];
    let blank = 0;
    if (old > 0) items.push({ band: 'رصيد سابق', side: usd(old), end: true });
    bills.forEach(b => {
        const e = b.e, s = e.type === 'sale' ? sales.get(e.invoice) : null, list = (s && s.items) || [];
        const total = e.type === 'sale' ? Number(s && s.totalUSD) || Number(e.totalUSD) || Number(e.amountUSD) : Number(e.amountUSD);
        const paid = xRound2(total - b.back - b.left);
        items.push({ band: e.type === 'sale' ? `فاتورة \u2066#${e.invoice}\u2069` : 'دين مسجّل', side: day(e.at) });
        list.forEach((it, i) => items.push({ ...it, no: i + 1 }));
        const off = s ? discountOf(s) : null;
        if (!list.length) {
            if (e.type === 'sale' && !e.note) blank++;
            items.push({ name: e.note || (e.type === 'sale' ? 'مشتريات' : 'دين سابق'), price: total, qty: 1, no: 1 });
        }
        items.push({ band: [`المجموع ${usd(total)}`, off && `بعد خصم ${usd(off.disc)}`, b.back > 0 && `مرتجع ${usd(b.back)}`, paid > 0.009 && `مدفوع ${usd(paid)}`].filter(Boolean).join(' · '), side: `الباقي ${usd(b.left)}`, end: true });
    });
    const s = { bills: true, items, date: new Date().toISOString(), invoiceNumber: localDateKey(new Date()), wholesaleName: d.name || '', customerPhone: d.phone || '', totalUSD: xRound2(d.balanceUSD), totalLBP: xLBP(d.balanceUSD), paymentMeta: {} };
    let pages;
    try { pages = (await invoicePdfPages(s)).map(cv => { const u = cv.toDataURL('image/jpeg', 0.9); cv.width = cv.height = 0; return u; }); }
    catch (e) { console.error('debt bill', e); if (modal.isConnected) modal.querySelector('[data-x-body]').innerHTML = '<p style="text-align:center;font-weight:800;color:#be123c;">⚠️ ما قدرت جهّز الفاتورة، جرّب مرة تانية</p>'; return; }
    if (!modal.isConnected) return;
    debtBill = { s, pages };
    modal.querySelector('[data-x-body]').innerHTML = `
        <div style="display:flex;gap:8px;">
            <button type="button" onclick="openInvoiceWhatsApp(debtBill.s)" style="${X_BTN}background:#15803d;flex:1;padding:11px;font-size:1rem;">📲 PDF عالواتساب</button>
            <button type="button" onclick="printDebtBill()" style="${X_BTN}background:#0f766e;flex:1;padding:11px;font-size:1rem;">🖨️ طباعة A4</button>
        </div>
        <div id="inv-wa"></div>
        ${blank ? `<p style="margin:8px 0 0;font-weight:800;color:#b45309;">⚠️ ${blank} فاتورة أصنافها مش محفوظة عهالجهاز، وطلع مجموعها بس</p>` : ''}
        ${pages.map(u => `<img src="${u}" alt="" style="display:block;box-sizing:border-box;width:100%;margin-top:10px;border:1px solid #cbd5e1;border-radius:8px;">`).join('')}`;
}
function printDebtBill() {
    if (!debtBill) return;
    xPrintWindow('فاتورة غير مدفوعة', `@page{size:A4;margin:0}body{margin:0}img{display:block;width:210mm;height:296.5mm;margin:0 auto;break-after:page}img:last-child{break-after:auto}`,
        debtBill.pages.map(u => `<img src="${u}" alt="">`).join(''));
}
function xPrintWindow(title, css, body) {
    const win = window.open('', '_blank', 'width=900,height=900');
    if (!win) { alert('المتصفح منع النافذة — اسمح بالنوافذ المنبثقة'); return; }
    win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${xEsc(title)}</title><style>*{box-sizing:border-box}body{font-family:Cairo,Tahoma,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
        .bar{text-align:center;padding:12px;background:#f1f5f9}.bar button{font:900 17px Cairo,Tahoma;padding:10px 26px;border:0;border-radius:10px;background:#0f766e;color:#fff;cursor:pointer}.bar p{margin:6px 0 0;font-size:13px}@media print{.bar{display:none}}${css}</style></head><body>
        <div class="bar"><button onclick="window.print()">🖨️ اطبع أو احفظ PDF</button><p>اختار طابعة A4. إذا طلعت عطابعة الإيصالات لحالها، اكبس Ctrl + Shift + P واختار الطابعة.</p></div>${body}</body></html>`);
    win.document.close();
}
// 🖨️ كل الزباين اللي عليهم، بورقة وحدة
function printDebtReport() {
    const rows = refreshDebtCache().filter(d => d.balanceUSD > 0.009).sort((a, b) => b.balanceUSD - a.balanceUSD);
    if (!rows.length) { showToast('✓ ما في ديون مسجّلة', 'success'); return; }
    const total = xRound2(rows.reduce((n, d) => n + Number(d.balanceUSD), 0)), day = t => { const x = new Date(t); return t && !isNaN(x) ? x.toLocaleDateString('en-GB') : '—'; };
    const lastPaid = d => (d.entries || []).filter(e => e.type === 'payment').map(e => e.at).sort().pop();
    xPrintWindow('تقرير الديون', `@page{size:A4;margin:12mm}body{margin:0 auto;max-width:186mm;font-size:11pt}h1{font-size:19pt;display:flex;justify-content:space-between;margin:4mm 0}h1 small{font-size:11pt}table{width:100%;border-collapse:collapse}th{background:#0f766e;color:#fff;padding:2mm}td{border-bottom:1px solid #cbd5e1;padding:1.8mm 2mm;text-align:center;white-space:nowrap}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f1f5f9}td.n{text-align:right;white-space:normal;font-weight:700;overflow-wrap:anywhere}.t{display:flex;justify-content:space-between;background:#0f766e;color:#fff;font-size:15pt;font-weight:900;padding:3mm;margin-top:4mm;border-radius:2mm;break-inside:avoid}`,
        `<h1><span>📒 تقرير الديون — STOP &amp; SHOP</span><small><bdi>${day(Date.now())}</bdi></small></h1>
        <table><thead><tr><th>#</th><th>الزبون</th><th>الرقم</th><th>الدين $</th><th>الدين ل.ل</th><th>آخر حركة</th><th>آخر تسديد</th></tr></thead><tbody>${rows.map((d, i) =>
            `<tr><td>${i + 1}</td><td class="n">${xEsc(xDebtLabel(d))}</td><td><bdi>${xEsc(d.phone || '—')}</bdi></td><td><b><bdi>$${Number(d.balanceUSD).toFixed(2)}</bdi></b></td><td><bdi>${xLBP(d.balanceUSD).toLocaleString('en-US')}</bdi></td><td>${day(d.lastAt)}</td><td>${day(lastPaid(d))}</td></tr>`).join('')}</tbody></table>
        <div class="t"><span>المجموع: ${rows.length} زبون</span><span><bdi>$${total.toFixed(2)}</bdi> · <bdi>${xLBP(total).toLocaleString('en-US')}</bdi> ل.ل</span></div>`);
}

function remindDebt(key) {
    const d = debtCache.find(x => xDebtKey(x) === key);
    if (!d || !d.phone) return;
    const phone = d.phone;
    window.open(xWhatsAppUrl(phone, `مرحبا ${d.name || ''} 👋\nتذكير لطيف من Stop & Shop 🛒\nالرصيد على حسابك: $${(Number(d.balanceUSD) || 0).toFixed(2)} (${xLBP(d.balanceUSD).toLocaleString()} ل.ل)\nشكراً إلك 🙏`), '_blank');
}

// ============================================================
// 🎁 العروض والتخفيضات
// ============================================================
let posOffers = (() => { try { return JSON.parse(localStorage.getItem('stopshop_pos_offers_v1') || '[]'); } catch (e) { return []; } })();
let offersUnsub = null;

function startOffersListener() {
    if (offersUnsub || typeof db === 'undefined') return;
    offersUnsub = db.collection('settings').doc('pos_offers').onSnapshot(doc => {
        posOffers = doc.exists && Array.isArray(doc.data().list) ? doc.data().list : [];
        try { localStorage.setItem('stopshop_pos_offers_v1', JSON.stringify(posOffers)); } catch (e) {}
        if (Array.isArray(cart) && cart.length) {
            // إعادة رسم بلا ما نكتب السلة عالسحابة
            const prev = isApplyingRemoteCart;
            isApplyingRemoteCart = true;
            try { renderCart(false); } finally { isApplyingRemoteCart = prev; }
        }
        if (document.getElementById('offersModal')) renderOffersList();
    }, err => console.warn('offers listener', err));
}

function offerIsActive(o) {
    if (!o || o.active === false) return false;
    const today = xToday();
    if (o.startsAt && today < o.startsAt) return false;
    if (o.endsAt && today > o.endsAt) return false;
    return true;
}

function findOfferFor(item) {
    if (!item || item.isManual || item.noOffer) return null;
    const id = String(item.id || item.productId || '');
    const bc = (typeof normalizeBarcodeValue === 'function') ? normalizeBarcodeValue(item.barcode || '') : String(item.barcode || '');
    return posOffers.find(o => offerIsActive(o) && (
        (o.productId && String(o.productId) === id) ||
        (o.barcode && bc && ((typeof normalizeBarcodeValue === 'function') ? normalizeBarcodeValue(o.barcode) : o.barcode) === bc)
    )) || null;
}

function offerLabel(o) {
    if (o.type === 'percent') return `خصم ${o.percent}%`;
    return `${o.qty} بـ $${Number(o.priceUSD).toFixed(2)}`;
}

function computeOfferDiscount(cartItems) {
    const out = { total: 0, lines: [] };
    if (!Array.isArray(cartItems) || !posOffers.length) return out;
    // نجمع نفس الصنف إذا كان بأكتر من سطر
    const groups = new Map();
    cartItems.forEach(it => {
        const o = findOfferFor(it);
        if (!o) return;
        const g = groups.get(o.id) || { o, qty: 0, price: Number(it.price) || 0, name: it.name };
        g.qty += Number(it.qty) || 0;
        groups.set(o.id, g);
    });
    groups.forEach(({ o, qty, price, name }) => {
        let d = 0;
        if (o.type === 'percent') {
            d = price * qty * Math.min(100, Math.max(0, Number(o.percent) || 0)) / 100;
        } else {
            const n = Math.max(2, parseInt(o.qty, 10) || 0);
            const sets = Math.floor(qty / n);
            d = sets * Math.max(0, n * price - (Number(o.priceUSD) || 0));
        }
        d = xRound2(d);
        if (d > 0) { out.total += d; out.lines.push({ name, label: offerLabel(o), amount: d }); }
    });
    out.total = xRound2(out.total);
    return out;
}

function offerBadgeFor(item) {
    const o = findOfferFor(item);
    if (!o) return '';
    let hint = '';
    if (o.type !== 'percent') {
        const n = Math.max(2, parseInt(o.qty, 10) || 0);
        const q = Number(item.qty) || 0;
        const rem = q % n;
        if (rem) hint = ` — زيد ${n - rem} وبيطبّق`;
    }
    return ` <span style="background:#ffedd5;color:#c2410c;border-radius:999px;padding:0 8px;font-size:.72rem;font-weight:800;">🎁 ${xEsc(offerLabel(o))}${hint}</span>`;
}

let offerPickedProduct = null;

async function openOffersModal() {
    if (!(await verifyReportsArchivePin())) return;
    offerPickedProduct = null;
    const today = xToday();
    xModal('offersModal', '🎁 العروض والتخفيضات', `
        <div style="border:1px solid #fed7aa;background:#fff7ed;border-radius:10px;padding:10px;margin-bottom:12px;">
            <b>➕ عرض جديد</b>
            <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;">
                <input id="offer-search" placeholder="امسح الباركود أو اكتب اسم الصنف + Enter" style="${X_INPUT}flex:1;min-width:220px;" onkeydown="if(event.key==='Enter'){event.preventDefault();searchOfferProduct();}">
                <button type="button" onclick="searchOfferProduct()" style="${X_BTN}background:#475569;">🔍</button>
            </div>
            <div id="offer-results" style="margin-top:6px;"></div>
            <div id="offer-picked" style="margin:6px 0;font-weight:bold;color:#9a3412;"></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <select id="offer-type" style="${X_INPUT}" onchange="toggleOfferTypeFields()">
                    <option value="bundle">كمية بسعر (مثلاً 3 بـ $2)</option>
                    <option value="percent">خصم % على الصنف</option>
                </select>
                <span id="offer-bundle-fields">
                    <input id="offer-qty" type="number" min="2" value="2" style="${X_INPUT}width:70px;" title="الكمية"> بـ
                    <input id="offer-price" type="number" min="0" step="0.01" placeholder="$" style="${X_INPUT}width:90px;" title="السعر بالدولار">
                </span>
                <span id="offer-percent-fields" style="display:none;">
                    <input id="offer-percent" type="number" min="1" max="90" value="10" style="${X_INPUT}width:70px;"> %
                </span>
                <label style="font-size:.85rem;">من <input id="offer-start" type="date" value="${today}" style="${X_INPUT}"></label>
                <label style="font-size:.85rem;">لـ <input id="offer-end" type="date" style="${X_INPUT}"></label>
                <button type="button" onclick="saveNewOffer()" style="${X_BTN}background:#ea580c;">💾 احفظ العرض</button>
            </div>
            <small style="color:#9a3412;">العروض بتنطبق لحالها بالكاشير (مش على الجملة). تاريخ "لـ" فاضي = بلا نهاية.</small>
        </div>
        <div id="offers-list"></div>`, 820);
    setTimeout(() => document.getElementById('offer-search')?.focus(), 50);
    renderOffersList();
}

function toggleOfferTypeFields() {
    const t = document.getElementById('offer-type')?.value;
    document.getElementById('offer-bundle-fields').style.display = t === 'percent' ? 'none' : '';
    document.getElementById('offer-percent-fields').style.display = t === 'percent' ? '' : 'none';
}

function xSearchProducts(q, limit = 8) {
    q = String(q || '').trim();
    if (!q) return [];
    const exact = (typeof findMatchingProduct === 'function') ? findMatchingProduct(q) : null;
    if (exact) return [exact];
    const ql = q.toLowerCase();
    return (products || []).filter(p => p.active !== false && String(p.name || '').toLowerCase().includes(ql)).slice(0, limit);
}

function searchOfferProduct() {
    const res = xSearchProducts(document.getElementById('offer-search')?.value);
    const box = document.getElementById('offer-results');
    if (!box) return;
    if (res.length === 1) { pickOfferProduct(res[0].id); box.innerHTML = ''; return; }
    box.innerHTML = res.length ? res.map(p => `<button type="button" onclick="pickOfferProduct('${xEsc(p.id)}')" style="${X_BTN}background:#fff;color:#334155;border:1px solid #cbd5e1;margin:2px;">${xEsc(p.name)} — $${Number(p.price || 0).toFixed(2)}</button>`).join('') : '<small>ما لقيت صنف</small>';
}

function pickOfferProduct(id) {
    const p = (products || []).find(x => String(x.id) === String(id));
    if (!p) return;
    offerPickedProduct = p;
    document.getElementById('offer-results').innerHTML = '';
    document.getElementById('offer-picked').innerHTML = `✓ ${xEsc(p.name)} — السعر العادي $${Number(p.price || 0).toFixed(2)}`;
    document.getElementById('offer-price')?.focus();
}

async function saveOffersList(list) {
    await db.collection('settings').doc('pos_offers').set({ list, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
}

async function saveNewOffer() {
    const p = offerPickedProduct;
    if (!p) { alert('اختار الصنف أول'); return; }
    const type = document.getElementById('offer-type').value;
    const o = {
        id: 'of_' + Date.now().toString(36),
        productId: String(p.id || ''), barcode: String(p.barcode || ''), name: String(p.name || '').slice(0, 120),
        type, startsAt: document.getElementById('offer-start').value || '', endsAt: document.getElementById('offer-end').value || '',
        active: true, createdBy: currentEmployee, createdAt: new Date().toISOString()
    };
    if (type === 'percent') {
        o.percent = Math.round(parseFloat(document.getElementById('offer-percent').value) || 0);
        if (o.percent < 1 || o.percent > 90) { alert('النسبة لازم تكون بين 1 و 90'); return; }
    } else {
        o.qty = parseInt(document.getElementById('offer-qty').value, 10) || 0;
        o.priceUSD = xRound2(parseFloat(document.getElementById('offer-price').value) || 0);
        if (o.qty < 2 || o.priceUSD <= 0) { alert('اكتب الكمية (2 أو أكتر) والسعر'); return; }
        if (o.priceUSD >= o.qty * (Number(p.price) || 0)) { alert(`سعر العرض لازم يكون أقل من ${o.qty} × $${Number(p.price || 0).toFixed(2)}`); return; }
    }
    if (o.endsAt && o.startsAt && o.endsAt < o.startsAt) { alert('تاريخ النهاية قبل البداية'); return; }
    // عرض واحد شغّال لكل صنف
    const list = posOffers.filter(x => !(String(x.productId) === o.productId && offerIsActive(x)));
    list.push(o);
    try {
        await saveOffersList(list.slice(-300));
        showToast(`🎁 انحفظ العرض: ${o.name} (${offerLabel(o)})`, 'success');
        offerPickedProduct = null;
        document.getElementById('offer-picked').innerHTML = '';
        document.getElementById('offer-search').value = '';
        document.getElementById('offer-search').focus();
    } catch (e) {
        showToast('⚠️ ما انحفظ العرض: ' + (e.message || e), 'error');
    }
}

async function toggleOffer(id, on) {
    const list = posOffers.map(o => o.id === id ? { ...o, active: on } : o);
    try { await saveOffersList(list); } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

async function deleteOffer(id) {
    if (!confirm('حذف العرض؟')) return;
    try { await saveOffersList(posOffers.filter(o => o.id !== id)); } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

function renderOffersList() {
    const box = document.getElementById('offers-list');
    if (!box) return;
    const sorted = posOffers.slice().sort((a, b) => (offerIsActive(b) - offerIsActive(a)) || String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    box.innerHTML = sorted.length ? `<table class="report-table" style="width:100%;">
        <thead><tr><th>الصنف</th><th>العرض</th><th>المدة</th><th>الحالة</th><th></th></tr></thead>
        <tbody>${sorted.map(o => {
            const on = offerIsActive(o);
            const expired = o.endsAt && xToday() > o.endsAt;
            return `<tr style="${on ? '' : 'opacity:.55;'}">
                <td><b>${xEsc(o.name)}</b></td>
                <td style="color:#c2410c;font-weight:bold;">${xEsc(offerLabel(o))}</td>
                <td style="font-size:.8rem;">${xEsc(o.startsAt || '...')} ← ${xEsc(o.endsAt || 'بلا نهاية')}</td>
                <td>${on ? '🟢 شغّال' : expired ? '⏰ خلص' : '⏸️ موقّف'}</td>
                <td style="white-space:nowrap;">
                    ${expired ? '' : `<button type="button" onclick="toggleOffer('${xEsc(o.id)}', ${o.active === false})" style="${X_BTN}background:#475569;">${o.active === false ? '▶️' : '⏸️'}</button>`}
                    <button type="button" onclick="deleteOffer('${xEsc(o.id)}')" style="${X_BTN}background:#dc2626;">🗑️</button>
                </td></tr>`;
        }).join('')}</tbody></table>` : '<p style="text-align:center;color:#64748b;">ما في عروض بعد</p>';
}

// ============================================================
// 💹 تقرير الأرباح (تبويب جوّا مركز التقارير)
// ============================================================
function renderProfitReport(area, sales) {
    const byId = new Map(), byBc = new Map();
    (products || []).forEach(p => {
        byId.set(String(p.id), p);
        if (p.barcode) byBc.set(String(p.barcode), p);
    });
    let revenue = 0, cost = 0, noCostRevenue = 0, invoices = 0;
    const itemMap = new Map(), missing = new Map();

    sales.forEach(s => {
        const items = Array.isArray(s.items) ? s.items : [];
        const total = Number(s.totalUSD) || 0;
        if (!items.length || !total) return;
        const isRet = s.isRefund || total < 0;
        const sign = isRet ? -1 : 1;
        const gross = items.reduce((a, it) => a + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
        const ratio = gross > 0 ? Math.min(1, Math.abs(total) / gross) : 1;
        if (!isRet) invoices++;
        items.forEach(it => {
            const q = Number(it.qty) || 1;
            const rev = (Number(it.price) || 0) * q * ratio * sign;
            const p = byId.get(String(it.productId || it.id || '')) || byBc.get(String(it.barcode || ''));
            const unitCost = Number(it.cost) || Number(p && p.cost) || 0;
            const key = String(it.productId || it.barcode || it.name || '?');
            const nm = it.name || (p && p.name) || key;
            if (unitCost <= 0) {
                noCostRevenue += rev;
                const m = missing.get(key) || { name: nm, qty: 0, rev: 0 };
                m.qty += q * sign; m.rev += rev;
                missing.set(key, m);
                return;
            }
            const c = unitCost * q * sign;
            revenue += rev; cost += c;
            const r = itemMap.get(key) || { name: nm, qty: 0, rev: 0, cost: 0 };
            r.qty += q * sign; r.rev += rev; r.cost += c;
            itemMap.set(key, r);
        });
    });

    const profit = revenue - cost;
    const margin = revenue > 0 ? (profit / revenue) * 100 : 0;
    const rows = [...itemMap.values()].map(r => ({ ...r, profit: r.rev - r.cost })).sort((a, b) => b.profit - a.profit);
    const missList = [...missing.values()].filter(m => m.rev > 0.01).sort((a, b) => b.rev - a.rev).slice(0, 15);

    lastExportableReport = {
        filename: 'profit_report.csv',
        headers: ['الصنف', 'الكمية', 'المبيع ($)', 'الكلفة ($)', 'الربح ($)', 'هامش %'],
        rows: rows.map(r => [r.name, r.qty, r.rev.toFixed(2), r.cost.toFixed(2), r.profit.toFixed(2), r.rev > 0 ? (r.profit / r.rev * 100).toFixed(1) : '0'])
    };

    area.innerHTML = `
        <div class="report-kpi-grid">
            <div class="report-kpi-card"><small>المبيع (الأصناف اللي إلها كلفة)</small><strong>$${revenue.toFixed(2)}</strong></div>
            <div class="report-kpi-card"><small>الكلفة</small><strong style="color:#be123c;">$${cost.toFixed(2)}</strong></div>
            <div class="report-kpi-card"><small>💹 الربح الإجمالي</small><strong style="color:#0f766e;">$${profit.toFixed(2)}</strong></div>
            <div class="report-kpi-card"><small>هامش الربح</small><strong>${margin.toFixed(1)}%</strong></div>
            <div class="report-kpi-card"><small>عدد الفواتير</small><strong>${invoices}</strong></div>
        </div>
        ${noCostRevenue > 0.01 ? `<div style="background:#fef3c7;border:1px solid #fcd34d;border-radius:8px;padding:8px 10px;margin:8px 0;font-size:.88rem;">
            ⚠️ في مبيع بـ <b>$${noCostRevenue.toFixed(2)}</b> لأصناف ما إلها سعر كلفة — ما انحسبت بالربح.
            عبّي "سعر الشراء" لهالأصناف بلوحة الإدارة (أو بفاتورة المورّد) ليصير التقرير أدق:
            <div style="margin-top:4px;">${missList.map(m => `<span style="display:inline-block;background:#fff;border:1px solid #fde68a;border-radius:6px;padding:1px 6px;margin:2px;">${xEsc(m.name)} ($${m.rev.toFixed(2)})</span>`).join('')}</div>
        </div>` : ''}
        <table class="report-table">
            <thead><tr><th>#</th><th>الصنف</th><th>الكمية</th><th>المبيع</th><th>الكلفة</th><th>الربح</th><th>الهامش</th></tr></thead>
            <tbody>${rows.length ? rows.slice(0, 60).map((r, i) => `
                <tr><td>${i + 1}</td><td><b>${xEsc(r.name)}</b></td><td>${r.qty}</td><td>$${r.rev.toFixed(2)}</td><td>$${r.cost.toFixed(2)}</td>
                <td style="font-weight:bold;color:${r.profit >= 0 ? '#0f766e' : '#be123c'};">$${r.profit.toFixed(2)}</td>
                <td>${r.rev > 0 ? (r.profit / r.rev * 100).toFixed(1) : '0'}%</td></tr>`).join('')
                : '<tr><td colspan="7" style="text-align:center;">ما في مبيعات لأصناف إلها سعر كلفة بهالفترة</td></tr>'}</tbody>
        </table>
        <p style="font-size:.78rem;color:#64748b;">💡 محسوب من آخر ${reportSalesCache.length} فاتورة محمّلة، والخصومات والعروض منحسوبة. الفواتير الجديدة بتحفظ سعر الكلفة وقت البيع.</p>`;
}

// ============================================================
// 💾 النسخة الاحتياطية اليومية (ملف على الكمبيوتر)
// ============================================================
async function runDailyBackup(opts = {}) {
    if (!opts.auto && !(await verifyReportsArchivePin())) return;
    showToast('💾 عم نجهّز النسخة الاحتياطية...', 'info');
    const readLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || d); } catch (e) { return JSON.parse(d); } };
    const data = {
        app: 'stopshop-pos-backup', version: 1,
        createdAt: new Date().toISOString(), date: xToday(),
        device: typeof POS_DEVICE_ID !== 'undefined' ? POS_DEVICE_ID : '',
        employee: currentEmployee, rate: xRate(),
        sellingRate: typeof sellingRate !== 'undefined' ? sellingRate : null,
        products: products || [],
        offlineQueue: typeof getOfflineQueue === 'function' ? getOfflineQueue() : [],
        heldInvoices: readLS('stopshop_held_invoices_v1', '[]'),
        shiftLog: typeof getShiftEntries === 'function' ? getShiftEntries() : [],
        dayClosings: readLS('stopshop_day_closings_v1', '[]'),
        offers: posOffers,
        localSales: getLocalSalesJournal(),
        debts: [], todaySales: [], notes: []
    };
    if (navigator.onLine) {
        try {
            const snap = await db.collection('debts').where('balanceUSD', '>', 0).get();
            data.debts = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        } catch (e) { data.notes.push('debts: ' + e.message); data.debts = refreshDebtCache(); }
        try {
            const start = new Date(); start.setHours(0, 0, 0, 0);
            const snap = await db.collection('sales').where('time', '>=', start).get();
            data.todaySales = snap.docs.map(d => {
                const x = d.data();
                return { id: d.id, ...x, time: x.time && x.time.toDate ? x.time.toDate().toISOString() : x.time };
            });
        } catch (e) { data.notes.push('sales: ' + e.message); }
    } else {
        data.notes.push('offline: debts/sales from local cache only');
        data.debts = refreshDebtCache();
    }
    try {
        const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `stopshop-backup-${data.date}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        localStorage.setItem('stopshop_last_backup', data.date);
        showToast(`✅ انحفظت النسخة: ${data.products.length} صنف، ${data.todaySales.length} فاتورة اليوم، ${data.debts.length} دين`, 'success');
    } catch (e) {
        showToast('⚠️ ما قدرنا نحفظ الملف: ' + (e.message || e), 'error');
    }
}

function checkBackupReminder() {
    const last = localStorage.getItem('stopshop_last_backup');
    if (!last) return;
    const days = Math.floor((new Date(xToday()) - new Date(last)) / 86400000);
    if (days >= 2) showToast(`💾 صرلك ${days} يوم بلا نسخة احتياطية — اكبس "نسخة احتياطية" أو سكّر النهار`, 'warning');
}

// ============================================================
// 🏷️ طباعة ملصقات باركود وأسعار
// ============================================================
let labelQueue = [];

function openLabelsModal() {
    xModal('labelsModal', '🏷️ طباعة ملصقات باركود وأسعار', `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
            <input id="label-search" placeholder="امسح الباركود أو اكتب اسم الصنف + Enter" style="${X_INPUT}flex:1;min-width:220px;" onkeydown="if(event.key==='Enter'){event.preventDefault();addLabelFromSearch();}">
            <button type="button" onclick="addLabelFromSearch()" style="${X_BTN}background:#475569;">➕</button>
            <button type="button" onclick="addLabelsFromCart()" style="${X_BTN}background:#0f766e;">🧾 كل أصناف الفاتورة الحالية</button>
            <button type="button" onclick="typeof addChangedPriceLabels==='function'&&addChangedPriceLabels()" style="${X_BTN}background:#ea580c;">🏷️ اللي تغيّر سعرن (${(() => { try { return JSON.parse(localStorage.getItem('stopshop_price_label_queue_v1') || '[]').length; } catch (e) { return 0; } })()})</button>
        </div>
        <div id="label-results"></div>
        <div id="label-list" style="margin:8px 0;"></div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center;border-top:1px solid #e2e8f0;padding-top:10px;">
            <label>الحجم:
                <select id="label-size" style="${X_INPUT}">
                    <option value="50x30">ملصق حراري 50×30 مم (واحد بكل ورقة)</option>
                    <option value="40x25">ملصق حراري 40×25 مم</option>
                    <option value="a4">ورقة A4 (24 ملصق)</option>
                </select>
            </label>
            <label><input type="checkbox" id="label-lbp" checked> السعر بالليرة</label>
            <label><input type="checkbox" id="label-usd" checked> السعر بالدولار</label>
            <button type="button" onclick="printLabels()" style="${X_BTN}background:#16a34a;font-size:.95rem;padding:8px 16px;">🖨️ اطبع</button>
            <button type="button" onclick="labelQueue=[];renderLabelQueue();" style="${X_BTN}background:#dc2626;">🗑️ فضّي</button>
        </div>`, 760);
    setTimeout(() => document.getElementById('label-search')?.focus(), 50);
    renderLabelQueue();
}

function addLabelProduct(p, copies = 1) {
    if (!p) return;
    const ex = labelQueue.find(x => String(x.id) === String(p.id));
    if (ex) ex.copies += copies;
    else labelQueue.push({ id: p.id, name: p.name || '', barcode: p.barcode || '', price: Number(p.price) || 0, copies });
}

function addLabelFromSearch() {
    const input = document.getElementById('label-search');
    const res = xSearchProducts(input?.value);
    const box = document.getElementById('label-results');
    if (res.length === 1) {
        addLabelProduct(res[0]);
        input.value = '';
        box.innerHTML = '';
        renderLabelQueue();
        return;
    }
    box.innerHTML = res.length ? res.map(p => `<button type="button" onclick="addLabelById('${xEsc(p.id)}')" style="${X_BTN}background:#fff;color:#334155;border:1px solid #cbd5e1;margin:2px;">${xEsc(p.name)}</button>`).join('') : '<small>ما لقيت صنف</small>';
}

function addLabelById(id) {
    addLabelProduct((products || []).find(x => String(x.id) === String(id)));
    document.getElementById('label-results').innerHTML = '';
    const input = document.getElementById('label-search');
    if (input) { input.value = ''; input.focus(); }
    renderLabelQueue();
}

function addLabelsFromCart() {
    (cart || []).filter(i => !i.isManual).forEach(i => {
        const p = (products || []).find(x => String(x.id) === String(i.id)) || i;
        addLabelProduct({ ...p, price: Number(p.price) || Number(i.retailPrice) || Number(i.price) || 0 }, Number(i.qty) || 1);
    });
    renderLabelQueue();
}

function renderLabelQueue() {
    const box = document.getElementById('label-list');
    if (!box) return;
    const total = labelQueue.reduce((s, x) => s + x.copies, 0);
    box.innerHTML = labelQueue.length ? `<table class="report-table" style="width:100%;">
        <thead><tr><th>الصنف</th><th>الباركود</th><th>السعر</th><th>عدد الملصقات</th><th></th></tr></thead>
        <tbody>${labelQueue.map((x, i) => `<tr>
            <td><b>${xEsc(x.name)}</b></td>
            <td style="direction:ltr;">${xEsc(x.barcode || '— بلا باركود')}</td>
            <td>$${x.price.toFixed(2)}</td>
            <td><input type="number" min="1" max="500" value="${x.copies}" style="${X_INPUT}width:70px;" onchange="labelQueue[${i}].copies=Math.max(1,parseInt(this.value,10)||1);renderLabelQueue();"></td>
            <td><button type="button" onclick="labelQueue.splice(${i},1);renderLabelQueue();" style="${X_BTN}background:#dc2626;">✕</button></td>
        </tr>`).join('')}</tbody></table>
        <div style="margin-top:4px;font-weight:bold;">المجموع: ${total} ملصق</div>`
        : '<p style="color:#64748b;text-align:center;">امسح الأصناف اللي بدك ملصقات إلها</p>';
}

function printLabels() {
    if (!labelQueue.length) { alert('ما في أصناف'); return; }
    const total = labelQueue.reduce((s, x) => s + x.copies, 0);
    if (total > 600 && !confirm(`${total} ملصق — متأكد؟`)) return;
    const size = document.getElementById('label-size').value;
    const showLBP = document.getElementById('label-lbp').checked;
    const showUSD = document.getElementById('label-usd').checked;
    const dims = size === '40x25' ? { w: 40, h: 25, bh: 26, fs: 9, ps: 12 } : { w: 50, h: 30, bh: 32, fs: 10, ps: 14 };
    const labels = [];
    let n = 0;
    labelQueue.forEach(x => {
        for (let i = 0; i < x.copies; i++) {
            const id = 'b' + (n++);
            const priceParts = [];
            if (showUSD) priceParts.push(`$${x.price.toFixed(2)}`);
            if (showLBP) priceParts.push(`${xLBP(x.price).toLocaleString()} ل.ل`);
            labels.push(`<div class="lbl">
                <div class="nm">${xEsc(x.name)}</div>
                <div class="pr">${priceParts.join(' · ')}</div>
                ${x.barcode ? `<svg id="${id}" data-code="${xEsc(x.barcode)}"></svg>` : ''}
            </div>`);
        }
    });
    const pageCss = size === 'a4'
        ? `@page{size:A4;margin:8mm;} body{margin:0;} .wrap{display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;} .lbl{height:34mm;border:1px dashed #bbb;}`
        : `@page{size:${dims.w}mm ${dims.h}mm;margin:0;} body{margin:0;} .lbl{width:${dims.w}mm;height:${dims.h}mm;page-break-after:always;}`;
    const win = window.open('', '_blank', 'width=700,height=700');
    if (!win) { alert('المتصفح منع النافذة — اسمح بالنوافذ المنبثقة'); return; }
    win.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>ملصقات</title>
        <style>${pageCss}
        *{box-sizing:border-box;} body{font-family:Arial,sans-serif;}
        .lbl{overflow:hidden;padding:1mm 1.5mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;}
        .nm{font-size:${dims.fs}px;font-weight:bold;line-height:1.15;max-height:2.4em;overflow:hidden;}
        .pr{font-size:${dims.ps}px;font-weight:900;}
        svg{max-width:100%;height:auto;}
        </style>
        <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\/script>
        </head><body><div class="wrap">${labels.join('')}</div>
        <script>
        function draw(){
            document.querySelectorAll('svg[data-code]').forEach(function(el){
                var c = el.getAttribute('data-code');
                var opts = {height:${dims.bh}, width:1.3, fontSize:10, margin:0, textMargin:0};
                var fmt = /^\\d{13}$/.test(c) ? 'EAN13' : /^\\d{12}$/.test(c) ? 'UPC' : /^\\d{8}$/.test(c) ? 'EAN8' : 'CODE128';
                try { JsBarcode(el, c, Object.assign({format:fmt}, opts)); }
                catch(e){ try { JsBarcode(el, c, Object.assign({format:'CODE128'}, opts)); } catch(_){ el.outerHTML = '<div style="font-size:10px">'+c+'</div>'; } }
            });
        }
        window.onload = function(){
            if (window.JsBarcode) draw(); else document.querySelectorAll('svg[data-code]').forEach(function(el){ el.outerHTML = '<div style="font-size:10px">'+el.getAttribute('data-code')+'</div>'; });
            setTimeout(function(){ window.print(); }, 300);
        };
        <\/script></body></html>`);
    win.document.close();
}

// ============================================================
// 👥 الموظفين: رموز مشفّرة + تبديل سريع بين الموظفين
// ============================================================
const STAFF_HASH_CACHE = 'stopshop_staff_hashes_v1';
function empPinHash(pin) { return xSha256('stopshop-emp:' + String(pin).trim()); }

async function findStaffByPin(pin) {
    pin = String(pin || '').trim();
    if (!pin) return null;
    const h = await empPinHash(pin);
    const cache = (() => { try { return JSON.parse(localStorage.getItem(STAFF_HASH_CACHE) || '{}'); } catch (e) { return {}; } })();
    const remember = name => { cache[h] = name; try { localStorage.setItem(STAFF_HASH_CACHE, JSON.stringify(cache)); } catch (e) {} };
    if (!navigator.onLine) return cache[h] ? { name: cache[h] } : null;
    try {
        let snap = await db.collection('staff').where('pinHash', '==', h).limit(1).get();
        if (!snap.empty) {
            const d = snap.docs[0].data();
            if (d.active === false) return null;
            remember(d.name);
            return d;
        }
        // رمز قديم مكتوب عادي: منقبلو مرة ومنحوّلو لمشفّر
        snap = await db.collection('staff').where('pin', '==', pin).limit(1).get();
        if (!snap.empty) {
            const doc = snap.docs[0];
            try { await doc.ref.update({ pinHash: h, pin: firebase.firestore.FieldValue.delete() }); } catch (e) { console.warn('pin migrate', e); }
            remember(doc.data().name);
            return doc.data();
        }
        return null;
    } catch (e) {
        console.warn('staff lookup', e);
        return cache[h] ? { name: cache[h] } : null;
    }
}

function applyEmployeeSwitch(name) {
    if (!name) return;
    const old = currentEmployee;
    if (old !== name) {
        // نحفظ سلة الموظف القديم (عالجهاز مباشرة — الحفظ العادي متأخّر ربع ثانية وكان يكتب السلة الجديدة باسم القديم)
        clearTimeout(cartCloudTimer);
        cartCloudTimer = null;
        try {
            localStorage.setItem(getLocalEmployeeCartKey(old), JSON.stringify({ items: cart, updatedAt: Date.now(), employee: old }));
        } catch (e) {}
        pushCartToCloudNow();
    }
    currentEmployee = name;
    localStorage.setItem('emp_name', name);
    const prev = isApplyingRemoteCart;
    isApplyingRemoteCart = true;
    try {
        cart = loadLocalEmployeeCart(name);
        lastAddedIndex = -1;
        lastPaymentMeta = null;
        window.pendingPointsRedeem = null;
        if (typeof clearAddOn === 'function') clearAddOn();
        // بيلغي أي حفظ متأخّر للسلة القديمة وبيحفظ سلة الموظف الجديد باسمو
        saveLocalEmployeeCart(name);
        renderCart(false);
    } finally { isApplyingRemoteCart = prev; }
    updateUI();
    startEmployeeCartSyncListener();
    showToast('أهلاً بك يا ' + name, 'success');
    focusBarcodeInput();
}

async function switchEmployee() {
    const pin = prompt(`🔄 تبديل الموظف (هلق: ${currentEmployee})\nأدخل رمز الموظف:`);
    if (!pin) { focusBarcodeInput(); return; }
    const s = await findStaffByPin(pin);
    if (!s) { showToast('❌ الرمز خطأ', 'error'); focusBarcodeInput(); return; }
    applyEmployeeSwitch(s.name);
}

let staffCache = [];

async function openStaffModal() {
    const entered = prompt('رمز الإدارة لإدارة الموظفين:');
    if (entered === null) return;
    if (!(await AuthGate.checkPin('admin', entered, 'الإدارة'))) { showToast('❌ الرمز غلط', 'error'); return; }
    xModal('staffModal', '👥 الموظفين', `
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;align-items:center;">
            <input id="staff-new-name" placeholder="اسم الموظف" style="${X_INPUT}flex:1;min-width:150px;">
            <input id="staff-new-pin" type="password" inputmode="numeric" placeholder="رمز (4-8 أرقام)" style="${X_INPUT}width:150px;">
            <button type="button" onclick="addStaffMember()" style="${X_BTN}background:#16a34a;">➕ زيد موظف</button>
        </div>
        <div id="staff-list"><p style="text-align:center;color:#64748b;">جاري التحميل...</p></div>
        <p style="font-size:.8rem;color:#64748b;">🔒 الرموز بتنحفظ مشفّرة. كل موظف إلو سلة لحالو، وبتبدّل بينهم من "(🔄 تبديل)" تحت جنب اسم الموظف — ومبيعات كل واحد بتبين بالوردية وبتقرير "أداء الموظفين".</p>`, 720);
    await loadStaffList();
}

async function loadStaffList() {
    try {
        const snap = await db.collection('staff').get();
        staffCache = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
    } catch (e) {
        showToast('⚠️ ما قدرنا نجيب الموظفين: ' + (e.message || e), 'error');
    }
    renderStaffList();
}

function renderStaffList() {
    const box = document.getElementById('staff-list');
    if (!box) return;
    const today = xToday();
    const entries = (typeof getShiftEntries === 'function' ? getShiftEntries() : []).filter(e => localDateKey(e.date) === today && !e.isRefund && !e.kind && !e.voided);
    const stat = name => {
        const mine = entries.filter(e => e.employee === name);
        return { n: mine.length, usd: mine.reduce((s, e) => s + (Number(e.totalUSD) || 0), 0) };
    };
    box.innerHTML = staffCache.length ? `<table class="report-table" style="width:100%;">
        <thead><tr><th>الموظف</th><th>الرمز</th><th>اليوم (هالجهاز)</th><th></th></tr></thead>
        <tbody>${staffCache.map(s => {
            const st = stat(s.name);
            return `<tr style="${s.active === false ? 'opacity:.5;' : ''}">
                <td><b>${xEsc(s.name)}</b>${s.name === currentEmployee ? ' 🟢' : ''}</td>
                <td>${s.pinHash ? '🔒 مشفّر' : s.pin ? '⚠️ قديم (بيتشفّر بأول دخول)' : '—'}</td>
                <td>${st.n} فاتورة — $${st.usd.toFixed(2)}</td>
                <td style="white-space:nowrap;">
                    <button type="button" onclick="changeStaffPin('${xEsc(s.docId)}')" style="${X_BTN}background:#475569;">🔑 رمز</button>
                    <button type="button" onclick="toggleStaffActive('${xEsc(s.docId)}')" style="${X_BTN}background:#ea580c;">${s.active === false ? '▶️ فعّل' : '⏸️ وقّف'}</button>
                    <button type="button" onclick="deleteStaffMember('${xEsc(s.docId)}')" style="${X_BTN}background:#dc2626;">🗑️</button>
                </td></tr>`;
        }).join('')}</tbody></table>` : '<p style="text-align:center;">ما في موظفين</p>';
}

async function pinIsTaken(pin, exceptDocId) {
    const h = await empPinHash(pin);
    const a = await db.collection('staff').where('pinHash', '==', h).limit(2).get();
    const b = await db.collection('staff').where('pin', '==', String(pin)).limit(2).get();
    return [...a.docs, ...b.docs].some(d => d.id !== exceptDocId);
}

async function addStaffMember() {
    const name = (document.getElementById('staff-new-name').value || '').trim().slice(0, 40);
    const pin = (document.getElementById('staff-new-pin').value || '').trim();
    if (!name) { alert('اكتب الاسم'); return; }
    if (!/^\d{4,8}$/.test(pin)) { alert('الرمز لازم يكون 4 لـ 8 أرقام'); return; }
    if (staffCache.some(s => s.name === name)) { alert('في موظف بنفس الاسم'); return; }
    try {
        if (await pinIsTaken(pin)) { alert('هالرمز مستعمل لموظف تاني — اختار غيره'); return; }
        await db.collection('staff').add({ name, pinHash: await empPinHash(pin), active: true, createdAt: firebase.firestore.FieldValue.serverTimestamp() });
        document.getElementById('staff-new-name').value = '';
        document.getElementById('staff-new-pin').value = '';
        showToast('✅ انضاف ' + name, 'success');
        loadStaffList();
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

async function changeStaffPin(docId) {
    const s = staffCache.find(x => x.docId === docId);
    if (!s) return;
    const pin = (prompt(`رمز جديد لـ ${s.name} (4-8 أرقام):`) || '').trim();
    if (!pin) return;
    if (!/^\d{4,8}$/.test(pin)) { alert('الرمز لازم يكون 4 لـ 8 أرقام'); return; }
    try {
        if (await pinIsTaken(pin, docId)) { alert('هالرمز مستعمل لموظف تاني'); return; }
        await db.collection('staff').doc(docId).update({ pinHash: await empPinHash(pin), pin: firebase.firestore.FieldValue.delete() });
        showToast('🔑 تغيّر رمز ' + s.name, 'success');
        loadStaffList();
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

async function toggleStaffActive(docId) {
    const s = staffCache.find(x => x.docId === docId);
    if (!s) return;
    try {
        await db.collection('staff').doc(docId).update({ active: s.active === false });
        loadStaffList();
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

async function deleteStaffMember(docId) {
    const s = staffCache.find(x => x.docId === docId);
    if (!s || !confirm(`حذف الموظف ${s.name}؟ (مبيعاتو القديمة بتضل بالتقارير)`)) return;
    try {
        await db.collection('staff').doc(docId).delete();
        loadStaffList();
    } catch (e) { showToast('⚠️ ' + (e.message || e), 'error'); }
}

// ============================================================
// 🌐 تنبيه طلبات الموقع على الكاشير
// ============================================================
let webOrdersUnsub = null, webOrdersFirst = true, webPendingOrders = [];
const webOrdersSeen = new Set();

function isPendingWebOrder(o) {
    const s = String(o.status || '').toLowerCase();
    return !s || s === 'pending' || s === 'new';
}

// استلام الطلب = "قبول" أو "تأكيد وخصم" من لوحة الإدارة. (القبول لحالو ما بيخصم المخزون)
function webOrderReceived(o) {
    const step = (o.delivery && o.delivery.status) || '';
    return String(o.status || '').toLowerCase() === 'confirmed' || (!!step && step !== 'cancelled');
}
function webOrderCancelled(o) {
    return (o.delivery && o.delivery.status === 'cancelled') || String(o.status || '').toLowerCase() === 'cancelled';
}
const isNewWebOrder = o => isPendingWebOrder(o) && !webOrderReceived(o) && !webOrderCancelled(o);
// بيبيّن باللائحة: الجديد، واللي ما انخصم مخزونو، والمستلَم لحد ما يوصل للزبون (12 ساعة بالكتير)
function showsInWebOrders(o) {
    if (webOrderCancelled(o)) return false;
    if (isPendingWebOrder(o)) return true;
    const at = o.timestamp && o.timestamp.toMillis ? o.timestamp.toMillis() : Date.now();
    return webOrderReceived(o) && !(o.delivery && o.delivery.status === 'delivered') && Date.now() - at < 12 * 3600000;
}

// الاتصال ممكن ينام (اللابتوب نام، النت بدّل): منفتحو من جديد حتى تبيّن آخر حالة من السيرفر. مرة بالدقيقة بالكتير
let webOrdersStarted = 0, webOrdersLive = false, webOrdersAt = 0;
function refreshWebOrders() {
    if (webOrdersUnsub) {
        if (Date.now() - webOrdersStarted < 60000) return;
        webOrdersUnsub();
        webOrdersUnsub = null;
        webOrdersLive = false;
    }
    startWebOrdersWatcher();
}
window.addEventListener('online', refreshWebOrders);
window.addEventListener('offline', () => { webOrdersLive = false; renderWebOrdersState(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && webOrdersUnsub && Date.now() - webOrdersStarted > 30 * 60000) refreshWebOrders(); });
function renderWebOrdersState() {
    const el = document.getElementById('web-orders-state');
    if (!el) return;
    el.style.color = webOrdersLive ? '#15803d' : '#b45309';
    el.textContent = webOrdersLive
        ? '🟢 متصل: أي استلام من التلفون أو من جهاز تاني بيبيّن هون لحالو'
        : `🟠 عم نتصل بالسيرفر... ${webOrdersAt ? 'هيدي اللائحة من الساعة ' + new Date(webOrdersAt).toLocaleTimeString('ar-LB', { hour: 'numeric', minute: '2-digit' }) : 'ممكن اللائحة تكون قديمة'}`;
}

function startWebOrdersWatcher() {
    if (webOrdersUnsub || typeof db === 'undefined') return;
    if (!navigator.onLine) {
        window.addEventListener('online', startWebOrdersWatcher, { once: true });
        return;
    }
    // آخر 20 طلب بس: ~20 قراءة عند فتح الكاشير، وبعدها قراءة وحدة لكل طلب جديد
    webOrdersStarted = Date.now();
    webOrdersUnsub = db.collection('orders').orderBy('timestamp', 'desc').limit(20).onSnapshot({ includeMetadataChanges: true }, snap => {
        webOrdersLive = !snap.metadata.fromCache;
        if (webOrdersLive) webOrdersAt = Date.now();
        const allRecent = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
        window.webRecentOrders = allRecent;
        webPendingOrders = allRecent.filter(showsInWebOrders);
        updateWebOrdersBadge();
        if (document.getElementById('cashierDeliveries')) renderCashierDeliveries();
        // منتذكّر شو شفنا: بعد انقطاع ورجعة، الطلبات القديمة ما بترنّ كأنها جديدة
        snap.docChanges().forEach(ch => {
            if (ch.type !== 'added') return;
            const seen = webOrdersSeen.has(ch.doc.id);
            webOrdersSeen.add(ch.doc.id);
            const d = ch.doc.data();
            const ts = d.timestamp && d.timestamp.toMillis ? d.timestamp.toMillis() : Date.now();
            const fresh = Date.now() - ts < 2 * 3600000; // طلب قديم رجع للائحة (لأنو انمسح واحد) ما منرنّ عليه
            if (!webOrdersFirst && !seen && fresh && !ch.doc.metadata.hasPendingWrites && isNewWebOrder(d)) notifyWebOrder(d);
        });
        // حدا استلم الطلب من جهاز تاني: الرنّة بتوقف لحالها
        if (document.getElementById('x-order-alarm') && !allRecent.some(isNewWebOrder)) stopOrderAlarm();
        webOrdersFirst = false;
        if (document.getElementById('webOrdersModal')) renderWebOrders();
    }, err => {
        console.warn('web orders watcher', err);
        webOrdersUnsub = null;
        webOrdersLive = false;
        renderWebOrdersState();
        // كان يوقف للأبد بعد أي خطأ — هلق بيرجع يحاول لحالو
        setTimeout(startWebOrdersWatcher, 30000);
    });
}

function updateWebOrdersBadge() {
    const b = document.getElementById('web-orders-badge');
    if (!b) return;
    const n = webPendingOrders.filter(isNewWebOrder).length;
    b.textContent = n;
    b.style.display = n ? 'inline-block' : 'none';
}

function playOrderDing() {
    try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        [880, 1175, 1568].forEach((f, i) => {
            const o = ctx.createOscillator(), g = ctx.createGain();
            o.frequency.value = f; o.type = 'sine';
            o.connect(g); g.connect(ctx.destination);
            const t = ctx.currentTime + i * 0.18;
            g.gain.setValueAtTime(0.0001, t);
            g.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
            o.start(t); o.stop(t + 0.32);
        });
        setTimeout(() => ctx.close(), 1200);
    } catch (e) {}
}

// 🛒 طلب جديد: شريط كبير بيضل ظاهر + رنّة بتتكرر + عنوان التبويب بيرمش + إشعار ويندوز
// لحد ما حدا يفتح "طلبات الموقع" (متل تابلت المطاعم بتوترز)
let orderAlarm = { timer: null, rings: 0, titleTimer: null, baseTitle: '' };
function notifyWebOrder(o) {
    const total = Number(o.total || o.totalPrice) || 0;
    const label = `${o.orderId ? '#' + o.orderId : ''} — $${total.toFixed(2)} (${xLBP(total).toLocaleString()} ل.ل)${o.customerPhone ? ' — ' + o.customerPhone : ''}`;
    showToast('🛒 طلب جديد من الموقع! ' + label, 'success');
    const btn = document.getElementById('web-orders-btn');
    if (btn) { btn.style.animation = 'none'; btn.offsetHeight; btn.style.animation = 'xPulse 0.6s 6'; }

    // الشريط الكبير
    let bar = document.getElementById('x-order-alarm');
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'x-order-alarm';
        bar.style.cssText = 'position:fixed;top:12px;left:0;right:0;margin:0 auto;width:fit-content;z-index:100000;background:#16a34a;color:#fff;border-radius:14px;padding:14px 18px;font-family:Cairo,sans-serif;font-weight:bold;font-size:1.05rem;box-shadow:0 12px 34px rgba(0,0,0,.35);cursor:pointer;display:flex;gap:12px;align-items:center;max-width:92vw;animation:xPulse .9s infinite;';
        bar.onclick = () => { stopOrderAlarm(); openWebOrdersModal(); };
        document.body.appendChild(bar);
        bar.dataset.n = '0';
    }
    bar.dataset.n = String(Number(bar.dataset.n) + 1);
    const n = Number(bar.dataset.n);
    bar.innerHTML = `<span style="font-size:1.6rem;">🛒</span><span>${n > 1 ? n + ' طلبات جديدة من الموقع!' : 'طلب جديد من الموقع!'}<br><small style="font-weight:normal;">${xEsc(label)}</small></span><span style="background:#fff;color:#16a34a;border-radius:10px;padding:6px 10px;white-space:nowrap;">👁️ شوف</span>`;

    // رنّة كل 20 ثانية (10 مرات بالكتير) لحد ما تنفتح الطلبات
    playOrderDing();
    clearInterval(orderAlarm.timer);
    orderAlarm.rings = 0;
    orderAlarm.timer = setInterval(() => {
        if (++orderAlarm.rings > 10) return clearInterval(orderAlarm.timer);
        playOrderDing();
    }, 20000);

    // عنوان التبويب بيرمش (بيبيّن حتى لو الكاشير مش التبويب المفتوح)
    if (!orderAlarm.titleTimer) {
        orderAlarm.baseTitle = document.title;
        let on = false;
        orderAlarm.titleTimer = setInterval(() => { on = !on; document.title = on ? '🛒 طلب جديد!' : orderAlarm.baseTitle; }, 1000);
    }

    // إشعار ويندوز (إذا سامح المتصفح) — حتى لو الكاشير ظاهر
    try {
        if ('Notification' in window && Notification.permission === 'granted') {
            const nt = new Notification('🛒 طلب جديد — Stop & Shop', {
                body: label, icon: 'icon-192.png', tag: 'web-order', renotify: true, requireInteraction: true
            });
            nt.onclick = () => { window.focus(); nt.close(); stopOrderAlarm(); openWebOrdersModal(); };
        }
    } catch (e) {}
}
function stopOrderAlarm() {
    clearInterval(orderAlarm.timer); orderAlarm.timer = null;
    if (orderAlarm.titleTimer) { clearInterval(orderAlarm.titleTimer); orderAlarm.titleTimer = null; document.title = orderAlarm.baseTitle || document.title; }
    const bar = document.getElementById('x-order-alarm');
    if (bar) bar.remove();
}

// زر صغير لتفعيل إشعارات ويندوز (المتصفح بيطلب كبسة من المستخدم)
function showNotifPermissionHint() {
    if (!('Notification' in window) || Notification.permission !== 'default' || document.getElementById('x-notif-hint')) return;
    const b = document.createElement('button');
    b.id = 'x-notif-hint';
    b.type = 'button';
    b.textContent = '🔔 فعّل تنبيه الطلبات الجديدة على هالكمبيوتر';
    b.style.cssText = 'position:fixed;bottom:14px;left:14px;z-index:99999;background:#f59e0b;color:#111;border:0;border-radius:12px;padding:10px 14px;font-family:Cairo,sans-serif;font-weight:bold;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25);';
    b.onclick = async () => {
        try {
            const p = await Notification.requestPermission();
            if (p === 'granted') { showToast('✅ تمام! رح يطلعلك تنبيه بكل طلب جديد', 'success'); new Notification('✅ تنبيه الطلبات شغّال', { body: 'هيك رح يطلع كل طلب جديد من الموقع', icon: 'icon-192.png' }); }
            else showToast('⚠️ ما انسمح — فيك تسمح من القفل جنب العنوان فوق', 'error');
        } catch (e) {}
        b.remove();
    };
    (document.querySelector('.billing-top') || document.body).appendChild(b); // بالشكل الجديد بيقعد جوّا اللوحة، فما بيغطّي المجموع
}

// 🛵 التوصيل الجاري على الكاشير (نفس آخر 20 طلب اللي الكاشير أصلاً عم يراقبها — بلا قراءات زيادة)
function openCashierDeliveries() {
    if (!window.OrderStatus) { alert('ملف order-status.js ناقص'); return; }
    xModal('cashierDeliveries', '🛵 التوصيل الجاري', `
        <div id="cashier-deliveries-list"><p style="text-align:center;">⏳...</p></div>
        <p style="font-size:.8rem;color:#64748b;">💡 كل كبسة بتوصّل إشعار للزبون وبتتغيّر صفحة "تتبّع طلبي" عندو. مشاركة موقع السائق من تلفون السائق (من الموقع).</p>`, 680);
    refreshWebOrders();
    renderCashierDeliveries();
}
function renderCashierDeliveries() {
    const box = document.getElementById('cashier-deliveries-list');
    if (!box || !window.OrderStatus) return;
    OrderStatus.renderActiveList(box, window.webRecentOrders || []);
}

function openWebOrdersModal() {
    stopOrderAlarm();
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch (e) {}
    xModal('webOrdersModal', '🌐 طلبات الموقع', `
        <button type="button" onclick="xCloseModal('webOrdersModal');openCashierDeliveries()" style="${X_BTN}background:#2563eb;width:100%;margin-bottom:10px;padding:10px;">🛵 التوصيل الجاري (قبول، تجهيز، بالطريق، وصل)</button>
        <div id="web-orders-state" style="font-size:.82rem;font-weight:700;margin-bottom:8px;"></div>
        <div id="web-orders-list"></div>`, 820);
    refreshWebOrders();
    renderWebOrders();
}

// قبول من الكاشير، أو خصم لطلب انقبل قبل ما يصير الخصم لحالو
async function takeWebOrder(btn, docId, received) {
    if (!navigator.onLine) return showToast('⚠️ بدها نت: الطلب عالسيرفر', 'error');
    btn.disabled = true;
    try {
        if (!received) await OrderStatus.set(docId, 'accepted');
        else {
            const r = await OrderStatus.settle(docId);
            const notes = r.already ? [] : OrderStatus.settleNotes(r);
            showToast('✅ انخصم المخزون', 'success');
            if (notes.length) alert(notes.join('\n'));
        }
    } catch (e) { alert('⚠️ ما انخصم المخزون: ' + OrderStatus.errorText(e)); }
    btn.disabled = false;
}

function renderWebOrders() {
    const box = document.getElementById('web-orders-list');
    if (!box) return;
    renderWebOrdersState();
    if (!webPendingOrders.length) {
        box.innerHTML = '<p style="text-align:center;color:#64748b;padding:20px;">✓ ما في طلبات جديدة</p>';
        return;
    }
    box.innerHTML = webPendingOrders.map(o => {
        const items = Array.isArray(o.items) ? o.items : [];
        const total = Number(o.total || o.totalPrice) || 0;
        const loc = String(o.customerLocation || '');
        const locOk = /^https:\/\/[^\s"'<>]+$/.test(loc);
        const t = o.timestamp && o.timestamp.toDate ? o.timestamp.toDate() : (o.date && o.date.toDate ? o.date.toDate() : null);
        const got = webOrderReceived(o), deducted = !isPendingWebOrder(o);
        const step = o.delivery && o.delivery.status, info = step && step !== 'accepted' && window.OrderStatus && OrderStatus.STEPS[step];
        const banner = !got ? '' : `<div class="web-order-got" style="background:#dcfce7;color:#166534;border-radius:8px;padding:8px 10px;margin-bottom:8px;font-weight:800;">✅ تم استلام الطلب${info ? ` · ${info.icon} ${info.label}` : ''}${deducted ? '' : '<br><small style="color:#92400e;">⚠️ لسا ما انخصم من المخزون: اكبس «خصم المخزون»</small>'}</div>`;
        return `<div style="border:1px solid ${got ? '#86efac' : '#bfdbfe'};background:${got ? '#f7fef9' : '#f8fbff'};border-radius:10px;padding:10px;margin-bottom:10px;">
            ${banner}
            <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;">
                <b>🧾 ${xEsc(o.orderId || o.docId)} — <span style="color:#2563eb;">$${total.toFixed(2)}</span> <small>(${xLBP(total).toLocaleString()} ل.ل)</small></b>
                <span style="color:#64748b;font-size:.85rem;">${t ? xFmtDate(t) : ''}</span>
            </div>
            <div style="font-size:.88rem;margin:4px 0;">
                📱 <b style="direction:ltr;display:inline-block;">${xEsc(o.customerPhone || '-')}</b>
                ${o.payment ? ` · 💳 ${xEsc(o.payment)}` : ''}
                ${o.deliveryDate || o.deliveryTime ? ` · 🚚 ${xEsc(o.deliveryDate || '')} ${xEsc(o.deliveryTime || '')}` : ''}
            </div>
            ${o.manualAddress ? `<div style="font-size:.88rem;">📍 ${xEsc(o.manualAddress)}</div>` : ''}
            ${o.orderNotes ? `<div style="font-size:.88rem;color:#92400e;">📝 ${xEsc(o.orderNotes)}</div>` : ''}
            <div style="font-size:.86rem;margin:6px 0;background:#fff;border-radius:8px;padding:6px 8px;border:1px solid #e2e8f0;">
                ${items.map(it => `• ${xEsc(it.name)} × ${Number(it.quantity || it.qty) || 1} — $${((Number(it.price) || 0) * (Number(it.quantity || it.qty) || 1)).toFixed(2)}`).join('<br>')}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${o.customerPhone ? `<a href="${xEsc(xWhatsAppUrl(o.customerPhone, `مرحبا 👋 وصلنا طلبك ${o.orderId ? '#' + o.orderId : ''} من Stop & Shop 🛒 وعم نجهّزو.`))}" target="_blank" rel="noopener" style="${X_BTN}background:#25D366;text-decoration:none;">📲 واتساب الزبون</a>` : ''}
                ${locOk ? `<a href="${xEsc(loc)}" target="_blank" rel="noopener noreferrer" style="${X_BTN}background:#0ea5e9;text-decoration:none;">🗺️ الموقع</a>` : ''}
                ${deducted ? '' : `<button type="button" onclick="takeWebOrder(this, ${xEsc(JSON.stringify(o.docId))}, ${got})" style="${X_BTN}background:${got ? '#1e293b' : '#16a34a'};">${got ? '📦 خصم المخزون' : '✅ قبول الطلب'}</button>`}
            </div>
        </div>`;
    }).join('') + '<p style="font-size:.8rem;color:#64748b;">💡 قبول الطلب بيخصم المخزون وبيحسب النقاط لحالو. ما تبيعو كمان مرة عالكاشير حتى ما ينخصم مرتين.</p>';
}

// ============================================================
// 📴 سجل المبيعات المحلي (آخر 7 أيام على هالجهاز) — للتقارير والدخل بلا نت
// ============================================================
const LOCAL_SALES_KEY = 'stopshop_local_sales_v1';

function getLocalSalesJournal() {
    try { return JSON.parse(localStorage.getItem(LOCAL_SALES_KEY) || '[]'); } catch (e) { return []; }
}

// شو دفع الزبون وشو رجعلو: بينحفظ مع الفاتورة حتى يبيّن بالمراجعة
function compactPayment(m) {
    if (!m) return null;
    const o = { method: m.method || '' };
    ['receivedUSD', 'receivedCashUSD', 'receivedLBP', 'changeUSD', 'changeLBP', 'changeCashUSD', 'changeCashLBP', 'cashPartUSD', 'cashPaidLBP', 'debtUSD', 'debtLBP', 'withPrevUSD', 'withPrevLBP', 'groupNo', 'groupCount', 'groupUSD', 'groupLBP'].forEach(k => { if (Number(m[k]) > 0) o[k] = Number(m[k]); });
    return o;
}

function recordLocalSale(p) {
    if (!p || !p.invoiceNumber) return;
    const compact = {
        invoiceNumber: p.invoiceNumber, saleType: p.saleType || 'retail',
        employee: p.employee || '', totalUSD: Number(p.totalUSD) || 0, totalLBP: Number(p.totalLBP) || 0,
        discountUSD: Number(p.discountUSD) || 0, offerDiscountUSD: Number(p.offerDiscountUSD) || 0,
        pointsEarned: Number(p.pointsEarned) || 0, customerPhone: p.customerPhone || '',
        wholesaleName: (p.wholesaleCustomer && p.wholesaleCustomer.name) || p.wholesaleName || '',
        paymentMeta: compactPayment(p.paymentMeta),
        debt: p.debt || null, isRefund: !!p.isRefund, refundOf: p.refundOf || '', addOnTo: p.addOnTo || '',
        date: p.date || new Date().toISOString(),
        items: (p.items || []).map(i => ({
            name: i.name || '', qty: Number(i.qty) || 1, price: Number(i.price) || 0,
            cost: Number(i.cost) || 0, productId: i.productId || i.id || '', barcode: i.barcode || '',
            isManual: !!i.isManual, ...(i.grams > 0 ? { grams: i.grams } : {}), ...(i.line >= 0 ? { line: i.line } : {})
        }))
    };
    InvoiceStore.put([compact]);
    let list = getLocalSalesJournal().filter(x => x.invoiceNumber !== compact.invoiceNumber);
    list.push(compact);
    let days = 7;
    while (days >= 1) {
        const cutoff = Date.now() - days * 86400000;
        const kept = list.filter(x => new Date(x.date).getTime() >= cutoff).slice(-4000);
        try { localStorage.setItem(LOCAL_SALES_KEY, JSON.stringify(kept)); return; }
        catch (e) { days -= 2; } // المساحة ضاقت: منخلّي أيام أقل (طابور الفواتير أهم)
    }
}

// ============================================================
// 📦 زبون الجملة: أسعارو الخاصة (بتنحفظ من الفاتورة) وصفحة تفاصيلو
// prices: { رقم الصنف: { p: السعر الأخير اللي بيدفعو, b: سعر المفرّق وقتها, n: الاسم, at: وقت, d: لسا ما انرفع } } ، p = 0 يعني انشال
// ============================================================
function mergeWsPrices(a, b) {
    const out = { ...(a || {}) };
    Object.entries(b || {}).forEach(([id, v]) => {
        const o = out[id];
        // نفس الوقت: نسخة السحابة (بلا d) يعني وصلت
        if (v && (!o || (Number(v.at) || 0) > (Number(o.at) || 0) || (v.at === o.at && !v.d))) out[id] = v;
    });
    return out;
}
const wsWaiting = c => !!c.pending || Object.values(c.prices || {}).some(v => v.d);
// 📈 سعر المفرّق ارتفع من بعد ما حطّينا السعر الخاص: ما بيعود يمشي لحالو، على كل الأجهزة
function wsRisen(id, v) {
    const p = v && v.b > 0 ? wsLiveProduct(id) : null;
    return !!p && (Number(p.price) || 0) > v.b + 0.004;
}
const wsSpecial = (c, id) => { const v = c && c.prices && id ? c.prices[String(id)] : null; return v && v.p > 0 && !wsRisen(id, v) ? v.p : 0; };
const wsPriceCount = c => Object.keys(c.prices || {}).filter(id => wsSpecial(c, id) > 0).length;
const wsRisenList = c => Object.entries(c.prices || {}).filter(([id, v]) => v.p > 0 && wsRisen(id, v)).map(([id, v]) => ({ id, old: v.p, p: wsLiveProduct(id) }));

let wsRiseSeen = 0;
function showWsRiseBadge() {
    const el = document.getElementById('ws-rise-badge'), n = getSavedWholesaleCustomers().reduce((s, c) => s + wsRisenList(c).length, 0);
    if (el) { el.style.display = n ? 'inline-block' : 'none'; el.textContent = '📈 ' + n; }
}
function checkWsRises() {
    try {
        const all = getSavedWholesaleCustomers();
        // أسعار انحفظت قبل هالميزة: سعر المفرّق هلق هو الأساس. بس لما تكون الأصناف محدّثة
        if (ProductSync.status === 'live') all.forEach(c => {
            const miss = Object.entries(c.prices || {}).filter(([id, v]) => v.p > 0 && !(v.b > 0) && Number(wsLiveProduct(id)?.price) > 0);
            if (miss.length) setWsPrices(c.id, miss.map(([id, v]) => ({ id, n: v.n, p: v.p })));
        });
        const who = getSavedWholesaleCustomers().filter(c => wsRisenList(c).length), n = who.reduce((s, c) => s + wsRisenList(c).length, 0);
        showWsRiseBadge();
        if (n > wsRiseSeen) showToast(`📈 ارتفع سعر أصناف إلها سعر خاص لـ ${who.map(c => c.name).slice(0, 3).join('، ')}. رجعت للسعر العادي — خبّروهم من زبائن الجملة`, 'warning');
        wsRiseSeen = n;
    } catch (e) { console.warn('ws rises', e); } // ما لازم يوقّف تحديث الأصناف أبداً
}
function sendWsRise() {
    const c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id), list = c ? wsRisenList(c) : [];
    if (!list.length) return;
    const money = v => `$${v.toFixed(2)} (${(Math.round(v * xRate() / 500) * 500).toLocaleString('en-US')} ل.ل)`;
    const text = `مرحبا ${c.name} 👋\nتغيّرت أسعار هالأصناف بـ Stop & Shop:\n\n${list.map(x => `• ${x.p.name}\n  كان ${money(x.old)}\n  صار ${money(wsNormalNet(x.p, c.extraDiscount))}`).join('\n')}\n\nشكراً لثقتك 🌹`;
    window.open(c.phone ? xWhatsAppUrl(c.phone, text) : `https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}
function clearWsRise() {
    const c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id), list = c ? wsRisenList(c) : [];
    if (!list.length || !setWsPrices(c.id, list.map(x => ({ id: x.id, n: x.p.name, p: 0 })))) return;
    checkWsRises();
    renderWsInfo();
}

let wsOwnCache = { raw: null, key: '', c: null };
function wsOwnRecord() {
    if (!wholesaleCustomer) return null;
    const raw = localStorage.getItem(WHOLESALE_CUSTOMERS_KEY), key = (wholesaleCustomer.id || '') + '|' + wsKeyOf(wholesaleCustomer);
    if (raw !== wsOwnCache.raw || key !== wsOwnCache.key) {
        const all = getSavedWholesaleCustomers();
        wsOwnCache = { raw, key, c: all.find(c => c.id === wholesaleCustomer.id) || all.find(c => wsKeyOf(c) === wsKeyOf(wholesaleCustomer)) || null };
    }
    return wsOwnCache.c;
}
// السعر المحفوظ هو الأخير: إذا الزبون إلو خصم %، منكبّرو قبل الخصم حتى يطلع نفسو بعدو
const wsBefore = (net, pct) => pct > 0 && pct < 100 ? net / (1 - pct / 100) : net;
function wsOwnPrice(id) {
    const p = wsSpecial(wsOwnRecord(), id);
    return p > 0 ? wsBefore(p, Number(wholesaleCustomer.extraDiscount) || 0) : 0;
}
const wsNoteNow = () => { const c = wsOwnRecord(); return c && c.note ? ' — 📝 ' + c.note : ''; };

// السعر اللي بيدفعو بلا سعر خاص (سعر الجملة العام أو المفرّق، ناقص خصمو)
function wsNormalNet(p, pct) {
    const ws = parseFloat(p.wholesalePrice ?? p.priceWholesale ?? p.wsPrice);
    return (ws > 0 ? ws : Number(p.price) || 0) * (1 - (Number(pct) || 0) / 100);
}
// changes: [{ id, n, p }]
function setWsPrices(customerId, changes) {
    const now = Date.now(), all = getSavedWholesaleCustomers(), c = all.find(x => x.id === customerId);
    if (!c || !changes.length) return false;
    const prices = { ...(c.prices || {}) };
    changes.forEach(x => { prices[String(x.id)] = { p: x.p > 0 ? Math.round(x.p * 1e6) / 1e6 : 0, n: String(x.n || '').slice(0, 80), b: Number(wsLiveProduct(x.id)?.price) || 0, at: Math.max(now, (Number(prices[String(x.id)]?.at) || 0) + 1), d: 1 }; });
    const rec = { ...c, prices };
    if (!setSavedWholesaleCustomers(all.map(x => x.id === customerId ? rec : x))) { showToast('⚠️ ذاكرة الجهاز ممتلئة، ما انحفظ السعر', 'error'); return false; }
    if (navigator.onLine) uploadWsCustomer(rec).catch(e => console.warn('ws prices upload', e)); // إذا فشل بيضل ناطر
    showWsRiseBadge();
    return true;
}
// وقت حفظ الفاتورة: كل سعر انكتب باليد بينحفظ لهالزبون
function rememberWsPrices(who, discountPercent) {
    const c = wsOwnRecord(), pct = Number(discountPercent) || 0, own = Number(who.extraDiscount) || 0;
    if (!c || pct >= 100 || own >= 100) return;
    const changes = new Map();
    cart.forEach(it => {
        if (!it.typed || it.isManual || it.grams > 0 || it.isWeighed || !it.id || it.keep === 'cost' || !(Number(it.price) > 0)) return;
        const net = it.keep === 'price' ? it.price : it.price * (1 - pct / 100), old = wsSpecial(c, it.id);
        const normal = wsNormalNet({ ...it, price: it.retailPrice ?? it.price }, own);
        if (Math.abs(net - normal) < 0.0005) { if (old) changes.set(it.id, { id: it.id, n: it.name, p: 0 }); }
        else if (Math.abs(net - old) >= 0.0005) changes.set(it.id, { id: it.id, n: it.name, p: net });
    });
    if (changes.size && setWsPrices(c.id, [...changes.values()])) showToast(`⭐ انحفظ ${changes.size === 1 ? 'سعر خاص' : changes.size + ' أسعار خاصة'} لـ ${c.name}`, 'success');
}

let wsInfo = { id: '', sales: [] };
async function openWsInfo(id) {
    const c = wsById(id);
    if (!c) return;
    wsInfo = { id: c.id, sales: null };
    document.getElementById('ws-pick').style.display = document.getElementById('ws-form').style.display = 'none';
    document.getElementById('ws-info').style.display = 'block';
    renderWsInfo();
    const all = await InvoiceStore.list(new Date(Date.now() - 400 * 864e5), null, 50000);
    if (wsInfo.id !== c.id) return;
    const name = c.name.trim().toLowerCase(), key = wsKeyOf(c);
    // فواتير الجملة، وكمان اللي انكتبت عليه بالدين كبيع عادي
    const onDebt = s => s.debt && s.debt.amountUSD > 0 && ((s.debt.phone && wsKeyOf({ phone: s.debt.phone }) === key) || (s.debt.name && xNormName(s.debt.name) === xNormName(c.name)));
    const mine = all.filter(s => !s.isRefund && !s.voided && (onDebt(s) || s.saleType === 'wholesale' && (String(s.wholesaleName || (s.wholesaleCustomer && s.wholesaleCustomer.name) || '').trim().toLowerCase() === name || (s.customerPhone && wsKeyOf({ phone: s.customerPhone }) === key))));
    const nums = new Set(mine.map(s => s.invoiceNumber)), back = all.filter(s => s.isRefund && nums.has(s.refundOf));
    // فاتورة انلغت: إلغاؤها بيشيلها كلها
    const gone = new Set(back.filter(s => String(s.invoiceNumber).startsWith('VOID-')).map(s => s.refundOf));
    wsInfo.sales = mine.filter(s => !gone.has(s.invoiceNumber));
    wsInfo.back = back.filter(s => !gone.has(s.refundOf)).reduce((n, s) => n + Math.abs(Number(s.totalUSD) || 0), 0);
    renderWsInfo();
}
function renderWsInfo() {
    const c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id), box = document.getElementById('ws-info');
    if (!c || !box) return;
    const esc = escapeQuickHtml, sales = wsInfo.sales || [], idArg = encodeURIComponent(c.id).replace(/'/g, '%27'), pct = Number(c.extraDiscount) || 0;
    const debt = refreshDebtCache().filter(d => Number(d.balanceUSD) > 0.004).find(d => wsKeyOf(d) === wsKeyOf(c) || wsKeyOf(d) === wsKeyOf({ name: c.name }));
    const total = sales.reduce((n, s) => n + (Number(s.totalUSD) || 0), 0) - (wsInfo.back || 0);
    const bought = new Map();
    sales.forEach(s => (s.items || []).forEach(i => {
        if (i.isManual || i.grams > 0 || !i.productId) return;
        const o = bought.get(String(i.productId)) || { times: 0, qty: 0, n: i.name };
        o.times++; o.qty += Number(i.qty) || 0;
        bought.set(String(i.productId), o);
    }));
    const own = Object.entries(c.prices || {}).filter(([id]) => wsSpecial(c, id) > 0).sort((a, b) => b[1].at - a[1].at).map(x => x[0]);
    const usual = [...bought].sort((a, b) => b[1].times - a[1].times).map(x => x[0]).filter(x => !own.includes(x)).slice(0, 30);
    const cell = (t, v, css = '') => `<div style="flex:1;min-width:0;background:#f1f5f9;border-radius:12px;padding:8px;text-align:center;${css}"><div style="font-size:.8rem;font-weight:700;">${t}</div><div style="font-size:1.1rem;font-weight:900;"><bdi>${v}</bdi></div></div>`;
    const btn = 'border:none;border-radius:10px;padding:9px 12px;font-family:inherit;font-weight:800;cursor:pointer;';
    const head = t => `<div style="font-weight:900;color:#0f172a;margin:12px 0 4px;">${t}</div>`;
    box.innerHTML = `<div style="font-size:1.15rem;font-weight:900;overflow-wrap:anywhere;">${esc(c.name)}</div>
        <div style="color:#475569;font-size:.88rem;overflow-wrap:anywhere;">${[c.phone ? `📱 <bdi>${esc(c.phone)}</bdi>` : '', c.address ? '📍 ' + esc(c.address) : '', pct > 0 ? `🏷️ خصم ${+pct.toFixed(2)}%` : ''].filter(Boolean).join(' · ')}</div>
        ${c.note ? `<div style="background:#fef9c3;border-radius:10px;padding:6px 10px;margin-top:6px;font-weight:700;overflow-wrap:anywhere;">📝 ${esc(c.note)}</div>` : ''}
        <div style="display:flex;gap:8px;margin-top:8px;">${wsInfo.sales ? cell('مشترياتو', '$' + total.toFixed(2)) + cell('عدد الفواتير', sales.length) : cell('مشترياتو', '⏳') + cell('عدد الفواتير', '⏳')}${cell('عليه دين', '$' + (debt ? Number(debt.balanceUSD) : 0).toFixed(2), debt ? 'background:#ffe4e6;color:#be123c;' : '')}</div>
        <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" onclick="pickWsCustomer('${idArg}')" style="${btn}flex:2;background:#16a34a;color:#fff;">✅ ابدأ فاتورة إلو</button>
            <button type="button" onclick="openWsForm('${idArg}')" style="${btn}flex:1;background:#eff6ff;color:#1d4ed8;">✏️ تعديل</button>
            <button type="button" onclick="showWsList()" style="${btn}flex:1;background:#e2e8f0;color:#334155;">↩️ رجوع</button>
        </div>
        ${wsRisenList(c).length ? `<div id="ws-rise" style="background:#fff1f2;border:2px solid #fda4af;border-radius:12px;padding:10px 12px;margin-top:10px;">
            <b style="color:#be123c;">📈 ارتفع سعرها، وانشال سعرو الخاص</b>
            ${wsRisenList(c).map(x => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;"><span style="overflow-wrap:anywhere;">${esc(x.p.name)}</span><bdi style="white-space:nowrap;"><s style="color:#64748b;">$${x.old.toFixed(2)}</s> ← <b>$${wsNormalNet(x.p, pct).toFixed(2)}</b></bdi></div>`).join('')}
            <div style="display:flex;gap:8px;margin-top:8px;"><button type="button" onclick="sendWsRise()" style="${btn}flex:2;background:#15803d;color:#fff;">📲 خبّرو عالواتساب</button><button type="button" onclick="clearWsRise()" style="${btn}flex:1;background:#e2e8f0;color:#334155;">✅ خلص، شيل التنبيه</button></div></div>` : ''}
        ${head('⭐ أسعارو وشو بياخد عادةً')}
        <input type="text" id="ws-price-search" autocomplete="off" placeholder="🔎 ضيف سعر لصنف: اسمو أو الباركود" oninput="renderWsPriceSearch()" onkeydown="if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); }" style="width:100%;padding:9px;border:2px solid #cbd5e1;border-radius:10px;font-family:inherit;box-sizing:border-box;">
        <div id="ws-price-found"></div>
        <div id="ws-price-list">${[...own, ...usual].map(id => wsPriceRow(c, id, bought.get(id))).join('') || '<p style="color:#64748b;text-align:center;">ما في شي بعد. غيّر سعر صنف بفاتورتو وبينحفظ لحالو</p>'}</div>
        ${head('🧾 آخر فواتيرو <small style="color:#64748b;font-weight:600;">(المعروفة على هالجهاز)</small>')}
        ${sales.slice(0, 15).map((s, i) => `<div style="display:flex;gap:6px;"><button type="button" class="ws-inv" onclick="showWsInvoice(${i})" style="${btn}display:flex;justify-content:space-between;width:100%;background:#f8fafc;border:1px solid #e2e8f0;margin-bottom:4px;color:#1e293b;"><span>${new Date(s.date).toLocaleDateString('ar-LB', { day: '2-digit', month: '2-digit', year: 'numeric' })} · ${(s.items || []).length} أصناف${s.debt && s.debt.amountUSD > 0 ? ' · 📒 دين' : ''}</span><bdi>$${(Number(s.totalUSD) || 0).toFixed(2)}</bdi></button><button type="button" title="احفظ أسعار هالفاتورة كأسعار خاصة إلو" onclick="saveWsInvoicePrices(${i})" style="${btn}flex:none;margin-bottom:4px;background:#fef3c7;color:#92400e;">⭐ احفظ أسعارها</button></div>`).join('') || `<p style="color:#64748b;text-align:center;">${wsInfo.sales ? 'ما في فواتير' : '⏳'}</p>`}`;
}
function showWsInvoice(i) {
    const s = wsInfo.sales && wsInfo.sales[i];
    if (!s) return;
    (window.archivedInvoicesCache = window.archivedInvoicesCache || {})[90000 + i] = s; // أرقام بعيدة عن لائحة المراجعة
    showInvoiceItems(90000 + i);
}
// ⭐ أسعار فاتورة قديمة (بعد الخصم) → أسعار خاصة للزبون
function saveWsInvoicePrices(i) {
    const s = wsInfo.sales && wsInfo.sales[i], c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id);
    if (!s || !c) return;
    const items = s.items || [], sum = items.reduce((n, it) => n + (Number(it.price) || 0) * (Number(it.qty) || 0), 0);
    const k = sum > 0 ? Math.min(1, (Number(s.totalUSD) || 0) / sum) : 1, changes = new Map();
    items.forEach(it => {
        const p = !it.isManual && !(it.grams > 0) && it.productId ? wsLiveProduct(it.productId) : null, net = (Number(it.price) || 0) * k;
        if (!p || !(net > 0) || ProductSync.looseGrams(p) > 0) return;
        const old = wsSpecial(c, p.id);
        if (Math.abs(net - (old || wsNormalNet(p, c.extraDiscount))) >= 0.0005) changes.set(String(p.id), { id: p.id, n: p.name, p: net });
    });
    const list = [...changes.values()];
    if (!list.length) { showToast('أسعار هالفاتورة هي نفسها أسعارو هلق. اكتب السعر الخاص حد الصنف فوق', 'info'); return; }
    if (!confirm(`تحفظ هالأسعار لـ ${c.name}؟\n\n${list.slice(0, 15).map(x => `${x.n}: $${+x.p.toFixed(3)}`).join('\n')}${list.length > 15 ? `\n... و${list.length - 15} غيرهم` : ''}`)) return;
    const active = wsOwnRecord()?.id === c.id, was = active ? cart.map(cartUnitPrice) : null;
    if (!setWsPrices(c.id, list)) return;
    if (active && cart.length) { applyWholesalePricesToCart(was); renderCart(false); }
    showToast(`⭐ انحفظ ${list.length === 1 ? 'سعر خاص' : list.length + ' أسعار خاصة'} لـ ${c.name}`, 'success');
    renderWsInfo();
}
const wsLiveProduct = id => (typeof productIdIndex !== 'undefined' && productIdIndex.get(String(id).trim())) || null;
function wsPriceRow(c, id, b) {
    const p = wsLiveProduct(id), v = c.prices && c.prices[id], own = wsSpecial(c, id), arg = encodeURIComponent(id).replace(/'/g, '%27');
    if (!p && !own) return '';
    if (p && ProductSync.looseGrams(p) > 0) return '';
    const cost = p ? Number(p.cost) || 0 : 0;
    return `<div class="ws-price" style="display:flex;align-items:center;gap:8px;border-bottom:1px solid #e2e8f0;padding:6px 0;">
        <div style="flex:1;min-width:0;"><b style="overflow-wrap:anywhere;">${escapeQuickHtml((p && p.name) || v.n || 'صنف')}</b><div style="font-size:.78rem;color:#64748b;">${p ? `سعرو العادي <bdi>$${wsNormalNet(p, c.extraDiscount).toFixed(2)}</bdi>` : 'الصنف ما عاد موجود'}${b ? ` · أخد <bdi>${Math.round(b.qty * 1000) / 1000}</bdi>` : ''}${own && cost > 0 && own < cost - 0.005 ? ' · <b style="color:#dc2626;">🔻 تحت الكلفة</b>' : ''}</div></div>
        <bdi style="font-weight:800;">$ <input type="number" min="0" step="any" value="${own ? +own.toFixed(3) : ''}" placeholder="—" aria-label="سعرو الخاص بالدولار" onchange="saveWsPrice('${arg}', this.value)" onkeydown="if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); this.blur(); }" style="width:78px;padding:7px;border:2px solid ${own ? '#f59e0b' : '#cbd5e1'};border-radius:8px;text-align:center;font-family:inherit;font-weight:800;"></bdi>
        <button type="button" title="رجّعو للسعر العادي" onclick="saveWsPrice('${arg}', '')" style="visibility:${own ? 'visible' : 'hidden'};border:none;background:#fff1f2;color:#be123c;border-radius:8px;width:32px;height:32px;cursor:pointer;">✕</button></div>`;
}
function renderWsPriceSearch() {
    const q = document.getElementById('ws-price-search').value.trim().toLowerCase(), box = document.getElementById('ws-price-found');
    const c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id);
    if (!c || q.length < 2) { box.innerHTML = ''; return; }
    const words = q.split(/\s+/), hits = [];
    const exact = products.find(p => String(p.barcode || '').toLowerCase() === q);
    if (exact) hits.push(exact);
    for (const p of products) {
        if (hits.length >= 6) break;
        const n = String(p.name || '').toLowerCase();
        if (p !== exact && words.every(w => n.includes(w))) hits.push(p);
    }
    box.innerHTML = `<div style="background:#eff6ff;border-radius:10px;padding:2px 10px;margin-top:4px;">${hits.map(p => wsPriceRow(c, String(p.id)) || `<div style="padding:6px 0;color:#64748b;">⚖️ ${escapeQuickHtml(p.name)}: بينباع بالوزن، سعرو من نافذة الميزان</div>`).join('') || '<div style="padding:6px 0;color:#64748b;">ما لقينا هالصنف</div>'}</div>`;
}
function saveWsPrice(arg, raw) {
    const id = decodeURIComponent(arg), c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id), p = wsLiveProduct(id), val = String(raw).trim() === '' ? 0 : parseFloat(raw);
    if (!c) return;
    if (!(val >= 0)) { showToast('⚠️ السعر مش مظبوط', 'warning'); renderWsInfo(); return; }
    // فاتورتو مفتوحة: السطر اللي سعرو تلقائي بيتغيّر معها
    const active = wsOwnRecord()?.id === c.id, was = active ? cart.map(cartUnitPrice) : null;
    if (!setWsPrices(c.id, [{ id, n: (p && p.name) || c.prices?.[id]?.n, p: val }])) return;
    if (active && cart.length) { applyWholesalePricesToCart(was); renderCart(false); }
    checkWsRises();
    showToast(val > 0 ? `⭐ سعرو الخاص صار $${+val.toFixed(3)}` : 'رجع للسعر العادي', 'success');
    const y = document.querySelector('#wholesaleModal .modal-content').scrollTop;
    renderWsInfo();
    document.querySelector('#wholesaleModal .modal-content').scrollTop = y;
}

// ============================================================
// 🗂️ أرشيف الفواتير على الجهاز (IndexedDB، آخر 400 يوم): المراجعة بتشتغل بلا نت وبلا قراءات Firebase
// ============================================================
// مرتجع من النسخ القديمة: رقمه عالجهاز غير رقمه بالسحابة. الجديد إلو نفس الرقم بالمحلّين
const isOldRefund = s => !!s.isRefund && /^RET-/.test(s.invoiceNumber || '') && !/-R[0-9A-Z]{10,}$/.test(s.invoiceNumber);
const InvoiceStore = (() => {
    const KEEP_DAYS = 400;
    let dbp = null;
    const open = () => dbp || (dbp = new Promise((res, rej) => {
        const t = setTimeout(() => rej(new Error('idb timeout')), 4000);
        const r = indexedDB.open('stopshop_invoices_v1', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('inv', { keyPath: 'invoiceNumber' }).createIndex('date', 'date');
        r.onsuccess = () => { clearTimeout(t); res(r.result); };
        r.onerror = () => { clearTimeout(t); rej(r.error); };
    }).catch(e => { dbp = null; throw e; }));
    async function put(list) {
        list = (list || []).filter(s => s && s.invoiceNumber && s.date);
        if (!list.length) return;
        try {
            const d = await open();
            await new Promise((res, rej) => {
                const tx = d.transaction('inv', 'readwrite'), st = tx.objectStore('inv');
                list.forEach(s => st.put(s));
                tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error);
            });
        } catch (e) { console.warn('invoice store', e); }
    }
    // الأحدث أول شي. from/to بصيغة ISO
    async function query(from, to, max) {
        const out = [];
        try {
            const d = await open();
            await new Promise((res, rej) => {
                const rq = d.transaction('inv').objectStore('inv').index('date').openCursor(IDBKeyRange.bound(from, to, false, true), 'prev');
                rq.onsuccess = () => { const c = rq.result; if (!c || out.length >= max) return res(); out.push(c.value); c.continue(); };
                rq.onerror = () => rej(rq.error);
            });
        } catch (e) { console.warn('invoice store', e); }
        return out;
    }
    // كل الفواتير المعروفة على هالجهاز: الأرشيف + سجل آخر 7 أيام + اللي لسا بالطابور
    async function list(fromDate, toDate, max = 5000) {
        const from = (fromDate || new Date(0)).toISOString(), to = (toDate || new Date(Date.now() + 86400000)).toISOString();
        const map = new Map((await query(from, to, max)).map(s => [s.invoiceNumber, s]));
        const inRange = s => s && s.invoiceNumber && s.date >= from && s.date < to;
        getLocalSalesJournal().filter(inRange).forEach(s => { if (!map.has(s.invoiceNumber)) map.set(s.invoiceNumber, s); });
        (typeof getOfflineQueue === 'function' ? getOfflineQueue() : []).forEach(q => {
            const p = q && q.invoicePayload;
            if (inRange(p)) map.set(p.invoiceNumber, { ...(map.get(p.invoiceNumber) || p), pending: true });
        });
        // المرتجع إلو رقم مختلف محلياً عن السحابة: منخلّي نسخة وحدة
        const key = s => `${s.refundOf}|${Number(s.totalUSD).toFixed(2)}`;
        const cloudRef = new Set([...map.values()].filter(s => s.cloud && isOldRefund(s)).map(key));
        return [...map.values()].filter(s => !(!s.cloud && isOldRefund(s) && cloudRef.has(key(s))))
            .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, max);
    }
    // فاتورة من مجموعة sales بالسحابة → نفس شكل المحلي
    function fromCloud(doc) {
        const d = doc.data(), dt = d.date ? new Date(d.date) : (d.time && d.time.toDate ? d.time.toDate() : null);
        if (!dt || isNaN(dt)) return null;
        return {
            invoiceNumber: String(d.invoiceNumber || doc.id), saleType: d.saleType || 'retail', employee: d.employee || '',
            totalUSD: Number(d.totalUSD) || 0, totalLBP: Number(d.totalLBP) || 0, discountUSD: Number(d.discountUSD) || 0,
            customerPhone: d.customerPhone || '', wholesaleName: (d.wholesaleCustomer && d.wholesaleCustomer.name) || '',
            paymentMeta: compactPayment(d.paymentMeta), debt: d.debt || null,
            isRefund: !!d.isRefund, refundOf: d.refundOf || '', addOnTo: d.addOnTo || '', date: dt.toISOString(), cloud: true,
            ...(d.refunded || d.returnedQty ? { refunded: !!d.refunded, returnedQty: d.returnedQty || {}, refundedUSD: Number(d.refundedUSD) || 0 } : {}),
            items: (d.items || []).map(i => ({ name: i.name || '', qty: Number(i.qty) || 1, price: Number(i.price) || 0, barcode: i.barcode || '',
                productId: i.productId || i.id || '', cost: Number(i.cost) || 0, isManual: !!i.isManual, ...(i.grams > 0 ? { grams: Number(i.grams) } : {}), ...(i.line >= 0 ? { line: i.line } : {}) }))
        };
    }
    async function start() {
        await put(getLocalSalesJournal());
        try {
            const d = await open();
            const rq = d.transaction('inv', 'readwrite').objectStore('inv').index('date')
                .openCursor(IDBKeyRange.upperBound(new Date(Date.now() - KEEP_DAYS * 86400000).toISOString()));
            rq.onsuccess = () => { const c = rq.result; if (c) { c.delete(); c.continue(); } };
        } catch (e) { console.warn('invoice store', e); }
    }
    async function remove(num) {
        try {
            const d = await open();
            await new Promise((res, rej) => { const tx = d.transaction('inv', 'readwrite'); tx.objectStore('inv').delete(num); tx.oncomplete = res; tx.onerror = tx.onabort = () => rej(tx.error); });
        } catch (e) { console.warn('invoice store', e); }
    }
    return { put, list, fromCloud, start, remove };
})();

// ============================================================
// تشغيل
// ============================================================
function startPosExtras() {
    InvoiceStore.start();
    try { startDebts(); } catch (e) { console.warn(e); }
    if (!document.getElementById('x-extras-style')) {
        const st = document.createElement('style');
        st.id = 'x-extras-style';
        st.textContent = '@keyframes xPulse{0%,100%{transform:scale(1)}50%{transform:scale(1.06);box-shadow:0 0 0 6px rgba(37,99,235,.25)}}';
        document.head.appendChild(st);
    }
    try { startOffersListener(); } catch (e) { console.warn(e); }
    try { startWebOrdersWatcher(); } catch (e) { console.warn(e); }
    setTimeout(showNotifPermissionHint, 4000);
    setTimeout(checkBackupReminder, 8000);
}
