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
let debtCache = [];

// من حاسبة الدفع: الزبون ما دفع (أو دفع جزء) → الباقي بيصير دين عليه
// 📒 الدين بيتسجّل بالاسم أو بالرقم: الحساب بالرقم مفتاحو الرقم، وبالاسم بس مفتاحو "n_" + الاسم
function xNormName(n) { return String(n || '').trim().replace(/\s+/g, ' ').toLowerCase(); }
function xDebtKeyForName(n) { return 'n_' + xNormName(n).replace(/[\/.#$\[\]]/g, '-').slice(0, 80); }
function xDebtKey(d) { return String((d && (d.key || d.phone)) || ''); }
function xDebtLabel(d) { return (d && (d.name || d.phone)) || '-'; }
function xEnsureDebtCache() {
    if (!debtCache.length) { try { debtCache = JSON.parse(localStorage.getItem('stopshop_debts_cache_v1') || '[]'); } catch (e) {} }
}
function xFindDebtByName(name) {
    const n = xNormName(name);
    if (!n) return null;
    return debtCache.find(d => xNormName(d.name) === n) || null;
}
// بيرجع { key, phone, name, existing } أو null إذا لغى
async function xPickDebtCustomer(opts = {}) {
    xEnsureDebtCache();
    let phone = opts.noAuto ? '' : ((document.getElementById('customer-phone')?.value || '').trim() || (wholesaleCustomer && wholesaleCustomer.phone) || '');
    let name = opts.noAuto ? '' : ((wholesaleCustomer && wholesaleCustomer.name) || '');
    if (!phone && !name) {
        const raw = prompt('📒 اسم الزبون (أو رقم تلفونو إذا بدك):', '');
        if (raw === null || !raw.trim()) return null;
        const asPhone = xCleanPhone(raw);
        if (/^[\d\s+\-()]+$/.test(raw.trim()) && xValidPhone(asPhone)) phone = asPhone;
        else name = raw.trim().slice(0, 60);
    }
    let key, existing = null;
    if (phone) {
        phone = xCleanPhone(phone);
        if (!xValidPhone(phone)) { alert('رقم التلفون مش صحيح'); return null; }
        key = phone;
        existing = debtCache.find(d => xDebtKey(d) === key) || null;
    } else {
        // في حساب بنفس الاسم؟ منكمّل عليه (حتى لو كان مسجّل برقم)
        existing = xFindDebtByName(name);
        key = existing ? xDebtKey(existing) : xDebtKeyForName(name);
        if (existing && existing.phone) phone = existing.phone;
    }
    if (navigator.onLine) {
        try {
            const snap = await Promise.race([db.collection('debts').doc(key).get(), new Promise(r => setTimeout(() => r(null), 4000))]);
            if (snap && snap.exists) existing = { key, ...snap.data() };
        } catch (e) { console.warn('debt lookup', e); }
    }
    name = name || (existing && existing.name) || '';
    if (!name && !opts.skipNameAsk) {
        const n = prompt('اسم الزبون (لتعرفو بالدفتر):', '');
        if (n === null) return null;
        name = n.trim().slice(0, 60);
    }
    return { key, phone: phone || '', name, existing };
}

async function payAsDebt() {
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
    const who = await xPickDebtCustomer();
    if (!who) return;
    const { key, phone, existing } = who;
    const name = who.name;

    // شو دفع (دولار + ليرة) وشو ناقصو — نفس حساب شاشة الدفع
    const st = typeof getCalcPaymentState === 'function' ? getCalcPaymentState() : null;
    const paidUSD = st ? st.paidUSD : Math.max(0, parseFloat(document.getElementById('modalReceivedUSD')?.value) || 0);
    const debtAmt = st ? (st.hasInput ? st.shortUSD : xRound2(totals.totalUSD)) : xRound2(totals.totalUSD - paidUSD);
    const debtLBP = st ? (st.hasInput ? st.shortLBP : st.dueLBP) : xLBP(debtAmt);
    if (debtAmt <= 0) { alert('المبلغ المدفوع بيغطّي الفاتورة — ما في دين.'); return; }
    const oldBal = Number(existing && existing.balanceUSD) || 0;
    const newBal = xRound2(oldBal + debtAmt);
    const paidTxt = st && st.hasInput
        ? [st.usdIn > 0 ? `$${st.usdIn.toFixed(2)}` : '', st.lbpIn > 0 ? `${st.lbpIn.toLocaleString()} ل.ل` : ''].filter(Boolean).join(' + ')
        : '';
    const msg = `📒 دين على: ${name || phone}${phone && name ? ` (${phone})` : ''}${existing ? '' : '  🆕 حساب جديد'}\n\n` +
        `الفاتورة: ${(st ? st.dueLBP : xLBP(totals.totalUSD)).toLocaleString()} ل.ل ($${(st ? st.dueUSD : totals.totalUSD).toFixed(2)})\n` +
        (paidTxt ? `دفع هلق: ${paidTxt}\n` : 'ما دفع شي\n') +
        `الباقي دين: ${debtLBP.toLocaleString()} ل.ل ($${debtAmt.toFixed(2)})\n\n` +
        `حسابو القديم: $${oldBal.toFixed(2)} ← الجديد: $${newBal.toFixed(2)} (${xLBP(newBal).toLocaleString()} ل.ل)\n\n` +
        `OK = سجّل واطبع الفاتورة`;
    if (!confirm(msg)) return;

    window.pendingDebtSale = { key, phone, name, amountUSD: debtAmt };
    lastPaymentMeta = {
        method: wholesaleCustomer ? 'Wholesale Debt' : 'Debt',
        receivedUSD: paidUSD,
        receivedCashUSD: st ? st.usdIn : paidUSD,
        receivedLBP: st ? st.lbpIn : 0,
        changeUSD: 0, changeLBP: 0,
        debtUSD: debtAmt, debtLBP, debtName: name, debtPhone: phone,
        debtOldBalanceUSD: oldBal, debtNewBalanceUSD: newBal
    };
    const idx = debtCache.findIndex(d => xDebtKey(d) === key);
    const updated = { key, phone, name, balanceUSD: newBal, lastAt: new Date().toISOString(), entries: (existing && existing.entries) || [] };
    if (idx >= 0) debtCache[idx] = updated; else debtCache.push(updated);
    try { localStorage.setItem('stopshop_debts_cache_v1', JSON.stringify(debtCache)); } catch (e) {}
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

async function openDebtBook() {
    const modal = xModal('debtBookModal', '📒 دفتر الديون', `
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <input id="debt-search" placeholder="🔍 فتّش بالاسم أو الرقم..." style="${X_INPUT}flex:1;min-width:180px;" oninput="renderDebtBook()">
            <button type="button" onclick="addManualDebt()" style="${X_BTN}background:#7c3aed;">➕ دين يدوي / قديم</button>
            <button type="button" onclick="loadDebtBook(true)" style="${X_BTN}background:#475569;">🔄 تحديث</button>
        </div>
        <div id="debt-summary" style="margin-bottom:8px;font-weight:bold;color:#334155;"></div>
        <div id="debt-list"><p style="text-align:center;color:#64748b;">جاري التحميل...</p></div>`, 860);
    setTimeout(() => modal.querySelector('#debt-search')?.focus(), 50);
    await loadDebtBook(false);
}

async function loadDebtBook(force) {
    try {
        if (!navigator.onLine) throw new Error('offline');
        const snap = await db.collection('debts').where('balanceUSD', '>', 0).get();
        debtCache = snap.docs.map(d => { const x = d.data() || {}; return { ...x, key: d.id, phone: x.phone !== undefined ? String(x.phone || '') : (d.id.startsWith('n_') ? '' : d.id) }; });
        try { localStorage.setItem('stopshop_debts_cache_v1', JSON.stringify(debtCache)); } catch (e) {}
    } catch (e) {
        try { debtCache = JSON.parse(localStorage.getItem('stopshop_debts_cache_v1') || '[]'); } catch (_) { debtCache = []; }
        if (force || e.message === 'offline') showToast('📴 عم نعرض آخر نسخة محفوظة من الدفتر', 'warning');
    }
    renderDebtBook();
}

function renderDebtBook() {
    const list = document.getElementById('debt-list');
    if (!list) return;
    const q = (document.getElementById('debt-search')?.value || '').trim().toLowerCase();
    const rows = debtCache
        .filter(d => (Number(d.balanceUSD) || 0) > 0.009)
        .filter(d => !q || String(d.name || '').toLowerCase().includes(q) || String(d.phone || '').includes(q))
        .sort((a, b) => (Number(b.balanceUSD) || 0) - (Number(a.balanceUSD) || 0));
    const total = debtCache.reduce((s, d) => s + Math.max(0, Number(d.balanceUSD) || 0), 0);
    const sum = document.getElementById('debt-summary');
    if (sum) sum.innerHTML = `مجموع الديون: ${xMoney(total)} — ${debtCache.filter(d => d.balanceUSD > 0.009).length} زبون`;
    list.innerHTML = rows.length ? `
        <table class="report-table" style="width:100%;">
            <thead><tr><th>الزبون</th><th>الرقم</th><th>الدين</th><th>آخر حركة</th><th></th></tr></thead>
            <tbody>${rows.map(d => `
                <tr>
                    <td><b>${xEsc(xDebtLabel(d))}</b></td>
                    <td style="direction:ltr;">${d.phone ? xEsc(d.phone) : '<span style="color:#94a3b8;">—</span>'}</td>
                    <td style="color:#7c3aed;font-weight:900;">${xMoney(d.balanceUSD)}</td>
                    <td>${xFmtDate(d.lastAt)}</td>
                    <td style="white-space:nowrap;">
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="openAddDebt(this.dataset.k)" style="${X_BTN}background:#7c3aed;">➕ زيد دين</button>
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="payDebt(this.dataset.k)" style="${X_BTN}background:#16a34a;">💰 تسديد</button>
                        <button type="button" data-k="${xEsc(xDebtKey(d))}" onclick="showDebtHistory(this.dataset.k)" style="${X_BTN}background:#475569;">📜 التفاصيل</button>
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

async function payDebt(key) {
    const d = debtCache.find(x => xDebtKey(x) === key);
    const phone = d ? d.phone : '';
    if (!d) return;
    const bal = Number(d.balanceUSD) || 0;
    const raw = prompt(`💰 تسديد من ${xDebtLabel(d)}\nالدين: $${bal.toFixed(2)} (${xLBP(bal).toLocaleString()} ل.ل)\n\nاكتب المبلغ بالدولار (مثلاً 10)\nأو بالليرة (مثلاً 500000):`, bal.toFixed(2));
    if (raw === null) return;
    const amt = xParseAmount(raw);
    if (!amt) { alert('مبلغ مش صحيح'); return; }
    let usd = amt.usd;
    if (usd > bal + 0.009) {
        if (!confirm(`المبلغ ($${usd.toFixed(2)}) أكبر من الدين. منسجّل $${bal.toFixed(2)} بس (والباقي رجّعو للزبون). ماشي؟`)) return;
        usd = xRound2(bal);
    }
    if (!confirm(`تأكيد: قبضت $${usd.toFixed(2)}${amt.isLBP ? ` (${amt.lbp.toLocaleString()} ل.ل)` : ''} من ${xDebtLabel(d)}؟`)) return;
    if (!navigator.onLine) { showToast('📴 لازم يكون في إنترنت لتسجيل التسديد', 'error'); return; }

    try {
        const ref = db.collection('debts').doc(key);
        const left = await db.runTransaction(async tx => {
            const s = await tx.get(ref);
            if (!s.exists) throw new Error('الزبون مش موجود بالدفتر');
            const dd = s.data() || {};
            const cur = Number(dd.balanceUSD) || 0;
            const pay = Math.min(usd, cur);
            const next = Math.max(0, xRound2(cur - pay));
            const entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [];
            entries.push({ type: 'payment', amountUSD: -xRound2(pay), lbp: amt.isLBP ? amt.lbp : 0, at: new Date().toISOString(), employee: currentEmployee });
            tx.update(ref, { balanceUSD: next, entries, lastAt: new Date().toISOString(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
            return { next, pay, entries };
        });
        recordShiftSale({ kind: 'debt_payment', employee: currentEmployee, phone, debtName: d.name || '', amountUSD: left.pay, method: 'Cash', date: new Date().toISOString() });
        d.balanceUSD = left.next;
        d.entries = left.entries;
        d.lastAt = new Date().toISOString();
        renderDebtBook();
        showToast(`✅ انسجّل التسديد $${left.pay.toFixed(2)} — باقي عليه $${left.next.toFixed(2)}`, 'success');
        if (phone && confirm('بدك تبعتلو رسالة واتساب بالتسديد والرصيد الباقي؟')) {
            window.open(xWhatsAppUrl(phone, `مرحبا ${d.name || ''} 👋\nوصلنا منك $${left.pay.toFixed(2)} — شكراً 🙏\nالباقي على حسابك عند Stop & Shop: $${left.next.toFixed(2)} (${xLBP(left.next).toLocaleString()} ل.ل)`), '_blank');
        }
    } catch (e) {
        console.error('payDebt', e);
        showToast('⚠️ ما انسجّل التسديد: ' + (e.message || e), 'error');
    }
}

async function addManualDebt() {
    if (!(await verifyReportsArchivePin())) return;
    if (!navigator.onLine) { showToast('📴 لازم يكون في إنترنت', 'error'); return; }
    const who = await xPickDebtCustomer({ noAuto: true });
    if (!who) return;
    const { key, phone } = who;
    const name = who.name;
    const amt = xParseAmount(prompt(`قيمة الدين على ${name || phone} (بالدولار، أو بالليرة إذا رقم كبير):`, ''));
    if (!amt) return;
    const note = (prompt('ملاحظة (اختياري):', 'دين قديم من الدفتر') || '').slice(0, 120);
    try {
        const ref = db.collection('debts').doc(key);
        await db.runTransaction(async tx => {
            const s = await tx.get(ref);
            const dd = s.exists ? (s.data() || {}) : {};
            const entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [];
            entries.push({ type: 'manual', amountUSD: amt.usd, note, at: new Date().toISOString(), employee: currentEmployee });
            tx.set(ref, {
                phone, name: name || dd.name || '',
                balanceUSD: xRound2((Number(dd.balanceUSD) || 0) + amt.usd),
                entries, lastAt: new Date().toISOString(),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
        });
        showToast(`📒 انضاف دين $${amt.usd.toFixed(2)} على ${name || phone}`, 'success');
        loadDebtBook(true);
    } catch (e) {
        showToast('⚠️ ما انحفظ: ' + (e.message || e), 'error');
    }
}

// ➕ زيادة دين مباشرة على زبون موجود بالدفتر، مع تفاصيل شو أخد
function openAddDebt(key) {
    const d = debtCache.find(x => xDebtKey(x) === key);
    if (!d) return;
    const wrap = xModal('addDebtModal', `➕ زيادة دين على ${xEsc(xDebtLabel(d))}`, `
        <div style="font-weight:bold;margin-bottom:10px;">الدين هلق: <span style="color:#7c3aed;">${xMoney(d.balanceUSD)}</span></div>
        <label for="add-debt-amount" style="font-weight:bold;font-size:.88rem;">المبلغ</label>
        <div style="display:flex;gap:8px;margin:3px 0 10px;">
            <input id="add-debt-amount" type="text" inputmode="decimal" autocomplete="off" oninput="previewAddDebt()" style="${X_INPUT}flex:1;font-size:1.1rem;font-weight:bold;">
            <select id="add-debt-cur" onchange="previewAddDebt()" style="${X_INPUT}font-weight:bold;"><option value="lbp">ل.ل</option><option value="usd">$</option></select>
        </div>
        <label for="add-debt-note" style="font-weight:bold;font-size:.88rem;">التفاصيل (شو أخد؟)</label>
        <textarea id="add-debt-note" rows="3" maxlength="200" placeholder="مثلاً: 2 خبز، 1 لبنة، دخان" style="${X_INPUT}width:100%;margin:3px 0 10px;resize:vertical;"></textarea>
        <div id="add-debt-preview" style="background:#f5f3ff;border:1px solid #ddd6fe;border-radius:10px;padding:9px 12px;font-weight:bold;margin-bottom:10px;">اكتب المبلغ</div>
        <button type="button" id="add-debt-save" onclick="saveAddDebt()" style="${X_BTN}background:#7c3aed;width:100%;padding:11px;font-size:.95rem;">💾 سجّل الدين</button>
        <p style="font-size:.78rem;color:#64748b;margin:8px 0 0;">💡 من هون بيتسجّل المبلغ بس، والكميات ما بتنقص من المخزون. إذا عم ياخد أغراض هلق، امسحها عالكاشير واكبس "عالدفتر": بتنزاد على نفس الحساب.</p>`, 460);
    wrap.dataset.key = key;
    setTimeout(() => wrap.querySelector('#add-debt-amount')?.focus(), 50);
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

function previewAddDebt() {
    const box = document.getElementById('add-debt-preview'), wrap = document.getElementById('addDebtModal');
    const d = wrap && debtCache.find(x => xDebtKey(x) === wrap.dataset.key);
    if (!box || !d) return;
    const a = readAddDebt();
    box.innerHTML = a ? `زيادة: ${xMoney(a.usd)}<br>بيصير عليه: <span style="color:#7c3aed;">${xMoney((Number(d.balanceUSD) || 0) + a.usd)}</span>` : 'اكتب المبلغ';
}

let addDebtBusy = false;
async function saveAddDebt() {
    const wrap = document.getElementById('addDebtModal');
    const d = wrap && debtCache.find(x => xDebtKey(x) === wrap.dataset.key);
    if (!d || addDebtBusy) return;
    const a = readAddDebt(), note = document.getElementById('add-debt-note').value.trim().replace(/\s*\n\s*/g, '، ').slice(0, 200);
    if (!a) { showToast('⚠️ اكتب المبلغ صح', 'warning'); document.getElementById('add-debt-amount').focus(); return; }
    if (a.usd > 1000 && !confirm(`المبلغ كبير: $${a.usd.toFixed(2)} (${xLBP(a.usd).toLocaleString()} ل.ل). متأكد؟`)) return;
    if (!navigator.onLine) { showToast('📴 لازم يكون في إنترنت لتسجيل الدين', 'error'); return; }
    addDebtBusy = true;
    const btn = document.getElementById('add-debt-save');
    try {
        if (!(await verifyReportsArchivePin())) return;
        btn.disabled = true; btn.textContent = '⏳ عم ينحفظ...';
        const ref = db.collection('debts').doc(xDebtKey(d)), at = new Date().toISOString();
        const saved = await db.runTransaction(async tx => {
            const s = await tx.get(ref), dd = s.exists ? (s.data() || {}) : {};
            const entries = Array.isArray(dd.entries) ? dd.entries.slice(-79) : [];
            entries.push({ type: 'manual', amountUSD: a.usd, lbp: a.lbp, note, at, employee: currentEmployee });
            const balanceUSD = xRound2((Number(dd.balanceUSD) || 0) + a.usd);
            tx.set(ref, { phone: d.phone || '', name: d.name || dd.name || '', balanceUSD, entries, lastAt: at,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
            return { balanceUSD, entries };
        });
        Object.assign(d, saved, { lastAt: at });
        try { localStorage.setItem('stopshop_debts_cache_v1', JSON.stringify(debtCache)); } catch (e) {}
        wrap.remove();
        renderDebtBook();
        if (document.getElementById('debtHistoryModal')) showDebtHistory(xDebtKey(d));
        showToast(`📒 انزاد $${a.usd.toFixed(2)} على ${xDebtLabel(d)} — صار عليه $${saved.balanceUSD.toFixed(2)}`, 'success');
    } catch (e) {
        console.error('addDebt', e);
        showToast('⚠️ ما انحفظ الدين: ' + (e.message || e), 'error');
    } finally {
        addDebtBusy = false;
        btn.disabled = false; btn.textContent = '💾 سجّل الدين';
    }
}

// تفاصيل الحركة: شو أخد بالفاتورة، أو الملاحظة المكتوبة
function debtEntryDetails(e, sales) {
    const inv = e.type === 'sale' && sales.get(e.invoice);
    const items = inv && (inv.items || []).length ? inv.items.map(it => `${it.name || 'صنف'} × ${it.qty}`).join('، ') : (e.note || '');
    return [items && `<b>${xEsc(items)}</b>`, e.lbp > 0 && `${Number(e.lbp).toLocaleString()} ل.ل`,
        e.type === 'sale' && Number(e.totalUSD) > Number(e.amountUSD) + 0.009 && `الفاتورة $${Number(e.totalUSD).toFixed(2)}، دفع منها $${(e.totalUSD - e.amountUSD).toFixed(2)}`,
        [e.invoice && '#' + xEsc(e.invoice), e.employee && xEsc(e.employee)].filter(Boolean).join(' — ')].filter(Boolean).join('<br>');
}

async function showDebtHistory(key) {
    const d = debtCache.find(x => xDebtKey(x) === key);
    if (!d) return;
    const label = { sale: '🧾 فاتورة', payment: '💰 تسديد', manual: '✍️ يدوي', refund: '↩️ مرتجع' };
    const entries = (d.entries || []).slice().reverse();
    // أصناف الفواتير من أرشيف هالجهاز (بلا قراءات Firebase)
    const saleDates = entries.filter(e => e.type === 'sale' && e.at).map(e => new Date(e.at)).filter(t => !isNaN(t));
    const sales = new Map(saleDates.length ? (await InvoiceStore.list(new Date(Math.min(...saleDates) - 1000), null, 50000)).map(s => [s.invoiceNumber, s]) : []);
    xModal('debtHistoryModal', `📜 حساب ${xEsc(xDebtLabel(d))}`, `
        <div style="margin-bottom:8px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;gap:8px;"><span>الرصيد الحالي: <span style="color:#7c3aed;">${xMoney(d.balanceUSD)}</span></span>
            <button type="button" data-k="${xEsc(key)}" onclick="openAddDebt(this.dataset.k)" style="${X_BTN}background:#7c3aed;">➕ زيد دين</button></div>
        <table class="report-table" style="width:100%;">
            <thead><tr><th>التاريخ</th><th>الحركة</th><th>المبلغ</th><th>تفاصيل</th></tr></thead>
            <tbody>${entries.length ? entries.map(e => `
                <tr>
                    <td>${xFmtDate(e.at)}</td>
                    <td>${label[e.type] || xEsc(e.type)}</td>
                    <td style="font-weight:bold;color:${(Number(e.amountUSD) || 0) < 0 ? '#16a34a' : '#7c3aed'};">${(Number(e.amountUSD) || 0) < 0 ? '-' : '+'}$${Math.abs(Number(e.amountUSD) || 0).toFixed(2)}</td>
                    <td style="font-size:.8rem;">${debtEntryDetails(e, sales)}</td>
                </tr>`).join('') : '<tr><td colspan="4" style="text-align:center;">ما في حركات</td></tr>'}</tbody>
        </table>
        <p style="font-size:.78rem;color:#64748b;">آخر 80 حركة بس بتنعرض.</p>`, 760);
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
        } catch (e) { data.notes.push('debts: ' + e.message); data.debts = readLS('stopshop_debts_cache_v1', '[]'); }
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
        data.debts = readLS('stopshop_debts_cache_v1', '[]');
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

function startWebOrdersWatcher() {
    if (webOrdersUnsub || typeof db === 'undefined') return;
    if (!navigator.onLine) {
        window.addEventListener('online', startWebOrdersWatcher, { once: true });
        return;
    }
    // آخر 20 طلب بس: ~20 قراءة عند فتح الكاشير، وبعدها قراءة وحدة لكل طلب جديد
    webOrdersUnsub = db.collection('orders').orderBy('timestamp', 'desc').limit(20).onSnapshot(snap => {
        const allRecent = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
        window.webRecentOrders = allRecent;
        webPendingOrders = allRecent.filter(isPendingWebOrder);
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
            if (!webOrdersFirst && !seen && fresh && !ch.doc.metadata.hasPendingWrites && isPendingWebOrder(d)) notifyWebOrder(d);
        });
        webOrdersFirst = false;
        if (document.getElementById('webOrdersModal')) renderWebOrders();
    }, err => {
        console.warn('web orders watcher', err);
        webOrdersUnsub = null;
        // كان يوقف للأبد بعد أي خطأ — هلق بيرجع يحاول لحالو
        setTimeout(startWebOrdersWatcher, 30000);
    });
}

function updateWebOrdersBadge() {
    const b = document.getElementById('web-orders-badge');
    if (!b) return;
    b.textContent = webPendingOrders.length;
    b.style.display = webPendingOrders.length ? 'inline-block' : 'none';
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
    if (!webOrdersUnsub) startWebOrdersWatcher();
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
    xModal('webOrdersModal', '🌐 طلبات الموقع (لسا ما تأكدت)', `
        <button type="button" onclick="xCloseModal('webOrdersModal');openCashierDeliveries()" style="${X_BTN}background:#2563eb;width:100%;margin-bottom:10px;padding:10px;">🛵 التوصيل الجاري (قبول، تجهيز، بالطريق، وصل)</button>
        <div id="web-orders-list"></div>`, 820);
    if (!webOrdersUnsub) startWebOrdersWatcher();
    renderWebOrders();
}

function renderWebOrders() {
    const box = document.getElementById('web-orders-list');
    if (!box) return;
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
        return `<div style="border:1px solid #bfdbfe;background:#f8fbff;border-radius:10px;padding:10px;margin-bottom:10px;">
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
                <a href="index.html" target="_blank" style="${X_BTN}background:#1e293b;text-decoration:none;">✅ أكّد الطلب من لوحة الإدارة</a>
            </div>
        </div>`;
    }).join('') + '<p style="font-size:.8rem;color:#64748b;">💡 التأكيد من لوحة الإدارة بيخصم المخزون وبيحسب النقاط. ما تبيعو كمان مرة عالكاشير حتى ما ينخصم مرتين.</p>';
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
    ['receivedUSD', 'receivedCashUSD', 'receivedLBP', 'changeUSD', 'changeLBP', 'changeCashUSD', 'changeCashLBP', 'debtUSD', 'debtLBP', 'withPrevUSD', 'withPrevLBP'].forEach(k => { if (Number(m[k]) > 0) o[k] = Number(m[k]); });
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
            isManual: !!i.isManual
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
// 🗂️ أرشيف الفواتير على الجهاز (IndexedDB، آخر 400 يوم): المراجعة بتشتغل بلا نت وبلا قراءات Firebase
// ============================================================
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
        const cloudRef = new Set([...map.values()].filter(s => s.isRefund && s.cloud).map(key));
        return [...map.values()].filter(s => !(s.isRefund && !s.cloud && cloudRef.has(key(s))))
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
            items: (d.items || []).map(i => ({ name: i.name || '', qty: Number(i.qty) || 1, price: Number(i.price) || 0, barcode: i.barcode || '' }))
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
