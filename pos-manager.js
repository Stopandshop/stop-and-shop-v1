// ============================================================
// Stop & Shop — 👔 شاشات المدير (بعد pos-reports.js)
// القائمة، الرمز السري، أرشيف الفواتير بالرزنامة، إغلاق اليوم، الموظفين، النسخة الاحتياطية، الشكل
// ============================================================
const MG_CSS = `
.mg{position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:12px;background:rgba(15,23,42,.62);backdrop-filter:blur(3px);font-family:Cairo,sans-serif;direction:rtl;box-sizing:border-box}
.mg *{box-sizing:border-box}
.mg-box{background:#f6f8fb;width:100%;max-height:94vh;display:flex;flex-direction:column;border-radius:22px;overflow:hidden;box-shadow:0 30px 80px rgba(2,6,23,.45);animation:mgIn .2s ease-out}
@keyframes mgIn{from{opacity:0;transform:translateY(14px) scale(.985)}}
.mg-head{display:flex;align-items:center;gap:14px;padding:15px 20px;color:#fff;background:radial-gradient(120% 180% at 0 0,#155e75 0,transparent 55%),#0f172a}
.mg-head .mg-ic{background:rgba(255,255,255,.12);color:#fff}
.mg-head h3{margin:0;font-size:1.22rem;font-weight:900;line-height:1.35;color:#fff}.mg-head p{margin:0;font-size:.86rem;color:#cbd5e1;font-weight:600}
.mg-x{margin-inline-start:auto;flex:none;width:40px;height:40px;border:0;border-radius:12px;background:rgba(255,255,255,.14);color:#fff;font-size:1.05rem;cursor:pointer}.mg-x:hover{background:rgba(255,255,255,.28)}
.mg-body{padding:16px 20px 20px;overflow:auto;flex:1;min-height:0}
.mg-ic{flex:none;width:46px;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:1.2rem;background:var(--t,#e2e8f0);color:var(--c,#334155)}
.mg-svg{width:1.35em;height:1.35em;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.mg button:focus-visible,.mg input:focus-visible,.mg select:focus-visible{outline:3px solid #22d3ee;outline-offset:2px}
.mg-chips{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}.mg-chip{background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:4px 13px;font-size:.84rem;font-weight:800;color:#334155}.mg-chip.ok{background:#ecfdf5;border-color:#a7f3d0;color:#065f46}.mg-chip.warn{background:#fffbeb;border-color:#fcd34d;color:#78350f}
.mg-cards{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(250px,1fr))}
.mg .side-card{display:flex;align-items:center;gap:14px;width:100%;text-align:right;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:16px;min-height:88px;cursor:pointer;font-family:inherit;transition:transform .14s,box-shadow .14s,border-color .14s}
.mg .side-card:hover,.mg .side-card:focus-visible{transform:translateY(-3px);box-shadow:0 14px 30px rgba(15,23,42,.13);border-color:var(--c,#0891b2)}
.mg .side-card b{display:block;font-size:1.03rem;color:#0f172a;line-height:1.5}.mg .side-card small{display:block;color:#526077;font-size:.82rem;font-weight:600;line-height:1.55}.mg .side-card small.live{color:var(--c,#0f766e);font-weight:800}.mg .side-card small.live.warn{color:#b45309}
.mg .side-card .n{display:inline-block;background:#dc2626;color:#fff;border-radius:999px;padding:0 8px;font-size:.76rem}
.mg-hero{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:12px}
.mg-hero .side-card{min-height:124px;padding:20px;border:0;color:#fff;background:var(--g)}.mg-hero .side-card .mg-ic{width:62px;height:62px;border-radius:18px;font-size:1.65rem;background:rgba(255,255,255,.18);color:#fff}.mg-hero .side-card b{color:#fff;font-size:1.3rem;font-weight:900}.mg-hero .side-card small,.mg-hero .side-card small.live,.mg-hero .side-card small.live.warn{color:#fff;font-size:.88rem}
.mg-tiles{display:grid;gap:12px;grid-template-columns:repeat(5,1fr)}.mg-tiles .side-card{flex-direction:column;align-items:flex-start;gap:10px;min-height:150px;padding:15px}
.mg-btn{border:0;border-radius:12px;padding:9px 16px;font:800 .92rem Cairo,sans-serif;cursor:pointer;background:#e2e8f0;color:#1e293b}.mg-btn:hover{filter:brightness(.95)}.mg-btn.go{background:#0f766e;color:#fff}.mg-btn.red{background:#fff1f2;color:#be123c}.mg-btn.dark{background:#1e293b;color:#fff}.mg-btn:disabled{opacity:.5;cursor:default}
.mg-in{border:1.5px solid #cbd5e1;border-radius:12px;padding:9px 12px;font:700 .95rem Cairo,sans-serif;background:#fff;color:#0f172a;width:100%;min-width:0}
.mg-card{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:14px 16px}
.mg-note{background:#fffbeb;border:1px solid #fcd34d;color:#78350f;border-radius:12px;padding:8px 12px;font-size:.87rem;font-weight:700;margin-bottom:10px}
.mg-empty{text-align:center;color:#526077;font-weight:700;padding:26px 10px}
.mg-pin .mg-box{max-width:370px}.mg-pin .mg-body{text-align:center;padding-top:14px}.mg-pin input{text-align:center;font-size:1.7rem;letter-spacing:.35em;padding:8px;direction:ltr}.mg-pin .err{min-height:1.7em;color:#be123c;font-weight:800;font-size:.9rem;margin:6px 0}
.mg-keys{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;direction:ltr}.mg-keys button{height:52px;border:1px solid #e2e8f0;border-radius:14px;background:#fff;font:800 1.25rem Cairo,sans-serif;color:#0f172a;cursor:pointer}.mg-keys button:hover{background:#ecfeff}.mg-keys button:active{transform:scale(.96)}.mg-keys .go{background:#0f766e;border-color:#0f766e;color:#fff}
.mg-shake{animation:mgShake .32s}@keyframes mgShake{25%{transform:translateX(9px)}50%{transform:translateX(-8px)}75%{transform:translateX(5px)}}
.mg-arc{display:grid;grid-template-columns:minmax(0,1.12fr) minmax(0,1fr);gap:14px;height:100%}.mg-arc>div{min-height:0;display:flex;flex-direction:column}
.mg-kpis{display:grid;grid-template-columns:1.5fr 1fr 1fr;gap:8px;margin-bottom:10px}.mg-kpi{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:8px 12px;min-width:0}.mg-kpi small{display:block;font-size:.78rem;font-weight:700;color:#526077}.mg-kpi strong{display:block;font-size:1.16rem;color:#0f172a;line-height:1.4;overflow-wrap:anywhere}.mg-kpi.main{background:#0f766e;border-color:#0f766e}.mg-kpi.main *{color:#fff}
.mg-month{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}.mg-month b{font-size:1.1rem;color:#0f172a}.mg-month button{width:40px;height:36px;border:1px solid #e2e8f0;border-radius:11px;background:#fff;font-size:1rem;cursor:pointer;color:#1e293b}.mg-month button:disabled{opacity:.35;cursor:default}
.mg-cal{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;flex:1;min-height:0;grid-template-rows:auto;grid-auto-rows:minmax(44px,1fr)}.mg-cal>span{font-size:.75rem;font-weight:800;color:#526077;text-align:center;align-self:end}
.mg-day{position:relative;border:1px solid #e2e8f0;border-radius:11px;background:#fff;padding:3px 7px;display:flex;flex-direction:column;justify-content:space-between;text-align:right;cursor:pointer;font-family:inherit;color:#0f172a;min-width:0;overflow:hidden}.mg-day i{font-style:normal;font-size:.78rem;font-weight:800}.mg-day em{font-style:normal;font-size:.8rem;font-weight:900;direction:ltr;text-align:left;white-space:nowrap}.mg-day:hover:not(:disabled){border-color:#0f766e}.mg-day[aria-pressed=true]{box-shadow:0 0 0 3px #0f172a;border-color:#0f172a}.mg-day:disabled{opacity:.4;cursor:default;background:transparent}.mg-day.miss::after{content:'';position:absolute;top:7px;left:7px;width:8px;height:8px;border-radius:50%;background:#d97706}
.l1{background:#f0fdfa}.l2{background:#ccfbf1}.l3{background:#99f6e4}.l4{background:#5eead4}
.mg-list{flex:1;min-height:160px;overflow:auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px}
.mg-inv{display:flex;align-items:center;gap:10px;width:100%;border:0;border-bottom:1px solid #eef2f7;background:none;padding:9px 13px;cursor:pointer;font-family:inherit;text-align:right}.mg-inv:hover{background:#f0fdfa}.mg-inv time{font-weight:900;color:#0f172a;font-size:.9rem;min-width:62px}.mg-inv span{flex:1;min-width:0;font-size:.84rem;font-weight:700;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mg-inv strong{font-size:.98rem;color:#0f766e;text-align:left;direction:ltr}.mg-inv strong small{display:block;color:#526077;font-size:.74rem;font-weight:700}.mg-inv.bad strong{color:#be123c}.mg-inv.void{opacity:.6}.mg-inv.void strong{text-decoration:line-through}
.mg-staff{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:12px}.mg-av{flex:none;width:50px;height:50px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:1.25rem;font-weight:900;color:#fff;background:var(--c)}
.mg-looks{display:grid;grid-template-columns:1fr 1fr;gap:14px}.mg-look{border:2px solid #e2e8f0;border-radius:18px;background:#fff;padding:12px;cursor:pointer;font-family:inherit;text-align:center;color:#0f172a;font-weight:900;font-size:1rem}.mg-look[aria-pressed=true]{border-color:#0f766e;box-shadow:0 0 0 3px rgba(15,118,110,.18)}.mg-look svg{display:block;width:100%;height:auto;border-radius:10px;margin-bottom:8px}
#shiftSummaryModal .mg-box{max-width:1060px;text-align:right;font-family:Cairo,sans-serif;direction:rtl}#shiftSummaryModal *{box-sizing:border-box}#shiftSummaryModal .mg-foot{display:flex;gap:10px;padding:12px 20px;background:#fff;border-top:1px solid #e2e8f0}
.sh-grid{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(0,1fr);gap:14px;align-items:start}
.sh-net{background:linear-gradient(135deg,#0f766e,#115e59);color:#fff;border-radius:18px;padding:13px 18px;margin-bottom:10px}.sh-net *{color:#fff}.sh-net strong{display:block;font-size:2rem;line-height:1.3;font-weight:900}.sh-net small{font-size:.86rem;font-weight:700}
.sh-four{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:10px}.sh-four .mg-kpi{padding:7px 10px}
.sh-pay{display:grid;grid-template-columns:118px 1fr auto;gap:10px;align-items:center;padding:5px 0;font-weight:800;font-size:.92rem;color:#1e293b}.sh-pay i{display:block;height:10px;border-radius:5px;background:#eef2f7;overflow:hidden}.sh-pay i u{display:block;height:100%;border-radius:5px;background:#0f766e}
.sh-line{display:flex;justify-content:space-between;gap:10px;padding:5px 0;border-top:1px dashed #e2e8f0;font-size:.89rem;font-weight:700;color:#475569}.sh-line b{white-space:nowrap}
.sh-in{display:grid;grid-template-columns:1fr 1fr;gap:9px;font-size:.84rem;font-weight:800;color:#334155}.sh-in label{display:block}.sh-in .mg-in{font-size:1.08rem;margin-top:3px}.sh-in .hot{border-color:#d97706;background:#fffdf5}
.sh-diff{margin-top:10px;border-radius:14px;padding:10px 14px;font-weight:900;background:#f1f5f9;color:#1e293b}.sh-diff.good{background:#dcfce7;color:#14532d}.sh-diff.less{background:#ffe4e6;color:#881337}.sh-diff.more{background:#dbeafe;color:#1e3a8a}.sh-diff .big{font-size:1.28rem}
.sh-bills{margin-top:10px}.sh-bills summary{cursor:pointer;font-weight:800;color:#0e7490;font-size:.92rem;padding:4px 0}.sh-bills .g{display:grid;grid-template-columns:repeat(6,1fr);gap:6px;margin-top:6px}.sh-bills label{font-size:.76rem;font-weight:800;text-align:center;color:#334155}.sh-bills .mg-in{padding:5px;text-align:center}
#reportsCenterModal .reports-shell{border-radius:22px;padding-top:0}#reportsCenterModal .reports-shell>.rep-top:first-child{margin:0 -20px 2px;padding:13px 20px;background:radial-gradient(120% 180% at 0 0,#155e75 0,transparent 55%),#0f172a}#reportsCenterModal .reports-shell>.rep-top:first-child h3{color:#fff;font-weight:900}#reportsCenterModal .reports-shell>.rep-top:first-child .rep-btn{background:rgba(255,255,255,.14);color:#fff}
@media(max-width:820px){.mg{padding:0}.mg-box{max-height:100vh;border-radius:0;min-height:60vh}.mg-pin .mg-box{border-radius:22px;min-height:0}.mg-hero,.mg-arc,.sh-grid,.mg-looks{grid-template-columns:1fr;height:auto}.mg-tiles{grid-template-columns:1fr 1fr}.mg-kpis{grid-template-columns:1fr 1fr}#arc-month .mg-kpi:last-child{grid-column:1/-1}#invoiceArchive .mg-box{height:100vh!important}.sh-four{grid-template-columns:1fr 1fr}.mg-list{max-height:55vh}#shiftSummaryModal .mg-foot{flex-wrap:wrap}.sh-pay{grid-template-columns:92px 1fr auto}.sh-bills .g{grid-template-columns:repeat(4,1fr)}}
@media(prefers-reduced-motion:reduce){.mg-box,.mg-shake{animation:none}.mg .side-card{transition:none}.mg .side-card:hover{transform:none}}`;
{ const st = document.createElement('style'); st.id = 'mg-css'; st.textContent = MG_CSS; document.head.appendChild(st); }

