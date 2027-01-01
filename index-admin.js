// ============================================================
// Stop & Shop — كود الإدارة. بينزل بس لما حدا يفتح "دخول" (loadAdminCode بـ index.js)
// بيستعمل المتغيرات والدوال اللي بـ index.js (db, products, isAdmin, displayProducts ...)
// ============================================================
// الإدارة: مزامنة كاملة بكل الحقول (مرة وحدة كاملة على الجهاز، بعدها التغييرات فقط)
function switchProductsToFullSync() {
    if (productsSource === 'full' || !window.ProductSync) return;
    productsSource = 'full';
    if (window.WebCatalog) WebCatalog.stop();
    ProductSync.start(db, { onProducts: applyProductsList });
    // جهاز الإدارة كمان بيحدّث كتالوج الموقع تلقائياً إذا في تغييرات
    ProductSync.autoWebCatalog({ canRun: () => isAdmin && window.AuthGate && AuthGate.isSignedIn() });
}

// زر يدوي: تحديث كتالوج الموقع هلق
async function rebuildWebCatalogNow() {
    if (!window.ProductSync || productsSource !== 'full') return alert('ادخل على الإدارة أولاً');
    try {
        const r = await ProductSync.buildWebCatalog();
        alert(`✅ تم تحديث كتالوج الموقع: ${r.count} صنف (${r.chunks} أجزاء)`);
    } catch (e) {
        alert('❌ ' + (e.message || e));
    }
}

// =========================================================
// 🖼️ جلب صور الأصناف بالباركود من Open Food Facts (مجاني، بلا مفتاح)
// - منبعت الباركود بس (معلومة منتج، مش معلومة زبون)
// - منحفظ رابط الصورة بس بالصنف = كتابة وحدة لكل صورة بتنلاقى
// - السرعة محدودة (~90 باركود بالدقيقة) حسب شروط الموقع
// - الباركودات اللي ما إلها صورة منتذكّرها على الجهاز حتى ما نعيد نسأل عنها
// =========================================================
const IMG_LOOKUP_TRIED_KEY = 'stopshop_img_lookup_tried_v1';
const IMG_LOOKUP_SITES = [
    'https://world.openfoodfacts.org',     // أكل ومشروبات
    'https://world.openbeautyfacts.org',   // شامبو، تجميل
    'https://world.openproductsfacts.org'  // حفاضات، تنظيف، غيرها
];
const imgLookup = { running: false, stop: false };

function imgLookupTriedSet() {
    try { return new Set(JSON.parse(localStorage.getItem(IMG_LOOKUP_TRIED_KEY) || '[]')); } catch (e) { return new Set(); }
}
function imgLookupSaveTried(set) {
    try { localStorage.setItem(IMG_LOOKUP_TRIED_KEY, JSON.stringify(Array.from(set))); } catch (e) {}
}
function isRealBarcode(b) {
    return /^\d{8}$|^\d{12,14}$/.test(String(b || '').trim());
}

async function imgLookupOne(barcode) {
    // منسأل التلات مواقع سوا؛ أول صورة بتنلاقى منعتمدها
    let networkError = false, rateLimited = false;
    const results = await Promise.all(IMG_LOOKUP_SITES.map(async site => {
        try {
            const ctrl = new AbortController();
            const t = setTimeout(() => ctrl.abort(), 12000);
            const res = await fetch(`${site}/api/v2/product/${encodeURIComponent(barcode)}.json?fields=image_front_small_url,image_small_url,image_front_url,image_url`, { signal: ctrl.signal });
            clearTimeout(t);
            if (res.status === 404) return null;
            if (res.status === 429 || res.status === 503) { rateLimited = true; return null; } // "خفّفوا السرعة"
            if (!res.ok) { networkError = true; return null; }
            const j = await res.json();
            const p = j && j.product;
            if (!p) return null;
            const url = p.image_front_small_url || p.image_small_url || p.image_front_url || p.image_url || '';
            return /^https:\/\//.test(url) ? url : null;
        } catch (e) { networkError = true; return null; }
    }));
    const found = results.find(Boolean) || null;
    return { url: found, rateLimited: !found && rateLimited, networkError: !found && networkError };
}

function imgLookupUI() {
    let box = document.getElementById('img-lookup-box');
    if (box) return box;
    box = document.createElement('div');
    box.id = 'img-lookup-box';
    box.setAttribute('dir', 'rtl');
    box.style.cssText = 'position:fixed;bottom:20px;left:20px;z-index:99999;background:#fff;color:#1e293b;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.3);padding:16px;width:320px;font-family:inherit;';
    box.innerHTML = `
        <div style="font-weight:800;margin-bottom:8px;">🖼️ جلب الصور بالباركود</div>
        <div id="img-lookup-status" style="font-size:.9rem;line-height:1.7;"></div>
        <div style="background:#e2e8f0;border-radius:8px;height:10px;margin:10px 0;overflow:hidden;">
            <div id="img-lookup-bar" style="background:#16a34a;height:100%;width:0%;transition:width .3s;"></div>
        </div>
        <button id="img-lookup-stop" style="width:100%;padding:8px;border:none;border-radius:10px;background:#e74c3c;color:#fff;font-weight:700;cursor:pointer;">إيقاف</button>`;
    document.body.appendChild(box);
    box.querySelector('#img-lookup-stop').onclick = () => {
        if (imgLookup.running) { imgLookup.stop = true; box.querySelector('#img-lookup-stop').textContent = 'عم يوقف...'; }
        else box.remove();
    };
    return box;
}

async function fetchProductImagesByBarcode() {
    if (!isAdmin || productsSource !== 'full' || !window.ProductSync || !ProductSync.size) {
        return alert('ادخل على الإدارة واستنى لتتحمّل كل الأصناف أولاً');
    }
    if (imgLookup.running) return;

    const tried = imgLookupTriedSet();
    const candidates = ProductSync.getAll().filter(p =>
        productImageSrc(p) === PRODUCT_FALLBACK_IMG && p.imageSource !== 'removed' &&
        isRealBarcode(p.barcode) && !tried.has(String(p.barcode).trim()));

    if (!candidates.length) {
        return alert('✅ ما في أصناف بلا صورة إلها باركود ما جرّبناه قبل.');
    }
    const input = prompt(
        `في ${candidates.length.toLocaleString()} صنف بلا صورة وإلهن باركود.\n\n` +
        `كل صورة بتنلاقى = كتابة وحدة بـ Firebase (الحد المجاني 20,000 باليوم).\n` +
        `السرعة ~40 صنف بالدقيقة (500 صنف ≈ 13 دقيقة)، وإذا الموقع طلب نخفّف منستنى لحالنا.\n` +
        `فيك توقّف بأي وقت، والمرة الجاية بيكمّل من وين وقف.\n\n` +
        `كم صنف بدك نفحص هالمرة؟`, String(Math.min(500, candidates.length)));
    const limit = parseInt(input, 10);
    if (!limit || limit <= 0) return;

    const list = candidates.slice(0, limit);
    imgLookup.running = true; imgLookup.stop = false;
    const box = imgLookupUI();
    const statusEl = box.querySelector('#img-lookup-status');
    const barEl = box.querySelector('#img-lookup-bar');
    const stopBtn = box.querySelector('#img-lookup-stop');
    let checked = 0, found = 0, failedNet = 0, writeErrors = 0;
    const render = (extra = '') => {
        statusEl.innerHTML = `فحصنا: <b>${checked}</b> / ${list.length}<br>لقينا صور: <b style="color:#16a34a">${found}</b>` +
            (failedNet ? `<br>مشاكل اتصال: ${failedNet}` : '') + (writeErrors ? `<br>فشل حفظ: ${writeErrors}` : '') +
            (extra ? `<br>${extra}` : '');
        barEl.style.width = (checked / list.length * 100).toFixed(1) + '%';
    };
    render('⏳ عم نبلّش...');

    // السرعة بتتعدّل لحالها: إذا الموقع قال "خفّفوا" منبطّئ ومنستنى ومنعيد نفس الصنف
    let paceMs = 1500;       // ~40 صنف بالدقيقة بالبداية
    let backoffMs = 60000;   // أول انتظار دقيقة، وبيتضاعف لحد 10 دقايق
    const sleep = ms => new Promise(res => setTimeout(res, ms));

    for (let idx = 0; idx < list.length; idx++) {
        const p = list[idx];
        if (imgLookup.stop) break;
        const started = Date.now();
        const barcode = String(p.barcode).trim();
        const r = await imgLookupOne(barcode);
        if (r.rateLimited) {
            paceMs = Math.min(6000, Math.round(paceMs * 1.5));
            for (let left = Math.round(backoffMs / 1000); left > 0 && !imgLookup.stop; left--) {
                render(`⏸️ الموقع طلب نخفّف السرعة — منكمّل بعد ${left} ثانية`);
                await sleep(1000);
            }
            backoffMs = Math.min(10 * 60000, backoffMs * 2);
            idx--; // منعيد نفس الصنف
            continue;
        }
        backoffMs = 60000;
        checked++;
        if (r.url) {
            try {
                await db.collection('products').doc(String(p.id)).update({ image: r.url, imageSource: 'openfoodfacts', ...productStamp() });
                ProductSync.putLocal([{ ...p, image: r.url, imageSource: 'openfoodfacts' }]);
                found++;
                tried.add(barcode);
            } catch (e) {
                writeErrors++;
                console.warn('فشل حفظ الصورة', p.id, e);
                if (/quota|exhausted|429/i.test(String(e && e.message))) { render('⛔ حصة الكتابة خالصة لليوم'); break; }
            }
        } else if (r.networkError) {
            failedNet++; // ما منسجّله كمجرّب: منعيد نسأل عنه المرة الجاية
        } else {
            tried.add(barcode); // مش موجود بقاعدة البيانات العالمية
        }
        if (checked % 20 === 0) imgLookupSaveTried(tried);
        render();
        // احترام حد الموقع
        const wait = paceMs - (Date.now() - started);
        if (wait > 0) await sleep(wait);
    }
    imgLookupSaveTried(tried);
    imgLookup.running = false;
    render(imgLookup.stop ? '⏹️ توقّف' : '✅ خلصنا');
    stopBtn.textContent = 'سكّر';
    stopBtn.style.background = '#475569';

    if (found > 0 && confirm(`لقينا ${found} صورة 🎉\nبدك تحدّث كتالوج الموقع هلق لتبيّن للزباين؟ (أو بيتحدّث لحاله خلال نص ساعة)`)) {
        rebuildWebCatalogNow();
    }
}

// 👀 مراجعة الصور اللي انجابت بالباركود (مع زر شيل الصورة إذا غلط)
function reviewFetchedImages() {
    if (!isAdmin || productsSource !== 'full' || !window.ProductSync || !ProductSync.size) {
        return alert('ادخل على الإدارة واستنى لتتحمّل كل الأصناف أولاً');
    }
    const list = ProductSync.getAll()
        .filter(p => p.imageSource === 'openfoodfacts' && p.image)
        .sort((a, b) => (b.lastUpdated || 0) - (a.lastUpdated || 0));

    let modal = document.getElementById('img-review-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'img-review-modal';
    modal.setAttribute('dir', 'rtl');
    modal.style.cssText = 'position:fixed;inset:0;z-index:99998;background:rgba(15,23,42,.75);display:flex;align-items:center;justify-content:center;padding:16px;';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const cards = list.map(p => `
        <div class="img-review-card" data-id="${esc(p.id)}" style="background:#fff;border-radius:12px;padding:10px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.08);">
            <img src="${esc(p.image)}" loading="lazy" style="width:100%;height:120px;object-fit:contain;" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}'">
            <div style="font-weight:700;font-size:.85rem;margin:6px 0 2px;color:#1e293b;min-height:2.4em;">${esc(p.name)}</div>
            <div style="font-size:.75rem;color:#64748b;direction:ltr;">${esc(p.barcode)}</div>
            <button onclick="removeFetchedImage('${esc(p.id)}')" style="margin-top:6px;width:100%;padding:6px;border:1px solid #e74c3c;background:#fff;color:#e74c3c;border-radius:8px;cursor:pointer;font-weight:700;">❌ صورة غلط، شيلها</button>
        </div>`).join('');
    modal.innerHTML = `
        <div style="background:#f1f5f9;border-radius:16px;width:100%;max-width:1100px;max-height:90vh;display:flex;flex-direction:column;overflow:hidden;">
            <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 18px;background:#1e293b;color:#fff;">
                <b>🖼️ الصور اللي انجابت بالباركود (${list.length})</b>
                <button onclick="document.getElementById('img-review-modal').remove()" style="background:#e74c3c;color:#fff;border:none;border-radius:8px;padding:6px 14px;cursor:pointer;">سكّر</button>
            </div>
            <div style="overflow:auto;padding:14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;">
                ${cards || '<div style="grid-column:1/-1;text-align:center;color:#64748b;padding:30px;">لسا ما انجابت ولا صورة</div>'}
            </div>
        </div>`;
    modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
    document.body.appendChild(modal);
}

async function removeFetchedImage(id) {
    const p = ProductSync.getAll().find(x => String(x.id) === String(id));
    if (!p || !confirm(`شيل صورة "${p.name}"؟ (بيرجع يطلع اللوغو)`)) return;
    try {
        await db.collection('products').doc(String(id)).update({ image: '', imageSource: 'removed', ...productStamp() });
        ProductSync.putLocal([{ ...p, image: '', imageSource: 'removed' }]);
        // ما منرجع نجيبلو صورة تلقائياً
        const tried = imgLookupTriedSet(); tried.add(String(p.barcode).trim()); imgLookupSaveTried(tried);
        const card = document.querySelector(`.img-review-card[data-id="${CSS.escape(String(id))}"]`);
        if (card) card.remove();
    } catch (e) {
        alert('❌ ما زبط: ' + (e.message || e));
    }
}

// fromGallery = من الاستديو (صور التلفون) أو من ملفات الكمبيوتر، بلا ما تفتح الكاميرا
function captureProductPhoto(fromGallery) {
    if (!getImgbbKey() && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET)) {
        if (!setupImgbbKey()) return;
    }
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (!fromGallery) input.setAttribute('capture', 'environment'); // الكاميرا الخلفية على الموبايل
    input.onchange = () => { if (input.files && input.files[0]) uploadProductPhoto(input.files[0]); };
    input.click();
}

