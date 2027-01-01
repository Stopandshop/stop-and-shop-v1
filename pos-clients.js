// ============================================================
// Stop & Shop — 🌐 طلبات الموقع و 📦 زباين الجملة (بعد pos-debts.js)
// الحسابات والحفظ بـ pos-extras.js / order-status.js / cashier.html، وهون الشكل بس
// ============================================================
const CL_CSS = `
#webOrdersModal .mg-box,#wholesaleModal .mg-box{height:94vh}
#wholesaleModal .mg-box{max-width:1200px;text-align:right;direction:rtl;font-family:Cairo,sans-serif}#wholesaleModal *{box-sizing:border-box}
.cl-3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}.cl-3 .hot{background:#fff7ed;border-color:#fdba74}.cl-3 .hot strong{color:#9a3412}
.or-row .or-ic{flex:none;width:44px;height:44px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:1.25rem;background:var(--t);border:1.5px solid var(--c)}
.or-row.new{background:#fffbeb}.or-row[aria-pressed=true]{background:#e0f2fe;box-shadow:inset -4px 0 0 #0369a1}.or-row strong{color:#0f172a}.or-row small.st{color:var(--c);font-weight:800}.or-row small.late{color:#be123c;font-weight:800}
.db-who.or{background:var(--g)}
.or-steps{display:flex;margin:2px 0 11px}.or-steps div{flex:1;text-align:center;position:relative;font-size:.78rem;font-weight:800;color:#64748b}.or-steps i{font-style:normal;position:relative;z-index:1;width:36px;height:36px;margin:0 auto 2px;border-radius:50%;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-size:1rem}.or-steps div+div::before{content:'';position:absolute;top:16px;right:-50%;width:100%;height:4px;background:#e2e8f0}.or-steps .on{color:#0f172a}.or-steps .on i{background:#0f766e}.or-steps .on+.on::before{background:#0f766e}.or-steps small{display:block;font-size:.72rem;font-weight:700;color:#526077;}
.or-acts .mg-btn.or-go{flex:2.2;padding:12px 10px;font-size:1.05rem;color:#fff;background:var(--b,#15803d)}
.or-acts{display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap}.or-acts .mg-btn{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;text-decoration:none;white-space:nowrap;padding:9px 8px}
.or-scroll{flex:1;min-height:0;overflow:auto}.or-info{display:flex;flex-wrap:wrap;gap:2px 20px;padding:9px 14px;font-size:.92rem;font-weight:700;color:#0f172a;margin-bottom:10px}.or-info span{color:#526077}.or-info b{overflow-wrap:anywhere;margin-inline-start:6px}
.or-it{display:flex;align-items:center;gap:11px;width:100%;border:0;border-bottom:1px solid #eef2f7;background:none;padding:9px 13px;cursor:pointer;font-family:inherit;text-align:right}.or-it:hover{background:#f0fdfa}.or-it .ck{flex:none;width:26px;height:26px;border-radius:8px;border:2px solid #94a3b8;display:flex;align-items:center;justify-content:center;font-weight:900;color:#fff;font-size:.9rem}.or-it>span:nth-child(2){flex:1;min-width:0}.or-it b{display:block;color:#0f172a;font-size:.96rem;overflow-wrap:anywhere}.or-it small{color:#526077;font-weight:700;font-size:.78rem}.or-it small.bad{color:#be123c;display:block}.or-it .q{background:#f1f5f9;border-radius:9px;padding:2px 11px;font-weight:900;color:#0f172a}.or-it .q.many{background:#fef3c7;color:#78350f}.or-it[aria-pressed=true] .ck{background:#15803d;border-color:#15803d}.or-it[aria-pressed=true] b{text-decoration:line-through;color:#64748b}.or-it>strong{min-width:64px;text-align:left;color:#0f172a}
.ask-g{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:11px}.ask-g.two{grid-template-columns:1fr 1fr}.ask-g button{border:1.5px solid #cbd5e1;border-radius:14px;background:#fff;padding:12px 4px;font:900 1.1rem Cairo,sans-serif;color:#0f172a;cursor:pointer}.ask-g button:hover{background:#ecfeff;border-color:#0e7490}.ask-g button small{display:block;font-size:.76rem;font-weight:700;color:#526077}.ask-g.two button{font-size:.95rem}
#ws-list .ws-row{display:flex;align-items:center;gap:11px;border:0;border-bottom:1px solid #eef2f7;border-radius:0;margin:0;padding:9px 12px;cursor:pointer;background:none}#ws-list .ws-row:hover{background:#eff6ff}#ws-list .ws-row.sel{background:#dbeafe;box-shadow:inset -4px 0 0 #1d4ed8}#ws-list .ws-row.on{background:#fffbeb}#ws-list .ws-row .mg-av{width:44px;height:44px;font-size:1.1rem}#ws-list .ws-row small{display:block;color:#526077;font-size:.79rem;font-weight:700;line-height:1.7}
#ws-list .ws-row .go{border:0;cursor:pointer;width:auto;height:auto;background:#15803d;color:#fff;border-radius:11px;padding:9px 13px;font:800 .9rem Cairo,sans-serif;white-space:nowrap}#ws-list .ws-row .go:hover{filter:brightness(1.1)}
#ws-list .ws-pct{font-size:.76rem;padding:1px 9px;display:inline-block;margin-inline-end:4px}
#ws-info,#ws-form{flex:1;min-height:0;overflow:auto}
.ws-hero{background:linear-gradient(135deg,#1d4ed8,#1e3a8a)}.ws-acts{display:flex;gap:8px;margin-bottom:10px;flex-wrap:wrap}.ws-acts .mg-btn{flex:1;padding:10px 8px;white-space:nowrap}.ws-acts .start{flex:2;background:#15803d;color:#fff;font-size:1.03rem}
.ws-form label{font-weight:800;font-size:.9rem;color:#334155;display:block}.ws-form .mg-in{margin-top:4px;padding:11px 12px}.ws-two{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:11px}
.ws-line{display:flex;align-items:center;gap:8px;border-bottom:1px solid #eef2f7;padding:6px 12px}.ws-line .ws-inv{flex:1;min-width:0;display:flex;justify-content:space-between;gap:8px;border:0;background:none;padding:7px 0;cursor:pointer;font:700 .9rem Cairo,sans-serif;color:#1e293b;text-align:right}.ws-line .ws-inv:hover{color:#0e7490;text-decoration:underline}.ws-line .ws-inv bdi{font-weight:900}
.ws-box{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:2px 13px;margin-top:8px}
.ws-go-back{display:none}
@media(max-width:820px){#webOrdersModal .mg-box,#wholesaleModal .mg-box{height:100vh;max-height:100vh}.ws-go-back{display:inline-block;margin-bottom:8px}.ws-two{grid-template-columns:1fr}.db-grid.one>.db-det{overflow:auto}.db-grid.one .or-scroll,.db-grid.one #ws-info,.db-grid.one #ws-form{overflow:visible;flex:none}.or-acts .mg-btn{flex:1 0 40%}.or-acts .mg-btn.or-go{flex:1 0 100%;padding:14px}}`;
{ const st = document.createElement('style'); st.textContent = CL_CSS; document.head.appendChild(st); }
Object.assign(MG_ICONS, {
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
});
const clWide = () => innerWidth > 820;