// أيقونات مرسومة هون: بتبيّن حتى بلا نت
const MG_ICONS = {
    cash: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6.5 12h.01M17.5 12h.01"/>',
    'clipboard-check': '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 13l2 2 4-4"/>',
    chart: '<path d="M4 4v16h16M8 16v-4M12 16V8M16 16v-6"/>',
    calendar: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
    users: '<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.5-6 6-6s6 2.5 6 6M16 5a3.5 3.5 0 0 1 0 6.5M18 14.5c2 .8 3 2.800 3 5.500"/>',
    shield: '<path d="M12 3l8 3v6c0 4.500-3.200 7.800-8 9-4.800-1.200-8-4.500-8-9V6zM9 12l2 2 4-4"/>',
    store: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6zM9 20v-6h6v6"/>',
    palette: '<path d="M12 3a9 9 0 1 0 0 18c1.500 0 2-1 1.500-2-.8-1.800.3-3 2-3H18c2 0 3-1.500 3-4 0-5-4-9-9-9z"/><path d="M7.500 11h.01M10 7h.01M15 7.500h.01"/>',
    boxes: '<path d="M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9"/>',
    tools: '<path d="M14.500 6a4 4 0 0 1 5-1l-2.800 2.800 1.500 1.500L21 6.500a4 4 0 0 1-5.500 5L7 20a2.100 2.100 0 0 1-3-3l8.500-8.500a4 4 0 0 1 2-2.500z"/>',
    tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM8 8h.01"/>',
    percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.500"/><circle cx="17" cy="17" r="2.500"/>',
    book: '<path d="M5 4h13v16H6a2 2 0 0 1-2-2V5a1 1 0 0 1 1-1zM4 18a2 2 0 0 1 2-2h12M8 8h6"/>',
    coins: '<ellipse cx="12" cy="6.500" rx="7" ry="3"/><path d="M5 6.500v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V6.500M5 12v5.500c0 1.700 3.100 3 7 3s7-1.300 7-3V12"/>',
    lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4M12 15v2"/>',
    tie: '<circle cx="12" cy="7" r="4"/><path d="M4 21c0-4 3-7 8-7s8 3 8 7M12 14l-1.500 4 1.500 2 1.500-2z"/>',
};
const mgIcon = n => `<svg class="mg-svg" viewBox="0 0 24 24" aria-hidden="true">${MG_ICONS[n] || MG_ICONS.boxes}</svg>`;
const mgUSD = v => `<bdi>${v < -0.004 ? '-' : ''}$${Math.abs(Number(v) || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</bdi>`;
const mgLBP = v => `<bdi>${Math.round(Number(v) || 0).toLocaleString('en-US')}</bdi> ل.ل`;
const mgLS = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } };
const mgTime = d => new Date(d).toLocaleTimeString('ar-LB-u-nu-latn', { hour: 'numeric', minute: '2-digit' });
function mgAgo(key) { // مفتاح يوم -> «اليوم / مبارح / من 3 أيام»
    const n = Math.round((repDate(localDateKey(new Date())) - repDate(key)) / 864e5);
    return n <= 0 ? 'اليوم' : n === 1 ? 'مبارح' : n === 2 ? 'من يومين' : n < 11 ? `من ${n} أيام` : `من ${n} يوم`;
}
function mgModal(id, icon, title, sub, body, width = 900, cls = '') {
    document.getElementById(id)?.remove();
    const w = document.createElement('div');
    w.id = id;
    w.className = 'mg pos-x-modal ' + cls;
    w.innerHTML = `<div class="mg-box" role="dialog" aria-modal="true" aria-label="${xEsc(title)}" style="max-width:${width}px"><div class="mg-head"><span class="mg-ic">${mgIcon(icon)}</span><div><h3>${title}</h3>${sub ? `<p>${sub}</p>` : ''}</div><button type="button" class="mg-x" data-x-close aria-label="إغلاق">✕</button></div><div class="mg-body" data-x-body>${body}</div></div>`;
    w.addEventListener('click', e => { if (e.target === w || e.target.closest('[data-x-close]')) xCloseModal(id); });
    document.body.appendChild(w);
    document.activeElement?.blur();
    return w;
}