// =========================================================
// 📷 وضع التصوير السريع: امسح الباركود ← صوّر ← بتنحفظ لحالها ← اللي بعدو
// - الصورة بتنرفع عـ ImgBB (مش من حصة Firebase)، والحفظ = كتابة وحدة بـ Firebase لكل صنف
// - إذا الحفظ ما زبط (خلصت الحصة أو ما في نت) الرابط بيضل محفوظ عالجهاز وبينحفظ لحالو بعدين
// =========================================================
const QP_PENDING_KEY = 'stopshop_qp_pending_v1';
const QP_COUNT_KEY = 'stopshop_qp_count_v1';
const QP_CAT_KEY = 'stopshop_qp_cat_v1';
const qpColl = (typeof Intl !== 'undefined' && Intl.Collator) ? new Intl.Collator('ar') : null;
const qpCmp = (a, b) => qpColl ? qpColl.compare(a, b) : (a < b ? -1 : a > b ? 1 : 0);
const qpEsc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const qpHasImage = p => productImageSrc(p) !== PRODUCT_FALLBACK_IMG;
const qpIsTouch = () => { try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; } };
const qpCatOf = p => String((p && p.category) || '').trim() || 'بلا قسم';
const qpWithTimeout = (promise, ms) => Promise.race([promise, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

function qpPendingGet() { try { const a = JSON.parse(localStorage.getItem(QP_PENDING_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function qpPendingSet(list) { try { localStorage.setItem(QP_PENDING_KEY, JSON.stringify(list)); } catch (e) {} }
function qpPendingAdd(item) { qpPendingSet(qpPendingGet().filter(x => x.id !== item.id).concat([item])); }
function qpPendingRemove(id) { qpPendingSet(qpPendingGet().filter(x => x.id !== id)); }

function qpTodayKey() { return new Date().toLocaleDateString('en-CA'); }
function qpTodayCount() { try { const o = JSON.parse(localStorage.getItem(QP_COUNT_KEY) || '{}'); return o.d === qpTodayKey() ? (o.n || 0) : 0; } catch (e) { return 0; } }
function qpBumpCount() { const n = qpTodayCount() + 1; try { localStorage.setItem(QP_COUNT_KEY, JSON.stringify({ d: qpTodayKey(), n })); } catch (e) {} return n; }

function qpBuildUI() {
    if (qp.built) return;
    qp.built = true;
    const style = document.createElement('style');
    style.textContent = `
#qp-overlay{position:fixed;inset:0;z-index:100000;background:#0f172a;color:#e2e8f0;display:none;flex-direction:column;font-family:'Cairo',Tahoma,sans-serif;direction:rtl}
#qp-overlay.on{display:flex}
#qp-overlay .qp-fixed{flex:none;width:100%;max-width:560px;margin:0 auto}
#qp-overlay .qp-scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;width:100%;max-width:560px;margin:0 auto;padding:0 10px 24px;box-sizing:border-box}
#qp-overlay .qp-top{display:flex;align-items:center;gap:8px;padding:8px 10px;background:#1e293b}
#qp-overlay .qp-top b{font-size:1.05rem;flex:1}
#qp-overlay .qp-chip{background:#0f766e;color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;font-weight:700;white-space:nowrap}
#qp-overlay .qp-icon{background:#334155;color:#fff;border:none;border-radius:10px;width:40px;height:40px;font-size:1.1rem;cursor:pointer;flex:none}
#qp-overlay .qp-icon.on{background:#facc15;color:#111}
#qp-cam{position:relative;background:#000;height:min(42vh,360px);overflow:hidden}
#qp-reader{position:absolute!important;left:0;top:0;width:100%;height:100%;transform-origin:0 0}
#qp-reader video{width:100%!important;height:100%!important;object-fit:cover;display:block}
#qp-reader.qp-photo #qr-shaded-region{display:none!important}
#qp-cam-msg{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:18px;color:#cbd5e1;font-weight:700;line-height:1.8;background:#0b1220}
#qp-cam-msg button{background:#0f766e;color:#fff;border:none;border-radius:10px;padding:8px 14px;font-weight:800;font-family:inherit;cursor:pointer}
#qp-hint{position:absolute;left:0;right:0;bottom:0;padding:10px 8px 8px;text-align:center;font-weight:700;font-size:.9rem;background:linear-gradient(transparent,rgba(0,0,0,.75));color:#fff;pointer-events:none}
#qp-flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none}
#qp-toast{position:absolute;top:8px;left:8px;right:8px;display:none;padding:8px 10px;border-radius:10px;font-weight:700;font-size:.88rem;text-align:center;z-index:2}
#qp-toast.err{background:#dc2626;color:#fff}#qp-toast.ok{background:#16a34a;color:#fff}#qp-toast.info{background:#1e293b;color:#fff}
#qp-done{position:absolute;left:8px;right:8px;bottom:8px;display:none;align-items:center;gap:10px;background:#fff;color:#0f172a;border-radius:12px;padding:8px;box-shadow:0 6px 20px rgba(0,0,0,.35);z-index:2}
#qp-done img{width:52px;height:52px;object-fit:cover;border-radius:8px;background:#f1f5f9;flex:none}
#qp-done .qp-done-txt{flex:1;min-width:0}#qp-done b{display:block}#qp-done small{display:block;color:#475569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#qp-done button{background:#0f766e;color:#fff;border:none;border-radius:10px;padding:8px 12px;font-weight:800;font-family:inherit;cursor:pointer;flex:none}
#qp-card{display:none;background:#fff;color:#0f172a;padding:10px 12px}
#qp-card .qp-prod{display:flex;gap:10px;align-items:center}
#qp-card .qp-prod img{width:64px;height:64px;object-fit:contain;border-radius:10px;background:#f1f5f9;flex:none}
#qp-card .qp-info{flex:1;min-width:0}#qp-card .qp-info b{display:block;font-size:1rem;line-height:1.4}
#qp-card .qp-info small{display:block;color:#64748b;font-size:.8rem}#qp-card .qp-info .qp-warn{color:#b45309;font-weight:700}
#qp-card .qp-actions{display:flex;gap:8px;margin-top:10px}
#qp-card .qp-actions button,#qp-card .qp-wide{flex:1;border:none;border-radius:12px;padding:12px 8px;font-family:inherit;font-weight:800;font-size:.95rem;cursor:pointer}
#qp-card .qp-actions .qp-shoot{background:#e84855;color:#fff;flex:2;font-size:1.15rem}
#qp-card .qp-alt{background:#f1f5f9;color:#334155}
#qp-card button:disabled{opacity:.55;cursor:wait}
#qp-card .qp-wide{width:100%;margin-top:4px}
#qp-card-status{font-weight:700;font-size:.88rem;margin-top:6px;min-height:1.2em}
#qp-card-status.qp-st-err{color:#dc2626}#qp-card-status.qp-st-ok{color:#16a34a}
#qp-card .qp-choices-title{font-weight:700;margin-bottom:8px}
#qp-pending{display:none;background:#78350f;color:#fef3c7;padding:8px 12px;font-size:.85rem;font-weight:700;align-items:center;gap:8px}
#qp-pending button{background:#fbbf24;color:#111;border:none;border-radius:8px;padding:6px 10px;font-weight:800;font-family:inherit;cursor:pointer;white-space:nowrap}
#qp-overlay .qp-tools{display:flex;gap:8px;position:sticky;top:0;background:#0f172a;padding:10px 0 6px;z-index:1}
#qp-overlay .qp-tools input,#qp-overlay .qp-tools select{flex:1;min-width:0;padding:10px;border-radius:10px;border:1px solid #334155;background:#1e293b;color:#fff;font-family:inherit;font-size:.95rem}
#qp-overlay .qp-tools select{flex:0 1 42%}
#qp-stats{font-size:.85rem;color:#94a3b8;margin:4px 2px 8px}
#qp-overlay .qp-row{display:flex;align-items:center;gap:10px;width:100%;text-align:right;background:#1e293b;color:#e2e8f0;border:1px solid #273449;border-radius:12px;padding:10px 12px;margin-bottom:6px;font-family:inherit;cursor:pointer}
#qp-card .qp-row{background:#f8fafc;color:#0f172a;border-color:#e2e8f0}
#qp-overlay .qp-row-main{flex:1;min-width:0}#qp-overlay .qp-row-main b{display:block;font-size:.95rem}
#qp-overlay .qp-row-main small{display:block;color:#94a3b8;font-size:.78rem}#qp-card .qp-row-main small{color:#64748b}
#qp-overlay .qp-row-cam{font-size:1.3rem;flex:none}
#qp-overlay .qp-more{width:100%;padding:12px;border-radius:12px;border:1px dashed #475569;background:transparent;color:#cbd5e1;font-family:inherit;font-weight:700;cursor:pointer}
#qp-overlay .qp-empty{text-align:center;color:#94a3b8;padding:30px 10px;line-height:1.8}`;
    document.head.appendChild(style);

    const ov = document.createElement('div');
    ov.id = 'qp-overlay';
    ov.setAttribute('dir', 'rtl');
    ov.innerHTML = `
        <div class="qp-fixed">
            <div class="qp-top">
                <b>📷 تصوير سريع</b>
                <span class="qp-chip" id="qp-today">اليوم: 0</span>
                <button type="button" class="qp-icon" id="qp-torch" title="ضو الكاميرا" style="display:none">🔦</button>
                <button type="button" class="qp-icon" title="سكّر" onclick="closeQuickPhotoMode()">✕</button>
            </div>
            <div id="qp-cam">
                <div id="qp-reader"></div>
                <div id="qp-cam-msg"></div>
                <div id="qp-flash"></div>
                <div id="qp-toast"></div>
                <div id="qp-done"></div>
                <div id="qp-hint"></div>
            </div>
            <div id="qp-card"></div>
            <div id="qp-pending"></div>
        </div>
        <div class="qp-scroll">
            <div class="qp-tools">
                <input id="qp-search" type="search" placeholder="🔎 فتّش بالاسم أو اكتب الباركود" enterkeyhint="search" autocomplete="off">
                <select id="qp-cat"></select>
            </div>
            <div id="qp-stats"></div>
            <div id="qp-list"></div>
        </div>`;
    document.body.appendChild(ov);

    const pick = e => { const b = e.target.closest('[data-id]'); if (b) qpSelect(b.getAttribute('data-id')); };
    document.getElementById('qp-list').addEventListener('click', e => {
        if (e.target.closest('[data-more]')) { qp.listLimit += 40; qpRenderList(); return; }
        pick(e);
    });
    document.getElementById('qp-card').addEventListener('click', e => {
        if (e.target.closest('[data-cancel]')) { qpCancel(); return; }
        if (qp.choosing) pick(e);
    });
    document.getElementById('qp-done').addEventListener('click', e => {
        const b = e.target.closest('[data-redo]');
        if (b) qpSelect(b.getAttribute('data-redo'));
    });
    document.getElementById('qp-pending').addEventListener('click', e => { if (e.target.closest('[data-flush]')) qpFlushPending(true); });
    document.getElementById('qp-cam-msg').addEventListener('click', e => {
        if (e.target.closest('[data-retrycam]')) { qp.camFailed = ''; qpCamMsg(''); qpStartScanner(); }
    });
    const search = document.getElementById('qp-search');
    search.addEventListener('input', () => {
        clearTimeout(qp.searchTimer);
        qp.searchTimer = setTimeout(() => { qp.listLimit = 40; qpRenderList(); }, 200);
    });
    search.addEventListener('keydown', e => {
        if (e.key !== 'Enter') return;
        e.preventDefault();
        const v = search.value.trim();
        if (/^[0-9٠-٩]{3,}$/.test(v)) {
            const found = qpFindByCode(v);
            if (found.length === 1) { search.value = ''; search.blur(); qpRenderList(); qpSelect(found[0].id); return; }
            if (found.length > 1) { search.blur(); qpShowChoices(found, v); return; }
            qpToast(`❌ ما في صنف بالباركود <b dir="ltr">${qpEsc(v)}</b>`, 'err');
        }
        search.blur();
        qp.listLimit = 40;
        qpRenderList();
    });
    document.getElementById('qp-cat').addEventListener('change', e => {
        try { localStorage.setItem(QP_CAT_KEY, e.target.value); } catch (err) {}
        qp.listLimit = 40;
        qpRenderList();
    });
    // زر الرجوع بالتلفون بيسكّر وضع التصوير بدل ما يطلع من الموقع
    window.addEventListener('popstate', () => { if (qp.open) { qp.histPushed = false; closeQuickPhotoMode(true); } });
    // إذا برم التلفون: منعيد تشغيل الكاميرا على العرض الجديد (تغيّر الطول لحالو = الكيبورد، ما منلمس شي)
    window.addEventListener('resize', () => {
        clearTimeout(qp.resizeTimer);
        qp.resizeTimer = setTimeout(() => {
            const c = document.getElementById('qp-cam');
            if (qp.open && qp.scanning && c && Math.abs(c.clientWidth - qp.camWidth) > 20) qpRestartScanner();
        }, 400);
    });
    // بعد ما يرجع من تطبيق الكاميرا أو من برّا الموقع: منرجّع الكاميرا والشاشة المضوية
    document.addEventListener('visibilitychange', () => {
        if (!qp.open || document.visibilityState !== 'visible') return;
        qpWakeLock(true);
        setTimeout(() => {
            if (!qp.open) return;
            const v = document.querySelector('#qp-reader video');
            const tracks = (v && v.srcObject && v.srcObject.getVideoTracks) ? v.srcObject.getVideoTracks() : [];
            const dead = !v || !tracks.length || tracks.every(t => t.readyState === 'ended');
            if (qp.scanning && dead) qpRestartScanner(); else qpEnsureScanner();
        }, 500);
    });
}

function openQuickPhotoMode() {
    if (!isAdmin) return alert('ادخل على الإدارة أولاً');
    if (productsSource !== 'full' || !window.ProductSync || !ProductSync.size) {
        return alert('⏳ استنى كم ثانية لتتحمّل كل الأصناف وجرّب كمان مرة');
    }
    if (!getImgbbKey() && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET)) {
        if (!setupImgbbKey()) return;
    }
    qpBuildUI();
    qpAudioReady();
    qp.open = true;
    qp.product = null; qp.choosing = false; qp.busy = false; qp.sessionSaved = 0; qp.listLimit = 40; qp.camFailed = '';
    qp.prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.getElementById('qp-overlay').classList.add('on');
    if (!qp.histPushed) { try { history.pushState({ qp: 1 }, ''); qp.histPushed = true; } catch (e) {} }
    const search = document.getElementById('qp-search');
    if (search) search.value = '';
    qpBuildIndex();
    qpComputeMissing();
    qpRenderTop();
    qpRenderCats();
    qpRenderList();
    qpRenderCard();
    qpRenderPending();
    qpHideDone();
    qpHint('📦 وجّه الكاميرا عالباركود');
    qpWakeLock(true);
    requestAnimationFrame(() => qpStartScanner());
    if (qpPendingGet().length) setTimeout(() => qpFlushPending(), 1500);
}

function closeQuickPhotoMode(fromPop) {
    if (!qp.open) return;
    if (qp.busy && fromPop !== true && !confirm('عم نرفع صورة هلق. أكيد بدك تسكّر؟')) return;
    qp.open = false;
    qp.product = null; qp.choosing = false;
    qpStopScanner();
    qpWakeLock(false);
    const ov = document.getElementById('qp-overlay');
    if (ov) ov.classList.remove('on');
    document.body.style.overflow = qp.prevOverflow || '';
    if (fromPop !== true && qp.histPushed) { qp.histPushed = false; try { history.back(); } catch (e) {} }
    const n = qp.sessionSaved;
    qp.sessionSaved = 0;
    if (n > 0) {
        setTimeout(() => {
            if (confirm(`👏 صوّرت ${n} صنف هالمرة.\n\nبدك تحدّث كتالوج الموقع هلق لتبيّن الصور للزباين؟\n(وإلا بيتحدّث لحالو خلال نص ساعة)`)) rebuildWebCatalogNow();
        }, 300);
    }
}

// فهرس الأصناف: بالـ id، بالباركود، وبالباركود بلا أصفار بالأول (للباركودات الطويلة بس)
function qpBuildIndex() {
    const all = (window.ProductSync && ProductSync.size) ? ProductSync.getAll() : products;
    qp.byId = new Map(); qp.byCode = new Map(); qp.byLoose = new Map(); qp.searchKey = new Map();
    const push = (m, k, id) => { if (!k) return; const a = m.get(k); if (a) { if (!a.includes(id)) a.push(id); } else m.set(k, [id]); };
    all.forEach(p => {
        if (!p || p.id == null) return;
        const id = String(p.id);
        qp.byId.set(id, p);
        const bc = imgNormCode(p.barcode);
        const code = bc || (/^\d{3,}$/.test(imgNormCode(id)) ? imgNormCode(id) : '');
        if (!code) return;
        push(qp.byCode, code, id);
        const loose = code.replace(/^0+/, '');
        if (loose.length >= 6) push(qp.byLoose, loose, id);
    });
}

function qpFindByCode(raw) {
    const c = imgNormCode(raw);
    if (!c) return [];
    let ids = qp.byCode.get(c);
    // 22 و 022 أصناف مختلفة: المطابقة بلا أصفار بس للباركودات الطويلة (متل الكاشير)
    if (!ids && c.replace(/^0+/, '').length >= 6) ids = qp.byLoose.get(c.replace(/^0+/, ''));
    return (ids || []).map(id => qp.byId.get(id)).filter(Boolean);
}

function qpSearchKeyOf(p) {
    const id = String(p.id);
    let k = qp.searchKey.get(id);
    if (k === undefined) {
        k = normSearchText(p.name) + ' ' + normSearchText(p.nameAr) + ' ' + imgNormCode(p.barcode);
        qp.searchKey.set(id, k);
    }
    return k;
}

// الأصناف اللي بلا صورة: الموجودة بالمحل (مخزون) أول شي، بعدين حسب القسم والاسم
function qpComputeMissing() {
    const pend = new Set(qpPendingGet().map(x => x.id));
    qp.missing = [];
    qp.byId.forEach((p, id) => { if (!qpHasImage(p) && !pend.has(id)) qp.missing.push(p); });
    qp.missing.sort((a, b) =>
        ((Number(b.stock) > 0) - (Number(a.stock) > 0)) ||
        qpCmp(qpCatOf(a), qpCatOf(b)) ||
        qpCmp(String(a.name || ''), String(b.name || '')));
}

function qpRenderTop() {
    const t = document.getElementById('qp-today');
    if (t) t.textContent = 'صوّرت اليوم: ' + qpTodayCount();
}

function qpRenderCats() {
    const sel = document.getElementById('qp-cat');
    if (!sel) return;
    const counts = new Map();
    qp.missing.forEach(p => { const c = qpCatOf(p); counts.set(c, (counts.get(c) || 0) + 1); });
    let cur = sel.value;
    if (!cur) { try { cur = localStorage.getItem(QP_CAT_KEY) || ''; } catch (e) { cur = ''; } }
    sel.innerHTML = `<option value="">كل الأقسام (${qp.missing.length.toLocaleString()})</option>` +
        [...counts.entries()].sort((a, b) => b[1] - a[1])
            .map(([c, n]) => `<option value="${qpEsc(c)}">${qpEsc(c)} (${n.toLocaleString()})</option>`).join('');
    sel.value = counts.has(cur) ? cur : '';
}

function qpRowHtml(p, showCat) {
    const price = Number(p.price) > 0 ? '$' + Number(p.price).toFixed(2) : 'بلا سعر';
    const bits = [`<span dir="ltr">${qpEsc(p.barcode || p.id)}</span>`, qpEsc(price)];
    if (Number(p.stock) > 0) bits.push('📦 ' + qpEsc(p.stock));
    if (showCat) bits.push(qpEsc(qpCatOf(p)));
    return `<button type="button" class="qp-row" data-id="${qpEsc(p.id)}">
        <span class="qp-row-main"><b>${qpEsc(p.name || 'بلا اسم')}</b><small>${bits.join(' · ')}</small></span>
        <span class="qp-row-cam">${qpHasImage(p) ? '🖼️' : '📷'}</span></button>`;
}

function qpRenderList() {
    const box = document.getElementById('qp-list');
    if (!box) return;
    const cat = (document.getElementById('qp-cat') || {}).value || '';
    const q = normSearchText((document.getElementById('qp-search') || {}).value || '');
    let list;
    if (q) {
        // التفتيش بيشمل كل الأصناف (حتى اللي إلها صورة، إذا بدك تبدّلها)
        list = [];
        qp.byId.forEach(p => { if (qpSearchKeyOf(p).includes(q)) list.push(p); });
        if (cat) list = list.filter(p => qpCatOf(p) === cat);
        list.sort((a, b) => (qpHasImage(a) - qpHasImage(b)) || qpCmp(String(a.name || ''), String(b.name || '')));
    } else {
        list = cat ? qp.missing.filter(p => qpCatOf(p) === cat) : qp.missing;
    }
    const stats = document.getElementById('qp-stats');
    if (stats) {
        stats.innerHTML = q
            ? `🔎 ${list.length.toLocaleString()} نتيجة`
            : `📷 <b>${list.length.toLocaleString()}</b> صنف بلا صورة${cat ? ' بقسم ' + qpEsc(cat) : ''} — الموجودين بالمحل أول شي`;
    }
    if (!list.length) {
        box.innerHTML = `<div class="qp-empty">${q ? 'ما في نتيجة' : '🎉 ما في أصناف بلا صورة هون'}</div>`;
        return;
    }
    const shown = list.slice(0, qp.listLimit);
    const rest = list.length - shown.length;
    box.innerHTML = shown.map(p => qpRowHtml(p, !cat)).join('') +
        (rest > 0 ? `<button type="button" class="qp-more" data-more="1">عرض ${Math.min(40, rest)} كمان (باقي ${rest.toLocaleString()})</button>` : '');
}

function qpRenderPending(msg) {
    const el = document.getElementById('qp-pending');
    if (!el) return;
    const n = qpPendingGet().length;
    if (!n && !msg) { el.style.display = 'none'; return; }
    el.style.display = 'flex';
    el.innerHTML = n
        ? `<span style="flex:1">⏳ ${n} صورة انرفعت بس لسا ما انحفظت عالأصناف. ${qpEsc(msg || 'رح تنحفظ لحالها لما يرجع Firebase يقبل.')}</span><button type="button" data-flush="1">🔁 احفظ هلق</button>`
        : `<span style="flex:1">${qpEsc(msg)}</span>`;
    if (!n) setTimeout(() => { if (!qpPendingGet().length) el.style.display = 'none'; }, 4000);
}

function qpHint(t) {
    const h = document.getElementById('qp-hint');
    if (h) { h.textContent = t || ''; h.style.display = t ? 'block' : 'none'; }
}
function qpToast(html, kind, ms) {
    const el = document.getElementById('qp-toast');
    if (!el) return;
    el.className = kind || 'info';
    el.innerHTML = html;
    el.style.display = 'block';
    clearTimeout(qp.toastTimer);
    qp.toastTimer = setTimeout(() => { el.style.display = 'none'; }, ms || 2800);
}
function qpCamMsg(html) {
    const m = document.getElementById('qp-cam-msg');
    if (m) { m.innerHTML = html || ''; m.style.display = html ? 'flex' : 'none'; }
}
function qpHideDone() {
    const el = document.getElementById('qp-done');
    if (el) el.style.display = 'none';
    clearTimeout(qp.doneTimer);
}
function qpShowDone(p, url, pending) {
    const el = document.getElementById('qp-done');
    if (!el) return;
    el.innerHTML = `<img src="${qpEsc(url)}" alt="">
        <span class="qp-done-txt"><b>${pending ? '⏳ انرفعت، ناطرة حفظ' : '✅ انحفظت'}</b><small>${qpEsc(p.name || '')}</small></span>
        <button type="button" data-redo="${qpEsc(p.id)}">🔁 عيد</button>`;
    el.style.display = 'flex';
    clearTimeout(qp.doneTimer);
    qp.doneTimer = setTimeout(qpHideDone, pending ? 6000 : 4000);
}
function qpShutter() {
    const f = document.getElementById('qp-flash');
    if (f) {
        f.style.transition = 'none';
        f.style.opacity = '0.85';
        void f.offsetWidth;
        f.style.transition = 'opacity .35s';
        f.style.opacity = '0';
    }
    try { if (navigator.vibrate) navigator.vibrate(30); } catch (e) {}
}
async function qpWakeLock(on) {
    try {
        if (on && 'wakeLock' in navigator && !qp.wakeLock) {
            qp.wakeLock = await navigator.wakeLock.request('screen');
            qp.wakeLock.addEventListener('release', () => { qp.wakeLock = null; });
        } else if (!on && qp.wakeLock) {
            const w = qp.wakeLock;
            qp.wakeLock = null;
            await w.release();
        }
    } catch (e) {}
}

// ---------- الكاميرا (السكانر) ----------
function qpCam(fn) {
    qp.camOp = qp.camOp.then(fn).catch(e => console.warn('[QuickPhoto] camera', e));
    return qp.camOp;
}
function qpStartScanner() { return qpCam(qpDoStart); }
function qpStopScanner() { return qpCam(qpDoStop); }
function qpRestartScanner() { return qpCam(async () => { await qpDoStop(); await qpDoStart(); }); }
function qpEnsureScanner() { if (qp.open && !qp.scanning && !qp.camFailed) qpStartScanner(); }

function qpScannerOpts() {
    const opts = { verbose: false, useBarCodeDetectorIfSupported: true, experimentalFeatures: { useBarCodeDetectorIfSupported: true } };
    const F = (typeof Html5QrcodeSupportedFormats !== 'undefined') ? Html5QrcodeSupportedFormats
        : (window.__Html5QrcodeLibrary__ && window.__Html5QrcodeLibrary__.Html5QrcodeSupportedFormats);
    if (F) {
        const f = [F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_128, F.CODE_39, F.ITF].filter(v => typeof v === 'number');
        if (f.length) opts.formatsToSupport = f;
    }
    return opts;
}

async function qpDoStart() {
    if (!qp.open || qp.scanning) return;
    if (typeof Html5Qrcode === 'undefined') {
        qp.camFailed = 'lib';
        qpCamMsg('📵 مكتبة السكانر ما تحمّلت — تأكد من النت وسكّر وافتح وضع التصوير.<br>فيك تفتّش عالصنف تحت وتختار صورة.');
        return;
    }
    // سكانر الموقع العادي لازم يكون مسكّر (ما بيصير تنين عالكاميرا)
    closeScanner();
    if (!qp.scanner) qp.scanner = new Html5Qrcode('qp-reader', qpScannerOpts());
    // المكتبة بتقرا الباركود بحجم الصورة عالشاشة (مش بدقة الكاميرا)، فالخطوط الرفيعة كانت تضيع.
    // منكبّر مساحة الشغل لحوالي 1100px ومنصغّر المنظر بس بالـ CSS (scale ما بيأثّر على القراءة)
    const cam = document.getElementById('qp-cam'), reader = document.getElementById('qp-reader');
    const cw = cam.clientWidth || 390, ch = cam.clientHeight || 320;
    const zoom = Math.min(3, Math.max(1, 1100 / cw));
    reader.style.width = Math.round(cw * zoom) + 'px';
    reader.style.height = Math.round(ch * zoom) + 'px';
    reader.style.transform = `scale(${1 / zoom})`;
    qp.camWidth = cw;
    const base = {
        fps: 10,
        qrbox: (w, h) => ({ width: Math.max(60, Math.round(w * 0.8)), height: Math.max(50, Math.round(h * 0.42)) })
    };
    qpCamMsg('⏳ عم نفتح الكاميرا...');
    let lastErr = null;
    try {
        // دقة أعلى للصورة (إذا الكاميرا بتقبل)
        await qp.scanner.start({ facingMode: 'environment' },
            Object.assign({}, base, { videoConstraints: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } }),
            qpOnScan, () => {});
    } catch (e1) {
        lastErr = e1;
        try { qp.scanner.clear(); } catch (e) {}
        qp.scanner = new Html5Qrcode('qp-reader', qpScannerOpts());
        try {
            await qp.scanner.start({ facingMode: 'environment' }, base, qpOnScan, () => {});
            lastErr = null;
        } catch (e2) { lastErr = e2; }
    }
    if (lastErr) {
        qp.scanning = false;
        const msg = String((lastErr && (lastErr.name || lastErr.message)) || lastErr);
        qp.camFailed = msg || 'error';
        let why;
        if (location.protocol === 'file:') why = '📵 الكاميرا ما بتشتغل من ملف عالكمبيوتر.<br>افتح الموقع من التلفون وادخل عالإدارة.<br>هون فيك تفتّش عالصنف تحت وتختار صورة من الجهاز.';
        else if (/NotAllowed|Permission/i.test(msg)) why = '📵 ما في إذن للكاميرا.<br>اسمح بالكاميرا من إعدادات المتصفح (🔒 حد العنوان) وجرّب كمان مرة.';
        else if (/NotFound|Requested device not found|DevicesNotFound/i.test(msg)) why = '📵 ما لقينا كاميرا على هالجهاز.<br>فيك تفتّش عالصنف تحت وتختار صورة.';
        else if (/NotReadable|TrackStart|in use/i.test(msg)) why = '📵 الكاميرا مشغولة ببرنامج تاني.<br>سكّر البرنامج التاني وجرّب كمان مرة.';
        else why = '📵 الكاميرا ما اشتغلت.<br>فيك تفتّش عالصنف تحت وتصوّر بـ "كاميرا التلفون".';
        qpCamMsg(why + '<button type="button" data-retrycam="1">🔁 جرّب الكاميرا كمان مرة</button>');
        qpHint('');
        qpAfterCamChange();
        return;
    }
    qp.scanning = true;
    qp.camFailed = '';
    qpCamMsg('');
    if (!qp.product) qpHint('📦 وجّه الكاميرا عالباركود');
    // تركيز تلقائي مستمر إذا الكاميرا بتدعمو (بيتجاهلو إذا لأ)
    try { const r = qp.scanner.applyVideoConstraints({ advanced: [{ focusMode: 'continuous' }] }); if (r && r.catch) r.catch(() => {}); } catch (e) {}
    qpSetupTorch();
    qpAfterCamChange();
}

async function qpDoStop() {
    if (qp.scanner && qp.scanning) {
        if (qp.torchOn) { try { await qpTorchFeature().apply(false); } catch (e) {} }
        try { await qp.scanner.stop(); } catch (e) {}
    }
    qp.scanning = false;
    qp.torchOn = false;
    const t = document.getElementById('qp-torch');
    if (t) { t.style.display = 'none'; t.classList.remove('on'); }
    qpAfterCamChange();
}

function qpTorchFeature() {
    try {
        const caps = qp.scanner && typeof qp.scanner.getRunningTrackCameraCapabilities === 'function' ? qp.scanner.getRunningTrackCameraCapabilities() : null;
        const tf = caps && typeof caps.torchFeature === 'function' ? caps.torchFeature() : null;
        return tf && tf.isSupported() ? tf : null;
    } catch (e) { return null; }
}
function qpSetupTorch() {
    const btn = document.getElementById('qp-torch');
    if (!btn) return;
    const tf = qpTorchFeature();
    btn.style.display = tf ? '' : 'none';
    btn.classList.toggle('on', !!qp.torchOn);
    btn.onclick = async () => {
        const f = qpTorchFeature();
        if (!f) return;
        const want = !qp.torchOn;
        try { await f.apply(want); qp.torchOn = want; } catch (e) {}
        btn.classList.toggle('on', qp.torchOn);
    };
}

// لما الكاميرا تشتغل أو توقف: منحدّث أزرار بطاقة الصنف (زر "صوّر" بدّو الكاميرا شغّالة)
function qpAfterCamChange() {
    if (qp.product && !qp.busy) {
        const st = document.getElementById('qp-card-status');
        qpRenderCard(st ? st.innerHTML : '', st ? st.className : '');
    }
}

function qpOnScan(text) {
    if (!qp.open || qp.product || qp.busy || qp.choosing) return;
    const code = String(text || '').trim();
    if (!code) return;
    const norm = imgNormCode(code);
    const now = Date.now();
    if (norm === qp.ignoreCode && now < qp.ignoreUntil) return;    // نفس الصنف اللي خلصنا منو هلق
    if (norm === qp.lastScan && now - qp.lastScanAt < 3000) return; // نفس الباركود ورا بعض
    qp.lastScan = norm; qp.lastScanAt = now;
    const found = qpFindByCode(code);
    if (!found.length) {
        qpBeep(false);
        qpToast(`❌ ما في صنف بالباركود <b dir="ltr">${qpEsc(code)}</b> — فتّش بالاسم تحت`, 'err', 3500);
        return;
    }
    qpBeep(true);
    if (found.length === 1) qpSelect(found[0].id);
    else qpShowChoices(found, code);
}

function qpShowChoices(list, code) {
    qp.product = null;
    qp.choosing = true;
    qpHideDone();
    const card = document.getElementById('qp-card');
    if (!card) return;
    card.style.display = 'block';
    card.innerHTML = `<div class="qp-choices-title">في ${list.length} أصناف بالباركود <b dir="ltr">${qpEsc(code)}</b> — اختار:</div>` +
        list.slice(0, 8).map(p => qpRowHtml(p, true)).join('') +
        `<button type="button" class="qp-alt qp-wide" data-cancel="1">✖ رجوع</button>`;
    qpHint('');
}

function qpSelect(id) {
    const p = qp.byId.get(String(id));
    if (!p) return;
    qp.product = p;
    qp.choosing = false;
    qpHideDone();
    qpRenderCard();
    qpHint(qp.scanning ? '📸 وجّه الكاميرا عالصنف من قدّام وكبّس "صوّر"' : '');
}

function qpCancel() {
    if (qp.busy) return;
    if (qp.product) { qp.ignoreCode = imgNormCode(qp.product.barcode || qp.product.id); qp.ignoreUntil = Date.now() + 4000; }
    qp.product = null;
    qp.choosing = false;
    qpRenderCard();
    qpHint(qp.scanning ? '📦 وجّه الكاميرا عالباركود' : '');
}

function qpRenderCard(statusHtml, statusClass) {
    const card = document.getElementById('qp-card');
    const reader = document.getElementById('qp-reader');
    if (!card) return;
    const p = qp.product;
    if (reader) reader.classList.toggle('qp-photo', !!p);
    if (!p) {
        if (!qp.choosing) { card.innerHTML = ''; card.style.display = 'none'; }
        return;
    }
    const has = qpHasImage(p);
    const pend = qpPendingGet().some(x => x.id === String(p.id));
    const price = Number(p.price) > 0 ? '$' + Number(p.price).toFixed(2) : 'بلا سعر';
    const live = qp.scanning;
    card.style.display = 'block';
    card.innerHTML = `
        <div class="qp-prod">
            <img src="${qpEsc(productImageSrc(p))}" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}'" alt="">
            <div class="qp-info">
                <b>${qpEsc(p.name || 'بلا اسم')}</b>
                <small><span dir="ltr">${qpEsc(p.barcode || p.id)}</span> · ${qpEsc(price)}${Number(p.stock) > 0 ? ' · 📦 ' + qpEsc(p.stock) : ''} · ${qpEsc(qpCatOf(p))}</small>
                ${has ? '<small class="qp-warn">⚠️ إلو صورة — إذا صوّرت بتتبدّل</small>' : ''}
                ${pend ? '<small class="qp-warn">⏳ صورتو ناطرة حفظ — إذا صوّرت بتتبدّل</small>' : ''}
            </div>
        </div>
        <div class="qp-actions">
            ${live ? '<button type="button" class="qp-shoot" onclick="qpCaptureLive()">📸 صوّر</button>' : ''}
            <button type="button" class="${live ? 'qp-alt' : 'qp-shoot'}" onclick="qpCaptureNative()">${qpIsTouch() ? '📷 كاميرا التلفون' : '🖼️ اختار صورة'}</button>
            ${qpIsTouch() ? '<button type="button" class="qp-alt" onclick="qpCaptureNative(true)">🖼️ من الاستديو</button>' : ''}
            <button type="button" class="qp-alt" data-cancel="1">✖ رجوع</button>
        </div>
        <div id="qp-card-status" class="${qpEsc(statusClass || '')}">${statusHtml || ''}</div>`;
}

function qpCardStatus(html, kind) {
    const el = document.getElementById('qp-card-status');
    if (el) { el.innerHTML = html || ''; el.className = kind ? 'qp-st-' + kind : ''; }
}
function qpSetBusy(b) {
    qp.busy = b;
    document.querySelectorAll('#qp-card button').forEach(x => { x.disabled = b; });
}

// 📸 صورة من نفس الكاميرا الشغّالة (بلا ما يفتح تطبيق الكاميرا) — منقصّ نفس الجزء اللي بيبيّن عالشاشة
async function qpCaptureLive() {
    const p = qp.product;
    if (!p || qp.busy) return;
    let v = document.querySelector('#qp-reader video');
    // الكاميرا لسا عم تفتح: منستنى أول صورة لحد 3 ثواني بدل ما نرفض
    if (!v || !v.videoWidth) {
        qpSetBusy(true);
        qpCardStatus('⏳ لحظة، الكاميرا عم تجهز...');
        for (let i = 0; i < 30 && !(v && v.videoWidth); i++) {
            await new Promise(r => setTimeout(r, 100));
            v = document.querySelector('#qp-reader video');
        }
        qpSetBusy(false);
        if (qp.product !== p) return;
    }
    if (!v || !v.videoWidth || !v.videoHeight) { qpCardStatus('⚠️ الكاميرا مش جاهزة — جرّب "كاميرا التلفون"', 'err'); return; }
    const vw = v.videoWidth, vh = v.videoHeight;
    const cw = v.clientWidth || vw, ch = v.clientHeight || vh;
    const s = Math.max(cw / vw, ch / vh);
    const sw = Math.min(vw, cw / s), sh = Math.min(vh, ch / s);
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    const k = Math.min(1, 600 / Math.max(sw, sh));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(sw * k));
    c.height = Math.max(1, Math.round(sh * k));
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    try { ctx.drawImage(v, sx, sy, sw, sh, 0, 0, c.width, c.height); }
    catch (e) { qpCardStatus('❌ ما قدرنا ناخد الصورة — جرّب "كاميرا التلفون"', 'err'); return; }
    qpShutter();
    const blob = await new Promise(res => { try { c.toBlob(res, 'image/jpeg', 0.85); } catch (e) { res(null); } });
    if (!blob) { qpCardStatus('❌ ما قدرنا ناخد الصورة — جرّب "كاميرا التلفون"', 'err'); return; }
    await qpSavePhoto(p, blob);
}

// 📷 تطبيق الكاميرا تبع التلفون (أوضح) — أو اختيار صورة عالكمبيوتر
function qpCaptureNative(fromGallery) {
    const p = qp.product;
    if (!p || qp.busy) return;
    const touch = qpIsTouch();
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (touch && !fromGallery) input.setAttribute('capture', 'environment');
    let back = false;
    const comeBack = () => { if (back) return; back = true; setTimeout(qpEnsureScanner, 300); };
    input.onchange = async () => {
        const f = input.files && input.files[0];
        comeBack();
        if (!f) return;
        try {
            qpCardStatus('⏳ عم نجهّز الصورة...');
            const blob = await shrinkImageFile(f);
            await qpSavePhoto(p, blob);
        } catch (e) {
            qpCardStatus('❌ ' + qpEsc(e.message || e), 'err');
        }
    };
    input.addEventListener('cancel', comeBack);
    input.click();
    // منحرّر الكاميرا لتطبيق الكاميرا (وبترجع لحالها بعدين)
    if (touch) qpStopScanner();
}

async function qpSavePhoto(p, blob) {
    if (qp.busy) return;
    qpSetBusy(true);
    qpCardStatus('⏳ عم نرفع الصورة...');
    let url;
    try {
        url = await uploadImageBlobToHost(blob);
    } catch (e) {
        qpSetBusy(false);
        qpCardStatus('❌ ما زبط الرفع: ' + qpEsc(e.message || e) + ' — جرّب كمان مرة', 'err');
        if (!getImgbbKey()) setTimeout(() => { if (setupImgbbKey()) qpCardStatus('✅ انحفظ المفتاح — صوّر كمان مرة', 'ok'); }, 50);
        return;
    }
    qpCardStatus('⏳ عم نحفظ عالصنف...');
    const r = await qpWriteImage(p, url);
    qpSetBusy(false);
    if (r === 'gone') { qpCardStatus('❌ هالصنف مش موجود بالموقع (يمكن انمحى)', 'err'); return; }
    qpBumpCount();
    qp.sessionSaved++;
    qp.ignoreCode = imgNormCode(p.barcode || p.id);
    qp.ignoreUntil = Date.now() + 6000;
    if (qp.product && String(qp.product.id) === String(p.id)) qp.product = null;
    qpRenderCard();
    qpHint(qp.scanning ? '📦 امسح الصنف اللي بعدو' : '');
    qpShowDone(p, url, r === 'pending');
    qp.missing = qp.missing.filter(x => String(x.id) !== String(p.id));
    qpRenderTop();
    qpRenderCats();
    qpRenderList();
    qpRenderPending();
    if (r === 'ok' && qpPendingGet().length) qpFlushPending();
}

// كتابة الصورة عالصنف. إذا Firebase ما ردّ (الحصة خالصة أو ما في نت) منحفظ الرابط عالجهاز
// ملاحظة: Firebase بيضل يحاول بالخلفية بنفس الجلسة، فما منعيد نبعت نفس الكتابة مرتين
function qpIssueWrite(id, url) {
    const data = { image: url, imageSource: 'camera' };
    const key = id + '|' + url;
    qp.attempted.add(key);
    const w = db.collection('products').doc(id).update(Object.assign({}, data, productStamp()));
    w.then(() => {
        qp.attempted.delete(key);
        qpApplyLocal(id, data);
        const pend = qpPendingGet().find(x => x.id === id);
        if (pend && pend.url === url) { qpPendingRemove(id); if (qp.open) qpRenderPending(); }
    }, e => {
        qp.attempted.delete(key);
        if (e && e.code === 'not-found') {
            const pend = qpPendingGet().find(x => x.id === id);
            if (pend && pend.url === url) qpPendingRemove(id);
        }
    });
    return w;
}
async function qpWriteImage(p, url) {
    const id = String(p.id);
    try {
        await qpWithTimeout(qpIssueWrite(id, url), 15000);
        return 'ok';
    } catch (e) {
        if (e && e.code === 'not-found') return 'gone';
        console.warn('[QuickPhoto] الحفظ تأجّل', id, e);
        qpPendingAdd({ id, url, name: p.name || '', at: Date.now() });
        return 'pending';
    }
}
function qpApplyLocal(id, data) {
    if (window.ProductSync) ProductSync.putLocal({ id, ...data });
    const inPage = products.find(x => String(x.id) === id);
    if (inPage) Object.assign(inPage, data);
    const cur = qp.byId.get(id);
    if (cur) qp.byId.set(id, Object.assign({}, cur, data));
}

async function qpFlushPending(manual) {
    if (qp.flushing) return;
    const list = qpPendingGet();
    if (!list.length) { qpRenderPending(); return; }
    if (!(window.AuthGate && AuthGate.isSignedIn()) || !(window.ProductSync && ProductSync.size)) { qpRenderPending(); return; }
    qp.flushing = true;
    if (manual) qpRenderPending('⏳ عم نحفظ...');
    const live = new Map(ProductSync.getAll().map(x => [String(x.id), x]));
    let saved = 0, waiting = 0, failed = false;
    for (const it of list) {
        if (!it || !it.id || !it.url) continue;
        const cur = live.get(it.id);
        if (!cur) { qpPendingRemove(it.id); continue; }                       // الصنف انمحى
        if (cur.image === it.url) { qpPendingRemove(it.id); saved++; continue; } // انحفظت من قبل
        if (qp.attempted.has(it.id + '|' + it.url)) { waiting++; continue; }   // Firebase لسا عم يحاول فيها
        try {
            await qpWithTimeout(qpIssueWrite(it.id, it.url), 15000);
            saved++;
        } catch (e) {
            if (e && e.code === 'not-found') continue;
            failed = true;
            break;
        }
    }
    qp.flushing = false;
    if (qp.open) {
        qpRenderPending(saved ? `✅ انحفظوا ${saved} صور كانوا ناطرين` : ((failed || waiting) ? 'Firebase لسا مش عم يقبل (الحصة خالصة أو ما في نت) — رح نكمّل لحالنا.' : ''));
        qpComputeMissing();
        qpRenderCats();
        qpRenderList();
    }
}

// مرة وحدة بعد التحديث: نسخ أرصدة كل الزبائن للنسخة العامة (قراءة واحدة لكل زبون)
async function syncLoyaltyPublicMirror() {
    if (!isAdmin) return alert('للإدارة فقط');
    if (!confirm('نسخ أرصدة نقاط كل الزبائن للنسخة العامة؟\n(بتنعمل مرة وحدة بعد التحديث، وبتستهلك قراءة وكتابة لكل زبون)')) return;
    try {
        const snap = await db.collection('users').get();
        let batch = db.batch(), n = 0, total = 0;
        for (const doc of snap.docs) {
            if (doc.id.includes('/')) continue;
            batch.set(db.collection(LOYALTY_PUBLIC).doc(doc.id), {
                points: userPointsOf(doc.data()),
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            });
            n++; total++;
            if (n >= 400) { await batch.commit(); batch = db.batch(); n = 0; }
        }
        if (n) await batch.commit();
        alert(`✅ تم نسخ أرصدة ${total} زبون.`);
    } catch (e) {
        console.error(e);
        alert('❌ فشل النسخ: ' + (e && e.message ? e.message : e));
    }
}
window.syncLoyaltyPublicMirror = syncLoyaltyPublicMirror;

// =========================================================
// 📋 الطلبات الجارية + ⭐ التقييمات (لوحة الإدارة)
// قراءة: آخر 30 طلب وقت تفتح الشاشة بس، وبتتسكّر المراقبة لما تسكّرها
// =========================================================
let activeOrdersUnsub = null;
function openActiveOrders() {
    if (!isAdmin) { if (typeof toggleAdmin === 'function') toggleAdmin(); return; }
    if (!window.OrderStatus) return alert('ملف order-status.js ناقص');
    let box = document.getElementById('active-orders-modal');
    if (!box) {
        box = document.createElement('div');
        box.id = 'active-orders-modal';
        box.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:99990;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px;';
        box.innerHTML = `<div dir="rtl" style="background:#f8fafc;color:#1f2937;border-radius:16px;max-width:620px;width:100%;padding:14px;font-family:Tajawal,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.3);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
                <h3 style="margin:0;">🛵 الطلبات الجارية <span id="active-orders-count" style="color:#c8102e;"></span></h3>
                <button type="button" onclick="closeActiveOrders()" style="background:#ef4444;color:#fff;border:0;border-radius:8px;padding:4px 12px;cursor:pointer;">✕</button>
            </div>
            <div id="active-orders-list"><p style="text-align:center;">⏳...</p></div>
            <div id="ratings-box" style="margin-top:14px;"></div>
        </div>`;
        box.addEventListener('click', e => { if (e.target === box) closeActiveOrders(); });
        document.body.appendChild(box);
    }
    if (activeOrdersUnsub) activeOrdersUnsub();
    activeOrdersUnsub = db.collection('orders').orderBy('timestamp', 'desc').limit(30).onSnapshot(snap => {
        const list = snap.docs.map(d => ({ docId: d.id, ...d.data() }));
        const n = OrderStatus.renderActiveList(document.getElementById('active-orders-list'), list, { onOpen: id => openOrderDetails(id, true) });
        const c = document.getElementById('active-orders-count');
        if (c) c.textContent = n ? `(${n})` : '';
    }, err => {
        const l = document.getElementById('active-orders-list');
        if (l) l.innerHTML = `<p style="color:#dc2626;">⚠️ ${escapeHtml(err.message || err)}</p>`;
    });
    loadRecentRatings();
}
function closeActiveOrders() {
    if (activeOrdersUnsub) { activeOrdersUnsub(); activeOrdersUnsub = null; }
    const b = document.getElementById('active-orders-modal');
    if (b) b.remove();
}
async function loadRecentRatings() {
    const box = document.getElementById('ratings-box');
    if (!box) return;
    try {
        const snap = await db.collection('order_ratings').orderBy('at', 'desc').limit(15).get();
        if (snap.empty) { box.innerHTML = '<p style="text-align:center;color:#64748b;font-size:.85rem;">⭐ لسا ما في تقييمات</p>'; return; }
        const rows = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const avg = rows.reduce((s, r) => s + (Number(r.stars) || 0), 0) / rows.length;
        box.innerHTML = `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px;">
            <b>⭐ آخر التقييمات</b> <span style="color:#f59e0b;font-weight:bold;">${avg.toFixed(1)} / 5</span> <small style="color:#64748b;">(آخر ${rows.length})</small>
            ${rows.map(r => `<div style="border-top:1px dashed #e5e7eb;padding:7px 0;margin-top:7px;">
                <span style="color:#f59e0b;font-size:1.05rem;">${starsHtml(Math.max(1, Math.min(5, Number(r.stars) || 0)))}</span>
                <small style="color:#64748b;"> · ${r.at && r.at.toDate ? r.at.toDate().toLocaleString('ar-LB', { weekday: 'short', hour: 'numeric', minute: '2-digit' }) : ''}</small>
                <a href="#" onclick="openOrderDetails(${jsArg(r.id)}, true);return false;" style="font-size:.8rem;margin-right:6px;">الطلب</a>
                ${r.comment ? `<div style="font-size:.88rem;color:#334155;">💬 ${escapeHtml(r.comment)}</div>` : ''}
            </div>`).join('')}
        </div>`;
    } catch (e) {
        box.innerHTML = `<p style="color:#64748b;font-size:.8rem;text-align:center;">⭐ التقييمات: ${escapeHtml(e.message || e)}</p>`;
    }
}
window.openActiveOrders = openActiveOrders;
window.closeActiveOrders = closeActiveOrders;
async function hashPassword(string) {
    // نقوم بتنظيف الكلمة من أي مسافات زائدة قبل التشفير
    const trimmedString = string.trim(); 
    const utf8 = new TextEncoder().encode(trimmedString);
    const hashBuffer = await crypto.subtle.digest('SHA-256', utf8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// 🔑 تغيير أي رمز سري من لوحة الإدارة
const STAFF_PIN_KINDS = [
    ['admin', 'لوحة إدارة الموقع'],
    ['finance', 'المالية + فتح الكاشير من الموقع'],
    ['reports', 'تقارير الكاشير + كاشف الأسعار'],
    ['dashboard', 'لوحة إدارة الكاشير'],
    ['inventory', 'الجردة'],
    ['lock', 'قفل شاشة الكاشير']
];
async function changeStaffPinPrompt() {
    if (!isAdmin || !window.AuthGate) return alert('للإدارة فقط');
    const menu = STAFF_PIN_KINDS.map((k, i) => `${i + 1}- ${k[1]}`).join('\n');
    const pick = prompt('أي رمز بدك تغيّر؟ اكتب الرقم:\n\n' + menu);
    if (pick === null) return;
    const item = STAFF_PIN_KINDS[(parseInt(pick, 10) || 0) - 1];
    if (!item) return alert('رقم غلط');
    await AuthGate.changePin(item[0], item[1]);
}
window.changeStaffPinPrompt = changeStaffPinPrompt;

function enterAdminMode() {
    const loginBtn = document.getElementById('login-btn');
    const dashboard = document.getElementById('admin-dashboard');
    {
        isAdmin = true;
        // ⚡ أول شي منفرجي اللوحة فوراً، وبعدين منشغّل الشغلات التقيلة وحدة ورا التانية
        // (كانت كلها تشتغل بنفس اللحظة والصفحة تعلق)
        document.getElementById('add-product-form').style.display = 'block';
        dashboard.style.display = 'block';
        loginBtn.innerHTML = '<i class="fas fa-user-shield"></i> خروج';
        const toast = document.getElementById('admin-opening-toast');
        if (toast) toast.style.display = 'block';

        displayedProductsCount = 50;

        const steps = [
            () => {
                updateDashboardStats();
                if (typeof activeFilteredProducts !== 'undefined' && activeFilteredProducts.length > 0) {
                    displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
                } else {
                    activeFilteredProducts = [...products];
                    displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
                }
            },
            () => { if (typeof loadInventory === 'function') loadInventory(); },
            () => switchProductsToFullSync(), // الإدارة بتحتاج كل الحقول (الكلفة...)
            () => startAdminListeners(),
            () => watchNewOrders(),
            // صور التصوير السريع اللي ما انحفظت (خلصت الحصة أو ما كان في نت): منحاول نحفظها بعد شوي
            () => setTimeout(() => { if (isAdmin && qpPendingGet().length) qpFlushPending(); }, 20000),
            () => {
                // إذا فات من إشعار طلب: منفتح الطلب بعد الدخول
                if (window.__pendingOrderOpen) {
                    const pend = window.__pendingOrderOpen;
                    window.__pendingOrderOpen = null;
                    openOrderDetails(pend.id, pend.byDocId);
                }
                if ("Notification" in window && Notification.permission === 'default') Notification.requestPermission();
            }
        ];
        let i = 0;
        const runNext = () => {
            if (!isAdmin) { if (toast) toast.style.display = 'none'; return; }
            if (i >= steps.length) { if (toast) toast.style.display = 'none'; console.log("تم الدخول بنجاح"); return; }
            try { steps[i++](); } catch (e) { console.warn(e); }
            setTimeout(runNext, 120);
        };
        // منترك المتصفح يرسم اللوحة قبل ما نبلّش
        requestAnimationFrame(() => setTimeout(runNext, 30));
    }
}

// تعريف الدالة خارجاً ليكون الكود أنظف
function requestNotificationPermission() {
    if ("Notification" in window) { // التأكد أن المتصفح يدعم الإشعارات
        if (Notification.permission !== "granted") {
            Notification.requestPermission().then(permission => {
                if (permission === "granted") {
                    console.log("تم تفعيل الإشعارات بنجاح!");
                }
            });
        }
    }
}


// 📋 بصفحة تعديل الصنف: انجرد أو لا؟ التاريخ والعدد محفوظين عالصنف نفسو، فما في قراءة لكل صنف.
// بداية الجردة الحالية مستند صغير واحد، منقراه مرة كل 10 دقايق بالكتير
let countSession = null, countSessionAt = 0, countSessionLoading = null;
function loadCountSession() {
    if (Date.now() - countSessionAt < 10 * 60 * 1000) return Promise.resolve();
    return countSessionLoading = countSessionLoading || db.collection('sync_meta').doc('inventory_session').get()
        .then(s => { const d = s.exists ? s.data() : null; countSession = d ? { from: Number(d.startedAt) || 0, closed: d.closed || {} } : null; })
        .catch(e => console.warn('inventory session', e))
        .then(() => { countSessionAt = Date.now(); countSessionLoading = null; });
}
// عدّ على هالجهاز وبعدو ما انرفع
function waitingCount(id) {
    return new Promise(done => {
        const timer = setTimeout(() => done(null), 2000), end = v => { clearTimeout(timer); done(v); };
        try {
            const r = indexedDB.open('stopshop_inventory', 1);
            r.onupgradeneeded = () => r.transaction.abort(); // ما انفتحت الجردة هون أبداً: ما منعمل قاعدة فاضية
            r.onerror = e => { e.preventDefault(); end(null); };
            r.onsuccess = () => {
                const d = r.result;
                try {
                    const q = d.transaction('items', 'readonly').objectStore('items').get(id);
                    q.onsuccess = () => {
                        let session = null;
                        try { session = JSON.parse(localStorage.getItem('stopshop_inventory_session_v1') || 'null'); } catch (e) {}
                        const i = q.result;
                        d.close();
                        end(i && !i.committed && session && i.sessionId === session.id ? i : null);
                    };
                    q.onerror = () => { d.close(); end(null); };
                } catch (e) { d.close(); end(null); }
            };
        } catch (e) { end(null); }
    });
}
let countBadgeRun = 0;
async function showCountBadge() {
    const box = document.getElementById('count-badge'), id = document.getElementById('edit-product-id')?.value || '';
    if (!box) return;
    const run = ++countBadgeRun;
    if (!id) { box.style.display = 'none'; box.dataset.id = ''; return; }
    if (box.dataset.id !== id) { box.style.display = 'none'; box.dataset.id = id; }
    const [wait] = await Promise.all([waitingCount(id), loadCountSession()]);
    const p = (Array.isArray(products) ? products : []).find(x => x.id === id || x.barcode === id);
    if (run !== countBadgeRun || !p) return;
    const at = ProductSync.toMillis(p.lastCountedAt), c = p.lastCount || {}, from = countSession ? countSession.from : 0;
    const when = ms => new Date(ms).toLocaleString('ar-LB', { day: 'numeric', month: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const num = v => `<bdi>${escapeHtml(String(v))}</bdi>`;
    const by = p.lastCountedBy ? ` · 👤 ${escapeHtml(p.lastCountedBy)}` : '', counted = c.q !== undefined && c.q !== null ? ` · العدد: ${num(c.q)}` : '';
    const closed = countSession && countSession.closed[p.category || '(بلا قسم)'];
    let look, title, more;
    if (wait) [look, title, more] = ['#fef3c7;#92400e;#fcd34d', '⏳ انجرد على هالجهاز، وبعدو ما انرفع', `🕒 ${when(Date.parse(wait.countedAt) || Date.now())}${wait.counted !== null && wait.counted !== undefined ? ` · العدد: ${num(wait.counted)}` : ''}. افتح صفحة الجردة ليرتفع`];
    else if (at && at >= from) [look, title, more] = ['#dcfce7;#166534;#86efac', '✅ تم جرد هالصنف', `🕒 ${when(at)}${by}${counted}`];
    else if (at) [look, title, more] = ['#ffedd5;#9a3412;#fdba74', '🕘 ما انجرد بهالجردة', `آخر جرد قديم: ${when(at)}${by}${counted}`];
    else [look, title, more] = ['#f1f5f9;#475569;#cbd5e1', '⚪ هالصنف بعدو ما انجرد', ''];
    if (closed && !wait && !(at && at >= from)) more += (more ? '<br>' : '') + '📂 قسمو خالص وما انمسح، يعني محسوب مش عالرف';
    const [bg, fg, line] = look.split(';');
    box.style.cssText = `display:block;background:${bg};color:${fg};border:2px solid ${line};border-radius:12px;padding:9px 14px;margin:0 0 14px;font-weight:800;`;
    box.innerHTML = `${title}${more ? `<div style="font-size:.88rem;font-weight:600;">${more}</div>` : ''}`;
}

function resetForm() {
    document.getElementById('edit-product-id').value = "";
    showCountBadge();
    document.getElementById('new-name').value = "";
    document.getElementById('new-price').value = "";
    document.getElementById('new-image').value = "";
    resetPhotoPreview();
    document.getElementById('new-barcode').value = "";
    document.getElementById('form-title').innerText = "إضافة منتج جديد";

    // تصفير الخانات بالمعرفات الحقيقية الموجودة في الـ HTML الخاص بك
    if(document.getElementById('product-cost-input')) document.getElementById('product-cost-input').value = ""; 
    if(document.getElementById('product-cost-lbp-input')) document.getElementById('product-cost-lbp-input').value = "";
    ['new-ws-price', 'new-ws-price-lbp'].forEach(i => { if (document.getElementById(i)) document.getElementById(i).value = ""; });
    if(document.getElementById('new-price-lbp')) document.getElementById('new-price-lbp').value = "";
    if(document.getElementById('profit-margin')) document.getElementById('profit-margin').value = "0%";
    if(document.getElementById('new-stock')) document.getElementById('new-stock').value = "";
    if(document.getElementById('product-old-price')) document.getElementById('product-old-price').value = "";
    if(document.getElementById('out-of-stock-check')) document.getElementById('out-of-stock-check').checked = false;

    if(document.getElementById('profit-margin')) {
        document.getElementById('profit-margin').style.color = "#2e7d32";
    }

    // --- الإضافة الجديدة: تصفير خانات الشحنة والبطاقات المالية ---
    if(document.getElementById('incoming-stock')) document.getElementById('incoming-stock').value = "";
    if(document.getElementById('sold-stock')) document.getElementById('sold-stock').value = "0";
    if(document.getElementById('new-category')) document.getElementById('new-category').value = "";

    if(document.getElementById('profit-per-item')) document.getElementById('profit-per-item').innerText = "$0.00";
    if(document.getElementById('total-cost-val')) document.getElementById('total-cost-val').innerText = "$0.00";
    if(document.getElementById('realized-profit-val')) document.getElementById('realized-profit-val').innerText = "$0.00";
    if(document.getElementById('expected-profit-val')) document.getElementById('expected-profit-val').innerText = "$0.00";
    // أضف هذه السطور في دالة resetForm() لديك لتصفير الخانات الجديدة أيضاً عند الحفظ:
if(document.getElementById('damaged-stock')) { document.getElementById('damaged-stock').value = ""; delete document.getElementById('damaged-stock').dataset.loaded; }
if(document.getElementById('new-stock')) delete document.getElementById('new-stock').dataset.loaded;
if(document.getElementById('remaining-stock-val')) document.getElementById('remaining-stock-val').innerText = "0";
if(document.getElementById('profit-percentage-val')) document.getElementById('profit-percentage-val').innerText = "0%";
if (document.getElementById('product-unit-type')) document.getElementById('product-unit-type').value = 'piece';
if (document.getElementById('linked-piece-id')) document.getElementById('linked-piece-id').value = '';
if (document.getElementById('pieces-per-box')) document.getElementById('pieces-per-box').value = '';
toggleBoxLinkFields();
    openFormExtras(null);
    document.getElementById('new-name').focus();
}
async function saveProduct() {
    if (photoUploading) return alert('⏳ الصورة بعدها عم تنرفع — نطور ثواني واضغط حفظ');
    const idInput = document.getElementById('edit-product-id');
    const id = idInput ? idInput.value.trim() : "";

    const nameInput = document.getElementById('new-name');
    const name = nameInput ? nameInput.value.trim() : "";

    const priceInput = document.getElementById('new-price');
    const price = priceInput ? parseFloat(priceInput.value) : NaN;

    const categoryInput = document.getElementById('new-category');
    const category = categoryInput ? categoryInput.value : "";

    const imageInput = document.getElementById('new-image');
    let image = imageInput ? imageInput.value.trim() : "";
    // بلا صورة = منخليها فاضية والموقع بيعرض لوغو المحل (via.placeholder وقف عن الشغل)

    const isOutOfStockCheck = document.getElementById('out-of-stock-check');
    const isOutOfStock = isOutOfStockCheck ? isOutOfStockCheck.checked : false;

    const barcodeInput = document.getElementById('new-barcode');
    const barcode = barcodeInput ? barcodeInput.value.trim() : "";

    const stockInput = document.getElementById('new-stock');
    const parsedStock = stockInput ? parseInt(stockInput.value, 10) : 0;
    const stock = Math.max(0, Number.isNaN(parsedStock) ? 0 : parsedStock);
    if (stockInput && String(stockInput.value).trim() !== "" && stockInput.value !== String(stock)) {
        stockInput.value = String(stock);
    }

    const oldPriceInput = document.getElementById('product-old-price');
    const oldPrice = oldPriceInput && oldPriceInput.value ? parseFloat(oldPriceInput.value) : null;

    const costPriceInput = document.getElementById('product-cost-input');
    const currentExchangeRate = typeof exchangeRate === "number" && exchangeRate > 0 ? exchangeRate : 1;
    const costPrice = costPriceInput ? ProductSync.costUSD(Math.max(0, parseFloat(costPriceInput.value) || 0), price, currentExchangeRate) : 0;
    const priceLBPInput = document.getElementById('new-price-lbp');
    const priceLBP = priceLBPInput && priceLBPInput.value
        ? Math.max(0, parseFloat(priceLBPInput.value.replace(/,/g, '')) || 0)
        : Math.round((price * currentExchangeRate) / 500) * 500;

    if (!name || isNaN(price)) {
        alert("أكمل البيانات (الاسم والسعر)! ");
        return;
    }

    const wsPrice = Math.max(0, parseFloat(document.getElementById('new-ws-price')?.value) || 0);
    if (wsPrice > price) return alert('❌ سعر الجملة أعلى من السعر العادي');

    const wrongEntry = window.ProductSync ? ProductSync.entryProblem(name, price) : '';
    if (wrongEntry) return alert('❌ ' + wrongEntry);
    // ما منخلّي صنفين على نفس الباركود
    const twin = id && barcode && Array.isArray(products) ? products.find(p => String(p.id) !== id && String(p.barcode || '').trim() === barcode) : null;
    const before = twin ? products.find(p => String(p.id) === id) : null;
    if (twin && String((before && before.barcode) || '').trim() !== barcode) return alert(`❌ هيدا الباركود مسجّل لصنف تاني: ${twin.name} ($${(Number(twin.price) || 0).toFixed(2)})\n\nعدّل هيداك الصنف بدل ما تعمل واحد جديد.`);

    if (typeof calculateProfit === "function") calculateProfit();

    const unitType = document.getElementById('product-unit-type')?.value || 'piece';
    const linkedPieceId = document.getElementById('linked-piece-id')?.value.trim() || '';
    const piecesPerBox = Math.max(0, parseInt(document.getElementById('pieces-per-box')?.value, 10) || 0);

    if (unitType === 'pack' && (!linkedPieceId || piecesPerBox < 2 || linkedPieceId === barcode)) return alert('❌ اكتب باركود الحبة وكم حبة فيه');

    const normalizedName = name.toLowerCase();
    const existingProduct = Array.isArray(products)
        ? products.find(p =>
            (id && p.id === id) ||
            (barcode && String(p.barcode || '').trim() === barcode) ||
            (!barcode && (p.name || '').trim().toLowerCase() === normalizedName)
        )
        : null;

    // نحافظ على المعرف الحالي أثناء التعديل أو عند تطابق الباركود/الاسم لتجنب التكرار
    const docId = id
        ? id
        : (existingProduct?.id || barcode || `product_${Date.now()}`);

    const finalBarcode = barcode || existingProduct?.barcode || "";
    const safeStock = Math.max(0, Number(stock) || 0);

    const data = {
        id: docId,
        name,
        price,
        priceLBP,
        cost: costPrice,
        ...(wsPrice > 0 || Number(existingProduct?.wholesalePrice) > 0 ? { wholesalePrice: wsPrice > 0 ? wsPrice : null } : {}),
        category,
        image,
        barcode: finalBarcode,
        isOutOfStock: isOutOfStock || (safeStock <= 0),
        stock: safeStock,
        oldPrice,
        unitType,
        linkedPieceId: unitType !== 'piece' ? linkedPieceId : '',
        piecesPerBox: unitType !== 'piece' ? piecesPerBox : 0,
        ...productStamp()
    };

    if (image && image !== (existingProduct?.image || '')) data.imageSource = 'link'; // صورة حطّها صاحب المحل بإيدو
    if (!id && !existingProduct) {
        data.createdAt = Date.now();
    } else if (existingProduct?.createdAt) {
        data.createdAt = existingProduct.createdAt;
    }

    // 🔔 إشعار للزبائن: صنف جديد أو سعر تغيّر. الموقع بيبعتو بنفسو، ومنعلّم الصنف حتى الكاشير ما يبعتو مرة تانية
    const pushOldPrice = existingProduct ? (Number(existingProduct.price) || 0) : 0;
    const pushType = !existingProduct ? 'new' : (price !== pushOldPrice ? (price < pushOldPrice ? 'down' : 'up') : '');
    if (pushType && price > 0 && webPushCanSend()) data.pushNotifiedPrice = price;

    // 📦 الشحنة الجديدة (+) والتالف: كانوا بس عالحاسبة وما ينحفظوا. هلق بينضافوا/بينخصموا فعلياً
    const stockEl = document.getElementById('new-stock');
    const damagedEl = document.getElementById('damaged-stock');
    const incomingQty = Math.max(0, parseFloat(document.getElementById('incoming-stock')?.value) || 0);
    const damagedField = Math.max(0, parseFloat(damagedEl?.value) || 0);
    const damagedLoaded = damagedEl && damagedEl.dataset.loaded !== undefined ? (parseFloat(damagedEl.dataset.loaded) || 0) : 0;
    const damagedDelta = Math.max(0, damagedField - damagedLoaded); // التالف الجديد بس
    const stockLoaded = stockEl && stockEl.dataset.loaded !== undefined ? parseFloat(stockEl.dataset.loaded) : null;
    const stockEditedByHand = stockLoaded === null || Number.isNaN(stockLoaded) || safeStock !== Math.max(0, stockLoaded);

    const editUid = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    data.adminEditId = editUid; // إذا انرفع والجواب ما وصل، ما بينرفع مرة تانية
    let savedOnDevice = false;
    try {
        const ref = db.collection("products").doc(docId);
        const buildOut = (base) => {
            const next = Math.max(0, base + incomingQty - damagedDelta);
            const out = Object.assign({}, data, {
                stock: next,
                isOutOfStock: isOutOfStock || next <= 0
            });
            if (damagedDelta > 0 || damagedEl?.dataset.loaded !== undefined) out.damagedCount = damagedLoaded + damagedDelta;
            if (incomingQty > 0) out.lastReceivedAt = Date.now();
            return { next, out };
        };
        const runTx = () => db.runTransaction(async tx => {
            const snap = await tx.get(ref);
            if (snap.exists && snap.data().adminEditId === editUid) return Math.max(0, Number(snap.data().stock) || 0); // انحفظ من المحاولة الأولى
            const cloudStock = snap.exists ? Math.max(0, Number(snap.data().stock) || 0) : 0;
            // إذا غيّرت الكمية بإيدك منعتمدها، وإلا منبلّش من الكمية الحالية بالسحابة
            const { next, out } = buildOut((snap.exists && !stockEditedByHand) ? cloudStock : safeStock);
            tx.set(ref, out, { merge: true });
            return next;
        });
        const saveOnDevice = () => {
            const s = queueAdminEdit({ uid: editUid, docId, data, existing: existingProduct, stockEditedByHand, stockLoaded, safeStock, plus: incomingQty, minus: damagedDelta, outFlag: isOutOfStock,
                push: pushType && price > 0 ? { type: pushType, id: docId, name, price, oldPrice: pushOldPrice, image } : null });
            if (s === null) throw new Error('مساحة الجهاز ممتلئة، ما انحفظ التعديل');
            savedOnDevice = true;
            return s;
        };
        let finalStock;
        try {
            // في تعديل ناطر لنفس الصنف: هيدا بيوقف وراه بالدور
            finalStock = adminEditsPending(docId) ? saveOnDevice() : await runTx();
        } catch (txErr) {
            // المعاملة بدها اتصال مباشر؛ إذا الاتصال فصل لحظة ("Connection failed") منعيد مرة،
            // وبعدها منحفظ حفظ عادي بالكمية المحلية (Firebase بيرفعو لحالو أول ما يرجع الاتصال)
            const msg = String(txErr && (txErr.code || txErr.message) || '');
            if (/permission|denied|invalid/i.test(msg) || savedOnDevice) throw txErr;
            console.warn('transaction failed, retrying / falling back:', txErr);
            if (/quota|exhausted|429/i.test(msg + ' ' + (txErr && txErr.message))) {
                adminEditsWaitUntil = Date.now() + 5 * 60 * 1000;
                finalStock = saveOnDevice();
            } else try {
                await new Promise(r => setTimeout(r, 1200));
                finalStock = await runTx();
            } catch (txErr2) {
                finalStock = saveOnDevice();
            }
        }

        // سجل التالف للتقرير اليومي
        if (damagedDelta > 0) {
            try {
                const dmg = JSON.parse(localStorage.getItem('daily_damaged') || '[]');
                dmg.push({ date: new Date().toISOString().split('T')[0], name, barcode: finalBarcode, qty: damagedDelta, cost: costPrice });
                localStorage.setItem('daily_damaged', JSON.stringify(dmg.slice(-500)));
            } catch (e) {}
        }

        let extra = '';
        if (incomingQty > 0) extra += `\n📦 انضاف للمخزون: +${incomingQty}`;
        if (damagedDelta > 0) extra += `\n⚠️ انخصم تالف: -${damagedDelta}`;
        if (extra) extra += `\n= الكمية الحالية: ${finalStock}`;
        if (savedOnDevice) alert(`💾 انحفظ التعديل عالجهاز: ${name}\n\nالسحابة مش عم تستقبل هلق (الحصة خالصة أو النت ضعيف). بيرتفع لحالو أول ما ترجع.${extra}`);
        else alert(((id || existingProduct) ? "تم تحديث بيانات المنتج بنجاح! ✅" : "تمت إضافة المنتج الجديد بنجاح! ✨") + extra);
        if (pushType && price > 0 && !savedOnDevice) {
            try { webPushQueue({ type: pushType, id: docId, name, price, oldPrice: pushOldPrice, image, already: data.pushNotifiedPrice === price }); } catch (e) { console.warn('push', e); }
        }

        if (typeof printProductLabel === "function") {
            printProductLabel({ name, price, barcode: finalBarcode });
        } else if (typeof printBarcode === "function") {
            printBarcode(finalBarcode, name, price);
        }

        if (typeof resetForm === "function") resetForm();

        const modal = document.querySelector('.modal') ||
                      document.getElementById('edit-modal') ||
                      document.getElementById('product-modal') ||
                      document.getElementById('unified-modal');
        if (modal) {
            modal.style.display = 'none';
        }
    } catch (e) {
        console.error("Firebase Error:", e);
        alert("خطأ تقني أثناء الحفظ: " + e.message);
    }
}
function adminEditsPending(docId) { return adminEditsGet().some(e => e.docId === String(docId)); }
function adminEditSame(a, b) {
    const n = v => (v === undefined || v === null || v === '' || v === 0 || v === false) ? '' : v;
    return JSON.stringify(n(a)) === JSON.stringify(n(b));
}

// بترجع true إذا انحفظ التعديل عالجهاز
function queueAdminEdit({ uid, docId, data, existing, stockEditedByHand, stockLoaded, safeStock, plus, minus, outFlag, push }) {
    const fields = {};
    Object.keys(data).forEach(k => {
        if (['id', 'syncAt', 'lastUpdated', 'stock', 'isOutOfStock', 'adminEditId'].includes(k)) return;
        if (!existing || !adminEditSame(data[k], existing[k])) fields[k] = data[k] === undefined ? null : data[k];
    });
    const loaded = stockLoaded === null || Number.isNaN(stockLoaded) ? null : Math.max(0, stockLoaded);
    const edit = {
        uid, docId: String(docId), at: Date.now(), name: data.name, isNew: !existing, fields, push: push || null,
        stockAbs: stockEditedByHand && loaded === null ? safeStock : null,
        stockDelta: (stockEditedByHand && loaded !== null ? safeStock - loaded : 0) + plus - minus,
        received: plus > 0, damaged: minus,
        outFlag: !!outFlag, outChanged: !existing || !!outFlag !== !!existing.isOutOfStock,
        newStock: Math.max(0, safeStock + plus - minus)
    };
    if (edit.stockAbs !== null) edit.stockDelta = plus - minus;
    if (!adminEditsSet([...adminEditsGet(), edit])) return null;
    const local = { ...(existing || {}), ...fields, id: edit.docId };
    delete local.firestoreDocId;
    const base = edit.stockAbs !== null ? edit.stockAbs : Math.max(0, Number(existing?.stock) || 0);
    local.stock = Math.max(0, base + edit.stockDelta);
    local.isOutOfStock = edit.outChanged ? (edit.outFlag || local.stock <= 0) : (edit.stockDelta || edit.stockAbs !== null ? local.stock <= 0 : !!existing.isOutOfStock);
    if (minus > 0) local.damagedCount = (Number(existing?.damagedCount) || 0) + minus;
    try { if (window.ProductSync) ProductSync.putLocal(local); } catch (e) { console.warn('putLocal', e); }
    const inPage = products.find(p => String(p.id) === edit.docId);
    if (inPage) Object.assign(inPage, local);
    else products.unshift({ ...local, firestoreDocId: edit.docId });
    activeFilteredProducts = [...products];
    displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
    return local.stock;
}

function showCelebrationNotify() {
    // إنشاء عنصر الإشعار برمجياً
    const notify = document.createElement('div');
    notify.className = 'milestone-notify';
    notify.innerHTML = `
        <div style="background: #27ae60; color: white; padding: 20px; border-radius: 15px; text-align: center; box-shadow: 0 10px 30px rgba(0,0,0,0.2); position: fixed; top: 20%; left: 50%; transform: translateX(-50%); z-index: 10000; min-width: 280px; animation: slideDown 0.5s ease;">
            <i class="fas fa-crown" style="font-size: 2rem; margin-bottom: 10px; display: block;"></i>
            <h3 style="margin: 0;">تهانينا! 🎉</h3>
            <p style="margin: 10px 0 0;">لقد تخطيت مبلغ 50$ في طلبك!</p>
            <p style="font-size: 0.8rem; opacity: 0.9;">شكراً لثقتك بـ Stop & Shop</p>
            <button onclick="this.parentElement.remove()" style="margin-top: 15px; background: white; color: #27ae60; border: none; padding: 5px 15px; border-radius: 20px; cursor: pointer; font-weight: bold;">حسناً</button>
        </div>
    `;
    document.body.appendChild(notify);
    
    
    // إخفاء تلقائي بعد 5 ثوانٍ
    setTimeout(() => { if(notify) notify.remove(); }, 5000);
}
function searchOrders() {
    let input = document.getElementById("orderSearch").value.toUpperCase();
    let table = document.getElementById("ordersTable"); // تأكد أن هذا هو ID الجدول عندك
    let tr = table.getElementsByTagName("tr");

    for (let i = 1; i < tr.length; i++) { // نبدأ من 1 لتخطي رأس الجدول
        let td = tr[i].getElementsByTagName("td")[0]; // يفترض أن رقم الطلب في أول عمود
        if (td) {
            let txtValue = td.textContent || td.innerText;
            if (txtValue.toUpperCase().indexOf(input) > -1) {
                tr[i].style.display = "";
            } else {
                tr[i].style.display = "none";
            }
        }
    }
}
// دالة البحث المتقدمة في الفواتير
function filterOrders() {
    let searchText = document.getElementById("orderSearch").value.toUpperCase();
    let selectedDate = document.getElementById("dateFilter").value; // الصيغة القادمة من الفلتر YYYY-MM-DD
    let table = document.getElementById("ordersTable");
    if (!table) return;
    
    let tr = table.getElementsByTagName("tr");

    // دالة داخلية ذكية لتحويل الأرقام الإنجليزية إلى أرقام هندسية/عربية لضمان المطابقة
    const toArabicDigits = (str) => {
        return String(str).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[d]);
    };

    let filterYear = "", filterMonth = "", filterDay = "";
    let filterYearAr = "", filterMonthAr = "", filterDayAr = "";

    if (selectedDate !== "") {
        let parts = selectedDate.split("-");
        if (parts.length === 3) {
            filterYear = parts[0];
            filterMonth = String(parseInt(parts[1], 10)); // الشهر بدون أصفار حشو
            filterDay = String(parseInt(parts[2], 10));   // اليوم بدون أصفار حشو

            // تحويلهم للأرقام الهندية المقابلة
            filterYearAr = toArabicDigits(filterYear);
            filterMonthAr = toArabicDigits(filterMonth);
            filterDayAr = toArabicDigits(filterDay);
        }
    }

    for (let i = 1; i < tr.length; i++) {
        let tds = tr[i].getElementsByTagName("td");
        
        // حماية برمجية: تخطي الأسطر الفارغة أو أسطر المجموع النهائي لضمان عدم حدوث خطأ
        if (!tds || tds.length < 3 || tr[i].innerText.includes("المجموع النهائي")) {
            continue;
        }

        // 1. فحص مطابقة رقم الطلب (في العمود الأول index 0)
        let idText = (tds[0].textContent || tds[0].innerText).toUpperCase();
        let matchesSearch = idText.indexOf(searchText) > -1;

        // 2. فحص مطابقة التاريخ (في العمود الثالث index 2)
        let matchesDate = true;
        if (selectedDate !== "" && tds[2]) {
            let rowDate = tds[2].textContent || tds[2].innerText;
            
            // فحص ذكي يبحث عن السنة والشهر واليوم بالصيغتين (العربية والإنجليزية) داخل نص الخلية
            let includesYear = rowDate.includes(filterYear) || rowDate.includes(filterYearAr);
            let includesMonth = rowDate.includes("/" + filterMonth + "/") || rowDate.includes("/" + filterMonthAr + "/") || 
                                rowDate.includes(" " + filterMonth + " ") || rowDate.includes(" " + filterMonthAr + " ") ||
                                rowDate.includes(filterMonth) || rowDate.includes(filterMonthAr);
            let includesDay = rowDate.includes(filterDay) || rowDate.includes(filterDayAr);

            matchesDate = (includesYear && includesMonth && includesDay);
        }

        // إظهار السطر فقط إذا تطابق البحث مع التاريخ معاً
        if (matchesSearch && matchesDate) {
            tr[i].style.display = "";
        } else {
            tr[i].style.display = "none";
        }
    }

    // الحفاظ الكامل على دالة تحديث التقارير الأصلية الخاصة بك دون أي تعديل أو حذف
    if (typeof updateReports === "function") {
        updateReports();
    }
}

// إعادة ضبط الفلاتر لإظهار كل الطلبات
function resetFilters() {
    document.getElementById("orderSearch").value = "";
    document.getElementById("dateFilter").value = "";
    filterOrders();
}
// نضع هذا الكود داخل الجزء الخاص بالمسؤول (Admin)
function watchNewOrders() {
    db.collection("orders").orderBy("timestamp", "desc").limit(1)
    .onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            if (change.type === "added") {
                const order = change.doc.data();
                // التأكد أن الطلب جديد فعلاً وليس قديماً
                showOrderNotification(order);
            }
        });
    });
}

function showOrderNotification(order) {
    if (Notification.permission === "granted") {
        new Notification("🛒 طلب جديد في Stop & Shop!", {
            body: `رقم الطلب: #${order.orderId}\nالإجمالي: $${order.totalPrice}`,
            icon: "logo.png" // ضع رابط شعار محلك هنا
        });
        // إضافة صوت تنبيه
        const audio = new Audio('https://www.soundjay.com/buttons/sounds/beep-07a.mp3');
        audio.play();
    }
}
// دالة لمراقبة الطلبات الجديدة وإظهار تنبيه داخل الموقع
function enableLiveOrderAlerts() {
    // نراقب جدول الطلبات
    db.collection("orders").onSnapshot((snapshot) => {
        snapshot.docChanges().forEach((change) => {
            // إذا تمت إضافة طلب جديد وكان المسؤول مسجلاً دخوله
            if (change.type === "added" && isAdmin) {
                
                // 1. تشغيل صوت "رنة" مميزة
                const alertSound = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3');
                alertSound.play();

                // 2. إظهار رسالة تنبيه سريعة في أعلى الشاشة
                showTopAlert("🔔 وصل طلب جديد الآن!");
                
                // 3. تحديث الإحصائيات تلقائياً أمامك
                updateDashboardStats();
            }
        });
    });
}
function calculateCartTotal() {
    let total = 0;
    cart.forEach(item => {
        total += item.price * item.quantity;
    });

    // استدعاء دالة شريط الـ 50$ الجديدة
    updateRewardProgress(total);

    // تحديث رقم الإجمالي العادي في السلة
    document.getElementById('cart-total').innerText = total.toFixed(2);
}
function openLoginModal() {
    document.getElementById('unified-modal').style.display = 'flex';
}

function closeModal() {
    document.getElementById('unified-modal').style.display = 'none';
    // إعادة تعيين الواجهة عند الإغلاق
    document.getElementById('admin-action-section').style.display = 'none';
    document.getElementById('points-result').innerHTML = '';
}


// دالة فك قفل الإدارة داخل النافذة
// 🔐 بلا كلمة سر بالكود: بتنفتح بس للإدارة المسجّلة (حساب المتجر + رمز الإدارة)
function unlockAdmin() {
    if (!isAdmin) {
        alert("ادخل على لوحة الإدارة أولاً.");
        return;
    }
    document.getElementById('admin-action-section').style.display = 'block';
    document.getElementById('admin-trigger').style.display = 'none';
}

async function addPointsViaAdmin() {
    const phone = document.getElementById('manual-customer-phone').value;
    const amount = parseFloat(document.getElementById('manual-purchase-amount').value);
    const statusLabel = document.getElementById('admin-action-status');

    // التحقق من البيانات
    if (!phone || isNaN(amount) || amount <= 0) {
        alert("يرجى إدخال رقم هاتف صحيح ومبلغ أكبر من صفر.");
        return;
    }

    // حساب النقاط بناءً على قاعدتك (5$ = 1 نقطة)
    const earnedPoints = Math.floor(amount / 5);

    try {
        statusLabel.innerText = "⏳ جاري تحديث بيانات الزبون...";
        statusLabel.style.color = "#f39c12";

        // تحديث رصيد الزبون في Firestore (users + النسخة العامة)
        await addLoyaltyPoints(phone, earnedPoints, {
            lastManualUpdate: firebase.firestore.FieldValue.serverTimestamp(),
            lastPurchaseAmount: amount
        });

        // نجاح العملية
        statusLabel.style.color = "#27ae60";
        statusLabel.innerText = `✅ نجح الأمر! تمت إضافة ${earnedPoints} نقطة للرقم ${phone}`;
        
        // تفريغ الخانات للاستخدام التالي
        document.getElementById('manual-customer-phone').value = "";
        document.getElementById('manual-purchase-amount').value = "";

    } catch (error) {
        console.error("Error updating points:", error);
        statusLabel.style.color = "#c0392b";
        statusLabel.innerText = "❌ فشل التحديث، تأكد من اتصال الإنترنت.";
    }
}
// 1. جلب قائمة الزبائن من Firebase وعرضها في الجدول
function loadCustomers() {
    db.collection("users").orderBy("points", "desc").onSnapshot((snapshot) => {
        const list = document.getElementById('customers-list');
        list.innerHTML = ""; // مسح الجدول القديم

        snapshot.forEach((doc) => {
            const user = doc.data();
            const date = user.lastUpdate ? user.lastUpdate.toDate().toLocaleDateString('ar-EG') : 'لا يوجد';
            list.innerHTML += `
    <tr>
        <td><b>${escapeHtml(doc.id)}</b></td>
        <td class="points-badge">${escapeHtml(user.points || 0)} نقطة</td>
        <td>${escapeHtml(date)}</td>
        <td>
            <button class="quick-add" onclick="quickAdd(${jsArg(doc.id)})">إضافة $5</button>
            <button class="delete-btn" onclick="deleteCustomer(${jsArg(doc.id)})" style="background: #ebedef; color: #c0392b; border: 1px solid #c0392b; padding: 5px 10px; border-radius: 5px; cursor: pointer; margin-right: 5px;">
                <i class="fas fa-trash"></i>
            </button>
        </td>
    </tr>
`;
        });
    });
}
async function deleteCustomer(phone) {
    if (confirm(`هل أنت متأكد من حذف الزبون صاحب الرقم (${phone}) نهائياً من نظام الولاء؟`)) {
        try {
            await deleteLoyaltyCustomerDocs(phone);
            alert("✅ تم حذف الزبون بنجاح");
        } catch (error) {
            console.error("خطأ في الحذف: ", error);
            alert("❌ فشل الحذف، حاول مرة أخرى");
        }
    }
}

// 3. وظيفة سريعة لإضافة نقاط (مثلاً عند شراء قطعة بـ 5$)
async function quickAdd(phone) {
    await addLoyaltyPoints(phone, 1);
}

function updateStatus(msg, isError) {
    const statusEl = document.getElementById('status-msg');
    if (statusEl) {
        statusEl.innerText = msg;
        statusEl.style.display = 'block';
        statusEl.style.color = isError ? 'red' : 'green';
    } else {
        alert(msg);
    }
}

async function loadTodaySales() {
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);

    const staffSnapshot = await db.collection("staff").get();
    const activeStaff = [];
    staffSnapshot.forEach(doc => {
        const sData = doc.data();
        activeStaff.push(sData.name || sData.staff);
    });

    // تم التعديل الجوهري للتوجيه إلى كولكشن المبيعات الفعلي "sales" وحقل التوقيت "time"
    db.collection("sales")
        .where("time", ">=", startOfDay)
        .onSnapshot(snapshot => {
            let totalUSD = 0;
            let ordersCount = snapshot.size;
            let staffStats = {};

            snapshot.forEach(doc => {
                const data = doc.data();
                // قراءة حقل المبلغ الصحيح (totalUSD) أو المبلغ البديل المتاح في المستند
                const saleAmount = parseFloat(data.totalUSD) || parseFloat(data.total) || 0;
                const employee = data.employee || "مدير الصالة";

                totalUSD += saleAmount;

                // التعديل الذكي: نجمع ونعرض الموظف سواء كان مسجلاً في الـ staff أو باشر البيع مباشرة
                if (activeStaff.includes(employee) || employee) {
                    if (!staffStats[employee]) {
                        staffStats[employee] = { count: 0, total: 0 };
                    }
                    staffStats[employee].count += 1;
                    staffStats[employee].total += saleAmount;
                }
            });

            const totalUsdEl = document.getElementById('today-total-usd');
            const ordersCountEl = document.getElementById('today-orders-count');
            if(totalUsdEl) totalUsdEl.innerText = "$ " + totalUSD.toFixed(2);
            if(ordersCountEl) ordersCountEl.innerText = ordersCount;

            const tableBody = document.getElementById('staff-performance-body');
            if(tableBody) {
                tableBody.innerHTML = '';
                for (const [name, stats] of Object.entries(staffStats)) {
                    tableBody.innerHTML += `
                        <tr>
                            <td style="font-weight: bold; color: #2c3e50;">${name}</td>
                            <td>${stats.count} فاتورة</td>
                            <td class="total-cell" style="font-weight: bold; color: #27ae60;">${stats.total.toFixed(2)} $</td>
                            <td style="text-align: center;">
                                <button onclick="deleteStaffMember('${name}')" 
                                        style="background: #ff5252; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-family: 'Segoe UI'; font-weight: bold;">
                                    حذف الموظف
                                </button>
                            </td>
                        </tr>
                    `;
                }
            }
            
            // استدعاء دالة تحديث وعرض الأرشيف لكي تظهر الأسطر فوراً داخل الجدول الفارغ في الصورة
            if (typeof loadSalesHistory === "function") {
                loadSalesHistory();
            }
        });
}

async function deleteStaffMember(staffName) {
    if (confirm(`هل أنت متأكد من حذف الموظف "${staffName}" نهائياً؟`)) {
        try {
            const snapshot = await db.collection("staff").where("name", "==", staffName).get();
            let targetSnapshot = snapshot;
            if (targetSnapshot.empty) {
                targetSnapshot = await db.collection("staff").where("staff", "==", staffName).get();
            }

            if (targetSnapshot.empty) {
                alert("تعذر العثور على الموظف!");
                return;
            }

            const batch = db.batch();
            targetSnapshot.forEach(doc => batch.delete(doc.ref));
            await batch.commit();

            alert("تم الحذف بنجاح ✅");
            location.reload(); 

        } catch (error) {
            alert("حدث خطأ: " + error.message);
        }
    }
}

async function addNewStaff() {
    const nameInput = document.getElementById('new-staff-name');
    const pinInput = document.getElementById('new-staff-pin');
    
    if(!nameInput || !pinInput) return;

    const name = nameInput.value.trim();
    const pin = pinInput.value.trim();

    if (name === "" || pin === "") {
        alert("يرجى إدخال الاسم وكلمة المرور!");
        return;
    }

    try {
        // الحفظ في كولكشن staff مع إضافة حقل username لتأمين قراءته في القائمة العلوية
        await db.collection("staff").add({
            name: name,
            username: name, /* 🔥 السر هنا: هذا الحقل الذي تبحث عنه القائمة المنسدلة لتعرض الاسم */
            pin: pin, 
            createdAt: firebase.firestore.FieldValue.serverTimestamp()
        });

        alert("تم حفظ الموظف " + name + " بنجاح ✅");
        nameInput.value = "";
        pinInput.value = "";
        
        if(typeof loadTodaySales === "function") loadTodaySales();
        
        // 🔄 إعادة تنشيط الصفحة تلقائياً بعد ثانية واحدة لكي تقرأ القائمة المنسدلة الاسم الجديد فوراً
        setTimeout(() => {
            window.location.reload();
        }, 1000);
        
    } catch (error) {
        alert("خطأ: " + error.message);
    }
}

// تشغيل التلقائي عند تحميل الصفحة
// 🔐 جدول الموظفين (فيه الرموز) بيتحمّل فقط بعد دخول الإدارة — من startAdminListeners
async function resetTodaySales() {
    if (confirm("هل أنت متأكد من تصفير مبيعات اليوم؟ لا يمكن التراجع عن هذه الخطوة!")) {
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);

        try {
            // تحويل التاريخ إلى صيغة طابع زمني رسمي لـ Firebase لضمان دقة استعلام الفلتر
            const firebaseQueryDate = firebase.firestore.Timestamp.fromDate(startOfDay);
            
            // الاستعلام الصحيح والمباشر من كولكشن sales وحقل time
            const snapshot = await db.collection("sales").where("time", ">=", firebaseQueryDate).get();

            if (snapshot.empty) {
                alert("العدادات صفر بالفعل!");
                return;
            }

            // معالجة ذكية لحماية الـ Batch من تخطي حاجز الـ 500 مستند
            let batch = db.batch();
            let count = 0;
            const promises = [];

            snapshot.forEach(doc => {
                batch.delete(doc.ref);
                count++;

                if (count === 400) {
                    promises.push(batch.commit());
                    batch = db.batch();
                    count = 0;
                }
            });

            if (count > 0) {
                promises.push(batch.commit());
            }

            await Promise.all(promises);

            alert("تم تصفير العدادات بنجاح. ابدأ يومك بالرزق الحلال! ✅");
            location.reload(); 

        } catch (error) {
            alert("حدث خطأ أثناء التصفير: " + error.message);
        }
    }
}