// ============================================================
// 🌐 طلبات الموقع: الجديد والتوصيل الجاري بنافذة وحدة
// ============================================================
const ordersView = { id: '', tab: 'now' };
const OR_LOOK = { '': ['#b45309', '#fef3c7', '🆕', 'جديد، ناطر قبول', '#b45309,#7c2d12'], accepted: ['#15803d', '#dcfce7', '✅', 'تم استلام الطلب', '#15803d,#14532d'], preparing: ['#a16207', '#fef9c3', '🧺', 'عم يتجهّز', '#a16207,#713f12'], out: ['#1d4ed8', '#dbeafe', '🛵', 'بالطريق', '#1d4ed8,#1e3a8a'], delivered: ['#0f766e', '#ccfbf1', '🏠', 'وصل', '#0f766e,#134e4a'], cancelled: ['#be123c', '#ffe4e6', '❌', 'ملغى', '#64748b,#334155'] };
const orStep = o => webOrderCancelled(o) ? 'cancelled' : (o.delivery && o.delivery.status) || (webOrderReceived(o) ? 'accepted' : '');
const orMs = o => { const t = o.timestamp || o.date; return t && t.toMillis ? t.toMillis() : 0; };
const orAgo = ms => { if (!ms) return ''; const m = Math.max(0, Math.round((Date.now() - ms) / 60000)); return m < 1 ? 'هلق' : m < 60 ? `من ${m} دقيقة` : m < 1440 ? `من ${Math.floor(m / 60)} ساعة${m % 60 ? ` و${m % 60} د` : ''}` : debtAgo(Math.floor(m / 1440)); };
const orTotal = o => Number(o.total || o.totalPrice) || 0;
const orCount = n => n === 1 ? 'صنف واحد' : n === 2 ? 'صنفين' : n > 10 ? `${n} صنف` : `${n} أصناف`;
const orQty = it => Number(it.quantity || it.qty) || 1;
const orTicks = () => { try { return JSON.parse(sessionStorage.getItem('stopshop_order_ticks') || '{}') || {}; } catch (e) { return {}; } };
// الجارية: اللي ناطرة قبول أو خصم، واللي لسا ما وصلت. الباقي خلص
const orNow = o => !webOrderCancelled(o) && (showsInWebOrders(o) || (webOrderReceived(o) && OrderStatus.isActive(o)));

function openWebOrdersModal() {
    stopOrderAlarm();
    Object.assign(ordersView, { id: '', tab: 'now' });
    const w = mgModal('webOrdersModal', 'globe', 'طلبات الموقع', '<span id="web-orders-state"></span>', `<div class="db-grid">
        <div class="db-lst"><div id="or-kpis" class="cl-3"></div><div id="or-tabs" class="db-sorts"></div><div id="web-orders-list" class="mg-list"></div></div>
        <div class="db-det" id="or-detail"></div></div>`, 1200);
    w.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.oid) { ordersView.id = b.dataset.oid; w.querySelector('.db-grid').classList.add('one'); renderWebOrders(); }
        else if (b.dataset.otab) { ordersView.tab = b.dataset.otab; ordersView.id = ''; renderWebOrders(); }
        else if (b.dataset.set) OrderStatus.set(ordersView.id, b.dataset.set);
        else if (b.dataset.take) takeWebOrder(b, ordersView.id, b.dataset.take === 'got');
        else if (b.dataset.print) printWebOrder(ordersView.id);
        else if (b.dataset.tick) {
            const t = orTicks(), l = new Set(t[ordersView.id] || []);
            l.has(+b.dataset.tick) ? l.delete(+b.dataset.tick) : l.add(+b.dataset.tick);
            t[ordersView.id] = [...l];
            try { sessionStorage.setItem('stopshop_order_ticks', JSON.stringify(t)); } catch (er) {}
            renderWebOrder();
        } else if (b.classList.contains('db-back')) w.querySelector('.db-grid').classList.remove('one');
    });
    refreshWebOrders();
    renderWebOrders();
}
function openCashierDeliveries() { openWebOrdersModal(); }