// ---------- 🔒 الرمز السري: نافذة بنجوم بدل صندوق المتصفح اللي كان يبيّن الرمز ----------
// الخانة نوعها text بنقاط مش password: المتصفح كان يعبّيها لحالو بكلمة سر محفوظة
let mgPin = null;
// opts.check: فحص خاص بدل رمز الإدارة (بيرجّع true أو نص الغلط). opts.show: بيبيّن الأرقام (لرمز جديد)
function askPin(kind, label, message, opts = {}) {
    if (mgPin) mgPin.done(false);
    return new Promise(res => {
        const w = mgModal('mgPin', 'lock', xEsc(opts.title || 'الرمز السري'), xEsc(message), `<input id="mg-pin-in" class="mg-in" type="text" ${opts.show ? '' : 'style="-webkit-text-security:disc" '}inputmode="numeric" autocomplete="off" spellcheck="false" aria-label="الرمز السري"><div class="err" role="alert"></div>
            <div class="mg-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => `<button type="button" data-k="${n}">${n}</button>`).join('')}<button type="button" data-k="del" aria-label="امسح">⌫</button><button type="button" data-k="0">0</button><button type="button" data-k="ok" class="go">${opts.ok || 'دخول'}</button></div>`, 370, 'mg-pin');
        w.style.zIndex = 2147482000;
        const inp = w.querySelector('input'), err = w.querySelector('.err');
        let busy = false;
        const me = mgPin = {
            w, inp,
            done(v) { if (mgPin === me) mgPin = null; w.remove(); res(v); if (!v && typeof focusBarcodeInput === 'function') focusBarcodeInput(); },
            async ok() {
                if (busy || !inp.value.trim()) return;
                busy = true; err.textContent = '⏳';
                let good = false;
                try { good = opts.check ? await opts.check(inp.value.trim()) : await AuthGate.checkPin(kind, inp.value, label); } catch (e) { console.warn('pin', e); good = opts.check ? '⚠️ ' + cloudWhy(e) : false; }
                busy = false;
                if (mgPin !== me) return;
                if (good === true) return me.done(true);
                err.textContent = typeof good === 'string' ? good : '❌ الرمز غلط، جرّب مرة تانية';
                const box = w.querySelector('.mg-box'); box.classList.remove('mg-shake'); void box.offsetWidth; box.classList.add('mg-shake');
                inp.value = ''; inp.focus();
            }
        };
        w.addEventListener('click', e => {
            if (e.target === w || e.target.closest('[data-x-close]')) return me.done(false);
            const k = e.target.closest('[data-k]');
            if (!k) return;
            if (k.dataset.k === 'ok') me.ok(); else if (k.dataset.k === 'del') inp.value = inp.value.slice(0, -1); else inp.value += k.dataset.k;
            inp.focus();
        });
        setTimeout(() => inp.focus(), 30);
    });
}
// قبل أي نافذة تانية: وقت الرمز، الكبسات إلو بس
window.addEventListener('keydown', e => {
    if (!mgPin) return;
    if (!mgPin.w.isConnected) { mgPin.done(false); return; }
    e.stopImmediatePropagation();
    if (e.key === 'Enter') { e.preventDefault(); mgPin.ok(); }
    else if (e.key === 'Escape') { e.preventDefault(); mgPin.done(false); }
    else if (e.key === 'Tab' || /^F\d+$/.test(e.key)) e.preventDefault();
    else if (document.activeElement !== mgPin.inp) mgPin.inp.focus();
}, true);
function verifyReportsArchivePin(message) { return askPin('reports', 'التقارير والأرشيف', message || 'للتقارير والأرشيف والوردية'); }