function updateGlobalRate() {
    // تصحيح: استخدام exchangeRate بدلاً من rate لمنع التضارب
    let newRate = prompt("أدخل سعر صرف التسعير (للإدارة - مثلاً 90000):", exchangeRate);
    let newSellingRate = prompt("أدخل سعر صرف البيع (للزبون - مثلاً 89000):", localStorage.getItem('sellingRate') || 89000);
    
    if (newRate !== null && newRate !== "" && !isNaN(newRate)) {
        exchangeRate = parseFloat(newRate); // تم التعديل هنا
        
        localStorage.setItem('exchangeRate', exchangeRate);
        
        if (newSellingRate !== null && newSellingRate !== "" && !isNaN(newSellingRate)) {
            localStorage.setItem('sellingRate', parseFloat(newSellingRate));
        }
        
        const rateDisplay = document.getElementById('admin-rate-display');
        if (rateDisplay) {
            rateDisplay.innerText = exchangeRate.toLocaleString() + " L.L";
        }

        const usdInput = document.getElementById('new-price');
        const lbpInput = document.getElementById('new-price-lbp');

        // التحقق من وجود الحقول في الصفحة قبل التشغيل لمنع توقف الكود
        if (usdInput && lbpInput) {
            if (usdInput.value !== "") {
                convertToLBP(); 
            } else if (lbpInput.value !== "") {
                convertToUSD();
            }
        }
        
        alert("تم تحديث الأسعار بنجاح ✅\nالتسعير: " + exchangeRate + " | البيع: " + newSellingRate);
    }
}

