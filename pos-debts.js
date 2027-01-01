// ============================================================
// Stop & Shop — 📒 شاشات الديون والمصاريف (بعد pos-manager.js)
// الحسابات والرفع بـ pos-extras.js، وهون الشكل بس
// ============================================================
const DB_CSS = `
.mg~.mg{backdrop-filter:none}
#debtBookModal .mg-box{height:94vh}
.db-kpis{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:8px;margin-bottom:10px}.db-kpis .mg-kpi.main{background:#5b21b6;border-color:#5b21b6}
.db-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.15fr);gap:14px;height:100%}.db-grid>div{min-height:0;display:flex;flex-direction:column}
.db-tools{display:flex;gap:8px;margin-bottom:8px}.db-tools .mg-btn{white-space:nowrap}
.db-sorts{display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap}.db-sorts button,.db-tabs button{border:1px solid #cbd5e1;background:#fff;color:#334155;border-radius:999px;padding:4px 13px;font:800 .84rem Cairo,sans-serif;cursor:pointer}.db-sorts button[aria-pressed=true],.db-tabs button[aria-pressed=true]{background:#5b21b6;border-color:#5b21b6;color:#fff}
.db-row{display:flex;align-items:center;gap:11px;width:100%;border:0;border-bottom:1px solid #eef2f7;background:none;padding:9px 12px;cursor:pointer;font-family:inherit;text-align:right}.db-row:hover{background:#faf5ff}.db-row[aria-pressed=true]{background:#ede9fe;box-shadow:inset -4px 0 0 #5b21b6}
.db-row .mg-av{width:42px;height:42px;font-size:1.05rem}.db-row>span:nth-child(2){flex:1;min-width:0}.db-row b{display:block;color:#0f172a;font-size:.98rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.db-row small{color:#526077;font-weight:700;font-size:.78rem}.db-row small.late{color:#be123c}
.db-row strong{text-align:left;color:#5b21b6;font-size:1.05rem;white-space:nowrap}.db-row strong small{display:block}.db-row.zero strong{color:#15803d;font-size:.86rem}
.db-who{background:linear-gradient(135deg,#6d28d9,#4c1d95);color:#fff;border-radius:18px;padding:13px 17px;display:flex;align-items:center;gap:13px;margin-bottom:10px}.db-who *{color:#fff}.db-who .mg-av{background:rgba(255,255,255,.2)}.db-who>div:nth-of-type(1){flex:1;min-width:0}.db-who b{font-size:1.15rem;overflow-wrap:anywhere;line-height:1.4;display:block}.db-who small{font-weight:700;font-size:.84rem}.db-who .bal{text-align:left;white-space:nowrap}.db-who .bal strong{display:block;font-size:1.7rem;font-weight:900;line-height:1.25}.db-who.ok{background:linear-gradient(135deg,#15803d,#14532d)}
.db-acts{display:grid;grid-template-columns:1.5fr 1fr 1fr 1fr;gap:8px;margin-bottom:10px}.db-acts .mg-btn{padding:10px 6px;font-size:.92rem}.db-acts .pay{background:#15803d;color:#fff;font-size:1.02rem}.db-acts .add{background:#ede9fe;color:#4c1d95}.db-acts .wa{background:#dcfce7;color:#14532d}
.db-tabs{display:flex;gap:6px;margin-bottom:8px}
.db-mv{display:flex;gap:11px;align-items:flex-start;padding:9px 13px;border-bottom:1px solid #eef2f7}.db-mv .ic{flex:none;width:34px;height:34px;border-radius:11px;background:#f1f5f9;display:flex;align-items:center;justify-content:center}.db-mv>div{flex:1;min-width:0;font-size:.83rem;font-weight:700;color:#475569;line-height:1.6;overflow-wrap:anywhere}.db-mv>div b{color:#0f172a;font-size:.92rem}.db-mv>strong{text-align:left;white-space:nowrap;color:#5b21b6}.db-mv>strong.m{color:#15803d}.db-mv>strong small{display:block;color:#526077;font-size:.75rem;font-weight:700}.db-mv .lnk{border:0;background:none;padding:0;color:#0e7490;font:800 .82rem Cairo,sans-serif;cursor:pointer;text-decoration:underline}
.db-back{display:none}
.db-3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;text-align:center}.db-3 .mg-kpi{padding:8px 6px}.db-3 .to{background:#ede9fe;border-color:#c4b5fd}.db-3 .to.ok{background:#dcfce7;border-color:#86efac}
.db-amt{display:flex;gap:8px;margin:4px 0 10px}.db-amt input{flex:1;min-width:0;font-size:1.55rem;font-weight:900;text-align:center;direction:ltr;padding:7px}.db-amt select{width:84px;font-size:1.05rem}
.db-lb{font-weight:800;color:#334155;font-size:.9rem}
.db-how{display:flex;gap:8px;margin-bottom:11px}.db-how button{flex:1;border:2px solid var(--c);background:#fff;color:var(--c);border-radius:12px;padding:8px;font:800 .95rem Cairo,sans-serif;cursor:pointer}.db-how button[aria-pressed=true]{background:var(--c);color:#fff}
.db-back-cash{background:#fff1f2;border:1px solid #fda4af;color:#9f1239;border-radius:12px;padding:8px 12px;font-weight:900;text-align:center;margin-top:8px;font-size:1.05rem}
.ex-cats{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:5px 0 11px}.ex-cats button{border:1.5px solid #e2e8f0;border-radius:14px;background:#fff;padding:9px 4px;font:800 .84rem Cairo,sans-serif;color:#334155;cursor:pointer}.ex-cats button span{display:block;font-size:1.35rem;line-height:1.5}.ex-cats button[aria-pressed=true]{background:#fff7ed;border-color:#b45309;box-shadow:0 0 0 2px rgba(180,83,9,.2);color:#7c2d12}
@media(max-width:820px){#debtBookModal .mg-box{height:100vh}.db-grid{grid-template-columns:1fr}.db-grid>.db-det{display:none}.db-grid.one>.db-det{display:flex}.db-grid.one>.db-lst{display:none}.db-back{display:inline-block;margin-bottom:8px;align-self:flex-start}.db-acts{grid-template-columns:1fr 1fr}.db-acts .pay{grid-column:1/-1}.db-tools{flex-wrap:wrap}.db-tools input{flex:1 0 100%}.db-kpis{grid-template-columns:1fr 1fr}.db-kpis .main{grid-column:1/-1}.ex-cats{grid-template-columns:repeat(2,1fr)}}`;
{ const st = document.createElement('style'); st.textContent = DB_CSS; document.head.appendChild(st); }

