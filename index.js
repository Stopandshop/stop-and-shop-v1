window.onload = function() {
    updateShopStatus();
    renderCartItems();
};

// 🛡️ حماية من حقن الأكواد (XSS): أي نص جاي من زبون (طلب، اسم، عنوان...) لازم يمرّ من هون قبل innerHTML
function escapeHtml(v) {
    return String(v == null ? '' : v)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/`/g, '&#96;');
}
// لتمرير نص كـ argument داخل onclick="..." بأمان
function jsArg(v) {
    return escapeHtml(JSON.stringify(String(v == null ? '' : v)));
}
// 1. إعدادات Firebase
const firebaseConfig = {
    apiKey: "AIzaSyCLBuU3lpqpNKiQvH5hDoQAYtdzePUsxp8",
    authDomain: "stopandshop-157ff.firebaseapp.com",
    projectId: "stopandshop-157ff",
    storageBucket: "stopandshop-157ff.firebasestorage.app",
    messagingSenderId: "622958508953",
    appId: "1:622958508953:web:8f2b8f60f1d4e323353108"
};

// التأكد من تهيئة Firebase مرة واحدة فقط
if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.firestore();

// 2. المتغيرات العامة
let exchangeRate = parseFloat(localStorage.getItem('exchangeRate')) || 90000; 
let isAdmin = false;
let cart = [];
let products = [];; 

// 3. دوال التشغيل والتحميل
window.addEventListener('load', () => {
    loadProducts();      // جلب المنتجات
    loadSavedCart();     // استرجاع السلة
    // 🔐 زبائن الولاء والمبيعات تُحمَّل فقط بعد دخول الإدارة (startAdminListeners)
    checkFirstVisit();   // فحص الترحيب
});

// 🔐 مستمعات الإدارة: تشتغل مرة وحدة بعد تسجيل دخول حساب المتجر (مش لكل زائر)
let adminListenersStarted = false;
function startAdminListeners() {
    if (adminListenersStarted) return;
    adminListenersStarted = true;
    try { loadLoyaltyCustomersRealtime(); } catch (e) { console.warn(e); }
    try { loadSalesStats(); } catch (e) { console.warn(e); }
    try { loadSalesHistory(); } catch (e) { console.warn(e); }
    try { if (typeof window.startStaffDisplayListener === 'function') window.startStaffDisplayListener(); } catch (e) { console.warn(e); }
    try { listenToStaffChanges(); } catch (e) { console.warn(e); }
    try { startStaffPerformanceTimer(); } catch (e) { console.warn(e); }
}
async function syncExchangeRate() {
    const rateDoc = await db.collection("settings").doc("exchange_rate").get();
    if (rateDoc.exists) {
        exchangeRate = rateDoc.data().value;
        localStorage.setItem('exchangeRate', exchangeRate);
        try { updateCartCount(); } catch (e) {}
    }
}
syncExchangeRate();

// --- وظائف النافذة والترحيب ---
function toggleCartPopup() {
    const popup = document.getElementById('cart-popup');
    if (!popup) return;
    const opening = popup.style.display === 'none' || popup.style.display === '';
    const isDrawer = popup.classList.contains('cart-drawer');
    popup.style.display = opening ? (isDrawer ? 'flex' : 'block') : 'none';
    const backdrop = document.getElementById('cart-backdrop');
    if (backdrop) backdrop.classList.toggle('on', opening);
    document.body.classList.toggle('cart-open', opening);
    if (opening) {
        renderCartItems();
        const ph = document.getElementById('cart-phone');
        if (ph && !ph.value) ph.value = localStorage.getItem('stopshop_customer_phone') || '';
    }
}

function checkFirstVisit() {
    const welcomeModal = document.getElementById('welcome-modal');
    if (!welcomeModal) return;
    if (!localStorage.getItem('visited_stop_shop')) {
        welcomeModal.style.display = 'flex';
    }
}

function closeWelcome() {
    document.getElementById('welcome-modal').style.display = 'none';
    localStorage.setItem('visited_stop_shop', 'true');
}

// =========================================================
// 🔄 ختم المزامنة: يجب إضافته لكل كتابة على مستند منتج
// حتى تعرف أجهزة الكاشير والجردة بالتغيير وتنزّله وحده (بدل تنزيل 15,000 منتج)
// =========================================================
function productStamp() {
    return { syncAt: firebase.firestore.FieldValue.serverTimestamp(), lastUpdated: Date.now() };
}
// تسجيل حذف منتج حتى تحذفه باقي الأجهزة من نسختها المحلية
function markProductDeleted(docId, batch) {
    const ref = db.collection('deleted_products').doc(String(docId));
    const data = { deletedAt: firebase.firestore.FieldValue.serverTimestamp() };
    if (batch) { batch.set(ref, data); return null; }
    return ref.set(data).catch(e => console.warn('تعذر تسجيل حذف المنتج للمزامنة:', e));
}

// =========================================================
// 🖼️ صورة الصنف: إذا ما في صورة حقيقية منعرض لوغو المحل
// (via.placeholder و source.unsplash وقفوا عن الشغل، وصور dummyjson كانت صور عشوائية مش للصنف نفسه)
// =========================================================
const PRODUCT_FALLBACK_IMG = 'logo.jpg';
function productImageSrc(p) {
    const img = (p && typeof p.image === 'string') ? p.image.trim() : '';
    if (!img || /via\.placeholder\.com|source\.unsplash\.com|dummyjson\.com|placehold|flaticon\.com\/512\/679\/679821/i.test(img)) return PRODUCT_FALLBACK_IMG;
    return img;
}

// =========================================================
// متغيرات عالمية مضافة للتحكم بالعرض المجزأ ومنع تعليق الهواتف
// =========================================================
let displayedProductsCount = 50; 
let activeFilteredProducts = []; 

// 1. تحميل الأصناف
// 🔥 توفير القراءات: الزوار بيحمّلوا "كتالوج الموقع" (~8 قراءات بدل 15,000) عبر web-catalog.js،
//    والإدارة بعد الدخول بتتحوّل للمزامنة الكاملة (ProductSync) لأنها بتحتاج سعر الكلفة وكل الحقول.
let productsSource = null; // 'web' | 'full'

function loadProducts() {
    if (productsSource) return; // كانت تنستدعى 3 مرات عند فتح الصفحة
    productsSource = 'web';

    const loadingArea = document.getElementById('loading-area');
    const loadingText = document.getElementById('loading-text');
    if (loadingArea) loadingArea.style.display = 'block';
    if (loadingText) loadingText.innerText = "🔍عم نجبلك البضاعة...    ";
    showProgress(20);

    const onError = (error) => {
        if (loadingText) loadingText.innerText = "❌ فشل التحميل، يرجى المحاولة لاحقاً";
        console.error(error);
    };
    if (window.WebCatalog) {
        WebCatalog.start(db, { onProducts: applyProductsList, onError });
    } else {
        db.collection("products").get()
            .then(snap => applyProductsList(snap.docs.map(d => ({ ...d.data(), id: d.id }))))
            .catch(onError);
    }
}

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

// =========================================================
// 📷 تصوير الصنف بكاميرا الموبايل ورفعه على خدمة صور مجانية
// Firebase Storage صار بدّه الخطة المدفوعة، فمنستعمل خدمة خارجية للصور بس.
// ⚙️ يكفي تعبّي وحدة من الخدمتين:
//    ImgBB:      مفتاح API من https://api.imgbb.com (شغّال بلبنان)
//    Cloudinary: اسم الحساب + Upload preset (Unsigned) — مش متوفر بلبنان
// ملاحظة: المفتاح بيبيّن بكود الموقع؛ أسوأ شي ممكن حدا يرفع صور على حسابك، وبتقدر تغيّر المفتاح بأي وقت.
// =========================================================
const IMGBB_API_KEY = '';
const CLOUDINARY_CLOUD_NAME = '';
const CLOUDINARY_UPLOAD_PRESET = '';

// مفتاح ImgBB بينحفظ عهالجهاز بس (مش بالكود اللي عـ GitHub)
const IMGBB_KEY_STORE = 'stopshop_imgbb_key';
function getImgbbKey() {
    if (IMGBB_API_KEY) return IMGBB_API_KEY;
    try { return localStorage.getItem(IMGBB_KEY_STORE) || ''; } catch (e) { return ''; }
}
function setupImgbbKey() {
    const k = prompt('📷 أول مرة بس: الزق مفتاح ImgBB\n\n1) افتح api.imgbb.com وسجّل حساب ببلاش\n2) اكبس "Get API key"\n3) انسخ المفتاح والزقو هون\n\n(بينحفظ عهالجهاز بس)', '');
    if (!k) return '';
    const key = k.trim();
    if (!/^[A-Za-z0-9]{20,64}$/.test(key)) { alert('❌ هيدا مش شكل مفتاح ImgBB. جرّب كمان مرة.'); return ''; }
    try { localStorage.setItem(IMGBB_KEY_STORE, key); } catch (e) {}
    return key;
}
window.setupImgbbKey = setupImgbbKey;

let photoUploadSeq = 0, photoUploading = false; // صورة عم تنرفع لصنف ما لازم تنحط على صنف غيرو
function resetPhotoPreview(src) {
    photoUploadSeq++; photoUploading = false;
    const pv = document.getElementById('new-image-preview'), st = document.getElementById('photo-upload-status');
    if (st) st.textContent = '';
    if (pv) { if (src && /^https?:/i.test(src)) { pv.src = src; pv.style.display = 'block'; } else { pv.removeAttribute('src'); pv.style.display = 'none'; } }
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

// 🖱️ سحب صورة وإفلاتها على فورم الصنف، أو لزقها بـ Ctrl+V
function takeDroppedPhoto(file) {
    if (!getImgbbKey() && !(CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET) && !setupImgbbKey()) return;
    uploadProductPhoto(file);
}
document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('add-product-form');
    if (!form) return;
    const pick = dt => [...((dt && dt.files) || [])].find(f => /^image\//.test(f.type));
    const mark = on => { form.style.outline = on ? '4px dashed #0f766e' : ''; };
    const usable = e => [...((e.dataTransfer && e.dataTransfer.types) || [])].some(t => t === 'Files' || t === 'text/html');
    form.addEventListener('dragover', e => { if (usable(e)) { e.preventDefault(); mark(true); } });
    form.addEventListener('dragleave', e => { if (!form.contains(e.relatedTarget)) mark(false); });
    form.addEventListener('drop', async e => {
        mark(false);
        if (!usable(e)) return;
        e.preventDefault();
        const file = pick(e.dataTransfer);
        if (file) return takeDroppedPhoto(file);
        // صورة مسحوبة من صفحة نت: مناخد رابطها
        const doc = new DOMParser().parseFromString(e.dataTransfer.getData('text/html') || '', 'text/html');
        const src = (doc.querySelector('img') || { getAttribute: () => '' }).getAttribute('src') || '';
        const status = document.getElementById('photo-upload-status');
        if (/^data:image\//i.test(src)) return takeDroppedPhoto(await (await fetch(src)).blob());
        if (/^https:\/\//i.test(src)) {
            resetPhotoPreview(src);
            document.getElementById('new-image').value = src;
            if (status) { status.textContent = '✅ انحط رابط الصورة. اضغط "حفظ" لتثبيتها على الصنف'; status.style.color = '#16a34a'; }
        } else if (status) { status.textContent = '❌ هيدا مش صورة'; status.style.color = '#dc2626'; }
    });
    form.addEventListener('paste', e => {
        const file = pick(e.clipboardData);
        if (file) { e.preventDefault(); takeDroppedPhoto(file); }
    });
});

// تصغير الصورة على الجهاز قبل الرفع (أسرع وأوفر وأخف على الزباين): أكبر ضلع 600px، JPEG
function shrinkImageFile(file, maxSide = 600, quality = 0.8) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
            const w = Math.round(img.naturalWidth * scale), h = Math.round(img.naturalHeight * scale);
            const canvas = document.createElement('canvas');
            canvas.width = w; canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            URL.revokeObjectURL(url);
            canvas.toBlob(b => b ? resolve(b) : reject(new Error('تعذر تجهيز الصورة')), 'image/jpeg', quality);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('الملف مش صورة')); };
        img.src = url;
    });
}

async function uploadProductPhoto(file) {
    const status = document.getElementById('photo-upload-status');
    const preview = document.getElementById('new-image-preview');
    const field = document.getElementById('new-image');
    const seq = ++photoUploadSeq;
    const setStatus = (t, c) => { if (status && seq === photoUploadSeq) { status.textContent = t; status.style.color = c || '#555'; } };
    photoUploading = true;
    try {
        setStatus('⏳ عم نجهّز الصورة...');
        const blob = await shrinkImageFile(file);
        if (seq !== photoUploadSeq) return;
        if (preview) { preview.src = URL.createObjectURL(blob); preview.style.display = 'block'; }
        setStatus('⏳ عم نرفع الصورة...');
        const url = await uploadImageBlobToHost(blob);
        if (seq !== photoUploadSeq) return;
        if (field) field.value = url;
        if (preview) preview.src = url;
        setStatus('✅ انرفعت! اضغط "حفظ" لتثبيت الصورة على الصنف', '#16a34a');
    } catch (e) {
        console.error('رفع الصورة', e);
        setStatus('❌ ما زبط الرفع: ' + (e.message || e), '#dc2626');
    } finally {
        if (seq === photoUploadSeq) photoUploading = false;
    }
}

// رفع صورة جاهزة (Blob) على خدمة الصور ورجوع الرابط — للفورم ولوضع التصوير السريع
async function uploadImageBlobToHost(blob) {
    const imgbbKey = getImgbbKey();
    if (imgbbKey) {
        const fd = new FormData();
        fd.append('image', blob, 'product.jpg');
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 45000);
        let res;
        try {
            res = await fetch(`https://api.imgbb.com/1/upload?key=${encodeURIComponent(imgbbKey)}`, { method: 'POST', body: fd, signal: ctrl.signal });
        } catch (e) {
            throw new Error(e && e.name === 'AbortError' ? 'الرفع طوّل كتير — تأكد من النت وجرّب كمان مرة' : 'ما في نت، أو موقع الصور مش عم يرد');
        } finally {
            clearTimeout(timer);
        }
        const j = await res.json().catch(() => ({}));
        const d = j && j.data;
        const url = d ? ((d.medium && d.medium.url) || d.display_url || d.url || '') : '';
        if (res.status === 400 && /key/i.test(JSON.stringify(j))) { try { localStorage.removeItem(IMGBB_KEY_STORE); } catch (e) {} throw new Error('مفتاح ImgBB غلط — كبّس 📷 كمان مرة وحط المفتاح الصح'); }
        if (!res.ok || !url) throw new Error((j.error && j.error.message) || ('HTTP ' + res.status));
        return url;
    }
    if (CLOUDINARY_CLOUD_NAME && CLOUDINARY_UPLOAD_PRESET) {
        const fd = new FormData();
        fd.append('file', blob, 'product.jpg');
        fd.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);
        fd.append('folder', 'stopshop-products');
        const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUDINARY_CLOUD_NAME)}/image/upload`, { method: 'POST', body: fd });
        const j = await res.json().catch(() => ({}));
        if (!res.ok || !j.secure_url) throw new Error((j.error && j.error.message) || ('HTTP ' + res.status));
        // رابط محسّن للموقع: حجم 400px وصيغة وجودة تلقائية
        return j.secure_url.replace('/image/upload/', '/image/upload/f_auto,q_auto,c_limit,w_400/');
    }
    throw new Error('ما في مفتاح ImgBB — كبّس 📷 وحط المفتاح');
}

// =========================================================
// 📷 وضع التصوير السريع: امسح الباركود ← صوّر ← بتنحفظ لحالها ← اللي بعدو
// - الصورة بتنرفع عـ ImgBB (مش من حصة Firebase)، والحفظ = كتابة وحدة بـ Firebase لكل صنف
// - إذا الحفظ ما زبط (خلصت الحصة أو ما في نت) الرابط بيضل محفوظ عالجهاز وبينحفظ لحالو بعدين
// =========================================================
const QP_PENDING_KEY = 'stopshop_qp_pending_v1';
const QP_COUNT_KEY = 'stopshop_qp_count_v1';
const QP_CAT_KEY = 'stopshop_qp_cat_v1';
const qp = {
    open: false, built: false, scanner: null, scanning: false, camOp: Promise.resolve(), camFailed: '',
    product: null, choosing: false, busy: false, flushing: false,
    byId: new Map(), byCode: new Map(), byLoose: new Map(), searchKey: new Map(), missing: [], listLimit: 40,
    ignoreCode: '', ignoreUntil: 0, lastScan: '', lastScanAt: 0,
    attempted: new Set(), sessionSaved: 0, wakeLock: null, torchOn: false, ac: null,
    histPushed: false, prevOverflow: '', toastTimer: null, doneTimer: null, searchTimer: null
};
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
// صوت "بيب" لازم ينخلق بعد كبسة من المستخدم
function qpAudioReady() {
    try {
        const C = window.AudioContext || window.webkitAudioContext;
        if (C && !qp.ac) qp.ac = new C();
        if (qp.ac && qp.ac.state === 'suspended') qp.ac.resume();
    } catch (e) {}
}
function qpBeep(ok) {
    try {
        if (qp.ac) {
            const t = qp.ac.currentTime, o = qp.ac.createOscillator(), g = qp.ac.createGain();
            o.type = 'square';
            o.frequency.value = ok ? 1250 : 260;
            g.gain.setValueAtTime(0.06, t);
            g.gain.exponentialRampToValueAtTime(0.0001, t + (ok ? 0.09 : 0.25));
            o.connect(g); g.connect(qp.ac.destination);
            o.start(t); o.stop(t + (ok ? 0.1 : 0.26));
        }
    } catch (e) {}
    try { if (navigator.vibrate) navigator.vibrate(ok ? 50 : [60, 50, 60]); } catch (e) {}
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

function applyProductsList(list) {
    const loadingArea = document.getElementById('loading-area');
    const loadingText = document.getElementById('loading-text');
    {
        // 2. معالجة البيانات
        if (loadingText) loadingText.innerText = "⚙️ يتم الآن ترتيب المنتجات...";
        showProgress(70);

        let allProducts = overlayAdminEdits(list).map(p => ({ ...p, id: String(p.id), firestoreDocId: String(p.id) }));

        products = allProducts.sort((a, b) => {
            const dateA = a.createdAt || 0;
            const dateB = b.createdAt || 0;
            return dateB - dateA; 
        });

        // 3. الانتهاء
        if (loadingText) loadingText.innerText = "✅ اكتمل التحميل!";
        showProgress(100);

        if (isAdmin) updateDashboardStats(); 
        
        // 🛠️ الحل الجذري: عند أي تحديث حي من السيرفر (كالحذف)، نقوم بتحديث المصفوفة النشطة فوراً
        activeFilteredProducts = [...products];
        
        // إذا كان عدد المنتجات المعروضة أكبر من المتاح بعد الحذف، نضبطه على المتاح
        if (displayedProductsCount > activeFilteredProducts.length) {
            displayedProductsCount = Math.max(50, activeFilteredProducts.length);
        }
        
        // عرض المنتجات بناءً على العداد الحالي بدقة ليعكس الحذف فورا
        displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));

        // إخفاء منطقة التحميل بعد ثانية واحدة من الاكتمال
        setTimeout(() => {
            if (loadingArea) loadingArea.style.display = 'none';
        }, 1500);

        // الحفاظ على الأسطر والوظائف الخاصة بك بالكامل داخل الـ Snapshot
        updateOffersBanner(products);
    }
}

// 2. الدالة المحسنة لـ searchProducts (بدون حذف أي سطر منطقي وبأعلى سرعة)
// تفتيش بالعربي بلا ما يفرق الهمزات والتاء المربوطة والألف المقصورة والتشكيل
function normSearchText(s) {
    return String(s || '').toLowerCase()
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
        .replace(/ظ/g, 'ض') // حفاظات = حفاضات بالبحث
        .replace(/\s+/g, ' ').trim();
}
// منحسبها مرة وحدة لكل صنف (15,000 صنف × كل حرف كان رح يبطّئ التلفون)
const productSearchCache = new WeakMap();
function productSearchKey(p) {
    let k = productSearchCache.get(p);
    if (k === undefined || k.n !== p.name || k.a !== p.nameAr) {
        k = { n: p.name, a: p.nameAr, s: normSearchText(p.name) + ' | ' + normSearchText(p.nameAr) };
        productSearchCache.set(p, k);
    }
    return k.s;
}
function searchProducts() {
    const term = document.getElementById('search-input').value.toLowerCase().trim();
    const termN = normSearchText(term);
    // البحث بالاسم (إنجليزي أو عربي، بلا فرق بين أ/ا وة/ه وى/ي) والقسم والباركود
    const filtered = products.filter(p => {
        const name = (p.name || "").toLowerCase();
        const cat = (p.category || "").toLowerCase();
        const barcode = (p.barcode || "").toLowerCase();
        return name.includes(term) || cat.includes(term) || barcode === term ||
            (termN && productSearchKey(p).includes(termN));
    });
    // 🔥 تأمين البحث: فرز النتيجة المفلترة فوراً ليظهر المنتج المستورد من الملف (الذي يملك باركود) بالصدارة أولاً
    filtered.sort((a, b) => {
        const aIsImported = a.barcode ? 1 : 0;
        const bIsImported = b.barcode ? 1 : 0;
       
        if (bIsImported !== aIsImported) {
            return bIsImported - aIsImported; // المرفوع من الملف أولاً
        }  
        // إذا تساويا في النوع، نرتب حسب الوقت الأحدث
        const aTime = a.createdAt ? (a.createdAt.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0)) : 0;
        const bTime = b.createdAt ? (b.createdAt.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0)) : 0;
        return bTime - aTime;
    });
   // 🛠️ تهيئة العداد للبحث الجديد وعرض النتائج مجزأة لتظل سريعة جداً
    displayedProductsCount = 50;
    activeFilteredProducts = [...filtered];   
    displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
}
// =========================================================
// 3. دالة الاستماع للتمرير (Scroll Listener) لزيادة المنتجات تلقائياً
// =========================================================
window.addEventListener('scroll', () => {
    if ((window.innerHeight + window.scrollY) >= document.body.offsetHeight - 200) {
        if (displayedProductsCount < activeFilteredProducts.length) {
            displayedProductsCount += 50; // زيادة 50 منتجاً إضافياً عند النزول لقاع الصفحة
            displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
        }
    }
});
// 5. دوال العرض والبحث (الإصلاح الجوهري هنا)


function filterByCategory(category, btn) {
    if(btn) {
        document.querySelectorAll('.categories button').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
    }
    
    const cleanCategory = category.trim();
    
    // تعديل السطر ليكون أكثر مرونة في البحث
    let filtered = (cleanCategory === 'الكل') 
        ? products 
        : products.filter(p => p.category && p.category.toString().includes(cleanCategory));
        
    // 🔥 تأمين الأقسام: فرز النتيجة المفلترة فوراً ليقشر المنتج المستورد من الملف إلى المقدمة داخل القسم المحدد
    filtered.sort((a, b) => {
        const aIsImported = a.barcode ? 1 : 0;
        const bIsImported = b.barcode ? 1 : 0;
        
        if (bIsImported !== aIsImported) {
            return bIsImported - aIsImported; // المرفوع من الملف أولاً
        }
        
        // إذا تساويا في النوع، نرتب حسب الوقت الأحدث
        const aTime = a.createdAt ? (a.createdAt.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0)) : 0;
        const bTime = b.createdAt ? (b.createdAt.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0)) : 0;
        return bTime - aTime;
    });

    // 50 بـ 50 مع النزول، متل البحث
    displayedProductsCount = 50;
    activeFilteredProducts = [...filtered];
    displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
}

function updateCartCount() {
    const countElem = document.getElementById('cart-count');
    if (countElem) {
        // حساب مجموع الكميات (مثلاً: 2 لبنة + 1 حليب = 3 قطع)
        const totalItems = cart.reduce((sum, item) => sum + (item.quantity || 1), 0);
        countElem.innerText = totalItems;
    }
    // 💰 مبلغ السلة جنب أيقونة السلة فوق
    const btn = document.getElementById('cart-info-btn');
    const lbpEl = document.getElementById('cart-amount-lbp');
    const usdEl = document.getElementById('cart-amount-usd');
    if (btn && lbpEl && usdEl) {
        const totalUsd = cart.reduce((s, it) => s + (Number(it.price) || 0) * Number(it.quantity || it.qty || 1), 0);
        const lbp = Math.round((totalUsd * (Number(exchangeRate) || 89500)) / 500) * 500;
        const had = btn.dataset.total || '0';
        btn.classList.toggle('has-amount', totalUsd > 0);
        lbpEl.innerText = lbp.toLocaleString('en-US') + ' ل.ل';
        usdEl.innerText = '$' + totalUsd.toFixed(2);
        btn.dataset.total = totalUsd.toFixed(2);
        if (had !== btn.dataset.total && totalUsd > 0) {
            btn.classList.remove('cart-bump');
            void btn.offsetWidth;
            btn.classList.add('cart-bump');
        }
    }
}

// 🛒 السلة الجديدة: صورة الصنف، +/-، المجموع ثابت تحت مع زر الطلب
function renderCartItems() {
    const list = document.getElementById('cart-items-list');
    if (!list) return;
    if (!document.getElementById('cart-foot')) return renderCartItemsLegacy();
    const rate = Number(exchangeRate) || 89500;
    const toLbp = usd => Math.round((usd * rate) / 500) * 500;
    let totalUsd = 0, pieces = 0;
    const rows = cart.map((item, index) => {
        const qty = Number(item.quantity || item.qty || 1);
        const price = Number(item.price) || 0;
        const line = price * qty;
        totalUsd += line;
        pieces += qty;
        const img = typeof item.image === 'string' && item.image ? item.image : 'logo.jpg';
        return `
            <div class="cd-item">
                <img class="cd-img" src="${escapeHtml(img)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='logo.jpg';">
                <div class="cd-info">
                    <div class="cd-name">${escapeHtml(item.name || '')}</div>
                    <div class="cd-unit">${toLbp(price).toLocaleString()} ل.ل · $${price.toFixed(2)} للحبة</div>
                    <div class="cd-line">${toLbp(line).toLocaleString()} ل.ل</div>
                </div>
                <div class="cd-side">
                    <div class="cd-qty">
                        <button type="button" onclick="changeQuantity(${index}, 1)" aria-label="زيد">+</button>
                        <span>${qty}</span>
                        <button type="button" onclick="changeQuantity(${index}, -1)" aria-label="نقّص">${qty <= 1 ? '🗑' : '−'}</button>
                    </div>
                    <button type="button" class="cd-del" onclick="removeFromCart(${index})">شيل ✕</button>
                </div>
            </div>`;
    });

    if (!cart.length) {
        const hasLast = !!localStorage.getItem('last_order');
        list.innerHTML = `
            <div class="cd-empty">
                <div class="ico">🛍️</div>
                <h3>سلّتك فاضية</h3>
                <p style="margin:0 0 16px;">زيد أصناف من المحل وبيطلعو هون</p>
                <button type="button" class="cd-btn" onclick="toggleCartPopup()" style="background:#17181d;color:#fff;width:100%;">🛒 كمّل تسوّق</button>
                ${hasLast ? `<button type="button" class="cd-btn" onclick="repeatLastOrder()" style="background:#fff4e5;color:#b45309;width:100%;margin-top:8px;">🔄 رجّع آخر طلب عملتو</button>` : ''}
            </div>`;
    } else {
        list.innerHTML = rows.join('');
    }

    const totalLbp = toLbp(totalUsd);
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setText('total-usd', totalUsd.toFixed(2));
    setText('total-lbp', totalLbp.toLocaleString());
    setText('cart-head-count', cart.length ? `${cart.length} صنف · ${pieces} قطعة` : 'فاضية');
    setText('cart-foot-count', `${pieces} قطعة`);

    const details = document.getElementById('cart-details');
    if (details) details.style.display = cart.length ? '' : 'none';
    const foot = document.getElementById('cart-foot');
    if (foot) foot.style.display = cart.length ? '' : 'none';

    // شريط التوصيل المجاني جوّا السلة
    const goal = 50;
    const bar = document.getElementById('cart-ship-bar');
    const msg = document.getElementById('cart-ship-msg');
    if (bar) bar.style.width = Math.min(100, (totalUsd / goal) * 100) + '%';
    if (bar) bar.style.background = totalUsd >= goal ? '#16a34a' : '';
    if (msg) msg.innerHTML = totalUsd >= goal
        ? '🎉 <span style="color:#16a34a;">مبروك! التوصيل عنّا مجاناً</span>'
        : totalUsd > 0
            ? `🚚 باقي <span style="color:#c8102e;">$${(goal - totalUsd).toFixed(2)}</span> وبيصير التوصيل مجاني`
            : '🚚 توصيل مجاني للطلبات فوق $50';

    // أزرار طريقة الدفع
    const chips = document.getElementById('cart-pay-chips');
    const sel = document.getElementById('payment-choice');
    if (chips && sel && !chips.dataset.bound) {
        chips.dataset.bound = '1';
        chips.addEventListener('click', e => {
            const b = e.target.closest('button[data-v]');
            if (!b) return;
            sel.value = b.dataset.v;
            chips.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
        });
    }

    updateRewardProgress();
    updateCartCount();
}

function renderCartItemsLegacy() {
    const list = document.getElementById('cart-items-list');
    if (!list) return;
    list.innerHTML = "";
    let totalUsd = 0;

    // --- إضافة: التحقق من وجود طلب سابق لإظهار زر الإعادة إذا كانت السلة فارغة ---
    if (cart.length === 0) {
        const lastOrder = localStorage.getItem('last_order');
        if (lastOrder) {
            list.innerHTML = `
                <div id="reorder-container" style="padding: 20px; text-align: center; background: #fff9f0; border-radius: 10px; margin: 10px;">
                    <p style="font-size: 0.9rem; color: #666; margin-bottom: 10px;">هل تود إضافة منتجات آخر طلب قمت به؟</p>
                    <button onclick="repeatLastOrder()" style="background-color: #f39c12; color: white; border: none; padding: 12px 20px; border-radius: 8px; cursor: pointer; font-weight: bold; width: 100%; display: flex; align-items: center; justify-content: center; gap: 8px;">
                        <span>🔄</span> إعادة طلب سابق
                    </button>
                </div>`;
        }
    }
    // -----------------------------------------------------------------------

    cart.forEach((item, index) => {
        // توحيد قراءة حقل الكمية الذكي ليدعم التسميتين (quantity أو qty) لمنع تضارب المنتجات المرفوعة
        const currentQty = item.quantity || item.qty || 1;

        // حساب إجمالي السعر بناءً على الكمية المختارة
        const itemTotal = item.price * currentQty; 
        totalUsd += itemTotal;

        list.innerHTML += `
            <div class="cart-item-row" style="display: flex; justify-content: space-between; align-items: center; padding: 10px; border-bottom: 1px solid #eee;">
                <div style="flex: 2;">
                    <span style="font-weight: bold;">${item.name}</span>
                    <div style="font-size: 0.8rem; color: #666;">
                        $${item.price.toFixed(2)} × ${currentQty}
                    </div>
                </div>
                
                <div style="display: flex; align-items: center; gap: 5px; margin: 0 10px;">
                    <button onclick="changeQuantity(${index}, 1)" style="width:25px; height:25px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer;">+</button>
                    <span style="min-width: 20px; text-align: center; font-weight: bold;">${currentQty}</span>
                    <button onclick="changeQuantity(${index}, -1)" style="width:25px; height:25px; border-radius:50%; border:1px solid #ddd; background:white; cursor:pointer;">-</button>
                </div>

                <div style="flex: 1; display: flex; align-items: center; justify-content: space-between;">
                    <span style="font-weight: bold; color: #c0392b;">$${itemTotal.toFixed(2)}</span>
                    <button onclick="removeFromCart(${index})" style="color:red; border:none; background:none; cursor:pointer; font-size: 1.2rem; margin-right: 10px;">×</button>
                </div>
            </div>`;
    });
    
    // تحديث المجموع النهائي بالدولار والليرة اللبنانية
    const totalUsdElement = document.getElementById('total-usd');
    const totalLbpElement = document.getElementById('total-lbp');
    
    if (totalUsdElement) totalUsdElement.innerText = totalUsd.toFixed(2);
    if (totalLbpElement) totalLbpElement.innerText = (totalUsd * exchangeRate).toLocaleString();
    
    // تحديث شريط التقدم للحصول على التوصيل المجاني
    updateRewardProgress();
}

// أضف هذه الدالة تحت دالة renderCartItems لكي تعمل الأزرار
function changeQuantity(index, delta) {
    // التحقق الذكي من الكمية لدعم التسميتين (quantity أو qty) لضمان التوافق التام
    const currentQty = cart[index].quantity !== undefined ? cart[index].quantity : (cart[index].qty || 1);

    if (currentQty + delta > 0) {
        if (cart[index].quantity !== undefined) cart[index].quantity += delta;
        if (cart[index].qty !== undefined) cart[index].qty += delta;
        
        // تأكيد تحديث التسميتين معاً لضمان عدم حدوث تضارب في أي مكان آخر
        if (cart[index].quantity === undefined) cart[index].quantity = currentQty + delta;
    } else {
        // إذا نقصت الكمية عن 1 يتم حذف المنتج
        removeFromCart(index);
        return; 
    }
    // حفظ التعديل وتحديث الواجهة
    if (typeof saveCart === "function") saveCart();
    saveCartToStorage();
    renderCartItems();
    if (typeof updateCartCount === "function") updateCartCount();
}

async function removeFromCart(index) {
    // 1. الحصول على بيانات المنتج المراد حذفه من السلة
    const itemToRemove = cart[index];

    // 🔐 الزبون ما بيقدر يعدّل المخزون (القواعد بترفض)، فمنشيل الصنف من السلة فوراً بلا ما نستنّى السيرفر
    if (itemToRemove && !isAdmin) {
        cart.splice(index, 1);
        saveCartToStorage();
        updateCartCount();
        renderCartItems();
        updateRewardProgress();
        return;
    }

    if (itemToRemove) {
        try {
            const db = firebase.firestore();
            
            // قراءة كمية الحذف بدقة سواء كانت مسجلة بـ quantity أو qty لمنع الـ NaN
            const qtyToRemove = itemToRemove.quantity !== undefined ? itemToRemove.quantity : (itemToRemove.qty || 1);

            // الحل الذكي: تحديد المعرف الفعلي الصحيح للمستند في الفايربيس (الباركود للمرفوع من الملف، أو الـ ID العادي)
            const targetDocId = itemToRemove.firestoreDocId || itemToRemove.id || itemToRemove.barcode;
            
            // 2. تحديث المخزن في Firebase (الزيادة الحقيقية في السيرفر)
            // بما أنك تستخدم onSnapshot، فإن Firebase سيرسل التحديث الجديد للمصفوفة تلقائياً
            await db.collection("products").doc(targetDocId).update({
                stock: firebase.firestore.FieldValue.increment(qtyToRemove),
                isOutOfStock: false,
                ...productStamp()
            });

            // 3. تحديث مصفوفة المنتجات المحلية (products)
            // ملاحظة: قمنا بتعطيل العملية الحسابية هنا لأن onSnapshot سيقوم بجلب القيمة الصحيحة فوراً من Firebase
            const localProduct = products.find(p => String(p.id) === String(itemToRemove.id) || (p.barcode && itemToRemove.barcode && String(p.barcode) === String(itemToRemove.barcode)));
            if (localProduct) {
                // نترك القيمة ليتم تحديثها عبر onSnapshot لضمان عدم التكرار (4 بدلاً من 2)
                localProduct.isOutOfStock = false;
            }

            // 4. حذف المنتج من مصفوفة السلة (كودك الأصلي)
            cart.splice(index, 1);

            // 5. تحديث الواجهة والبيانات (أكوادك الأصلية)
            saveCartToStorage();
            updateCartCount();
            renderCartItems();
            updateRewardProgress();
            
            // 6. تحديث عرض المنتجات (UI) ليعكس الكمية الصحيحة
            // في حالة onSnapshot، الواجهة ستتحدث تلقائياً، ولكن استدعاءها هنا يضمن السلاسة
            if (typeof displayProducts === "function") {
                displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
            } else if (typeof renderProducts === "function") {
                renderProducts(products);
            }

            console.log("تمت إعادة الكمية بدقة: تم استرجاع " + qtyToRemove);

        } catch (error) {
            console.error("خطأ أثناء الحذف:", error);
            
            // حل احتياطي طوارئ: إذا فشل تحديث السيرفر لأي سبب، نقوم بحذف العنصر محلياً من السلة لتستمر الواجهة بالعمل دون تعليق الكاشير
            cart.splice(index, 1);
            saveCartToStorage();
            updateCartCount();
            renderCartItems();
            updateRewardProgress();
        }
    }
}
function saveCartToStorage() {
    localStorage.setItem('stop_shop_cart', JSON.stringify(cart));
}
function loadSavedCart() {
    const saved = localStorage.getItem('stop_shop_cart');
    if (saved) {
        try {
            cart = JSON.parse(saved);
            cart.forEach(item => {
                if (!item.quantity) item.quantity = 1;
            });
            updateCartCount();
            updateRewardProgress();
            // إضافة السطرين التاليين لضمان تحديث الواجهة فوراً
            renderCartItems(); 
            checkCartMilestone(); 
        } catch (e) {
            cart = [];
        }
    }
}

function clearCart() {
    if(confirm("تفريغ السلة؟")) {
        cart = [];
        updateCartCount();
        renderCartItems();
        localStorage.removeItem('stop_shop_cart');
    }
}
// =========================================================
// 🏆 نقاط الولاء — مقسومة لقسمين لحماية خصوصية الزبائن:
//   users/{phone}          → للموظفين فقط (فيه سجل المشتريات والتفاصيل)
//   loyalty_public/{phone} → { points } بس، الزبون بيقرأ رصيده منه
// الزبون ما بقى يقدر يكتب نقاط لحاله؛ النقاط بتنضاف من الكاشير أو لما الإدارة تأكّد طلب الموقع.
// =========================================================
const LOYALTY_PUBLIC = 'loyalty_public';

function cleanPhone(p) {
    return String(p == null ? '' : p).replace(/[\s\-().]/g, '').trim();
}
function isValidPhone(p) {
    return /^\+?[0-9]{6,15}$/.test(p);
}
function userPointsOf(data) {
    if (!data) return 0;
    const v = data.totalPoints !== undefined ? data.totalPoints : data.points;
    return Math.max(0, Number(v) || 0);
}

// دالة لجلب نقاط الزبون بناءً على رقم الهاتف (من النسخة العامة الصغيرة)
async function getCustomerPoints(phone) {
    phone = String(phone || '').trim();
    if (!phone || phone.includes('/')) return 0;
    const doc = await db.collection(LOYALTY_PUBLIC).doc(phone).get();
    return doc.exists ? (Number(doc.data().points) || 0) : 0;
}

// إضافة نقاط (للإدارة): بتحدّث users + النسخة العامة سوا وبتوحّد points/totalPoints
async function addLoyaltyPoints(phone, pointsToAdd, extra) {
    phone = String(phone || '').trim();
    pointsToAdd = parseInt(pointsToAdd, 10) || 0;
    if (!phone || phone.includes('/')) throw new Error('رقم الهاتف غير صالح');
    const userRef = db.collection('users').doc(phone);
    const pubRef = db.collection(LOYALTY_PUBLIC).doc(phone);
    return db.runTransaction(async tx => {
        const snap = await tx.get(userRef);
        const next = Math.max(0, userPointsOf(snap.exists ? snap.data() : null) + pointsToAdd);
        tx.set(userRef, Object.assign({
            phone: phone,
            points: next,
            totalPoints: next,
            lastUpdate: firebase.firestore.FieldValue.serverTimestamp()
        }, extra || {}), { merge: true });
        tx.set(pubRef, { points: next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
        return next;
    });
}

async function deleteLoyaltyCustomerDocs(phone) {
    const batch = db.batch();
    batch.delete(db.collection('users').doc(phone));
    batch.delete(db.collection(LOYALTY_PUBLIC).doc(phone));
    await batch.commit();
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
// ✅ تأكيد طلب الموقع (للإدارة): خصم المخزون + حساب المجموع الحقيقي من أسعار المنتجات + إضافة النقاط
// (الزبون ما بقى يخصم من المخزن من متصفحه)
// =========================================================
async function confirmWebOrder(orderDocId) {
    if (!isAdmin) return alert('للإدارة فقط');
    if (!confirm('تأكيد هذا الطلب؟\nرح ينخصم المخزون وتنضاف نقاط الزبون.')) return;
    const orderRef = db.collection('orders').doc(orderDocId);
    try {
        const result = await db.runTransaction(async tx => {
            const snap = await tx.get(orderRef);
            if (!snap.exists) throw new Error('الطلب مش موجود');
            const o = snap.data() || {};
            if (o.status === 'confirmed') throw new Error('هالطلب متأكد من قبل');

            // تجميع الكميات حسب المنتج
            const qtyById = new Map();
            (Array.isArray(o.items) ? o.items : []).forEach(it => {
                if (!it) return;
                const id = String(it.id || it.barcode || '').trim();
                const q = Math.min(999, Math.max(0, parseInt(it.quantity != null ? it.quantity : it.qty, 10) || 0));
                if (!id || !q || id.includes('/')) return;
                qtyById.set(id, (qtyById.get(id) || 0) + q);
            });
            const ids = [...qtyById.keys()];
            const refs = ids.map(id => db.collection('products').doc(id));
            const snaps = await Promise.all(refs.map(r => tx.get(r)));

            const phone = cleanPhone(o.customerPhone);
            const phoneOk = phone && isValidPhone(phone);
            const userRef = phoneOk ? db.collection('users').doc(phone) : null;
            const userSnap = userRef ? await tx.get(userRef) : null;

            // كل القراءات قبل الكتابات
            let realTotal = 0;
            const missing = [], shortages = [];
            snaps.forEach((ps, i) => {
                const q = qtyById.get(ids[i]);
                if (!ps.exists) { missing.push(ids[i]); return; }
                const p = ps.data() || {};
                realTotal += (parseFloat(p.price) || 0) * q;
                const cur = Math.max(0, Number(p.stock) || 0);
                const uncounted = !!(window.ProductSync && ProductSync.isUncountedSinceReset &&
                    ProductSync.isUncountedSinceReset({ lastCountedAt: p.lastCountedAt }));
                if (q > cur && !uncounted) shortages.push({ id: ids[i], name: String(p.name || ''), qty: q, available: cur });
                const next = Math.max(0, cur - q);
                tx.update(refs[i], {
                    stock: next,
                    isOutOfStock: next <= 0 && !uncounted,
                    soldCount: (Number(p.soldCount) || 0) + q,
                    ...productStamp()
                });
            });
            realTotal = Math.round(realTotal * 100) / 100;
            const points = Math.floor(realTotal / 5);

            let newBalance = null;
            if (userRef && points > 0) {
                newBalance = userPointsOf(userSnap && userSnap.exists ? userSnap.data() : null) + points;
                tx.set(userRef, {
                    phone: phone,
                    points: newBalance,
                    totalPoints: newBalance,
                    lastOrder: firebase.firestore.FieldValue.serverTimestamp()
                }, { merge: true });
                tx.set(db.collection(LOYALTY_PUBLIC).doc(phone), {
                    points: newBalance,
                    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                });
            }

            tx.update(orderRef, {
                status: 'confirmed',
                confirmedAt: firebase.firestore.FieldValue.serverTimestamp(),
                verifiedTotal: realTotal,
                pointsCredited: userRef ? points : 0,
                missingProducts: missing,
                stockShortages: shortages
            });
            return { claimed: Number(o.total) || 0, realTotal, points: userRef ? points : 0, newBalance, missing, shortages, phoneOk };
        });

        let msg = `✅ تم تأكيد الطلب.\nالمجموع الحقيقي (من أسعار المحل): $${result.realTotal.toFixed(2)}`;
        if (Math.abs(result.claimed - result.realTotal) > 0.01) {
            msg += `\n⚠️ انتبه: المجموع اللي وصل من الزبون كان $${result.claimed.toFixed(2)} — اعتمد المجموع الحقيقي.`;
        }
        msg += result.phoneOk ? `\n🏆 نقاط مضافة: ${result.points}` : `\n⚠️ رقم الهاتف غير صالح، ما انضافت نقاط.`;
        if (result.missing.length) msg += `\n❓ منتجات مش موجودة بالمحل: ${result.missing.length}`;
        if (result.shortages.length) msg += `\n📦 نقص بالمخزون: ` + result.shortages.map(s => `${s.name} (طلب ${s.qty}، موجود ${s.available})`).join('، ');
        alert(msg);
    } catch (e) {
        console.error('confirmWebOrder', e);
        alert('❌ ما زبط التأكيد: ' + (e && e.message ? e.message : e));
    }
}
window.confirmWebOrder = confirmWebOrder;

// =========================================================
// 👁️ تفاصيل طلب (بتنفتح لما تكبس على إشعار الطلب، أو زر "عرض" بلائحة الطلبات)
// =========================================================
async function openOrderDetails(id, byDocId) {
    id = String(id || '').trim();
    if (!id) return;
    if (!isAdmin) {
        window.__pendingOrderOpen = { id, byDocId: !!byDocId };
        if (typeof toggleAdmin === 'function') toggleAdmin();
        setTimeout(() => { try { showTopAlert('🔐 فوت كإدارة لتشوف الطلب #' + id); } catch (e) {} }, 300);
        return;
    }
    let box = document.getElementById('order-details-modal');
    if (!box) {
        box = document.createElement('div');
        box.id = 'order-details-modal';
        box.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:100000;display:flex;align-items:flex-start;justify-content:center;overflow:auto;padding:16px;';
        box.onclick = e => { if (e.target === box) box.remove(); };
        document.body.appendChild(box);
    }
    const card = c => `<div dir="rtl" style="background:#fff;color:#1f2937;border-radius:16px;max-width:560px;width:100%;padding:16px;font-family:Tajawal,sans-serif;box-shadow:0 20px 50px rgba(0,0,0,.3);">${c}</div>`;
    box.innerHTML = card('<p style="text-align:center;margin:30px 0;">⏳ عم جيب الطلب...</p>');
    try {
        let doc = null;
        if (byDocId) {
            const d = await db.collection('orders').doc(id).get();
            if (d.exists) doc = d;
        } else {
            const snap = await db.collection('orders').where('orderId', '==', id).limit(1).get();
            if (!snap.empty) doc = snap.docs[0];
            else { const d = await db.collection('orders').doc(id).get(); if (d.exists) doc = d; }
        }
        if (!doc) { box.innerHTML = card(`<p style="text-align:center;">❌ ما لقيت الطلب #${escapeHtml(id)}</p><button onclick="document.getElementById('order-details-modal').remove()" style="width:100%;padding:10px;border:0;border-radius:10px;background:#475569;color:#fff;font-family:inherit;">سكّر</button>`); return; }
        const o = doc.data() || {};
        const docId = doc.id;
        const items = Array.isArray(o.items) ? o.items : [];
        const rate = Number(exchangeRate) || 89500;
        const total = Number(o.total || o.totalPrice) || 0;
        const phone = String(o.customerPhone || '').replace(/[^\d+]/g, '');
        const waPhone = phone.replace(/^\+/, '').replace(/^0/, '961');
        const when = o.timestamp && typeof o.timestamp.toDate === 'function' ? o.timestamp.toDate().toLocaleString('ar-LB') : '';
        const loc = /^https:\/\//.test(String(o.customerLocation || '')) ? String(o.customerLocation) : '';
        const row = (label, val) => val ? `<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px dashed #e5e7eb;"><b style="min-width:95px;color:#6b7280;">${label}</b><span style="flex:1;">${val}</span></div>` : '';
        const confirmed = o.status === 'confirmed';
        box.innerHTML = card(`
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
                <h3 style="margin:0;">🛒 طلب #${escapeHtml(o.orderId || docId)}</h3>
                <button onclick="document.getElementById('order-details-modal').remove()" style="background:#ef4444;color:#fff;border:0;border-radius:8px;padding:4px 12px;cursor:pointer;">✕</button>
            </div>
            <div style="background:${confirmed ? '#dcfce7' : '#fef3c7'};border-radius:10px;padding:8px 12px;margin-bottom:10px;font-weight:bold;">
                ${confirmed ? '✔️ مؤكد (انخصم المخزون)' : '⏳ بانتظار التأكيد'}
            </div>
            ${window.OrderStatus ? OrderStatus.controlsHtml(docId, o) : ''}
            <div id="od-rating"></div>
            ${row('📞 الزبون', phone ? `<a href="tel:${escapeHtml(phone)}" style="direction:ltr;display:inline-block;">${escapeHtml(phone)}</a>` : '')}
            ${row('🕒 وقت الطلب', escapeHtml(when))}
            ${row('🚚 التوصيل', escapeHtml([o.deliveryDate, o.deliveryTime].filter(x => x && x !== 'غير محدد').join(' — ')))}
            ${row('🏠 العنوان', escapeHtml(o.manualAddress || ''))}
            ${row('📍 الموقع', loc ? `<a href="${escapeHtml(loc)}" target="_blank" rel="noopener">افتح عالخريطة 🗺️</a>` : '')}
            ${row('💳 الدفع', escapeHtml(o.payment || ''))}
            ${row('📝 ملاحظات', escapeHtml(o.orderNotes || ''))}
            <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:.95rem;">
                <thead><tr style="background:#f3f4f6;"><th style="padding:6px;text-align:right;">الصنف</th><th style="padding:6px;">الكمية</th><th style="padding:6px;">السعر</th></tr></thead>
                <tbody>${items.map(it => {
                    const q = Number(it.quantity != null ? it.quantity : it.qty) || 1;
                    const p = Number(it.price) || 0;
                    return `<tr style="border-bottom:1px solid #f1f5f9;"><td style="padding:6px;">${escapeHtml(it.name || it.barcode || '')}</td><td style="padding:6px;text-align:center;font-weight:bold;">${q}</td><td style="padding:6px;text-align:center;direction:ltr;">$${(p * q).toFixed(2)}</td></tr>`;
                }).join('')}</tbody>
            </table>
            <div style="margin-top:10px;background:#111827;color:#fff;border-radius:12px;padding:10px 14px;display:flex;justify-content:space-between;font-size:1.1rem;font-weight:bold;">
                <span>المجموع (${items.length} صنف)</span>
                <span style="direction:ltr;">$${total.toFixed(2)} · ${(Math.round(total * rate / 500) * 500).toLocaleString()} ل.ل</span>
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
                ${confirmed ? '' : `<button onclick="confirmWebOrder(${jsArg(docId)}).then(()=>openOrderDetails(${jsArg(docId)}, true))" style="grid-column:1/-1;background:#16a34a;color:#fff;border:0;border-radius:10px;padding:12px;font-size:1rem;font-weight:bold;cursor:pointer;font-family:inherit;">✅ تأكيد وخصم من المخزون</button>`}
                ${waPhone ? `<a href="https://wa.me/${escapeHtml(waPhone)}?text=${encodeURIComponent('مرحباً، معك Stop & Shop بخصوص طلبك رقم #' + (o.orderId || '') + '\nتابع طلبك من هون: ' + new URL('track.html?t=' + docId, location.href).href)}" target="_blank" rel="noopener" style="background:#25d366;color:#fff;border-radius:10px;padding:10px;text-align:center;text-decoration:none;font-weight:bold;">💬 واتساب الزبون</a>` : ''}
                ${phone ? `<a href="tel:${escapeHtml(phone)}" style="background:#2563eb;color:#fff;border-radius:10px;padding:10px;text-align:center;text-decoration:none;font-weight:bold;">📞 اتصال</a>` : ''}
                <button onclick="printArchiveOrder(${jsArg(docId)})" style="background:#334155;color:#fff;border:0;border-radius:10px;padding:10px;cursor:pointer;font-family:inherit;font-weight:bold;">🖨️ طباعة</button>
                <button onclick="document.getElementById('order-details-modal').remove()" style="background:#e5e7eb;color:#111;border:0;border-radius:10px;padding:10px;cursor:pointer;font-family:inherit;">سكّر</button>
            </div>`);
        // ⭐ تقييم الزبون (إذا الطلب وصل)
        if (o.delivery && o.delivery.status === 'delivered') {
            db.collection('order_ratings').doc(docId).get().then(r => {
                const el = document.getElementById('od-rating');
                if (!el) return;
                if (!r.exists) { el.innerHTML = '<div style="font-size:.85rem;color:#64748b;margin:6px 0;">⭐ الزبون لسا ما قيّم</div>'; return; }
                const rd = r.data() || {};
                el.innerHTML = `<div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:8px 12px;margin:6px 0;">
                    <b>⭐ تقييم الزبون:</b> <span style="color:#f59e0b;font-size:1.1rem;">${starsHtml(Math.max(1, Math.min(5, Number(rd.stars) || 0)))}</span>
                    ${rd.comment ? `<div style="font-size:.9rem;">💬 ${escapeHtml(rd.comment)}</div>` : ''}</div>`;
            }).catch(() => {});
        }
    } catch (e) {
        console.error('openOrderDetails', e);
        box.innerHTML = card(`<p style="text-align:center;">⚠️ ما قدرت جيب الطلب: ${escapeHtml(e.message || e)}</p><button onclick="document.getElementById('order-details-modal').remove()" style="width:100%;padding:10px;border:0;border-radius:10px;background:#475569;color:#fff;font-family:inherit;">سكّر</button>`);
    }
}
window.openOrderDetails = openOrderDetails;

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
const starsHtml = n => '★'.repeat(n) + '<span style="color:#d1d5db;">' + '★'.repeat(5 - n) + '</span>';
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

