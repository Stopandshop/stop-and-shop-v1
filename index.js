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
    let value = null;
    try { value = window.webEarly ? await window.webEarly.rate : null; } catch (e) {}
    if (!(value > 0)) {
        const rateDoc = await db.collection("settings").doc("exchange_rate").get();
        value = rateDoc.exists ? rateDoc.data().value : null;
    }
    if (value) {
        const changed = Number(value) !== Number(exchangeRate);
        exchangeRate = value;
        localStorage.setItem('exchangeRate', exchangeRate);
        try { updateCartCount(); } catch (e) {}
        // البضاعة بيّنت قبل ما يوصل السعر الجديد: منعيد رسمها حتى ما يضل سعر قديم بالليرة
        if (changed && products.length && !isAdmin) displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
    }
}
const rateReady = syncExchangeRate().catch(e => console.warn('exchange rate', e));

// --- وظائف النافذة والترحيب ---
function toggleCartPopup() {
    const popup = document.getElementById('cart-popup');
    if (!popup) return;
    const opening = popup.style.display === 'none' || popup.style.display === '';
    const isDrawer = popup.classList.contains('cart-drawer');
    if (opening) syncCartWithShop();
    popup.style.display = opening ? (isDrawer ? 'flex' : 'block') : 'none';
    const backdrop = document.getElementById('cart-backdrop');
    if (backdrop) backdrop.classList.toggle('on', opening);
    document.body.classList.toggle('cart-open', opening);
    if (opening) {
        renderCartItems();
        const ph = document.getElementById('cart-phone');
        if (ph && !ph.value) ph.value = localStorage.getItem('stopshop_customer_phone') || '';
        const ad = document.getElementById('customer-address');
        if (ad && !ad.value) ad.value = localStorage.getItem('stopshop_customer_address') || '';
        // زر الرجوع بالتلفون بيسكّر السلة، ما بيطلّع الزبون من الموقع
        if (!(history.state && history.state.cart)) history.pushState({ cart: 1 }, '');
    } else {
        cartNotes = [];
        if (history.state && history.state.cart) history.back();
    }
}
window.addEventListener('popstate', () => {
    if (document.body.classList.contains('cart-open') && !(history.state && history.state.cart)) toggleCartPopup();
});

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
        // سعر الصرف أول (بالكتير 4 ثواني)، حتى ما يبيّن سعر غلط بالليرة
        Promise.race([rateReady, new Promise(r => setTimeout(r, 4000))])
            .then(() => { if (productsSource === 'web') WebCatalog.start(db, { onProducts: applyProductsList, onError }); });
    } else {
        db.collection("products").get()
            .then(snap => applyProductsList(snap.docs.map(d => ({ ...d.data(), id: d.id }))))
            .catch(onError);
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
const qp = {
    open: false, built: false, scanner: null, scanning: false, camOp: Promise.resolve(), camFailed: '',
    product: null, choosing: false, busy: false, flushing: false,
    byId: new Map(), byCode: new Map(), byLoose: new Map(), searchKey: new Map(), missing: [], listLimit: 40,
    ignoreCode: '', ignoreUntil: 0, lastScan: '', lastScanAt: 0,
    attempted: new Set(), sessionSaved: 0, wakeLock: null, torchOn: false, ac: null,
    histPushed: false, prevOverflow: '', toastTimer: null, doneTimer: null, searchTimer: null
};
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

// الزبون ما بيشوف زر قسم ما فيه ولا صنف متوفر. الإدارة بتشوف كل الأقسام
function showUsedCategories() {
    document.querySelectorAll('.categories button').forEach(b => {
        const c = (/filterByCategory\('([^']+)'/.exec(b.getAttribute('onclick') || '') || [])[1];
        if (!c || c === 'الكل') return;
        b.style.display = isAdmin || products.some(p => String(p.category || '').includes(c.trim())) ? '' : 'none';
    });
}

let catalogPartial = false;   // وصلت أول دفعة بس، والباقي عم يكمّل
let shownFirst = null;        // اللي شافهن الزبون من أول دفعة: بيضلوا محلهن لما يكمّل الباقي
function applyProductsList(list, partial = false) {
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
        if (shownFirst && !isAdmin) {
            products = products.filter(p => shownFirst.has(p.id)).concat(products.filter(p => !shownFirst.has(p.id)));
        }
        catalogPartial = partial;

        // 3. الانتهاء
        if (loadingText) loadingText.innerText = partial ? "⏳ عم نكمّل باقي الأصناف..." : "✅ اكتمل التحميل!";
        if (!partial) { showProgress(100); window.siteIsReady?.(); }

        if (isAdmin) updateDashboardStats(); 
        if (isAdmin && typeof refreshStockPanel === 'function') refreshStockPanel();
        if (isAdmin && typeof showCountBadge === 'function') showCountBadge(); // انعدّ من جهاز تاني والتعديل مفتوح
        
        // 🛠️ الحل الجذري: عند أي تحديث حي من السيرفر (كالحذف)، نقوم بتحديث المصفوفة النشطة فوراً
        activeFilteredProducts = [...products];
        
        // إذا كان عدد المنتجات المعروضة أكبر من المتاح بعد الحذف، نضبطه على المتاح
        if (displayedProductsCount > activeFilteredProducts.length) {
            displayedProductsCount = Math.max(50, activeFilteredProducts.length);
        }
        
        // عرض المنتجات بناءً على العداد الحالي بدقة ليعكس الحذف فورا
        const count = displayedProductsCount;
        if (!isAdmin && catalogView) {  // الزبون عم يفتّش أو فاتح قسم: منحدّث نتيجتو، ما منرجّعو لأول الصفحة
            catalogView();
            if (count > displayedProductsCount) { displayedProductsCount = count; displayProducts(activeFilteredProducts.slice(0, count)); }
        } else displayProducts(activeFilteredProducts.slice(0, displayedProductsCount));
        shownFirst = partial ? new Set(products.slice(0, count).map(p => p.id)) : shownFirst;

        if (!partial) showUsedCategories();

        // إخفاء منطقة التحميل بعد ثانية واحدة من الاكتمال
        if (!partial) setTimeout(() => {
            if (loadingArea) loadingArea.style.display = 'none';
        }, 1500);

        // الحفاظ على الأسطر والوظائف الخاصة بك بالكامل داخل الـ Snapshot
        updateOffersBanner(products);
        if (!partial) syncCartWithShop();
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
let catalogView = null;       // آخر بحث أو قسم مفتوح
function clearSearch() {
    document.getElementById('search-input').value = '';
    searchProducts();
}
function searchProducts() {
    const term = document.getElementById('search-input').value.toLowerCase().trim();
    catalogView = term ? searchProducts : null;
    if (!isAdmin) {
        // وقت التفتيش: النتايج بتطلع دغري تحت خانة البحث
        const was = document.body.classList.contains('searching');
        document.body.classList.toggle('searching', !!term);
        if (term || was) window.scrollTo({ top: 0, behavior: 'instant' });
        document.querySelectorAll('.categories button').forEach((b, i) => b.classList.toggle('active', i === 0));
    }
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
    if ((window.innerHeight + window.scrollY) >= document.documentElement.scrollHeight - 900) {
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
        const box = document.getElementById('search-input');
        if (!isAdmin && box && box.value) { box.value = ''; document.body.classList.remove('searching'); }
    }
    
    const cleanCategory = category.trim();
    catalogView = cleanCategory === 'الكل' ? null : () => filterByCategory(category);
    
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

// 🚚 سعر التوصيل حسب البلدة والمسافة: نفس بلدات وأسعار تطبيق «يا سريع» (بتتغيّر من هونيك مع سعر البنزين)
const deliveryRates = { list: [], asked: false };
let deliveryArea = '';
try {
    deliveryArea = localStorage.getItem('stopshop_area') || '';
    const q = new URLSearchParams(location.search).get('area'); // البلدة اللي اختارها بـ «يا سريع»
    if (/^\d{1,6}$/.test(q || '')) deliveryArea = q;
    deliveryRates.list = JSON.parse(localStorage.getItem('stopshop_area_fees') || '[]');
} catch (e) {}

function deliveryFees(home) {
    const p = home.settings, shop = home.stores.find(s => s.source === 'stopandshop');
    const from = shop && shop.lat != null ? shop : { lat: 33.37075, lng: 35.4403 };
    const r = x => x * Math.PI / 180;
    return home.areas.filter(a => a.enabled).map(a => {
        const h = Math.sin(r(a.lat - from.lat) / 2) ** 2 + Math.cos(r(from.lat)) * Math.cos(r(a.lat)) * Math.sin(r(a.lng - from.lng) / 2) ** 2;
        const km = Math.max(1, Math.round(12742 * Math.asin(Math.sqrt(h)) * p.road_factor * 10) / 10);
        return { id: String(a.id), name: String(a.name), fee: p.base_fee + Math.ceil(Math.max(0, km - p.included_km)) * p.per_km };
    }).filter(a => a.fee > 0);
}
async function loadDeliveryRates() {
    if (deliveryRates.asked || isAdmin) return;
    deliveryRates.asked = true;
    try {
        const r = await fetch('https://firestore.googleapis.com/v1/projects/ya-saree3/databases/(default)/documents/site/home');
        if (!r.ok) throw new Error('rates ' + r.status);
        const list = deliveryFees(JSON.parse((await r.json()).fields.json.stringValue));
        if (!list.length) return;
        deliveryRates.list = list;
        try { localStorage.setItem('stopshop_area_fees', JSON.stringify(list)); } catch (e) {}
        if (!orderSending) renderCartItems();
    } catch (e) { console.warn('delivery rates', e); deliveryRates.asked = false; }
}
// fee = null: السعر بعدو مش معروف (ما اختار بلدة، أو بلدتو برّا اللائحة)
function deliveryQuote() {
    const a = deliveryRates.list.find(x => x.id === deliveryArea);
    const other = deliveryArea === 'other';
    return { chosen: Boolean(a || other), name: a ? a.name : '', other, fee: a ? a.fee : null };
}
function pickDeliveryArea(id) {
    deliveryArea = id;
    try { localStorage.setItem('stopshop_area', id); } catch (e) {}
    renderCartItems();
}
function renderDelivery(goodsLbp) {
    const q = deliveryQuote(), money = n => n.toLocaleString('en-US') + ' ل.ل';
    const sel = document.getElementById('delivery-area');
    const key = JSON.stringify(deliveryRates.list);
    if (sel && sel.dataset.key !== key) {
        sel.dataset.key = key;
        sel.innerHTML = '<option value="">اختار بلدتك ليبيّن سعر التوصيل</option>' +
            deliveryRates.list.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.name)} — ${money(a.fee)}</option>`).join('') +
            '<option value="other">بلدة تانية (منخبّرك بالسعر)</option>';
    }
    if (sel) sel.value = q.chosen ? deliveryArea : '';
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    set('cart-goods', money(goodsLbp));
    set('cart-fee-label', 'التوصيل' + (q.name ? ' إلى ' + q.name : ''));
    set('cart-fee', q.fee != null ? money(q.fee) : q.other ? 'منخبّرك بالسعر' : 'اختار بلدتك');
    set('cart-total-label', q.fee != null ? 'المجموع' : 'المجموع بلا توصيل');
    return q.fee || 0;
}

const countWord = (n, one, two, few, many) => n === 1 ? one : n === 2 ? two : `${n} ${n >= 3 && n <= 10 ? few : many}`;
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

    const goodsLbp = toLbp(totalUsd);
    const feeLbp = isAdmin ? 0 : renderDelivery(goodsLbp);
    const totalLbp = goodsLbp + feeLbp;
    if (cart.length) loadDeliveryRates();
    const setText = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setText('total-usd', (totalUsd + feeLbp / rate).toFixed(2));
    setText('total-lbp', totalLbp.toLocaleString());
    setText('cart-head-count', cart.length ? `${countWord(cart.length, 'صنف واحد', 'صنفين', 'أصناف', 'صنف')} · ${countWord(pieces, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة')}` : 'فاضية');
    setText('cart-foot-count', countWord(pieces, 'قطعة وحدة', 'قطعتين', 'قطع', 'قطعة'));

    const details = document.getElementById('cart-details');
    if (details) details.style.display = cart.length ? '' : 'none';
    const foot = document.getElementById('cart-foot');
    if (foot) foot.style.display = cart.length ? '' : 'none';

    renderCartNotes();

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

    if (delta > 0) {
        const p = productOfCartItem(cart[index]);
        if (p && currentQty + delta > getTotalAvailablePieces(p)) return alert(`المتوفر من هالصنف ${getTotalAvailablePieces(p)} بس.`);
    }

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

// =========================================================
// ✅ تأكيد طلب الموقع (للإدارة): خصم المخزون + حساب المجموع الحقيقي من أسعار المنتجات + إضافة النقاط
// (الزبون ما بقى يخصم من المخزن من متصفحه)
// =========================================================
async function confirmWebOrder(orderDocId) {
    if (!isAdmin) return alert('للإدارة فقط');
    if (!confirm('تأكيد هذا الطلب؟\nرح ينخصم المخزون وتنضاف نقاط الزبون.')) return;
    try {
        const result = await OrderStatus.settleSafe(orderDocId, OrderStatus.cached(orderDocId));
        if (result.queued) return alert('✅ انحفظ التأكيد عالجهاز. بيترفع وبينخصم المخزون لحالو بس يرجع الاتصال مع Firebase. خلّي الصفحة مفتوحة.');
        if (result.already) return alert('هالطلب متأكد من قبل، والمخزون مخصوم.');
        alert([`✅ تم تأكيد الطلب.\nالمجموع الحقيقي (من أسعار المحل): $${result.realTotal.toFixed(2)}`]
            .concat(OrderStatus.settleNotes(result), result.phoneOk ? `🏆 نقاط مضافة: ${result.points}` : []).join('\n'));
    } catch (e) {
        console.error('confirmWebOrder', e);
        alert('❌ ما زبط التأكيد: ' + OrderStatus.errorText(e));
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
            const saved = window.OrderStatus && OrderStatus.cached(id); // الحصة خالصة: منعرض النسخة اللي عنا
            const d = await db.collection('orders').doc(id).get().catch(e => { if (saved) return { id, exists: true, data: () => saved }; throw e; });
            if (d.exists) doc = d;
        } else {
            const snap = await db.collection('orders').where('orderId', '==', id).limit(1).get();
            if (!snap.empty) doc = snap.docs[0];
            else { const d = await db.collection('orders').doc(id).get(); if (d.exists) doc = d; }
        }
        if (!doc) { box.innerHTML = card(`<p style="text-align:center;">❌ ما لقيت الطلب #${escapeHtml(id)}</p><button onclick="document.getElementById('order-details-modal').remove()" style="width:100%;padding:10px;border:0;border-radius:10px;background:#475569;color:#fff;font-family:inherit;">سكّر</button>`); return; }
        const docId = doc.id;
        const o = window.OrderStatus ? OrderStatus.overlay([{ ...doc.data(), docId }])[0] : doc.data() || {};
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
                ${o.waitingUpload ? '⏳ محفوظ عالجهاز، بيترفع لحالو' : confirmed ? '✔️ مؤكد (انخصم المخزون)' : '⏳ بانتظار التأكيد'}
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
const starsHtml = n => '★'.repeat(n) + '<span style="color:#d1d5db;">' + '★'.repeat(5 - n) + '</span>';

function orderConfirmButtonHtml(order, rawId) {
    const viewBtn = `<button onclick="openOrderDetails(${jsArg(rawId)}, true)" style="background: #2563eb; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">👁️ عرض</button>`;
    if (order && order.status === 'confirmed') {
        return viewBtn + `<span style="color:#27ae60; font-weight:bold; margin-left:5px;">✔️ مؤكد</span>`;
    }
    return viewBtn + `<button onclick="confirmWebOrder(${jsArg(rawId)})" style="background: #27ae60; color: white; border: none; padding: 5px 10px; border-radius: 4px; cursor: pointer; margin-left: 5px;">✅ تأكيد وخصم</button>`;
}
// متغير عالمي لحفظ رابط الواتساب واستخدامه لاحقاً

// السلة لازم تمشي مع المحل: إذا تغيّر سعر أو خلص صنف وهو بالسلة، منصلّحو ومنخبّر الزبون
let cartNotes = [], orderSending = false;
function productOfCartItem(item) {
    return products.find(p => String(p.id) === String(item.id)) ||
        (item.barcode ? products.find(p => String(p.barcode) === String(item.barcode)) : null) || null;
}
function syncCartWithShop() {
    if (isAdmin || orderSending || !cart.length || !products.length) return;
    let changed = false;
    const lbp = usd => (Math.round(usd * (Number(exchangeRate) || 89500) / 500) * 500).toLocaleString('en-US') + ' ل.ل';
    cart = cart.filter(item => {
        const p = productOfCartItem(item);
        if (!p) {
            if (catalogPartial || productsSource !== 'web') return true; // بعدو ما نزل: منستنى
            // الموقع بيعرض المتوفر بس، فاللي مش موجود يعني خلص
            cartNotes.push(`«${item.name}» مش متوفر هلق، شلناه من السلة`); changed = true; return false;
        }
        const room = getTotalAvailablePieces(p);
        if (room <= 0) { cartNotes.push(`«${item.name}» خلص من المحل، شلناه من السلة`); changed = true; return false; }
        const qty = Number(item.quantity || item.qty || 1);
        if (qty > room) { cartNotes.push(`«${item.name}»: باقي ${room} بس، عدّلنا الكمية`); item.quantity = item.qty = room; changed = true; }
        const now = parseFloat(p.price) || 0, before = Number(item.price) || 0;
        if (now > 0 && Math.abs(now - before) > 0.004) {
            cartNotes.push(`«${item.name}»: السعر صار ${lbp(now)} (كان ${lbp(before)})`);
            const q = Number(item.quantity || item.qty || 1);
            Object.assign(item, p, { quantity: q, qty: q });
            changed = true;
        }
        return true;
    });
    if (!changed) return;
    saveCartToStorage();
    renderCartItems();
}

const shopIsClosed = () => { const h = new Date().getHours(); return h < 8 || h >= 22; };
// طلب بالليل: بينبعت هلق، والمحل بيجهّزو الصبح. (بعد نص الليل "بكرا" صار اليوم)
function nextMorning() {
    const d = new Date(), today = d.getHours() < 8;
    if (!today) d.setDate(d.getDate() + 1);
    const day = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
    return { day, word: today ? 'اليوم الصبح' : 'لبكرا الصبح' };
}
const checkoutLabel = () => '<i class="fas fa-paper-plane"></i> أرسل الطلب' + (shopIsClosed() ? ' ' + nextMorning().word : '');
function renderCartNotes() {
    const box = document.getElementById('cart-notes');
    if (!box) return;
    const lines = cartNotes.map(n => 'ℹ️ ' + n);
    if (cart.length && shopIsClosed()) lines.unshift('🌙 المحل مسكّر هلق. ابعت طلبك، ومنجهّزو ' + nextMorning().word + ' بعد الساعة 8.');
    const btn = document.getElementById('cart-checkout-btn');
    if (btn && !orderSending) btn.innerHTML = checkoutLabel();
    box.innerHTML = lines.map(l => `<div>${escapeHtml(l)}</div>`).join('');
    box.style.display = lines.length ? 'block' : 'none';
}

// الغلط بيبيّن تحت الخانة نفسها، والصفحة بتنزل لعندها
function cartFieldError(input, msg) {
    if (!input) return alert(msg);
    const at = input.closest('.cd-addr') || input;
    let el = at.nextElementSibling;
    if (!el || !el.classList.contains('cd-err')) {
        el = document.createElement('div');
        el.className = 'cd-err';
        at.after(el);
    }
    el.textContent = '⚠️ ' + msg;
    input.classList.add('bad');
    input.addEventListener('input', () => clearFieldError(input), { once: true });
    input.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
function clearFieldError(input) {
    input.classList.remove('bad');
    const el = (input.closest('.cd-addr') || input).nextElementSibling;
    if (el && el.classList.contains('cd-err')) el.remove();
}

function setOrderSending(on) {
    orderSending = on;
    const btn = document.getElementById('cart-checkout-btn');
    if (btn) {
        btn.disabled = on;
        btn.innerHTML = on ? '⏳ عم نبعت الطلب...' : checkoutLabel();
    }
    document.getElementById('cart-popup')?.classList.toggle('sending', on);
}
function showOrderStatus(text, waUrl) {
    const box = document.getElementById('cart-send-status');
    if (!box) return;
    box.style.display = text ? 'block' : 'none';
    box.innerHTML = text ? escapeHtml(text) + (waUrl ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener">💬 ابعتو عالواتساب</a>` : '') : '';
}

// الزبون إجا من تطبيق «يا سريع» (‎?from=yasaree): منكتبها بملاحظات الطلب، وبتضل لحد ما يسكّر الصفحة
const fromYaSaree = (() => {
    const now = new URLSearchParams(location.search).get('from') === 'yasaree';
    try {
        if (now) sessionStorage.setItem('stopshop_from', 'yasaree');
        return now || sessionStorage.getItem('stopshop_from') === 'yasaree';
    } catch (e) { return now; }
})();

async function checkout() {
    if (orderSending || cart.length === 0) return;
    const val = id => String(document.getElementById(id)?.value || '').trim();
    const field = id => document.getElementById(id);

    showOrderStatus('');

    const customerPhone = cleanPhone(val('cart-phone'));
    if (!customerPhone) return cartFieldError(field('cart-phone'), 'اكتب رقمك حتى نقدر نحكيك');
    if (!isValidPhone(customerPhone)) return cartFieldError(field('cart-phone'), 'الرقم مش مظبوط، مثلاً 81123456');

    let deliveryDate = val('delivery-date').slice(0, 30);
    const night = shopIsClosed(), morning = nextMorning();
    // إذا الزبون اختار يوم أبعد، منترك اختيارو
    if (night && (!deliveryDate || deliveryDate <= morning.day)) deliveryDate = `🌙 ${morning.word} ${morning.day}`;
    const deliveryTime = val('delivery-time').slice(0, 30);
    if (deliveryTime) {
        const hour = parseInt(deliveryTime, 10);
        if (hour < 8 || hour >= 22) return cartFieldError(field('delivery-time'), 'التوصيل من 8 الصبح لـ 10 بالليل');
    }

    const goodsUsd = Math.round(cart.reduce((s, it) => s + (Number(it.price) || 0) * Number(it.quantity || it.qty || 1), 0) * 100) / 100;
    const ship = deliveryQuote();
    if (!ship.chosen) return cartFieldError(field('delivery-area'), 'اختار بلدتك حتى تعرف سعر التوصيل');
    const customerLocation = val('location-url').slice(0, 300), typedAddress = val('customer-address').slice(0, 300);
    if (!typedAddress && !customerLocation) return cartFieldError(field('customer-address'), 'اكتب عنوانك، أو اكبس الزر الأخضر ليتحدّد موقعك');
    const manualAddress = [ship.name, typedAddress || 'الموقع عالخريطة 📍'].filter(Boolean).join('، ').slice(0, 300);
    const goodsLbp = Math.round(goodsUsd * (Number(exchangeRate) || 89500) / 500) * 500;
    const shipNote = ship.fee != null
        ? `🚚 التوصيل إلى ${ship.name}: ${ship.fee.toLocaleString('en-US')} ل.ل، المجموع مع التوصيل: ${(goodsLbp + ship.fee).toLocaleString('en-US')} ل.ل`
        : '🚚 بلدة برّا اللائحة: لازم نخبّر الزبون بسعر التوصيل';
    const orderNotes = [fromYaSaree ? '🛵 عن طريق يا سريع يا جنوب' : '', shipNote, val('order-notes')].filter(Boolean).join(' — ').slice(0, 500);
    try {
        localStorage.setItem('stopshop_customer_phone', customerPhone);
        if (typedAddress) localStorage.setItem('stopshop_customer_address', typedAddress);
    } catch (e) {}

    const sent = cart.map(item => ({ ...item }));
    const totalUsd = Math.round(sent.reduce((s, it) => s + (Number(it.price) || 0) * Number(it.quantity || it.qty || 1), 0) * 100) / 100;
    const payment = val('payment-choice').slice(0, 50);
    const orderId = 'SS' + Date.now().toString().slice(-6);
    const pointsEarned = Math.floor(totalUsd / 5);

    const waUrl = (trackLink, balance) => {
        const line = '--------------------------\n';
        let msg = `🛒 *طلب جديد من Stop & Shop*\n🔖 *رقم الطلب:* #${orderId}\n📞 *رقم الزبون:* ${customerPhone}\n${line}`;
        sent.forEach((item, i) => { msg += `${i + 1}- ${item.name} (الكمية: ${item.quantity || item.qty || 1})\n`; });
        msg += `${line}📅 *موعد التوصيل:* ${[deliveryDate, deliveryTime].filter(Boolean).join(' | ') || 'بأسرع وقت'}\n📍 *العنوان:* ${manualAddress}\n`;
        if (customerLocation) msg += `🗺️ *رابط الموقع:* ${customerLocation}\n`;
        msg += line;
        if (orderNotes) msg += `📝 *ملاحظات الطلب:* ${orderNotes}\n${line}`;
        msg += `💰 *المشتريات:* $${totalUsd}\n💳 *الدفع:* ${payment}\n✨ *نقاط هذا الطلب:* ${pointsEarned} نقطة (بتنضاف بعد تأكيد الطلب)`;
        if (balance != null) msg += `\n🏆 *رصيدك الحالي:* ${balance} نقطة`;
        if (trackLink) msg += `\n\n📍 *لتتبع حالة طلبك اضغط هنا:*\n${trackLink}`;
        return `https://wa.me/96181479786?text=${encodeURIComponent(msg)}`;
    };

    setOrderSending(true);
    // النت ضعيف؟ فايربيز بيضل يجرّب لحالو. منخبّر الزبون بدل ما يفكّر إنو ما صار شي ويكبس مرة تانية
    const slow = setTimeout(() => showOrderStatus('النت ضعيف. ما تسكّر الصفحة، عم نجرّب نبعت الطلب. إذا طوّل:', waUrl('')), 10000);
    let trackId;
    try {
        const orderRef = db.collection('orders').doc();
        trackId = orderRef.id;
        await orderRef.set({
            orderId, customerPhone, orderNotes, deliveryDate, deliveryTime, customerLocation, manualAddress,
            total: totalUsd,
            totalPrice: totalUsd,
            // نرسل الحقول الضرورية بس (القواعد بترفض الطلبات الكبيرة/الغريبة)
            items: sent.slice(0, 200).map(item => {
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
            payment
        });
    } catch (e) {
        console.error('checkout', e);
        clearTimeout(slow);
        setOrderSending(false);
        return showOrderStatus('ما قدرنا نبعت الطلب من الموقع، وسلتك بعدها متل ما هي. جرّب مرة تانية، أو:', waUrl(''));
    }
    clearTimeout(slow);

    // ===== الطلب وصل. من هون وبالرايح ولا غلطة لازم تبيّن للزبون إنو ما انبعت =====
    const trackUrl = new URL('track.html?t=' + trackId, location.href).href;
    try { if (window.PushClient) PushClient.notifyOrder({ orderId, total: totalUsd, phone: customerPhone + (deliveryDate.startsWith('🌙') ? ' 🌙للصبح' : ''), count: sent.length }); } catch (e) {}
    // الطلب جايي من «يا سريع»: منبعت إشعار لإدارة «يا سريع» كمان (رقم الطلب وقيمتو وبلدتو بس، بلا رقم الزبون)
    if (fromYaSaree) fetch('https://yasaree-push.mohamadbahjat38.workers.dev/shop-order', { method: 'POST', keepalive: true, body: JSON.stringify({ orderId, total: totalUsd, area: ship.name, fee: ship.fee, goods: goodsLbp, count: sent.length, t: trackId }) }).catch(() => {});
    try {
        const mine = JSON.parse(localStorage.getItem('stopshop_my_orders') || '[]').filter(x => x && x.t !== trackId);
        // موقع الزبون (إذا حدّدو) بيضل عالتلفون تبعو بس، لحتى الخريطة تبيّن 🏠 والمسافة
        const ll = customerLocation.match(/(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)/);
        const entry = { t: trackId, o: orderId, at: Date.now(), total: totalUsd, n: sent.length };
        if (ship.fee != null) entry.fee = ship.fee;
        if (ship.name) entry.area = ship.name;
        if (night) entry.night = 1;
        if (ll) entry.dest = [parseFloat(ll[1]), parseFloat(ll[2])];
        mine.unshift(entry);
        localStorage.setItem('stopshop_my_orders', JSON.stringify(mine.slice(0, 10)));
    } catch (e) {}
    try { if (window.PushClient) PushClient.bindTracking(trackId, false).catch(() => {}); } catch (e) {}
    try { localStorage.setItem('last_order', JSON.stringify(sent)); } catch (e) {}
    cart = [];
    cartNotes = [];
    try { localStorage.removeItem('stop_shop_cart'); } catch (e) {}

    // الرصيد لرسالة الواتساب بس: ما منوقّف الزبون كرمالو
    const balance = await Promise.race([getCustomerPoints(customerPhone).catch(() => null), new Promise(r => setTimeout(() => r(null), 1200))]);
    const wa = waUrl(trackUrl, balance);
    try { sessionStorage.setItem('stopshop_wa_' + trackId, wa); } catch (e) {}

    setOrderSending(false);
    showOrderStatus('');
    ['order-notes', 'delivery-date', 'delivery-time', 'location-url'].forEach(id => { if (field(id)) field(id).value = ''; });
    if (field('location-status')) field('location-status').innerText = '';
    updateCartCount();
    renderCartItems();

    const goTrack = () => { location.href = trackUrl + '&new=1'; };
    const whish = payment === 'عن طريق Whish Money' && field('whish-payment-modal');
    if (!whish) return goTrack();
    // الطلب انحفظ. الزبون بيحوّل، وبعدين بيتابع طلبو
    const lbp = goodsLbp + (ship.fee || 0);
    field('whish-order').innerText = 'وصلنا طلبك #' + orderId;
    field('whish-amount').innerText = `$${(totalUsd + (ship.fee || 0) / (Number(exchangeRate) || 89500)).toFixed(2)} (${lbp.toLocaleString('en-US')} ل.ل)`;
    field('whish-wa').href = wa;
    field('whish-track').onclick = goTrack;
    whish.style.display = 'flex';
}

function processWhishAndOpen() {
    const num = document.getElementById('whish-num-display');
    const done = document.getElementById('whish-copied');
    try { navigator.clipboard.writeText(num.innerText.trim()).then(() => { if (done) done.innerText = '✅ انتسخ الرقم'; }).catch(() => {}); } catch (e) {}
    if (/Android|iPhone|iPad/i.test(navigator.userAgent)) location.href = 'whishmoney://';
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
async function launchConfetti() {
    try { await loadScriptOnce('https://cdn.jsdelivr.net/npm/canvas-confetti@1.6.0/dist/confetti.browser.min.js'); } catch (e) { return; }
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

// 🔥 الدالة المحدثة لفتح النافذة المخفية بدلاً من الـ prompt دون حذف أكوادك الأصلية 🔥
function toggleAdmin() {
    const loginBtn = document.getElementById('login-btn');
    const dashboard = document.getElementById('admin-dashboard');
    
    if (isAdmin) {
        isAdmin = false;
        document.getElementById('add-product-form').style.display = 'none';
        dashboard.style.display = 'none'; 
        loginBtn.innerHTML = '<i class="fas fa-user"></i> دخول';
        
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
    loadAdminCode().catch(() => {}); // منبلّش ننزّلها وهو عم يكتب الرمز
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
        if (ok) await loadAdminCode();
    } catch (e) {
        console.warn(e);
        if (ok) { ok = null; setSecureAdminError('📴 ما قدرنا نفتح اللوحة، تأكد من النت وجرّب كمان مرة'); }
    } finally {
        secureAdminBusy = false;
        if (okBtn) { okBtn.disabled = false; okBtn.textContent = 'دخول'; }
    }
    if (ok) {
        document.getElementById('secure-password-modal').style.display = 'none';
        enterAdminMode();
    } else if (ok === false) {
        setSecureAdminError('❌ الرمز غلط، جرّب مرة تانية');
        input.value = '';
        input.focus();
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
    if (document.getElementById('new-ws-price')) {
        document.getElementById('new-ws-price').value = Number(product.wholesalePrice) > 0 ? product.wholesalePrice : '';
        convertWsPrice('usd');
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
    openFormExtras(product);
    if (typeof showCountBadge === 'function') showCountBadge();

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
    // الأزرار العايمة بتختفي والزبون نازل، حتى ما تغطّي «أضف للسلة»، وبترجع بس يطلع شوي
    const y = Math.max(0, window.scrollY), last = window.__lastY || 0;
    if (Math.abs(y - last) < 12) return;
    document.body.classList.toggle('going-down', y > last && y > 120);
    window.__lastY = y;
};

function scrollToTop() {
    window.scrollTo({ top: 0, behavior: 'smooth' });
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
    // --- الدوال الأصلية الخاصة بك المجمعة بانتظام ---
    if (typeof loadProducts === "function") loadProducts();      // جلب المنتجات
    if (typeof loadSavedCart === "function") loadSavedCart();     // استرجاع السلة
    if (typeof checkFirstVisit === "function") checkFirstVisit();   // فحص الترحيب
    // 🔐 إحصائيات المبيعات وأرشيف الطلبات صارت تُحمَّل فقط بعد دخول الإدارة (startAdminListeners)
});

// 📲 رسالة تثبيت التطبيق: وحدة بس، بعد ما يتفرّج الزبون شوي وما يكون فاتح شي فوق الصفحة
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferredPrompt = e; });
const INSTALL_LATER_KEY = 'stopshop_install_later_v1', INSTALL_AFTER_SECONDS = 45, INSTALL_LATER_DAYS = 14;
const onIphone = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const appInstalled = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

function rememberInstallLater() {
    try { localStorage.setItem(INSTALL_LATER_KEY, String(Date.now())); } catch (e) {}
}

// في نافذة مفتوحة فوق الصفحة (ترحيب، سلة، سكانر...)؟
function pageIsCovered() {
    let el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    for (; el && el !== document.body; el = el.parentElement) if (getComputedStyle(el).position === 'fixed') return true;
    return false;
}

function showInstallBar() {
    const iphone = onIphone(), bar = document.createElement('div');
    bar.id = 'install-bar';
    bar.dir = 'rtl';
    bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;max-width:460px;margin:0 auto;z-index:9999;background:#111;color:#fff;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.35);';
    bar.innerHTML = `
        <img src="icon-192.png" alt="" style="width:44px;height:44px;border-radius:10px;background:#fff;">
        <div style="flex:1;font-size:.92rem;line-height:1.5;"><b>📲 خلّي المحل عا تلفونك</b><br>${iphone ? 'اكبس زر المشاركة بالمتصفح، وبعدها «إضافة إلى الشاشة الرئيسية»' : 'بتفتحو بكبسة، بلا ما تفتّش عالرابط'}</div>
        ${iphone ? '' : '<button type="button" id="install-yes" style="background:#e74c3c;color:#fff;border:0;border-radius:10px;padding:9px 14px;font-weight:bold;font-family:inherit;cursor:pointer;">تثبيت</button>'}
        <button type="button" id="install-later" style="background:transparent;color:#bbb;border:0;padding:9px 4px;font-family:inherit;cursor:pointer;">${iphone ? 'فهمت' : 'لاحقاً'}</button>`;
    document.body.appendChild(bar);
    bar.querySelector('#install-later').onclick = () => { rememberInstallLater(); bar.remove(); };
    if (!iphone) bar.querySelector('#install-yes').onclick = () => {
        rememberInstallLater();
        bar.remove();
        const ask = deferredPrompt;
        deferredPrompt = null;
        if (ask) ask.prompt();
    };
}

(function offerInstall() {
    let later = 0;
    try { later = Number(localStorage.getItem(INSTALL_LATER_KEY)) || 0; } catch (e) {}
    if (appInstalled() || Date.now() - later < INSTALL_LATER_DAYS * 86400000) return;
    let seconds = 0;
    const timer = setInterval(() => {
        // وقت الإشعارات طالبة إذن، منرجع نستنّى من الأول حتى ما تطلع رسالتين ورا بعض
        if (document.getElementById('push-ask-bar')) { seconds = 0; return; }
        if (document.hidden) return;
        seconds++;
        if (seconds < INSTALL_AFTER_SECONDS || isAdmin || !(deferredPrompt || onIphone()) || pageIsCovered()) return;
        clearInterval(timer);
        showInstallBar();
    }, 1000);
    window.addEventListener('appinstalled', () => {
        clearInterval(timer);
        const bar = document.getElementById('install-bar');
        if (bar) bar.remove();
    });
})();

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
// انلغى التوصيل المجاني (كان فوق $50). الاسم باقي لأنو بينستدعى من كذا محل
function updateRewardProgress() {}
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
    loadScriptOnce(BARCODE_LIB).catch(() => {}); // قارئ احتياطي للأجهزة اللي ما عندها قارئ جاهز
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
        if (catalogPartial) return siteScanHint('⏳ الأصناف عم تتحمّل، خلّي الكاميرا عالباركود...');
        if (!sure) return;                              // مرات بتنقرا صورة غلط: ما منقول "مش موجود" إلا إذا متأكدين
        siteScan.missCode = code;
        qpBeep(false);
        siteScanHint(`❌ هالصنف مش متوفر هلق <b dir="ltr">${escapeHtml(code)}</b>`, true);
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




// دالة لتحديث الكمية في واجهة العرض
// دالة لتحديث الكمية مع مراعاة المخزن المتوفر

function updateOffersBanner(productsList) {
    const bannerSection = document.getElementById('offers-banner');
    const slider = document.getElementById('banner-slider');
    
    // نختار فقط المنتجات التي عليها عرض وليست نافذة
    const offerProducts = productsList.filter(p => p.oldPrice && parseFloat(p.oldPrice) > parseFloat(p.price) && !p.isOutOfStock);

    // قصة «عروض اليوم» بتبيّن بس إذا في عروض عنجد
    const dealsStory = document.querySelector('.story-item');
    if (dealsStory) dealsStory.style.display = offerProducts.length ? '' : 'none';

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
                                <span style="color: #27ae60; font-weight: bold; font-size: 1.1rem;">$${Number(product.price).toFixed(2)}</span>
                                <span style="text-decoration: line-through; color: #888; font-size: 0.8rem;">$${Number(product.oldPrice).toFixed(2)}</span>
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
        cartNotes = [];
        syncCartWithShop(); // بأسعار اليوم، وبلا الأصناف اللي خلصت
        saveCartToStorage();
        if(typeof updateCartCount === "function") updateCartCount();
        if(typeof renderCartItems === "function") renderCartItems();
        if(typeof updateRewardProgress === "function") updateRewardProgress();
    } else {
        alert("لا يوجد طلبات سابقة مسجلة.");
    }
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
        if(addressInput) clearFieldError(addressInput); // منترك العنوان اللي كتبو الزبون
    }, (error) => {
        if(status) {
            status.style.color = "#e74c3c";
            status.innerText = "فشل التحديد: يرجى إعطاء الإذن للموقع.";
        }
    });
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


// 📦 سعر الجملة: دولار ↔ ليرة
function convertWsPrice(from) {
    const usd = document.getElementById('new-ws-price'), lbp = document.getElementById('new-ws-price-lbp');
    if (!usd || !lbp || !(exchangeRate > 0)) return;
    if (from === 'usd') { const v = parseFloat(usd.value); lbp.value = v > 0 ? Math.round(v * exchangeRate / 500) * 500 : ''; }
    else { const v = parseFloat(lbp.value); usd.value = v > 0 ? +(v / exchangeRate).toFixed(4) : ''; }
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
const imgNormCode = v => String(v == null ? '' : v).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\s+/g, '').replace(/^'+/, '').toLowerCase();
function xEscImg(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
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
        document.getElementById('remaining-stock-val').innerText = `${Math.round(remaining * 1000) / 1000} قطعة`;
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
// الخانات النادرة مسكّرة، وبتفتح لحالها إذا الصنف فيه شي منها
function openFormExtras(p) {
    const set = (id, on) => { const d = document.getElementById(id); if (d) d.open = !!on; };
    set('pf-offer', p && (Number(p.oldPrice) > 0 || Number(p.wholesalePrice) > 0));
    set('pf-link', p && (p.unitType === 'box' || p.unitType === 'pack'));
    set('pf-stats', false);
}
// الأقسام الموجودة فعلاً بالمحل، حتى ما يصير قسم جديد من غلطة كتابة
function fillCategoryList() {
    // لائحة لحالها: category-list الثابتة بيستعملها ملف الأقسام
    const dl = document.getElementById('category-live'), n = new Map();
    products.forEach(p => { const c = String(p.category || '').trim(); if (c) n.set(c, (n.get(c) || 0) + 1); });
    if (dl && n.size) dl.innerHTML = [...n].sort((a, b) => b[1] - a[1]).map(([c]) => `<option value="${escapeHtml(c)}">`).join('');
}
function toggleBoxLinkFields() {
    const unitType = document.getElementById('product-unit-type')?.value || 'piece';
    const isBox = unitType !== 'piece';
    const linkDiv = document.getElementById('box-link-fields');
    const qtyDiv = document.getElementById('box-qty-fields');
    if (linkDiv) linkDiv.style.display = isBox ? 'block' : 'none';
    if (qtyDiv) qtyDiv.style.display = isBox ? 'block' : 'none';
}



function displayProducts(productsList) {
    const container = document.getElementById('products-container');
    if (!container) return;
    // الكميات اللي اختارها الزبون وبعد ما كبس «أضف» بتضل محلها لما يكمّل الباقي
    const chosen = [...container.querySelectorAll('.quantity-control input')].filter(i => i.value !== '1').map(i => [i.id, i.value]);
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

    if (!uniqueProducts.length && !isAdmin && productsSource === 'web' && !catalogPartial) {
        const term = document.getElementById('search-input').value.trim().slice(0, 60);
        container.innerHTML = term
            ? `<div class="no-results"><b>ما لقينا «${xEscImg(term)}»</b><p>يمكن خالص هلق أو مكتوب غير شكل. جرّب كلمة أقصر، أو اسألنا.</p>
                <a href="https://wa.me/96181479786?text=${encodeURIComponent('مرحبا، عندكن ' + term + '؟')}" target="_blank" rel="noopener"><i class="fab fa-whatsapp"></i> اسألنا عالواتساب</a>
                <button type="button" onclick="clearSearch()">فرجيني كل الأصناف</button></div>`
            : '<div class="no-results"><b>ما في أصناف متوفرة هون هلق</b><p>جرّب قسم تاني.</p></div>';
    }
    uniqueProducts.forEach(product => {
        const priceLBP = Math.round((parseFloat(product.price) || 0) * exchangeRate / 500) * 500; // نفس حساب السلة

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
                <button type="button" aria-label="نقّص الكمية" onclick="updateQty('${product.id}', -1)" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ddd; background: #f8f9fa; cursor:pointer;">-</button>
                <input type="number" id="qty-${product.id}" value="1" min="1" readonly style="width: 40px; text-align: center; border: 1px solid #ddd; border-radius: 5px; font-weight: bold; background: transparent;">
                <button type="button" aria-label="زيد الكمية" onclick="updateQty('${product.id}', 1)" style="width: 30px; height: 30px; border-radius: 50%; border: 1px solid #ddd; background: #f8f9fa; cursor:pointer;">+</button>
            </div>`;
        }

        const card = document.createElement('div');
        card.className = `product-card ${outOfStockClass}`;
        card.innerHTML = `
            ${badgeHTML} <img src="${productImageSrc(product)}" alt="" loading="lazy" onerror="this.onerror=null;this.src='${PRODUCT_FALLBACK_IMG}';this.classList.add('img-fallback')" class="${productImageSrc(product) === PRODUCT_FALLBACK_IMG ? 'img-fallback' : ''}">
            ${adminButtons}
            <h3>${xEscImg(product.name)}</h3>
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
    chosen.forEach(([id, v]) => { const i = document.getElementById(id); if (i) i.value = v; });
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

    if (!Array.isArray(cart)) cart = [];

    const existingItem = cart.find(item =>
        String(item.id) === String(realProductId) ||
        (item.barcode && product.barcode && String(item.barcode) === String(product.barcode))
    );

    const already = existingItem ? Number(existingItem.quantity || existingItem.qty || 1) : 0;
    if (totalAvailable < already + chosenQuantity) {
        alert(already ? `المتوفر من هالصنف ${totalAvailable} بس، وعندك ${already} بالسلة.` : `المتوفر من هالصنف ${totalAvailable} بس.`);
        return;
    }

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

    // الزر نفسو بيأكّد إنو الصنف صار بالسلة
    const addBtn = qtyInput && qtyInput.closest('.product-card')?.querySelector('.add-btn');
    if (addBtn) {
        addBtn.innerHTML = `✓ صار بالسلة (${already + chosenQuantity})`;
        addBtn.classList.add('added');
        clearTimeout(addBtn._t);
        addBtn._t = setTimeout(() => { addBtn.innerHTML = '<i class="fas fa-cart-plus"></i> أضف للسلة'; addBtn.classList.remove('added'); }, 1500);
    }

    // 🔐 ما منخصم من المخزن من متصفح الزبون (القواعد بتمنعه، وكان أي حدا يقدر يصفّر المخزون)
    // الخصم بيصير لما الإدارة تضغط "✅ تأكيد وخصم" على الطلب (confirmWebOrder)

    updateRewardProgress();
}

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
        if (params.get('admin') && !isAdmin) { history.replaceState(null, '', location.pathname); setTimeout(() => { if (!isAdmin) toggleAdmin(); }, 300); }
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
    const active = mine.find(x => x && x.t && !x.done && Date.now() - (x.at || 0) < (x.night ? 20 : 12) * 3600000);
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

// =========================================================
// ⚡ الزبون بينزّل المحل بس. كود الإدارة (index-admin.js) والمكتبات التقيلة بينزلوا لما حدا يحتاجن
// =========================================================
const BARCODE_LIB = 'https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
const lazyScripts = {};
function loadScriptOnce(src) {
    return lazyScripts[src] = lazyScripts[src] || new Promise((res, rej) => {
        const s = document.createElement('script');
        s.src = src;
        s.onload = () => res();
        s.onerror = () => { delete lazyScripts[src]; s.remove(); rej(new Error('ما نزل الملف: ' + src)); };
        document.head.appendChild(s);
    });
}
async function loadAdminCode() {
    loadScriptOnce(BARCODE_LIB).catch(() => {});
    await loadScriptOnce('./index-admin.js');
    await loadScriptOnce('./admin-panel.js'); // بيرتّب اللوحة، ولازم يجي بعد دوال الإدارة
}

// البضاعة والسلة بيبلّشوا أول ما تجهز الصفحة، بلا ما ينطروا الصور والخطوط
document.addEventListener('DOMContentLoaded', () => { loadProducts(); loadSavedCart(); });