// ---------- 🗂️ القوائم: كل بطاقة بتكبس الزر الأصلي المخفي ----------
const MG_LOOKS = { openShiftSummaryModal: ['#0f766e', 'clipboard-check'], openReportsCenterModal: ['#1d4ed8', 'chart'], openInventoryPage: ['#c2410c', 'boxes'], openToolsHub: ['#334155', 'tools'], openLabelsModal: ['#0f766e', 'tag'], openOffersModal: ['#be185d', 'percent'], openDebtBook: ['#6d28d9', 'book'], openExpenseModal: ['#b45309', 'cash'], openInvoiceArchive: ['#15803d', 'calendar'], openStaffModal: ['#1d4ed8', 'users'], openBackupModal: ['#0e7490', 'shield'], openAdminPage: ['#9f1239', 'store'], openLookModal: ['#6d28d9', 'palette'] };
function mgLive(fn) {
    if (fn === 'openShiftSummaryModal') {
        const last = mgLS('stopshop_day_closings_v1', []).map(x => x.closedAt).filter(Boolean).sort().pop();
        return last ? ['🔒 آخر إغلاق من هالجهاز: ' + mgAgo(localDateKey(new Date(last))) + ' ' + mgTime(last)] : ['ما في إغلاق محفوظ على هالجهاز'];
    }
    if (fn === 'openBackupModal') {
        const last = localStorage.getItem('stopshop_last_backup');
        return !last ? ['ما في نسخة بعد', 1] : ['آخر نسخة: ' + mgAgo(last), Math.round((Date.now() - repDate(last)) / 864e5) > 2];
    }
    if (fn === 'openDebtBook') {
        const l = refreshDebtCache().filter(d => Number(d.balanceUSD) > 0.009);
        return [l.length ? `${l.length} زبون · \u2066$${l.reduce((n, d) => n + Number(d.balanceUSD), 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\u2069` : 'ما في ديون'];
    }
    if (fn === 'openExpenseModal') {
        const l = getShiftEntries().filter(e => e.kind === 'expense' && localDateKey(e.date) === xToday());
        return [l.length ? `اليوم: ${l.length} بـ \u2066$${l.reduce((n, e) => n + Number(e.amountUSD), 0).toFixed(2)}\u2069` : 'ما في مصاريف اليوم'];
    }
    if (fn === 'openStaffModal') return currentEmployee ? ['هلق: ' + currentEmployee] : null;
    if (fn === 'openLookModal') return [document.body.classList.contains('v2') ? 'هلق: الجديد' : 'هلق: القديم'];
    return null;
}
function openSideMenu(name) {
    const store = document.getElementById('side-menu-' + name);
    if (!store) return;
    const buttons = [...store.querySelectorAll('button')], boss = name === 'manager';
    const card = (b, i) => {
        const fn = (b.getAttribute('onclick').match(/^\w+/) || [''])[0], look = MG_LOOKS[fn] || ['#334155', 'boxes'], c = look[0], live = mgLive(fn);
        const badge = b.querySelector('span[id$="-badge"]'), count = badge && badge.style.display !== 'none' ? badge.textContent.trim() : '';
        const label = [...b.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim();
        return `<button type="button" class="side-card" data-i="${i}" style="--c:${c};--t:${c}1a;${b.dataset.hero ? `--g:${b.dataset.hero};` : ''}"><span class="mg-ic">${mgIcon(look[1])}</span><span><b>${xEsc(label)}${count ? ` <span class="n">${xEsc(count)}</span>` : ''}</b><small>${xEsc(b.dataset.desc || '')}</small>${live ? `<small class="live${live[1] ? ' warn' : ''}">${xEsc(live[0])}</small>` : ''}</span></button>`;
    };
    const html = buttons.map(card), wait = boss ? getOfflineQueue().length : 0;
    const hero = html.filter((_, i) => buttons[i].dataset.hero), rest = html.filter((_, i) => !buttons[i].dataset.hero);
    const chips = !boss ? '' : `<div class="mg-chips"><span class="mg-chip">👤 ${xEsc(currentEmployee || '-')}</span>${wait ? `<span class="mg-chip warn">⏳ ${wait} فاتورة لسا ما انرفعت</span>` : '<span class="mg-chip ok">✓ كل الفواتير مرفوعة</span>'}${navigator.onLine ? '' : '<span class="mg-chip warn">📴 بلا نت</span>'}</div>`;
    const sub = boss ? new Date().toLocaleDateString('ar-LB-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
    const w = mgModal('sideMenu', { manager: 'tie', goods: 'boxes', money: 'coins' }[name], xEsc(store.dataset.title), sub,
        chips + (hero.length ? `<div class="mg-hero">${hero.join('')}</div>` : '') + (rest.length ? `<div class="${boss ? 'mg-tiles' : 'mg-cards'}">${rest.join('')}</div>` : ''), boss ? 960 : 760);
    w.addEventListener('click', e => {
        const c = e.target.closest('.side-card');
        if (!c) return;
        w.remove();
        buttons[c.dataset.i].click();
        setTimeout(focusBarcodeInput, 60);
    });
}

// ---------- 📅 أرشيف الفواتير: رزنامة الشهر وفواتير أي يوم ----------
const arc = { month: '', day: '', days: new Map(), q: '', show: 120, run: 0, busy: '', why: '' };
const arcEnd = m => { const [y, n] = m.split('-').map(Number); return localDateKey(new Date(y, n, 0)); };
async function openInvoiceArchive() {
    if (!(await verifyReportsArchivePin('لأرشيف الفواتير'))) return;
    const t = localDateKey(new Date());
    Object.assign(arc, { month: t.slice(0, 7), day: t, q: '', show: 120, why: '', busy: '' });
    const w = mgModal('invoiceArchive', 'calendar', 'أرشيف الفواتير', 'اكبس على أي يوم لتشوف فواتيرو، وعلى الفاتورة لتشوف أصنافها', '<div class="mg-arc"><div id="arc-month"></div><div id="arc-day"></div></div>', 1180);
    w.querySelector('.mg-box').style.height = '94vh';
    w.addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.day) { arc.day = b.dataset.day; arc.show = 120; arc.q = ''; arcPaint(); arcSync([arc.day]); }
        else if (b.dataset.go) { const [y, m] = arc.month.split('-').map(Number); arc.month = localDateKey(new Date(y, m - 1 + Number(b.dataset.go), 1)).slice(0, 7); arc.day = arc.month === t.slice(0, 7) ? t : arcEnd(arc.month); arc.q = ''; arc.show = 120; arcLoad(); }
        else if (b.dataset.fetch) arcSync(null);
        else if (b.dataset.more) { arc.show += 300; arcList(); }
        else if (b.dataset.inv) { window.archivedInvoicesCache = arc.shown; showInvoiceItems(Number(b.dataset.inv)); }
    });
    w.addEventListener('input', e => { if (e.target.id === 'arc-q') { arc.q = e.target.value; arc.show = 120; arcList(); } });
    await arcLoad();
    arcSync([arc.day]);
}
async function arcLoad() {
    const run = ++arc.run, from = repDate(arc.month + '-01'), all = await InvoiceStore.list(from, new Date(from.getFullYear(), from.getMonth() + 1, 1), 100000);
    if (run !== arc.run || !document.getElementById('invoiceArchive')) return;
    const c = repClean(all), days = new Map(), at = s => { const k = localDateKey(new Date(s.date)); if (!days.has(k)) days.set(k, { list: [], voids: [] }); return days.get(k); };
    c.list.forEach(s => at(s).list.push(s));
    c.voids.forEach(s => at(s).voids.push({ ...s, voided: true }));
    days.forEach(d => { d.t = repTotals(d.list); });
    arc.days = days; arc.total = repTotals(c.list);
    arcPaint();
}
// اليوم المفتوح بينجاب لحالو. باقي أيام الشهر بكبسة، حتى ما نصرف الحصة
async function arcSync(only) {
    if (!navigator.onLine) { arc.why = 'بلا نت: هودي الفواتير المحفوظة على هالجهاز بس'; arcPaint(); return; }
    if (arc.busy) return;
    const t = localDateKey(new Date()), end = arcEnd(arc.month), cur = repMarks().cur[t];
    let days = only ? only.flatMap(d => repMissing(d, d)) : repMissing(arc.month + '-01', end < t ? end : t);
    if (only && only.includes(t) && !days.includes(t) && (!cur || Date.now() - cur.at > 120000)) days.push(t);
    days = [...new Set(days)].sort().reverse();
    if (!days.length) return;
    let reads = 0, n = 0;
    arc.why = '';
    try {
        for (const d of days) {
            if (!document.getElementById('invoiceArchive')) break;
            arc.busy = days.length > 2 ? `عم نجيب الأيام: ${++n} من ${days.length}` : 'عم نجيب فواتير باقي الأجهزة...';
            arcNote();
            reads += await repFetchDay(d);
            if (!only && reads >= REP_MAX_READS) { arc.why = 'وقفنا هون لليوم حتى ما تخلص حصة Firebase. كمّل بكرا.'; break; }
        }
    } catch (e) { console.warn('archive', e); arc.why = cloudWhy(e); }
    arc.busy = '';
    await arcLoad();
}
function arcNote() {
    const el = document.getElementById('arc-note');
    if (!el) return;
    const t = localDateKey(new Date()), end = arcEnd(arc.month), miss = repMissing(arc.month + '-01', end < t ? end : t).length;
    el.innerHTML = arc.busy ? `<div class="mg-note" style="background:#ecfeff;border-color:#a5f3fc;color:#155e75;">⏳ ${xEsc(arc.busy)}</div>`
        : (arc.why ? `<div class="mg-note">⚠️ ${xEsc(arc.why)}</div>` : '') + (miss ? `<div class="mg-note" style="display:flex;align-items:center;gap:10px;"><span style="flex:1;">🟠 ${miss} يوم ممكن يكون ناقص فواتير من باقي الأجهزة</span><button type="button" class="mg-btn" data-fetch="1" style="padding:4px 12px;">جيبهن</button></div>` : '');
}
function arcPaint() {
    const box = document.getElementById('arc-month');
    if (!box) return;
    const t = localDateKey(new Date()), [y, m] = arc.month.split('-').map(Number), first = new Date(y, m - 1, 1), len = new Date(y, m, 0).getDate();
    const nets = [...arc.days.values()].map(d => d.t.net).filter(v => v > 0), max = Math.max(...nets, 1), open = nets.length;
    const miss = new Set(repMissing(arc.month + '-01', arcEnd(arc.month) < t ? arcEnd(arc.month) : t)), T = arc.total || repTotals([]);
    const names = ['أحد', 'تنين', 'تلاتا', 'أربعا', 'خميس', 'جمعة', 'سبت'];
    let cells = '<span></span>'.repeat(first.getDay());
    for (let d = 1; d <= len; d++) {
        const k = `${arc.month}-${String(d).padStart(2, '0')}`, x = arc.days.get(k), net = x ? x.t.net : 0;
        cells += `<button type="button" class="mg-day ${net > 0 ? 'l' + Math.max(1, Math.ceil(net / max * 4)) : ''} ${miss.has(k) ? 'miss' : ''}" data-day="${k}" aria-pressed="${k === arc.day}" ${k > t ? 'disabled' : ''} aria-label="${d}/${m}${x ? `، ${x.t.count} فاتورة، ${net.toFixed(2)} دولار` : ''}"><i>${d}</i><em>${x ? (net < 0 ? '-$' : '$') + Math.abs(Math.round(net)).toLocaleString('en-US') : ''}</em></button>`;
    }
    box.innerHTML = `<div class="mg-month"><button type="button" data-go="-1" aria-label="الشهر اللي قبل">❮</button><b>${first.toLocaleDateString('ar-LB-u-nu-latn', { month: 'long', year: 'numeric' })}</b><button type="button" data-go="1" aria-label="الشهر اللي بعد" ${arc.month >= t.slice(0, 7) ? 'disabled' : ''}>❯</button></div>
        <div class="mg-kpis"><div class="mg-kpi main"><small>صافي الشهر</small><strong>${mgUSD(T.net)}</strong><small>${mgLBP(T.netLBP)}</small></div><div class="mg-kpi"><small>الفواتير</small><strong>${T.count.toLocaleString('en-US')}</strong><small>${T.backs ? `↩️ مرتجع ${T.backs}` : 'بلا مرتجع'}</small></div><div class="mg-kpi"><small>معدل اليوم</small><strong>${mgUSD(open ? T.net / open : 0)}</strong><small>${open} يوم بيع</small></div></div>
        <div id="arc-note"></div><div class="mg-cal">${names.map(n => `<span>${n}</span>`).join('')}${cells}</div>`;
    arcNote();
    const day = arc.days.get(arc.day) || { t: repTotals([]) };
    document.getElementById('arc-day').innerHTML = `<div class="mg-month"><b>${repDate(arc.day).toLocaleDateString('ar-LB-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' })}</b></div>
        <div class="mg-kpis" style="grid-template-columns:1.4fr 1fr;"><div class="mg-kpi main"><small>صافي اليوم</small><strong>${mgUSD(day.t.net)}</strong><small>${mgLBP(day.t.netLBP)}</small></div><div class="mg-kpi"><small>الفواتير</small><strong>${day.t.count}</strong><small>${day.t.backs ? `↩️ مرتجع ${day.t.backs}: ${mgUSD(day.t.backUSD)}` : 'بلا مرتجع'}</small></div></div>
        <input id="arc-q" class="mg-in" placeholder="🔎 رقم الفاتورة، المبلغ، الموظف أو اسم صنف" value="${xEsc(arc.q)}" style="margin-bottom:8px;"><div id="arc-list" class="mg-list"></div>`;
    arcList();
}
function arcList() {
    const box = document.getElementById('arc-list'), d = arc.days.get(arc.day);
    if (!box) return;
    let list = d ? [...d.list, ...d.voids].sort((a, b) => String(b.date).localeCompare(String(a.date))) : [];
    const q = arc.q.trim().toLowerCase(), amt = /^[\d٠-٩.,٬٫،\s$]+$/.test(q) ? parseReviewAmount(q) : null;
    if (q) list = list.filter(s => String(s.invoiceNumber).toLowerCase().includes(q) || String(s.employee || '').toLowerCase().includes(q) || (amt && matchesAmount(s, amt)) || (s.items || []).some(i => String(i.name || '').toLowerCase().includes(q)));
    arc.shown = list;
    box.innerHTML = list.length ? list.slice(0, arc.show).map((s, i) => {
        const back = repBack(s), k = payKind(s.paymentMeta && s.paymentMeta.method), names = (s.items || []).map(x => x.name).filter(Boolean);
        const how = back ? '↩️ مرتجع' : s.voided ? '🗑️ ملغاة' : repDebt(s) > 0.004 ? '📒 دين' : k === 'Wish' ? '📱 Wish' : k ? '💳 بطاقة' : '💵 كاش';
        return `<button type="button" class="mg-inv ${back ? 'bad' : ''} ${s.voided ? 'void' : ''}" data-inv="${i}"><time>${mgTime(s.date)}</time><span>${how} · ${xEsc(s.employee || '-')}<br>${xEsc(names.slice(0, 3).join('، '))}${names.length > 3 ? ` +${names.length - 3}` : ''}</span><strong>${mgUSD(s.totalUSD)}<small>${Math.round(Number(s.totalLBP) || 0).toLocaleString('en-US')} L.L</small></strong></button>`;
    }).join('') + (list.length > arc.show ? `<button type="button" class="mg-btn" data-more="1" style="display:block;margin:10px auto;">بيّن أكتر (باقي ${list.length - arc.show})</button>` : '')
        : `<p class="mg-empty">${q ? 'ما في فاتورة بهالبحث' : arc.busy ? '⏳ عم نجيب الفواتير...' : 'ما في فواتير بهاليوم'}</p>`;
}