function orderConfirmButtonHtml(order, rawId) {
    const viewBtn = `<button onclick="openOrderDetails(${jsArg(rawId)}, true)" style="background: #2563eb; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">👁️ عرض</button>`;
    if (order && order.status === 'confirmed') {
        return viewBtn + `<span style="color:#27ae60; font-weight:bold; margin-left:5px;">✔️ مؤكد</span>`;
    }
    return viewBtn + `<button onclick="confirmWebOrder(${jsArg(rawId)})" style="background: #27ae60; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">✅ تأكيد وخصم</button>`;
}
// متغير عالمي لحفظ رابط الواتساب واستخدامه لاحقاً
window.currentWhatsAppUrl = "";

async function checkout() {
    if (cart.length === 0) return;

    // --- إضافة: التحقق من حالة المتجر قبل البدء (8 صباحاً - 10 مساءً) ---
    const currentHour = new Date().getHours();
    if (currentHour < 8 || currentHour >= 22) {
        alert("نعتذر منك، المتجر مغلق الآن. يمكنك الطلب غداً بدءاً من الساعة 8:00 صباحاً.");
        return;
    }
    // -------------------------------------------------------

    // --- إضافة: طلب رقم الهاتف لحفظ النقاط دون حذف أسطرك ---
    const phoneInput = document.getElementById('cart-phone');
    const customerPhoneRaw = (phoneInput && phoneInput.value.trim()) || prompt("يرجى إدخال رقم هاتفك لحفظ نقاط الولاء:");
    if (!customerPhoneRaw) {
        if (phoneInput) { phoneInput.focus(); phoneInput.style.borderColor = '#c8102e'; }
        return alert("الرقم ضروري لحفظ نقاطك وتأكيد الطلب!");
    }
    const customerPhone = cleanPhone(customerPhoneRaw);
    if (!isValidPhone(customerPhone)) {
        if (phoneInput) { phoneInput.focus(); phoneInput.style.borderColor = '#c8102e'; }
        return alert("رقم الهاتف غير صحيح! اكتب الرقم بالأرقام فقط (مثال: 81123456).");
    }
    try { localStorage.setItem('stopshop_customer_phone', customerPhone); } catch (e) {}
    // -------------------------------------------------------

    // --- إضافة: جلب ملاحظات الطلب من الحقل ---
    const orderNotes = (document.getElementById('order-notes') ? document.getElementById('order-notes').value : "").slice(0, 500);
    // -------------------------------------------------------

    // --- إضافة: جلب تاريخ ووقت التوصيل المفضل ---
    const deliveryDate = String(document.getElementById('delivery-date') ? document.getElementById('delivery-date').value : "غير محدد").slice(0, 30);
    const deliveryTime = String(document.getElementById('delivery-time') ? document.getElementById('delivery-time').value : "غير محدد").slice(0, 30);
    // -------------------------------------------------------

    // --- إضافة: جلب الموقع الجغرافي (رابط الخريطة) ---
    const customerLocation = String(document.getElementById('location-url') ? document.getElementById('location-url').value : "").slice(0, 300);
    const manualAddress = String(document.getElementById('customer-address') ? document.getElementById('customer-address').value : "غير محدد").slice(0, 300);
    // -------------------------------------------------------

    // --- إضافة: التحقق من ساعات العمل (8 صباحاً - 10 مساءً) ---
    if (deliveryTime !== "غير محدد") {
        const hour = parseInt(deliveryTime.split(':')[0]);
        if (hour < 8 || hour >= 22) {
            alert("نعتذر، خدمة التوصيل في Stop & Shop متوفرة من 8:00 صباحاً حتى 10:00 مساءً فقط.");
            return;
        }
    }
    // -------------------------------------------------------

    const totalUsd = Math.round((parseFloat(document.getElementById('total-usd').innerText) || 0) * 100) / 100;
    const payment = String(document.getElementById('payment-choice').value || '').slice(0, 50);
    
    // تعريف المتغيرات المطلوبة للرسالة وقاعدة البيانات
    const orderId = "SS" + Date.now().toString().slice(-6);
    const pointsEarned = Math.floor(totalUsd / 5); 

    try {
        // تحسين: تغيير نص زر الدفع لإشعار الزبون بالانتظار
        const checkoutBtn = document.querySelector('.checkout-btn'); // افترضنا وجود هذا الكلاس
        if(checkoutBtn) checkoutBtn.innerText = "جاري الحفظ... ⏳";

        // حفظ الطلب في Firebase - نفس أسطرك الأصلية (أضفنا الموقع الجغرافي)
        const orderRef = await db.collection("orders").add({
            orderId: orderId,
            customerPhone: customerPhone, // حفظ الرقم مع الطلب
            orderNotes: orderNotes,       // حفظ الملاحظات في قاعدة البيانات
            deliveryDate: deliveryDate,   // حفظ تاريخ التوصيل
            deliveryTime: deliveryTime,   // حفظ وقت التوصيل
            customerLocation: customerLocation, // حفظ رابط الخريطة
            manualAddress: manualAddress,       // حفظ العنوان المكتوب
            total: totalUsd,
            totalPrice: totalUsd,
            // نرسل الحقول الضرورية بس (القواعد بترفض الطلبات الكبيرة/الغريبة)
            items: cart.slice(0, 200).map(item => {
                const out = {
                    id: String(item.id || '').slice(0, 100),
                    barcode: String(item.barcode || '').slice(0, 60),
                    name: String(item.name || '').slice(0, 150),
                    price: Number(item.price) || 0,
                    quantity: Math.max(1, parseInt(item.quantity != null ? item.quantity : item.qty, 10) || 1)
                };
                if (item.priceLBP) out.priceLBP = Number(item.priceLBP) || 0;
                return out;
            }),
            points: pointsEarned,
            date: firebase.firestore.FieldValue.serverTimestamp(),
            timestamp: firebase.firestore.FieldValue.serverTimestamp(),
            payment: payment
        });

        // 🔔 إشعار فوري لتلفون صاحب المحل (حتى لو التطبيق مسكّر)
        if (window.PushClient) PushClient.notifyOrder({ orderId, total: totalUsd, phone: customerPhone, count: cart.length });

        // 🛵 تتبّع الطلب (متل Toters): رقم الطلب السرّي = رقم المستند (20 حرف عشوائي)
        const trackId = orderRef.id;
        const trackUrl = new URL('track.html?t=' + trackId, location.href).href;
        try {
            const mine = JSON.parse(localStorage.getItem('stopshop_my_orders') || '[]').filter(x => x && x.t !== trackId);
            // موقع الزبون (إذا حدّدو) بيضل عالتلفون تبعو بس، لحتى الخريطة تبيّن 🏠 والمسافة
            const ll = String(customerLocation || '').match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
            const entry = { t: trackId, o: orderId, at: Date.now(), total: totalUsd, n: cart.length };
            if (ll) entry.dest = [parseFloat(ll[1]), parseFloat(ll[2])];
            mine.unshift(entry);
            localStorage.setItem('stopshop_my_orders', JSON.stringify(mine.slice(0, 10)));
        } catch (e) {}
        try { if (window.PushClient) PushClient.bindTracking(trackId, false).catch(() => {}); } catch (e) {}
        const stl = document.getElementById('success-track-link');
        if (stl) { stl.href = trackUrl; stl.style.display = 'block'; }

        // 🔐 النقاط ما بقت تنضاف من متصفح الزبون: بتنضاف لما الإدارة تأكّد الطلب (confirmWebOrder)
        let totalPointsNow = 0;
        try { totalPointsNow = await getCustomerPoints(customerPhone); } catch (e) { totalPointsNow = 0; }

        const trackingLink = trackUrl;

        let msg = `🛒 *طلب جديد من Stop & Shop*\n`;
        msg += `🔖 *رقم الطلب:* #${orderId}\n`;
        msg += `📞 *رقم الزبون:* ${customerPhone}\n`; // إضافة الرقم للرسالة
        msg += `--------------------------\n`;
        cart.forEach((item, i) => {
            msg += `${i + 1}- ${item.name} (الكمية: ${item.quantity})\n`;
        });
        msg += `--------------------------\n`;
        
        // --- إضافة: موعد التوصيل والعنوان للرسالة ---
        msg += `📅 *موعد التوصيل:* ${deliveryDate} | ${deliveryTime}\n`;
        msg += `📍 *العنوان:* ${manualAddress}\n`;
        if (customerLocation) {
            msg += `🗺️ *رابط الموقع:* ${customerLocation}\n`;
        }
        msg += `--------------------------\n`;

        // --- إضافة: إدراج الملاحظات في رسالة الواتساب إذا وجدت ---
        if (orderNotes.trim() !== "") {
            msg += `📝 *ملاحظات الطلب:* ${orderNotes}\n`;
            msg += `--------------------------\n`;
        }
        // -------------------------------------------------------

        msg += `💰 *الإجمالي:* $${totalUsd}\n`;
        msg += `💳 *الدفع:* ${payment}\n`;
        msg += `✨ *نقاط هذا الطلب:* ${pointsEarned} نقطة (بتنضاف بعد تأكيد الطلب)\n`;
        msg += `🏆 *رصيدك الحالي:* ${totalPointsNow} نقطة\n\n`; // إظهار الرصيد الكلي
        msg += `📍 *لتتبع حالة طلبك اضغط هنا:*\n${trackingLink}`;

        const finalUrl = `https://wa.me/96181479786?text=${encodeURIComponent(msg)}`;
        window.currentWhatsAppUrl = finalUrl; 

        // 🛠️ الفحص الذكي لطريقة الدفع:
        if (payment === "عن طريق Whish Money") {
            // 1. إظهار المودال فوراً ليثبت على الشاشة ويظهر رقم المحفظة بوضوح دون تصفير السلة
            const modal = document.getElementById('whish-payment-modal');
            if(modal) modal.style.display = 'flex';
            
            const numDisplay = document.getElementById('whish-num-display');
            if(numDisplay) {
                const numberToCopy = numDisplay.innerText;
                navigator.clipboard.writeText(numberToCopy).catch(err => {
                    console.error("فشل النسخ التلقائي: ", err);
                });
            }

            // تعديل دالة زر الويش بداخل المودال ديناميكياً لتشمل التوجيه المباشر بعد الضغط والتصفير
            const whishBtn = document.querySelector('#whish-payment-modal button[onclick="processWhishAndOpen()"]');
            if (whishBtn) {
                whishBtn.setAttribute("onclick", `
                    // نسخ الرقم احتياطياً عند الضغط
                    const num = document.getElementById('whish-num-display') ? document.getElementById('whish-num-display').innerText : '81479786';
                    navigator.clipboard.writeText(num);
                    
                    // فتح تطبيق الويش
                    if (typeof processWhishAndOpen === "function") processWhishAndOpen();
                    
                    // تحويل الطلب فوراً إلى الواتساب
                    setTimeout(() => {
                        if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
                            window.location.href = "${finalUrl}"; 
                        } else {
                            window.open("${finalUrl}", '_blank');
                        }
                    }, 1000);
                    
                    // إغلاق مودال الويش وإظهار النجاح والتنظيف
                    document.getElementById('whish-payment-modal').style.display = 'none';
                    const successModal = document.getElementById('success-modal');
                    if(successModal) successModal.style.display = 'flex';
                `);
            }

            // تصفير وتنظيف الحقول النصية فقط استعداداً للطلب القادم، مع إبقاء السلة لحين ضغط الزر
            localStorage.setItem('last_order', JSON.stringify(cart));
            const successIdDisplay = document.getElementById('success-order-id');
            if(successIdDisplay) successIdDisplay.innerText = "رقم الطلب: #" + orderId;

            setTimeout(() => {
                cart = [];
                updateCartCount();
                renderCartItems();
                updateRewardProgress();
                localStorage.removeItem('stop_shop_cart');
                if (document.getElementById('order-notes')) document.getElementById('order-notes').value = "";
                if (document.getElementById('delivery-date')) document.getElementById('delivery-date').value = "";
                if (document.getElementById('delivery-time')) document.getElementById('delivery-time').value = "";
                if (document.getElementById('location-url')) document.getElementById('location-url').value = "";
                if(checkoutBtn) checkoutBtn.innerText = "إتمام الطلب";
            }, 500);

            return; // إيقاف تنفيذ الأسطر التالية لمنع الفتح التلقائي المتعارض!

        } else {
            // 🛵 متل Toters: الطلب انحفظ وصاحب المحل وصلو إشعار، فمنفتح للزبون صفحة "تتبّع طلبي"
            // (رسالة الواتساب صارت اختيارية: زر "ابعت نسخة عالواتساب" بصفحة التتبّع)
            try { sessionStorage.setItem('stopshop_wa_' + trackId, finalUrl); } catch (e) {}
            setTimeout(() => { window.location.href = trackUrl + '&new=1'; }, 400);
        }

        localStorage.setItem('last_order', JSON.stringify(cart));

        const successIdDisplay = document.getElementById('success-order-id');
        if(successIdDisplay) successIdDisplay.innerText = "رقم الطلب: #" + orderId;
        
        const successModal = document.getElementById('success-modal');
        if(successModal) successModal.style.display = 'flex';

        cart = [];
        updateCartCount();
        renderCartItems();
        updateRewardProgress();
        localStorage.removeItem('stop_shop_cart');
        
        if (document.getElementById('order-notes')) document.getElementById('order-notes').value = "";
        if (document.getElementById('delivery-date')) document.getElementById('delivery-date').value = "";
        if (document.getElementById('delivery-time')) document.getElementById('delivery-time').value = "";
        if (document.getElementById('location-url')) document.getElementById('location-url').value = "";

        if(checkoutBtn) checkoutBtn.innerText = "إتمام الطلب";

    } catch (e) {
        console.error("Firebase Error:", e);
        alert("فشل في حفظ الطلب: " + e.message);
        const checkoutBtn = document.querySelector('.checkout-btn');
        if(checkoutBtn) checkoutBtn.innerText = "إتمام الطلب";
    }
}
function processWhishAndOpen() {
    // 🛠️ تم تعديل الترتيب: نقوم بنسخ الرقم المعروض أولاً لضمان بقائه في ذاكرة الهاتف قبل إخفاء الواجهة
    const numDisplay = document.getElementById('whish-num-display');
    if (numDisplay) {
        const numberToCopy = numDisplay.innerText;
        navigator.clipboard.writeText(numberToCopy).catch(err => {
            console.error("فشل النسخ: ", err);
        });
    }

    // إخفاء الواجهة (تم تأخيرها جزءاً من الثانية لضمان إتمام عمليات النسخ والقراءة بنجاح)
    setTimeout(function() {
        document.getElementById('whish-payment-modal').style.display = 'none';
    }, 300);

    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) {
        // محاولة فتح التطبيق (🛠️ تم تصحيح الرابط إلى الرابط الرسمي المعتمد whishmoney:// ليفتح التطبيق فوراً)
        window.location.href = "whishmoney://";

        // إذا لم يفتح التطبيق خلال ثانية واحدة، فهذا يعني أنه غير موجود
        // سنقوم بتحويله فوراً للواتساب لتجنب رسالة الخطأ في Safari
        let checkApp = setTimeout(function() {
            window.location.href = window.currentWhatsAppUrl;
        }, 1500);

        // إذا نجح فتح التطبيق، المتصفح سيتوقف عن تشغيل الـ Script في الخلفية غالباً
        window.onblur = function() {
            clearTimeout(checkApp); // إلغاء التحويل التلقائي إذا خرج المستخدم من المتصفح للتطبيق
        };
    } else {
        window.open(window.currentWhatsAppUrl, '_blank');
    }
}