const debtView = { key: '', sort: 'big', tab: 'all', sales: new Map(), for: '' };
const debtOwes = d => (Number(d.balanceUSD) || 0) > 0.009;
const debtDays = at => { const t = Date.parse(at); return t ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };
const debtAgo = n => n === null ? '' : n === 0 ? 'اليوم' : n === 1 ? 'مبارح' : n === 2 ? 'من يومين' : n < 11 ? `من ${n} أيام` : `من ${n} يوم`;
const debtWhen = at => { const t = new Date(at); return isNaN(t) ? '' : `<bdi>${t.toLocaleDateString('en-GB')}</bdi> ${mgTime(t)}`; };
const debtAv = d => { const n = xDebtLabel(d).trim(); let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) % 997; return `<span class="mg-av" style="--c:${MG_AV[h % MG_AV.length]}">${xEsc([...n][0] || '?')}</span>`; };
// أقدم شي بعدو مش مدفوع، وقديش منو صار إلو أكتر من شهر
function debtAge(d) {
    const { bills, old } = unpaidBills(d), at = old > 0.009 ? (d.entries || []).map(e => e.at).filter(Boolean).sort()[0] : bills.length ? bills[0].e.at : '';
    const late = bills.reduce((n, b) => n + (debtDays(b.e.at) > 30 ? b.left : 0), 0) + (debtDays(at) > 30 ? old : 0);
    return { days: debtDays(at), late: xRound2(late) };
}