function printProductLabel() {
    const nameEl = document.getElementById('new-name');
    const priceLBPEl = document.getElementById('new-price-lbp');
    const barcodeEl = document.getElementById('new-barcode');

    if(!nameEl || !barcodeEl) return;

    const name = nameEl.value;
    const priceLBP = priceLBPEl ? priceLBPEl.value : "0";
    const barcode = barcodeEl.value;

    if (!name || !barcode) {
        alert("يرجى إدخال اسم المنتج والباركود أولاً!");
        return;
    }

    // بناء محتوى الملصق بالتصميم المحسن والأنيق بالكامل
    const labelHTML = `
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <title>Print Label</title>
        <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js"></script>
        <style>
            /* إعدادات الملصق الصغير 40x30 مم لقسم الطباعة */
            @page { 
                size: 40mm 30mm; 
                margin: 0; 
            }
            
            body {
                margin: 0; padding: 0;
                display: flex; 
                justify-content: center;
                align-items: center;
                font-family: 'Arial', sans-serif;
                background-color: #fff;
            }

            /* الملصق الموحد بمقاسات دقيقة وطباعة دقيقة جداً */
            .sticker {
                width: 40mm;
                height: 30mm;
                background: white;
                box-sizing: border-box;
                padding: 1.5mm 1.5mm 1mm 1.5mm;
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                overflow: hidden;
                text-align: center;
            }

            .prod-name {
                font-size: 10pt;
                font-weight: 900;
                line-height: 1.1;
                margin: 0;
                height: 8mm;
                display: flex;
                align-items: center;
                justify-content: center;
                word-break: break-all;
                color: #000;
            }

            /* حاوية السعر اللبناني الاحترافية باللون الأسود */
            .price-container {
                background: #000 !important;
                -webkit-print-color-adjust: exact;
                print-color-adjust: exact;
                color: #fff;
                padding: 1.2mm 0;
                border-radius: 1mm;
                margin: 0.5mm 0;
            }

            .price-lbp {
                font-size: 14pt;
                font-weight: 900;
                display: block;
            }
            
            .currency { font-size: 7pt; }

            .barcode-section {
                width: 100%;
                height: 10mm;
                display: flex;
                justify-content: center;
                align-items: center;
                margin-top: 0.5mm;
            }
            
            #barcode { 
                width: 100%; 
                height: 100%; 
            }

            .footer {
                font-size: 6.5pt;
                font-weight: bold;
                border-top: 0.3pt solid #000;
                padding-top: 0.5mm;
                color: #000;
            }

            @media print {
                body { background: none; }
                .sticker { border: none; }
                * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            }
        </style>
    </head>
    <body>

        <div class="sticker">
            <div class="prod-name">${name}</div>

            <div class="price-container">
                <span class="price-lbp">${parseInt(priceLBP).toLocaleString()} <small class="currency">ل.ل</small></span>
            </div>

            <div class="barcode-section">
                <svg id="barcode"></svg>
            </div>

            <div class="footer">Stop & Shop</div>
        </div>

        <script>
            window.onload = function() {
                // توليد الباركود بدقة عالية وخيارات مخصصة للمقاس الصغير
                JsBarcode("#barcode", "${barcode}", {
                    format: "CODE128",
                    width: 1.8,       /* سُمك الخطوط لضمان دقة القراءة بالماسح */
                    height: 35,       /* طول متناسق مع المقاس */
                    displayValue: true, /* إظهار الأرقام أسفل القضبان */
                    fontSize: 10,     /* حجم خط الأرقام لتظل واضحة */
                    fontOptions: "bold",
                    margin: 0
                });
                
                // بدء الطباعة الفورية بمجرد اكتمال الرسم
                setTimeout(() => {
                    window.print();
                    window.close();
                }, 400);
            };
        <\/script>
    </body>
    </html>
    `;

    // فتح النافذة المخصصة للطباعة وإرسال الأكواد إليها
    const printWindow = window.open('', '_blank', 'width=450,height=400');
    printWindow.document.write(labelHTML);
    printWindow.document.close();
}

function openPassModal() {
    const modal = document.getElementById('passwordModal');
    const input = document.getElementById('adminPassInput');
    if(modal) modal.style.display = 'flex';
    if(input) input.focus();
}

function closePassModal() {
    const modal = document.getElementById('passwordModal');
    const input = document.getElementById('adminPassInput');
    if(modal) modal.style.display = 'none';
    if(input) input.value = ''; 
}

// =========================================================
// 📦 المخزون والطلبيات: شو انجرد، شو لازم ينطلب، ولائحة الطلبية (بقسم «الأصناف»)
// كلو من الأصناف المحمّلة أصلاً: ما في قراءة لكل صنف
// =========================================================
const STOCK_ORDER_KEY = 'stopshop_stock_order_v1'; // { رقم الصنف: الكمية } على هالجهاز
const stockView = { tab: 'counted', shown: 40 };
const stockNum = v => Math.round((Number(v) || 0) * 1000) / 1000;
const stockOrder = () => { try { return JSON.parse(localStorage.getItem(STOCK_ORDER_KEY) || '{}') || {}; } catch (e) { return {}; } };
function setStockOrder(o) {
    try { localStorage.setItem(STOCK_ORDER_KEY, JSON.stringify(o)); return true; } catch (e) { alert('⚠️ ذاكرة الجهاز ممتلئة، ما انحفظت الطلبية'); return false; }
}
// نفس حد «ناقص» تبع الكاشير والجردة: حد الصنف، وإلا الحد العام
function stockMin(p, general) {
    return p.minStock !== undefined && p.minStock !== null && p.minStock !== '' ? Number(p.minStock) || 0 : general;
}
function stockRows() {
    let general = 3;
    try { const t = parseInt(JSON.parse(localStorage.getItem('stopshop_inventory_settings_v1') || '{}').threshold, 10); if (Number.isFinite(t)) general = t; } catch (e) {}
    const from = countSession ? countSession.from : 0, closed = countSession ? countSession.closed : {}, boxed = new Map();
    products.forEach(p => { // حبات جوّا صناديق مربوطة
        if (p.unitType === 'box' && p.linkedPieceId && Number(p.piecesPerBox) > 0) boxed.set(String(p.linkedPieceId), (boxed.get(String(p.linkedPieceId)) || 0) + Math.max(0, Number(p.stock) || 0) * Number(p.piecesPerBox));
    });
    return products.map(p => {
        const at = ProductSync.toMillis(p.lastCountedAt) || 0, counted = at > 0 && at >= from, stock = stockNum(p.stock);
        const inBox = stockNum((boxed.get(String(p.id)) || 0) + (p.barcode && String(p.barcode) !== String(p.id) ? boxed.get(String(p.barcode)) || 0 : 0));
        const min = stockMin(p, general);
        return { p, at, counted, stock, inBox, min, off: !counted && !!closed[p.category || '(بلا قسم)'], low: counted && stock + inBox <= min };
    });
}
const STOCK_TABS = {
    counted: ['✅ انجرد', r => r.counted, (a, b) => b.at - a.at],
    low: ['🛒 لازم ينطلب', r => r.low, (a, b) => (a.stock + a.inBox) - (b.stock + b.inBox) || (Number(b.p.soldCount) || 0) - (Number(a.p.soldCount) || 0)],
    left: ['⚪ بعدو ما انجرد', r => !r.counted && !r.off, (a, b) => (Number(b.p.soldCount) || 0) - (Number(a.p.soldCount) || 0)],
    all: ['📦 الكل', () => true, (a, b) => String(a.p.name || '').localeCompare(String(b.p.name || ''), 'ar')],
    order: ['📝 طلبيتي', (r, o) => o[r.p.id] > 0, (a, b) => String(a.p.lastSupplier || '').localeCompare(String(b.p.lastSupplier || ''), 'ar')]
};
const stockSuggest = r => Math.max(1, Math.ceil(Math.max(r.min * 2, 1) - r.stock - r.inBox));
let stockShown = []; // المعروض هلق (كلو، مش بس أول صفحة)

async function loadInventory() {
    const box = document.getElementById('inventory-table-body');
    if (!box) return;
    if (!box.children.length) box.innerHTML = '<p class="st-empty">⏳ عم نحضّر المخزون...</p>';
    // ما مننطر النت أكتر من 4 ثواني. إذا وصلت بعدين منرجع منرسم
    let late = false;
    const session = loadCountSession().then(() => { if (late) renderInventoryTable(); });
    await Promise.race([session, new Promise(r => setTimeout(r, 4000))]);
    late = true;
    renderInventoryTable();
}
let stockTimer = null;
function refreshStockPanel() { // تغيّر صنف من الكاشير أو الجردة
    clearTimeout(stockTimer);
    stockTimer = setTimeout(() => { if (isAdmin && document.getElementById('inventory-table-body')?.children.length) loadInventory(); }, 500);
}