function closeWhishModal() {
    document.getElementById('whish-payment-modal').style.display = 'none';
}

// --- 2. عداد مبيعات اليوم (لوحة التحكم) - يقرأ 'total' المالي فقط ---
function loadSalesStats() {
    const todayStr = new Date().toLocaleDateString('en-CA');
    // توفير القراءات: طلبات اليوم فقط بدل كل الطلبات من أول يوم، ومستمع واحد فقط
    if (window.__salesStatsUnsub) window.__salesStatsUnsub();
    const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);

    window.__salesStatsUnsub = db.collection("orders")
      .where("date", ">=", firebase.firestore.Timestamp.fromDate(startOfToday))
      .onSnapshot((snapshot) => {
        let dailyMoneyTotal = 0; 
        
        snapshot.forEach(doc => {
            const data = doc.data();
            if (data.date && data.total) {
                const orderDate = data.date.toDate().toLocaleDateString('en-CA');
                if (orderDate === todayStr) {
                    dailyMoneyTotal += parseFloat(data.total); // يجمع المبالغ المالية فقط
                }
            }
        });
        
        const salesElem = document.getElementById('stat-total-sales');
        if (salesElem) {
            salesElem.innerText = "$ " + dailyMoneyTotal.toFixed(2);
            
            // تأثير وميض خفيف للتأكيد على التحديث
            const card = document.getElementById('sales-card');
            if (card) {
                card.style.transform = "scale(1.05)";
                setTimeout(() => { card.style.transform = "scale(1)"; }, 300);
            }
        }
    });
}

// --- 3. شريط التقدم (Progress Bar) - يعتمد على سلة المشتريات الحالية فقط ---
function checkCartMilestone() {
    const totalUsd = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const progressBar = document.getElementById('progress-bar');
    const progressText = document.getElementById('progress-text');
    const progressHint = document.getElementById('progress-hint');
    const container = document.getElementById('progress-container');

    if (totalUsd > 0) {
        if (container) container.style.display = 'block';
        let percentage = Math.min((totalUsd / 50) * 100, 100);
        
        if (progressBar) progressBar.style.width = percentage + "%";
        if (progressText) progressText.innerText = Math.floor(percentage) + "%";

        if (totalUsd < 50) {
            const remaining = (50 - totalUsd).toFixed(2);
            if (progressHint) progressHint.innerHTML = `🛍️ باقي لك <span style="color:#c0392b">$${remaining}</span> لتصبح زبوناً مميزاً!`;
            if (progressBar) progressBar.style.background = "linear-gradient(90deg, #c0392b, #e74c3c)";
            
            // إعادة ضبط الحالة إذا نقص المبلغ عن 50$ (حذف منتج مثلاً)
            sessionStorage.removeItem('celebrated');
        } else {
            if (progressHint) progressHint.innerHTML = "🎊 مبروك! لقد وصلت لهدف التميز في Stop & Shop";
            if (progressBar) progressBar.style.background = "linear-gradient(90deg, #27ae60, #2ecc71)";

            // إطلاق الاحتفال إذا لم يتم الاحتفال بعد في هذه الجلسة
            if (!sessionStorage.getItem('celebrated')) {
                launchConfetti();
                sessionStorage.setItem('celebrated', 'true');
            }
        }
    } else {
        if (container) container.style.display = 'none';
    }
}

// دالة إطلاق القصاصات الورقية
function launchConfetti() {
    var duration = 3 * 1000;
    var end = Date.now() + duration;

    (function frame() {
        confetti({
            particleCount: 5,
            angle: 60,
            spread: 55,
            origin: { x: 0 },
            colors: ['#c0392b', '#ffffff', '#27ae60'] // ألوان المحل (أحمر، أبيض، أخضر)
        });
        confetti({
            particleCount: 5,
            angle: 120,
            spread: 55,
            origin: { x: 1 },
            colors: ['#c0392b', '#ffffff', '#27ae60']
        });

        if (Date.now() < end) {
            requestAnimationFrame(frame);
        }
    }());
}
// 7. إدارة المسؤول (Firebase CRUD)
// 7. إدارة المسؤول (Firebase CRUD)