function renderWebOrders() {
    const box = document.getElementById('web-orders-list');
    if (!box) return;
    renderWebOrdersState();
    const v = ordersView, all = window.webRecentOrders || [], now = all.filter(orNow), rank = o => ['', 'accepted', 'preparing', 'out', 'delivered'].indexOf(orStep(o));
    now.sort((a, b) => rank(a) - rank(b) || orMs(a) - orMs(b));
    const done = all.filter(o => !now.includes(o)).sort((a, b) => orMs(b) - orMs(a)), rows = v.tab === 'done' ? done : now;
    const n = k => now.filter(o => k.includes(orStep(o))).length, cell = (t, x, hot) => `<div class="mg-kpi ${hot ? 'hot' : ''}"><small>${t}</small><strong>${x}</strong></div>`;
    document.getElementById('or-kpis').innerHTML = cell('🆕 جديدة', n(['']), n([''])) + cell('🧺 عم تتجهّز', n(['accepted', 'preparing'])) + cell('🛵 بالطريق', n(['out']));
    document.getElementById('or-tabs').innerHTML = [['now', `الجارية (${now.length})`], ['done', `الخالصة (${done.length})`]].map(([k, t]) => `<button type="button" data-otab="${k}" aria-pressed="${v.tab === k}">${t}</button>`).join('');
    // طلب خلص هلق: منخلّيه مفتوح ليشوف الموظف إنو مشي الحال
    if (!all.some(o => o.docId === v.id)) { v.id = rows.length ? rows[0].docId : ''; document.querySelector('#webOrdersModal .db-grid')?.classList.remove('one'); }
    const top = box.scrollTop;
    box.innerHTML = rows.map(o => {
        const st = orStep(o), [c, t, ic, name] = OR_LOOK[st] || OR_LOOK[''], d = o.delivery || {}, late = d.etaAt && Date.now() > d.etaAt && ['accepted', 'preparing', 'out'].includes(st), items = Array.isArray(o.items) ? o.items : [];
        return `<button type="button" class="db-row or-row ${st ? '' : 'new'}" style="--c:${c};--t:${t}" data-oid="${xEsc(o.docId)}" aria-pressed="${o.docId === v.id}"><span class="or-ic">${ic}</span><span><b><bdi>${xEsc(o.customerPhone || o.orderId || '-')}</bdi></b><small class="st">${name}${o.waitingUpload ? ' ⏳' : ''}</small><small> · ${orAgo(orMs(o))} · ${orCount(items.length)}</small>${late ? '<small class="late"> · ⏰ متأخّر</small>' : ''}</span><strong>${mgUSD(orTotal(o))}<small>${mgLBP(xLBP(orTotal(o)))}</small></strong></button>`;
    }).join('') || `<p class="mg-empty">${v.tab === 'done' ? 'ما في طلبات خالصة' : '✓ ما في طلبات جديدة'}</p>`;
    box.scrollTop = top;
    renderWebOrder();
}