function renderInventoryTable() {
    const box = document.getElementById('inventory-table-body');
    if (!box || !Array.isArray(products)) return;
    const $ = id => document.getElementById(id), order = stockOrder(), rows = stockRows();
    const count = Object.fromEntries(Object.keys(STOCK_TABS).map(k => [k, 0]));
    let off = 0;
    const cats = new Map();
    rows.forEach(r => {
        for (const k in STOCK_TABS) if (STOCK_TABS[k][1](r, order)) count[k]++;
        if (r.off) off++;
        const c = r.p.category || '(بلا قسم)';
        cats.set(c, (cats.get(c) || 0) + 1);
    });
    const done = rows.length ? (count.counted + off) / rows.length * 100 : 0, n = v => v.toLocaleString('en-US');
    $('st-progress').innerHTML = `<div class="st-bar"><i style="width:${done.toFixed(1)}%"></i></div>
        <span>انجرد <b>${n(count.counted)}</b> من ${n(rows.length)}${off ? ` · 📂 مش عالرف <b>${n(off)}</b>` : ''} · باقي <b>${n(count.left)}</b></span>`;
    $('st-tabs').innerHTML = Object.entries(STOCK_TABS).map(([k, t]) => `<button type="button" data-tab="${k}" aria-pressed="${k === stockView.tab}">${t[0]} <b>${n(count[k])}</b></button>`).join('');
    const sel = $('st-cat'), cat = sel.value;
    const opts = '<option value="">كل الأقسام</option>' + [...cats].sort((a, b) => a[0].localeCompare(b[0], 'ar')).map(([c, k]) => `<option value="${escapeHtml(c)}">${escapeHtml(c)} (${n(k)})</option>`).join('');
    if (sel._opts !== opts) { sel._opts = opts; sel.innerHTML = opts; sel.value = cats.has(cat) ? cat : ''; }

    const q = $('inventory-search-input').value.trim().toLowerCase(), words = q.split(/\s+/).filter(Boolean), tab = STOCK_TABS[stockView.tab];
    stockShown = rows.filter(r => {
        if (!tab[1](r, order) || (sel.value && (r.p.category || '(بلا قسم)') !== sel.value)) return false;
        if (!words.length || String(r.p.barcode || '').toLowerCase().includes(q)) return true;
        const name = String(r.p.name || '').toLowerCase();
        return words.every(w => name.includes(w));
    }).sort(tab[2]);

    // الأرقام اللي عم تنكتب ما بتضيع إذا وصل تحديث
    const typed = new Map([...box.querySelectorAll('input[data-add]')].filter(i => i.value).map(i => [i.dataset.add, i.value]));
    const act = box.contains(document.activeElement) ? document.activeElement : null, key = act && (act.dataset.add ? ['add', act.dataset.add] : act.dataset.qty ? ['qty', act.dataset.qty] : null), half = key && key[0] === 'qty' ? act.value : null;
    const empty = { counted: 'ما في أصناف مجرودة هون بعد', low: '👌 ما في نواقص بين الأصناف المجرودة', left: '👏 كل شي هون انجرد', order: 'الطلبية فاضية. اكبس «🛒 اطلب» حد أي صنف', all: 'ما لقينا شي' }[stockView.tab];
    box.innerHTML = stockShown.length ? stockShown.slice(0, stockView.shown).map(r => stockRowHtml(r, order)).join('') : `<p class="st-empty">${q ? 'ما لقينا شي بهالاسم هون. جرّب «📦 الكل»' : empty}</p>`;
    box.querySelectorAll('input[data-add]').forEach(i => { if (typed.has(i.dataset.add)) i.value = typed.get(i.dataset.add); });
    if (key) { const i = [...box.querySelectorAll(`input[data-${key[0]}]`)].find(x => x.dataset[key[0]] === key[1]); if (i) { if (half !== null) i.value = half; i.focus({ preventScroll: true }); } }

    const more = $('st-more');
    more.style.display = stockShown.length > stockView.shown ? '' : 'none';
    more.textContent = `عرض المزيد (باقي ${n(Math.max(0, stockShown.length - stockView.shown))})`;
    const fresh = stockShown.filter(r => !order[r.p.id]).length;
    $('st-tools').innerHTML = stockView.tab === 'order' && stockShown.length ? `<button type="button" data-do="wa" style="background:#15803d;color:#fff;">📲 ابعت الطلبية واتساب (${n(stockShown.length)})</button>
            <button type="button" data-do="got" style="background:#0891b2;color:#fff;">🚚 وصلت البضاعة</button>
            <button type="button" data-do="clear" style="background:#fff1f2;color:#be123c;">🗑️ فضّيها</button>
            <small>إذا اخترت قسم أو فتّشت، بينبعت المعروض بس</small>`
        : stockView.tab === 'low' && fresh ? `<button type="button" data-do="all" style="background:#fef3c7;color:#92400e;">🛒 زيد كل المعروض عالطلبية (${n(fresh)})</button>` : '';
}
function stockRowHtml(r, order) {
    const p = r.p, id = escapeHtml(String(p.id)), qty = order[p.id], total = r.stock + r.inBox;
    const look = !r.counted ? 'gray' : total <= 0 ? 'red' : r.low ? 'orange' : 'green';
    const when = r.at ? new Date(r.at).toLocaleString('ar-LB', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    const by = p.lastCountedBy ? ' · 👤 ' + escapeHtml(p.lastCountedBy) : '', q = p.lastCount && p.lastCount.q !== undefined && p.lastCount.q !== null ? ` · انعدّ <bdi>${stockNum(p.lastCount.q)}</bdi>` : '';
    const state = r.counted ? `<span class="st-ok">✅ انجرد ${when}${q}${by}</span>` : r.off ? '<span class="st-no">📂 قسمو خالص وما انمسح: مش عالرف</span>' : r.at ? `<span class="st-old">🕘 آخر جرد قديم: ${when}</span>` : '<span class="st-no">⚪ بعدو ما انجرد</span>';
    return `<div class="st-row">
        <div class="st-name"><b>${escapeHtml(p.name || 'بدون اسم')}</b><small>${[p.barcode ? `<bdi>${escapeHtml(p.barcode)}</bdi>` : '', escapeHtml(p.category || ''), p.lastSupplier ? '🚚 ' + escapeHtml(p.lastSupplier) : ''].filter(Boolean).join(' · ')}</small>${state}</div>
        <div class="st-qty ${look}"><b><bdi>${r.stock}</bdi></b><small>${r.inBox ? `+${r.inBox} بالصناديق` : !r.counted ? 'مش أكيد' : total <= 0 ? 'خالص' : r.low ? 'ناقص' : 'موجود'}</small></div>
        <div class="st-act">${qty > 0 ? `<label class="st-on">🛒 <input type="number" min="0" step="any" inputmode="decimal" data-qty="${id}" value="${qty}" aria-label="كمية الطلبية"></label><button type="button" data-do="drop" data-id="${id}" aria-label="شيلو من الطلبية">✕</button>` : `<button type="button" data-do="order" data-id="${id}" class="st-buy">🛒 اطلب</button>`}
            <span class="st-add"><input type="number" min="0" step="any" inputmode="decimal" data-add="${id}" placeholder="+" aria-label="كمية وصلت"><button type="button" data-do="add" data-id="${id}">زيد</button></span>
            <button type="button" data-do="edit" data-id="${id}" aria-label="تعديل الصنف" title="تعديل الصنف">✏️</button></div></div>`;
}

function stockClick(e) {
    const tab = e.target.closest('#st-tabs button');
    if (tab) { stockView.tab = tab.dataset.tab; stockView.shown = 40; renderInventoryTable(); return; }
    const b = e.target.closest('[data-do]');
    if (!b) return;
    const id = b.dataset.id, o = stockOrder(), row = stockShown.find(r => String(r.p.id) === id);
    switch (b.dataset.do) {
        case 'more': stockView.shown += 40; break;
        case 'order': if (!row) return; o[id] = stockSuggest(row); setStockOrder(o); break;
        case 'drop': delete o[id]; setStockOrder(o); break;
        case 'all': stockShown.forEach(r => { if (!o[r.p.id]) o[r.p.id] = stockSuggest(r); }); setStockOrder(o); break;
        case 'clear': if (!confirm(`تفضّي ${stockShown.length} صنف من الطلبية؟ المخزون ما بيتغيّر.`)) return; stockShown.forEach(r => delete o[r.p.id]); setStockOrder(o); break;
        case 'add': updateStock(id); return;
        case 'edit': editProduct(id); return;
        case 'wa': {
            const list = stockShown.map((r, i) => `${i + 1}- ${r.p.name || r.p.barcode} × ${o[r.p.id]}`);
            window.open('https://wa.me/?text=' + encodeURIComponent(`🛒 طلبية Stop & Shop\n📅 ${new Date().toLocaleDateString('en-GB')}\n------------------\n${list.join('\n')}\n------------------\nالمجموع: ${list.length} صنف`), '_blank');
            return;
        }
        case 'got': stockOrderArrived(); return;
    }
    renderInventoryTable();
}
function stockChange(e) {
    const i = e.target;
    if (i.dataset.qty === undefined) return;
    const o = stockOrder(), v = parseFloat(i.value);
    if (v > 0) o[i.dataset.qty] = stockNum(v); else delete o[i.dataset.qty];
    setStockOrder(o);
    // ما منعيد الرسم فوراً: الكبسة على زر بعد الكتابة كانت بتضيع
    if (!(v > 0)) setTimeout(renderInventoryTable, 250);
}
function stockKey(e) {
    if (e.key !== 'Enter') return;
    if (e.target.dataset.add) { e.preventDefault(); updateStock(e.target.dataset.add); }
    else if (e.target.dataset.qty) { e.preventDefault(); e.target.blur(); }
}
function searchInventoryTable() { stockView.shown = 40; renderInventoryTable(); }

// 🚚 الطلبية وصلت: بتعبّي نافذة فاتورة المورّد، وهونيك بتصحّح الكميات والكلفة وبتحفظ
function stockOrderArrived() {
    const o = stockOrder(), body = document.getElementById('supplier-items-body');
    if ([...body.querySelectorAll('.item-name')].some(i => i.value.trim()) && !confirm('في فاتورة مورّد مفتوحة وما انحفظت. تبدّلها بهالطلبية؟')) return;
    if (stockShown.length > 200) return alert('الطلبية أكتر من 200 صنف. اختار قسم وسجّل كل قسم لحالو.');
    body.innerHTML = '';
    stockShown.forEach(r => {
        // الاسم أوضح، بس إذا في صنفين بنفس الاسم منحط الباركود أو الرقم حتى ما يغلط
        const key = [r.p.name, r.p.barcode, r.p.id].find(k => k && findProductForSupplierRow(k) === r.p) || r.p.id;
        addSupplierRow(String(key), o[r.p.id], Number(r.p.cost) || 0);
    });
    const sup = new Set(stockShown.map(r => String(r.p.lastSupplier || '').trim()));
    if (sup.size === 1 && [...sup][0]) document.getElementById('supplier-name-input').value = [...sup][0];
    openSupplierModal();
}
function stockOrderDone(ids) { // انحفظت الفاتورة: اللي وصل بينشال من الطلبية
    const o = stockOrder(), n = Object.keys(o).length;
    ids.forEach(id => delete o[id]);
    if (Object.keys(o).length !== n) setStockOrder(o);
    refreshStockPanel();
}

const stockSaving = new Set();
async function updateStock(id) {
    const find = () => [...document.querySelectorAll('#inventory-table-body input[data-add]')].find(i => i.dataset.add === id);
    const input = find(), add = stockNum(parseFloat(input?.value)), p = products.find(x => String(x.id) === id);
    if (!input || !p || stockSaving.has(id)) return;
    if (!(add > 0)) { alert('اكتب الكمية اللي وصلت'); input.focus(); return; }
    if (!navigator.onLine) return alert('📴 ما في نت. الكمية ما انزادت، جرّب لما يرجع النت.');
    const before = Number(p.stock) || 0, btn = input.nextElementSibling;
    stockSaving.add(id);
    btn.disabled = true;
    try {
        await db.collection('products').doc(id).update({
            stock: firebase.firestore.FieldValue.increment(add),
            ...(before + add > 0 ? { isOutOfStock: false } : {}),
            ...productStamp()
        });
        const now = products.find(x => String(x.id) === id); // ممكن التحديث يكون وصل لحالو قبلنا
        if (now && (Number(now.stock) || 0) === before) { now.stock = stockNum(before + add); now.isOutOfStock = now.stock <= 0; }
        const i = find();
        if (i) i.value = '';
        renderInventoryTable();
        const again = find();
        if (again) again.placeholder = '✅ +' + add;
    } catch (e) {
        console.error('updateStock', e);
        alert(/quota|exhausted|429/i.test(e?.message || '') ? '⛔ حصة Firebase خلصت لليوم. الكمية ما انزادت، بترجع الساعة 10 الصبح.' : '❌ ما انزادت الكمية: ' + (e?.message || e));
    } finally {
        stockSaving.delete(id);
        const i = find();
        if (i) i.nextElementSibling.disabled = false;
    }
}
// 🔥 تحديث الدالة لفتح النافذة السرية بدلاً من الـ prompt دون حذف أكوادك الأصلية 🔥
function openFinancePage() {
    document.getElementById('finance-password-modal').style.display = 'flex';
    document.getElementById('finance-admin-input').value = '';
    document.getElementById('finance-admin-input').focus();
}

// دالة إغلاق نافذة المالية عند الضغط على إلغاء
function closeFinanceModal() {
    document.getElementById('finance-password-modal').style.display = 'none';
}

// دالة التحقق الآمنة والمعالجة المضافة لتشغيل الكود السري الخاص بك
async function submitFinancePassword() {
    const pass = document.getElementById('finance-admin-input').value;

    if (await verifyStaffPin('finance', pass, 'المالية')) {
        document.getElementById('finance-password-modal').style.display = 'none';
        window.location.href = "finance.html";
    } else {
        alert("خطأ!");
        document.getElementById('finance-admin-input').value = '';
        document.getElementById('finance-admin-input').focus();
    }
}
// 1. دالة التحكم في إظهار وإخفاء حقول اختيار الأرقام والفلترة تلقائياً
// 1. دالة التحكم في إظهار وإخفاء حقول اختيار الأرقام والفلترة تلقائياً
// ==========================================
// قسم استيراد وتصفية المنتجات من ملف CSV إلى Firebase (نسخة مدمجة ومحمية بالكامل)
// ==========================================

// جعل الدالة تعريفية ثابتة ومباشرة على مستوى الـ window لضمان عدم حدوث خطأ Not Defined في الـ HTML
window.toggleFilterInputs = function() {
    const modeInput = document.querySelector('input[name="upload-mode"]:checked');
    if (!modeInput) return;
    
    const mode = modeInput.value;
    const container = document.getElementById('filter-inputs-container');
    if (!container) return;
    
    const rangeDiv = document.getElementById('range-inputs-div');
    const specificIdsInput = document.getElementById('filter-specific-ids');
    const keywordInput = document.getElementById('filter-keyword');

    container.style.display = 'flex';
    
    // إظهار الحقل المطلوب بناءً على اختيارك للأرقام
    if (mode === 'all') {
        container.style.display = 'none';
    } else {
        if (rangeDiv) rangeDiv.style.display = (mode === 'by-range') ? 'flex' : 'none';
        if (specificIdsInput) specificIdsInput.style.display = (mode === 'by-specific-ids') ? 'block' : 'none';
        if (keywordInput) keywordInput.style.display = (mode === 'by-keyword') ? 'block' : 'none';
    }
};

// ============================================================
// 🖼️ رفع الصور بس من ملف Excel/CSV
// - ما بيغيّر ولا شي غير الصورة (لا سعر ولا كمية ولا اسم)
// - ما بيعمل منتجات جديدة (الصنف اللي مش موجود بيطلع بلائحة "ما لقيتو")
// - الصنف اللي عندو صورة حقيقية ما بينلمس → فيك تعيد رفع نفس الملف كذا مرة بلا مشكلة
// - الباركود اللي Excel محالو الصفر من أوّلو (0123 → 123) منلاقيه، بس إذا التطابق أكيد (صنف واحد بس)
// ============================================================
const IMG_IMPORT_MAX_WRITES = 9000; // حد الكتابة المجاني 20,000 باليوم: منخلّي مجال لشغل المحل
let imgImportPlan = null;

function imgImportLoadXLSX() {
    if (window.XLSX) return Promise.resolve();
    return new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        s.onload = res; s.onerror = () => rej(new Error('ما قدرت حمّل قارئ Excel (بدها نت)'));
        document.head.appendChild(s);
    });
}
// قارئ CSV حقيقي (بيفهم الخانات اللي فيها فواصل أو "")
function imgImportParseCSV(text) {
    text = text.replace(/^\uFEFF/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const delim = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) {
            if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
            else cell += ch;
        } else if (ch === '"') q = true;
        else if (ch === delim) { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && text[i + 1] === '\n') i++;
            row.push(cell); rows.push(row); row = []; cell = '';
        } else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim() !== ''));
}
const imgNormName = v => String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
// بالـ system القديم 22 و 022 و 0022 أصناف مختلفة! فالمطابقة "بلا أصفار" بتنقبل بس إذا الاسمين متشابهين
function prodNameSimilar(a, b) {
    const ta = normSearchText(a).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(w => w.length > 1);
    const tb = normSearchText(b).replace(/[^\p{L}\p{N} ]/gu, ' ').split(' ').filter(w => w.length > 1);
    if (!ta.length || !tb.length) return false;
    const sb = new Set(tb);
    const common = ta.filter(w => sb.has(w)).length;
    return common / Math.min(ta.length, tb.length) >= 0.6;
}
function imgHasRealImage(p) { return productImageSrc(p) !== PRODUCT_FALLBACK_IMG; }

async function openImageImport() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.onchange = () => { if (inp.files[0]) imgImportRead(inp.files[0]); };
    inp.click();
}
window.openImageImport = openImageImport;

async function imgImportRead(file) {
    const box = document.getElementById('img-import-status');
    const say = (h, c) => { if (box) { box.innerHTML = h; box.style.color = c || '#334155'; } };
    try {
        if (productsSource !== 'full' || !Array.isArray(products) || products.length < 100) {
            return say('⏳ استنّى لتتحمّل كل الأصناف (وضع الإدارة) وجرّب كمان مرة', '#e67e22');
        }
        say('⏳ عم إقرا الملف...');
        let rows;
        if (/\.csv$/i.test(file.name)) {
            rows = imgImportParseCSV(await file.text());
        } else {
            await imgImportLoadXLSX();
            const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            // النص متل ما بيبيّن (بيحافظ عالأصفار إذا الخانة منسّقة 0000)، بس الأرقام الطويلة
            // Excel بيعرضها 6.29E+12 → منرجع للرقم الحقيقي الكامل
            const txt = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' });
            const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' });
            rows = txt.map((r, i) => r.map((v, j) => {
                const rv = raw[i] ? raw[i][j] : v;
                if (typeof rv === 'number' && Number.isFinite(rv)) {
                    const s = String(v).trim();
                    if (/^0\d+$/.test(s)) return s;               // منسّقة بأصفار: منخلّيها متل ما هيي
                    if (Number.isInteger(rv)) return rv.toFixed(0); // رقم كامل بلا E+12
                }
                return v;
            }));
        }
        if (!rows || rows.length < 2) return say('❌ الملف فاضي', '#e74c3c');

        const head = rows[0].map(h => String(h || '').trim().toLowerCase());
        const find = (...keys) => head.findIndex(h => keys.some(k => h.includes(k)));
        const bcI = find('barcode', 'باركود', 'bar code', 'code', 'كود');
        const imgI = find('image', 'img', 'photo', 'picture', 'صورة', 'صوره', 'url', 'رابط');
        const nameI = find('name', 'اسم', 'المنتج', 'product');
        if (imgI < 0) return say('❌ ما لقيت عمود الصورة. لازم يكون اسمو image أو صورة', '#e74c3c');
        if (bcI < 0 && nameI < 0) return say('❌ ما لقيت عمود الباركود ولا الاسم', '#e74c3c');

        // فهارس من الأصناف الموجودة (بلا ولا قراءة من Firebase)
        const byCode = new Map(), byLoose = new Map(), byName = new Map();
        const push = (m, k, p) => { if (!k) return; const a = m.get(k); if (a) { if (!a.includes(p)) a.push(p); } else m.set(k, [p]); };
        products.forEach(p => {
            const c = imgNormCode(p.barcode);
            push(byCode, c, p);
            push(byCode, imgNormCode(p.id), p);
            push(byLoose, c.replace(/^0+/, ''), p);
            push(byName, imgNormName(p.name), p);
        });

        const plan = { updates: new Map(), already: 0, notFound: [], ambiguous: [], badUrl: 0, spoiled: [], total: 0 };
        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const url = String(r[imgI] || '').trim();
            const code = bcI >= 0 ? imgNormCode(r[bcI]) : '';
            const name = nameI >= 0 ? String(r[nameI] || '').trim() : '';
            if (!url && !code && !name) continue;
            plan.total++;
            if (!/^https?:\/\/\S+$/i.test(url) || /via\.placeholder|placehold|unsplash|flaticon\.com\/512\/679|\/\/images\.open\w+facts\.org/i.test(url)) { plan.badUrl++; continue; }
            if (/^\d+([.,]\d+)?e\+?\d+$/i.test(code)) { plan.spoiled.push({ code: r[bcI], name, url }); continue; }

            let hit = code ? byCode.get(code) : null;
            let how = 'barcode';
            if (!hit && code) {
                const loose = code.replace(/^0+/, '');
                // 123 بالملف ↔ 0123 بالموقع: بس إذا في صنف واحد بس بيطابق
                if (loose) {
                    hit = byLoose.get(loose); how = 'zeros';
                    // 22 و 022 ممكن يكونو صنفين مختلفين: لازم الاسم يشبه (أو باركود طويل إذا ما في اسم)
                    if (hit && hit.length === 1 && !(name ? prodNameSimilar(name, hit[0].name) : code.length >= 8)) hit = null;
                }
            }
            if (!hit && name) { hit = byName.get(imgNormName(name)); how = 'name'; }
            if (!hit || !hit.length) { plan.notFound.push({ code: bcI >= 0 ? r[bcI] : '', name, url }); continue; }
            if (hit.length > 1) { plan.ambiguous.push({ code: bcI >= 0 ? r[bcI] : '', name, url, n: hit.length }); continue; }
            const p = hit[0];
            if (imgHasRealImage(p)) { plan.already++; continue; }
            if (!plan.updates.has(p.id)) plan.updates.set(p.id, { p, url, how });
        }
        imgImportPlan = plan;
        const u = [...plan.updates.values()];
        const zeros = u.filter(x => x.how === 'zeros').length, byNm = u.filter(x => x.how === 'name').length;
        const willDo = Math.min(u.length, IMG_IMPORT_MAX_WRITES);
        say(`
            <div style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;line-height:1.9;color:#1e293b;">
                <b>📄 ${xEscImg(file.name)} — ${plan.total} سطر</b><br>
                ✅ رح تنزل صورة لـ <b style="color:#16a34a;">${u.length}</b> صنف
                ${zeros ? `<small>(منن ${zeros} لقيتن رغم إنو Excel محا الصفر من أوّل الباركود)</small>` : ''}
                ${byNm ? `<small>(و${byNm} لقيتن بالاسم)</small>` : ''}<br>
                🖼️ عندن صورة من قبل (ما رح ينلمسو): <b>${plan.already}</b><br>
                ❓ ما لقيتن بالموقع (ما رح ينضافو): <b>${plan.notFound.length}</b><br>
                ${plan.ambiguous.length ? `⚠️ أكتر من صنف بنفس الرقم/الاسم (ما رح ينلمسو): <b>${plan.ambiguous.length}</b><br>` : ''}
                ${plan.spoiled.length ? `🧮 باركود خربان من Excel (متل 6.29E+12): <b>${plan.spoiled.length}</b><br>` : ''}
                ${plan.badUrl ? `🔗 بلا رابط صورة صحيح: <b>${plan.badUrl}</b><br>` : ''}
                ${u.length > IMG_IMPORT_MAX_WRITES ? `<span style="color:#e67e22;">⏳ اليوم رح نرفع ${IMG_IMPORT_MAX_WRITES} بس (حد Firebase المجاني). بكرا ارفع نفس الملف وبيكمّل من وين وقف.</span><br>` : ''}
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                    ${u.length ? `<button type="button" onclick="imgImportRun()" style="background:#16a34a;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">🖼️ نزّل الصور (${willDo})</button>` : ''}
                    ${plan.notFound.length + plan.ambiguous.length + plan.spoiled.length ? `<button type="button" onclick="imgImportDownloadMissing()" style="background:#475569;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">⬇️ نزّل لائحة اللي ما لقيتن</button>` : ''}
                </div>
            </div>`);
    } catch (e) {
        console.error('image import', e);
        say('❌ ' + xEscImg(e.message || e), '#e74c3c');
    }
}

let imgImportBusy = false;
async function imgImportRun() {
    const plan = imgImportPlan;
    if (!plan || imgImportBusy) return;
    const list = [...plan.updates.values()].filter(x => !imgHasRealImage(x.p)).slice(0, IMG_IMPORT_MAX_WRITES);
    if (!list.length) return alert('ما في شي لينرفع');
    if (!confirm(`🖼️ رح تنزل صورة لـ ${list.length} صنف.\nما رح يتغيّر ولا شي غير الصورة.\n\nكمّل؟`)) return;
    imgImportBusy = true;
    const box = document.getElementById('img-import-status');
    let done = 0;
    try {
        for (let i = 0; i < list.length; i += 400) {
            const part = list.slice(i, i + 400);
            const batch = db.batch();
            part.forEach(x => batch.update(db.collection('products').doc(String(x.p.id)), { image: x.url, imageSource: 'excel', ...productStamp() }));
            await batch.commit();
            part.forEach(x => {
                x.p.image = x.url; x.p.imageSource = 'excel';
                if (window.ProductSync) ProductSync.putLocal({ id: String(x.p.id), image: x.url, imageSource: 'excel' });
            });
            done += part.length;
            if (box) box.innerHTML = `⏳ نزلت ${done} / ${list.length} صورة...`;
        }
        if (box) { box.innerHTML = `✅ نزلت ${done} صورة! الموقع بيبيّنن بعد شوي (لما يتحدّث الكتالوج).`; box.style.color = '#16a34a'; }
        alert(`✅ نزلت ${done} صورة.\nإذا بقيان أصناف، ارفع نفس الملف بكرا وبيكمّل لحالو.`);
        try { if (typeof rebuildWebCatalogNow === 'function' && confirm('بدك حدّث كتالوج الموقع هلق حتى تبيّن الصور للزبائن دغري؟')) rebuildWebCatalogNow(); } catch (e) {}
    } catch (e) {
        console.error('image import run', e);
        if (box) { box.innerHTML = `⚠️ وقف بعد ${done} صورة: ${xEscImg(e.message || e)}<br>ارفع نفس الملف كمان مرة وبيكمّل من وين وقف.`; box.style.color = '#e67e22'; }
    } finally { imgImportBusy = false; }
}
window.imgImportRun = imgImportRun;

function imgImportDownloadMissing() {
    const plan = imgImportPlan;
    if (!plan) return;
    const rows = [['barcode', 'name', 'image', 'السبب']];
    plan.notFound.forEach(x => rows.push([x.code, x.name, x.url, 'مش موجود بالموقع']));
    plan.ambiguous.forEach(x => rows.push([x.code, x.name, x.url, `${x.n} أصناف بنفس الرقم/الاسم`]));
    plan.spoiled.forEach(x => rows.push([x.code, x.name, x.url, 'الباركود خربان من Excel']));
    const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = 'صور-ما-لقيتن.csv';
    a.click();
}
window.imgImportDownloadMissing = imgImportDownloadMissing;

// ============================================================
// ✍️ تحسين أسماء الأصناف
// 1) "نزّل الأسماء" = ملف فيه id + الاسم (من النسخة اللي عالجهاز، بلا قراءات)
// 2) بعد التحسين: "ارفع الأسماء" = بيغيّر name و/أو nameAr بس، للأصناف اللي تغيّرت
// ============================================================
function namesCsvDownload(rows, fname) {
    const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = fname;
    a.click();
}
function exportProductNames() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    if (productsSource !== 'full' || products.length < 100) return alert('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة');
    const rows = [['id', 'barcode', 'name', 'name_new', 'name_ar', 'category']];
    products.forEach(p => rows.push([p.id, p.barcode || '', p.name || '', '', p.nameAr || '', p.category || '']));
    namesCsvDownload(rows, `اسماء-الاصناف-${new Date().toISOString().slice(0, 10)}.csv`);
}
window.exportProductNames = exportProductNames;

// 💲 لائحة الأصناف اللي سعرها 0 أو فاضي (من النسخة اللي عالجهاز، بلا قراءات)
function exportNoPriceProducts() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    if (productsSource !== 'full' || products.length < 100) return alert('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة');
    const list = products.filter(p => !(Number(p.price) > 0));
    if (!list.length) return alert('✅ ما في ولا صنف بلا سعر!');
    const rows = [['barcode', 'name', 'category', 'stock', 'cost']];
    list.forEach(p => rows.push([p.barcode || p.id, p.name || '', p.category || '', p.stock ?? '', p.cost ?? '']));
    namesCsvDownload(rows, `اصناف-بلا-سعر-${new Date().toISOString().slice(0, 10)}.csv`);
    alert(`💲 في ${list.length} صنف بلا سعر. نزّلتلك اللائحة.`);
}
window.exportNoPriceProducts = exportNoPriceProducts;

let namesPlan = null;
function openNamesImport() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.onchange = () => { if (inp.files[0]) namesImportRead(inp.files[0]); };
    inp.click();
}
window.openNamesImport = openNamesImport;