// دالة حذف المنتج المحسنة والمعالجة لملفات الـ CSV المستوردة
async function deleteProduct(id) {
    if (confirm("هل أنت متأكد من حذف هذا المنتج نهائياً من قاعدة البيانات؟")) {
        try {
            // 1. البحث عن تفاصيل المنتج داخل المصفوفة المحلية
            const targetProduct = products.find(p => p.id === id);
            
            // تعيين معرّف افتراضي للمستند
            let docId = id;
            if (targetProduct && targetProduct.barcode) {
                docId = targetProduct.barcode;
            }

            console.log("محاولة أولى: الحذف المباشر للمستند باستخدام ID:", docId);
            
            // محاولة الحذف المباشر (للمنتجات التي تتطابق أسماؤها مع الباركود أو الـ ID)
            try {
                await db.collection("products").doc(String(docId)).delete();
                adminEditsSet(adminEditsGet().filter(e => e.docId !== String(docId) && e.docId !== String(id)));
                markProductDeleted(docId);
                if (id && String(id) !== String(docId)) markProductDeleted(id);
            } catch (e) {
                console.log("المحاولة المباشرة لم تحذف من السيرفر، الانتقال للفحص العميق...");
            }

            // 🔥 الضربة القاضية (البحث الشرطي في السيرفر لضمان عدم العودة بعد التحديث):
            // إذا كان للمنتج باركود أو اسم، سنبحث عنه في السيرفر مباشرة لنجد المستند الحقيقي ونمسحه
            if (targetProduct) {
                let query = db.collection("products");
                let hasQuery = false;

                if (targetProduct.barcode && targetProduct.barcode.trim() !== "") {
                    query = query.where("barcode", "==", targetProduct.barcode.trim());
                    hasQuery = true;
                } else if (targetProduct.name && targetProduct.name.trim() !== "") {
                    query = query.where("name", "==", targetProduct.name.trim());
                    hasQuery = true;
                }

                if (hasQuery) {
                    const serverSnapshot = await query.get();
                    if (!serverSnapshot.empty) {
                        const batch = db.batch();
                        serverSnapshot.forEach(doc => {
                            console.log("تم العثور على المستند الحقيقي على السيرفر وحذفه:", doc.id);
                            batch.delete(doc.ref);
                            markProductDeleted(doc.id, batch);
                        });
                        // تنفيذ الحذف الجماعي الفعلي على السيرفر
                        await batch.commit();
                    }
                }
            }

            // 2. التحديث الفوري للمصفوفات المحلية بداخل المتصفح (كودك الأصلي)
            products = products.filter(p => p.id !== id);
            if (typeof activeFilteredProducts !== 'undefined') {
                activeFilteredProducts = activeFilteredProducts.filter(p => p.id !== id);
            }
            
            // 3. إعادة رسم الشاشة بناءً على العداد الحالي (كودك الأصلي)
            if (typeof activeFilteredProducts !== 'undefined' && typeof displayedProductsCount !== 'undefined') {
                displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
            } else {
                displayProducts(products);
            }
            
            // 4. تحديث الإحصائيات لوحة التحكم إذا كنت المسؤول (كودك الأصلي)
            if (isAdmin && typeof updateDashboardStats === "function") {
                updateDashboardStats();
            }
            
            alert("تم حذف المنتج بنجاح وأبديّاً من قاعدة البيانات! 🗑️");
        } catch (error) {
            console.error("خطأ أثناء الحذف الصارم:", error);
            alert("فشل حذف المنتج من السيرفر: " + error.message);
        }
    }
}
async function hashPassword(string) {
    // نقوم بتنظيف الكلمة من أي مسافات زائدة قبل التشفير
    const trimmedString = string.trim(); 
    const utf8 = new TextEncoder().encode(trimmedString);
    const hashBuffer = await crypto.subtle.digest('SHA-256', utf8);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// 🔥 الدالة المحدثة لفتح النافذة المخفية بدلاً من الـ prompt دون حذف أكوادك الأصلية 🔥
function toggleAdmin() {
    const loginBtn = document.getElementById('login-btn');
    const dashboard = document.getElementById('admin-dashboard');
    
    if (isAdmin) {
        isAdmin = false;
        document.getElementById('add-product-form').style.display = 'none';
        dashboard.style.display = 'none'; 
        loginBtn.innerHTML = '<i class="fas fa-user"></i> دخول';
        
        // 🛠️ تعديل أمان وسرعة: إزالة أزرار "عرض المزيد" الخاصة بالمخزن عند الخروج لتخفيف الوزن
        const existingAdminBtn = document.getElementById('admin-load-more-btn');
        if (existingAdminBtn) existingAdminBtn.remove();
        
        // تفريغ محتوى جدول المخزن تماماً من الذاكرة لمنع ثقل المتصفح بعد الخروج
        const tbody = document.getElementById('inventory-table-body');
        if (tbody) tbody.innerHTML = '';

        // إعادة تصفير عداد الشاشة الرئيسية وعرض المنتجات بالتجزئة الآمنة (50 منتج فقط فورا)
        displayedProductsCount = 50;
        if (typeof activeFilteredProducts !== 'undefined' && activeFilteredProducts.length > 0) {
            displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
        } else {
            displayProducts(products.slice(0, displayedProductsCount));
        }
        return;
    }

    // بدلاً من الـ prompt، نقوم بإظهار النافذة المخفية الاحترافية
    const input = document.getElementById('secure-admin-input');
    const modal = document.getElementById('secure-password-modal');
    // النافذة جوّا الـ header (فيه blur) فكانت تنقص وتطلع فوق: منقلها لآخر الصفحة لتطلع بالنص
    [modal, document.getElementById('admin-opening-toast')].forEach(el => {
        if (el && el.parentElement !== document.body) document.body.appendChild(el);
    });
    modal.style.display = 'flex';
    input.value = '';
    input.type = 'password';
    setSecureAdminError('');
    setTimeout(() => input.focus(), 50);
}

// دالة إغلاق النافذة عند الضغط على إلغاء
function closeSecureModal() {
    if (secureAdminBusy) return;
    document.getElementById('secure-password-modal').style.display = 'none';
}

function setSecureAdminError(msg) {
    const el = document.getElementById('secure-admin-error');
    if (el) el.textContent = msg || '';
    if (msg) {
        const box = document.querySelector('#secure-password-modal .sp-box');
        if (box) { box.classList.remove('sp-shake'); void box.offsetWidth; box.classList.add('sp-shake'); }
    }
}

// دالة التحقق والمعالجة (تضم كافة أكوادك الأصلية الحالية للتشفير والفايربيس والإحصائيات)
// 🔐 تحقق موحّد: أول شي حساب المتجر (Firebase)، بعدين الرمز المحفوظ مشفّر بـ secure/pins
// (ما في ولا كلمة سر مكتوبة بالكود)
async function verifyStaffPin(kind, pin, label) {
    if (!pin) return false;
    if (!window.AuthGate) { alert('ملف auth-gate.js ناقص'); return false; }
    try {
        await AuthGate.require({ title: label + ' — Stop & Shop', cancelable: true });
    } catch (e) {
        return false; // أُلغي تسجيل الدخول
    }
    return await AuthGate.checkPin(kind, pin, label);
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

let secureAdminBusy = false;
async function submitSecureAdmin() {
    if (secureAdminBusy) return;
    const password = document.getElementById('secure-admin-input').value;
    if (!password) return;

    const okBtn = document.getElementById('secure-admin-ok');
    const input = document.getElementById('secure-admin-input');
    secureAdminBusy = true;
    if (okBtn) { okBtn.disabled = true; okBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> لحظة...'; }
    setSecureAdminError('');
    let ok = false;
    try {
        ok = await verifyStaffPin('admin', password, 'لوحة الإدارة');
    } catch (e) {
        console.warn(e);
    } finally {
        secureAdminBusy = false;
        if (okBtn) { okBtn.disabled = false; okBtn.textContent = 'دخول'; }
    }
    if (ok) {
        document.getElementById('secure-password-modal').style.display = 'none';
        enterAdminMode();
    } else {
        setSecureAdminError('❌ الرمز غلط، جرّب مرة تانية');
        input.value = '';
        input.focus();
    }
}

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
        if (typeof adminDisplayedCount !== 'undefined') adminDisplayedCount = 50;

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


function resetForm() {
    document.getElementById('edit-product-id').value = "";
    document.getElementById('new-name').value = "";
    document.getElementById('new-price').value = "";
    document.getElementById('new-image').value = "";
    resetPhotoPreview();
    document.getElementById('new-barcode').value = "";
    document.getElementById('form-title').innerText = "إضافة منتج جديد";

    // تصفير الخانات بالمعرفات الحقيقية الموجودة في الـ HTML الخاص بك
    if(document.getElementById('product-cost-input')) document.getElementById('product-cost-input').value = ""; 
    if(document.getElementById('product-cost-lbp-input')) document.getElementById('product-cost-lbp-input').value = "";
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
    const costPrice = costPriceInput ? Math.max(0, parseFloat(costPriceInput.value) || 0) : 0;

    const currentExchangeRate = typeof exchangeRate === "number" && exchangeRate > 0 ? exchangeRate : 1;
    const priceLBPInput = document.getElementById('new-price-lbp');
    const priceLBP = priceLBPInput && priceLBPInput.value
        ? Math.max(0, parseFloat(priceLBPInput.value.replace(/,/g, '')) || 0)
        : Math.round((price * currentExchangeRate) / 500) * 500;

    if (!name || isNaN(price)) {
        alert("أكمل البيانات (الاسم والسعر)! ");
        return;
    }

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
        category,
        image,
        barcode: finalBarcode,
        isOutOfStock: isOutOfStock || (safeStock <= 0),
        stock: safeStock,
        oldPrice,
        unitType,
        linkedPieceId: unitType === 'box' ? linkedPieceId : '',
        piecesPerBox: unitType === 'box' ? piecesPerBox : 0,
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
// =========================================================
// 💾 تعديلات ناطرة: إذا حصة Firebase خالصة أو النت مقطوع، التعديل بينحفظ عالجهاز وبيرتفع لحالو
// كل تعديل لحالو وبالدور، ومعو رقم (uid) بينكتب عالصنف، فإذا انعادت المحاولة ما بينحسب مرتين.
// الكمية بتنحفظ كفرق (+/-) مش كرقم، حتى ما يضيع اللي انباع بين الحفظ والرفع.
// =========================================================
const ADMIN_EDITS_KEY = 'stopshop_admin_edits_v1';
let adminEditsBusy = false, adminEditsWaitUntil = 0;
function adminEditsGet() { try { return JSON.parse(localStorage.getItem(ADMIN_EDITS_KEY) || '[]'); } catch (e) { return []; } }
function adminEditsSet(list) {
    try { localStorage.setItem(ADMIN_EDITS_KEY, JSON.stringify(list)); } catch (e) { return false; }
    renderAdminEdits();
    return true;
}
function adminEditsPending(docId) { return adminEditsGet().some(e => e.docId === String(docId)); }
function adminEditSame(a, b) {
    const n = v => (v === undefined || v === null || v === '' || v === 0 || v === false) ? '' : v;
    return JSON.stringify(n(a)) === JSON.stringify(n(b));
}
// القائمة المعروضة: نسخة السحابة + التعديلات الناطرة
function overlayAdminEdits(list) {
    const q = adminEditsGet();
    if (!q.length || productsSource !== 'full') return list;
    const by = new Map(list.map((p, i) => [String(p.id), i]));
    const out = list.slice();
    q.forEach(e => {
        if (by.has(e.docId)) out[by.get(e.docId)] = { ...out[by.get(e.docId)], ...e.fields };
        else if (e.isNew) { by.set(e.docId, out.length); out.push({ ...e.fields, id: e.docId, stock: e.newStock, isOutOfStock: e.outFlag || e.newStock <= 0 }); }
    });
    return out;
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

// بترجع بيانات الصنف بعد الكتابة، أو null إذا كان مرفوع من قبل، أو 'gone' إذا الصنف انمحى
function commitAdminEdit(e) {
    const ref = db.collection('products').doc(e.docId);
    return db.runTransaction(async tx => {
        const snap = await tx.get(ref);
        const cur = snap.exists ? (snap.data() || {}) : null;
        if (cur && cur.adminEditId === e.uid) return null;
        if (!cur && !e.isNew) return 'gone';
        const out = { ...e.fields, id: e.docId, adminEditId: e.uid, ...productStamp() };
        if (e.stockAbs !== null || e.stockDelta || e.outChanged || !cur) {
            const base = e.stockAbs !== null ? e.stockAbs : Math.max(0, Number(cur && cur.stock) || 0);
            out.stock = Math.max(0, base + e.stockDelta);
            out.isOutOfStock = (e.outChanged && e.outFlag) || out.stock <= 0;
        }
        if (e.damaged > 0) out.damagedCount = Math.max(0, Number(cur && cur.damagedCount) || 0) + e.damaged;
        if (e.received) out.lastReceivedAt = Date.now();
        tx.set(ref, out, { merge: true });
        return out;
    });
}

async function flushAdminEdits(manual) {
    if (adminEditsBusy || !adminEditsGet().length) return;
    if (!manual && (!navigator.onLine || Date.now() < adminEditsWaitUntil)) return;
    if (!(window.AuthGate && AuthGate.isSignedIn())) return;
    adminEditsBusy = true;
    renderAdminEdits('⏳ عم نرفع...');
    const run = async () => {
        let ok = 0, why = '';
        const gone = [], skip = new Set();
        for (;;) {
            const e = adminEditsGet().find(x => !skip.has(x.docId));
            if (!e) break;
            try {
                const res = await Promise.race([commitAdminEdit(e), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 25000))]);
                if (res === 'gone') gone.push(e.name);
                else {
                    ok++;
                    if (res) { const { syncAt, ...rest } = res; try { ProductSync.putLocal(rest); } catch (err) {} }
                    if (res && e.push && webPushCanSend()) { try { webPushQueue({ ...e.push, already: true }); } catch (err) {} }
                }
                adminEditsSet(adminEditsGet().filter(x => x.uid !== e.uid));
            } catch (err) {
                console.warn('admin edit', e.docId, err);
                const msg = String((err && (err.code || '')) + ' ' + (err && err.message));
                if (/quota|exhausted|429/i.test(msg)) { adminEditsWaitUntil = Date.now() + 5 * 60 * 1000; why = 'حصة Firebase لسا خالصة (بترجع الساعة 10 الصبح)'; break; }
                if (/permission|denied|invalid/i.test(msg)) { skip.add(e.docId); why = `"${e.name}": ${err.message}`; continue; }
                why = 'النت مقطوع أو ضعيف';
                break;
            }
        }
        return { ok, why, gone };
    };
    let r = { ok: 0, why: '', gone: [] };
    try {
        // إذا لوحة الإدارة مفتوحة بصفحتين، وحدة بس بترفع
        if (navigator.locks) r = await navigator.locks.request('stopshop-admin-edits', { ifAvailable: true }, l => l ? run() : r);
        else r = await run();
    } catch (e) { console.warn('flush admin edits', e); }
    adminEditsBusy = false;
    renderAdminEdits(r.why ? '⚠️ ' + r.why : '', r.ok);
    if (r.gone.length) alert('⚠️ هالأصناف انمحت من السحابة قبل ما يرتفع تعديلها:\n' + r.gone.join('\n'));
}

let adminEditsNote = '';
function renderAdminEdits(note, okCount) {
    if (note !== undefined) adminEditsNote = note;
    const btns = document.querySelector('.admin-btns');
    if (!btns) return;
    let box = document.getElementById('admin-edits-box');
    if (!box) {
        box = document.createElement('div');
        box.id = 'admin-edits-box';
        btns.parentNode.insertBefore(box, btns);
    }
    const q = adminEditsGet();
    if (!q.length) {
        adminEditsNote = '';
        box.innerHTML = okCount ? `<div style="background:#dcfce7;border:1px solid #86efac;color:#166534;border-radius:10px;padding:10px 12px;margin:10px 0;font-weight:bold;">☁️ ارتفعت كل التعديلات الناطرة (${okCount}) ✓</div>` : '';
        return;
    }
    const esc = s => String(s || '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    const names = [...new Set(q.map(e => e.name))];
    box.innerHTML = `<div style="background:#fff7ed;border:1px solid #fdba74;color:#9a3412;border-radius:10px;padding:10px 12px;margin:10px 0;display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
        <span style="flex:1;min-width:200px;"><b>💾 ${q.length} تعديل محفوظ عالجهاز وناطر السحابة</b><br><small>${esc(names.slice(0, 6).join('، '))}${names.length > 6 ? ' ...' : ''}${adminEditsNote ? '<br>' + esc(adminEditsNote) : '<br>بيرتفعوا لحالهم، خلّي الصفحة مفتوحة'}</small></span>
        <button type="button" onclick="flushAdminEdits(true)" style="background:#ea580c;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:bold;cursor:pointer;">☁️ جرّب هلق</button></div>`;
}
document.addEventListener('DOMContentLoaded', () => {
    renderAdminEdits();
    setTimeout(flushAdminEdits, 15000);
    setInterval(flushAdminEdits, 60000);
});
window.addEventListener('online', () => setTimeout(flushAdminEdits, 4000));
window.addEventListener('storage', e => { if (e.key === ADMIN_EDITS_KEY) renderAdminEdits(); });

function editProduct(idOrBarcode) {
    if (!Array.isArray(products)) return;
    const product = products.find(
        p => p.id === idOrBarcode || p.barcode === idOrBarcode
    );
    if (!product) {
        console.warn("لم يتم العثور على المنتج:", idOrBarcode);
        return;
    }
    // نسخة الزوار ما فيها سعر الكلفة: ما منسمح بالتعديل قبل ما توصل نسخة الإدارة الكاملة (حتى ما تنمحى الكلفة)
    if (productsSource !== 'full' || !window.ProductSync || !ProductSync.size) {
        alert("⏳ عم يتحمّل كامل بيانات الأصناف للإدارة... جرّب بعد شوي");
        return;
    }

    const currentExchangeRate = typeof exchangeRate === "number" && exchangeRate > 0 ? exchangeRate : 1;

    if (document.getElementById('edit-product-id')) {
        document.getElementById('edit-product-id').value = product.id || product.barcode || '';
    }
    if (document.getElementById('new-name')) {
        document.getElementById('new-name').value = product.name || '';
    }
    if (document.getElementById('new-price')) {
        document.getElementById('new-price').value = product.price ?? '';
    }
    if (document.getElementById('new-category')) {
        document.getElementById('new-category').value = product.category || '';
    }
    if (document.getElementById('new-image')) {
        document.getElementById('new-image').value = product.image || '';
        resetPhotoPreview(product.image);
    }
    if (document.getElementById('new-barcode')) {
        document.getElementById('new-barcode').value = product.barcode || '';
    }
    if (document.getElementById('new-stock')) {
        document.getElementById('new-stock').value = product.stock ?? 0;
        // منحفظ الكمية وقت فتح التعديل: إذا ما غيّرتها بإيدك، منعتمد الكمية الحالية بالسحابة (ما منخسر مبيعات الكاشير بالنص)
        document.getElementById('new-stock').dataset.loaded = String(product.stock ?? 0);
    }
    if (document.getElementById('damaged-stock')) {
        document.getElementById('damaged-stock').dataset.loaded = String(product.damagedCount || 0);
    }
    if (document.getElementById('product-cost-input')) {
        document.getElementById('product-cost-input').value = product.cost ?? 0;
    }
    if (document.getElementById('new-price-lbp')) {
        document.getElementById('new-price-lbp').value =
            product.priceLBP || Math.round(((product.price || 0) * currentExchangeRate) / 500) * 500;
    }
    if (document.getElementById('product-cost-lbp-input')) {
        const currentCost = product.cost || 0;
        document.getElementById('product-cost-lbp-input').value =
            currentCost > 0 ? Math.round(currentCost * currentExchangeRate) : '';
    }

    if (typeof calculateProfit === "function") calculateProfit();

    if (document.getElementById('out-of-stock-check')) {
        document.getElementById('out-of-stock-check').checked = Boolean(product.isOutOfStock);
    }
    if (document.getElementById('product-old-price')) {
        document.getElementById('product-old-price').value = product.oldPrice || '';
    }
    if (document.getElementById('sold-stock')) {
        document.getElementById('sold-stock').value = product.soldCount || 0;
    }
    if (document.getElementById('damaged-stock')) {
        document.getElementById('damaged-stock').value = product.damagedCount || 0;
    }
    if (document.getElementById('incoming-stock')) {
        document.getElementById('incoming-stock').value = '';
    }

    if (typeof calculateInventoryDetails === "function") {
        calculateInventoryDetails();
    }

    if (document.getElementById('product-unit-type')) {
        document.getElementById('product-unit-type').value = product.unitType || 'piece';
    }
    if (document.getElementById('linked-piece-id')) {
        document.getElementById('linked-piece-id').value = product.linkedPieceId || '';
    }
    if (document.getElementById('pieces-per-box')) {
        document.getElementById('pieces-per-box').value = product.piecesPerBox || '';
    }

    if (typeof toggleBoxLinkFields === "function") {
        toggleBoxLinkFields();
    }

    const formTitle = document.getElementById('form-title');
    if (formTitle) {
        formTitle.innerText = "تعديل: " + (product.name || '');
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// 8. الطباعة والعودة للأعلى
function printInvoice(printWindow) {
    if (cart.length === 0) return alert("السلة فارغة، لا يوجد ما يمكن طباعته!");

    // إذا لم يتم تمرير نافذة مفتوحة مسبقاً (مثلاً لو ضغطت على زر طباعة مباشر)، يتم فتح نافذة جديدة هنا تلقائياً
    if (!printWindow) {
        printWindow = window.open('', '_blank');
    }

    // 🛠️ الإصلاح الذكي والمقاوم للأرشيف والكاشير معاً:
    // إذا كانت قيم الواجهة حية وموجودة نعتمدها، وإذا كنا نطبع من الأرشيف نقوم بحسابها تلقائياً بالاعتماد على السلة الحالية
    let totalUsdVal = 0;
    cart.forEach(item => { totalUsdVal += (parseFloat(item.price) * parseInt(item.quantity)); });

    const totalUsdEl = document.getElementById('total-usd');
    const totalLbpEl = document.getElementById('total-lbp');
    
    const totalUsd = totalUsdEl ? totalUsdEl.innerText : totalUsdVal.toFixed(2);
    const totalLbp = totalLbpEl ? totalLbpEl.innerText : (Math.round((totalUsdVal * exchangeRate) / 500) * 500).toLocaleString();
    
    const paymentChoiceEl = document.getElementById('payment-choice');
    const paymentMethod = paymentChoiceEl ? paymentChoiceEl.value : "نقداً";
    const date = new Date().toLocaleString('ar-LB');
    const points = Math.floor(parseFloat(totalUsd) / 5); // نظام النقاط الخاص بك

    // --- أمر فتح صندوق الكاشير التلقائي (Esc/POS Command) ---
    // هذا الكود يرسل نبضة كهربائية عبر منفذ الطابعة الحرارية RJ11 ليفتح الصندوق فوراً قبل بدء خروج ورقة الفاتورة
    const openDrawerCommand = String.fromCharCode(27, 112, 48, 55, 121);

    let invoiceContent = `
        <div dir="rtl" style="font-family: 'Tajawal', sans-serif; padding: 30px; border: 1px solid #eee; width: 380px; margin: auto; color: #333; background: #fff;">
            
            <span style="display:none;">${openDrawerCommand}</span>

            <div style="text-align: center; margin-bottom: 20px;">
                <h1 style="margin: 0; color: #c0392b; font-size: 28px; letter-spacing: 1px;">Stop & Shop</h1>
                <p style="margin: 5px 0; font-size: 14px; color: #7f8c8d;">ميني ماركت - تجربة تسوق ذكية</p>
                <div style="height: 2px; background: linear-gradient(to left, #c0392b, #000); margin-top: 10px;"></div>
            </div>

            <div style="font-size: 13px; margin-bottom: 20px; line-height: 1.6;">
                <p><b>رقم الطلب:</b> #SS${Date.now().toString().slice(-6)}</p>
                <p><b>التاريخ:</b> ${date}</p>
                <p><b>طريقة الدفع:</b> <span style="background: #f4f4f4; padding: 2px 8px; border-radius: 4px;">${escapeHtml(paymentMethod)}</span></p>
            </div>

            <table style="width: 100%; border-collapse: collapse; margin-bottom: 10px;">
                <thead>
                    <tr style="background: #f9f9f9; border-bottom: 2px solid #333;">
                        <th style="text-align: right; padding: 10px; font-size: 14px;">المنتج</th>
                        <th style="text-align: center; padding: 10px; font-size: 14px;">الكمية</th>
                        <th style="text-align: left; padding: 10px; font-size: 14px;">المجموع</th>
                    </tr>
                </thead>
                <tbody>
    `;

    cart.forEach(item => {
        // 🛠️ حساب السعر اللبناني للمنتج الحالي لطباعته بأسلوب منسق ومريح للعين بجانب الدولار
        const itemPriceUSD = parseFloat(item.price) || 0;
        const itemTotalUSD = itemPriceUSD * parseInt(item.quantity);
        
        // استخراج القيمة اللبنانية المخزنة للمنتج أو حسابها حياً من السيرفر وتدويرها لأقرب 500 ليرة
        const itemTotalLBP = item.priceLBP ? (item.priceLBP * parseInt(item.quantity)) : (Math.round((itemTotalUSD * exchangeRate) / 500) * 500);

        invoiceContent += `
            <tr style="border-bottom: 1px solid #eee;">
                <td style="padding: 10px 0; font-size: 14px; line-height: 1.4;">
                    <b>${escapeHtml(item.name)}</b>
                </td>
                <td style="text-align: center; padding: 10px 0;">${escapeHtml(item.quantity)}</td>
                <td style="text-align: left; padding: 10px 0; font-weight: bold; font-size: 13px; line-height: 1.4;">
                    <span style="color: #c0392b;">$${itemTotalUSD.toFixed(2)}</span>
                    <br>
                    <small style="color: #555; font-weight: normal; font-size: 11px;">(${itemTotalLBP.toLocaleString()} ل.ل)</small>
                </td>
            </tr>
        `;
    });

    invoiceContent += `
                </tbody>
            </table>

            <div style="border-top: 2px solid #333; padding-top: 10px; margin-top: 10px; text-align: left; line-height: 1.8;">
                <div style="display: flex; justify-content: space-between; font-size: 16px;">
                    <span>المجموع بالدولار:</span>
                    <span style="font-weight: bold; color: #c0392b;">$${totalUsd.replace('$', '').trim()}</span>
                </div>
                <div style="display: flex; justify-content: space-between; font-size: 16px; margin-bottom: 10px;">
                    <span>المجموع باللبناني:</span>
                    <span style="font-weight: bold;">${totalLbp.replace('L.L', '').replace('ل.ل', '').trim()} L.L</span>
                </div>
                <div style="background: #fdf2f2; padding: 5px; border-radius: 5px; text-align: center; font-size: 13px;">
                    🎉 نقاطك المحصلة من هذه الفاتورة: <b>${points} نقطة</b>
                </div>
            </div>

           <div style="margin-top: 25px; text-align: center; border-top: 1px solid #eee; padding-top: 15px;">
                <p style="margin: 5px 0; font-size: 14px;">
                    <i class="fab fa-whatsapp" style="color: #25D366;"></i> 
                    <b>للتواصل والطلب:</b> 9618147986+
                </p>
                <p style="margin: 5px 0; font-size: 12px; color: #7f8c8d;">
                    <i class="fas fa-map-marker-alt" style="color: #c0392b;"></i>
                    مؤسسة نصور التجارية - ميني ماركت Stop & Shop
                </p>
                
                <div style="margin-top: 15px; opacity: 0.8;">
                    <small style="display: block; margin-bottom: 5px; color: #95a5a6;">مسح للطلب السريع</small>
                    <img src="https://api.qrserver.com/v1/create-qr-code/?size=80x80&data=https://wa.me/96181479786" alt="QR Code" style="width: 70px; height: 70px;">
                </div>
            </div>

            <p style="text-align: center; margin-top: 20px; font-size: 11px; color: #bdc3c7; font-style: italic;">
                شكراً لثقتكم بمؤسستنا، نتشرف بخدمتكم دائماً.
            </p>
        </div>
    `;

    // استخدام النافذة المفتوحة مسبقاً بدلاً من فتح واحدة جديدة
    printWindow.document.write(`
        <html>
            <head>
                <title>فاتورة Stop & Shop</title>
                <link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@400;700&display=swap" rel="stylesheet">
                <style>
                    body { margin: 0; padding: 20px; background: #f0f0f0; }
                    @media print {
                        body { background: white; padding: 0; }
                        button { display: none; }
                    }
                </style>
            </head>
            <body>
                ${invoiceContent}
                <script>
                    window.onload = function() { window.print(); window.close(); }
                </script>
            </body>
        </html>
    `);
    printWindow.document.close();
}
window.onscroll = function() {
    const btn = document.getElementById("backToTop");
    if (btn) btn.style.display = (window.scrollY > 300) ? "flex" : "none";
};

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
function updateDashboardStats() {
    const totalProducts = products.length;
    const categories = [...new Set(products.map(p => p.category))].length;

    document.getElementById('stat-total-products').innerText = totalProducts;
    document.getElementById('stat-total-categories').innerText = categories;
}
window.addEventListener('load', () => {
    loadProducts();      
    loadSavedCart();     
    checkFirstVisit();
    // 🔐 loadLoyaltyCustomersRealtime / loadSalesStats انتقلت إلى startAdminListeners (بعد دخول الإدارة)
});
// دالة إغلاق رسالة الترحيب
function closeWelcome() {
    const modal = document.getElementById('welcome-modal');
    if (modal) {
        modal.style.display = 'none';
    }
}
window.addEventListener('load', () => {
    // إذا لم يسبق للزبون رؤية الرسالة في هذه الجلسة
    if (!sessionStorage.getItem('welcomeShown')) {
        document.getElementById('welcome-modal').style.display = 'flex';
        sessionStorage.setItem('welcomeShown', 'true');
    } else {
        document.getElementById('welcome-modal').style.display = 'none';
    }
});
function loadSalesHistory() {
    // 1. جلب البيانات مع الترتيب التلقائي حسب التاريخ الأقرب (الأحدث أولاً)
    if (window.__salesHistUnsub) window.__salesHistUnsub(); // منع تكرار المستمع عند كل فتح للوحة
    window.__salesHistUnsub = db.collection("orders")
      .orderBy("timestamp", "desc") // ترتيب تنازلي بناءً على التوقيت المخزن في الفايربيز
      .limit(50)
      .onSnapshot(snapshot => {
        
        const ordersTable = document.getElementById('ordersTable') || document.getElementById('admin-orders-list');
        if (!ordersTable) {
            console.error("خطأ: لم يتم العثور على عنصر الجدول في الـ HTML");
            return;
        }
        
        let salesBody = ordersTable.getElementsByTagName('tbody')[0];
        if (!salesBody) {
            salesBody = ordersTable;
        }
        
        salesBody.innerHTML = ''; // تفريغ الجدول بأمان لبنائه من جديد

        if (snapshot.empty) {
            salesBody.innerHTML = '<tr><td colspan="4" style="padding: 15px; text-align: center; color: #2c3e50 !important;">لا يوجد فواتير مسجلة حالياً</td></tr>';
            return;
        }

        snapshot.forEach(doc => {
            const order = doc.data();
            const rawId = doc.id; // المعرف الفريد للمستند للحذف والطباعة
            
            // قراءة حقل orderId الفعلي من داخل بيانات الفاتورة
            const displayOrderId = order.orderId || order.id || rawId;
            
            // قراءة وتحويل التاريخ للعمود الثالث
            let orderDate = 'غير محدد';
            if (order.date) {
                if (typeof order.date.toDate === 'function') {
                    orderDate = order.date.toDate().toLocaleString('ar-EG', { 
                        year: 'numeric', 
                        month: 'numeric', 
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                } else {
                    orderDate = order.date;
                }
            }
            
            // قراءة حقل المبلغ
            let total = 0;
            if (order.total !== undefined) {
                total = parseFloat(order.total) || 0;
            } else if (order.items && Array.isArray(order.items)) {
                order.items.forEach(item => {
                    total += parseFloat(item.cost) || 0;
                });
            }

            // بناء السطر مع إضافة زر الحذف بجانب زر الطباعة في حقل التحكم
            if (!isFinite(total)) total = 0;
            salesBody.innerHTML += `
                <tr class="order-row" data-id="${escapeHtml(rawId)}" style="display: table-row !important;">
                    <td style="padding: 10px; color: #2c3e50 !important; font-weight: bold; text-align: center;">${escapeHtml(displayOrderId)}</td>
                    <td class="total-cell" style="padding: 10px; color: #e74c3c !important; font-weight: bold; text-align: center;">$ ${total.toFixed(2)}</td>
                    <td style="padding: 10px; color: #2c3e50 !important; font-weight: bold; text-align: center; direction: ltr;">${escapeHtml(orderDate)}</td>
                    <td style="padding: 10px; text-align: center;">
                        ${orderConfirmButtonHtml(order, rawId)}
                        <button onclick="printArchiveOrder(${jsArg(rawId)})" style="background: #34495e; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">
                            <i class="fas fa-print"></i> طباعة
                        </button>
                        <button onclick="deleteOrder(${jsArg(rawId)}, ${jsArg(displayOrderId)})" style="background: #e74c3c; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;">
                            <i class="fas fa-trash-alt"></i> حذف
                        </button>
                    </td>
                </tr>
            `;
        });
        
        if (typeof updateReports === "function") {
            updateReports();
        }
    }, error => {
        console.error("خطأ أثناء جلب الفواتير من Firebase: ", error);
        
        // إذا ظهر خطأ الفهرسة (Index) في الـ Console، نقوم بالجلب بدونOrderBy كحماية احتياطية
        fallbackLoadSalesHistory();
    });
}

// 2. دالة الحذف الذكية والأمنة المسؤولة عن زر الحذف الجديد
function deleteOrder(documentId, orderNo) {
    if (confirm(`هل أنت متأكد تماماً من رغبتك في حذف الفاتورة رقم (${orderNo}) نهائياً من النظام؟`)) {
        db.collection("orders").doc(documentId).delete().then(() => {
            alert(`تم حذف الفاتورة ${orderNo} بنجاح من قاعدة البيانات.`);
        }).catch((error) => {
            console.error("خطأ أثناء محاولة حذف المستند: ", error);
            alert("عذراً، فشل حذف الفاتورة. تحقق من الصلاحيات.");
        });
    }
}

// دالة حماية احتياطية في حال لم تكن قد قمت بتفعيل الـ Index في حساب فايربيز الخاص بك بعد
function fallbackLoadSalesHistory() {
    db.collection("orders").limit(50).onSnapshot(snapshot => {
        const ordersTable = document.getElementById('ordersTable') || document.getElementById('admin-orders-list');
        let salesBody = ordersTable.getElementsByTagName('tbody')[0] || ordersTable;
        salesBody.innerHTML = '';
        
        let localOrders = [];
        snapshot.forEach(doc => {
            localOrders.push({ id: doc.id, data: doc.data() });
        });

        // ترتيب مصفوفة البيانات يدوياً بالأكواد للـ timestamp الأحدث
        localOrders.sort((a, b) => {
            let tA = a.data.timestamp ? (a.data.timestamp.seconds || 0) : 0;
            let tB = b.data.timestamp ? (b.data.timestamp.seconds || 0) : 0;
            return tB - tA;
        });

        localOrders.forEach(item => {
            const order = item.data;
            const rawId = item.id;
            const displayOrderId = order.orderId || order.id || rawId;
            let orderDate = order.date ? (typeof order.date.toDate === 'function' ? order.date.toDate().toLocaleString('ar-EG') : order.date) : 'غير محدد';
            let total = order.total !== undefined ? parseFloat(order.total) : 0;
            if (!isFinite(total)) total = 0;

            salesBody.innerHTML += `
                <tr class="order-row" data-id="${escapeHtml(rawId)}">
                    <td style="padding: 10px; color: #2c3e50 !important; font-weight: bold; text-align: center;">${escapeHtml(displayOrderId)}</td>
                    <td style="padding: 10px; color: #e74c3c !important; font-weight: bold; text-align: center;">$ ${total.toFixed(2)}</td>
                    <td style="padding: 10px; color: #2c3e50 !important; font-weight: bold; text-align: center; direction: ltr;">${escapeHtml(orderDate)}</td>
                    <td style="padding: 10px; text-align: center;">
                        ${orderConfirmButtonHtml(order, rawId)}
                        <button onclick="printArchiveOrder(${jsArg(rawId)})" style="background: #34495e; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">
                            <i class="fas fa-print"></i> طباعة
                        </button>
                        <button onclick="deleteOrder(${jsArg(rawId)}, ${jsArg(displayOrderId)})" style="background: #e74c3c; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;">
                            <i class="fas fa-trash-alt"></i> حذف
                        </button>
                    </td>
                </tr>
            `;
        });
    });
}
// 2. دالة وسيطة للطباعة (تستخدم دالتك الأصلية printInvoice)
function printArchiveOrder(orderId) {
    // جلب بيانات الفاتورة المحددة بدقة من السحاب لطباعتها فوراً
    db.collection("orders").doc(orderId).get().then(doc => {
        if (doc.exists) {
            const orderData = doc.data();
            
            // حفظ السلة الحالية للزبون مؤقتاً لكي لا تضيع
            const tempCart = [...cart]; 
            
            // تأمين وتخزين نصوص المجموع الحالية في الكاشير قبل استبدالها
            const totalPriceEl = document.getElementById('totalPrice');
            const finalPriceEl = document.getElementById('finalPrice'); // في حال وجود خصومات
            const tempTotalText = totalPriceEl ? totalPriceEl.innerText : "";
            const tempFinalText = finalPriceEl ? finalPriceEl.innerText : "";

            // 🛠️ التحديث الذكي للّبناني: نقوم بتهيئة أسعار المواد بداخل السلة لتشمل السعر اللبناني بجانب كل منتج عند الطباعة
            if (orderData.items && Array.isArray(orderData.items)) {
                cart = orderData.items.map(item => {
                    // حساب سعر القطعة بالليرة اللبنانية بناءً على السعر المحفوظ بالدولار وسعر الصرف
                    const itemPriceUSD = parseFloat(item.price) || 0;
                    const itemPriceLBP = item.priceLBP ? item.priceLBP : (Math.round((itemPriceUSD * exchangeRate) / 500) * 500);
                    
                    // نقوم بالتعديل على اسم المنتج أو النص المخصص للطباعة ليعرض السعر بالعملتين معاً داخل الجدول
                    return {
                        ...item,
                        // إضافة السعر اللبناني منسقاً بجانب الاسم أو كخاصية تقرأها دالة الطباعة الخاصة بك
                        displayPriceLBP: itemPriceLBP.toLocaleString() + " ل.ل"
                    };
                });
            } else {
                cart = orderData.items; 
            }

            // الإصلاح السحري: حقن المجموع الإجمالي المخزن بالفاتورة الأصلية داخل حقول الواجهة فوراً ليقرأها أمر الطباعة بدقة
            if (totalPriceEl && orderData.totalPrice !== undefined) {
                totalPriceEl.innerText = parseFloat(orderData.totalPrice).toFixed(2) + " $";
            }
            if (finalPriceEl && orderData.finalPrice !== undefined) {
                finalPriceEl.innerText = parseFloat(orderData.finalPrice).toFixed(2) + " $";
            } else if (totalPriceEl && orderData.totalPrice !== undefined && finalPriceEl) {
                finalPriceEl.innerText = parseFloat(orderData.totalPrice).toFixed(2) + " $";
            }
            
            // استدعاء دالة الطباعة الخاصة بك الموجودة في الكود
            if (typeof printInvoice === "function") {
                printInvoice(); 
            } else {
                alert("دالة printInvoice غير معرفة في هذا القسم");
            }
            
            // إعادة سلة الزبون الحالية كما كانت بعد انتهاء الطباعة
            cart = tempCart;

            // إعادة الحسابات الأصلية للكاشير النشط لكي لا تختلط حسابات الزبون الحالي مع الفاتورة المطبوعة
            if (totalPriceEl) totalPriceEl.innerText = tempTotalText;
            if (finalPriceEl) finalPriceEl.innerText = tempFinalText;

        } else {
            alert("تعذر العثور على الفاتورة لطباعتها");
        }
    }).catch(err => {
        console.error("خطأ في جلب بيانات الطباعة:", err);
    });
}

// 3. تحديث الجدول تلقائياً عند فتح لوحة التحكم
// سنقوم بتعديل دالة toggleAdmin لتشغيل التحديث
const oldToggleAdmin = toggleAdmin;
toggleAdmin = function() {
    oldToggleAdmin(); // تشغيل الكود الأصلي الخاص بك
    const adminPanel = document.getElementById('admin-dashboard');
    if (adminPanel.style.display !== 'none') {
        loadSalesHistory(); // تحديث القائمة فور فتح اللوحة
    }
};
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
function updateReports() {
    let table = document.getElementById("ordersTable");
    if (!table) return;
    
    let tr = table.getElementsByTagName("tr");
    
    let totalUSD = 0;
    let orderCount = 0;
    
    // 🛠️ تعديل ذكي: جعل سعر الصرف يقرأ القيمة الحية من متجرك (exchangeRate) بدلاً من التثبيت على 89000
    const rate = (typeof exchangeRate !== 'undefined') ? exchangeRate : 89000; 

    for (let i = 1; i < tr.length; i++) {
        // نحسب فقط الصفوف الظاهرة (التي اجتازت الفلتر)
        if (tr[i].style.display !== "none") {
            let tds = tr[i].getElementsByTagName("td");
            if (tds && tds[1]) {
                let priceText = tds[1].innerText; // عمود المبلغ
                let price = parseFloat(priceText.replace('$', '').trim());
                
                if (!isNaN(price)) {
                    totalUSD += price;
                    orderCount++;
                }
            }
        }
    }

    // تحديث الأرقام في الواجهة بحماية برمجية (في حال كانت العناصر غير موجودة بالشاشة الحالية)
    const elCount = document.getElementById("report-order-count");
    const elUsd = document.getElementById("report-total-usd");
    const elLbp = document.getElementById("report-total-lbp");

    if (elCount) elCount.innerText = orderCount;
    if (elUsd) elUsd.innerText = totalUSD.toFixed(2) + " $";
    if (elLbp) elLbp.innerText = (totalUSD * rate).toLocaleString() + " ل.ل";
}

// فصل دالة الـ Load بشكل مستقل تماماً لمنع تداخل الأقواس وحل المشكلة (أكوادك الأصلية بالكامل)
window.addEventListener('load', () => {
    // --- تسجيل الـ Service Worker ---
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
        .then(() => console.log('Service Worker: Registered ✅'))
        .catch(err => console.log('Service Worker: Error ❌', err));
    }

    // --- الدوال الأصلية الخاصة بك المجمعة بانتظام ---
    if (typeof loadProducts === "function") loadProducts();      // جلب المنتجات
    if (typeof loadSavedCart === "function") loadSavedCart();     // استرجاع السلة
    if (typeof checkFirstVisit === "function") checkFirstVisit();   // فحص الترحيب
    // 🔐 إحصائيات المبيعات وأرشيف الطلبات صارت تُحمَّل فقط بعد دخول الإدارة (startAdminListeners)

    // تنبيه مخصص لمستخدمي الأيفون (لأن Safari لا يدعم التثبيت التلقائي)
    const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone;
    if (isIos) {
        setTimeout(() => {
            alert("للوصول السريع: اضغط على زر 'مشاركة' (Share) أسفل المتصفح ثم اختر 'إضافة إلى الشاشة الرئيسية' (Add to Home Screen) 📲");
        }, 6000);
    }
});

let deferredPrompt;
window.addEventListener('beforeinstallprompt', (e) => {
    // منع المتصفح من إظهار التنبيه الافتراضي فوراً
    e.preventDefault();
    deferredPrompt = e;

    // إظهار رسالة مخصصة للزبون بعد 3 ثوانٍ من دخول الموقع
    setTimeout(() => {
        if (typeof showInstallBanner === "function") showInstallBanner();
    }, 3000);
});
function showInstallBanner() {
    const banner = document.createElement('div');
    banner.style = "position:fixed; bottom:20px; left:20px; right:20px; background:#e74c3c; color:white; padding:15px; border-radius:12px; display:flex; justify-content:space-between; align-items:center; z-index:9999; box-shadow:0 5px 15px rgba(0,0,0,0.3); animation: slideUp 0.5s ease;";
    banner.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
            <img src="logo.jpg" style="width:40px; border-radius:8px;">
            <span style="font-weight:bold; font-size:14px;">ثبّت تطبيق Stop & Shop للطلب أسرع!</span>
        </div>
        <button id="install-btn" style="background:white; color:#e74c3c; border:none; padding:8px 15px; border-radius:8px; font-weight:bold; cursor:pointer;">تثبيت</button>
    `;
    document.body.appendChild(banner);

    document.getElementById('install-btn').addEventListener('click', () => {
        banner.remove();
        if (deferredPrompt) {
            deferredPrompt.prompt(); // إظهار نافذة التثبيت الرسمية
            deferredPrompt.userChoice.then((choiceResult) => {
                if (choiceResult.outcome === 'accepted') {
                    console.log('User accepted the install prompt');
                }
                deferredPrompt = null;
            });
        }
    });
}
const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent) && !window.navigator.standalone;

if (isIos) {
    setTimeout(() => {
        const iosBanner = document.createElement('div');
        iosBanner.style = "position:fixed; bottom:20px; left:20px; right:20px; background:#333; color:white; padding:15px; border-radius:12px; z-index:9999; text-align:center; box-shadow:0 5px 15px rgba(0,0,0,0.3);";
        iosBanner.innerHTML = `
            <p style="margin:0 0 10px 0; font-size:14px;">للحصول على التطبيق: اضغط على زر <img src="https://img.icons8.com/ios/50/ffffff/share.png" style="width:18px; vertical-align:middle;"> ثم <b>"Add to Home Screen"</b> 📲</p>
            <button onclick="this.parentElement.remove()" style="background:none; border:none; color:#aaa; text-decoration:underline; cursor:pointer;">إغلاق</button>
        `;
        document.body.appendChild(iosBanner);
    }, 5000); // يظهر بعد 5 ثوانٍ
}
window.addEventListener('load', () => {
    // تسجيل السيرفس وركر بالمسار الصحيح لـ GitHub Pages
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('./sw.js')
        .then(() => console.log("SW Registered"))
        .catch(err => console.log("SW Failed", err));
    }

    // إظهار رسالة ترحيبية وتنبيه بالتثبيت بعد 3 ثوانٍ
    setTimeout(() => {
        // فحص إذا كان المستخدم قد ثبت التطبيق فعلاً
        const isInstalled = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
        
        if (!isInstalled) {
            const installMsg = document.createElement('div');
            installMsg.style = "position:fixed; bottom:80px; left:50%; transform:translateX(-50%); background:rgba(0,0,0,0.8); color:white; padding:12px 20px; border-radius:30px; z-index:10000; font-size:13px; white-space:nowrap; border:1px solid #e74c3c;";
            installMsg.className = 'install-tip';
            installMsg.innerHTML = "✨ ثبّت التطبيق الآن لتجربة تسوق أسرع! <button id='btn-ok' style='background:#e74c3c; border:none; color:white; padding:4px 10px; border-radius:15px; margin-right:10px; cursor:pointer;'>كيف؟</button>";
            document.body.appendChild(installMsg);

            document.getElementById('btn-ok').onclick = () => {
                const isIos = /iPhone|iPad|iPod/.test(navigator.userAgent);
                alert(isIos ? "اضغط على زر المشاركة (Share) ثم 'Add to Home Screen' 📲" : "اضغط على الثلاث نقاط أعلى المتصفح ثم 'Install App' 📲");
                installMsg.remove();
            };
            
            // تختفي الرسالة تلقائياً بعد 10 ثوانٍ
            setTimeout(() => installMsg.remove(), 10000);
        }
    }, 3000);
});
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

// دالة بسيطة لإظهار رسالة جمالية في أعلى الصفحة
function showTopAlert(msg) {
    const alertDiv = document.createElement('div');
    alertDiv.innerHTML = msg;
    alertDiv.style.cssText = `
        position: fixed; top: 20px; left: 50%; transform: translateX(-50%);
        background: #e74c3c; color: white; padding: 15px 30px;
        border-radius: 50px; z-index: 9999; font-weight: bold;
        box-shadow: 0 4px 15px rgba(0,0,0,0.3); animation: slideDown 0.5s ease;
    `;
    document.body.appendChild(alertDiv);
    
    // تختفي الرسالة تلقائياً بعد 5 ثوانٍ
    setTimeout(() => alertDiv.remove(), 5000);
}
function showProgress(percent) {
    const container = document.getElementById('progress-container');
    const bar = document.getElementById('progress-bar');
    container.style.display = 'block';
    bar.style.width = percent + '%';
    
    if (percent >= 100) {
        setTimeout(() => { container.style.display = 'none'; }, 500);
    }
}
// --- دالة تحفيز الزبون الجديدة (شريط الـ 50$) ---
function updateRewardProgress() {
    // حساب إجمالي السلة الحالية
    const totalUsd = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    const goal = 50;
    const progressBar = document.getElementById('reward-progress-bar'); // تأكد أن الـ ID مطابق في الـ HTML
    const rewardMsg = document.getElementById('reward-message');

    if (!progressBar || !rewardMsg) return;

    let percentage = Math.min((totalUsd / goal) * 100, 100);
    progressBar.style.width = percentage + "%";

    if (totalUsd === 0) {
        rewardMsg.innerHTML = `أضف بضاعة بـ <span style="color:#e74c3c">$${goal}</span> لتاخد توصيل مجاني! 🚚`;
        progressBar.style.background = "#e74c3c";
    } else if (totalUsd < goal) {
        const diff = (goal - totalUsd).toFixed(2);
        rewardMsg.innerHTML = `باقي لك <span style="color:#e74c3c">$${diff}</span> بس وبتربح التوصيل المجاني! 😍`;
        progressBar.style.background = "linear-gradient(90deg, #e74c3c, #f1c40f)";
        sessionStorage.removeItem('reward_celebrated'); // إعادة السماح بالاحتفال إذا نقص المبلغ
    } else {
        rewardMsg.innerHTML = `<span style="color:#27ae60">🎉 مبروك! طلبيتك صارت مؤهلة للتوصيل المجاني!</span>`;
        progressBar.style.background = "#27ae60";
        
        // إطلاق الاحتفال لمرة واحدة فقط عند الوصول للهدف
        if (!sessionStorage.getItem('reward_celebrated')) {
            if (typeof launchConfetti === "function") launchConfetti();
            sessionStorage.setItem('reward_celebrated', 'true');
        }
    }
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
// =========================================================
// 📷 سكانر الباركود بالموقع (الأيقونة الحمرا بخانة البحث). القراءة نفسها بملف barcode-reader.js
// =========================================================
const siteScan = { cam: null, lastCode: '', lastAt: 0, missCode: '', missTimer: null, tipTimer: null };

function siteScanBuildUI() {
    if (document.getElementById('sc-overlay')) return;
    const style = document.createElement('style');
    style.textContent = `
#sc-overlay{position:fixed;inset:0;z-index:99998;display:none;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;box-sizing:border-box;background:rgba(10,12,18,.94);direction:rtl;font-family:'Tajawal','Cairo',Tahoma,sans-serif;touch-action:none}
#sc-overlay.on{display:flex}
#sc-cam{position:relative;width:min(100%,460px);height:min(60vh,460px);background:#000;border-radius:18px;overflow:hidden}
#sc-video{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
#sc-frame{position:absolute;left:6%;right:6%;top:28%;bottom:28%;border:3px solid #fff;border-radius:14px;box-shadow:0 0 0 2000px rgba(0,0,0,.35);pointer-events:none}
#sc-frame:after{content:'';position:absolute;left:5%;right:5%;top:calc(50% - 1px);height:2px;background:#ff334f;box-shadow:0 0 10px #ff334f}
#sc-msg{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:18px;text-align:center;background:#0b1220;color:#e2e8f0;font-weight:700;line-height:1.8}
#sc-msg small{color:#94a3b8;font-weight:500}
#sc-msg button{background:#27ae60;color:#fff;border:none;border-radius:20px;padding:10px 18px;font-weight:700;font-family:inherit;cursor:pointer}
#sc-torch{position:absolute;top:10px;left:10px;width:46px;height:46px;display:none;border:none;border-radius:50%;background:rgba(0,0,0,.55);font-size:1.3rem;cursor:pointer}
#sc-torch.on{background:#facc15}
#sc-hint{width:min(100%,460px);box-sizing:border-box;padding:10px 14px;border-radius:12px;background:#1e293b;color:#fff;text-align:center;font-weight:700}
#sc-hint.err{background:#c0392b}
#sc-close{padding:12px 28px;background:#c0392b;color:#fff;border:none;border-radius:10px;font-weight:700;font-family:inherit;font-size:1rem;cursor:pointer}`;
    document.head.appendChild(style);

    // بالـ body مش بالهيدر: الهيدر عليه blur وبيقصّ أي نافذة fixed جوّاتو
    const ov = document.createElement('div');
    ov.id = 'sc-overlay';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-label', 'سكانر الباركود');
    ov.innerHTML = `
        <div id="sc-cam">
            <video id="sc-video" playsinline muted autoplay></video>
            <div id="sc-frame"></div>
            <button type="button" id="sc-torch" title="ضو الكاميرا">🔦</button>
            <div id="sc-msg"></div>
        </div>
        <div id="sc-hint"></div>
        <button type="button" id="sc-close" onclick="closeScanner()">إغلاق الكاميرا</button>`;
    document.body.appendChild(ov);
    const torch = document.getElementById('sc-torch');
    torch.onclick = async () => { const cam = siteScan.cam; if (cam) torch.classList.toggle('on', await cam.torch(!cam.torchOn)); };

    // طلع من الموقع أو سكّر الشاشة: منطفي الكاميرا
    document.addEventListener('visibilitychange', () => {
        if (document.hidden && siteScan.cam && siteScan.cam.stream) closeScanner();
    });
}

function siteScanMsg(html) {
    const m = document.getElementById('sc-msg');
    m.innerHTML = html || '';
    m.style.display = html ? 'flex' : 'none';
}
function siteScanHint(html, isError) {
    const h = document.getElementById('sc-hint');
    h.innerHTML = html || '📦 حطّ الباركود بنص المربع';
    h.className = isError ? 'err' : '';
}

function startScanner() {
    if (siteScan.cam) return;
    siteScanBuildUI();
    qpAudioReady();
    siteScan.lastCode = siteScan.missCode = '';
    document.getElementById('sc-overlay').classList.add('on');
    siteScanHint('');
    siteScanMsg('⏳ عم نفتح الكاميرا...');
    if (!window.BarcodeReader) return siteScanFail('NoReader');
    siteScan.cam = BarcodeReader.open(document.getElementById('sc-video'), {
        onReady() {
            siteScanMsg('');
            siteScan.tipTimer = setTimeout(() => { if (!siteScan.missCode) siteScanHint('💡 بعّد التلفون شوي لتوضح الصورة، وخلّي الضو منيح'); }, 6000);
        },
        onTorch() { document.getElementById('sc-torch').style.display = 'block'; },
        onCode: siteScanOnCode,
        onFail: siteScanFail
    });
}

function closeScanner() {
    clearTimeout(siteScan.missTimer);
    clearTimeout(siteScan.tipTimer);
    if (siteScan.cam) siteScan.cam.stop();
    siteScan.cam = null;
    const ov = document.getElementById('sc-overlay'), torch = document.getElementById('sc-torch');
    if (ov) ov.classList.remove('on');
    if (torch) { torch.style.display = 'none'; torch.classList.remove('on'); }
}

function siteScanFail(e) {
    console.warn('[Scanner]', e);
    const n = String((e && (e.name || e.message)) || e);
    let why = 'الكاميرا ما اشتغلت.';
    if (/Unsupported/.test(n)) why = 'هالمتصفح ما بيفتح الكاميرا.<br>افتح الموقع من Chrome أو Safari.';
    else if (/NotAllowed|Security/i.test(n)) why = 'ما في إذن للكاميرا.<br>اسمح بالكاميرا من إعدادات المتصفح (🔒 حد العنوان) وجرّب كمان مرة.';
    else if (/NotFound/i.test(n)) why = 'ما لقينا كاميرا على هالجهاز.';
    else if (/NotReadable|TrackStart/i.test(n)) why = 'الكاميرا مشغولة ببرنامج تاني.<br>سكّرو وجرّب كمان مرة.';
    else if (/NoReader/.test(n)) why = 'ملف السكانر ما تحمّل.<br>تأكد من النت وحدّث الصفحة.';
    siteScanHint('✍️ فيك تكتب رقم الباركود بخانة البحث');
    siteScanMsg(`<div>📵 ${why}</div><button type="button" onclick="closeScanner(); startScanner()">🔁 جرّب كمان مرة</button>`);
}

// نفس قاعدة الكاشير: الرقم بالزبط أولاً، وبلا أصفار البداية بس للباركودات الطويلة (22 و 022 صنفين مختلفين)
function siteScanFind(code) {
    const loose = code.replace(/^0+/, '');
    let near = null;
    for (const p of products) {
        const c = imgNormCode(p.barcode) || (/^\d{3,}$/.test(p.id) ? String(p.id) : '');
        if (c === code) return p;
        if (!near && loose.length >= 6 && c.endsWith(loose) && c.replace(/^0+/, '') === loose) near = p;
    }
    return near;
}

function siteScanOnCode(raw, sure) {
    const code = imgNormCode(raw), now = Date.now();
    if (!code) return;
    sure = sure || (code === siteScan.lastCode && now - siteScan.lastAt < 1500);
    siteScan.lastCode = code; siteScan.lastAt = now;
    if (!products.length) return siteScanHint('⏳ الأصناف عم تتحمّل، خلّي الكاميرا عالباركود...');
    if (code !== siteScan.missCode) {
        if (!sure && code.length < 8) return;           // الأرقام القصيرة ما فيها رقم فحص: منتأكد بقرايتين
        const product = siteScanFind(code);
        if (product) return siteScanFound(product);
        if (!sure) return;                              // مرات بتنقرا صورة غلط: ما منقول "مش موجود" إلا إذا متأكدين
        siteScan.missCode = code;
        qpBeep(false);
        siteScanHint(`❌ هالصنف مش موجود بالموقع <b dir="ltr">${escapeHtml(code)}</b>`, true);
    }
    clearTimeout(siteScan.missTimer);
    siteScan.missTimer = setTimeout(() => { siteScan.missCode = ''; siteScanHint(''); }, 2500);
}

function siteScanFound(product) {
    closeScanner();
    qpBeep(true);
    showProductSticker(product);
    // البحث بيمرق على كل الأصناف: منعملو بعد ما يبيّن الصنف، مش قبل
    const input = document.getElementById('search-input');
    if (!input) return;
    input.value = product.barcode ? String(product.barcode).trim() : (product.name || '');
    requestAnimationFrame(() => setTimeout(searchProducts, 0));
}

function closeProductSticker() {
    const modal = document.getElementById('scanned-sticker-modal');
    if (modal) modal.style.display = 'none';
}

// الملصق اللي بيبيّن الصنف بعد السكان
function showProductSticker(product) {
    let modal = document.getElementById('scanned-sticker-modal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'scanned-sticker-modal';
        modal.style.cssText = "display:flex; position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.7); z-index:99999; justify-content:center; align-items:center;";
        document.body.appendChild(modal);
    }
    const name = escapeHtml(product.name || 'صنف بلا اسم');
    const price = Number(product.price) > 0 ? '$' + Number(product.price).toFixed(2) : 'اسأل عن السعر';
    modal.style.display = 'flex';
    modal.innerHTML = `
        <div class="scanned-product-result" style="max-width: 280px; width:90%; padding: 20px; border: 2px solid #27ae60; border-radius: 15px; text-align: center; background: white; box-shadow: 0 5px 25px rgba(0,0,0,0.2); direction: rtl; font-family: 'Tajawal', sans-serif;">
            <div class="sticker-header" style="font-size: 0.95rem; color: #27ae60; font-weight: bold; margin-bottom: 10px;">
                <i class="fas fa-check-circle"></i> تم التعرف على المنتج
            </div>

            <img src="${escapeHtml(productImageSrc(product))}" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}'" alt="${name}" style="width: 90px; height: 90px; object-fit: contain; margin-bottom: 10px;">

            <div class="sticker-info">
                <h3 style="font-size: 1.1rem; margin: 5px 0; color:#2c3e50;">${name}</h3>
                <span class="sticker-category" style="font-size: 0.8rem; color: #7f8c8d; display:block; margin-bottom: 8px;">${escapeHtml(product.category || 'عام')}</span>
                <div class="sticker-price" style="font-size: 1.5rem; font-weight: bold; color: #e74c3c; margin-bottom: 15px;">${price}</div>
            </div>

            <div class="sticker-actions" style="display:flex; flex-direction:column; gap:8px;">
                <button class="add-btn-large" onclick="addToCart(${jsArg(product.id)}); closeProductSticker();" style="background: #27ae60; color: white; border: none; padding: 10px; font-size: 0.95rem; width: 100%; border-radius: 20px; cursor: pointer; font-weight:bold;">
                    <i class="fas fa-cart-plus"></i> إضافة للسلة
                </button>

                <button class="scan-next" onclick="closeProductSticker(); startScanner();" style="background: #2c3e50; color: white; border: none; padding: 10px; font-size: 0.95rem; width: 100%; border-radius: 20px; cursor: pointer; font-weight:bold;">
                    <i class="fas fa-barcode"></i> سكان صنف تاني
                </button>

                <button class="close-sticker" onclick="closeProductSticker();" style="font-size: 0.85rem; padding: 5px; background: none; border: none; color: #e74c3c; cursor: pointer; font-weight:bold; text-decoration:underline;">
                    <i class="fas fa-times"></i> إغلاق النافذة
                </button>
            </div>
        </div>
    `;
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

// 2. دالة الإضافة اليدوية (المبلغ المخصص)
async function confirmManualPoints() {
    const phone = document.getElementById('admin-phone').value;
    const amount = parseFloat(document.getElementById('admin-amount').value);
    
    if (!phone || !amount) return alert("يرجى ملء الخانات");

    const pointsEarned = Math.floor(amount / 5);

    try {
        await addLoyaltyPoints(phone.trim(), pointsEarned);
    } catch (e) {
        return alert("خطأ: " + (e && e.message ? e.message : e));
    }

    alert(`تمت إضافة ${pointsEarned} نقطة بنجاح!`);
    hideManualAddForm();
}

// 3. وظيفة سريعة لإضافة نقاط (مثلاً عند شراء قطعة بـ 5$)
async function quickAdd(phone) {
    await addLoyaltyPoints(phone, 1);
}

// 🔐 لم يعد يُشغَّل عند فتح الصفحة: قائمة الزبائن للإدارة فقط (loadLoyaltyCustomersRealtime بعد الدخول)

// دالات إظهار وإخفاء النافذة
function showManualAddForm() { document.getElementById('manual-points-modal').style.display = 'flex'; }
window.hideManualAddForm = function() { 
    const modal = document.getElementById('manual-points-modal');
    if (modal) {
        modal.style.display = 'none'; 
    } else {
        console.error("لم يتم العثور على عنصر يحمل الـ ID: manual-points-modal");
    }
};
function filterCustomers() {
    let input = document.getElementById("searchCustomer");
    let filter = input.value.toLowerCase();
    let table = document.getElementById("customers-table");
    let tr = table.getElementsByTagName("tr");

    // نمر على كل صفوف الجدول (باستثناء الرأس)
    for (let i = 1; i < tr.length; i++) {
        let td = tr[i].getElementsByTagName("td")[0]; // العمود الأول (رقم الهاتف)
        if (td) {
            let txtValue = td.textContent || td.innerText;
            if (txtValue.toLowerCase().indexOf(filter) > -1) {
                tr[i].style.display = ""; // إظهار الصف
            } else {
                tr[i].style.display = "none"; // إخفاء الصف
            }
        }
    }
}
// دالة لتحديث الكمية في واجهة العرض
// دالة لتحديث الكمية مع مراعاة المخزن المتوفر

function updateOffersBanner(productsList) {
    const bannerSection = document.getElementById('offers-banner');
    const slider = document.getElementById('banner-slider');
    
    // نختار فقط المنتجات التي عليها عرض وليست نافذة
    const offerProducts = productsList.filter(p => p.oldPrice && parseFloat(p.oldPrice) > parseFloat(p.price) && !p.isOutOfStock);

    if (offerProducts.length > 0) {
        if(bannerSection) bannerSection.style.display = 'block';
        if(slider) {
            slider.innerHTML = '';
            offerProducts.forEach(product => {
                const discount = Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100);
                
                slider.innerHTML += `
                    <div class="banner-item">
                        <img src="${productImageSrc(product)}" loading="lazy" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}'">
                        <div style="flex-grow: 1; text-align: right;">
                            <span class="banner-discount-badge">خصم ${discount}%</span>
                            <h4 style="margin: 5px 0; font-size: 0.9rem;">${product.name}</h4>
                            <div style="display: flex; gap: 8px; align-items: baseline;">
                                <span style="color: #27ae60; font-weight: bold; font-size: 1.1rem;">$${product.price}</span>
                                <span style="text-decoration: line-through; color: #888; font-size: 0.8rem;">$${product.oldPrice}</span>
                            </div>
                            <button onclick="addToCart('${product.id}')" style="background:#27ae60; color:white; border:none; border-radius:4px; padding:4px 10px; cursor:pointer; width:100%; margin-top:5px;">أضف للعرض</button>
                        </div>
                    </div>
                `;
            });
        }
    } else {
        if(bannerSection) bannerSection.style.display = 'none';
    }
}

function updateShopStatus() {
    const statusText = document.getElementById('shop-status-text');
    const body = document.body; // للتحكم في خلفية الموقع
    if (!statusText) return;

    const now = new Date();
    const hour = now.getHours(); // يجلب الساعة الحالية (0-23)
    const minutes = now.getMinutes();

    // تحديد ساعات العمل (من 8:00 صباحاً حتى 10:00 مساءً)
    const openingHour = 8;
    const closingHour = 22;

    if (hour >= openingHour && hour < closingHour) {
        // --- حالة المتجر: مفتوح ---
        if (hour === closingHour - 1) {
            statusText.innerText = `مفتوح (يغلق خلال ${60 - minutes} دقيقة) ⏳`;
            statusText.style.color = "#f39c12"; // لون برتقالي للتنبيه
        } else {
            statusText.innerText = "مفتوح الآن ✅";
            statusText.style.color = "#27ae60"; // أخضر مريح للعين
        }
        
        // إرجاع الألوان العادية للموقع
        body.style.backgroundColor = "white"; 
        body.style.filter = "none";
        
    } else {
        // --- حالة المتجر: مغلق ---
        let waitHours = (hour < openingHour) ? (openingHour - hour) : (24 - hour + openingHour);
        statusText.innerText = `مغلق الآن ❌ (يفتح بعد ${waitHours} ساعة)`;
        
        statusText.style.color = "#e74c3c"; // أحمر واضح
        
        body.style.transition = "all 0.5s ease"; // انتقال ناعم للألوان
        body.style.backgroundColor = "#f4f4f4"; // خلفية رمادية فاتحة
    }
}

// تشغيل الدالة عند تحميل الصفحة
window.addEventListener('DOMContentLoaded', updateShopStatus);

// تحديث الحالة كل دقيقة
setInterval(updateShopStatus, 60000);

function repeatLastOrder() {
    const lastOrder = localStorage.getItem('last_order');
    if (lastOrder) {
        cart = JSON.parse(lastOrder);
        if(typeof updateCartCount === "function") updateCartCount();
        if(typeof renderCartItems === "function") renderCartItems();
        if(typeof updateRewardProgress === "function") updateRewardProgress();
        alert("تمت إضافة منتجات آخر طلب إلى سلتك!");
    } else {
        alert("لا يوجد طلبات سابقة مسجلة.");
    }
}

function closeSuccessModal() {
    const modal = document.getElementById('success-modal');
    if(modal) modal.style.display = 'none';
    location.reload(); 
}

async function checkMyPoints() {
    const phoneInput = document.getElementById('check-phone-input');
    const resultDiv = document.getElementById('points-result');

    if (!phoneInput || !phoneInput.value.trim()) {
        alert("يرجى إدخال رقم الهاتف أولاً!");
        return;
    }

    const phone = phoneInput.value.trim();
    resultDiv.style.color = "#2c3e50"; 
    resultDiv.innerText = "جاري الفحص... ⏳";

    try {
        const cleaned = cleanPhone(phone);
        const doc = isValidPhone(cleaned) ? await db.collection(LOYALTY_PUBLIC).doc(cleaned).get() : null;

        if (doc && doc.exists) {
            const totalPoints = Number(doc.data().points) || 0;

            resultDiv.style.color = "#27ae60";
            resultDiv.innerHTML = `رصيدك الحالي هو: <span style="font-size: 28px;">${totalPoints}</span> نقطة 🏆`;
        } else {
            resultDiv.style.color = "#e74c3c"; 
            resultDiv.innerText = "هذا الرقم غير مسجل في نظام النقاط لدينا.";
        }

        // نقل السطر إلى هنا ليعمل تلقائياً وبأمان فور ظهور النتيجة للزبون
        resultDiv.scrollIntoView({ behavior: 'smooth', block: 'center' });

    } catch (error) {
        console.error("خطأ في جلب النقاط:", error);
        resultDiv.style.color = "#e74c3c";
        resultDiv.innerText = "حدث خطأ أثناء الاتصال. تأكد من الإنترنت.";
    }
}

function getLocation() {
    const status = document.getElementById('location-status');
    const addressInput = document.getElementById('customer-address');
    const locationUrlInput = document.getElementById('location-url');

    if (!navigator.geolocation) {
        if(status) status.innerText = "متصفحك لا يدعم تحديد الموقع.";
        return;
    }

    if(status) status.innerText = "جاري تحديد موقعك... ⏳";

    navigator.geolocation.getCurrentPosition((position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        
        const mapLink = `https://www.google.com/maps?q=${lat},${lon}`;
        if(locationUrlInput) locationUrlInput.value = mapLink;
        
        if(status) {
            status.style.color = "#27ae60";
            status.innerText = "✅ تم تحديد الموقع بنجاح!";
        }
        if(addressInput) addressInput.value = "تم تحديد الموقع عبر الخريطة 📍";
    }, (error) => {
        if(status) {
            status.style.color = "#e74c3c";
            status.innerText = "فشل التحديد: يرجى إعطاء الإذن للموقع.";
        }
    });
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
// دالة ذكية لعرض الموظفين داخل الجدول بشكل تلقائي ومستمر
// 1. دالة العرض المحدثة لتوليد زر الحذف لكل موظف تلقائياً
function listenToStaffChanges() {
    if (typeof db !== "undefined" && document.getElementById('staff-table-body')) {
        db.collection("staff").orderBy("createdAt", "desc").onSnapshot(snapshot => {
            const tableBody = document.getElementById('staff-table-body');
            let rowsHtml = "";
            
            if (snapshot.empty) {
                tableBody.innerHTML = `<tr><td colspan="3" style="padding: 15px; text-align: center; color: #999;">لا يوجد موظفين مسجلين حالياً</td></tr>`;
                return;
            }

            snapshot.forEach(doc => {
                const staff = doc.data();
                const docId = doc.id; // الحصول على معرف المستند الفرعي للحذف
                const displayName = staff.name || staff.username || "بدون اسم";
                const displayPin = staff.pin || "****";
                
                rowsHtml += `
                    <tr style="border-bottom: 1px solid #eee;">
                        <td style="padding: 12px; font-weight: bold; color: #333;">${displayName}</td>
                        <td style="padding: 12px; color: #666; font-family: monospace;">${displayPin}</td>
                        <td style="padding: 12px; text-align: center;">
                            <button onclick="deleteStaff('${docId}', '${displayName}')" 
                                    style="background: #e74c3c; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer; font-weight: bold; font-size: 0.8rem; transition: 0.2s;">
                                <i class="fa fa-trash"></i> حذف
                            </button>
                        </td>
                    </tr>
                `;
            });
            
            tableBody.innerHTML = rowsHtml;
        }, error => {
            console.error("خطأ أثناء جلب الموظفين للجدول:", error);
        });
    }
}

// 2. 🔥 دالة الحذف الذكية من قاعدة البيانات مباشرة 🔥
async function deleteStaff(docId, staffName) {
    if (confirm(`هل أنت متأكد من حذف الموظف (${staffName}) نهائياً؟`)) {
        try {
            await db.collection("staff").doc(docId).delete();
            alert(`تم حذف الموظف ${staffName} بنجاح 🗑️`);
        } catch (error) {
            alert("خطأ أثناء الحذف: " + error.message);
        }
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


function convertToLBP() {
    const usdInput = document.getElementById('new-price'); 
    const lbpInput = document.getElementById('new-price-lbp');
    if (usdInput && lbpInput) {
        const val = parseFloat(usdInput.value) || 0;
        lbpInput.value = Math.round((val * exchangeRate) / 500) * 500;
        if(typeof calculateProfit === "function") calculateProfit(); 
    }
}

function convertToUSD() {
    const usdInput = document.getElementById('new-price');
    const lbpInput = document.getElementById('new-price-lbp');
    if (usdInput && lbpInput && exchangeRate > 0) {
        const val = parseFloat(lbpInput.value) || 0;
        usdInput.value = (val / exchangeRate).toFixed(2);
        if(typeof calculateProfit === "function") calculateProfit();
    }
}

function displayCurrentRate() {
    const rateElement = document.getElementById('admin-rate-display');
    if (rateElement) {
        // تصحيح: تم تغيير rate إلى exchangeRate ليتوافق مع كودك
        rateElement.innerText = "سعر الصرف الحالي: " + exchangeRate.toLocaleString() + " L.L";
    }
}

window.onload = function() {
    displayCurrentRate();
    if(typeof updateShopStatus === "function") updateShopStatus(); 
    if(typeof renderCartItems === "function") renderCartItems();  
};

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

window.addEventListener('load', () => {
    let savedRate = localStorage.getItem('exchangeRate');
    if (savedRate) {
        exchangeRate = parseFloat(savedRate); 
        
        const rateDisplay = document.getElementById('admin-rate-display');
        if (rateDisplay) {
            rateDisplay.innerText = exchangeRate.toLocaleString() + " L.L";
        }
    }
});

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
function calculateProfit() {
    const purchaseInput = document.getElementById('product-cost-input') || document.getElementById('purchase-price');
    const saleInput = document.getElementById('new-price');
    const profitDisplay = document.getElementById('profit-margin');

    // 🛠️ تأمين إضافي: جلب حقل سعر الشراء بالليرة الجديد لمنع حدوث تداخل أثناء الحساب اللحظي
    const purchaseLbpInput = document.getElementById('product-cost-lbp-input');

    if(!purchaseInput || !saleInput || !profitDisplay) return;

    // قراءة القيم وتحويلها إلى أرقام عشرية (كودك الأصلي)
    const purchase = parseFloat(purchaseInput.value) || 0;
    const sale = parseFloat(saleInput.value) || 0;

    // إذا كان سعر الشراء بالدولار صفراً ولكن يوجد قيمة في حقل الليرة، نقوم بحساب النسبة بناءً عليها منعاً للـ NaN
    let finalPurchase = purchase;
    if (finalPurchase === 0 && purchaseLbpInput && typeof exchangeRate !== 'undefined') {
        const purchaseLbp = parseFloat(purchaseLbpInput.value) || 0;
        if (purchaseLbp > 0) {
            finalPurchase = purchaseLbp / exchangeRate;
        }
    }

    // تطبيق الشرط الخاص بك تماماً باستخدام القيمة المحققة آلياً
    if (finalPurchase > 0 && sale > 0) {
        // معادلتك الحسابية الأصلية بالكامل
        const profitPercent = ((sale - finalPurchase) / finalPurchase) * 100;
        
        // طباعة النسبة وتلوينها بدقة صارمة (أكواد الألوان والـ % الخاصة بك بالكامل)
        profitDisplay.value = profitPercent.toFixed(1) + "%";
        profitDisplay.style.color = profitPercent >= 0 ? "#2e7d32" : "#d32f2f";
    } else {
        // الحفاظ على حالة التصفير الأصلية لديك
        profitDisplay.value = "0%";
        profitDisplay.style.color = "#388e3c"; // الحفاظ على اللون الأخضر الافتراضي للنسبة الصفرية
    }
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

async function checkAdminPassword() {
    const input = document.getElementById('adminPassInput');
    if(!input) return;
    const enteredPass = input.value;

    if (await verifyStaffPin('finance', enteredPass, 'فتح الكاشير')) {
        window.location.href = "cashier.html";
    } else {
        alert("كلمة المرور خاطئة!");
        input.value = '';
    }
}

document.getElementById('adminPassInput')?.addEventListener('keypress', function (e) {
    if (e.key === 'Enter') {
        checkAdminPassword();
    }
});

// =========================================================
// متغيرات عالمية مضافة للتحكم بالعرض السريع بصفحة الـ Admin
// =========================================================
let adminDisplayedCount = 50; // عرض 50 منتجاً فقط كدفعة أولى لمنع التعليق
let adminOriginalProducts = []; // حفظ نسخة من كافة بضائع المستودع للبحث السريع
let adminFilteredProducts = []; // حفظ نسخة للبضائع التي تمت تصفيتها

// 1. دالة جلب وترتيب بضائع المخزن المحسنة (صاروخية ولا تعلق)
async function loadInventory() {
    const tbody = document.getElementById('inventory-table-body');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">جاري ترتيب المخزن... <i class="fas fa-sort-amount-down-alt"></i></td></tr>';

    try {
        let productsList = [];
        // توفير القراءات: المنتجات محمّلة أصلاً بالذاكرة (loadProducts)، ما في داعي نقرأ 15,000 صنف مرة تانية
        if (Array.isArray(products) && products.length > 0) {
            productsList = products.map(p => ({
                ...p,
                stock: (p.stock !== undefined && p.stock !== null) ? p.stock : 0
            }));
        } else {
            const snapshot = await db.collection("products").get();
            if (snapshot.empty) {
                tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">لا توجد منتجات.</td></tr>';
                return;
            }
            snapshot.forEach(doc => {
                const data = doc.data();
                productsList.push({
                    id: doc.id,
                    ...data,
                    stock: (data.stock !== undefined && data.stock !== null) ? data.stock : 0
                });
            });
        }

        // ترتيب المنتجات حسب النواقص لتظهر في الصدارة
        productsList.sort((a, b) => a.stock - b.stock);

        // الحفاظ على المتغيرات العالمية للتحكم السريع
        adminOriginalProducts = [...productsList];
        adminFilteredProducts = [...productsList];
        adminDisplayedCount = 50; // تصفير العداد عند كل تحميل جديد

        // استدعاء الدالة الفرعية لرسم الجدول مجزأً
        renderInventoryTable();

    } catch (error) {
        console.error("Sorting Error:", error);
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; color:red;">خطأ في الترتيب: ${error.message}</td></tr>`;
    }
}

// 2. دالة فرعية تم عزلها لرسم أسطر الجدول بالتجزئة الذكية (بدون حذف أي منطق خاص بك)
function renderInventoryTable() {
    const tbody = document.getElementById('inventory-table-body');
    if (!tbody) return;

    tbody.innerHTML = ''; 

    // أخذ الشريحة المطلوبة فقط بناءً على العداد الحالي (50، 100، 150...)
    const sliceToDisplay = adminFilteredProducts.slice(0, adminDisplayedCount);

    if (sliceToDisplay.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px; color:#999;">لم يتم العثور على نتائج مطابقة للبحث.</td></tr>';
        removeAdminMoreBtn();
        return;
    }

    sliceToDisplay.forEach(product => {
        const id = product.id;
        const stock = product.stock;
        
        const statusClass = stock <= 5 ? 'stock-low' : 'stock-ok';
        const statusText = stock <= 0 ? '❌ نافذ' : (stock <= 5 ? '📉 منخفض' : '✅ متوفر');

        const row = `
            <tr style="border-bottom: 1px solid #eee; background: ${stock <= 5 ? '#fff5f5' : 'transparent'};">
                <td style="padding: 15px; font-weight: bold;">${product.name || 'بدون اسم'}</td>
                <td style="padding: 15px; text-align: center;"><span class="${statusClass}">${stock}</span></td>
                <td style="padding: 15px; text-align: center;">${statusText}</td>
                <td style="padding: 15px; text-align: center;">
                    <div style="display: flex; gap: 5px; justify-content: center;">
                        <input type="number" id="add-qty-${id}" placeholder="+" style="width: 60px; padding: 6px; border-radius: 6px; border: 1px solid #ddd; text-align: center;">
                        <button onclick="updateStock('${id}', ${stock})" style="background: #27ae60; color: white; border: none; padding: 6px 12px; border-radius: 6px; cursor: pointer;">
                            <i class="fas fa-plus"></i>
                        </button>
                    </div>
                </td>
            </tr>`;
        tbody.insertAdjacentHTML('beforeend', row);
    });

    // التحكم بظهور وإخفاء زر "عرض المزيد" بأسفل الجدول تلقائياً
    handleAdminMoreButton();
}

// 3. دالة البحث الاحترافية السريعة جداً (تبحث في الذاكرة بدلاً من تعليق العناصر)
function searchInventory() {
    let input = document.getElementById('inventorySearch').value.toLowerCase().trim();
    
    // البحث الفوري في المصفوفة الأصلية المخزنة بالذاكرة 
    adminFilteredProducts = adminOriginalProducts.filter(product => {
        const name = (product.name || "").toLowerCase();
        const barcode = (product.barcode || "").toLowerCase();
        const cat = (product.category || "").toLowerCase();
        return name.includes(input) || barcode === input || cat.includes(input);
    });

    // عند البحث نقوم بإعادة تصفير عداد المشاهدة لعرض أول 50 نتيجة مطابقة بسرعة فائقة
    adminDisplayedCount = 50;
    renderInventoryTable();
}

// 4. دالة إدارة زر "عرض المزيد" المضافة لحماية الشاشة

async function updateStock(productId, currentStock) {
    const input = document.getElementById(`add-qty-${productId}`);
    if(!input) return;
    const addedValue = parseInt(input.value);

    if (isNaN(addedValue) || addedValue <= 0) {
        alert("يرجى إدخال كمية صحيحة");
        return;
    }

    try {
        const newStock = currentStock + addedValue;
        
        // 1. الحفظ الذكي والآمن في الفايربيس (كودك المحدث)
        await db.collection("products").doc(productId).update({
            stock: firebase.firestore.FieldValue.increment(addedValue),
            ...productStamp()
        });
        
        // 🛠️ التحديث الذكي: تحديث القيمة داخل المصفوفات المحلية فوراً
        if (typeof adminOriginalProducts !== 'undefined') {
            let p1 = adminOriginalProducts.find(p => p.id === productId);
            if (p1) p1.stock = newStock;
            // 🎯 إعادة ترتيب المصفوفة الأصلية لتصعد الكميات الأقل والنواقص للأعلى دائماً
            adminOriginalProducts.sort((a, b) => a.stock - b.stock);
        }
        if (typeof adminFilteredProducts !== 'undefined') {
            let p2 = adminFilteredProducts.find(p => p.id === productId);
            if (p2) p2.stock = newStock;
            // 🎯 إعادة ترتيب مصفوفة التصفية (البحث) لضمان استقرار الترتيب بالكمية
            adminFilteredProducts.sort((a, b) => a.stock - b.stock);
        }
        
        alert("تم تحديث المخزن بنجاح");
        
        // 🛠️ الإصلاح السحري: تصفير قيمة الخانة في الواجهة أولاً قبل إعادة بناء الجدول
        input.value = '';
        
        // 2. تحديث المخزن وإعادة رسم الجدول بالكميات والترتيب الجديد حياً
        if (typeof renderInventoryTable === 'function') {
            renderInventoryTable();
        } else {
            loadInventory(); 
        }
        
    } catch (error) {
        alert("حدث خطأ أثناء التحديث");
    }
}
function handleAdminMoreButton() {
    removeAdminMoreBtn(); // مسح القديم أولاً لمنع التكرار

    if (adminDisplayedCount < adminFilteredProducts.length) {
        const table = document.querySelector('.inventory-container') || document.getElementById('inventory-table-body').parentElement;
        const btn = document.createElement('button');
        btn.id = 'admin-load-more-btn';
        btn.innerHTML = `<i class="fas fa-plus-circle"></i> عرض المزيد من المنتجات (${adminFilteredProducts.length - adminDisplayedCount} صنف متبقي)`;
        btn.style = "width: 94%; margin: 15px 3%; padding: 12px; background: #e74c3c; color: white; border: none; border-radius: 8px; font-weight: bold; cursor: pointer; font-family: 'Tajawal', sans-serif; display: block; text-align: center;";
        
        btn.onclick = function() {
            adminDisplayedCount += 50; // زيادة 50 منتجاً إضافياً عند الضغط
            renderInventoryTable();
        };
        table.after(btn);
    }
}

function removeAdminMoreBtn() {
    const existingBtn = document.getElementById('admin-load-more-btn');
    if (existingBtn) existingBtn.remove();
}
async function updateGlobalExchangeRate(newRate) {
    if(!newRate) return;
    try {
        await db.collection("settings").doc("exchange_rate").set({
            value: parseInt(newRate),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        });
        exchangeRate = parseInt(newRate);
        localStorage.setItem('exchangeRate', exchangeRate);
        alert("✅ تم تحديث سعر الصرف بنجاح");
        location.reload(); 
    } catch (error) {
        alert("❌ فشل التحديث");
    }
}

// تشغيل المستمعات والتحميلات بأمان لجميع الصفحات
// تشغيل المستمعات والتحميلات بأمان لجميع الصفحات
document.addEventListener('DOMContentLoaded', () => {
    // 🔐/توفير: جدول المخزن للإدارة فقط، بيتحمّل عند دخول الإدارة (enterAdminMode) مش لكل زائر

    document.getElementById('new-price')?.addEventListener('input', convertToLBP);
    document.getElementById('new-price-lbp')?.addEventListener('input', convertToUSD);
    document.getElementById('purchase-price')?.addEventListener('input', calculateProfit);
    document.getElementById('product-cost-input')?.addEventListener('input', calculateProfit);

    const usdIn = document.getElementById('new-price');
    if (usdIn) {
        usdIn.addEventListener('input', () => {
            const specialOfferInput = document.getElementById('special-offer-percentage');
            if (specialOfferInput) specialOfferInput.value = "";
            const oldPriceInput = document.getElementById('product-old-price');
            if (oldPriceInput) oldPriceInput.value = "";
            convertToLBP();    
            calculateProfit(); 
        });
    }

    const lbpIn = document.getElementById('new-price-lbp');
    if (lbpIn) {
        lbpIn.addEventListener('input', () => {
            const specialOfferInput = document.getElementById('special-offer-percentage');
            if (specialOfferInput) specialOfferInput.value = "";
            const oldPriceInput = document.getElementById('product-old-price');
            if (oldPriceInput) oldPriceInput.value = "";
            convertToUSD();    
            calculateProfit(); 
        });
    }

    // ⚡ إلغاء تفاعل الخانة القديم بالكامل واستبداله لمنع السلوك السابق
    const oldInput = document.getElementById('barcode-input');
    if (oldInput) {
        const newInput = oldInput.cloneNode(true);
        oldInput.parentNode.replaceChild(newInput, oldInput);

        // منع إرسال الـ Form إن وجد عند الضغط على Enter
        if (newInput.form) {
            newInput.form.addEventListener('submit', (e) => e.preventDefault());
        }

        newInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                
                const val = newInput.value.trim();
                if (val) {
                    addProduct(val);
                }
            }
        });
    }
});
// 🛠️ 1. الدالة الشاملة للبحث والإضافة بالسلة مع دعم الكمية المباشرة (مثل 5*1)
function handleBarcodeSearch(rawInput) {
    if (!rawInput) return;

    let addedQty = 1;
    let searchQuery = String(rawInput).trim();

    // تفكيك عملية الضرب (الكمية * الباركود)
    if (searchQuery.includes('*')) {
        const parts = searchQuery.split('*');
        const parsedQty = parseFloat(parts[0]);
        if (!isNaN(parsedQty) && parsedQty > 0) {
            addedQty = parsedQty;
            searchQuery = parts[1] ? parts[1].trim() : '';
        }
    }

    if (!searchQuery) {
        alert("⚠️ يرجى إدخال الباركود أو اسم المنتج بعد النجمة (*)");
        return;
    }

    // البحث عن المنتج بالباركود أو الاسم
    const p = products.find(i => String(i.barcode) === String(searchQuery) || i.name === searchQuery);

    if (p) {
        const exist = cart.find(c => c.id === p.id || (c.barcode && p.barcode && String(c.barcode) === String(searchQuery)));

        if (exist) {
            if (p.stock !== undefined && (exist.qty + addedQty) > p.stock) {
                alert(`⚠️ خطأ: لا يمكن إضافة المزيد! المخزون المتاح من هذا المنتج هو ${p.stock} فقط.`);
                const inputElem = document.getElementById('barcode-input');
                if (inputElem) inputElem.value = '';
                return;
            }
            if (p.stock === undefined || (exist.qty + addedQty) <= p.stock) {
                exist.qty += addedQty;
                if (typeof lastAddedIndex !== 'undefined') lastAddedIndex = cart.indexOf(exist);
            } else {
                alert("لا يوجد كمية كافية!");
            }
        } else {
            if (p.stock === undefined || p.stock >= addedQty) {
                cart.push({ ...p, qty: addedQty });
                if (typeof lastAddedIndex !== 'undefined') lastAddedIndex = cart.length - 1;
            } else {
                alert("نفذ المخزون!");
            }
        }
        if (typeof renderCart === 'function') renderCart();
        const inputElem = document.getElementById('barcode-input');
        if (inputElem) inputElem.value = '';
    } else {
        alert(`⚠️ لم يتم العثور على المنتج بالباركود: ${searchQuery}`);
        const inputElem = document.getElementById('barcode-input');
        if (inputElem) inputElem.value = '';
    }
}

// دالة addProduct القديمة تحول تلقائياً للدالة الشاملة
function addProduct(query) {
    handleBarcodeSearch(query);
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
const imgNormCode = v => String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g, '').replace(/^'+/, '').toLowerCase();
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
function xEscImg(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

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
            const cost = costI >= 0 ? Math.max(0, newProdNum(r[costI]) || 0) : 0;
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
            const cost = costI >= 0 ? newProdNum(r[costI]) : NaN;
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
                const cost = costIndex !== -1 ? (parseFloat(columns[costIndex]?.trim()) || 0) : 0;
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
// 🔥 دالة البحث الفوري داخل جدول الجرد دون التأثير على جلب البيانات الأصلي 🔥
function searchInventoryTable() {
    // قراءة النص المكتوب في خانة البحث وتحويله للاحرف الصغيرة
    const filter = document.getElementById("inventory-search-input").value.toLowerCase().trim();
    const tbody = document.getElementById("inventory-table-body");
    
    if (!tbody) return;
    
    // الحصول على جميع السطور (rows) بداخل الـ tbody
    const rows = tbody.getElementsByTagName("tr");
    
    for (let i = 0; i < rows.length; i++) {
        // العمود الأول (index 0) هو المسؤول عن اسم الصنف
        const itemCell = rows[i].getElementsByTagName("td")[0];
        
        if (itemCell) {
            const itemName = itemCell.textContent || itemCell.innerText;
            
            // إذا كان اسم الصنف يحتوي على الكلمة المكتوبة يظهر، وإلا يختفي
            if (itemName.toLowerCase().indexOf(filter) > -1) {
                rows[i].style.display = "";
            } else {
                rows[i].style.display = "none";
            }
        }
    }
}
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
// ==========================================
// دالة جلب ملخص مبيعات اليوم وأداء الموظفين من Firebase
// ==========================================
async function loadTodayStaffPerformance() {
    try {
        // 1. تحديد بداية ونهاية اليوم الحالي بالكامل
        const startOfDay = new Date();
        startOfDay.setHours(0, 0, 0, 0);
        
        const endOfDay = new Date();
        endOfDay.setHours(23, 59, 59, 999);

        // 2. جلب فواتير اليوم من مجموعة الفواتير (تأكد من مطابقة اسم الـ Collection لديك مثلاً 'sales' أو 'orders')
        // سنعتمد هنا على اسم الـ Collection الشائع في ملفك وهو 'sales' أو 'orders'
        // توفير القراءات: فواتير اليوم فقط بدل كل الفواتير من أول يوم
        const salesSnap = await db.collection('sales')
            .where('time', '>=', firebase.firestore.Timestamp.fromDate(startOfDay))
            .get();

        let todayTotalUSD = 0;
        let todayOrdersCount = 0;
        let lastEmployeeName = "غير محدد";
        
        // كائن (Object) لتجميع أداء كل موظف على حدة
        const staffData = {};

        salesSnap.forEach(doc => {
            const data = doc.data();
            if (data && data.time) {
                const invoiceDate = data.time.toDate(); // تحويل التوقيت

                // فحص إذا كانت الفاتورة تابعة لليوم الحالي
                if (invoiceDate >= startOfDay && invoiceDate <= endOfDay) {
                    // جلب اسم الموظف من الفاتورة (يدعم الحقول المحتملة: cashierName أو employee أو staff)
                    const empName = data.cashierName || data.employee || data.staff || "موظف عام";
                    const amt = parseFloat(data.totalUSD || data.total_usd || data.total || 0);

                    // تحديث الإجمالي العام لليوم
                    todayTotalUSD += amt;
                    todayOrdersCount++;
                    lastEmployeeName = empName; // آخر موظف قام بعملية بيع

                    // تجميع البيانات لكل موظف بشكل منفصل
                    if (!staffData[empName]) {
                        staffData[empName] = { orders: 0, total: 0 };
                    }
                    staffData[empName].orders += 1;
                    staffData[empName].total += amt;
                }
            }
        });

        // 3. تحديث العناصر العلوية في الواجهة (ملخص اليوم)
        if (document.getElementById("today-employee-name")) {
            document.getElementById("today-employee-name").innerText = lastEmployeeName;
        }
        if (document.getElementById("today-total-usd")) {
            document.getElementById("today-total-usd").innerText = todayTotalUSD.toFixed(2) + " $";
        }
        if (document.getElementById("today-orders-count")) {
            document.getElementById("today-orders-count").innerText = todayOrdersCount;
        }

        // 4. بناء وتحديث جدول "أداء الموظفين" بالبيانات الحية
        const performanceBody = document.getElementById("staff-performance-body");
        if (performanceBody) {
            performanceBody.innerHTML = ""; // تصفير الجدول قبل التعبئة

            // تحويل كائن الموظفين إلى أسطر داخل الجدول
            Object.keys(staffData).forEach(worker => {
                const row = `
                    <tr style="border-bottom: 1px solid #eee;">
                        <td style="padding: 10px; color: black; font-weight: bold;">👤 ${worker}</td>
                        <td style="padding: 10px; text-align: center; color: black;">${staffData[worker].orders}</td>
                        <td style="padding: 10px; text-align: center; color: #27ae60; font-weight: bold;">${staffData[worker].total.toFixed(2)} $</td>
                    </tr>
                `;
                performanceBody.innerHTML += row;
            });

            // إذا لم تكن هناك مبيعات اليوم
            if (Object.keys(staffData).length === 0) {
                performanceBody.innerHTML = `<tr><td colspan="3" style="padding: 15px; text-align: center; color: #999;">لا توجد مبيعات مسجلة للموظفين اليوم بعد.</td></tr>`;
            }
        }

    } catch (error) {
        console.error("خطأ أثناء جلب أداء الموظفين:", error);
    }
}

// تشغيل الدالة تلقائياً عند تحميل الصفحة لضمان عرض البيانات فوراً
// 🔐/توفير: أداء الموظفين للإدارة فقط — بيشتغل من startAdminListeners بعد الدخول، كل 5 دقايق
function startStaffPerformanceTimer() {
    if (window.__staffPerfTimer) return;
    loadTodayStaffPerformance();
    window.__staffPerfTimer = setInterval(() => {
        if (document.visibilityState === 'visible') loadTodayStaffPerformance();
    }, 5 * 60 * 1000);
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
// --- دالة جلب وعرض زبائن الولاء حياً في الجدول ---
// --- دالة جلب وعرض زبائن الولاء حياً في الجدول المحدثة بالكامل مع الحذف ---
// --- 1. دالة إضافة النقاط يدوياً عند الضغط على زر (إضافة 5$) ---
function addManualPoints(userId, pointsAmount = 1) {
    if (!userId) return;

    // تأكيد العملية لحماية البيانات من الضغط العشوائي
    if (confirm(`هل تريد إضافة نقاط بقيمة 5$ (تعادل ${pointsAmount} نقطة) لحساب هذا الزبون؟`)) {
        // users + النسخة العامة سوا
        addLoyaltyPoints(userId, pointsAmount, {
            lastPurchase: firebase.firestore.FieldValue.serverTimestamp()
        })
        .then(() => {
            alert("🎯 تم إضافة النقاط بنجاح وتحديث حساب الزبون!");
        })
        .catch((error) => {
            console.error("خطأ أثناء إضافة النقاط يدوياً: ", error);
            alert("فشل إضافة النقاط: " + error.message);
        });
    }
}

// --- 2. دالة جلب وعرض زبائن الولاء حياً في الجدول المحدثة بالكامل لربط الزرين معاً ---
function loadLoyaltyCustomersRealtime() {
    const listContainer = document.getElementById("customers-list");
    if (!listContainer) return; 
    
    db.collection("users").onSnapshot((querySnapshot) => {
        listContainer.innerHTML = ''; 

        querySnapshot.forEach((doc) => {
            const data = doc.data();

            // فحص النقاط والتاريخ لضمان التوافق مع القديم والجديد
            const totalPoints = data.totalPoints !== undefined ? data.totalPoints : (data.points !== undefined ? data.points : 0);

            let lastActivity = "لا يوجد";
            if (data.lastPurchase) {
                lastActivity = new Date(data.lastPurchase.seconds * 1000).toLocaleDateString('ar-LB');
            } else if (data.lastOrder) {
                lastActivity = new Date(data.lastOrder.seconds * 1000).toLocaleDateString('ar-LB');
            }

            const customerPhone = data.phone || doc.id;

            // بناء أسطر الجدول وتمرير المعرف doc.id لدالة الإضافة ودالة الحذف بنجاح
            listContainer.innerHTML += `
                <tr>
                    <td style="font-weight: 700; direction: ltr; text-align: right;">${escapeHtml(customerPhone)}</td>
                    <td style="font-weight: bold; color: #2ecc71;">${escapeHtml(totalPoints)} نقطة</td>
                    <td>${escapeHtml(lastActivity)}</td>
                    <td>
                        <button class="btn-add-5" style="background-color: #2ecc71; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;" onclick="addManualPoints(${jsArg(doc.id)}, 1)">إضافة 5$</button>

                        <button class="btn-delete" style="background-color: #e74c3c; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer;" onclick="deleteLoyaltyUser(${jsArg(doc.id)})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </td>
                </tr>
            `;
        });
    }, (error) => {
        console.error("خطأ أثناء جلب زبائن الولاء: ", error);
    });
}
// --- دالة حذف زبون الولاء نهائياً من قاعدة البيانات ---
function deleteLoyaltyUser(userId) {
    if (!userId) return;
    
    // إظهار نافذة تأكيد حمايةً من الحذف بالخطأ
    if (confirm("هل أنت متأكد من حذف هذا الزبون نهائياً؟ لا يمكن التراجع عن هذه العملية.")) {
        deleteLoyaltyCustomerDocs(userId)
        .then(() => {
            alert("تم حذف الزبون بنجاح.");
        })
        .catch((error) => {
            console.error("خطأ أثناء حذف الزبون: ", error);
            alert("فشل الحذف: " + error.message);
        });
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

function getTotalAvailablePieces(pieceProduct) {
    if (!pieceProduct || Boolean(pieceProduct.isOutOfStock)) return 0;

    const ownStock = Math.max(0, Number(pieceProduct.stock) || 0);
    const linkedBox = typeof findLinkedBoxForPiece === "function"
        ? findLinkedBoxForPiece(pieceProduct)
        : null;

    if (!linkedBox || Boolean(linkedBox.isOutOfStock)) {
        return ownStock;
    }

    const boxStock = Math.max(0, Number(linkedBox.stock) || 0);
    const perBox = Math.max(0, Number(linkedBox.piecesPerBox) || 0);
    return ownStock + (boxStock * perBox);
}

function findLinkedBoxForPiece(pieceProduct) {
    if (!pieceProduct || !Array.isArray(products)) return null;
    return products.find(p =>
        p.unitType === 'box' &&
        (Number(p.stock) || 0) > 0 &&
        (Number(p.piecesPerBox) || 0) > 0 &&
        (
            String(p.linkedPieceId || '').trim() === String(pieceProduct.id).trim() ||
            (pieceProduct.barcode && String(p.linkedPieceId || '').trim() === String(pieceProduct.barcode).trim())
        )
    ) || null;
}

function calculateInventoryDetails() {
    let cost = parseFloat(document.getElementById('product-cost-input').value) || 0;
    let price = parseFloat(document.getElementById('new-price').value) || 0;
    
    // المخزون الحالي المقروء من الحقل العلوي (يكون منقوصاً أساساً عند البيع بالكاشير)
    let currentStock = Math.max(0, parseFloat(document.getElementById('new-stock').value) || 0);
    let incomingInput = document.getElementById('incoming-stock');
    let incoming = incomingInput ? (parseFloat(incomingInput.value) || 0) : 0;
    
    let soldInput = document.getElementById('sold-stock');
    let sold = soldInput ? (parseFloat(soldInput.value) || 0) : 0;

    let damagedInput = document.getElementById('damaged-stock');
    let damaged = damagedInput ? (parseFloat(damagedInput.value) || 0) : 0;
    // خانة التالف فيها المجموع القديم: منخصم بس الزيادة الجديدة (متل الحفظ)
    let damagedLoaded = damagedInput && damagedInput.dataset.loaded !== undefined ? (parseFloat(damagedInput.dataset.loaded) || 0) : 0;
    let damagedNew = Math.max(0, damaged - damagedLoaded);

    // المتبقي الفعلي = المخزون الحالي + الشحنة الجديدة - التالف الجديد (المباع مخصوم مسبقاً من الحقل العلوي)
    let remaining = (currentStock + incoming) - damagedNew;
    if (remaining < 0) remaining = 0;

    // إجمالي البضاعة الإبتدائية الكلية لتطوير حساب التكلفة الإجمالية
    let effectiveTotal = Math.max(0, currentStock + sold + damaged + incoming);

    // حساب الأرباح
    let profitPerItem = price - cost;
    let profitPercentage = cost > 0 ? ((profitPerItem / cost) * 100).toFixed(1) : 0;
    
    let totalCost = cost * effectiveTotal;
    
    // الربح المحقق = (المباع × ربح القطعة) - (التالف × تكلفة القطعة)
    let realizedProfit = (sold * profitPerItem) - (damaged * cost);
    let expectedProfit = profitPerItem * remaining;

    // تحديث الواجهة
    if (document.getElementById('remaining-stock-val')) {
        document.getElementById('remaining-stock-val').innerText = `${remaining} قطعة`;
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
        let unitPrice = parseFloat(row.querySelector('.item-unit-price').value) || 0;
        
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
        const unitPrice = Math.max(0, parseFloat(row.querySelector('.item-unit-price').value) || 0);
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
function toggleBoxLinkFields() {
    const unitType = document.getElementById('product-unit-type')?.value || 'piece';
    const isBox = unitType === 'box';
    const linkDiv = document.getElementById('box-link-fields');
    const qtyDiv = document.getElementById('box-qty-fields');
    if (linkDiv) linkDiv.style.display = isBox ? 'block' : 'none';
    if (qtyDiv) qtyDiv.style.display = isBox ? 'block' : 'none';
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



function displayProducts(productsList) {
    const container = document.getElementById('products-container');
    if (!container) return;
    container.innerHTML = "";

    const sortedProducts = [...productsList].sort((a, b) => {
        const aIsImported = a.barcode ? 1 : 0;
        const bIsImported = b.barcode ? 1 : 0;

        if (bIsImported !== aIsImported) {
            return bIsImported - aIsImported;
        }

        const aTime = a.createdAt ? (a.createdAt.seconds ? a.createdAt.seconds * 1000 : (typeof a.createdAt === 'number' ? a.createdAt : 0)) : 0;
        const bTime = b.createdAt ? (b.createdAt.seconds ? b.createdAt.seconds * 1000 : (typeof b.createdAt === 'number' ? b.createdAt : 0)) : 0;
        return bTime - aTime;
    });

    const seenBarcodes = new Set();
    const seenNames = new Set();
    const uniqueProducts = sortedProducts.filter(product => {
        const cleanBarcode = String(product.barcode || '').trim();
        const cleanName = String(product.name || '').trim().toLowerCase();

        // نفس الاسم بباركود مختلف = نوع تاني (طعمة أو وزن)، ولازم يبيّن. والإدارة بتشوف حتى السجلين على نفس الباركود
        if (cleanBarcode) {
            if (!isAdmin && seenBarcodes.has(cleanBarcode)) return false;
            seenBarcodes.add(cleanBarcode);
        } else {
            if (cleanName && seenNames.has(cleanName)) return false;
            if (cleanName) seenNames.add(cleanName);
        }
        return true;
    });
    // أنواع إلها نفس الاسم: منكتب الباركود تحت الاسم حتى الزبون يميّز بينهن
    const nameCount = {};
    uniqueProducts.forEach(p => { const k = String(p.name || '').trim().toLowerCase(); nameCount[k] = (nameCount[k] || 0) + 1; });

    uniqueProducts.forEach(product => {
        const priceLBP = (parseFloat(product.price) || 0) * exchangeRate;

        const now = Date.now();
        const threeDays = 3 * 24 * 60 * 60 * 1000;

        let productTime = null;
        if (product.createdAt) {
            if (product.createdAt.seconds) {
                productTime = product.createdAt.seconds * 1000;
            } else if (typeof product.createdAt === 'number' || product.createdAt instanceof Date) {
                productTime = new Date(product.createdAt).getTime();
            }
        }

        let isNew = false;
        if (productTime) {
            isNew = (now - productTime) < threeDays;
        } else if (product.barcode) {
            isNew = true;
        }

        const hasOffer = product.oldPrice && parseFloat(product.oldPrice) > parseFloat(product.price);
        const rawStock = Number(product.stock);
        const baseStock = isNaN(rawStock) ? 0 : Math.max(0, rawStock);
        const computedAvailable = typeof getTotalAvailablePieces === "function"
            ? Math.max(0, Number(getTotalAvailablePieces(product)) || 0)
            : baseStock;
        const isMarkedOut = Boolean(product.isOutOfStock);
        const totalAvailable = isMarkedOut ? 0 : computedAvailable;
        const isEffectivelyOut = totalAvailable <= 0 || isMarkedOut;

        let badgeHTML = "";
        let outOfStockClass = "";

        if (isEffectivelyOut) {
            badgeHTML = `<span class="product-badge badge-out">نفذ من المخزن</span>`;
            outOfStockClass = "out-of-stock";
        } else if (hasOffer) {
            badgeHTML = `<span class="product-badge" style="background:#e74c3c; color:white;">عرض خاص</span>`;
        } else if (isNew) {
            badgeHTML = `<span class="product-badge badge-new">جديد</span>`;
        }

        let adminButtons = "";
        if (isAdmin) {
            adminButtons = `
                <div class="admin-actions">
                    <button class="edit-btn" onclick="editProduct('${product.id}')"><i class="fas fa-edit"></i> تعديل</button>
                    <button class="delete-btn" onclick="deleteProduct('${product.id}')"><i class="fas fa-trash"></i> حذف</button>
                </div>`;
        }

        let stockInfoHTML = "";
        if (isAdmin) {
            stockInfoHTML = `<p style="font-size: 0.7rem; color: ${totalAvailable < 10 ? 'red' : '#27ae60'}; margin: 5px 0;">
                المتوفر: ${totalAvailable} قطعة (Admin view)
            </p>`;
        }

        let quantityHTML = "";
        if (!isEffectivelyOut) {
            quantityHTML = `
            <div class="quantity-control" style="display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 10px;">
                <button onclick="updateQty('${product.id}', -1)" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ddd; background: #f8f9fa; cursor:pointer;">-</button>
                <input type="number" id="qty-${product.id}" value="1" min="1" readonly style="width: 40px; text-align: center; border: 1px solid #ddd; border-radius: 5px; font-weight: bold; background: transparent;">
                <button onclick="updateQty('${product.id}', 1)" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ddd; background: #f8f9fa; cursor:pointer;">+</button>
            </div>`;
        }

        const card = document.createElement('div');
        card.className = `product-card ${outOfStockClass}`;
        card.innerHTML = `
            ${badgeHTML} <img src="${productImageSrc(product)}" loading="lazy" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}';this.classList.add('img-fallback')" class="${productImageSrc(product) === PRODUCT_FALLBACK_IMG ? 'img-fallback' : ''}">
            ${adminButtons}
            <h3>${product.name}</h3>
            ${product.barcode && nameCount[String(product.name || '').trim().toLowerCase()] > 1 ? `<p class="same-name-code" dir="ltr" style="margin:-4px 0 6px;font-size:.72rem;color:#64748b;">🔖 ${xEscImg(String(product.barcode))}</p>` : ''}
            ${product.nameAr && product.nameAr !== product.name ? `<p style="margin:-4px 0 6px;font-size:.8rem;color:#64748b;font-weight:bold;">${xEscImg(product.nameAr)}</p>` : ''}
            <div class="price-container">
                <div style="display: flex; align-items: center; justify-content: center; gap: 8px;">
                    <p class="price-usd" style="margin:0;">$${parseFloat(product.price).toFixed(2)}</p>
                    ${hasOffer ? `<p style="text-decoration: line-through; color: #e74c3c; font-size: 0.8rem; margin:0;">$${parseFloat(product.oldPrice).toFixed(2)}</p>` : ''}
                </div>
                <p class="price-lbp">${priceLBP.toLocaleString()} ل.ل</p>
            </div>

            ${stockInfoHTML} ${quantityHTML}

            <button class="add-btn" onclick="addToCart('${product.id}')" ${isEffectivelyOut ? 'disabled style="background:#888"' : ''}>
                <i class="fas fa-cart-plus"></i> ${isEffectivelyOut ? 'غير متوفر' : 'أضف للسلة'}
            </button>
        `;
        container.appendChild(card);
    });
}
// 🔍 الزبون بيكبس عالصورة ليشوفها كبيرة (زر الرجوع بالتلفون بيسكّرها)
function openProductPhoto(src, name, price) {
    closeProductPhoto();
    const box = document.createElement('div');
    box.id = 'photo-view';
    box.dir = 'rtl';
    box.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(15,15,20,.88);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;cursor:zoom-out;';
    box.innerHTML = '<button type="button" aria-label="إغلاق" style="position:absolute;top:14px;left:14px;width:46px;height:46px;border:0;border-radius:50%;background:#fff;color:#111;font-size:1.4rem;cursor:pointer;">✕</button><img alt="" style="width:min(92vw,620px);height:min(72vh,620px);object-fit:contain;background:#fff;border-radius:16px;"><div style="color:#fff;font-weight:800;text-align:center;line-height:1.7;"></div>';
    box.querySelector('img').src = src;
    box.querySelector('div').textContent = [name, price].filter(Boolean).join(' — ');
    box.addEventListener('click', () => history.back());
    document.body.appendChild(box);
    history.pushState({ photo: 1 }, '');
}
function closeProductPhoto() { document.getElementById('photo-view')?.remove(); }
window.addEventListener('popstate', closeProductPhoto);
document.addEventListener('keydown', e => { if (e.key === 'Escape' && document.getElementById('photo-view')) history.back(); });
document.addEventListener('click', e => {
    const img = e.target.closest?.('#products-container .product-card > img');
    if (!img || img.classList.contains('img-fallback')) return;
    const card = img.parentElement;
    openProductPhoto(img.src, card.querySelector('h3')?.textContent, card.querySelector('.price-usd')?.textContent);
});

function updateQty(productId, change) {
    const qtyInput = document.getElementById(`qty-${productId}`);
    const product = products.find(p => p.id === productId);

    if (qtyInput && product) {
        const maxAvailable = getTotalAvailablePieces(product);
        let currentQty = parseInt(qtyInput.value, 10) || 1;
        let newQty = currentQty + change;

        if (change === -1 && newQty >= 1) {
            qtyInput.value = newQty;
        } else if (change === 1) {
            if (newQty <= maxAvailable) {
                qtyInput.value = newQty;
            } else {
                alert(`نعتذر، لا يوجد سوى ${maxAvailable} قطع متوفرة من هذا المنتج.`);
            }
        }
    }
}

async function addToCart(productId) {
    const qtyInput = document.getElementById(`qty-${productId}`);
    const chosenQuantity = qtyInput ? parseInt(qtyInput.value, 10) || 1 : 1;

    let product = products.find(p => String(p.id) === String(productId) || String(p.barcode) === String(productId));

    if (!product) {
        console.error("المنتج غير موجود في القائمة!");
        return;
    }

    const realProductId = product.id;
    const totalAvailable = getTotalAvailablePieces(product);

    if (totalAvailable < chosenQuantity) {
        alert(`عذراً، المتوفر في المخزن هو ${totalAvailable} فقط!`);
        return;
    }

    if (!Array.isArray(cart)) cart = [];

    const existingItem = cart.find(item =>
        String(item.id) === String(realProductId) ||
        (item.barcode && product.barcode && String(item.barcode) === String(product.barcode))
    );

    if (existingItem) {
        if (existingItem.quantity !== undefined) existingItem.quantity += chosenQuantity;
        if (existingItem.qty !== undefined) existingItem.qty += chosenQuantity;
        if (existingItem.quantity === undefined) existingItem.quantity = (existingItem.qty || 1) + chosenQuantity;
    } else {
        cart.push({ ...product, quantity: chosenQuantity, qty: chosenQuantity });
    }

    updateCartCount();
    saveCartToStorage();
    renderCartItems();
    checkCartMilestone();

    const icon = document.querySelector('.cart-info');
    if (icon) {
        icon.classList.add('shake-animation');
        setTimeout(() => icon.classList.remove('shake-animation'), 300);
    }

    if (qtyInput) qtyInput.value = 1;

    // 🔐 ما منخصم من المخزن من متصفح الزبون (القواعد بتمنعه، وكان أي حدا يقدر يصفّر المخزون)
    // الخصم بيصير لما الإدارة تضغط "✅ تأكيد وخصم" على الطلب (confirmWebOrder)

    updateRewardProgress();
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

// ============================================================
// 🔔 إشعار للزبائن لما تغيّر سعر أو تزيد صنف من لوحة الإدارة بالموقع
// منجمّع التغييرات 20 ثانية (إذا غيّرت كذا سعر ورا بعض = إشعار واحد)
// ============================================================
const WEB_PUSH_Q = 'stopshop_web_push_q_v1';
let webPushTimer = null, webPushAskedKey = false;
function webPushToast(msg, kind) {
    const el = document.createElement('div');
    const bg = { success: '#16a34a', error: '#dc2626', warning: '#ea580c' }[kind] || '#111';
    el.textContent = msg;
    el.style.cssText = 'position:fixed;bottom:18px;left:12px;right:12px;margin:0 auto;width:fit-content;max-width:92vw;z-index:100001;background:' + bg + ';color:#fff;padding:11px 16px;border-radius:12px;font-weight:bold;font-family:Tajawal,Cairo,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.3);direction:rtl;';
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 4000);
}
function webPushCanSend() { return !!(window.PushClient && PushClient.baseUrl() && PushClient.adminKey()); }
function webPushRead() { try { return JSON.parse(localStorage.getItem(WEB_PUSH_Q) || '[]'); } catch (e) { return []; } }
function webPushQueue(item) {
    if (!window.PushClient || !PushClient.baseUrl()) return;
    if (!PushClient.adminKey()) {
        if (webPushAskedKey) return;
        webPushAskedKey = true;
        const key = prompt('🔔 بدك يوصل إشعار للزبائن إنو السعر تغيّر؟\nحط كلمة سر الإشعارات (ADMIN_KEY) مرة وحدة عهالجهاز:\n(أو كبس Cancel إذا ما بدك)');
        if (!key || !key.trim()) return;
        PushClient.setConfig(null, key.trim());
    }
    const img = typeof item.image === 'string' && /^https:\/\//.test(item.image) ? item.image : '';
    const q = webPushRead().filter(x => x.id !== String(item.id));
    q.push({ id: String(item.id), type: item.type, name: String(item.name || '').slice(0, 60), price: Number(item.price) || 0, oldPrice: Number(item.oldPrice) || 0, image: img });
    localStorage.setItem(WEB_PUSH_Q, JSON.stringify(q.slice(-100)));
    clearTimeout(webPushTimer);
    webPushTimer = setTimeout(webPushFlush, 20000);
    webPushToast(`🔔 رح ينبعت إشعار للزبائن بعد 20 ثانية (${q.length} تغيير)`, 'info');
}
function webPushLBP(usd) {
    const r = typeof exchangeRate === 'number' && exchangeRate > 0 ? exchangeRate : 89500;
    return (Math.round((Number(usd) || 0) * r / 500) * 500).toLocaleString('en-US') + ' ل.ل';
}
let webPushBusy = false;
async function webPushFlush() {
    clearTimeout(webPushTimer); webPushTimer = null;
    const items = webPushRead();
    if (webPushBusy || !items.length || !webPushCanSend()) return;
    webPushBusy = true;
    let msg;
    if (items.length === 1) {
        const i = items[0];
        msg = i.type === 'new'
            ? { title: '🆕 صنف جديد بـ Stop & Shop', body: `${i.name} — ${webPushLBP(i.price)}` }
            : i.type === 'down'
                ? { title: '🔻 نزل السعر!', body: `${i.name}: كان ${webPushLBP(i.oldPrice)} وصار ${webPushLBP(i.price)}` }
                : { title: '🏷️ سعر جديد', body: `${i.name}: صار ${webPushLBP(i.price)}` };
        msg.tag = 'p-' + i.id;
        if (i.image) msg.image = i.image;
    } else {
        const n = items.filter(i => i.type === 'new').length, d = items.filter(i => i.type === 'down').length, u = items.filter(i => i.type === 'up').length;
        const parts = [];
        if (n) parts.push(`🆕 ${n} صنف جديد`);
        if (d) parts.push(`🔻 ${d} سعر نزل`);
        if (u) parts.push(`🏷️ ${u} سعر تغيّر`);
        msg = { title: '🛒 جديد بـ Stop & Shop', body: `${parts.join(' · ')}\n${items.slice(0, 4).map(i => i.name).join('، ')}${items.length > 4 ? '…' : ''}`, tag: 'digest' };
        const im = items.find(i => i.image);
        if (im) msg.image = im.image;
    }
    msg.url = './index.html';
    // السيرفر بيقصّ المفتاح لـ100 حرف، فمنعمل منو رقم قصير (hash) حتى ما يتشابهو إشعارين مختلفين
    const sig = items.map(i => i.id + ':' + i.price).sort().join(',');
    let h = 5381;
    for (let k = 0; k < sig.length; k++) h = ((h * 33) ^ sig.charCodeAt(k)) >>> 0;
    msg.dedupe = 'web-' + h.toString(36) + '-' + items.length;
    // منشيلن من الدور بس بعد ما ينبعتو (إذا انسكّرت الصفحة بالنص، بينبعتو بالمرة الجاية — والسيرفر بيمنع التكرار)
    const removeSent = () => {
        const sentKeys = new Set(items.map(i => i.id + ':' + i.price));
        localStorage.setItem(WEB_PUSH_Q, JSON.stringify(webPushRead().filter(x => !sentKeys.has(x.id + ':' + x.price))));
    };
    try {
        const r = await PushClient.broadcast(msg);
        removeSent();
        if (!r.skipped) webPushToast(r.sent ? `✅ انبعت إشعار لـ ${r.sent} زبون: ${msg.title}` : '🔔 ما في ولا تلفون مشترك بالإشعارات لسا', r.sent ? 'success' : 'warning');
    } catch (e) {
        console.warn('web push', e);
        if (/admin key|403/i.test(e.message || '')) { removeSent(); PushClient.setConfig(null, ''); webPushToast('❌ كلمة سر الإشعارات غلط', 'error'); }
        else webPushTimer = setTimeout(webPushFlush, 60000);
    } finally { webPushBusy = false; }
}
// إذا سكّرت الصفحة قبل الـ20 ثانية: منبعت فوراً. وإذا ضلّ شي بالدور من قبل، منبعتو بعد ما تفتح
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && webPushRead().length) webPushFlush(); });
setTimeout(() => { if (webPushRead().length) webPushFlush(); }, 8000);
window.webPushFlush = webPushFlush;

// 🔔 كبسة على إشعار طلب: الرابط فيه ?order=SS123456 (أو رسالة من الـ sw إذا التطبيق مفتوح)
function handleOrderFromNotification(id) {
    if (!id) return;
    // منستنّى شوي لحتى يخلص تحميل الصفحة وتسجيل الدخول المحفوظ
    setTimeout(() => openOrderDetails(id), isAdmin ? 0 : 1200);
}
if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => {
        if (e.data && e.data.type === 'open-order') handleOrderFromNotification(String(e.data.id || ''));
    });
}
window.addEventListener('load', () => {
    try {
        const params = new URLSearchParams(location.search);
        const oid = params.get('order');
        if (oid) {
            history.replaceState(null, '', location.pathname);
            handleOrderFromNotification(oid.slice(0, 40));
        }
    } catch (e) {}
});

// 🛵 زر صغير "تابع طلبك" إذا الزبون عندو طلب من آخر 12 ساعة لسا ما وصل
function showActiveOrderChip() {
    let mine = [];
    try { mine = JSON.parse(localStorage.getItem('stopshop_my_orders') || '[]'); } catch (e) {}
    const active = mine.find(x => x && x.t && !x.done && Date.now() - (x.at || 0) < 12 * 3600000);
    const old = document.getElementById('active-order-chip');
    if (old) old.remove();
    if (!active) return;
    const a = document.createElement('a');
    a.id = 'active-order-chip';
    a.href = 'track.html?t=' + encodeURIComponent(active.t);
    a.dir = 'rtl';
    a.style.cssText = 'position:fixed;bottom:18px;right:18px;z-index:3500;background:#111;color:#fff;text-decoration:none;border-radius:999px;padding:10px 16px 10px 12px;display:flex;align-items:center;gap:8px;font-family:Tajawal,sans-serif;font-weight:bold;box-shadow:0 10px 28px rgba(0,0,0,.35);';
    a.innerHTML = `<span style="font-size:1.3rem;">🛵</span><span>تابع طلبك <small style="opacity:.7;">#${escapeHtml(active.o || '')}</small></span>`;
    document.body.appendChild(a);
}
window.addEventListener('load', () => { try { if (!isAdmin) showActiveOrderChip(); } catch (e) {} });

window.addEventListener('load', () => {
    // بعد 25 ثانية من فتح الموقع: منسأل الزبون إذا بدو إشعارات (مرة كل أسبوع إذا قال لاحقاً)
    setTimeout(() => { try { if (window.PushClient && !isAdmin) PushClient.maybeAskCustomer(); } catch (e) {} }, 25000);
});

document.getElementById('points-result').scrollIntoView({ behavior: 'smooth', block: 'center' });