// ---------- 🧮 عدّاد فئات المصاري بإغلاق اليوم ----------
const BILLS = [['usd', [100, 50, 20, 10, 5, 1]], ['lbp', [100000, 50000, 20000, 10000, 5000, 1000]]];
function mgBillsHtml() {
    return BILLS.map(([c, list]) => `<div class="g">${list.map(v => `<label>${c === 'usd' ? '$' + v : v / 1000 + ' ألف'}<input class="mg-in" type="number" min="0" inputmode="numeric" data-bill="${c}" data-v="${v}" placeholder="0"></label>`).join('')}</div>`).join('');
}
function mgBillsSum(e) {
    const c = e.target.dataset.bill;
    if (!c) return;
    const all = [...document.querySelectorAll(`#shiftSummaryModal [data-bill=${c}]`)], sum = all.reduce((n, i) => n + (Math.max(0, parseInt(i.value, 10) || 0)) * Number(i.dataset.v), 0);
    document.getElementById('drawer-count-' + c).value = all.some(i => i.value !== '') ? sum : '';
    updateDrawerDiff();
}
{
    const g = document.getElementById('sh-bills-body');
    if (g) { g.innerHTML = mgBillsHtml(); g.addEventListener('input', mgBillsSum); }
}

// ---------- 👥 الموظفين ----------
const MG_AV = ['#0f766e', '#1d4ed8', '#6d28d9', '#b45309', '#be185d', '#0e7490'];
async function openStaffModal() {
    if (!(await askPin('admin', 'الإدارة', 'رمز الإدارة، لإدارة الموظفين'))) return;
    mgModal('staffModal', 'users', 'الموظفين', 'كل موظف إلو رمز وسلة لحالو، ومبيعاتو بتبيّن بالوردية وبالتقارير', `
        <form class="mg-card" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;" onsubmit="event.preventDefault();addStaffMember();">
            <input id="staff-new-name" class="mg-in" placeholder="اسم الموظف الجديد" autocomplete="off" style="flex:2;min-width:170px;">
            <input id="staff-new-pin" class="mg-in" type="password" inputmode="numeric" autocomplete="new-password" placeholder="رمز من 4 لـ 8 أرقام" style="flex:1;min-width:150px;">
            <button type="submit" class="mg-btn go">➕ زيد موظف</button>
        </form><div id="staff-list"><p class="mg-empty">⏳ عم نجيب الموظفين...</p></div>`, 900);
    await loadStaffList();
}
function renderStaffList() {
    const box = document.getElementById('staff-list');
    if (!box) return;
    const today = xToday(), sold = new Map();
    getShiftEntries().filter(e => localDateKey(e.date) === today && !e.isRefund && !e.kind && !e.voided).forEach(e => { const s = sold.get(e.employee) || { n: 0, usd: 0 }; s.n++; s.usd += Number(e.totalUSD) || 0; sold.set(e.employee, s); });
    box.innerHTML = staffCache.length ? `<div class="mg-staff">${staffCache.map((s, i) => {
        const st = sold.get(s.name) || { n: 0, usd: 0 }, off = s.active === false, id = xEsc(s.docId);
        return `<div class="mg-card" style="--c:${off ? '#64748b' : MG_AV[i % MG_AV.length]};"><div style="display:flex;gap:12px;align-items:center;"><span class="mg-av">${xEsc([...String(s.name || '?').trim()][0] || '?')}</span><div style="min-width:0;"><b style="font-size:1.08rem;color:#0f172a;overflow-wrap:anywhere;">${xEsc(s.name)}</b><div style="font-size:.83rem;font-weight:800;color:${off ? '#b45309' : '#15803d'};">${off ? '⏸️ موقّف، ما بيفوت' : s.name === currentEmployee ? '🟢 عم يشتغل هلق' : '✓ فعّال'}</div></div></div>
            <div style="margin:10px 0;font-size:.88rem;font-weight:700;color:#475569;">اليوم على هالجهاز: <b style="color:#0f172a;">${st.n} فاتورة · ${mgUSD(st.usd)}</b>${s.pinHash ? '' : s.pin ? '<br>⚠️ رمزو قديم، بيتشفّر بأول دخول' : '<br>⚠️ بلا رمز'}</div>
            <div style="display:flex;gap:7px;"><button type="button" class="mg-btn" style="flex:1;padding:7px;" onclick="changeStaffPin('${id}')">🔑 الرمز</button><button type="button" class="mg-btn" style="flex:1;padding:7px;" onclick="toggleStaffActive('${id}')">${off ? '▶️ فعّل' : '⏸️ وقّف'}</button><button type="button" class="mg-btn red" style="padding:7px 12px;" aria-label="حذف" onclick="deleteStaffMember('${id}')">🗑️</button></div></div>`;
    }).join('')}</div>` : '<p class="mg-empty">ما في موظفين بعد. زيد أول واحد من فوق.</p>';
}