function renderWebOrder() {
    const box = document.getElementById('or-detail');
    if (!box) return;
    const o = (window.webRecentOrders || []).find(x => x.docId === ordersView.id);
    if (!o) { box.innerHTML = '<p class="mg-empty" style="margin:auto;">🌐<br>الطلبات الجديدة بتطلع هون لحالها</p>'; return; }
    const st = orStep(o), look = OR_LOOK[st] || OR_LOOK[''], d = o.delivery || {}, times = d.times || {}, items = Array.isArray(o.items) ? o.items : [], total = orTotal(o);
    const got = webOrderReceived(o), deducted = !isPendingWebOrder(o), dead = st === 'cancelled', idx = OrderStatus.ORDER.indexOf(st), next = dead ? '' : OrderStatus.ORDER[idx + 1];
    const loc = String(o.customerLocation || ''), locOk = /^https:\/\/[^\s"'<>]+$/.test(loc), ticks = new Set(orTicks()[o.docId] || []), live = !dead && st !== 'delivered';
    const say = { '': 'وصلنا طلبك', accepted: 'استلمنا طلبك', preparing: 'عم نجهّز طلبك', out: 'طلبك بالطريق لعندك 🛵، طلبك' }[st] || 'بخصوص طلبك';
    const msg = `مرحبا 👋 ${say} ${o.orderId ? '#' + o.orderId : ''} من Stop & Shop 🛒`, go = { preparing: ['🧺 بلّش تجهيز', '#a16207'], out: ['🛵 طلع عالتوصيل', '#1d4ed8'], delivered: ['🏠 وصل للزبون', '#0f766e'] }[next];
    const late = d.etaAt && Date.now() > d.etaAt, scroll = box.querySelector('.or-scroll')?.scrollTop || 0, sum = items.reduce((n, it) => n + (Number(it.price) || 0) * orQty(it), 0);
    const short = it => { const p = !deducted && typeof productIdIndex !== 'undefined' && productIdIndex.get(String(it.id || it.productId || '')); return p && !(window.ProductSync && ProductSync.isUncountedSinceReset && ProductSync.isUncountedSinceReset(p)) && Number(p.stock) < orQty(it) ? Math.max(0, Number(p.stock) || 0) : null; };
    box.innerHTML = `<button type="button" class="mg-btn db-back">→ كل الطلبات</button>
        <div class="db-who or" style="--g:linear-gradient(135deg,${look[4]})"><span class="mg-av" style="font-size:1.4rem;">${look[2]}</span><div><b>${look[3]} · <bdi>#${xEsc(o.orderId || o.docId)}</bdi></b><small>${orAgo(orMs(o))}${d.etaAt && live ? ` · ${late ? '⏰ كان لازم يوصل' : 'بيوصل تقريباً'} ${mgTime(d.etaAt)}` : ''}</small></div><div class="bal"><strong>${mgUSD(total)}</strong><small>${mgLBP(xLBP(total))}</small></div></div>
        ${dead ? '' : `<div class="or-steps">${[['accepted', '✅', 'انقبل'], ['preparing', '🧺', 'تجهيز'], ['out', '🛵', 'بالطريق'], ['delivered', '🏠', 'وصل']].map(([k, ic, t], i) => `<div class="${idx >= i ? 'on' : ''}"><i>${ic}</i>${t}<small>${times[k] ? mgTime(times[k]) : ''}</small></div>`).join('')}</div>`}
        ${got && o.waitingUpload ? '<div class="mg-note">✅ تم استلام الطلب. ⏳ محفوظ عالجهاز، وبيترفع وبينخصم المخزون لحالو. صفحة التتبّع عند الزبون بتتحدّث وقتها، فابعتلو واتساب.</div>' : got && !deducted && !dead ? '<div class="mg-note">⚠️ لسا ما انخصم من المخزون: اكبس «خصم المخزون»</div>' : ''}
        <div class="or-acts">${!got && !dead ? '<button type="button" class="mg-btn or-go" data-take="new">✅ قبول الطلب</button>' : ''}${got && !deducted && !dead ? '<button type="button" class="mg-btn or-go" style="--b:#1e293b" data-take="got">📦 خصم المخزون</button>' : ''}${got && go ? `<button type="button" class="mg-btn or-go" style="--b:${go[1]}" data-set="${next}">${go[0]}</button>` : ''}${o.customerPhone ? `<a class="mg-btn" style="background:#dcfce7;color:#14532d;" href="${xEsc(xWhatsAppUrl(o.customerPhone, msg))}" target="_blank" rel="noopener">📲 واتساب</a>` : ''}${locOk ? `<a class="mg-btn" style="background:#e0f2fe;color:#075985;" href="${xEsc(loc)}" target="_blank" rel="noopener noreferrer">🗺️ الخريطة</a>` : ''}<button type="button" class="mg-btn" data-print="1">🖨️ ورقة الطلب</button>${live ? '<button type="button" class="mg-btn red" data-set="cancelled">❌ إلغاء</button>' : ''}</div>
        <div class="or-scroll"><div class="mg-card or-info">${[['📱 الزبون', `<bdi dir="ltr">${xEsc(o.customerPhone || '-')}</bdi>`], o.manualAddress && ['📍 العنوان', xEsc(o.manualAddress)], (o.deliveryDate || o.deliveryTime) && ['🚚 الموعد', `<bdi>${xEsc([o.deliveryDate, o.deliveryTime].filter(Boolean).join(' '))}</bdi>`], o.payment && ['💳 الدفع', xEsc(o.payment)], d.note && dead && ['❌ السبب', xEsc(d.note)]].filter(Boolean).map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div>
            ${o.orderNotes ? `<div class="mg-note">📝 ${xEsc(o.orderNotes)}</div>` : ''}
            <div class="mg-month" style="margin:4px 2px 6px;"><b style="font-size:.98rem;">🛒 الأصناف</b>${live && items.length ? `<small style="font-weight:800;color:${ticks.size >= items.length ? '#15803d' : '#526077'};">${ticks.size >= items.length ? '✓ كلو جاهز' : `جهّزت ${ticks.size} من ${items.length} (اكبس على الصنف)`}</small>` : ''}</div>
            <div class="mg-list" style="min-height:0;">${items.map((it, i) => { const q = orQty(it), few = short(it); return `<button type="button" class="or-it" data-tick="${i}" aria-pressed="${ticks.has(i)}"><span class="ck">${ticks.has(i) ? '✓' : ''}</span><span><b>${xEsc(it.name)}</b><small>الواحدة ${mgUSD(it.price)}</small>${few !== null ? `<small class="bad">⚠️ بالمخزون بس ${few}</small>` : ''}</span><span class="q ${q > 1 ? 'many' : ''}">× ${q}</span><strong>${mgUSD((Number(it.price) || 0) * q)}</strong></button>`; }).join('')}${Math.abs(total - sum) > 0.011 ? `<div class="or-it" style="cursor:default;"><span></span><span><small>${total > sum ? 'زيادة على المجموع' : 'خصم'}</small></span><strong>${mgUSD(total - sum)}</strong></div>` : ''}</div>
            ${live ? '<p style="font-size:.8rem;color:#526077;font-weight:700;margin:9px 2px 0;">💡 القبول بيخصم المخزون وبيحسب النقاط لحالو، فما تبيع الطلب كمان مرة عالكاشير. كل مرحلة بتوصل للزبون إشعار.</p>' : ''}</div>`;
    box.querySelector('.or-scroll').scrollTop = scroll;
}

// 🖨️ ورقة الطلب 80mm: للتجهيز وللسائق
function printWebOrder(id) {
    const o = (window.webRecentOrders || []).find(x => x.docId === id), win = o && window.open('', '_blank', 'width=400,height=600');
    if (!win) return;
    const items = Array.isArray(o.items) ? o.items : [], total = orTotal(o), line = (a, b) => b ? `<div><b>${a}:</b> ${b}</div>` : '';
    win.document.write(`<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>طلب ${xEsc(o.orderId || '')}</title><style>@page{margin:0;size:80mm auto}body{width:72mm;box-sizing:border-box;margin:0 auto;padding:5mm 3mm;font:600 13px/1.6 sans-serif;color:#000}h3{text-align:center;margin:0}.n{text-align:center;font-size:20px;font-weight:900;border:2px solid #000;border-radius:6px;margin:4px 0 6px}.i{display:flex;gap:8px;border-bottom:1px dashed #999;padding:3px 0}.i span{flex:1;overflow-wrap:anywhere}.i b{white-space:nowrap}.t{text-align:center;font-size:19px;font-weight:900;border:2px solid #000;border-radius:6px;margin-top:8px;padding:4px}</style></head><body>
        <h3>Stop & Shop — طلب من الموقع</h3><div class="n"><bdi>#${xEsc(o.orderId || o.docId)}</bdi></div>
        ${line('الهاتف', `<bdi>${xEsc(o.customerPhone || '-')}</bdi>`)}${line('العنوان', xEsc(o.manualAddress || ''))}${line('الموعد', xEsc([o.deliveryDate, o.deliveryTime].filter(Boolean).join(' ')))}${line('الدفع', xEsc(o.payment || ''))}${line('ملاحظة', xEsc(o.orderNotes || ''))}
        <div style="border-top:1px solid #000;margin-top:6px;">${items.map(it => `<div class="i"><b>${orQty(it)} ×</b><span>${xEsc(it.name)}</span><b><bdi>$${((Number(it.price) || 0) * orQty(it)).toFixed(2)}</bdi></b></div>`).join('')}</div>
        <div class="t"><bdi>$${total.toFixed(2)}</bdi><br><bdi>${xLBP(total).toLocaleString('en-US')}</bdi> ل.ل</div><script>window.onload=()=>{window.print();setTimeout(()=>window.close(),400)}<\/script></body></html>`);
    win.document.close();
}

// ---------- ⏱️ قديش بدو وقت؟ / ليش انلغى؟ (بدل صندوق المتصفح) ----------
let clAsk = null;
window.askDelivery = function (status, order) {
    if (!['accepted', 'out', 'cancelled'].includes(status)) return Promise.resolve({});
    if (clAsk) clAsk.done(null);
    return new Promise(res => {
        const no = status === 'cancelled', id = `<bdi>#${xEsc((order && order.orderId) || '')}</bdi>`;
        const w = no ? mgModal('askDelivery', 'clock', 'إلغاء الطلب ' + id, 'السبب بيشوفو الزبون', `<div class="ask-g two">${['صنف خلص من عنا', 'برّا منطقة التوصيل', 'ما ردّ على التلفون', 'الزبون طلب الإلغاء'].map(t => `<button type="button" data-v="${t}">${t}</button>`).join('')}</div>
                <input id="ask-in" class="mg-in" maxlength="120" autocomplete="off" placeholder="أو اكتب السبب (اختياري)" style="margin-bottom:10px;"><div style="display:flex;gap:8px;"><button type="button" class="mg-btn" data-ok="1" style="flex:2;padding:12px;background:#be123c;color:#fff;">❌ الغي الطلب</button><button type="button" class="mg-btn" data-x-close style="flex:1;">رجوع</button></div>`, 460)
            : mgModal('askDelivery', 'clock', status === 'out' ? 'قديش الطريق لعندو؟' : 'لإيمتى بيوصل الطلب؟', `طلب ${id}. الزبون بيشوف الوقت`, `<div class="ask-g">${(status === 'out' ? [5, 10, 15, 20, 30, 45] : [20, 30, 45, 60, 90, 120]).map(n => `<button type="button" data-v="${n}">${n} د<small>${mgTime(Date.now() + n * 60000)}</small></button>`).join('')}</div>
                <div style="display:flex;gap:8px;"><input id="ask-in" class="mg-in" type="number" min="2" max="600" inputmode="numeric" placeholder="غير وقت (دقايق)"><button type="button" class="mg-btn go" data-ok="1">تمام</button></div>`, 420);
        w.style.zIndex = 2147482000;
        const inp = w.querySelector('#ask-in');
        const me = clAsk = {
            w,
            done(v) { if (clAsk === me) clAsk = null; w.remove(); res(v); },
            ok() { if (no) return me.done({ note: inp.value.trim() }); const n = parseInt(inp.value, 10); if (n > 0 && n <= 600) me.done({ minutes: n }); else inp.focus(); }
        };
        w.addEventListener('click', e => {
            const b = e.target.closest('button');
            if (e.target === w || (b && b.hasAttribute('data-x-close'))) return me.done(null);
            if (b && b.dataset.ok) me.ok();
            else if (b && b.dataset.v) { if (no) { inp.value = b.dataset.v; inp.focus(); } else me.done({ minutes: Number(b.dataset.v) }); }
        });
        if (clWide()) setTimeout(() => inp.focus(), 40);
    });
};
window.addEventListener('keydown', e => { // وقت السؤال، الكبسات إلو بس
    if (!clAsk) return;
    if (!clAsk.w.isConnected) { clAsk.done(null); return; }
    e.stopImmediatePropagation();
    if (e.key === 'Enter' && !(document.activeElement && document.activeElement.tagName === 'BUTTON')) { e.preventDefault(); if (!e.repeat) clAsk.ok(); }
    else if (e.key === 'Escape') { e.preventDefault(); clAsk.done(null); }
    else if (/^F\d+$/.test(e.key)) e.preventDefault();
}, true);

// ============================================================
// 📦 زباين الجملة: الزباين على جهة، وأسعار الزبون وفواتيرو على الجهة التانية
// ============================================================
let wsArchive = null, wsTab = 'price'; // فواتير هالجهاز: مرة وحدة بكل فتحة
const wsGrid = () => document.querySelector('#wholesaleModal .db-grid');
const wsArg = c => encodeURIComponent(c.id).replace(/'/g, '%27');
const wsLoadArchive = () => wsArchive = wsArchive || InvoiceStore.list(new Date(Date.now() - 400 * 864e5), null, 50000).catch(() => []);

async function openWholesaleModal() {
    const modal = document.getElementById('wholesaleModal');
    if (!modal) return;
    wsIndex = -1; wsArchive = null; wsInfo = { id: '', sales: [] };
    document.getElementById('ws-search').value = '';
    modal.style.display = 'flex';
    showWsList();
    // آخر فاتورة لكل زبون: من أرشيف هالجهاز، بلا أي قراءة من السحابة
    try {
        const last = new Map();
        (await wsLoadArchive()).forEach(s => {
            const k = String(s.wholesaleName || (s.wholesaleCustomer && s.wholesaleCustomer.name) || '').trim().toLowerCase();
            if (k && !s.isRefund && !last.has(k)) last.set(k, { date: s.date, usd: Number(s.totalUSD) || 0 });
        });
        wsLast = last;
        renderSavedWholesaleCustomersUI();
        wsShowFirst();
    } catch (e) { console.warn('wholesale last', e); }
    await syncWholesaleCustomersFromCloud(true);
    renderSavedWholesaleCustomersUI();
    wsShowFirst();
}
// عالشاشة الكبيرة: زبون الفاتورة المفتوحة، أو أول واحد
function wsShowFirst() {
    if (!clWide() || wsInfo.id || document.getElementById('ws-form').style.display !== 'none' || document.getElementById('wholesaleModal').style.display === 'none') return;
    const list = wsShown(), c = (wholesaleCustomer && list.find(x => wsKeyOf(x) === wsKeyOf(wholesaleCustomer))) || list[0];
    if (c) openWsInfo(wsArg(c));
}
function renderSavedWholesaleCustomersUI() {
    const box = document.getElementById('ws-list');
    if (!box) return;
    const list = wsShown(), esc = escapeQuickHtml, every = getSavedWholesaleCustomers();
    wsIndex = Math.min(wsIndex, list.length - 1);
    const debtOf = new Map(refreshDebtCache().filter(d => Number(d.balanceUSD) > 0.004).map(d => [wsKeyOf(d), Number(d.balanceUSD)])), owes = c => debtOf.get(wsKeyOf(c)) || debtOf.get(wsKeyOf({ name: c.name })) || 0;
    const rises = every.filter(c => wsRisenList(c).length).length, kp = document.getElementById('ws-kpis');
    if (kp) kp.innerHTML = `<div class="mg-kpi"><small>الزباين</small><strong>${every.length}</strong></div><div class="mg-kpi"><small>📒 عليهن دين</small><strong>${mgUSD(every.reduce((n, c) => n + owes(c), 0))}</strong></div><div class="mg-kpi ${rises ? 'hot' : ''}"><small>📈 لازم تخبّرهن</small><strong>${rises}</strong></div>`;
    const top = box.scrollTop;
    box.innerHTML = list.length ? list.map((c, i) => {
        const last = wsLast.get(c.name.trim().toLowerCase()), debt = owes(c), on = wholesaleCustomer && wsKeyOf(wholesaleCustomer) === wsKeyOf(c), n = wsPriceCount(c), up = wsRisenList(c).length;
        const info = [c.phone ? `<bdi>${esc(c.phone)}</bdi>` : '', last ? `آخر فاتورة ${wsAgo(last.date)}: <bdi>$${last.usd.toFixed(2)}</bdi>` : ''].filter(Boolean).join(' · ');
        const chips = (debt ? `<span class="ws-pct" style="background:#ffe4e6;color:#9f1239;">📒 عليه <bdi>$${debt.toFixed(2)}</bdi></span>` : '') + (n ? `<span class="ws-pct" style="background:#fef3c7;color:#78350f;">⭐ أسعارو: ${n}</span>` : '') + (c.extraDiscount > 0 ? `<span class="ws-pct">خصم ${+Number(c.extraDiscount).toFixed(2)}%</span>` : '') + (up ? `<span class="ws-pct" style="background:#ffe4e6;color:#9f1239;">📈 ارتفع: ${up}</span>` : '');
        return `<div class="ws-row${c.id === wsInfo.id || i === wsIndex ? ' sel' : ''}${on ? ' on' : ''}" data-id="${wsArg(c)}" onclick="wsIndex=${i};openWsInfo('${wsArg(c)}')">${debtAv(c)}<div style="flex:1;min-width:0;"><b>${esc(c.name)}</b><small>${info || 'لسا ما اشترى'}</small>${chips}</div>
            <button type="button" class="go" aria-label="ابدأ فاتورة لـ ${esc(c.name)}" onclick="event.stopPropagation(); pickWsCustomer('${wsArg(c)}')">🛒 فاتورة</button></div>`;
    }).join('') : `<p class="mg-empty">${every.length ? 'ما في زبون بهالاسم أو الرقم' : 'ما في زباين جملة لسا. ضيف أول واحد من «زبون جديد»'}</p>`;
    box.scrollTop = top;
    const act = document.getElementById('ws-active');
    act.style.display = wholesaleCustomer ? 'flex' : 'none';
    act.innerHTML = wholesaleCustomer ? `<span style="flex:1;">🛒 الفاتورة المفتوحة لـ: ${esc(wholesaleCustomer.name)}</span><button type="button" class="mg-btn" onclick="cancelWholesaleMode()" style="background:#92400e;color:#fff;padding:5px 13px;">رجّعها بيع عادي</button>` : '';
}
function wsSearched() {
    wsIndex = document.getElementById('ws-search').value.trim() ? 0 : -1;
    renderSavedWholesaleCustomersUI();
    wsShowPicked();
}
function wsShowPicked() { // السهم أو البحث: تفاصيل الزبون بتلحق
    const c = wsShown()[wsIndex];
    if (c && clWide() && c.id !== wsInfo.id) openWsInfo(wsArg(c));
    document.querySelector('#ws-list .sel')?.scrollIntoView({ block: 'nearest' });
}
function wsSearchKey(e) {
    const n = wsShown().length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (n) wsIndex = (wsIndex + (e.key === 'ArrowDown' ? 1 : n - 1) + (wsIndex < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n;
        wsShowPicked();
        renderSavedWholesaleCustomersUI();
    } else if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const c = wsShown()[wsIndex];
        if (c) activateWholesale(c);
    }
}
function wsPane(which) { // 'form' | 'info' | ''
    document.getElementById('ws-form').style.display = which === 'form' ? 'block' : 'none';
    document.getElementById('ws-info').style.display = which === 'form' ? 'none' : 'block';
    wsGrid()?.classList.toggle('one', !!which);
}
function showWsList() {
    wsPane('');
    if (!getSavedWholesaleCustomers().some(c => c.id === wsInfo.id)) { wsInfo = { id: '', sales: [] }; document.getElementById('ws-info').innerHTML = '<p class="mg-empty">📦<br>اختار زبون لتشوف أسعارو وفواتيرو</p>'; } else renderWsInfo();
    renderSavedWholesaleCustomersUI();
    wsShowFirst();
    if (clWide()) document.getElementById('ws-search').focus();
}
function openWsForm(id) {
    const c = id ? wsById(id) : null, typed = c ? '' : document.getElementById('ws-search').value.trim(), isPhone = /^[+\d\s-]{6,}$/.test(typed), g = x => document.getElementById(x);
    wsEditId = c ? c.id : '';
    g('ws-form-title').textContent = c ? `تعديل ${c.name}` : 'زبون جملة جديد';
    g('wholesale-name-input').value = c ? c.name : isPhone ? '' : typed;
    g('wholesale-phone-input').value = c ? c.phone : isPhone ? typed : '';
    g('wholesale-discount-input').value = c && c.extraDiscount ? c.extraDiscount : '';
    g('ws-address-input').value = c ? c.address || '' : '';
    g('ws-note-input').value = c ? c.note || '' : '';
    g('ws-save').innerText = c ? '💾 احفظ التعديل' : '✅ احفظ وابدأ الفاتورة';
    g('ws-delete').style.display = c ? '' : 'none';
    wsPane('form');
    g('wholesale-name-input').focus();
}

async function openWsInfo(id) {
    const c = wsById(id);
    if (!c) return;
    if (wsInfo.id !== c.id) wsTab = 'price';
    wsInfo = { id: c.id, sales: null };
    wsPane('info');
    renderWsInfo();
    document.getElementById('ws-info').scrollTop = 0;
    document.querySelectorAll('#ws-list .ws-row').forEach(r => r.classList.toggle('sel', r.dataset.id === wsArg(c)));
    const all = await wsLoadArchive();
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
    const esc = escapeQuickHtml, sales = wsInfo.sales || [], ready = !!wsInfo.sales, arg = wsArg(c), pct = Number(c.extraDiscount) || 0, rises = wsRisenList(c);
    const debt = refreshDebtCache().filter(d => Number(d.balanceUSD) > 0.004).find(d => wsKeyOf(d) === wsKeyOf(c) || wsKeyOf(d) === wsKeyOf({ name: c.name })), total = sales.reduce((n, s) => n + (Number(s.totalUSD) || 0), 0) - (wsInfo.back || 0);
    const bought = new Map();
    sales.forEach(s => (s.items || []).forEach(i => {
        if (i.isManual || i.grams > 0 || !i.productId) return;
        const o = bought.get(String(i.productId)) || { times: 0, qty: 0, n: i.name };
        o.times++; o.qty += Number(i.qty) || 0;
        bought.set(String(i.productId), o);
    }));
    const own = Object.entries(c.prices || {}).filter(([id]) => wsSpecial(c, id) > 0).sort((a, b) => b[1].at - a[1].at).map(x => x[0]);
    const usual = [...bought].sort((a, b) => b[1].times - a[1].times).map(x => x[0]).filter(x => !own.includes(x)).slice(0, 30);
    const cell = (t, v) => `<div class="mg-kpi"><small>${t}</small><strong>${ready ? v : '⏳'}</strong></div>`, hide = k => wsTab === k ? '' : 'style="display:none;"';
    box.innerHTML = `<button type="button" class="mg-btn ws-go-back" onclick="showWsList()">→ كل الزباين</button>
        <div class="db-who ws-hero">${debtAv(c)}<div><b>${esc(c.name)}</b><small>${[c.phone ? `<bdi dir="ltr">${esc(c.phone)}</bdi>` : '', c.address ? '📍 ' + esc(c.address) : '', pct > 0 ? `🏷️ خصم ${+pct.toFixed(2)}%` : ''].filter(Boolean).join(' · ') || 'زبون جملة'}</small></div><div class="bal"><small>${debt ? 'عليه دين' : 'الحساب'}</small><strong>${debt ? mgUSD(debt.balanceUSD) : '✓ خالص'}</strong></div></div>
        ${c.note ? `<div class="mg-note">📝 ${esc(c.note)}</div>` : ''}
        <div class="ws-acts"><button type="button" class="mg-btn start" onclick="pickWsCustomer('${arg}')">🛒 ابدأ فاتورة إلو</button>${debt ? `<button type="button" class="mg-btn" style="background:#ede9fe;color:#4c1d95;" data-k="${xEsc(xDebtKey(debt))}" onclick="closeWholesaleModal();openDebtBook(this.dataset.k)">📒 حسابو</button>` : ''}<button type="button" class="mg-btn" onclick="openWsForm('${arg}')">✏️ تعديل</button></div>
        ${rises.length ? `<div id="ws-rise" style="background:#fff1f2;border:1.5px solid #fda4af;border-radius:16px;padding:11px 14px;margin-bottom:10px;"><b style="color:#9f1239;">📈 ارتفع سعرها، وانشال سعرو الخاص</b>
            ${rises.map(x => `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;font-weight:700;"><span style="overflow-wrap:anywhere;">${esc(x.p.name)}</span><bdi style="white-space:nowrap;"><s style="color:#64748b;">$${x.old.toFixed(2)}</s> ← <b>$${wsNormalNet(x.p, pct).toFixed(2)}</b></bdi></div>`).join('')}
            <div style="display:flex;gap:8px;margin-top:8px;"><button type="button" class="mg-btn" onclick="sendWsRise()" style="flex:2;background:#15803d;color:#fff;">📲 خبّرو عالواتساب</button><button type="button" class="mg-btn" onclick="clearWsRise()" style="flex:1;">✓ خلص، شيل التنبيه</button></div></div>` : ''}
        <div class="cl-3">${cell('مشترياتو', mgUSD(total))}${cell('عدد الفواتير', sales.length)}${cell('معدل الفاتورة', mgUSD(sales.length ? total / sales.length : 0))}</div>
        <div class="db-tabs"><button type="button" data-wt="price" aria-pressed="${wsTab === 'price'}" onclick="wsTab='price';renderWsInfo()">⭐ أسعارو (${own.length})</button><button type="button" data-wt="inv" aria-pressed="${wsTab === 'inv'}" onclick="wsTab='inv';renderWsInfo()">🧾 فواتيرو (${ready ? sales.length : '…'})</button>${own.length ? `<button type="button" style="margin-inline-start:auto;border-color:#86efac;background:#dcfce7;color:#14532d;" onclick="sendWsPrices()">📲 ابعتلو أسعارو</button>` : ''}</div>
        <div ${hide('price')}><input type="text" id="ws-price-search" class="mg-in" autocomplete="off" placeholder="🔎 ضيف سعر خاص: اسم الصنف أو الباركود" oninput="renderWsPriceSearch()" onkeydown="if (event.key === 'Enter') { event.preventDefault(); event.stopPropagation(); }">
            <div id="ws-price-found"></div><div id="ws-price-list" class="ws-box">${[...own, ...usual].map(id => wsPriceRow(c, id, bought.get(id))).join('') || '<p class="mg-empty" style="padding:14px;">ما في شي بعد. غيّر سعر صنف بفاتورتو وبينحفظ لحالو</p>'}</div></div>
        <div ${hide('inv')}><div class="ws-box" style="padding:0;">${sales.slice(0, 15).map((s, i) => `<div class="ws-line"><button type="button" class="ws-inv" onclick="showWsInvoice(${i})"><span><bdi>${new Date(s.date).toLocaleDateString('en-GB')}</bdi> · ${orCount((s.items || []).length)}${s.debt && s.debt.amountUSD > 0 ? ' · 📒 دين' : ''}</span><bdi>$${(Number(s.totalUSD) || 0).toFixed(2)}</bdi></button><button type="button" class="mg-btn" title="احفظ أسعار هالفاتورة كأسعار خاصة إلو" onclick="saveWsInvoicePrices(${i})" style="background:#fef3c7;color:#78350f;padding:5px 11px;font-size:.82rem;">⭐ احفظ أسعارها</button></div>`).join('') || `<p class="mg-empty" style="padding:14px;">${ready ? 'ما في فواتير على هالجهاز' : '⏳'}</p>`}</div>${sales.length > 15 ? '<p style="text-align:center;font-size:.82rem;font-weight:700;color:#526077;">آخر 15 فاتورة</p>' : ''}</div>`;
}
// 📲 لائحة أسعارو الخاصة بالواتساب
function sendWsPrices() {
    const c = getSavedWholesaleCustomers().find(x => x.id === wsInfo.id);
    if (!c) return;
    const list = Object.keys(c.prices || {}).map(id => ({ p: wsLiveProduct(id), v: wsSpecial(c, id) })).filter(x => x.p && x.v > 0);
    if (!list.length) return;
    const text = `مرحبا ${c.name} 👋\nأسعارك الخاصة بـ Stop & Shop:\n\n${list.map(x => `• ${x.p.name}: $${x.v.toFixed(2)} (${xLBP(x.v).toLocaleString('en-US')} ل.ل)`).join('\n')}\n\nشكراً لثقتك 🌹`;
    window.open(c.phone ? xWhatsAppUrl(c.phone, text) : `https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
}