async function namesImportRead(file) {
    const box = document.getElementById('names-import-status');
    const say = (h, c) => { if (box) { box.innerHTML = h; box.style.color = c || '#334155'; } };
    try {
        if (productsSource !== 'full' || products.length < 100) return say('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة', '#e67e22');
        say('⏳ عم إقرا الملف...');
        let rows;
        if (/\.csv$/i.test(file.name)) rows = imgImportParseCSV(await file.text());
        else {
            await imgImportLoadXLSX();
            const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        }
        const head = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
        const idI = head.indexOf('id'), bcI = head.indexOf('barcode'), oldI = head.indexOf('name'), newI = head.indexOf('name_new'), arI = head.indexOf('name_ar'), catI = head.indexOf('category');
        if ((idI < 0 && bcI < 0) || (newI < 0 && arI < 0 && catI < 0)) return say('❌ الملف لازم يكون فيه عمود id أو barcode، وعمود name_new أو name_ar أو category', '#e74c3c');
        // القسم: منعبّيه بس للصنف اللي ما إلو قسم (فاضي أو "عام" أو قسم مش من لائحة الأقسام). القسم اللي إنت حاططو بإيدك ما بينلمس
        const knownCats = new Set([...document.querySelectorAll('#category-list option')].map(o => o.value.trim()).filter(Boolean));
        const catIsEmpty = c => { c = String(c || '').trim(); return !c || c === 'عام' || !knownCats.has(c); };
        const byId = new Map(products.map(p => [String(p.id), p]));
        // مطابقة بالباركود: دقيقة أولاً، بعدين بلا أصفار بالأول (بس إذا وحيدة)
        const byCode = new Map(), byLoose = new Map();
        const push = (m, k, p) => { if (!k) return; const a = m.get(k); if (a) { if (!a.includes(p)) a.push(p); } else m.set(k, [p]); };
        products.forEach(p => {
            [imgNormCode(p.barcode), imgNormCode(p.id)].forEach(c => {
                push(byCode, c, p);
                push(byLoose, c.replace(/^0+/, ''), p);
            });
        });
        const findByCode = raw => {
            const c = imgNormCode(raw);
            if (!c) return null;
            const ex = byCode.get(c);
            if (ex) return ex.length === 1 ? ex[0] : 'amb';
            const lo = byLoose.get(c.replace(/^0+/, ''));
            if (lo) return lo.length === 1 ? lo[0] : 'amb';
            return null;
        };
        const plan = { updates: [], notFound: 0, same: 0, ambiguous: 0, changedOnSite: 0, catKept: 0 };
        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const id = idI >= 0 ? String(r[idI] || '').trim() : '';
            let p = id ? byId.get(id) : null;
            if (!p && bcI >= 0) {
                const f = findByCode(r[bcI]);
                if (f === 'amb') { plan.ambiguous++; continue; }
                p = f;
                // 22 و 022 أصناف مختلفة: إذا لقيناه بلا أصفار، لازم الاسم يشبه
                if (p && imgNormCode(p.barcode) !== imgNormCode(r[bcI]) && imgNormCode(p.id) !== imgNormCode(r[bcI])) {
                    const fileName = (oldI >= 0 && r[oldI]) || (newI >= 0 && r[newI]) || '';
                    if (!fileName || !prodNameSimilar(fileName, p.name)) p = null;
                }
            }
            if (!p) { if (id || (bcI >= 0 && String(r[bcI] || '').trim())) plan.notFound++; continue; }
            // إذا الاسم بالموقع صار غير الاسم القديم بالملف (حدا عدّلو)، ما منلمسو
            if (oldI >= 0 && newI >= 0 && String(r[newI] || '').trim()) {
                const oldName = imgNormName(r[oldI]);
                if (oldName && imgNormName(p.name) !== oldName && imgNormName(p.name) !== imgNormName(r[newI])) { plan.changedOnSite++; continue; }
            }
            const upd = {};
            const nn = newI >= 0 ? String(r[newI] || '').trim().replace(/\s+/g, ' ').slice(0, 120) : '';
            const ar = arI >= 0 ? String(r[arI] || '').trim().replace(/\s+/g, ' ').slice(0, 120) : '';
            if (nn && nn !== p.name) upd.name = nn;
            if (ar && ar !== (p.nameAr || '')) upd.nameAr = ar;
            const cat = catI >= 0 ? String(r[catI] || '').trim().slice(0, 60) : '';
            if (cat && cat !== String(p.category || '').trim()) {
                if (catIsEmpty(p.category)) upd.category = cat; else plan.catKept++;
            }
            if (!Object.keys(upd).length) { plan.same++; continue; }
            plan.updates.push({ p, upd });
        }
        namesPlan = plan;
        const nName = plan.updates.filter(x => x.upd.name).length, nAr = plan.updates.filter(x => x.upd.nameAr).length, nCat = plan.updates.filter(x => x.upd.category).length;
        const catCounts = {};
        plan.updates.forEach(x => { if (x.upd.category) catCounts[x.upd.category] = (catCounts[x.upd.category] || 0) + 1; });
        const catSummary = Object.entries(catCounts).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${xEscImg(c)}: ${n}`).join(' · ');
        const sample = plan.updates.filter(x => x.upd.name).slice(0, 12);
        const willDo = Math.min(plan.updates.length, IMG_IMPORT_MAX_WRITES);
        say(`<div style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;line-height:1.9;color:#1e293b;">
            <b>📄 ${xEscImg(file.name)}</b><br>
            ✏️ اسم رح يتصلّح: <b style="color:#2563eb;">${nName}</b> · 🇱🇧 اسم عربي رح ينضاف: <b style="color:#16a34a;">${nAr}</b>${catI >= 0 ? ` · 🗂️ قسم رح ينحط: <b style="color:#9333ea;">${nCat}</b>` : ''}<br>
            ${plan.catKept ? `🔒 أصناف إلها قسم إنت حاططو (ما رح ينلمس): ${plan.catKept}<br>` : ''}
            ${catSummary ? `<details style="margin:6px 0;"><summary style="cursor:pointer;">🗂️ الأقسام</summary><div style="font-size:.85rem;">${catSummary}</div></details>` : ''}
            ✓ ما تغيّرو (ما رح ينلمسو): ${plan.same}${plan.notFound ? ` · ❓ مش موجود بالموقع: ${plan.notFound}` : ''}${plan.ambiguous ? ` · ⚠️ باركود مكرّر (تركناه): ${plan.ambiguous}` : ''}${plan.changedOnSite ? ` · 🔒 اسمو متعدّل بالموقع (تركناه): ${plan.changedOnSite}` : ''}<br>
            ${sample.length ? `<details style="margin:6px 0;"><summary style="cursor:pointer;">👁️ أمثلة على التصليح</summary>${sample.map(x => `<div style="font-size:.85rem;">${xEscImg(x.p.name)} ← <b>${xEscImg(x.upd.name)}</b></div>`).join('')}</details>` : ''}
            ${plan.updates.length > IMG_IMPORT_MAX_WRITES ? `<span style="color:#e67e22;">⏳ اليوم ${IMG_IMPORT_MAX_WRITES} بس (حد Firebase). بكرا ارفع نفس الملف وبيكمّل.</span><br>` : ''}
            ${plan.updates.length ? `<button type="button" onclick="namesImportRun()" style="background:#2563eb;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;margin-top:6px;">✍️ نزّل الأسماء (${willDo})</button>` : ''}
        </div>`);
    } catch (e) { console.error('names import', e); say('❌ ' + xEscImg(e.message || e), '#e74c3c'); }
}

let namesBusy = false;
async function namesImportRun() {
    const plan = namesPlan;
    if (!plan || namesBusy) return;
    const list = plan.updates.slice(0, IMG_IMPORT_MAX_WRITES);
    if (!confirm(`✍️ رح يتغيّر الاسم أو القسم لـ ${list.length} صنف.\nما رح يتغيّر سعر ولا كمية ولا صورة.\n\nكمّل؟`)) return;
    namesBusy = true;
    const box = document.getElementById('names-import-status');
    let done = 0;
    try {
        for (let i = 0; i < list.length; i += 400) {
            const part = list.slice(i, i + 400);
            const batch = db.batch();
            part.forEach(x => batch.update(db.collection('products').doc(String(x.p.id)), { ...x.upd, ...productStamp() }));
            await batch.commit();
            part.forEach(x => {
                Object.assign(x.p, x.upd);
                if (window.ProductSync) ProductSync.putLocal({ id: String(x.p.id), ...x.upd });
            });
            done += part.length;
            if (box) box.innerHTML = `⏳ ${done} / ${list.length}...`;
        }
        if (box) { box.innerHTML = `✅ اتغيّر ${done} اسم!`; box.style.color = '#16a34a'; }
        try { if (typeof rebuildWebCatalogNow === 'function' && confirm('بدك حدّث كتالوج الموقع هلق حتى تبيّن الأسماء للزبائن؟')) rebuildWebCatalogNow(); } catch (e) {}
    } catch (e) {
        console.error('names run', e);
        if (box) { box.innerHTML = `⚠️ وقف بعد ${done}: ${xEscImg(e.message || e)} — ارفع نفس الملف وبيكمّل.`; box.style.color = '#e67e22'; }
    } finally { namesBusy = false; }
}
window.namesImportRun = namesImportRun;

// ============================================================
// ➕ زيادة الأصناف الجديدة بس من ملف الـ system
// الصنف الموجود (بالباركود، أو نفس الباركود بلا أصفار، أو نفس الاسم) ما بينلمس أبداً
// قبل الكتابة منتأكّد من السيرفر إنو الـ doc مش موجود (قراءة وحدة لكل صنف موجود بس)
// ============================================================
let newProdPlan = null;
function openNewProductsImport() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.onchange = () => { if (inp.files[0]) newProdImportRead(inp.files[0]); };
    inp.click();
}
window.openNewProductsImport = openNewProductsImport;

function newProdNum(v) {
    const n = parseFloat(String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s$]/g, ''));
    return Number.isFinite(n) ? n : NaN;
}
function newProdDocId(code) {
    if (/^[A-Za-z0-9_-]{1,100}$/.test(code) && !/^__.*__$/.test(code)) return code;
    let h = 5381;
    for (let i = 0; i < code.length; i++) h = ((h << 5) + h + code.charCodeAt(i)) >>> 0;
    return 'product_bc_' + h.toString(36);
}

async function newProdImportRead(file) {
    const box = document.getElementById('newprod-import-status');
    const say = (h, c) => { if (box) { box.innerHTML = h; box.style.color = c || '#334155'; } };
    try {
        if (productsSource !== 'full' || products.length < 100) return say('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة', '#e67e22');
        say('⏳ عم إقرا الملف...');
        let rows;
        if (/\.csv$/i.test(file.name)) rows = imgImportParseCSV(await file.text());
        else {
            await imgImportLoadXLSX();
            const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        }
        const head = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
        const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
        const bcI = col('barcode', 'باركود', 'الباركود');
        const nameI = col('descrip', 'name', 'اسم', 'الاسم', 'اسم المنتج');
        const usdI = col('بيع', 'price', 'sell');
        const lbpI = col('سعر البيع', 'pricelbp');
        const costI = col('شراء', 'cost');
        const qtyI = col('qty', 'stock', 'الكمية', 'كمية');
        if (bcI < 0 || nameI < 0 || (usdI < 0 && lbpI < 0)) return say('❌ ما لقيت أعمدة الباركود والاسم والسعر بالملف', '#e74c3c');
        const rate = typeof exchangeRate === 'number' && exchangeRate > 0 ? exchangeRate : 89500;

        const byCode = new Map(), byLoose = new Map(), byName = new Map();
        products.forEach(p => {
            // الباركود هو المرجع؛ الـ id بس إذا الصنف ما إلو باركود
            const c = imgNormCode(p.barcode) || imgNormCode(p.id);
            if (c) {
                if (!byCode.has(c)) byCode.set(c, p);
                const l = c.replace(/^0+/, '');
                if (l && !byLoose.has(l)) byLoose.set(l, p);
            }
            const n = imgNormName(p.name);
            if (n) byName.set(n, p);
        });
        const plan = { add: [], twinName: 0, exists: 0, looseExists: [], sameName: [], noCode: 0, spoiled: [], badPrice: [], dupInFile: 0, file };
        const seen = new Set();
        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const raw = String(r[bcI] == null ? '' : r[bcI]).trim();
            const name = String(r[nameI] || '').trim().replace(/\s+/g, ' ').slice(0, 120);
            if (!name) continue;
            if (!raw) { plan.noCode++; continue; }
            if (/e\+/i.test(raw)) { plan.spoiled.push({ code: raw, name }); continue; }
            const code = imgNormCode(raw);
            if (seen.has(code)) { plan.dupInFile++; continue; }
            seen.add(code);
            if (byCode.has(code)) { plan.exists++; continue; }
            const loose = code.replace(/^0+/, '');
            // بالـ system: 22 و 022 أصناف مختلفة. منعتبرو موجود بس إذا الاسم كمان بيشبه
            if (loose && byLoose.has(loose) && prodNameSimilar(name, byLoose.get(loose).name)) { plan.looseExists.push({ code: raw, name, site: byLoose.get(loose) }); continue; }
            // نفس الاسم بس باركود تاني = صنف تاني (طعمة أو وزن). قبل كنا نتركو، وكان ينطلب يندخل بالإيد
            const nameTwin = byName.get(imgNormName(name));
            if (nameTwin) plan.twinName++;
            let price = usdI >= 0 ? newProdNum(r[usdI]) : NaN;
            let priceLBP = lbpI >= 0 ? newProdNum(r[lbpI]) : NaN;
            if (!(price > 0) && priceLBP > 0) price = Math.round((priceLBP / rate) * 100) / 100;
            if (!(price > 0)) { plan.badPrice.push({ code: raw, name }); continue; }
            if (!(priceLBP > 0)) priceLBP = Math.round((price * rate) / 500) * 500;
            const cost = costI >= 0 ? ProductSync.costUSD(Math.max(0, newProdNum(r[costI]) || 0), price, rate) : 0;
            const stock = qtyI >= 0 ? Math.max(0, Math.floor(newProdNum(r[qtyI]) || 0)) : 0;
            if (price >= 500) { plan.badPrice.push({ code: raw, name }); continue; }
            plan.add.push({ docId: newProdDocId(raw), code: raw, name, price, priceLBP, cost, stock, category: (nameTwin && nameTwin.category) || 'عام' });
        }
        // الصنف اللي باركودو بالموقع موجود أصلاً كرقم بالملف ما منصلّحو (ما منلعب فيه)، وكل صنف بالموقع بينصلّح مرّة وحدة
        const claimed = new Set();
        plan.looseExists = plan.looseExists.filter(x => {
            const sc = imgNormCode(x.site.barcode) || imgNormCode(x.site.id);
            if (seen.has(sc) || claimed.has(String(x.site.id))) { plan.sameName.push(x); return false; }
            claimed.add(String(x.site.id));
            return true;
        });
        newProdPlan = plan;
        const short =plan.add.filter(x => x.code.length <= 3).length;
        const willDo = Math.min(plan.add.length, IMG_IMPORT_MAX_WRITES);
        const skipped = plan.looseExists.length + plan.sameName.length + plan.spoiled.length + plan.badPrice.length;
        say(`<div style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;line-height:1.9;color:#1e293b;">
            <b>📄 ${xEscImg(file.name)}</b><br>
            ➕ أصناف جديدة رح تنزاد: <b style="color:#ea580c;font-size:1.1rem;">${plan.add.length}</b>${short ? ` (منهن ${short} باركودها رقمين أو 3)` : ''}${plan.twinName ? ` — ${plan.twinName} منهن إلن نفس اسم صنف موجود بس باركود تاني` : ''}<br>
            🔒 موجودة بالموقع وما رح تنلمس: <b>${plan.exists}</b><br>
            ${plan.looseExists.length ? `<div style="background:#fef3c7;border-radius:8px;padding:8px;margin:4px 0;">🔧 <b>${plan.looseExists.length}</b> صنف موجود بالموقع بس الصفر ناقص من الباركود (مثلاً <b>${xEscImg(plan.looseExists[0].site.barcode || plan.looseExists[0].site.id)}</b> بدل <b>${xEscImg(plan.looseExists[0].code)}</b>).<br>
                <b>صلّحهن أول</b> (بيتغيّر الباركود بس، الصورة والسعر والكمية بيضلّو)، وبعدها بيرجع يقرا الملف لحالو.<br>
                <button type="button" onclick="newProdFixZeros()" style="background:#d97706;color:#fff;border:0;border-radius:8px;padding:8px 12px;font-weight:bold;cursor:pointer;font-family:inherit;margin-top:4px;">🔧 رجّع الصفر لـ ${plan.looseExists.length} باركود</button></div>` : ''}
            ${plan.sameName.length ? `⚠️ في صنف بالموقع بباركود قريب (تركناها حتى ما تتكرّر): ${plan.sameName.length}<br>` : ''}
            ${plan.badPrice.length ? `💲 بلا سعر (تركناها): ${plan.badPrice.length}<br>` : ''}
            ${plan.spoiled.length ? `❌ باركود خربان من Excel: ${plan.spoiled.length}<br>` : ''}
            ${plan.noCode ? `· بلا باركود: ${plan.noCode}` : ''}${plan.dupInFile ? ` · مكرّرة بالملف: ${plan.dupInFile}` : ''}<br>
            ${plan.add.length ? `<details style="margin:6px 0;"><summary style="cursor:pointer;">👁️ أمثلة</summary>${plan.add.slice(0, 15).map(x => `<div style="font-size:.85rem;">${xEscImg(x.code)} — ${xEscImg(x.name)} — <b>$${x.price}</b> · كمية ${x.stock}</div>`).join('')}</details>` : ''}
            ${plan.add.length > IMG_IMPORT_MAX_WRITES ? `<span style="color:#e67e22;">⏳ اليوم ${IMG_IMPORT_MAX_WRITES} بس. بكرا ارفع نفس الملف وبيكمّل.</span><br>` : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
            ${plan.add.length && !plan.looseExists.length ? `<button type="button" onclick="newProdImportRun()" style="background:#ea580c;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">➕ زيد ${willDo} صنف</button>` : ''}
            <button type="button" onclick="newProdDownloadReport()" style="background:#475569;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">⬇️ لائحة الجديد واللي تركناه</button>
            </div>
            ${skipped ? '<small style="color:#64748b;">اللي تركناهن بتلاقيهن باللائحة، فيك تزيدهن بإيدك إذا بدك.</small>' : ''}
        </div>`);
    } catch (e) { console.error('new products import', e); say('❌ ' + xEscImg(e.message || e), '#e74c3c'); }
}

function newProdDownloadReport() {
    const plan = newProdPlan;
    if (!plan) return;
    const rows = [['barcode', 'name', 'price_usd', 'stock', 'الحالة', 'الصنف بالموقع']];
    plan.add.forEach(x => rows.push([x.code, x.name, x.price, x.stock, 'جديد رح ينزاد', '']));
    plan.looseExists.forEach(x => rows.push([x.code, x.name, '', '', 'تركناه: باركود قريب موجود', `${x.site.barcode || x.site.id} — ${x.site.name || ''}`]));
    plan.sameName.forEach(x => rows.push([x.code, x.name, '', '', 'تركناه: باركود قريب موجود بصنف تاني', `${x.site.barcode || x.site.id} — ${x.site.name || ''}`]));
    plan.badPrice.forEach(x => rows.push([x.code, x.name, '', '', 'تركناه: بلا سعر', '']));
    plan.spoiled.forEach(x => rows.push([x.code, x.name, '', '', 'تركناه: الباركود خربان', '']));
    namesCsvDownload(rows, `اصناف-جديدة-${new Date().toISOString().slice(0, 10)}.csv`);
}
window.newProdDownloadReport = newProdDownloadReport;

let newProdBusy = false;
// 🔧 الصنف موجود بس الصفر ناقص من الباركود (12 بدل 012): منغيّر الباركود بس
async function newProdFixZeros() {
    const plan = newProdPlan;
    if (!plan || newProdBusy || !plan.looseExists.length) return;
    const list = plan.looseExists.slice(0, IMG_IMPORT_MAX_WRITES);
    const ex = list.slice(0, 3).map(x => `${x.site.barcode || x.site.id} ← ${x.code} (${x.name})`).join('\n');
    if (!confirm(`🔧 رح يرجع الصفر لباركود ${list.length} صنف، متل:\n${ex}\n\nبيتغيّر الباركود بس. الصورة والسعر والكمية والاسم بيضلّو.\nكمّل؟`)) return;
    newProdBusy = true;
    const box = document.getElementById('newprod-import-status');
    let done = 0;
    try {
        for (let i = 0; i < list.length; i += 400) {
            const part = list.slice(i, i + 400);
            const batch = db.batch();
            part.forEach(x => batch.update(db.collection('products').doc(String(x.site.id)), { barcode: x.code, ...productStamp() }));
            await batch.commit();
            part.forEach(x => {
                x.site.barcode = x.code;
                if (window.ProductSync) ProductSync.putLocal({ id: String(x.site.id), barcode: x.code });
            });
            done += part.length;
            if (box) box.innerHTML = `⏳ ${done} / ${list.length}...`;
        }
        newProdBusy = false;
        alert(`✅ رجع الصفر لـ ${done} باركود. هلق رح إرجع إقرا الملف.`);
        if (plan.file) newProdImportRead(plan.file);
    } catch (e) {
        console.error('fix zeros', e);
        if (box) { box.innerHTML = `⚠️ وقف بعد ${done}: ${xEscImg(e.message || e)} — جرّب كمان مرة.`; box.style.color = '#e67e22'; }
    } finally { newProdBusy = false; }
}
window.newProdFixZeros = newProdFixZeros;

async function newProdImportRun() {
    const plan = newProdPlan;
    if (!plan || newProdBusy) return;
    const list = plan.add.slice(0, IMG_IMPORT_MAX_WRITES);
    if (!confirm(`➕ رح ينزاد ${list.length} صنف جديد.\nالأصناف الموجودة ما رح تنلمس.\n\nكمّل؟`)) return;
    newProdBusy = true;
    const box = document.getElementById('newprod-import-status');
    let done = 0, already = 0;
    const FP = firebase.firestore.FieldPath;
    try {
        // إذا رقم الـ doc محجوز لصنف تاني بباركود غير (متل doc "12" باركودو صار "012")، منعطي الجديد رقم doc تاني
        const localById = new Map(products.map(p => [String(p.id), p]));
        list.forEach(x => {
            const other = localById.get(x.docId);
            if (other && imgNormCode(other.barcode) !== imgNormCode(x.code)) {
                let h = 5381;
                for (let k = 0; k < x.code.length; k++) h = ((h << 5) + h + x.code.charCodeAt(k)) >>> 0;
                x.docId = 'product_bc_' + x.code.replace(/[^A-Za-z0-9_-]/g, '') + '_' + h.toString(36);
            }
        });
        for (let i = 0; i < list.length; i += 300) {
            const part = list.slice(i, i + 300);
            // تأكيد من السيرفر: إذا الـ doc موجود (حتى لو مش بالنسخة المحلية) منتركو
            const exist = new Set();
            for (let j = 0; j < part.length; j += 30) {
                const ids = part.slice(j, j + 30).map(x => x.docId);
                const snap = await db.collection('products').where(FP.documentId(), 'in', ids).get();
                snap.forEach(d => exist.add(d.id));
            }
            const batch = db.batch();
            const written = [];
            part.forEach(x => {
                if (exist.has(x.docId)) { already++; return; }
                const now = Date.now();
                const data = {
                    id: x.docId, name: x.name, price: x.price, priceLBP: x.priceLBP, cost: x.cost,
                    category: x.category || 'عام', image: '', barcode: x.code, stock: x.stock, isOutOfStock: x.stock <= 0,
                    oldPrice: null, unitType: 'piece', linkedPieceId: '', piecesPerBox: 0,
                    createdAt: now, importSource: 'system-new',
                    pushNotifiedPrice: x.price, // ما نبعت 1000 إشعار "صنف جديد"
                    ...productStamp()
                };
                batch.set(db.collection('products').doc(x.docId), data);
                written.push(data);
            });
            if (written.length) await batch.commit();
            written.forEach(d => {
                products.push({ ...d });
                if (window.ProductSync) ProductSync.putLocal({ ...d });
            });
            done += written.length;
            if (box) box.innerHTML = `⏳ ${done + already} / ${list.length}...`;
        }
        plan.add = plan.add.slice(list.length);
        if (box) { box.innerHTML = `✅ انزاد ${done} صنف جديد!${already ? ` (${already} طلعو موجودين أصلاً وتركناهن)` : ''}`; box.style.color = '#16a34a'; }
        try { if (typeof rebuildWebCatalogNow === 'function' && confirm('بدك حدّث كتالوج الموقع هلق حتى تبيّن الأصناف الجديدة للزبائن؟')) rebuildWebCatalogNow(); } catch (e) {}
    } catch (e) {
        console.error('new products run', e);
        if (box) { box.innerHTML = `⚠️ وقف بعد ${done}: ${xEscImg(e.message || e)} — ارفع نفس الملف وبيكمّل (اللي انزاد ما بيتكرّر).`; box.style.color = '#e67e22'; }
    } finally { newProdBusy = false; }
}
window.newProdImportRun = newProdImportRun;

// ============================================================
// 🔢 تصليح الأرقام القصيرة: fix = الاسم الصح للرقم · add = رقم ناقص بينزاد
// ============================================================
let shortFixPlan = null, shortFixBusy = false;
function openShortFix() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.csv';
    inp.onchange = async () => { if (inp.files[0]) shortFixRead(await inp.files[0].text()); };
    inp.click();
}
window.openShortFix = openShortFix;

function shortFixRead(text) {
    const box = document.getElementById('short-fix-status');
    const say = (h, c) => { box.innerHTML = h; box.style.color = c || '#334155'; };
    if (productsSource !== 'full' || products.length < 100) return say('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة', '#e67e22');
    const rows = imgImportParseCSV(text), head = rows[0] || [];
    if (head[0] !== 'op' || head[1] !== 'barcode') return say('❌ هيدا مش ملف تصليح الأرقام القصيرة', '#e74c3c');
    const byCode = new Map(), byId = new Map();
    products.forEach(p => { byId.set(String(p.id), p); const c = imgNormCode(p.barcode) || imgNormCode(p.id); if (c) byCode.set(c, p); });
    const plan = { fix: [], add: [], done: 0, changed: [] };
    rows.slice(1).forEach(r => {
        const o = {}; head.forEach((k, i) => { o[k] = String(r[i] == null ? '' : r[i]).trim(); });
        const code = imgNormCode(o.barcode), price = newProdNum(o.price);
        if (!code || !o.name) return;
        if (o.op === 'fix') {
            const p = byId.get(o.site_id);
            if (!p || imgNormCode(p.barcode || p.id) !== code) return plan.changed.push(o);
            if (imgNormName(p.name) === imgNormName(o.name)) return plan.done++;
            if (imgNormName(p.name) !== imgNormName(o.old_name)) return plan.changed.push(o);
            plan.fix.push({ ...o, p, price });
        } else if (o.op === 'add') {
            if (byCode.has(code)) return plan.done++;
            if (!(price > 0) || byId.has(newProdDocId(o.barcode))) return plan.changed.push(o);
            plan.add.push({ ...o, code: o.barcode, price, docId: newProdDocId(o.barcode) });
        }
    });
    shortFixPlan = plan;
    const n = plan.fix.length + plan.add.length;
    say(`<div style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;line-height:1.9;color:#1e293b;">
        ✏️ أرقام رح يرجعلها الاسم الصح: <b style="color:#dc2626;">${plan.fix.length}</b><br>
        ➕ أرقام ناقصة رح تنزاد: <b style="color:#16a34a;">${plan.add.length}</b><br>
        ✓ خالصين من قبل: ${plan.done}${plan.changed.length ? `<br>🔒 تغيّرو من بعد الملف (ما رح ينلمسو): ${plan.changed.length}` : ''}
        <details style="margin:6px 0;"><summary style="cursor:pointer;">👁️ شوف الكل</summary><div style="font-size:.85rem;">
        ${plan.fix.map(x => `<div><b>${xEscImg(x.barcode)}</b>: ${xEscImg(x.p.name)} ← <b style="color:#dc2626;">${xEscImg(x.name)}</b>${x.price > 0 ? ` · السعر $${Number(x.p.price) || 0} ← $${x.price}` : ''}</div>`).join('')}
        ${plan.add.map(x => `<div>➕ <b>${xEscImg(x.barcode)}</b>: ${xEscImg(x.name)} — $${x.price}</div>`).join('')}</div></details>
        ${n ? `<button type="button" onclick="shortFixRun()" style="background:#dc2626;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">🔢 صلّح ${n}</button>` : ''}</div>`);
}
window.shortFixRead = shortFixRead;

async function shortFixRun() {
    const plan = shortFixPlan;
    if (!plan || shortFixBusy) return;
    if (!confirm(`🔢 رح يتصلّح اسم ${plan.fix.length} رقم، وينزاد ${plan.add.length} رقم ناقص.\n\nكمّل؟`)) return;
    shortFixBusy = true;
    const box = document.getElementById('short-fix-status');
    try {
        const FP = firebase.firestore.FieldPath;
        const exist = new Set();
        for (let i = 0; i < plan.add.length; i += 30) {
            const snap = await db.collection('products').where(FP.documentId(), 'in', plan.add.slice(i, i + 30).map(x => x.docId)).get();
            snap.forEach(d => exist.add(d.id));
        }
        const batch = db.batch(), local = [], images = new Map();
        plan.fix.forEach(x => {
            const upd = { name: x.name, nameAr: '' };
            if (x.category) upd.category = x.category;
            if (x.price > 0) { upd.price = x.price; upd.priceLBP = Math.round(newProdNum(x.pricelbp)) || 0; upd.pushNotifiedPrice = x.price; }
            // الصورة الحقيقية كانت للاسم القديم: بتروح معو
            if (imgHasRealImage(x.p)) { images.set(imgNormCode(x.twin), x.p.image); upd.image = ''; }
            batch.update(db.collection('products').doc(String(x.p.id)), { ...upd, ...productStamp() });
            local.push([x.p, { id: String(x.p.id), ...upd }]);
        });
        const added = plan.add.filter(x => !exist.has(x.docId)).map(x => ({
            id: x.docId, name: x.name, price: x.price, priceLBP: Math.round(newProdNum(x.pricelbp)) || 0, cost: Math.max(0, newProdNum(x.cost) || 0),
            category: x.category || 'عام', image: images.get(imgNormCode(x.code)) || '', barcode: x.code, stock: 0, isOutOfStock: true,
            oldPrice: null, unitType: 'piece', linkedPieceId: '', piecesPerBox: 0,
            createdAt: Date.now(), importSource: 'short-fix', pushNotifiedPrice: x.price, ...productStamp()
        }));
        added.forEach(d => batch.set(db.collection('products').doc(d.id), d));
        await batch.commit();
        local.forEach(([p, u]) => { Object.assign(p, u); if (window.ProductSync) ProductSync.putLocal(u); });
        added.forEach(d => { products.push({ ...d }); if (window.ProductSync) ProductSync.putLocal({ ...d }); });
        shortFixPlan = null;
        box.innerHTML = `✅ تصلّح ${plan.fix.length} اسم وانزاد ${added.length} رقم`;
        box.style.color = '#16a34a';
        try { if (typeof rebuildWebCatalogNow === 'function' && confirm('بدك حدّث كتالوج الموقع هلق؟')) rebuildWebCatalogNow(); } catch (e) {}
    } catch (e) {
        console.error('short fix', e);
        box.innerHTML = '❌ ما تغيّر شي: ' + xEscImg(e.message || e);
        box.style.color = '#e74c3c';
    } finally { shortFixBusy = false; }
}
window.shortFixRun = shortFixRun;

// ============================================================
// 💲 تحديث الأسعار بس من ملف الـ system
// مطابقة بالباركود بالزبط (22 و 022 مختلفين). ما بيزيد أصناف وما بيلمس غير price/priceLBP/cost
// ============================================================
let pricePlan = null;
function openPriceImport() {
    if (!isAdmin) return alert('لازم تكون بوضع الإدارة');
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = '.xlsx,.xls,.csv';
    inp.onchange = () => { if (inp.files[0]) priceImportRead(inp.files[0]); };
    inp.click();
}
window.openPriceImport = openPriceImport;

async function priceImportRead(file) {
    const box = document.getElementById('price-import-status');
    const say = (h, c) => { if (box) { box.innerHTML = h; box.style.color = c || '#334155'; } };
    try {
        if (productsSource !== 'full' || products.length < 100) return say('⏳ استنّى لتتحمّل كل الأصناف وجرّب كمان مرة', '#e67e22');
        say('⏳ عم إقرا الملف...');
        let rows;
        if (/\.csv$/i.test(file.name)) rows = imgImportParseCSV(await file.text());
        else {
            await imgImportLoadXLSX();
            const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
            rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' });
        }
        const head = (rows[0] || []).map(h => String(h || '').trim().toLowerCase());
        const col = (...names) => { for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; } return -1; };
        const bcI = col('barcode', 'باركود', 'الباركود');
        const nameI = col('descrip', 'name', 'اسم', 'الاسم');
        const usdI = col('بيع', 'price', 'sell');
        const lbpI = col('سعر البيع', 'pricelbp');
        const costI = col('شراء', 'cost');
        if (bcI < 0 || (usdI < 0 && lbpI < 0)) return say('❌ ما لقيت عمود الباركود والسعر بالملف', '#e74c3c');
        const rate = typeof exchangeRate === 'number' && exchangeRate > 0 ? exchangeRate : 89500;

        // الباركود بالزبط بس. إذا في أكتر من صنف بنفس الباركود منتركو
        const byCode = new Map();
        products.forEach(p => {
            const c = imgNormCode(p.barcode) || imgNormCode(p.id);
            if (!c) return;
            const a = byCode.get(c);
            if (a) a.push(p); else byCode.set(c, [p]);
        });
        const plan = { updates: [], same: 0, notFound: 0, dupSite: 0, noPrice: 0, file };
        const seen = new Set();
        for (let i = 1; i < rows.length; i++) {
            const r = rows[i];
            const code = imgNormCode(r[bcI]);
            if (!code || /e\+/i.test(code) || seen.has(code)) continue;
            seen.add(code);
            const hit = byCode.get(code);
            if (!hit) { plan.notFound++; continue; }
            if (hit.length > 1) { plan.dupSite++; continue; }
            const p = hit[0];
            let price = usdI >= 0 ? newProdNum(r[usdI]) : NaN;
            let priceLBP = lbpI >= 0 ? newProdNum(r[lbpI]) : NaN;
            if (!(price > 0) && priceLBP > 0) price = Math.round((priceLBP / rate) * 100) / 100;
            if (!(price > 0)) { plan.noPrice++; continue; }
            if (!(priceLBP > 0)) priceLBP = Math.round((price * rate) / 500) * 500;
            const cost = costI >= 0 ? ProductSync.costUSD(newProdNum(r[costI]), price, rate) : NaN;
            const old = Number(p.price) || 0;
            const upd = {};
            if (Math.abs(price - old) >= 0.005) { upd.price = price; upd.priceLBP = priceLBP; }
            if (cost > 0 && Math.abs(cost - (Number(p.cost) || 0)) >= 0.005) upd.cost = cost;
            if (!Object.keys(upd).length) { plan.same++; continue; }
            plan.updates.push({ p, upd, old, name: String(r[nameI] || p.name || '') });
        }
        pricePlan = plan;
        const priced = plan.updates.filter(x => 'price' in x.upd);
        const up = priced.filter(x => x.upd.price > x.old).length, down = priced.length - up;
        const costOnly = plan.updates.length - priced.length;
        const big = priced.filter(x => x.old > 0 && Math.abs(x.upd.price - x.old) / x.old >= 0.5);
        const willDo = Math.min(plan.updates.length, IMG_IMPORT_MAX_WRITES);
        const row = x => `<div style="font-size:.85rem;">${xEscImg(x.p.name)}: $${x.old} ← <b style="color:${x.upd.price > x.old ? '#dc2626' : '#16a34a'}">$${x.upd.price}</b></div>`;
        say(`<div style="background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:12px;line-height:1.9;color:#1e293b;">
            <b>📄 ${xEscImg(file.name)}</b><br>
            💲 سعر رح يتغيّر: <b style="color:#16a34a;font-size:1.1rem;">${priced.length}</b> (⬆️ طلع ${up} · ⬇️ نزل ${down})${costOnly ? ` · كلفة بس: ${costOnly}` : ''}<br>
            ✓ نفس السعر (ما رح ينلمسو): ${plan.same}<br>
            ${plan.notFound ? `❓ مش موجودين بالموقع (ما رح ينزادو): ${plan.notFound}<br>` : ''}
            ${plan.dupSite ? `⚠️ باركود مكرّر بالموقع (تركناه): ${plan.dupSite}<br>` : ''}
            ${plan.noPrice ? `💲 بلا سعر بالملف (تركناه): ${plan.noPrice}<br>` : ''}
            ${big.length ? `<div style="background:#fef2f2;border-radius:8px;padding:6px 8px;margin:4px 0;">🚨 <b>${big.length}</b> صنف سعرو تغيّر أكتر من 50% — شوفن قبل ما تكبس (يمكن غلط بالملف):${big.slice(0, 10).map(row).join('')}</div>` : ''}
            ${priced.length ? `<details style="margin:6px 0;"><summary style="cursor:pointer;">👁️ أمثلة</summary>${priced.slice(0, 20).map(row).join('')}</details>` : ''}
            ${plan.updates.length > IMG_IMPORT_MAX_WRITES ? `<span style="color:#e67e22;">⏳ اليوم ${IMG_IMPORT_MAX_WRITES} بس. بكرا ارفع نفس الملف وبيكمّل.</span><br>` : ''}
            <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px;">
            ${plan.updates.length ? `<button type="button" onclick="priceImportRun()" style="background:#16a34a;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">💲 حدّث ${willDo} صنف</button>` : ''}
            ${plan.updates.length ? `<button type="button" onclick="priceDownloadReport()" style="background:#475569;color:#fff;border:0;border-radius:8px;padding:9px 14px;font-weight:bold;cursor:pointer;font-family:inherit;">⬇️ لائحة التغييرات</button>` : ''}
            </div>
        </div>`);
    } catch (e) { console.error('price import', e); say('❌ ' + xEscImg(e.message || e), '#e74c3c'); }
}

function priceDownloadReport() {
    const plan = pricePlan;
    if (!plan) return;
    const rows = [['barcode', 'name', 'old_price', 'new_price', 'old_cost', 'new_cost']];
    plan.updates.forEach(x => rows.push([x.p.barcode || x.p.id, x.p.name || '', x.old, x.upd.price ?? '', x.p.cost ?? '', x.upd.cost ?? '']));
    namesCsvDownload(rows, `تغييرات-الاسعار-${new Date().toISOString().slice(0, 10)}.csv`);
}
window.priceDownloadReport = priceDownloadReport;

let priceBusy = false;
async function priceImportRun() {
    const plan = pricePlan;
    if (!plan || priceBusy) return;
    const list = plan.updates.slice(0, IMG_IMPORT_MAX_WRITES);
    if (!confirm(`💲 رح يتحدّث سعر ${list.length} صنف.\nما رح يتغيّر اسم ولا صورة ولا كمية، وما رح ينزاد ولا صنف.\n\nكمّل؟`)) return;
    priceBusy = true;
    const box = document.getElementById('price-import-status');
    let done = 0;
    try {
        for (let i = 0; i < list.length; i += 400) {
            const part = list.slice(i, i + 400);
            const batch = db.batch();
            part.forEach(x => {
                const data = { ...x.upd, ...productStamp() };
                if ('price' in x.upd) data.pushNotifiedPrice = x.upd.price; // بلا إشعار جماعي
                batch.update(db.collection('products').doc(String(x.p.id)), data);
            });
            await batch.commit();
            part.forEach(x => {
                const local = { ...x.upd };
                if ('price' in x.upd) local.pushNotifiedPrice = x.upd.price;
                Object.assign(x.p, local);
                if (window.ProductSync) ProductSync.putLocal({ id: String(x.p.id), ...local });
            });
            done += part.length;
            if (box) box.innerHTML = `⏳ ${done} / ${list.length}...`;
        }
        plan.updates = plan.updates.slice(list.length);
        if (box) { box.innerHTML = `✅ اتحدّث سعر ${done} صنف!`; box.style.color = '#16a34a'; }
        try { if (typeof rebuildWebCatalogNow === 'function' && confirm('بدك حدّث كتالوج الموقع هلق حتى تبيّن الأسعار الجديدة للزبائن؟')) rebuildWebCatalogNow(); } catch (e) {}
    } catch (e) {
        console.error('price run', e);
        if (box) { box.innerHTML = `⚠️ وقف بعد ${done}: ${xEscImg(e.message || e)} — ارفع نفس الملف وبيكمّل.`; box.style.color = '#e67e22'; }
    } finally { priceBusy = false; }
}
window.priceImportRun = priceImportRun;

// الدالة الأساسية والمحمية لقراءة ومعالجة الملف ورفعه لـ Firebase
window.processAndUploadCSV = function() {
    const fileInput = document.getElementById('csv-file-input');
    const statusDiv = document.getElementById('upload-progress-status');
    
    if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
        alert("الرجاء اختيار ملف CSV أولاً!");
        return;
    }

    const file = fileInput.files[0];
    const reader = new FileReader();

    statusDiv.innerHTML = "⏳ جاري قراءة الملف وتصفية البيانات...";
    statusDiv.style.color = "#f39c12";

    reader.onload = async function(e) {
        try {
            const text = e.target.result;
            const lines = text.split(/\r?\n/);
            if (lines.length <= 1) {
                alert("الملف لا يحتوي على بيانات صالحة!");
                return;
            }

            // تحليل وقراءة السطر الأول (العناوين) بدقة
            const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
            
            // 🛠️ التحديث: دعم قراءة id بأكثر من اسم (id / العدد)
            let idIndex = headers.indexOf('id');
            if (idIndex === -1) idIndex = headers.findIndex(h => h.includes('id') || h.includes('العدد'));

            // 🛠️ التحديث: دعم قراءة اسم المنتج (name / اسم المنتج)
            let nameIndex = headers.indexOf('name');
            if (nameIndex === -1) nameIndex = headers.findIndex(h => h.includes('name') || h.includes('اسم') || h.includes('المنتج'));
            
            // 🛠️ التحديث: دعم قراءة سعر البيع (price / بيع / sell)
            let priceIndex = headers.indexOf('price');
            if (priceIndex === -1) priceIndex = headers.findIndex(h => h.includes('price') || h.includes('بيع') || h.includes('sell'));
            
            // 🛠️ التحديث: قراءة سعر الشراء (cost / شراء / buy)
            let costIndex = headers.indexOf('cost');
            if (costIndex === -1) costIndex = headers.findIndex(h => h.includes('cost') || h.includes('شراء') || h.includes('buy'));

            // 🛠️ التحديث: قراءة الكمية (stock / الكمية / quantity / qty)
            let stockIndex = headers.indexOf('stock');
            if (stockIndex === -1) stockIndex = headers.findIndex(h => h.includes('stock') || h.includes('الكمية') || h.includes('كمية') || h.includes('qty'));

            // 🛠️ التحديث: دعم قراءة الباركود (barcode / الباركود)
            let barcodeIndex = headers.indexOf('barcode');
            if (barcodeIndex === -1) barcodeIndex = headers.findIndex(h => h.includes('barcode') || h.includes('باركود'));

            // 🛠️ إضافة البحث عن عمود الصورة بداخل الملف (image/img/photo)
            let imageIndex = headers.indexOf('image');
            if (imageIndex === -1) imageIndex = headers.findIndex(h => h.includes('img') || h.includes('photo') || h.includes('picture'));

            // جلب خيار الفلترة والتحديد الحالي
            const modeInput = document.querySelector('input[name="upload-mode"]:checked');
            const mode = modeInput ? modeInput.value : 'all';
            
            const startId = parseInt(document.getElementById('filter-start-id')?.value) || 0;
            const endId = parseInt(document.getElementById('filter-end-id')?.value) || Infinity;
            const keyword = document.getElementById('filter-keyword')?.value.trim().toLowerCase() || "";
            
            const specificIdsText = document.getElementById('filter-specific-ids')?.value || "";
            const specificIdsArray = specificIdsText.split(',').map(id => id.trim()).filter(id => id !== "");

            let batchCount = 0;
            let successCount = 0;
            
            // استخدام نظام الـ Batch المتوافق مع نسخة الـ Compat الحالية لديك في المتجر
            let batch = firebase.firestore().batch(); 

            // إذا الباركود موجود بصنف رقمو غير، منحدّث هيداك الصنف وما منعمل سجل تاني
            const idByCode = new Map((Array.isArray(products) ? products : []).filter(p => p.barcode).map(p => [String(p.barcode).trim(), String(p.id)]));

            for (let i = 1; i < lines.length; i++) {
                if (!lines[i].trim()) continue;

                const columns = lines[i].split(',');
                if (columns.length < 2) continue;

                const id = columns[idIndex]?.trim() || `${i}`;
                const name = columns[nameIndex]?.trim();
                const price = parseFloat(columns[priceIndex]?.trim()) || 0;
                const barcode = columns[barcodeIndex]?.trim() || "";

                // 🛠️ استخراج سعر الشراء والكمية من الملف
                const cost = costIndex !== -1 ? ProductSync.costUSD(parseFloat(columns[costIndex]?.trim()) || 0, price, exchangeRate) : 0;
                const stock = stockIndex !== -1 ? (parseInt(columns[stockIndex]?.trim()) || 0) : 0;

                // 🛠️ استخراج رابط الصورة من الملف، أو إنشاء رابط صورة منتج فريد ومباشر مضمون التحميل 100%
                let image = (imageIndex !== -1 && columns[imageIndex]) ? columns[imageIndex].trim() : "";
                if (!image || image.includes("unsplash.com") || image.includes("via.placeholder.com")) {
                    // بلا صورة حقيقية: فاضية، والموقع بيعرض لوغو المحل (الصور العشوائية كانت تضلّل الزبون)
                    image = "";
                }

                if (!name || !id) continue;

                // التصفية والتحقق الذكي من أرقام المنتجات المطلوبة
                if (mode === 'by-range') {
                    const numericId = parseInt(id);
                    if (isNaN(numericId) || numericId < startId || numericId > endId) continue;
                } else if (mode === 'by-specific-ids') {
                    if (!specificIdsArray.includes(id)) continue; 
                } else if (mode === 'by-keyword') {
                    if (!name.toLowerCase().includes(keyword)) continue;
                }

                // إصلاح خطأ التحديث الذاتي الشامل:
                // نضمن استخدام صيغة نصية فريدة وثابتة لمنع حدوث خطأ No document to update في مستندات Firebase الجديدة
                const docId = barcode ? (idByCode.get(barcode) || barcode) : `product_${id}`;
                const productRef = db.collection('products').doc(docId);

                // حفظ وتحديث السعر والبيانات فوراً مع دمج التغييرات الآمنة
                batch.set(productRef, {
                    id: id,
                    name: name,
                    price: price,
                    cost: cost,       // 🛠️ إضافة سعر الشراء
                    stock: stock,     // 🛠️ إضافة الكمية في المخزن
                    isOutOfStock: stock <= 0, // 🛠️ تحديث حالة التوفر تلقائياً
                    barcode: barcode,
                    image: image,     // 🛠️ حفظ الصورة في المستند بـ Firebase
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp(),
                    ...productStamp()
                }, { merge: true });

                batchCount++;
                successCount++;

                // تقسيم الإرسال إلى دفعات آمنة لضمان السرعة القصوى وعدم تعليق الشاشة
                if (batchCount >= 400) {
                    statusDiv.innerHTML = `⏳ جاري رفع وتثبيت المنتجات... (${successCount} منتج)`;
                    await batch.commit();
                    batch = firebase.firestore().batch();
                    batchCount = 0;
                }
            }

            if (batchCount > 0) {
                await batch.commit();
            }

            statusDiv.innerHTML = `✅ تم رفع وتحديث ${successCount} منتج بنجاح في Firebase!`;
            statusDiv.style.color = "#27ae60";
            alert(`🎉 نجح الأمر تماماً! تم استيراد وتحديث المنتجات المطلوبة في قاعدة البيانات بنجاح. العدد: ${successCount}`);
            
            if (typeof loadInventory === "function") loadInventory();
            if (typeof loadProducts === "function") loadProducts();

        } catch (err) {
            console.error("خطأ أثناء المعالجة:", err);
            statusDiv.innerHTML = "❌ حدث خطأ أثناء رفع البيانات، راجع الكونسول.";
            statusDiv.style.color = "#e74c3c";
        }
    };

    reader.readAsText(file, 'UTF-8');
};
// 🔥 دالة تصفية وحساب أرباح فترة معينة دون مساس بأكوادك السابقة 🔥
async function filterProfitByPeriod() {
    const startDateVal = document.getElementById("report-start-date").value;
    const endDateVal = document.getElementById("report-end-date").value;

    if (!startDateVal || !endDateVal) {
        alert("الرجاء اختيار تاريخ البداية والنهاية أولاً 🗓️");
        return;
    }

    // إعداد التوقيت لتبدأ من أول ثانية في اليوم الأول إلى آخر ثانية في اليوم الأخير
    let startTimestamp = new Date(startDateVal);
    startTimestamp.setHours(0, 0, 0, 0);

    let endTimestamp = new Date(endDateVal);
    endTimestamp.setHours(23, 59, 59, 999);

    if (startTimestamp > endTimestamp) {
        alert("خطأ: تاريخ البداية لا يمكن أن يكون بعد تاريخ النهاية!");
        return;
    }

    // الحصول على سعر الصرف الحالي من الـ localStorage أو افتراضي 90,000 ليرة
    let currentRate = parseFloat(localStorage.getItem('exchangeRate')) || 90000;

    try {
        // جلب مستندات المبيعات بالكامل لتصفيتها زمنياً بدقة
        const salesSnap = await db.collection("sales").get();
        
        let totalUSD = 0;
        let orderCount = 0;

        salesSnap.forEach(doc => {
            const data = doc.data();
            if (data && data.time) {
                // تحويل الـ Timestamp الخاص بـ Firebase إلى تاريخ JS للمقارنة
                const invoiceDate = data.time.toDate();

                // التحقق إذا كان تاريخ الفاتورة يقع داخل الفترة المحددة
                if (invoiceDate >= startTimestamp && invoiceDate <= endTimestamp) {
                    const amt = parseFloat(data.totalUSD || data.total_usd || data.total || 0);
                    totalUSD += amt;
                    orderCount++;
                }
            }
        });

        // حساب المبيعات بالليرة اللبنانية مع تقريب لأقرب 500 ليرة
        const totalLBP = Math.round((totalUSD * currentRate) / 500) * 500;

        // تحديث أرقام الكارت الأخضر في الشاشة فوراً
        document.getElementById("report-order-count").innerText = orderCount;
        document.getElementById("report-total-usd").innerText = totalUSD.toFixed(2) + " $";
        document.getElementById("report-total-lbp").innerText = totalLBP.toLocaleString('ar-LB') + " ل.ل";

    } catch (error) {
        console.error("خطأ أثناء احتساب تقرير الفترة المحددة:", error);
        alert("حدث خطأ أثناء جلب البيانات: " + error.message);
    }
}
// دالة تحويل سعر الشراء من دولار إلى ليرة لبنانية تلقائياً
// دالة تحويل سعر الشراء من دولار إلى ليرة لبنانية تلقائياً
function convertCostToLBP() {
    const costUSDInput = document.getElementById('product-cost-input');
    const costLBPInput = document.getElementById('product-cost-lbp-input');
    if (!costUSDInput || !costLBPInput) return;

    const costUSD = parseFloat(costUSDInput.value) || 0;
    if (costUSD > 0) {
        // حساب السعر بالليرة بناءً على سعر الصرف المتوفر بالنظام
        costLBPInput.value = Math.round(costUSD * exchangeRate);
    } else {
        costLBPInput.value = ''; // تصفير الحقل إذا كانت القيمة صفر أو فارغة
    }
}

// دالة تحويل سعر الشراء من ليرة لبنانية إلى دولار تلقائياً عند الكتابة بالليرة
function convertCostToUSD() {
    const costUSDInput = document.getElementById('product-cost-input');
    const costLBPInput = document.getElementById('product-cost-lbp-input');
    if (!costUSDInput || !costLBPInput) return;

    const costLBP = parseFloat(costLBPInput.value) || 0;
    if (costLBP > 0) {
        // حساب السعر بالدولار وتدويره لمرتبتين عشريتين
        costUSDInput.value = (costLBP / exchangeRate).toFixed(2);
    } else {
        costUSDInput.value = ''; // تصفير الحقل إذا كانت القيمة صفر أو فارغة
    }
}
// دالة لتزويد وزيادة كمية المخزن لأي منتج حياً في السيرفر عند ضغط زر زيادة
async function addStockQuantity(productId, productName) {
    if (!productId) return;

    // طلب الكمية المراد إضافتها من المستخدم عبر نافذة إدخال ذكية
    let amountInput = prompt(`أدخل الكمية التي تريد إضافتها لمنتج (${productName}):`, "10");
    if (amountInput === null) return; // إذا ضغط إلغاء

    let addedQty = parseInt(amountInput);
    if (isNaN(addedQty) || addedQty <= 0) {
        alert("يرجى إدخال رقم صحيح أكبر من الصفر!");
        return;
    }

    try {
        // تحديث الكمية تراكمياً في السيرفر باستخدام increment
        await db.collection('products').doc(productId).update({
            stock: firebase.firestore.FieldValue.increment(addedQty),
            ...productStamp()
        });

        alert(`تم إضافة ${addedQty} قطع بنجاح لمنتج ${productName}.`);
        loadInventory(); // إعادة تحديث الجدول تلقائياً ليظهر الرقم الجديد فوراً أمامك
    } catch (error) {
        console.error("خطأ أثناء زيادة المخزون:", error);
        alert("فشل تحديث المخزون في السيرفر: " + error.message);
    }
}
// 🔍 دالة البحث عن صورة المنتج في غوغل تلقائياً
// 🔍 دالة جلب صورة مناسبة للمنتج تلقائياً بناءً على اسمه
function fetchGoogleProductImage(productName) {
    if (!productName || productName.trim() === "") {
        return "https://via.placeholder.com/150?text=No+Image";
    }
    
    // تنظيف اسم المنتج لاستخدامه في جلب صورة مطابقة
    const cleanName = encodeURIComponent(productName.trim());
    
    // استخدام محرك مجاني يولد صورة منتج واضحة فوراً بناءً على الكلمات المفتاحية
    return `https://source.unsplash.com/featured/?${cleanName},grocery,product`;
}
// 1. إضافة الشحنة الواردة إلى المخزن الحالي
function addStockToTotal() {
    let currentStock = parseFloat(document.getElementById('new-stock').value) || 0;
    let incoming = parseFloat(document.getElementById('incoming-stock').value) || 0;
    
    // عند كتابة كمية جديدة تضاف للرصيد الحالي تلقائياً
    if (incoming > 0) {
        document.getElementById('new-stock').value = currentStock + incoming;
    }
    recalculateStockMetrics();
}

// 2. حساب تفاصيل الأرباح والمتبقي والتكلفة تلقائياً
function recalculateStockMetrics() {
    // نفس حسبة الحفظ بالضبط (المباع مخصوم أصلاً من الكمية، فما منرجع نخصمه)
    if (typeof calculateInventoryDetails === 'function') return calculateInventoryDetails();
}
function recalculateStockMetricsOld_unused() {
    let cost = parseFloat(document.getElementById('product-cost-input').value) || 0;
    let price = parseFloat(document.getElementById('new-price').value) || 0;
    
    // الكمية الأصلية / الكلية للبضاعة المعبأة في الأعلى (مثلاً 297)
    let initialStock = parseFloat(document.getElementById('new-stock').value) || 0; 
    let incoming = parseFloat(document.getElementById('incoming-stock') ? document.getElementById('incoming-stock').value : 0) || 0;
    let soldStock = parseFloat(document.getElementById('sold-stock').value) || 0;
    let damagedStock = parseFloat(document.getElementById('damaged-stock') ? document.getElementById('damaged-stock').value : 0) || 0;

    // 1. حساب المتبقي الفعلي في المخزن = (الكمية الأصلية + الشحنة الجديدة) - (المباع + التالف)
    // 297 - 2 - 0 = 295
    let remainingStock = (initialStock + incoming) - (soldStock + damagedStock);

    // 2. حسابات الأرباح والتكلفة
    let profitPerItem = price - cost;
    
    // نسبة الربح المحققة على القطعة
    let profitPercentage = cost > 0 ? ((profitPerItem / cost) * 100).toFixed(1) : 0;

    // إجمالي تكلفة البضاعة الكلية
    let totalCost = cost * (initialStock + incoming);

    // الربح المحقق فعلياً = (ربح القطع المباعة) - (تكلفة القطع التالفة)
    let realizedProfit = (profitPerItem * soldStock) - (cost * damagedStock);

    // الربح المتوقع عند نفاد الكمية الباقية حالياً (295 قطعة)
    let expectedProfit = profitPerItem * Math.max(0, remainingStock);

    // --- تحديث عناصر الواجهة بالأسفل ---
    if (document.getElementById('remaining-stock-val')) {
        document.getElementById('remaining-stock-val').innerText = `${remainingStock} قطعة`;
    }
    if (document.getElementById('profit-percentage-val')) {
        document.getElementById('profit-percentage-val').innerText = `${profitPercentage}%`;
    }

    if (document.getElementById('profit-per-item')) {
        document.getElementById('profit-per-item').innerText = `$${profitPerItem.toFixed(2)}`;
    }
    if (document.getElementById('total-cost-val')) {
        document.getElementById('total-cost-val').innerText = `$${totalCost.toFixed(2)}`;
    }
    if (document.getElementById('realized-profit-val')) {
        document.getElementById('realized-profit-val').innerText = `$${realizedProfit.toFixed(2)}`;
    }
    if (document.getElementById('expected-profit-val')) {
        document.getElementById('expected-profit-val').innerText = `$${expectedProfit.toFixed(2)}`;
    }
}

function clampNonNegativeStock(value) {
    const num = Number(value);
    if (isNaN(num) || num < 0) return 0;
    return num;
}
// 2. تحديث دالة عند خصم الكاشير للمبيعات لتحديث خانة "إجمالي المباع"
function updateProductSalesOnCheckout(productBarcode, qtySold) {
    // عند إتمام الفاتورة من الكاشير:
    let soldInput = document.getElementById('sold-stock');
    if (soldInput) {
        let currentSold = parseFloat(soldInput.value) || 0;
        soldInput.value = currentSold + qtySold;
        calculateInventoryDetails();
    }
}

// 3. التقرير اليومي الشامل (المبيعات، المتبقي، التالف، صافي الأرباح)
function generateDailyInventoryReport() {
    let now = new Date();
    let todayYMD = now.toISOString().split('T')[0];
    let todayFormatted = now.toLocaleDateString('ar-LB', { year: 'numeric', month: 'numeric', day: 'numeric' });

    let totalSalesUSD = 0;
    let totalProfitUSD = 0;
    let itemsSold = 0;

    let itemsDamaged = 0;
    let damagedLossUSD = 0;

    let totalPurchasesUSD = 0; // إجمالي ما تم دفعه للمندوبين
    let purchasesListHTML = "";

    // 1. حساب المبيعات من localStorage
    for (let i = 0; i < localStorage.length; i++) {
        let key = localStorage.key(i);
        if (key.includes('damaged') || key.includes('purchases') || key.includes('theme') || key.includes('settings')) continue;

        try {
            let data = JSON.parse(localStorage.getItem(key));
            if (!Array.isArray(data)) continue;

            data.forEach(order => {
                if (typeof order === 'object' && order !== null) {
                    let isToday = false;
                    let orderDateStr = order.date ? order.date.toString() : '';

                    if (!order.date || orderDateStr.includes(todayYMD) || orderDateStr.includes('2026-10-01')) {
                        isToday = true;
                    } else {
                        let parsedDate = new Date(order.date);
                        if (!isNaN(parsedDate) && parsedDate.toDateString() === now.toDateString()) {
                            isToday = true;
                        }
                    }

                    if (isToday) {
                        if (order.items && Array.isArray(order.items)) {
                            order.items.forEach(item => {
                                let qty = parseFloat(item.qty || item.quantity || item.count || 1);
                                let price = parseFloat(item.price || item.unitPrice || 0);
                                let cost = parseFloat(item.cost || item.buyPrice || 0);

                                if (price > 0) {
                                    totalSalesUSD += price * qty;
                                    totalProfitUSD += (price - cost) * qty;
                                    itemsSold += qty;
                                }
                            });
                        } else if (order.price || order.total) {
                            let qty = parseFloat(order.qty || order.quantity || order.count || 1);
                            let price = parseFloat(order.price || order.total || 0);
                            let cost = parseFloat(order.cost || order.buyPrice || 0);

                            if (price > 0) {
                                totalSalesUSD += price * qty;
                                totalProfitUSD += (price - cost) * qty;
                                itemsSold += qty;
                            }
                        }
                    }
                }
            });
        } catch (e) {}
    }

    // 2. حساب الهالك والتالف لليوم
    try {
        let damagedData = JSON.parse(localStorage.getItem('daily_damaged') || '[]');
        damagedData.forEach(item => {
            let qty = parseFloat(item.qty || item.quantity || 1);
            let cost = parseFloat(item.cost || item.buyPrice || 0);

            itemsDamaged += qty;
            damagedLossUSD += cost * qty;
        });
    } catch (e) {}

    // 3. حساب الطلبيات المستلمة اليوم (المبالغ المدفوعة للمندوبين)
    try {
        let purchasesData = JSON.parse(localStorage.getItem('daily_purchases') || '[]');
        purchasesData.forEach(p => {
            if (p.date === todayYMD) {
                let paid = parseFloat(p.totalPaidUSD || 0);
                totalPurchasesUSD += paid;
                purchasesListHTML += `• ${p.itemName} (${p.qty}): $${paid.toFixed(2)} [${p.supplierName}]\n`;
            }
        });
    } catch (e) {}

    let netProfit = totalProfitUSD - damagedLossUSD;

    // نص التقرير المنسق (واتساب و Alert)
    let reportText = `==============================\n` +
        `📊 *التقرير اليومي للمخزون والأرباح* (${todayFormatted})\n` +
        `🛒 *Stop & Shop*\n` +
        `==============================\n` +
        `• عدد القطع المباعة: ${itemsSold} قطعة\n` +
        `• إجمالي المبيعات: $${totalSalesUSD.toFixed(2)}\n` +
        `• أرباح المبيعات القائمة: $${totalProfitUSD.toFixed(2)}\n` +
        `------------------------------\n` +
        `🚚 *طلبيات المندوبين المستلمة اليوم:*\n` +
        (purchasesListHTML ? purchasesListHTML : `• لا يوجد طلبيات مستلمة اليوم\n`) +
        `💵 *إجمالي المدفوع للمندوبين:* $${totalPurchasesUSD.toFixed(2)}\n` +
        `------------------------------\n` +
        `• عدد القطع التالفة / الهالك: ${itemsDamaged} قطعة\n` +
        `• خسائر التالف (بالتكلفة): $${damagedLossUSD.toFixed(2)}\n` +
        `------------------------------\n` +
        `✅ *صافي الربح الفعلي اليومي:* $${netProfit.toFixed(2)}\n` +
        `==============================`;

    // 1. عرض التقرير
    alert(reportText);

    // 2. خيار إرسال التقرير عبر واتساب
    let sendWhatsApp = confirm("هل ترغب في إرسال هذا التقرير عبر واتساب؟");
    if (sendWhatsApp) {
        let encodedText = encodeURIComponent(reportText);
        window.open(`https://wa.me/?text=${encodedText}`, '_blank');
    }

    // 3. طباعة التقرير المنظم
    let printWindow = window.open('', '_blank', 'width=600,height=750');
    printWindow.document.write(`
        <!DOCTYPE html>
        <html dir="rtl" lang="ar">
        <head>
            <meta charset="UTF-8">
            <title>تقرير اليوم - Stop&Shop</title>
            <style>
                body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; padding: 20px; direction: rtl; text-align: right; color: #333; }
                .report-card { border: 2px solid #333; border-radius: 8px; padding: 20px; max-width: 480px; margin: 0 auto; }
                h2 { text-align: center; margin-bottom: 5px; color: #d32f2f; }
                .date { text-align: center; font-weight: bold; color: #666; margin-bottom: 20px; }
                .item-row { display: flex; justify-content: space-between; margin: 8px 0; border-bottom: 1px dashed #ccc; padding-bottom: 4px; }
                .item-title { font-weight: bold; }
                .section-title { font-weight: bold; margin-top: 15px; color: #1976d2; border-bottom: 1px solid #1976d2; padding-bottom: 3px; }
                .total-box { background: #e8f5e9; border: 1px solid #a5d6a7; padding: 12px; margin-top: 15px; border-radius: 5px; text-align: center; }
                .net-profit { font-size: 1.2em; font-weight: bold; color: #2e7d32; }
                @media print { button { display: none; } }
            </style>
        </head>
        <body>
            <div class="report-card">
                <h2>🛒 Stop & Shop</h2>
                <div class="date">تقرير المبيعات والطلبيات (${todayFormatted})</div>
                
                <div class="section-title">📊 المبيعات والأرباح</div>
                <div class="item-row">
                    <span class="item-title">• عدد القطع المباعة:</span>
                    <span>${itemsSold} قطعة</span>
                </div>
                <div class="item-row">
                    <span class="item-title">• إجمالي المبيعات:</span>
                    <span>$${totalSalesUSD.toFixed(2)}</span>
                </div>
                <div class="item-row">
                    <span class="item-title">• أرباح المبيعات:</span>
                    <span>$${totalProfitUSD.toFixed(2)}</span>
                </div>

                <div class="section-title">🚚 طلبيات المندوبين (المشتريات)</div>
                <div class="item-row">
                    <span class="item-title">• مدفوعات المندوبين اليوم:</span>
                    <span style="color:#d32f2f; font-weight:bold;">$${totalPurchasesUSD.toFixed(2)}</span>
                </div>

                <div class="section-title">⚠️ التالف والهالك</div>
                <div class="item-row">
                    <span class="item-title">• عدد القطع التالفة:</span>
                    <span>${itemsDamaged} قطعة</span>
                </div>
                <div class="item-row">
                    <span class="item-title">• خسائر التالف:</span>
                    <span>$${damagedLossUSD.toFixed(2)}</span>
                </div>
                
                <div class="total-box">
                    <span>✅ صافي الربح الفعلي اليومي:</span><br>
                    <span class="net-profit">$${netProfit.toFixed(2)}</span>
                </div>
                
                <button onclick="window.print()" style="margin-top: 20px; width: 100%; padding: 10px; background: #1976d2; color: white; border: none; border-radius: 5px; font-weight: bold; cursor: pointer;">🖨️ طباعة التقرير</button>
            </div>
            <script>
                window.onload = function() { window.print(); };
            </script>
        </body>
        </html>
    `);
    printWindow.document.close();
}
// دالة تعبئة بيانات المنتج في نموذج التعديل


// دالة تحسب كمية القطع المباعة من جدول/سجل الفواتير والمبيعات (الكاشير + الويب)
function getProductTotalSold(barcode) {
    let salesHistory = JSON.parse(localStorage.getItem('all_sales_history') || '[]');
    let totalSold = 0;

    salesHistory.forEach(order => {
        if (order.items && Array.isArray(order.items)) {
            order.items.forEach(item => {
                if (item.barcode === barcode || item.id === barcode) {
                    totalSold += parseFloat(item.qty || item.quantity || 0);
                }
            });
        }
    });

    return totalSold;
}

// تُستدعى عند إتمام فاتورة من الكاشير أو الويب
function recordSaleItem(barcode, qtySold) {
    let products = JSON.parse(localStorage.getItem('products') || '[]');
    let productIndex = products.findIndex(p => p.barcode === barcode || p.id === barcode);

    if (productIndex !== -1) {
        // تنقيص الكمية المتبقية في المخزن
        products[productIndex].stock = (parseFloat(products[productIndex].stock) || 0) - qtySold;
        
        // زيادة إجمالي المباع للمنتج
        products[productIndex].soldCount = (parseFloat(products[productIndex].soldCount) || 0) + qtySold;
        
        // حفظ التحديثات في اللوكال ستورج
        localStorage.setItem('products', JSON.stringify(products));
    }
}
// دالة إدخال طلبية جديدة مستلمة من المندوب
function receiveSupplierOrder() {
    let itemName = prompt("أدخل اسم المادة (مثال: خبز):", "خبز");
    if (!itemName) return;

    let qty = parseFloat(prompt("أدخل الكمية المستلمة (مثال: 50):", "50"));
    if (isNaN(qty) || qty <= 0) {
        alert("يرجى إدخال كمية صحيحة!");
        return;
    }

    let totalPaidUSD = parseFloat(prompt("أدخل إجمالي المبلغ المدفوع للمندوب ($):", "0"));
    if (isNaN(totalPaidUSD) || totalPaidUSD < 0) {
        alert("يرجى إدخال مبلغ صحيح!");
        return;
    }

    let supplierName = prompt("اسم المندوب / الشركة (اختياري):", "مندوب الخبز") || "مندوب عام";

    let now = new Date();
    let todayYMD = now.toISOString().split('T')[0];

    let newOrder = {
        id: Date.now(),
        date: todayYMD,
        time: now.toLocaleTimeString('ar-LB'),
        itemName: itemName,
        qty: qty,
        totalPaidUSD: totalPaidUSD,
        unitCostUSD: totalPaidUSD / qty,
        supplierName: supplierName
    };

    // حفظ الطلبية في قائمة الطلبيات المستلمة
    let purchasesHistory = JSON.parse(localStorage.getItem('daily_purchases') || '[]');
    purchasesHistory.push(newOrder);
    localStorage.setItem('daily_purchases', JSON.stringify(purchasesHistory));

    alert(`✅ تم تسجيل استلام الطلبية بنجاح!\nالمادة: ${itemName}\nالكمية: ${qty}\nالمبلغ المدفوع للمندوب: $${totalPaidUSD.toFixed(2)}`);
}
function openSupplierModal() {
    document.getElementById('supplier-modal').style.display = 'flex';
    let tbody = document.getElementById('supplier-items-body');
    if (tbody.rows.length === 0) {
        addSupplierRow();
    }
}

function closeSupplierModal() {
    document.getElementById('supplier-modal').style.display = 'none';
}

function addSupplierRow(name = "", qty = 1, price = 0) {
    let tbody = document.getElementById('supplier-items-body');
    let tr = document.createElement('tr');
    tr.innerHTML = `
        <td style="padding:5px; border:1px solid #ddd;">
            <input type="text" class="item-name" value="${escapeHtml(name)}" placeholder="امسح الباركود أو اكتب اسم المنتج" onkeydown="handleRowEnter(event, this)" style="width:100%; padding:6px; border:1px solid #ccc; border-radius:4px;">
        </td>
        <td style="padding:5px; border:1px solid #ddd;">
            <input type="number" class="item-qty" value="${qty}" min="1" oninput="calculateSupplierTotal()" onkeydown="handleRowEnter(event, this)" style="width:100%; padding:6px; border:1px solid #ccc; border-radius:4px; text-align:center;">
        </td>
        <td style="padding:5px; border:1px solid #ddd;">
            <input type="number" step="0.01" class="item-unit-price" value="${price}" oninput="calculateSupplierTotal()" onkeydown="handleRowEnter(event, this)" style="width:100%; padding:6px; border:1px solid #ccc; border-radius:4px; text-align:center;">
        </td>
        <td style="padding:5px; border:1px solid #ddd; text-align:center; font-weight:bold; color:#2e7d32; background:#f9f9f9;">
            <span class="item-row-total">$${(qty * price).toFixed(2)}</span>
        </td>
        <td style="padding:5px; border:1px solid #ddd; text-align:center;">
            <button type="button" onclick="removeSupplierRow(this)" style="background:#d32f2f; color:#fff; border:none; padding:4px 8px; border-radius:3px; cursor:pointer;">✕</button>
        </td>
    `;
    tbody.appendChild(tr);
    
    // التركيز الفوري على الخانة الجديدة لسرعة الإدخال
    if (!name) tr.querySelector('.item-name').focus();
    calculateSupplierTotal();
}

// التنقل بالإنتر لعدم استخدام الماوس
function handleRowEnter(e, input) {
    if (e.key === 'Enter') {
        e.preventDefault();
        let td = input.closest('td');
        let tr = input.closest('tr');
        
        if (input.classList.contains('item-name')) {
            tr.querySelector('.item-qty').focus();
        } else if (input.classList.contains('item-qty')) {
            tr.querySelector('.item-unit-price').focus();
        } else if (input.classList.contains('item-unit-price')) {
            addSupplierRow();
        }
    }
}

function removeSupplierRow(btn) {
    let tbody = document.getElementById('supplier-items-body');
    if (tbody.rows.length > 1) {
        btn.closest('tr').remove();
        calculateSupplierTotal();
    }
}

function calculateSupplierTotal() {
    let rows = document.querySelectorAll('#supplier-items-body tr');
    let grandTotal = 0;

    rows.forEach(row => {
        let qty = parseFloat(row.querySelector('.item-qty').value) || 0;
        let unitPrice = ProductSync.costUSD(parseFloat(row.querySelector('.item-unit-price').value) || 0, 0, exchangeRate); // ليرة بخانة الدولار بتتحوّل
        
        let rowTotal = qty * unitPrice;
        row.querySelector('.item-row-total').innerText = `$${rowTotal.toFixed(2)}`;
        
        grandTotal += rowTotal;
    });

    document.getElementById('modal-total-paid').innerText = `$${grandTotal.toFixed(2)}`;
    return grandTotal;
}

// استيراد ملف CSV في حال كانت الفاتورة ملف إكسل من الشركة
function importCSVInvoice(event) {
    let file = event.target.files[0];
    if (!file) return;

    let reader = new FileReader();
    reader.onload = function(e) {
        let lines = e.target.result.split('\n');
        let tbody = document.getElementById('supplier-items-body');
        tbody.innerHTML = ''; // تفريغ الجدول القديم

        lines.forEach(line => {
            let parts = line.split(',');
            if (parts.length >= 3) {
                let name = parts[0].trim();
                let qty = parseFloat(parts[1]) || 1;
                let price = parseFloat(parts[2]) || 0;
                if (name) addSupplierRow(name, qty, price);
            }
        });
        alert('✅ تم استيراد أصناف الفاتورة بنجاح!');
    };
    reader.readAsText(file);
}

// =========================================================
// 🚚 فاتورة المورّد — صارت تنحفظ بـ Firebase (قبل كانت بس على الجهاز وما حدا يشوفها)
// - بتزيد مخزون الأصناف الموجودة وبتحدّث سعر الكلفة (معاملة وحدة: يا كلها يا ولا شي)
// - الأصناف الجديدة: بتسألك عن سعر البيع وبتنضاف كأصناف جديدة
// - الفاتورة بتنحفظ بـ supplier_invoices (للمتجر فقط)
// =========================================================
let supplierSaving = false;
function findProductForSupplierRow(key) {
    const k = String(key || '').trim().toLowerCase();
    if (!k || !Array.isArray(products)) return null;
    return products.find(p => String(p.barcode || '').trim().toLowerCase() === k) ||
        products.find(p => String(p.id || '').trim().toLowerCase() === k) ||
        products.find(p => String(p.name || '').trim().toLowerCase() === k) || null;
}

async function saveSupplierOrderFromModal() {
    if (supplierSaving) return;
    if (!isAdmin || !(window.AuthGate && AuthGate.isSignedIn())) {
        alert('لازم تكون داخل لوحة الإدارة.');
        return;
    }
    if (productsSource !== 'full' || !Array.isArray(products) || !products.length) {
        alert('⏳ استنى لحتى يخلص تحميل كل المنتجات بلوحة الإدارة وجرّب مرة تانية.');
        return;
    }

    const supplierName = document.getElementById('supplier-name-input').value.trim() || "مندوب عام";
    const invoiceNo = document.getElementById('supplier-invoice-input').value.trim();
    const rows = document.querySelectorAll('#supplier-items-body tr');

    // 1) تجميع الأسطر وربطها بالأصناف
    const lines = [];
    rows.forEach(row => {
        const key = row.querySelector('.item-name').value.trim();
        const qty = parseFloat(row.querySelector('.item-qty').value) || 0;
        const unitPrice = ProductSync.costUSD(Math.max(0, parseFloat(row.querySelector('.item-unit-price').value) || 0), 0, exchangeRate);
        if (!key || qty <= 0) return;
        lines.push({ key, qty, unitPrice, product: findProductForSupplierRow(key) });
    });
    if (!lines.length) return alert("يرجى إدخال صنف واحد على الأقل!");
    if (lines.length > 200) return alert("الفاتورة كبيرة كتير (أكتر من 200 سطر). قسّمها لفاتورتين.");

    // 2) الأصناف الجديدة: منسأل عن سعر البيع
    const unknown = lines.filter(l => !l.product);
    if (unknown.length) {
        const names = unknown.map(l => '• ' + l.key).join('\n');
        if (!confirm(`في ${unknown.length} صنف مش موجودين بالمحل:\n${names}\n\nبدك نضيفن كأصناف جديدة؟\n(إلغاء = منرجع للفاتورة لتصحّح الاسم أو الباركود)`)) return;
        for (const l of unknown) {
            const suggested = l.unitPrice > 0 ? (l.unitPrice * 1.25).toFixed(2) : '';
            const ans = prompt(`سعر البيع بالدولار لـ "${l.key}"\n(سعر الكلفة: $${l.unitPrice.toFixed(2)})`, suggested);
            if (ans === null) return; // ألغى كل الحفظ
            const sale = parseFloat(ans);
            if (isNaN(sale) || sale <= 0) { alert('سعر غير صحيح لـ ' + l.key); return; }
            l.salePrice = sale;
        }
    }

    supplierSaving = true;
    const rate = (typeof exchangeRate === 'number' && exchangeRate > 0) ? exchangeRate : 89500;
    let grandTotal = 0;
    lines.forEach(l => { grandTotal += l.qty * l.unitPrice; });
    grandTotal = Math.round(grandTotal * 100) / 100;

    try {
        // تجميع الكميات لنفس الصنف إذا تكرّر بالفاتورة
        const byDoc = new Map();
        lines.filter(l => l.product).forEach(l => {
            const id = String(l.product.id);
            const prev = byDoc.get(id);
            if (prev) { prev.qty += l.qty; if (l.unitPrice > 0) prev.unitPrice = l.unitPrice; }
            else byDoc.set(id, { qty: l.qty, unitPrice: l.unitPrice });
        });

        const result = await db.runTransaction(async tx => {
            const ids = [...byDoc.keys()];
            const refs = ids.map(id => db.collection('products').doc(id));
            const snaps = await Promise.all(refs.map(r => tx.get(r)));
            const missing = [];

            snaps.forEach((s, i) => {
                const add = byDoc.get(ids[i]);
                if (!s.exists) { missing.push(ids[i]); return; }
                const d = s.data() || {};
                const next = Math.max(0, Number(d.stock) || 0) + add.qty;
                const upd = { stock: next, isOutOfStock: false, lastReceivedAt: Date.now(), lastSupplier: supplierName.slice(0, 100), ...productStamp() };
                if (add.unitPrice > 0) upd.cost = add.unitPrice;
                tx.update(refs[i], upd);
            });
            if (missing.length) throw new Error('أصناف انمحت من المحل: ' + missing.join('، '));

            // أصناف جديدة
            let n = 0;
            for (const l of lines.filter(x => !x.product)) {
                const isBarcode = /^[0-9]{6,20}$/.test(l.key);
                const docId = isBarcode ? l.key : `product_${Date.now()}_${n++}`;
                tx.set(db.collection('products').doc(docId), {
                    id: docId,
                    name: isBarcode ? ('صنف ' + l.key) : l.key,
                    price: l.salePrice,
                    priceLBP: Math.round((l.salePrice * rate) / 500) * 500,
                    cost: l.unitPrice,
                    category: 'عام',
                    image: '',
                    barcode: isBarcode ? l.key : '',
                    stock: l.qty,
                    isOutOfStock: false,
                    oldPrice: null,
                    unitType: 'piece',
                    linkedPieceId: '',
                    piecesPerBox: 0,
                    createdAt: Date.now(),
                    lastReceivedAt: Date.now(),
                    lastSupplier: supplierName.slice(0, 100),
                    ...productStamp()
                }, { merge: true });
            }

            // الفاتورة نفسها
            tx.set(db.collection('supplier_invoices').doc(), {
                supplierName: supplierName.slice(0, 100),
                invoiceNo: invoiceNo.slice(0, 50),
                items: lines.map(l => ({
                    productId: l.product ? String(l.product.id) : null,
                    name: l.product ? String(l.product.name || l.key) : l.key,
                    qty: l.qty,
                    unitCostUSD: l.unitPrice,
                    totalUSD: Math.round(l.qty * l.unitPrice * 100) / 100,
                    isNew: !l.product
                })),
                grandTotalUSD: grandTotal,
                createdAt: firebase.firestore.FieldValue.serverTimestamp(),
                createdBy: (AuthGate.user && AuthGate.user.email) || ''
            });
            return { updated: byDoc.size, created: unknown.length };
        });

        // نسخة محلية للتقرير اليومي (بيقرأ من الجهاز)
        try {
            const now = new Date();
            const purchasesHistory = JSON.parse(localStorage.getItem('daily_purchases') || '[]');
            purchasesHistory.push({
                id: Date.now(),
                date: now.toISOString().split('T')[0],
                time: now.toLocaleTimeString('ar-LB'),
                supplierName, invoiceNo,
                itemName: `فاتورة ${invoiceNo || ''} (${lines.length} صنف)`.trim(),
                qty: lines.reduce((s, l) => s + l.qty, 0),
                totalPaidUSD: grandTotal,
                grandTotalUSD: grandTotal
            });
            localStorage.setItem('daily_purchases', JSON.stringify(purchasesHistory.slice(-500)));
        } catch (e) {}

        alert(`✅ انحفظت فاتورة المورّد بـ Firebase!\n• أصناف انزاد مخزونها: ${result.updated}\n• أصناف جديدة: ${result.created}\n• إجمالي المدفوع: $${grandTotal.toFixed(2)}\n\nالكاشير والموقع رح يشوفوا الكميات الجديدة تلقائياً.`);
        stockOrderDone(lines.filter(l => l.product).map(l => String(l.product.id)));
        document.getElementById('supplier-items-body').innerHTML = '';
        document.getElementById('supplier-name-input').value = '';
        document.getElementById('supplier-invoice-input').value = '';
        closeSupplierModal();
    } catch (e) {
        console.error('saveSupplierOrderFromModal', e);
        alert('❌ ما انحفظت الفاتورة (وما تغيّر شي بالمخزون):\n' + (e && e.message ? e.message : e));
    } finally {
        supplierSaving = false;
    }
}
async function openPriceChecker() {
    // إظهار نافذة إدخال كلمة المرور
    const userPassword = prompt("🔒 يرجى إدخال كلمة المرور لفتح كاشف الأسعار:");
    if (userPassword === null) return;

    // التحقق (الرمز محفوظ مشفّر بـ Firebase — نفس رمز التقارير)
    if (await verifyStaffPin('reports', userPassword, 'كاشف الأسعار')) {
        // فتح الصفحة في تبويب جديد (ولو المتصفح منعه، منفتحها بنفس التبويب)
        const w = window.open('price_checker.html', '_blank');
        if (!w) window.location.href = 'price_checker.html';
    } else {
        // في حال كانت كلمة المرور خاطئة ولم يضغط المستخدم على Cancel
        alert("❌ كلمة المرور غير صحيحة!");
    }
}




// خصم الكمية من Firebase مع فتح الصندوق تلقائياً عند الحاجة
async function consumeStockWithAutoBox(product, qtyNeeded) {
    const docId = product.barcode ? String(product.barcode) : String(product.id);
    const currentStock = Math.max(0, Number(product.stock) || 0);

    // الحالة 1: المخزون المباشر كافٍ
    if (currentStock >= qtyNeeded) {
        const nextStock = currentStock - qtyNeeded;
        await db.collection("products").doc(docId).update({
            stock: nextStock,
            isOutOfStock: nextStock <= 0,
            ...productStamp()
        });
        product.stock = nextStock;
        product.isOutOfStock = nextStock <= 0;
        return true;
    }

    // الحالة 2: فتح صندوق أو أكثر تلقائياً لتغطية النقص
    const parentBox = findLinkedBoxForPiece(product);
    const perBox = Number(parentBox?.piecesPerBox) || 0;
    const boxStock = Number(parentBox?.stock) || 0;

    if (parentBox && perBox > 0) {
        const boxesNeeded = Math.ceil((qtyNeeded - currentStock) / perBox);
        if (boxStock >= boxesNeeded) {
            const boxDocId = parentBox.barcode ? String(parentBox.barcode) : String(parentBox.id);
            const nextBoxStock = boxStock - boxesNeeded;
            const nextPieceStock = currentStock + (boxesNeeded * perBox) - qtyNeeded;

            const batch = db.batch();
            batch.update(db.collection("products").doc(boxDocId), {
                stock: nextBoxStock,
                isOutOfStock: nextBoxStock <= 0,
                ...productStamp()
            });
            batch.update(db.collection("products").doc(docId), {
                stock: nextPieceStock,
                isOutOfStock: nextPieceStock <= 0,
                ...productStamp()
            });
            await batch.commit();

            parentBox.stock = nextBoxStock;
            parentBox.isOutOfStock = nextBoxStock <= 0;
            product.stock = nextPieceStock;
            product.isOutOfStock = nextPieceStock <= 0;
            return true;
        }
    }

    return false;
}



async function consumeStockWithAutoBox(product, qtyNeeded) {
    const docId = product.barcode ? String(product.barcode) : String(product.id);
    const currentStock = Math.max(0, Number(product.stock) || 0);

    if (currentStock >= qtyNeeded) {
        const nextStock = currentStock - qtyNeeded;
        await db.collection("products").doc(docId).update({
            stock: nextStock,
            isOutOfStock: nextStock <= 0,
            ...productStamp()
        });
        product.stock = nextStock;
        product.isOutOfStock = nextStock <= 0;
        return true;
    }

    const parentBox = findLinkedBoxForPiece(product);
    const perBox = Number(parentBox?.piecesPerBox) || 0;
    const boxStock = Number(parentBox?.stock) || 0;

    if (parentBox && perBox > 0) {
        const boxesNeeded = Math.ceil((qtyNeeded - currentStock) / perBox);
        if (boxStock >= boxesNeeded) {
            const boxDocId = parentBox.barcode ? String(parentBox.barcode) : String(parentBox.id);
            const nextBoxStock = boxStock - boxesNeeded;
            const nextPieceStock = currentStock + (boxesNeeded * perBox) - qtyNeeded;

            const batch = db.batch();
            batch.update(db.collection("products").doc(boxDocId), {
                stock: nextBoxStock,
                isOutOfStock: nextBoxStock <= 0,
                ...productStamp()
            });
            batch.update(db.collection("products").doc(docId), {
                stock: nextPieceStock,
                isOutOfStock: nextPieceStock <= 0,
                ...productStamp()
            });
            await batch.commit();

            parentBox.stock = nextBoxStock;
            parentBox.isOutOfStock = nextBoxStock <= 0;
            product.stock = nextPieceStock;
            product.isOutOfStock = nextPieceStock <= 0;
            return true;
        }
    }

    return false;
}
async function deductStock(itemBarcode, soldQty) {
    // 1. جلب بيانات الحبة المباعة من قاعدة البيانات
    let pieceItem = await getProductByBarcode(itemBarcode);
    let currentStock = Number(pieceItem.stock) || 0;
    
    // طرح الكمية المباعة
    currentStock -= soldQty;

    // 2. التحقق إذا نفدت الحبات (أصبح الرصيد سالباً أو صفراً وتحتاج فك علبة)
    if (currentStock < 0) {
        // البحث عن الصندوق المرتبط بهذه الحبة
        let boxItem = await findLinkedBox(itemBarcode); 

        if (boxItem && Number(boxItem.stock) > 0) {
            let unitsPerBox = Number(boxItem.unitsPerBox) || 24;
            
            // حساب كم علبة نحتاج لفتحها لتغطية العجز
            let boxesToOpen = Math.ceil(Math.abs(currentStock) / unitsPerBox);
            
            // التأكد من توفر عدد العلب المطلوب في المخزن
            if (Number(boxItem.stock) >= boxesToOpen) {
                // خصم العلبة من مخزن العلب
                boxItem.stock = Number(boxItem.stock) - boxesToOpen;
                // إضافة حبات العلبة المفتوحة إلى رصيد الحبات
                currentStock += (boxesToOpen * unitsPerBox);
                
                // تحديث رصيد العلبة في Firebase
                await updateProductStock(boxItem.id, boxItem.stock);
            }
        }
    }

    // 3. تحديث رصيد الحبة النهائي في Firebase
    await updateProductStock(pieceItem.id, currentStock);
}
// أضف هذا السطر في نهاية دالة checkMyPoints مثلاً
// =========================================================
// 🔔 الإشعارات: الإدارة (طلبات جديدة) + الزبون (أصناف جديدة وتغيير أسعار)
// =========================================================
async function enableOwnerOrderPush() {
    if (!window.PushClient) return alert('ملف الإشعارات ناقص');
    const why = PushClient.whyNot();
    if (why) return alert('⚠️ ' + why);
    let key = PushClient.adminKey();
    if (!key) {
        key = prompt('🔑 كلمة سر الإشعارات (ADMIN_KEY اللي حطّيتها بـ Cloudflare):');
        if (!key) return;
        PushClient.setConfig(null, key);
    }
    try {
        // كزبون كمان: حتى يوصلك نفس إشعارات الأسعار والأصناف الجديدة اللي بتوصل للزبائن
        await PushClient.subscribe('customer');
        await PushClient.subscribe('owner', key);
        alert('✅ تمام! هالجهاز رح يوصلو:\n🛒 إشعار بكل طلب جديد\n🏷️ ونفس إشعارات الأسعار والأصناف الجديدة اللي بتوصل للزبائن\n(حتى لو التطبيق مسكّر)');
    } catch (e) {
        if (/admin key/i.test(e.message || '')) PushClient.setConfig(null, '');
        alert('⚠️ ' + (e.message || e));
    }
}
window.enableOwnerOrderPush = enableOwnerOrderPush;