// ---------- 💾 النسخة الاحتياطية ----------
async function openBackupModal() {
    if (!(await verifyReportsArchivePin('للنسخة الاحتياطية'))) return;
    const last = localStorage.getItem('stopshop_last_backup'), old = !last || (Date.now() - repDate(last)) / 864e5 > 2, row = (i, n, t) => `<div class="mg-kpi" style="text-align:center;"><small>${i} ${t}</small><strong>${n}</strong></div>`;
    mgModal('backupModal', 'shield', 'نسخة احتياطية', 'ملف حماية بينحفظ على هالكمبيوتر', `
        <div class="sh-diff ${old ? 'less' : 'good'}" style="margin:0 0 12px;text-align:center;"><div class="big">${last ? 'آخر نسخة: ' + mgAgo(last) : 'ما في نسخة على هالجهاز بعد'}</div>${last ? `<small><bdi>${last.split('-').reverse().join('/')}</bdi></small>` : ''}</div>
        <div class="mg-kpis" style="grid-template-columns:1fr 1fr 1fr;">${row('📦', (products || []).length.toLocaleString('en-US'), 'صنف')}${row('📒', refreshDebtCache().filter(d => Number(d.balanceUSD) > 0).length, 'زبون عليه دين')}${row('⏳', getOfflineQueue().length, 'فاتورة ما انرفعت')}</div>
        <p style="font-weight:700;color:#475569;font-size:.9rem;margin:4px 0 14px;">بينزل بمجلد التنزيلات (Downloads). انسخو على USB كل كم يوم. والنظام بينزّل نسخة لحالو كل ما تسكّر اليوم.</p>
        <button type="button" class="mg-btn go" style="width:100%;padding:13px;font-size:1.05rem;" onclick="this.disabled=true;runDailyBackup({auto:true}).finally(()=>xCloseModal('backupModal'))">💾 نزّل نسخة هلق</button>`, 520);
}

