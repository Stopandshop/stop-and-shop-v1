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
#ap-find { width: 100%; box-sizing: border-box; padding: 14px 16px; border: 2px solid #c8102e; border-radius: 14px; font: 700 1.05rem 'Tajawal','Cairo',sans-serif; }
#ap-found { display: grid; gap: 6px; margin-top: 8px; }
.ap-row { display: flex; align-items: center; gap: 10px; background: #f8fafc; border: 1px solid #e5e7eb; border-radius: 12px; padding: 8px 12px; cursor: pointer; font-family: inherit; text-align: right; color: #111827; }
.ap-row:hover { border-color: #c8102e; }
.ap-row b { flex: 1; } .ap-row small { color: #64748b; }
#admin-rate-control { margin: 0 !important; box-shadow: none !important; }
.ap-label { display: block; font-size: .85rem; font-weight: 700; color: #475569; margin: 10px 0 4px; }
#admin-dashboard #add-product-form { margin: 0 0 16px !important; scroll-margin-top: calc(var(--ap-top, 0px) + 76px); }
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
        const autoImg = $('auto-image-status').parentElement;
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
        [['new-name', 'اسم الصنف'], ['new-barcode', 'الباركود'], ['new-stock', 'الكمية الحالية'], ['new-category', 'القسم'], ['new-image', 'رابط الصورة'], ['product-old-price', 'السعر قبل العرض (اختياري)']].forEach(([id, t]) => {
            $(id)?.before(el(`<label class="ap-label" for="${id}">${t}</label>`));
        });
        B.stock.classList.add('ap-box');
        panels.products.append(finder, form, B.stock);

        // ---- الصور ----
        panels.images.append(cards([
            card('📷', '#e84855', 'تصوير سريع', 'امسح الباركود، صوّر، وبتنحفظ لحالها', () => openQuickPhotoMode()),
            card('🌐', '#16a34a', 'جيب الصور بالباركود', 'بيفتّش عن صور للأصناف الناقصة', () => fetchProductImagesByBarcode()),
            card('👀', '#0ea5e9', 'راجع الصور اللي انجابت', 'وشيل اللي مش مظبوطة', () => reviewFetchedImages())
        ]), title('طرق تانية'));
        const imgFiles = el('<div class="ap-files"></div>');
        imgFiles.append(B.img);
        // زرّين قدام ما كانوا يشتغلوا أبداً (دوالهم مش موجودة): واحد صار بحث Google، والتاني انشال
        autoImg.remove();
        const finderBtn = form.querySelector('#find-product-image-btn'); // الفورم بهاللحظة برّا الصفحة، فـ $ ما بتلاقيه
        if (finderBtn) {
            finderBtn.removeAttribute('onclick');
            finderBtn.textContent = '🔎 فتّش عن صورة بـ Google';
            const note = finderBtn.nextElementSibling;
            if (note && note.tagName === 'SMALL') note.textContent = 'بتفتح صفحة صور Google: انسخ رابط الصورة وحطّو بخانة رابط الصورة، وبعدين احفظ.';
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