function openDebtBook(key) {
    Object.assign(debtView, { key: key || '', sort: 'big', tab: 'all', for: '' });
    const w = mgModal('debtBookModal', 'book', 'دفتر الديون', 'اختار الزبون، وحسابو كلو بيطلع حدّو', `<div class="db-grid ${key ? 'one' : ''}">
        <div class="db-lst"><div id="debt-summary" class="db-kpis"></div>
            <div class="db-tools"><input id="debt-search" class="mg-in" autocomplete="off" placeholder="🔎 اسم الزبون أو رقمو" oninput="debtSearched()"><button type="button" class="mg-btn" style="background:#5b21b6;color:#fff;" onclick="addManualDebt()">➕ دين جديد</button><button type="button" class="mg-btn" onclick="printDebtReport()" aria-label="طباعة تقرير الديون" title="طباعة تقرير الديون">🖨️</button><button type="button" class="mg-btn" onclick="loadDebtBook()" aria-label="تحديث" title="تحديث">🔄</button></div>
            <div id="debt-sorts" class="db-sorts"></div><div id="debt-list" class="mg-list"></div></div>
        <div class="db-det" id="debt-detail"></div></div>`, 1200);
    w.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.who) pickDebtor(b.dataset.who);
        else if (b.dataset.sort) { debtView.sort = b.dataset.sort; renderDebtBook(); document.getElementById('debt-list').scrollTop = 0; }
        else if (b.dataset.tab) { debtView.tab = b.dataset.tab; renderDebtor(); }
        else if (b.dataset.inv) { const s = debtView.sales.get(b.dataset.inv); if (s) { window.archivedInvoicesCache = [s]; showInvoiceItems(0); } }
        else if (b.classList.contains('db-back')) w.querySelector('.db-grid').classList.remove('one');
    });
    w.querySelector('#debt-search').addEventListener('keydown', e => { // ↑↓ للتنقّل، Enter للتسديد
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const keys = [...document.querySelectorAll('#debt-list [data-who]')].map(b => b.dataset.who), i = keys.indexOf(debtView.key), n = Math.max(0, Math.min(keys.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)));
            if (keys[n]) { pickDebtor(keys[n], true); document.querySelectorAll('#debt-list [data-who]')[n]?.scrollIntoView({ block: 'nearest' }); }
        } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const d = xFindDebt(debtView.key); if (d && debtOwes(d)) payDebt(debtView.key); }
    });
    setTimeout(() => { if (!document.getElementById('addDebtModal')) w.querySelector('#debt-search')?.focus(); }, 50);
    renderDebtBook();   // فوراً من الجهاز
    processDebtOps();
    syncDebts();        // والتغييرات من باقي الأجهزة بتوصل بالخلفية
}
function showDebtHistory(key) { if (xFindDebt(key)) openDebtBook(key); return debtView.loading; }
function pickDebtor(key, quiet) {
    debtView.key = key; debtView.tab = 'all';
    if (!quiet) document.querySelector('#debtBookModal .db-grid')?.classList.add('one');
    document.querySelectorAll('#debt-list [data-who]').forEach(b => b.setAttribute('aria-pressed', b.dataset.who === key));
    renderDebtor();
}
function debtSearched() { debtView.key = ''; renderDebtBook(); }

