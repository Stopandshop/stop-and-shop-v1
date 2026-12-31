// ============================================================
// Stop & Shop — ترتيب لوحة الإدارة بأقسام
// ما بيشيل ولا أداة: بينقل العناصر الموجودة بـ index.html (نفس الأرقام والدوال) كل وحدة لقسمها
// ============================================================
(() => {
    const TABS = [
        ['home', '🏠', 'الرئيسية'],
        ['products', '📦', 'الأصناف'],
        ['images', '🖼️', 'الصور'],
        ['files', '📥', 'ملفات Excel'],
        ['sales', '🧾', 'المبيعات'],
        ['customers', '👥', 'الزبائن'],
        ['settings', '⚙️', 'الإعدادات']
    ];
    const $ = id => document.getElementById(id);
    const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    let panels = {}, dash = null;

    const CSS = `
#admin-dashboard { background: #f4f5f8 !important; color: #1f2937 !important; padding: 0 !important; border: 1px solid #e5e7eb !important; overflow: clip; font-family: 'Tajawal', 'Cairo', sans-serif; }
#admin-dashboard .ap-head { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: linear-gradient(135deg,#101114,#2a2b32); color: #fff; }
#admin-dashboard .ap-head h2 { margin: 0; font-size: 1.15rem; flex: 1; }
.ap-head button, #ap-back { border: 0; border-radius: 10px; padding: 9px 14px; font: 700 .9rem inherit; font-family: inherit; cursor: pointer; background: rgba(255,255,255,.14); color: #fff; }
.ap-tabs { position: sticky; top: var(--ap-top, 0px); z-index: 900; display: flex; gap: 6px; padding: 10px 14px; background: #fff; border-bottom: 1px solid #e5e7eb; overflow-x: auto; scrollbar-width: none; }
.ap-tabs button { flex: 1 0 auto; border: 0; background: #f1f3f6; color: #475569; border-radius: 12px; padding: 10px 14px; font: 700 .95rem 'Tajawal','Cairo',sans-serif; cursor: pointer; white-space: nowrap; position: relative; }
.ap-tabs button.on { background: #c8102e; color: #fff; }
.ap-tabs button:focus-visible, .ap-card:focus-visible { outline: 3px solid #93c5fd; outline-offset: 1px; }
.ap-badge { background: #f97316; color: #fff; border-radius: 999px; padding: 0 7px; font-size: .75rem; margin-inline-start: 4px; }
.ap-panel { display: none; padding: 18px; }
.ap-panel.on { display: block; }
.ap-title { margin: 22px 0 10px; font-size: 1rem; color: #64748b; font-weight: 800; }
.ap-title:first-child { margin-top: 0; }
.ap-cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
.ap-card { display: flex; align-items: center; gap: 12px; text-align: right; background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 14px; min-height: 80px; cursor: pointer; font-family: inherit; box-shadow: 0 1px 3px rgba(0,0,0,.04); transition: border-color .15s, box-shadow .15s; }
.ap-card:hover { border-color: #c8102e; box-shadow: 0 8px 20px rgba(200,16,46,.12); }
.ap-card .ic { flex-shrink: 0; width: 48px; height: 48px; border-radius: 14px; display: flex; align-items: center; justify-content: center; font-size: 1.45rem; }
.ap-card b { display: block; color: #111827; font-size: 1rem; }
.ap-card small { color: #64748b; font-size: .82rem; line-height: 1.45; display: block; }
.ap-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
.ap-stat { background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 14px 16px; }
.ap-stat span { display: block; font-size: .85rem; color: #64748b; }
.ap-stat strong { font-size: 1.45rem !important; color: #111827; }
.ap-box { background: #fff !important; color: #1f2937; border: 1px solid #e5e7eb !important; border-radius: 16px !important; padding: 18px !important; margin: 0 0 16px !important; box-shadow: none !important; }
.ap-files { display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 14px; }
.ap-files > div { margin: 0 !important; border-width: 1px !important; border-style: solid !important; border-radius: 16px !important; }
.ap-more { margin-top: 18px; background: #fff; border: 1px solid #e5e7eb; border-radius: 16px; padding: 0 16px; }
.ap-more > summary { cursor: pointer; padding: 14px 0; font-weight: 800; color: #475569; }
.ap-more > div { margin-bottom: 16px !important; }
#admin-dashboard #inventory-section { scroll-margin-top: calc(var(--ap-top, 0px) + 76px); }
#inventory-section h3 { margin: 0 0 10px; color: #111827; }
#st-progress { font-size: .92rem; color: #475569; margin-bottom: 12px; }
#st-progress b { color: #111827; }
.st-bar { height: 10px; background: #e5e7eb; border-radius: 999px; overflow: hidden; margin-bottom: 6px; }
.st-bar i { display: block; height: 100%; background: #16a34a; border-radius: 999px; }
#st-tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
#inventory-section button { border: 0; border-radius: 10px; font-family: inherit; font-weight: 800; cursor: pointer; min-height: 40px; }
#inventory-section button:disabled { opacity: .5; }
#inventory-section button:focus-visible, #inventory-section input:focus-visible, #inventory-section select:focus-visible { outline: 3px solid #93c5fd; outline-offset: 1px; }
#st-tabs button { background: #f1f3f6; color: #334155; padding: 8px 14px; font-size: .95rem; }
#st-tabs button b { background: #fff; border-radius: 999px; padding: 1px 8px; font-size: .82rem; color: #111827; margin-inline-start: 4px; }
#st-tabs button[aria-pressed="true"] { background: #c8102e; color: #fff; }
.st-find { display: flex; gap: 8px; margin-bottom: 10px; }
#inventory-section .st-find input, #inventory-section .st-find select { box-sizing: border-box; margin: 0; padding: 11px 12px; border: 2px solid #cbd5e1; border-radius: 12px; font: 700 1rem 'Tajawal','Cairo',sans-serif; background: #fff; color: #111827; min-width: 0; }
.st-find input { flex: 2; } .st-find select { flex: 1; }
#st-tools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
#st-tools:not(:empty) { margin-bottom: 10px; }
#st-tools button { padding: 9px 14px; font-size: .95rem; }
#st-tools small { color: #64748b; }
#inventory-section #inventory-table-body { display: grid; gap: 8px; }
.st-row { display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 10px 12px; }
.st-name { flex: 1; min-width: 0; }
.st-name b { display: block; color: #111827; font-size: 1.02rem; overflow-wrap: anywhere; }
.st-name small { display: block; color: #64748b; font-size: .82rem; overflow-wrap: anywhere; }
.st-name span { display: inline-block; margin-top: 4px; border-radius: 8px; padding: 1px 8px; font-size: .82rem; font-weight: 700; }
.st-ok { background: #dcfce7; color: #166534; } .st-no { background: #f1f5f9; color: #475569; } .st-old { background: #ffedd5; color: #9a3412; }
.st-qty { flex: none; width: 92px; text-align: center; border-radius: 12px; padding: 6px 4px; }
.st-qty b { display: block; font-size: 1.35rem; line-height: 1.2; } .st-qty small { font-size: .76rem; font-weight: 700; }
.st-qty.green { background: #dcfce7; color: #166534; } .st-qty.orange { background: #ffedd5; color: #9a3412; } .st-qty.red { background: #fee2e2; color: #b91c1c; } .st-qty.gray { background: #f1f5f9; color: #475569; }
.st-act { flex: none; display: flex; align-items: center; gap: 6px; }
.st-act button { background: #f1f3f6; color: #334155; padding: 0 11px; font-size: .92rem; }
.st-act .st-buy { background: #fef3c7; color: #92400e; min-width: 92px; }
#inventory-section .st-act input { box-sizing: border-box; width: 62px; height: 40px; margin: 0; padding: 4px; border: 2px solid #cbd5e1; border-radius: 10px; text-align: center; font: 800 1rem 'Tajawal','Cairo',sans-serif; background: #fff; color: #111827; }
#inventory-section .st-on input { border-color: #f59e0b; background: #fffbeb; }
.st-on { white-space: nowrap; font-weight: 800; }
.st-add { display: inline-flex; gap: 4px; } .st-add button { background: #16a34a !important; color: #fff !important; }
.st-empty { text-align: center; color: #64748b; padding: 22px; font-weight: 700; }
#st-more { width: 100%; margin-top: 10px; background: #e2e8f0; color: #1f2937; padding: 11px; font-size: .95rem; }
@media (max-width: 700px) { .st-row { flex-wrap: wrap; } .st-act { width: 100%; justify-content: space-between; } .st-find { flex-direction: column; } .st-qty { width: 78px; } #st-tabs button { flex: 1 0 40%; } }
#ap-find { width: 100%; box-sizing: border-box; padding: 14px 16px; border: 2px solid #c8102e; border-radius: 14px; font: 700 1.05rem 'Tajawal','Cairo',sans-serif; }
#ap-found { display: grid; gap: 6px; margin-top: 8px; }
.ap-row { display: flex; align-items: center; gap: 10px; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 8px 12px; cursor: pointer; font-family: inherit; text-align: right; color: #111827; }
.ap-row:hover { border-color: #c8102e; }
.ap-row b { flex: 1; } .ap-row small { color: #64748b; }
#admin-rate-control { margin: 0 !important; box-shadow: none !important; }
.ap-label { display: block; font-size: .85rem; font-weight: 700; color: #475569; margin: 10px 0 4px; }
#admin-dashboard #add-product-form { margin: 0 0 16px !important; scroll-margin-top: calc(var(--ap-top, 0px) + 76px); }
#admin-dashboard #add-product-form { padding: 16px !important; background: #f8fafc; }
#admin-dashboard #add-product-form #form-title { margin: 0 0 12px; font-size: 1.2rem; color: #111827; overflow-wrap: anywhere; }
.pf-grid { display: grid; grid-template-columns: minmax(0, 1fr) 250px; gap: 12px; align-items: start; }
.pf-main { display: grid; gap: 12px; min-width: 0; }
.pf-box { background: #fff; border: 1px solid #e5e7eb; border-radius: 14px; padding: 14px; min-width: 0; }
.pf-box h4 { margin: 0 0 10px; font-size: 1.02rem; color: #111827; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; }
.pf-box h4 small { color: #64748b; font-weight: 700; font-size: .84rem; }
.pf-box label { display: block; font-size: .88rem; font-weight: 700; color: #475569; margin: 0 0 4px; }
#admin-dashboard #add-product-form .pf-box input, #admin-dashboard #add-product-form .pf-box select { box-sizing: border-box; width: 100%; min-height: 46px; margin: 0 0 10px; padding: 10px 12px; font: 700 1.05rem 'Tajawal','Cairo',sans-serif; background: #fff; color: #111827; border: 2px solid #cbd5e1 !important; }
#admin-dashboard #add-product-form .pf-box input:focus, #admin-dashboard #add-product-form .pf-box select:focus { border-color: #c8102e !important; }
#admin-dashboard #add-product-form .pf-box input::placeholder { color: #94a3b8; font-weight: 500; }
#admin-dashboard #add-product-form .pf-box input[readonly] { background: #f1f5f9; border-color: #e2e8f0 !important; }
#admin-dashboard #add-product-form .pf-box input[dir="ltr"] { text-align: left; }
.pf-two { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 0 10px; }
.pf-money { display: grid; grid-template-columns: 92px minmax(0, 1fr) minmax(0, 1fr); gap: 8px 10px; align-items: center; }
.pf-money > b { text-align: center; color: #64748b; font-size: .85rem; }
.pf-money label { margin: 0; }
.pf-money label.pf-key { color: #111827; font-size: 1rem; font-weight: 800; }
#admin-dashboard #add-product-form .pf-money input { margin: 0; text-align: center; }
#admin-dashboard #add-product-form .pf-money input.pf-key { border-color: #16a34a !important; background: #f0fdf4; font-size: 1.2rem; font-weight: 800; }
.pf-profit { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 10px; color: #475569; font-size: .92rem; font-weight: 700; }
.pf-profit label { margin: 0; }
#admin-dashboard #add-product-form .pf-profit input { width: 92px; min-height: 36px; margin: 0; padding: 4px; text-align: center; font-weight: 800; }
#admin-dashboard #add-product-form .pf-check { display: flex; align-items: center; gap: 10px; margin: 0; min-height: 40px; cursor: pointer; color: #b91c1c; font-size: .95rem; }
#admin-dashboard #add-product-form .pf-check input { width: 22px; min-height: 22px; height: 22px; margin: 0; padding: 0; flex: none; }
details.pf-box { padding: 0 14px; }
details.pf-box > summary { cursor: pointer; padding: 13px 0; font-weight: 800; color: #334155; }
details.pf-box[open] { padding-bottom: 10px; }
.pf-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 6px; font-size: .9rem; color: #475569; }
.pf-stats div { display: flex; justify-content: space-between; gap: 8px; background: #f8fafc; border-radius: 8px; padding: 7px 10px; }
.pf-stats b { color: #111827; }
#new-image-preview { width: 100%; max-height: 200px; box-sizing: border-box; object-fit: contain; border: 1px solid #e5e7eb; border-radius: 12px; background: #fff; margin-bottom: 8px; }
#photo-upload-status { display: block; font-weight: 700; font-size: .9rem; }
.pf-btn { display: block; width: 100%; min-height: 44px; border: 0; border-radius: 10px; margin: 0 0 8px; color: #fff; font: 800 .98rem 'Tajawal','Cairo',sans-serif; cursor: pointer; }
.pf-photo small { display: block; color: #64748b; font-size: .82rem; margin-bottom: 10px; }
.pf-save { position: sticky; bottom: 0; z-index: 20; display: flex; gap: 10px; margin: 12px -16px 12px; padding: 12px 16px; background: #fff; border-top: 1px solid #e5e7eb; border-bottom: 1px solid #e5e7eb; box-shadow: 0 -6px 16px rgba(15,23,42,.07); }
.pf-save button { min-height: 50px; font: 800 1.05rem 'Tajawal','Cairo',sans-serif; }
#admin-dashboard .pf-save #save-btn { flex: 3; font-size: 1.1rem; }
.pf-save .btn-cancel { flex: 1; background: #e2e8f0; color: #334155; }
#admin-dashboard #add-product-form button:focus-visible, #admin-dashboard #add-product-form summary:focus-visible { outline: 3px solid #93c5fd; outline-offset: 1px; }
@media (max-width: 800px) { .pf-grid { grid-template-columns: minmax(0, 1fr); } .pf-money { grid-template-columns: 74px minmax(0, 1fr) minmax(0, 1fr); gap: 8px 6px; } }
#ap-back { display: none; position: fixed; bottom: 18px; left: 50%; transform: translateX(-50%); z-index: 2500; background: #c8102e; box-shadow: 0 8px 24px rgba(0,0,0,.3); font-family: 'Tajawal','Cairo',sans-serif; }
body.ap-closed #ap-back { display: block; }
body.ap-open .shop-hero, body.ap-open .shop-stories, body.ap-open #reward-section, body.ap-open #offers-banner, body.ap-open .points-checker-container, body.ap-open .floating-social, body.ap-open .install-tip { display: none !important; }
body.ap-open:not([data-ap-tab="products"]) .controls, body.ap-open:not([data-ap-tab="products"]) #products-container { display: none !important; }
@media (max-width: 600px) { .ap-panel { padding: 12px; } .ap-cards { grid-template-columns: 1fr 1fr; gap: 8px; } .ap-card { flex-direction: column; text-align: center; padding: 12px 8px; gap: 6px; } .ap-card small { display: none; } .ap-files { grid-template-columns: 1fr; } .ap-tabs { padding: 8px; } }
`;

    function openTab(name, noFocus) {
        if (!panels[name]) name = 'home';
        document.body.dataset.apTab = name;
        document.querySelectorAll('.ap-tabs button').forEach(b => {
            const on = b.dataset.tab === name;
            b.classList.toggle('on', on);
            b.setAttribute('aria-selected', on);
        });
        Object.entries(panels).forEach(([k, p]) => p.classList.toggle('on', k === name));
        if (name === 'products' && !noFocus) setTimeout(() => { if (window.innerWidth > 700) $('ap-find')?.focus({ preventScroll: true }); }, 30);
    }
    const goTop = () => { window.scrollTo({ top: 0, behavior: 'instant' }); document.body.scrollTop = 0; };

    // بطاقة كبيرة: أيقونة + اسم + شرح صغير
    function card(icon, color, title, desc, run) {
        const b = el(`<button type="button" class="ap-card"><span class="ic" style="background:${color}1c;">${icon}</span><span><b>${title}</b><small>${desc}</small></span></button>`);
        b.addEventListener('click', run);
        return b;
    }
    const cards = list => { const g = el('<div class="ap-cards"></div>'); g.append(...list); return g; };
    const title = t => el(`<h3 class="ap-title">${t}</h3>`);

    function build() {
        dash = $('admin-dashboard');
        const form = $('add-product-form');
        if (!dash || !form || $('ap-tabs')) return;
        const kids = [...dash.children];
        // كل بلوك منلاقيه من عنصر معروف جوّاه (id)، مش من ترتيبو
        const top = id => { let n = $(id); while (n && n.parentElement !== dash) n = n.parentElement; return n; };
        const byCall = fn => dash.querySelector(`button[onclick^="${fn}("]`) || form.querySelector(`button[onclick^="${fn}("]`);
        const B = {
            stats: top('stat-total-products'), img: top('img-import-status'), names: top('names-import-status'), fresh: top('newprod-import-status'),
            short: top('short-fix-status'), price: top('price-import-status'), csv: $('csv-upload-section'), orders: top('orderSearch'),
            staff: top('new-staff-name'), today: top('today-total-usd'), stock: $('inventory-section'), report: $('reports-section')
        };
        if (Object.values(B).some(x => !x)) { console.warn('admin panel: بلوك ناقص، منترك الشكل القديم', B); return; }
        const loyalty = $('searchCustomer').closest('.admin-section');
        const reportDates = B.report.previousElementSibling;
        const rate = $('admin-rate-control').parentElement;
        const actionStatus = $('admin-action-status');

        document.head.appendChild(Object.assign(document.createElement('style'), { textContent: CSS }));
        // النوافذ لازم تكون برّا الأقسام، وإلا بتختفي إذا القسم مسكّر
        ['finance-password-modal', 'manual-points-modal', 'passwordModal', 'supplier-modal'].forEach(id => { if ($(id)) document.body.appendChild($(id)); });

        const head = el(`<div class="ap-head"><h2><i class="fas fa-chart-line"></i> لوحة تحكم Stop &amp; Shop</h2><button type="button">👁️ شوف الموقع</button></div>`);
        head.querySelector('button').addEventListener('click', () => { dash.style.display = 'none'; goTop(); });
        const tabs = el(`<div class="ap-tabs" id="ap-tabs" role="tablist">${TABS.map(([k, i, t]) => `<button type="button" role="tab" data-tab="${k}">${i} ${t}</button>`).join('')}</div>`);
        tabs.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { openTab(b.dataset.tab); goTop(); } });
        TABS.forEach(([k]) => { panels[k] = el(`<div class="ap-panel" id="ap-${k}" role="tabpanel"></div>`); });

        // ---- الرئيسية ----
        const stats = el('<div class="ap-stats"></div>');
        [['مبيعات اليوم', 'stat-total-sales'], ['إجمالي الأصناف', 'stat-total-products'], ['الأقسام', 'stat-total-categories'], ['السحابة', 'stat-sync-status']].forEach(([t, id]) => {
            const s = el(`<div class="ap-stat"${id === 'stat-total-sales' ? ' id="sales-card"' : ''}><span>${t}</span></div>`);
            s.appendChild($(id));
            stats.appendChild(s);
        });
        const go = (t, then) => () => { openTab(t); goTop(); if (then) then(); };
        panels.home.append(stats,
            title('شغل كل يوم'),
            cards([
                card('✏️', '#c8102e', 'عدّل أو زيد صنف', 'السعر، الاسم، الكمية، الصورة', go('products')),
                card('📦', '#b45309', 'المخزون والطلبيات', 'شو انجرد، شو ناقص، ولائحة الطلبية', go('products', () => B.stock.scrollIntoView({ block: 'start' }))),
                card('🛵', '#2563eb', 'الطلبات الجارية', 'طلبات الموقع والتقييمات', () => openActiveOrders()),
                card('🚚', '#0891b2', 'طلبية مندوب', 'سجّل فاتورة بضاعة كبيرة', () => openSupplierModal()),
                card('💰', '#16a34a', 'المالية والأرباح', 'بدها رمز المالية', () => openFinancePage())
            ]),
            title('الصفحات التانية'),
            cards([
                card('🖥️', '#334155', 'الكاشير', 'افتح نظام البيع', () => openPassModal()),
                card('📋', '#d97706', 'الجردة', 'عدّ الرفوف', () => window.open('inventory.html', '_blank')),
                card('🏚️', '#7c3aed', 'المستودع', 'جردة، استلام، نقل للمحل', () => { window.location.href = 'warehouse.html'; }),
                card('🔍', '#0f766e', 'كاشف الأسعار', 'الزبون بيمسح وبيشوف السعر', () => openPriceChecker())
            ]));

        // ---- الأصناف ----
        const finder = el(`<div class="ap-box"><input id="ap-find" type="search" autocomplete="off" placeholder="🔎 امسح الباركود أو اكتب اسم الصنف لتعدّلو..."><div id="ap-found"></div></div>`);
        B.stock.classList.add('ap-box');
        panels.products.append(finder, form, cards([
            card('👯', '#be123c', 'أصناف مسجّلة مرتين', 'نفس الباركود بسعرين: ادمجهن بسجل واحد', () => openDupMerge())
        ]), B.stock);

        // ---- الصور ----
        panels.images.append(cards([
            card('📷', '#e84855', 'تصوير سريع', 'امسح الباركود، صوّر، وبتنحفظ لحالها', () => openQuickPhotoMode())
        ]), title('طرق تانية'));
        const imgFiles = el('<div class="ap-files"></div>');
        imgFiles.append(B.img);
        // زر صورة الصنف: بيفتح بحث Google
        const finderBtn = form.querySelector('#find-product-image-btn'); // الفورم بهاللحظة برّا الصفحة، فـ $ ما بتلاقيه
        if (finderBtn) {
            finderBtn.textContent = '🔎 فتّش بـ Google';
            const note = finderBtn.nextElementSibling;
            if (note && note.tagName === 'SMALL') note.textContent = 'انسخ رابط الصورة من Google وحطّو تحت، وبعدين احفظ.';
            finderBtn.addEventListener('click', () => {
                const q = $('new-name').value.trim() || $('new-barcode').value.trim();
                if (!q) return alert('اكتب اسم الصنف أو الباركود أول شي');
                window.open('https://www.google.com/search?tbm=isch&q=' + encodeURIComponent(q), '_blank', 'noopener');
            });
        }
        panels.images.append(imgFiles);

        // ---- ملفات Excel ----
        const files = el('<div class="ap-files"></div>');
        files.append(B.price, B.fresh, B.names);
        const more = el('<details class="ap-more"><summary>🧰 ملفات نادراً ما بتحتاجها (انتبه قبل ما تستعملها)</summary></details>');
        more.append(B.short, B.csv);
        panels.files.append(files, more);

        // ---- المبيعات ----
        const daily = byCall('generateDailyInventoryReport');
        B.orders.classList.add('ap-box');
        B.today.classList.add('ap-box');
        reportDates.classList.add('ap-box');
        B.report.classList.add('ap-box');
        panels.sales.append(B.today, B.orders, reportDates, B.report);
        if (daily) { daily.style.margin = '0'; const d = el('<div class="ap-box"></div>'); d.appendChild(daily); panels.sales.appendChild(d); }

        // ---- الزبائن ----
        loyalty.classList.add('ap-box');
        panels.customers.append(loyalty, actionStatus, cards([
            card('🏆', '#d97706', 'انسخ أرصدة النقاط للموقع', 'إذا زبون شايف رصيد غلط', () => syncLoyaltyPublicMirror())
        ]));

        // ---- الإعدادات ----
        rate.classList.add('ap-box');
        B.staff.classList.add('ap-box');
        panels.settings.append(rate, cards([
            card('🔑', '#475569', 'الرموز السرية', 'رمز الإدارة، المالية، الجردة...', () => changeStaffPinPrompt()),
            card('🔔', '#e11d48', 'إشعارات الطلبات', 'توصل على هالجهاز', () => enableOwnerOrderPush()),
            card('🔄', '#8e44ad', 'حدّث كتالوج الموقع', 'بيتحدّث لحالو، هيدا للمستعجل', () => rebuildWebCatalogNow())
        ]), title('الموظفين'), B.staff);
        B.staff.querySelector('.btn-nav-cashier')?.remove(); // صار بالرئيسية
        const supplierBtn = byCall('openSupplierModal');
        if (supplierBtn) supplierBtn.remove(); // صار بالرئيسية

        // الأزرار والعناوين القديمة صارت بطاقات
        const known = new Set(Object.values(B));
        kids.forEach(k => { if (k.parentElement === dash && (k.matches('button, h2') || k === B.stats || !k.textContent.trim())) k.remove(); });
        const rest = [...dash.children].filter(k => !known.has(k));
        dash.prepend(head, tabs, ...Object.values(panels));
        rest.forEach(k => panels.settings.appendChild(k)); // إذا انزاد شي جديد بـ index.html وما إلو مطرح، ما بيضيع

        const back = el('<button type="button" id="ap-back">⚙️ ارجع للوحة الإدارة</button>');
        back.addEventListener('click', () => { dash.style.display = 'block'; goTop(); });
        document.body.appendChild(back);
        new MutationObserver(syncBody).observe(dash, { attributes: true, attributeFilter: ['style'] });

        wireFinder();
        wireHooks();
        openTab('home');
        syncBody();
    }

    // لما اللوحة مفتوحة منخبّي واجهة الزباين، ولما تتسكّر بيرجع كل شي
    function syncBody() {
        const open = dash.style.display !== 'none', admin = typeof isAdmin !== 'undefined' && isAdmin;
        document.body.classList.toggle('ap-open', open);
        document.body.classList.toggle('ap-closed', !open && admin);
        const header = document.querySelector('header');
        if (open && header && getComputedStyle(header).position === 'sticky') document.documentElement.style.setProperty('--ap-top', header.offsetHeight + 'px');
        if (!open && !admin) openTab('home');
    }

    // ---------- بحث سريع لتعديل صنف ----------
    function findProducts(q) {
        const s = q.trim().toLowerCase();
        if (!s) return [];
        const list = Array.isArray(products) ? products : [];
        const exact = list.filter(p => String(p.barcode || '').trim() === s || String(p.id) === s);
        if (exact.length) return exact;
        if (/^\d+$/.test(s)) return list.filter(p => String(p.barcode || '').includes(s)).slice(0, 12);
        const words = s.split(/\s+/), out = [];
        for (const p of list) {
            const t = ((p.name || '') + ' ' + (p.nameAr || '')).toLowerCase();
            if (words.every(w => t.includes(w)) && out.push(p) >= 12) break;
        }
        return out;
    }
    function wireFinder() {
        const input = $('ap-find'), box = $('ap-found');
        let timer = 0;
        const pick = p => { input.value = ''; box.innerHTML = ''; editProduct(p.id); };
        const show = () => {
            const list = findProducts(input.value);
            box.innerHTML = '';
            list.forEach(p => {
                const r = el(`<button type="button" class="ap-row"><b>${esc(p.name)}</b><small>${esc(p.barcode || p.id)}</small><small>$${(Number(p.price) || 0).toFixed(2)}</small><small>الكمية: ${esc(p.stock ?? 0)}</small></button>`);
                r.addEventListener('click', () => pick(p));
                box.appendChild(r);
            });
            if (!list.length && input.value.trim()) box.innerHTML = '<small style="color:#64748b;padding:6px;">ما لقينا هالصنف. فيك تزيدو جديد من تحت.</small>';
            return list;
        };
        input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(show, 150); });
        input.addEventListener('keydown', e => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            clearTimeout(timer);
            const list = show();
            if (list.length === 1) pick(list[0]);
        });
    }

    function wireHooks() {
        // تعديل صنف من أي مطرح: بيفتح قسم الأصناف وبينزل عالخانات
        const oldEdit = window.editProduct;
        window.editProduct = function (id) {
            oldEdit(id);
            const hidden = $('edit-product-id');
            if (!hidden || !hidden.value) return;
            if (dash.style.display === 'none') dash.style.display = 'block';
            openTab('products', true);
            setTimeout(() => $('add-product-form').scrollIntoView({ block: 'start', behavior: 'instant' }), 40);
        };
        // عدد التعديلات الناطرة عالتبويب
        const oldRender = window.renderAdminEdits;
        const badge = () => {
            const n = adminEditsGet().length, b = document.querySelector('.ap-tabs [data-tab="products"]');
            b.querySelector('.ap-badge')?.remove();
            const full = Date.now() < adminEditsWaitUntil;
            $('stat-sync-status').textContent = full ? '⏳ الحصة خالصة' : navigator.onLine ? 'متصل ✅' : '📴 بلا نت';
            if (n) b.appendChild(el(`<span class="ap-badge" title="تعديلات ناطرة السحابة">${n}</span>`));
        };
        if (oldRender) { window.renderAdminEdits = function (...a) { oldRender(...a); badge(); }; badge(); setInterval(badge, 60000); }
        // البحث من فوق بيفرجي الأصناف
        $('search-input')?.addEventListener('input', () => { if (document.body.classList.contains('ap-open') && document.body.dataset.apTab !== 'products') openTab('products'); });
    }

    window.openAdminTab = openTab;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
})();