// ---------- 🎨 شكل الشاشة ----------
function openLookModal() {
    const isNew = document.body.classList.contains('v2'), svg = (a, b, c) => `<svg viewBox="0 0 200 110" aria-hidden="true"><rect width="200" height="110" fill="${a}"/><rect x="156" y="6" width="38" height="98" rx="5" fill="#fff"/>${b.map((f, i) => `<rect x="160" y="${11 + i * 15}" width="30" height="11" rx="3" fill="${f}"/>`).join('')}<rect x="52" y="6" width="98" height="14" rx="5" fill="#fff"/><rect x="52" y="25" width="98" height="79" rx="5" fill="#fff"/>${[33, 46, 59].map(y => `<rect x="60" y="${y}" width="82" height="7" rx="3" fill="#e2e8f0"/>`).join('')}<rect x="6" y="6" width="40" height="98" rx="5" fill="#fff"/><rect x="6" y="72" width="40" height="32" rx="5" fill="${c}"/></svg>`;
    const w = mgModal('lookModal', 'palette', 'شكل الشاشة', 'بيتغيّر على هالجهاز بس', `<div class="mg-looks"><button type="button" class="mg-look" data-look="1" aria-pressed="${isNew}">${svg('#eef2f7', ['#16a34a', '#1e3a8a', '#6d28d9', '#f1f5f9', '#f1f5f9', '#f1f5f9'], '#0f172a')}${isNew ? '✓ ' : ''}الجديد</button><button type="button" class="mg-look" data-look="" aria-pressed="${!isNew}">${svg('#f1f2f6', ['#27ae60', '#2980b9', '#8e44ad', '#f39c12', '#16a085', '#e74c3c'], '#2d3436')}${isNew ? '' : '✓ '}القديم</button></div>`, 620);
    w.addEventListener('click', e => { const b = e.target.closest('.mg-look'); if (!b) return; if (!!b.dataset.look !== isNew) switchCashierLook(); xCloseModal('lookModal'); });
}

// ---------- 🛡️ لوحة الإدارة: صفحة الموقع، وهيي بتطلب رمزها ----------
function openAdminPage() { window.open('index.html?admin=1', '_blank'); }