function renderDebtBook() {
    const list = document.getElementById('debt-list');
    if (!list) return;
    refreshDebtCache();
    const raw = (document.getElementById('debt-search')?.value || '').trim(), q = xNormName(debtDigits(raw)), num = /^[\d\s+\-()]+$/.test(q) ? q.replace(/\D/g, '').replace(/^0+/, '') : '', v = debtView;
    const info = new Map(debtCache.filter(debtOwes).map(d => [d, debtAge(d)])), owes = [...info.keys()], lateOnes = owes.filter(d => info.get(d).late > 0.009);
    let rows = q ? debtCache.filter(d => xNormName(debtDigits(d.name)).includes(q) || (num && String(d.phone || '').replace(/\D/g, '').includes(num))) : owes.slice();
    if (v.sort === 'late') rows = rows.filter(d => lateOnes.includes(d));
    const last = d => String(d.lastAt || ''), bal = d => Number(d.balanceUSD) || 0;
    rows.sort((a, b) => debtOwes(b) - debtOwes(a) || (v.sort === 'last' ? last(b).localeCompare(last(a)) : v.sort === 'late' ? (info.get(b).days || 0) - (info.get(a).days || 0) : bal(b) - bal(a)) || bal(b) - bal(a));
    const total = owes.reduce((n, d) => n + bal(d), 0), today = xToday();
    let paid = 0, paidN = 0;
    debtCache.forEach(d => (d.entries || []).forEach(e => { if (e.type === 'payment' && e.at && localDateKey(new Date(e.at)) === today) { paid -= Number(e.amountUSD) || 0; paidN++; } }));
    const late = lateOnes.reduce((n, d) => n + info.get(d).late, 0), sum = document.getElementById('debt-summary');
    if (sum) sum.innerHTML = `<div class="mg-kpi main"><small>مجموع الديون · ${owes.length} زبون</small><strong>${mgUSD(total)}</strong><small>${mgLBP(xLBP(total))}</small></div><div class="mg-kpi"><small>قبضنا اليوم</small><strong style="color:#15803d;">${mgUSD(paid)}</strong><small>${paidN ? paidN + ' تسديد' : 'بعد ما حدا دفع'}</small></div><div class="mg-kpi"><small>إلو أكتر من شهر</small><strong style="color:${late > 0.009 ? '#be123c' : '#0f172a'};">${mgUSD(late)}</strong><small>${lateOnes.length} زبون</small></div>`
        + (debtCache.some(d => d.pending) ? '<div class="mg-note" style="grid-column:1/-1;margin:0;padding:5px 12px;">⏳ في حركات محفوظة على الجهاز، وبتنرفع لحالها</div>' : '');
    const sorts = document.getElementById('debt-sorts');
    if (sorts) sorts.innerHTML = [['big', 'الأكبر'], ['last', 'آخر حركة'], ['late', `المتأخرين (${lateOnes.length})`]].map(([k, n]) => `<button type="button" data-sort="${k}" aria-pressed="${v.sort === k}">${n}</button>`).join('');
    if (!v.key && rows.length) v.key = xDebtKey(rows[0]);
    const top = list.scrollTop;
    list.innerHTML = rows.slice(0, 300).map(d => {
        const k = xDebtKey(d), a = info.get(d), b = bal(d);
        return `<button type="button" class="db-row ${a ? '' : 'zero'}" data-who="${xEsc(k)}" aria-pressed="${k === v.key}">${debtAv(d)}<span><b>${xEsc(xDebtLabel(d))}${d.pending ? ' ⏳' : ''}</b><small class="${a && a.late > 0.009 ? 'late' : ''}">${a && a.days !== null ? 'أقدم دين: ' + debtAgo(a.days) : d.lastAt ? 'آخر حركة: ' + debtAgo(debtDays(d.lastAt)) : ''}</small></span><strong>${a ? `${mgUSD(b)}<small>${mgLBP(xLBP(b))}</small>` : b < -0.009 ? 'إلو ' + mgUSD(-b) : '✓ خالص'}</strong></button>`;
    }).join('') || `<p class="mg-empty">${q ? 'ما لقيت حدا بهالاسم أو الرقم' : v.sort === 'late' ? '✓ ما في ديون إلها أكتر من شهر' : '✓ ما في ديون مسجّلة'}</p>`;
    list.scrollTop = top;
    renderDebtor();
}