// ============================================================
// 👯 أصناف مسجّلة مرتين: نفس الباركود بسجلين (وأوقات بسعرين)
//    منخلّي السجل اللي رقمو هو الباركود، مناخد السعر اللي اختارو المدير، ومنشيل التاني.
//    (حذف واحد منهن بإيدك من زر الحذف بيشيل التنين، لأنو بيمحي بالباركود)
// ============================================================
(function () {
    'use strict';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    const codeOf = p => String(p.barcode || p.id || '').trim();
    const num = v => Number(v) || 0;
    const goodImg = s => /^https:/i.test(s || '') && !/dummyjson|placeholder/i.test(s);
    const usd = p => '$' + num(p.price).toFixed(2);
    let pairs = [], busy = false;

    function findPairs(list) {
        const g = new Map();
        list.forEach(p => { const c = codeOf(p); if (c) g.has(c) ? g.get(c).push(p) : g.set(c, [p]); });
        const out = { same: [], other: [] };
        g.forEach((v, code) => {
            if (v.length < 2) return;
            const keep = v.find(p => String(p.id) === code), drop = v.find(p => p !== keep);
            // سجلين لصنفين مختلفين على نفس الرقم، أو أكتر من سجلين: ما مندمج
            if (!keep || v.length > 2 || !prodNameSimilar(keep.name, drop.name)) return out.other.push({ code, list: v });
            // المقترح: السجل اللي إلو سعر بالليرة والتاني لأ (هيدا اللي إجا من النظام)
            const pick = num(drop.priceLBP) > 0 && !(num(keep.priceLBP) > 0) ? 'drop' : num(keep.priceLBP) > 0 && !(num(drop.priceLBP) > 0) ? 'keep' : num(keep.price) === num(drop.price) ? 'keep' : '';
            out.same.push({ code, keep, drop, pick });
        });
        out.same.sort((a, b) => Math.abs(b.keep.price - b.drop.price) - Math.abs(a.keep.price - a.drop.price));
        return out;
    }

    // شو بينكتب على السجل اللي بيضل (k = بيضل، d = بينشال، pick = صاحب السعر الصح)
    function mergedFields(k, d, pick, rate) {
        const src = pick === 'drop' ? d : k, alt = src === d ? k : d;
        const price = num(src.price), upd = { price, pushNotifiedPrice: price, barcode: codeOf(k) };
        upd.priceLBP = num(src.priceLBP) > 0 ? num(src.priceLBP) : Math.round(price * rate / 500) * 500;
        const cost = num(src.cost) || num(alt.cost);
        if (cost > 0) upd.cost = cost;
        if (src === d) { upd.name = src.name; upd.oldPrice = src.oldPrice || null; }
        const imgs = [src.image, alt.image].filter(goodImg);
        const image = imgs.find(i => !/openfoodfacts/i.test(i)) || imgs[0];
        if (image && image !== k.image) upd.image = image;
        const category = [src.category, alt.category].find(c => c && c !== 'عام');
        if (category && category !== k.category) upd.category = category;
        ['nameAr', 'minStock', 'quickProduct', 'stockWh', 'whCountedAt', 'whCountedBy'].forEach(f => { if (d[f] && !k[f]) upd[f] = d[f]; });
        if (d.unitType === 'box' && k.unitType !== 'box') ['unitType', 'linkedPieceId', 'piecesPerBox'].forEach(f => { if (d[f]) upd[f] = d[f]; });
        return upd;
    }

    function draw(msg) {
        let box = document.getElementById('dup-merge');
        if (!box) {
            box = document.createElement('div');
            box.id = 'dup-merge';
            box.dir = 'rtl';
            box.style.cssText = 'position:fixed;inset:0;z-index:10050;background:rgba(15,23,42,.6);display:flex;align-items:center;justify-content:center;padding:12px;font-family:Tajawal,sans-serif;color:#1e293b;';
            box.addEventListener('click', onClick);
            document.body.appendChild(box);
        }
        const n = pairs.same.filter(x => x.pick).length;
        const btn = (i, w, p, on) => `<button type="button" data-i="${i}" data-w="${w}" style="flex:1;min-width:105px;padding:8px;border-radius:10px;cursor:pointer;font-family:inherit;border:2px solid ${on ? '#16a34a' : '#cbd5e1'};background:${on ? '#dcfce7' : '#fff'};color:#1e293b;"><b style="font-size:1.1rem;">${on ? '✓ ' : ''}${usd(p)}</b><br><small>${num(p.priceLBP) > 0 ? num(p.priceLBP).toLocaleString('en-US') + ' ل.ل' : 'بلا سعر ليرة'}</small></button>`;
        const old = box.querySelector('.dm-list'), top = old ? old.scrollTop : 0;
        box.innerHTML = `<div style="background:#fff;border-radius:16px;width:min(680px,100%);max-height:92vh;display:flex;flex-direction:column;overflow:hidden;">
            <div style="padding:14px 16px;border-bottom:1px solid #e2e8f0;display:flex;justify-content:space-between;gap:8px;align-items:center;"><b style="font-size:1.1rem;">👯 أصناف مسجّلة مرتين (${pairs.same.length})</b><button type="button" data-x="1" style="border:0;background:#f1f5f9;border-radius:8px;padding:8px 12px;cursor:pointer;color:#1e293b;">✕</button></div>
            <div style="padding:10px 16px;background:#fff7ed;font-size:.92rem;line-height:1.7;">اختار <b>السعر الصح</b> لكل صنف. الأخضر هو المقترح، وفيك تغيّرو. اكبس الأخضر مرة تانية لتترك الصنف متل ما هو.</div>
            <div class="dm-list" style="overflow:auto;padding:10px 16px;flex:1;">
            ${pairs.same.map((x, i) => `<div style="border-bottom:1px solid #eef2f7;padding:10px 0;"><b>${esc(x.keep.name)}</b> <small dir="ltr" style="color:#64748b;">${esc(x.code)}</small><div style="display:flex;gap:8px;margin-top:6px;">${btn(i, 'drop', x.drop, x.pick === 'drop')}${btn(i, 'keep', x.keep, x.pick === 'keep')}</div></div>`).join('') || '<p>✅ ما في أصناف مسجّلة مرتين.</p>'}
            ${pairs.other.length ? `<p style="margin-top:14px;"><b>⚠️ رقم واحد لصنفين مختلفين (ما مندمجهن):</b><br>${pairs.other.map(o => esc(o.code) + ': ' + o.list.map(p => esc(p.name) + ' ' + usd(p)).join(' / ')).join('<br>')}</p>` : ''}
            </div>
            <div style="padding:12px 16px;border-top:1px solid #e2e8f0;"><div id="dm-msg" style="font-weight:bold;margin-bottom:6px;">${msg || ''}</div>
            ${pairs.same.length ? `<button type="button" data-go="1" ${busy || !n ? 'disabled' : ''} style="width:100%;border:0;border-radius:10px;padding:13px;font-weight:bold;font-size:1rem;font-family:inherit;cursor:pointer;color:#fff;background:${busy || !n ? '#94a3b8' : '#16a34a'};">${busy ? '⏳ لحظة...' : 'ادمج ' + n + ' صنف'}</button>` : ''}</div></div>`;
        box.querySelector('.dm-list').scrollTop = top;
    }

    function onClick(e) {
        if (busy) return;
        const b = e.target.closest('button');
        if (!b) return;
        if (b.dataset.x) return document.getElementById('dup-merge').remove();
        if (b.dataset.go) return run();
        const x = pairs.same[+b.dataset.i];
        x.pick = x.pick === b.dataset.w ? '' : b.dataset.w;
        draw();
    }

    async function run() {
        const list = pairs.same.filter(x => x.pick);
        if (!list.length || busy) return;
        if (!confirm(`رح يندمج ${list.length} صنف، كل واحد بسجل واحد وبالسعر الأخضر.\n\nرح تنزل نسخة احتياط على جهازك قبل.\nكمّل؟`)) return;
        busy = true; draw('⏳ عم نتأكد من السحابة...');
        let done = 0, skipped = 0;
        try {
            const col = db.collection('products'), rate = typeof exchangeRate === 'number' && exchangeRate > 0 ? exchangeRate : 90000;
            const waiting = new Set(adminEditsGet().map(e => String(e.docId)));
            // منقرا السجلين من السحابة، مش من نسخة الجهاز
            const fresh = await Promise.all(list.map(async x => {
                const [k, d] = await Promise.all([col.doc(String(x.keep.id)).get({ source: 'server' }), col.doc(String(x.drop.id)).get({ source: 'server' })]);
                return { x, k: k.exists ? k.data() : null, d: d.exists ? d.data() : null };
            }));
            const ok = fresh.filter(({ x, k, d }) => k && d && num(k.price) === num(x.keep.price) && num(d.price) === num(x.drop.price)
                && !waiting.has(String(x.keep.id)) && !waiting.has(String(x.drop.id)));
            skipped = fresh.length - ok.length;
            if (ok.length) {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([JSON.stringify(ok.map(o => ({ code: o.x.code, pick: o.x.pick, keepId: String(o.x.keep.id), dropId: String(o.x.drop.id), keep: o.k, drop: o.d })), null, 1)], { type: 'application/json' }));
                a.download = 'احتياط-الأصناف-المكررة-' + new Date().toISOString().slice(0, 10) + '.json';
                a.click();
            }
            for (let i = 0; i < ok.length; i += 100) {
                const part = ok.slice(i, i + 100), batch = db.batch(), after = [];
                part.forEach(({ x, k, d }) => {
                    const keepId = String(x.keep.id), dropId = String(x.drop.id);
                    const upd = mergedFields({ ...k, id: keepId }, { ...d, id: dropId }, x.pick, rate), local = { ...upd };
                    const more = num(d.stock);
                    if (more > 0) {
                        upd.stock = firebase.firestore.FieldValue.increment(more);
                        local.stock = num(k.stock) + more;
                        upd.isOutOfStock = local.isOutOfStock = local.stock <= 0;
                        if (d.lastCountedAt && !k.lastCountedAt) upd.lastCountedAt = local.lastCountedAt = d.lastCountedAt;
                    }
                    batch.update(col.doc(keepId), { ...upd, ...productStamp() });
                    batch.delete(col.doc(dropId));
                    markProductDeleted(dropId, batch);
                    // الصناديق المربوطة بالسجل اللي انشال بتصير مربوطة باللي ضل
                    products.filter(p => String(p.linkedPieceId || '') === dropId).forEach(p => {
                        batch.update(col.doc(String(p.id)), { linkedPieceId: keepId, ...productStamp() });
                        after.push({ id: String(p.id), linkedPieceId: keepId });
                    });
                    after.push({ id: keepId, ...local });
                });
                await batch.commit();
                const gone = new Set(part.map(o => String(o.x.drop.id)));
                products = products.filter(p => !gone.has(String(p.id)));
                after.forEach(u => { const p = products.find(q => String(q.id) === u.id); if (p) Object.assign(p, u); });
                if (window.ProductSync) ProductSync.putLocal(after);
                done += part.length;
            }
            busy = false;
            pairs = findPairs(products);
            draw(`✅ اندمج ${done} صنف.${skipped ? ' ⚠️ ' + skipped + ' تركناهن لأن تغيّرو هلق، سكّر الشباك وجرّب بعد شوي.' : ''} السعر بيوصل للموقع خلال شي 10 دقايق.`);
        } catch (e) {
            console.error('dup merge', e);
            busy = false;
            pairs = findPairs(products);
            draw(`❌ وقف بعد ${done}: ${/quota|exhausted/i.test((e.code || '') + e.message) ? 'خلصت حصة اليوم، جرّب بكرا بعد الـ 10 الصبح.' : esc(e.message || e)} اللي ما اندمج بعدو متل ما كان.`);
        }
    }

    window.openDupMerge = function () {
        if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
        if (productsSource !== 'full' || !ProductSync.size || products.length < 100) return alert('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة');
        pairs = findPairs(products);
        draw();
    };
})();