// ---------- حساب الزبون ----------
function renderDebtor() {
    const box = document.getElementById('debt-detail'), v = debtView;
    if (!box) return;
    const d = v.key && debtCache.find(x => xDebtKey(x) === v.key);
    if (!d) { box.innerHTML = '<p class="mg-empty" style="margin:auto;">📒<br>اختار زبون لتشوف حسابو</p>'; return; }
    if (v.for !== v.key) { // أصناف الفواتير من أرشيف هالجهاز (بلا قراءات Firebase)
        v.for = v.key; v.sales = new Map();
        const at = (d.entries || []).filter(e => e.type === 'sale').map(e => Date.parse(e.at)).filter(Boolean), k = v.key;
        v.loading = at.length ? InvoiceStore.list(new Date(Math.min(...at) - 60000), null, 50000).then(l => { if (v.for === k) { const want = new Set((d.entries || []).map(e => String(e.invoice))); v.sales = new Map(l.filter(s => want.has(String(s.invoiceNumber))).map(s => [String(s.invoiceNumber), s])); renderDebtor(); } }).catch(e => console.warn('debt items', e)) : Promise.resolve();
    }
    const bal = Number(d.balanceUSD) || 0, owes = debtOwes(d), k = xEsc(v.key), entries = (d.entries || []).slice().sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
    const paid = entries.find(e => e.type === 'payment'), { bills, old } = owes ? unpaidBills(d) : { bills: [], old: 0 };
    let run = bal;
    const all = entries.map(e => { const amt = Number(e.amountUSD) || 0, after = xRound2(run); run -= amt; return debtMoveRow(e, amt, `صار ${after < -0.009 ? 'إلو' : 'عليه'} ${mgUSD(Math.abs(after))}`, true); }).join('');
    const due = bills.slice().reverse().map(b => debtMoveRow(b.e, b.left, b.e.amountUSD - b.left > 0.009 ? `من أصل ${mgUSD(b.e.amountUSD)}` : 'كلو بعدو', false)).join('') + (old > 0.009 ? `<div class="db-mv"><span class="ic">🗂️</span><div><b>رصيد سابق</b></div><strong>${mgUSD(old)}</strong></div>` : '');
    const top = box.querySelector('.mg-list')?.scrollTop || 0;
    box.innerHTML = `<button type="button" class="mg-btn db-back">→ كل الزباين</button>
        <div class="db-who ${owes ? '' : 'ok'}">${debtAv(d)}<div><b>${xEsc(xDebtLabel(d))}</b><small>${d.phone && d.name ? `<bdi dir="ltr">${xEsc(d.phone)}</bdi> · ` : ''}${paid ? 'آخر تسديد ' + debtAgo(debtDays(paid.at)) : 'ما في تسديد بعد'}</small></div><div class="bal"><small>${owes ? 'عليه' : bal < -0.009 ? 'إلو' : 'الحساب'}</small><strong>${owes || bal < -0.009 ? mgUSD(Math.abs(bal)) : '✓ خالص'}</strong>${owes ? `<small>${mgLBP(xLBP(bal))}</small>` : ''}</div></div>
        <div class="db-acts" ${d.phone ? '' : 'style="grid-template-columns:1.5fr 1fr 1fr;"'}><button type="button" class="mg-btn pay" data-k="${k}" onclick="payDebt(this.dataset.k)" ${owes ? '' : 'disabled'}>💰 تسديد</button><button type="button" class="mg-btn add" data-k="${k}" onclick="openAddDebt(this.dataset.k)">➕ زيد دين</button><button type="button" class="mg-btn" data-k="${k}" onclick="openDebtBill(this.dataset.k)" ${owes ? '' : 'disabled'}>🧾 فاتورة</button>${d.phone ? `<button type="button" class="mg-btn wa" data-k="${k}" onclick="remindDebt(this.dataset.k)" ${owes ? '' : 'disabled'}>📲 ذكّرو</button>` : ''}</div>
        <div class="db-tabs"><button type="button" data-tab="all" aria-pressed="${v.tab === 'all'}">كل الحركات</button><button type="button" data-tab="due" aria-pressed="${v.tab === 'due'}">الغير مدفوع (${bills.length + (old > 0.009 ? 1 : 0)})</button></div>
        <div class="mg-list">${(v.tab === 'due' ? due : all) || `<p class="mg-empty">${v.tab === 'due' ? '✓ كلو مدفوع' : 'ما في حركات'}</p>`}${v.tab === 'all' && entries.length > 78 ? '<p class="mg-empty" style="padding:10px;">بينعرض آخر 80 حركة بس</p>' : ''}</div>`;
    box.querySelector('.mg-list').scrollTop = top;
}
const DEBT_MOVES = { sale: ['🧾', 'فاتورة'], payment: ['💰', 'تسديد'], manual: ['✍️', 'دين يدوي'], refund: ['↩️', 'مرتجع'] };
function debtMoveRow(e, amt, side, sign) {
    const [ic, name] = DEBT_MOVES[e.type] || ['•', xEsc(e.type)], s = e.type === 'sale' && debtView.sales.get(String(e.invoice)), kind = e.type === 'payment' && payKind(e.method);
    const list = (s && s.items) || [], items = list.length ? list.slice(0, 4).map(it => `${it.name || 'صنف'} × ${qtyText(it)}`).join('، ') : e.note || '';
    return `<div class="db-mv"><span class="ic">${ic}</span><div><b>${name}${kind ? ` (${kind})` : ''}</b> · ${debtWhen(e.at)}${items ? `<br>${xEsc(items)}${list.length > 4 ? ` <button type="button" class="lnk" data-inv="${xEsc(e.invoice)}">+${list.length - 4} أصناف</button>` : list.length ? ` <button type="button" class="lnk" data-inv="${xEsc(e.invoice)}">افتح الفاتورة</button>` : ''}` : ''}
        ${e.type === 'sale' && Number(e.totalUSD) > Number(e.amountUSD) + 0.009 ? `<br>الفاتورة $${Number(e.totalUSD).toFixed(2)}، دفع منها $${(e.totalUSD - e.amountUSD).toFixed(2)}` : ''}<br>${[e.lbp > 0 && Number(e.lbp).toLocaleString('en-US') + ' ل.ل', e.invoice && `<bdi>#${xEsc(e.invoice)}</bdi>`, e.employee && xEsc(e.employee), e.pending && '⏳ بعد ما انرفعت'].filter(Boolean).join(' · ')}</div>
        <strong class="${amt < 0 ? 'm' : ''}"><bdi>${sign ? (amt < 0 ? '-' : '+') : ''}$${Math.abs(amt).toFixed(2)}</bdi><small>${side}</small></strong></div>`;
}

// ---------- 💰 تسديد / ➕ زيادة دين ----------
function openDebtMove(who, type) {
    if (!who) return;
    const pay = type === 'payment';
    const wrap = mgModal('addDebtModal', pay ? 'cash' : 'book', `${pay ? 'تسديد من' : 'زيادة دين على'} ${xEsc(xDebtLabel(who))}`, 'عليه هلق: <span id="add-debt-now"></span>', `
        <label for="add-debt-amount" class="db-lb">${pay ? 'قديش دفع؟' : 'المبلغ'}</label>
        <div class="db-amt"><input id="add-debt-amount" class="mg-in" type="text" inputmode="decimal" autocomplete="off" placeholder="0" oninput="previewAddDebt()"><select id="add-debt-cur" class="mg-in" aria-label="العملة" onchange="previewAddDebt()"><option value="lbp">ل.ل</option><option value="usd">$</option></select>${pay ? '<button type="button" class="mg-btn dark" onclick="payAllDebt()">دفع كلو</button>' : ''}</div>
        ${pay ? `<div id="debt-pay-how" class="db-how" role="group" aria-label="كيف دفع؟">${Object.entries(DEBT_PAY).map(([k, t]) => `<button type="button" style="--c:${t[1]}" data-how="${k}" onclick="setDebtPayHow('${k}')">${t[0]}</button>`).join('')}</div>`
            : '<label for="add-debt-note" class="db-lb">شو أخد؟</label><textarea id="add-debt-note" class="mg-in" rows="2" maxlength="200" placeholder="مثلاً: 2 خبز، 1 لبنة، دخان" style="margin:4px 0 10px;resize:vertical;"></textarea>'}
        <div id="add-debt-preview" style="margin-bottom:12px;"></div>
        <div style="display:flex;gap:8px;"><button type="button" id="add-debt-save" class="mg-btn" onclick="saveAddDebt()" style="flex:1;padding:12px;font-size:1.05rem;color:#fff;background:${pay ? '#15803d' : '#5b21b6'};">${pay ? '✓ قبضت، سجّل' : '✓ سجّل الدين'}</button>${pay && who.phone ? '<button type="button" class="mg-btn" onclick="saveAddDebt(true)" style="background:#dcfce7;color:#14532d;">سجّل + واتساب 📲</button>' : ''}</div>
        ${pay ? '' : '<p style="font-size:.8rem;color:#526077;font-weight:700;margin:9px 0 0;">💡 هون بيتسجّل المبلغ بس، والمخزون ما بينقص. إذا عم ياخد أغراض هلق، امسحها عالكاشير واكبس «عالدفتر».</p>'}`, 500);
    wrap._who = who;
    wrap._type = type;
    if (pay) setDebtPayHow('cash'); else previewAddDebt();
    setTimeout(() => wrap.querySelector('#add-debt-amount')?.focus(), 50);
}
function setDebtPayHow(how) {
    const wrap = document.getElementById('addDebtModal');
    if (!wrap) return;
    wrap._how = how;
    wrap.querySelectorAll('[data-how]').forEach(b => b.setAttribute('aria-pressed', b.dataset.how === how));
    previewAddDebt();
    document.getElementById('add-debt-amount').focus();
}
function previewAddDebt() {
    const box = document.getElementById('add-debt-preview'), wrap = document.getElementById('addDebtModal');
    if (!box || !wrap) return;
    const a = readAddDebt(), bal = debtMoveNow(wrap), pay = wrap._type === 'payment', how = wrap._how || 'cash';
    document.getElementById('add-debt-now').innerHTML = `<b>${mgUSD(bal)}</b> · ${mgLBP(xLBP(bal))}`;
    const p = a && pay ? debtPayment(a, bal) : a;
    if (pay && p && how === 'card' && p.back) { box.innerHTML = '<div class="db-back-cash">⚠️ أكتر من الدين. عالبطاقة منسحب المبلغ بالضبط، اكبس «دفع كلو»</div>'; return; }
    const after = xRound2(pay ? bal - (p ? p.usd : 0) : bal + (p ? p.usd : 0)), cell = (t, v, c = '') => `<div class="mg-kpi ${c}"><small>${t}</small><strong>${mgUSD(v)}</strong><small>${mgLBP(xLBP(v))}</small></div>`;
    box.innerHTML = `<div class="db-3">${cell('كان عليه', bal)}${cell(pay ? `دفع ${DEBT_PAY[how][0]}` : 'زيادة', p ? p.usd : 0)}${cell(pay ? 'بيبقى عليه' : 'بيصير عليه', after, 'to' + (pay && p && after < 0.01 ? ' ok' : ''))}</div>`
        + (pay && p && p.back ? `<div class="db-back-cash">رجّعلو الباقي${how === 'wish' ? ' كاش' : ''}: <bdi>${p.back}</bdi></div>` : '')
        + (pay && how !== 'cash' ? '<p style="margin:7px 0 0;font-size:.83rem;font-weight:700;color:#526077;">ما بيدخل عالصندوق</p>' : '');
}

// ---------- 💸 مصروف من الصندوق ----------
const EXPENSE_ICONS = ['💡', '⚡', '🛵', '🧹', '👷', '🏠', '🔧', '📝'];
function openExpenseModal() {
    const todays = getShiftEntries().filter(e => e.kind === 'expense' && localDateKey(e.date) === xToday());
    const w = mgModal('expenseModal', 'cash', 'مصروف من الصندوق', 'بينطرح من الصندوق وقت إغلاق اليوم', `
        <label for="exp-amount" class="db-lb">قديش دفعت؟</label>
        <div class="db-amt"><input id="exp-amount" class="mg-in" type="text" inputmode="decimal" autocomplete="off" placeholder="0"><select id="exp-cur" class="mg-in" aria-label="العملة"><option value="lbp">ل.ل</option><option value="usd">$</option></select></div>
        <span class="db-lb">على شو؟</span><input type="hidden" id="exp-cat">
        <div class="ex-cats">${EXPENSE_CATS.map((c, i) => `<button type="button" data-cat="${xEsc(c)}" aria-pressed="false"><span>${EXPENSE_ICONS[i] || '📝'}</span>${xEsc(c)}</button>`).join('')}</div>
        <input id="exp-note" class="mg-in" placeholder="ملاحظة (اختياري)" maxlength="120" style="margin-bottom:10px;">
        <button type="button" id="exp-save" class="mg-btn" onclick="saveExpense()" style="width:100%;padding:12px;font-size:1.05rem;background:#b45309;color:#fff;"></button>
        <div class="mg-month" style="margin:15px 0 6px;"><b style="font-size:.98rem;">مصاريف اليوم على هالجهاز</b>${todays.length ? `<b style="font-size:1rem;color:#b45309;">${mgUSD(todays.reduce((n, e) => n + (Number(e.amountUSD) || 0), 0))}</b>` : ''}</div>
        ${todays.length ? `<div class="mg-list" style="min-height:0;">${todays.slice().reverse().map(e => `<div class="db-mv"><span class="ic">${EXPENSE_ICONS[EXPENSE_CATS.indexOf(e.category)] || '📝'}</span><div><b>${xEsc(e.category)}</b>${e.note ? '<br>' + xEsc(e.note) : ''}<br>${mgTime(e.date)} · ${xEsc(e.employee)}</div><strong style="color:#b45309;">${e.lbp ? mgLBP(e.lbp) : mgUSD(e.amountUSD)}</strong></div>`).join('')}</div>` : '<p class="mg-empty" style="padding:8px;">ما في مصاريف اليوم</p>'}`, 600);
    w.addEventListener('click', e => { const b = e.target.closest('[data-cat]'); if (!b) return; w.querySelector('#exp-cat').value = b.dataset.cat; w.querySelectorAll('[data-cat]').forEach(x => x.setAttribute('aria-pressed', x === b)); expenseLabel(); });
    w.addEventListener('input', expenseLabel);
    w.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('#exp-amount,#exp-note')) { e.preventDefault(); e.stopPropagation(); saveExpense(); } });
    expenseLabel();
    setTimeout(() => w.querySelector('#exp-amount')?.focus(), 50);
}
const readExpense = () => xReadMoney(document.getElementById('exp-amount')?.value, document.getElementById('exp-cur')?.value === 'lbp');
function expenseLabel() {
    const b = document.getElementById('exp-save'), a = readExpense(), c = document.getElementById('exp-cat')?.value;
    if (b) b.innerHTML = !a ? 'اكتب المبلغ' : !c ? 'اختار على شو' : `✓ سجّل ${a.lbp ? mgLBP(a.lbp) : mgUSD(a.usd)} · ${xEsc(c)}`;
}
