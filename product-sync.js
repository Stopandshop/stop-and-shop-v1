/*
 * product-sync.js — مزامنة المنتجات بالفرق فقط (Delta Sync) لـ Stop & Shop
 *
 * المشكلة: 15,000 منتج × كل فتحة صفحة = 15,000 قراءة Firebase.
 * الحل:
 *   - نسخة كاملة من المنتجات في IndexedDB على كل جهاز (تتسع لمئات الميغابايت، بعكس localStorage).
 *   - أول مرة فقط على الجهاز: تنزيل كامل (15,000 قراءة مرة واحدة بحياة الجهاز).
 *   - بعدها: مستمع على المنتجات التي تغيّر حقل syncAt (وقت السيرفر) بعد آخر مزامنة فقط.
 *   - الحذف: عبر مجموعة deleted_products (شواهد حذف).
 *
 * شرط أساسي: كل كتابة على products يجب أن تضيف ProductSync.stamp()
 *   مثال: ref.update({ stock: 5, ...ProductSync.stamp() })
 */
(function (global) {
    'use strict';

    const DB_NAME = 'stopshop_catalog';
    const STORE = 'products';
    const META = 'meta';
    const OLD_LS_KEYS = ['stopshop_cached_products_v1', 'stopshop_price_checker_products_v1'];
    const SAFETY_MARGIN_MS = 2 * 60 * 1000; // هامش أمان لفروقات التوقيت

    // ---------------- IndexedDB ----------------
    // مهلة لكل عملية: على بعض الأجهزة (خاصة فتح الملفات مباشرة file://) قد لا ترد IndexedDB أبداً،
    // فلا نسمح لها بتعليق تحميل المنتجات.
    const IDB_TIMEOUT_MS = 4000;
    let idbBroken = false;
    function withTimeout(promise, ms, label) {
        return Promise.race([
            promise,
            new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + label)), ms))
        ]);
    }
    let idbPromise = null;
    function idb() {
        if (idbBroken) return Promise.reject(new Error('IndexedDB معطّلة على هذا الجهاز'));
        if (idbPromise) return idbPromise;
        idbPromise = withTimeout(new Promise((resolve, reject) => {
            if (!global.indexedDB) { reject(new Error('IndexedDB غير مدعوم')); return; }
            const req = indexedDB.open(DB_NAME, 1);
            req.onupgradeneeded = () => {
                const d = req.result;
                if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath: 'id' });
                if (!d.objectStoreNames.contains(META)) d.createObjectStore(META);
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
            req.onblocked = () => reject(new Error('IndexedDB blocked'));
        }), IDB_TIMEOUT_MS, 'idb open').catch(e => {
            idbBroken = true;
            console.warn('[ProductSync] IndexedDB لا تعمل، سنعمل من الذاكرة فقط:', e);
            throw e;
        });
        return idbPromise;
    }
    function txDone(tx) {
        return new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error); });
    }
    async function idbGetAll() {
        const d = await idb();
        return withTimeout(new Promise((res, rej) => {
            const r = d.transaction(STORE, 'readonly').objectStore(STORE).getAll();
            r.onsuccess = () => res(r.result || []);
            r.onerror = () => rej(r.error);
        }), 15000, 'idb getAll');
    }
    async function idbPut(list, clearFirst = false) {
        const d = await idb();
        const tx = d.transaction(STORE, 'readwrite');
        const s = tx.objectStore(STORE);
        if (clearFirst) s.clear();
        list.forEach(p => { if (p && p.id) s.put(p); });
        return txDone(tx);
    }
    async function idbDelete(ids) {
        if (!ids.length) return;
        const d = await idb();
        const tx = d.transaction(STORE, 'readwrite');
        const s = tx.objectStore(STORE);
        ids.forEach(id => s.delete(id));
        return txDone(tx);
    }
    async function metaGet(key) {
        const d = await idb();
        return withTimeout(new Promise((res, rej) => {
            const r = d.transaction(META, 'readonly').objectStore(META).get(key);
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        }), IDB_TIMEOUT_MS, 'idb meta');
    }
    async function metaSet(key, val) {
        const d = await idb();
        const tx = d.transaction(META, 'readwrite');
        tx.objectStore(META).put(val, key);
        return txDone(tx);
    }

    // ---------------- أدوات ----------------
    function toMillis(v) {
        if (!v) return 0;
        if (typeof v === 'number') return v;
        if (typeof v.toMillis === 'function') return v.toMillis();
        if (typeof v.seconds === 'number') return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
        const t = new Date(v).getTime();
        return isNaN(t) ? 0 : t;
    }
    // صور Open Food Facts انجابت أوتوماتيكياً وصاحب المحل ما بدّو ياها (2026-12-26): منخبّيها بكل الصفحات وبيطلع الشعار.
    // هيك بلا آلاف الكتابات بـ Firebase. صورو هو (كاميرا، استديو، رابط) ما بتنلمس، حتى لو حط رابط من نفس الموقع بإيدو.
    const AUTO_IMG = /^https?:\/\/images\.open(food|beauty|products|petfood)facts\.org\//i;
    function hideAutoImage(p) {
        if (p && typeof p.image === 'string' && p.imageSource !== 'link' && AUTO_IMG.test(p.image)) p.image = '';
        return p;
    }
    // تحويل Timestamp إلى أرقام حتى تُحفظ في IndexedDB بشكل سليم
    function sanitize(data, docId) {
        const out = {};
        Object.keys(data || {}).forEach(k => {
            const v = data[k];
            out[k] = (v && typeof v === 'object' && typeof v.toMillis === 'function') ? v.toMillis() : v;
        });
        out.id = String(docId);
        return hideAutoImage(out);
    }

    // وقت السيرفر الحقيقي (لا نعتمد على ساعة الجهاز التي قد تكون خاطئة)
    async function getServerNow(db) {
        try {
            const ref = db.collection('sync_meta').doc('clock');
            // الكتابة تنتظر رد السيرفر؛ إذا الحصة خالصة أو الاتصال ضعيف قد لا ترد أبداً
            await withTimeout(ref.set({ t: firebase.firestore.FieldValue.serverTimestamp() }), 8000, 'clock write');
            const snap = await withTimeout(ref.get({ source: 'server' }), 8000, 'clock read');
            const ms = toMillis(snap.data() && snap.data().t);
            if (ms) return ms;
        } catch (e) {
            console.warn('[ProductSync] تعذر قراءة وقت السيرفر، نستخدم وقت الجهاز مع هامش', e);
        }
        return Date.now() - 10 * 60 * 1000;
    }

    function freeOldLocalStorage() {
        OLD_LS_KEYS.forEach(k => { try { localStorage.removeItem(k); } catch (e) {} });
    }

    // ---------------- المحرك ----------------
    const state = {
        db: null,
        map: new Map(),
        listeners: [],
        statusListeners: [],
        unsubProducts: null,
        unsubDeleted: null,
        started: false,
        live: false,
        retryTimer: null,
        lastSyncMs: 0,
        gotSinceListen: 0,
        anchorTimer: null,
        status: 'idle'
    };

    function emit(changedIds) {
        const list = Array.from(state.map.values());
        state.listeners.forEach(fn => { try { fn(list, changedIds || null); } catch (e) { console.error(e); } });
    }
    function setStatus(s, info) {
        state.status = s;
        state.statusListeners.forEach(fn => { try { fn(s, info); } catch (e) {} });
    }

    async function fullSync() {
        setStatus('full-sync');
        const serverNow = await getServerNow(state.db); // قبل التنزيل: لا نفوّت أي تعديل يحصل أثناءه
        const snap = await state.db.collection('products').get({ source: 'server' });
        const list = snap.docs.map(d => sanitize(d.data(), d.id));
        state.map = new Map(list.map(p => [p.id, p]));
        state.lastSyncMs = serverNow - SAFETY_MARGIN_MS;
        emit(null); // نعرض المنتجات فوراً حتى لو فشل الحفظ المحلي
        try {
            await withTimeout(idbPut(list, true), 30000, 'idb put all');
            await withTimeout(metaSet('lastSyncMs', state.lastSyncMs), IDB_TIMEOUT_MS, 'idb meta set');
            await withTimeout(metaSet('fullSyncAt', Date.now()), IDB_TIMEOUT_MS, 'idb meta set');
            state.savedLocally = true;
            freeOldLocalStorage(); // نحرر localStorage فقط بعد التأكد من الحفظ في IndexedDB
        } catch (e) {
            state.savedLocally = false;
            console.warn('[ProductSync] تعذر الحفظ في IndexedDB — نعمل من الذاكرة فقط', e);
        }
        return list.length;
    }

    // جهاز نام أكتر من نص ساعة: Firebase بيعيد قراءة كل اللي تغيّر من وقت ما بلّش المستمع (آلاف القراءات بيوم جرد).
    // فلما تتجمّع تغييرات، منبلّش المستمع من آخر وقت وصلنا، ومنختار لحظة هادية ليكون تقريباً بلا قراءات.
    const ANCHOR_AFTER = 100, ANCHOR_MAX = 600;
    function reanchor() {
        clearTimeout(state.anchorTimer);
        if (state.gotSinceListen < ANCHOR_AFTER || !state.live || !navigator.onLine) return;
        listen();
    }
    function planAnchor() {
        clearTimeout(state.anchorTimer);
        if (state.gotSinceListen >= ANCHOR_MAX) reanchor();
        else if (state.gotSinceListen >= ANCHOR_AFTER) state.anchorTimer = setTimeout(reanchor, SAFETY_MARGIN_MS + 30 * 1000);
    }
    document.addEventListener('visibilitychange', () => { if (document.hidden) reanchor(); }); // التلفون عم ينام

    function listen() {
        stopListening();
        state.gotSinceListen = 0;
        const since = firebase.firestore.Timestamp.fromMillis(Math.max(0, state.lastSyncMs));

        state.unsubProducts = state.db.collection('products')
            .where('syncAt', '>', since)
            .onSnapshot({ includeMetadataChanges: false }, snap => {
                const changed = [];
                let maxSync = 0;
                snap.docChanges().forEach(ch => {
                    if (ch.type === 'removed') return; // الحذف عبر deleted_products
                    const p = sanitize(ch.doc.data(), ch.doc.id);
                    changed.push(p);
                    maxSync = Math.max(maxSync, toMillis(p.syncAt));
                });
                state.live = true;
                setStatus('live', { fromCache: snap.metadata.fromCache });
                if (changed.length) {
                    changed.forEach(p => state.map.set(p.id, Object.assign({}, state.map.get(p.id) || {}, p)));
                    emit(changed.map(p => p.id));
                    // نحفظ المنتجات أولاً ثم نقدّم وقت المزامنة، حتى لا نفوّت أي تعديل إذا انقطع الحفظ
                    idbPut(changed).then(() => {
                        if (maxSync && !snap.metadata.fromCache && !snap.metadata.hasPendingWrites) {
                            const next = maxSync - SAFETY_MARGIN_MS;
                            if (next > state.lastSyncMs) { state.lastSyncMs = next; metaSet('lastSyncMs', next).catch(e => console.warn('[ProductSync] idb meta', e)); }
                            state.gotSinceListen += changed.length;
                            planAnchor();
                        }
                    }).catch(e => console.warn('[ProductSync] idb put', e));
                }
            }, err => {
                console.warn('[ProductSync] انقطع مستمع المنتجات:', err);
                state.live = false;
                setStatus('error', err);
                scheduleRetry();
            });

        state.unsubDeleted = state.db.collection('deleted_products')
            .where('deletedAt', '>', since)
            .onSnapshot(snap => {
                const ids = [];
                snap.docChanges().forEach(ch => { if (ch.type !== 'removed') ids.push(ch.doc.id); });
                const real = ids.filter(id => state.map.has(id));
                if (real.length) {
                    real.forEach(id => state.map.delete(id));
                    idbDelete(real).catch(() => {});
                    emit(real);
                }
            }, err => console.warn('[ProductSync] deleted_products:', err));
    }

    function stopListening() {
        clearTimeout(state.anchorTimer);
        if (state.unsubProducts) { try { state.unsubProducts(); } catch (e) {} state.unsubProducts = null; }
        if (state.unsubDeleted) { try { state.unsubDeleted(); } catch (e) {} state.unsubDeleted = null; }
    }

    function scheduleRetry() {
        clearTimeout(state.retryTimer);
        // بعد خطأ (مثل 429 أو انقطاع) نعيد المحاولة بعد 5 دقائق
        state.retryTimer = setTimeout(() => { if (navigator.onLine) boot().catch(() => scheduleRetry()); }, 5 * 60 * 1000);
    }

    async function boot() {
        // إذا عندنا وقت مزامنة بالذاكرة (إعادة اتصال بنفس الجلسة) لا نعيد التنزيل الكامل
        const lastSyncMs = state.lastSyncMs || await metaGet('lastSyncMs').catch(() => null);
        if (!lastSyncMs || !state.map.size) {
            if (!navigator.onLine) { setStatus('offline-no-data'); return; }
            const n = await fullSync();
            console.info(`[ProductSync] تنزيل كامل أول مرة: ${n} منتج`);
        } else {
            state.lastSyncMs = lastSyncMs;
        }
        listen();
        watchStockReset();
    }

    // ================= كتالوج الموقع الخفيف (للزوار) =================
    // بدل ما كل زائر يقرأ 15,000 صنف: منجمّع الأصناف بكم مستند كبير (كل واحد ~700KB)
    // بـ settings/webcat_<build>_<i> ، ومستند وصف settings/web_catalog.
    // الزائر بيقرأ ~7 مستندات + الأصناف اللي تغيّرت بعد بناء الكتالوج فقط.
    // البناء من النسخة المحلية الكاملة على الكاشير/الإدارة = كتابات قليلة وصفر قراءات أصناف.
    const WEB_META_DOC = 'web_catalog';
    const WEB_CHUNK_PREFIX = 'webcat_';
    const WEB_CHUNK_BYTES = 700 * 1024;
    const WEB_CHUNKS_PER_BATCH = 6; // حد الكتابة الواحدة بـ Firestore 10MB
    const WEB_DROP_KEYS = new Set(['syncAt', 'lastUpdated', 'lastCountedAt', 'lastCountedBy', 'lastCount', 'minStock',
        'soldCount', 'damagedCount', 'firestoreDocId', 'stockWh', 'whCountedAt', 'whCountedBy', 'pushNotifiedPrice', 'adminEditId']);

    /** الأصناف اللي الزبون بيقدر يطلبها هلق: إلها مخزون، أو حبة كرتونتها متوفرة (نفس حساب getTotalAvailablePieces بـ index.js) */
    function availableForWeb(list) {
        const n = v => Math.max(0, Number(v) || 0), boxes = new Map();
        list.forEach(p => {
            const k = String(p.linkedPieceId || '').trim();
            if (k && p.unitType === 'box' && n(p.stock) > 0 && n(p.piecesPerBox) > 0 && !boxes.has(k)) boxes.set(k, p);
        });
        return list.filter(p => {
            if (p.isOutOfStock) return false;
            if (n(p.stock) > 0) return true;
            const box = boxes.get(String(p.id).trim()) || (p.barcode && boxes.get(String(p.barcode).trim()));
            return Boolean(box && !box.isOutOfStock);
        });
    }

    /** نسخة الصنف اللي بتنعرض للزوار: بلا سعر الكلفة/الربح/المورّد وبلا حقول داخلية */
    function compactForWeb(p) {
        const out = {};
        Object.keys(p || {}).forEach(k => {
            if (WEB_DROP_KEYS.has(k)) return;
            if (/cost|profit|supplier|buyprice|purchase|wholesale|wsprice/i.test(k)) return;
            let v = p[k];
            if (v === null || v === undefined || v === '') return;
            if (typeof v === 'object' && typeof v.toMillis === 'function') v = v.toMillis();
            if (k === 'image' && typeof v === 'string' && v.startsWith('data:') && v.length > 4000) return;
            out[k] = v;
        });
        out.id = String(p.id);
        return out;
    }

    // صورة ملزوقة (data:) كبيرة: منصغّرها للزوار بدل ما تنشال. المستند الأصلي ما بيتغيّر.
    const WEB_IMG_INLINE = 4000;            // أصغر من هيك بتنبعت متل ما هي
    const WEB_CATALOG_VERSION = 2;          // 2 = فيه الصور الملزوقة مصغّرة
    const thumbs = new Map();               // id → { src, side, out }
    const isBigInline = p => typeof p.image === 'string' && /^data:image\//i.test(p.image) && p.image.length > WEB_IMG_INLINE;
    async function webThumb(p, side) {
        const had = thumbs.get(p.id);
        if (had && had.src === p.image && had.side === side) return had.out;
        let out = '';
        try {
            const img = new Image();
            await withTimeout(new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('bad image')); img.src = p.image; }), 8000, 'thumb');
            const k = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
            const c = document.createElement('canvas');
            c.width = Math.max(1, Math.round(img.naturalWidth * k));
            c.height = Math.max(1, Math.round(img.naturalHeight * k));
            const g = c.getContext('2d');
            g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
            g.drawImage(img, 0, 0, c.width, c.height);
            for (const q of [0.75, 0.55, 0.35]) {
                out = c.toDataURL('image/webp', q);
                if (!out.startsWith('data:image/webp')) out = c.toDataURL('image/jpeg', q);
                if (out.length <= 24000) break;
            }
            if (out.length > 60000) out = '';
        } catch (e) { console.warn('[ProductSync] صورة ما انقرت', p.id, e); }
        thumbs.set(p.id, { src: p.image, side, out });
        return out;
    }

    let webBuilding = false;
    async function buildWebCatalog() {
        const db = state.db;
        if (!db) throw new Error('مزامنة الأصناف لم تبدأ بعد');
        if (state.status !== 'live' || !state.map.size) throw new Error('الأصناف لسا مش متزامنة — جرّب بعد شوي');
        if (webBuilding) throw new Error('في بناء شغّال هلق');
        webBuilding = true;
        try {
            const builtAtMs = state.lastSyncMs; // الزوار بيكمّلوا بالتغييرات بعد هالوقت
            const enc = new TextEncoder();
            const chunks = [];
            let cur = [], curBytes = 2, totalBytes = 0;
            const top = []; let topBytes = 0; // أول 60 صنف بينحطّوا جوّا الوصف نفسه: الزبون بيشوفهم من أول قراءة
            // الأجدد أول: أول دفعة بتوصل للزبون هي نفسها اللي بتبيّن بأول الصفحة
            const born = p => toMillis(p.createdAt) || 0;
            // الموقع بيعرض المتوفر بس: كتالوج أصغر بكتير وأسرع
            const all = availableForWeb(Array.from(state.map.values())).sort((a, b) => born(b) - born(a));
            const side = all.filter(isBigInline).length > 150 ? 220 : 360; // صور كتيرة = أصغر، حتى يضل الموقع سريع
            for (const p of all) {
                const slim = compactForWeb(p);
                if (isBigInline(p)) { const t = await webThumb(p, side); if (t) slim.image = t; }
                const s = JSON.stringify(slim);
                const b = enc.encode(s).length + 1;
                if (cur.length && curBytes + b > WEB_CHUNK_BYTES) {
                    chunks.push('[' + cur.join(',') + ']');
                    cur = []; curBytes = 2;
                }
                cur.push(s); curBytes += b; totalBytes += b;
                if (top.length < 60 && topBytes < 90 * 1024) {
                    const t = /^data:/i.test(slim.image || '') ? JSON.stringify({ ...slim, image: undefined }) : s; // الصورة الملزوقة بتلحق مع الدفعة
                    top.push(t); topBytes += t.length;
                }
            }
            if (cur.length) chunks.push('[' + cur.join(',') + ']');

            const settings = db.collection('settings');
            const metaRef = settings.doc(WEB_META_DOC);
            const oldSnap = await withTimeout(metaRef.get(), 15000, 'catalog meta read');
            const old = oldSnap.exists ? oldSnap.data() : null;
            const buildId = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

            for (let i = 0; i < chunks.length; i += WEB_CHUNKS_PER_BATCH) {
                const batch = db.batch();
                chunks.slice(i, i + WEB_CHUNKS_PER_BATCH).forEach((data, j) => {
                    batch.set(settings.doc(WEB_CHUNK_PREFIX + buildId + '_' + (i + j)), { data, buildId, i: i + j });
                });
                await withTimeout(batch.commit(), 90000, 'catalog chunks');
            }
            // الوصف آخر شي: الزوار ما بيشوفوا البناء الجديد إلا بعد ما تكمل كل أجزاؤه
            await withTimeout(metaRef.set({
                buildId,
                v: WEB_CATALOG_VERSION,
                chunks: chunks.length,
                top: '[' + top.join(',') + ']',
                count: state.map.size, // كل أصناف المحل: autoWebCatalog بيقارن عليه إذا تغيّر شي
                shown: all.length,
                bytes: totalBytes,
                builtAtMs,
                builtAt: firebase.firestore.FieldValue.serverTimestamp(),
                prevBuildId: old ? (old.buildId || null) : null,
                prevChunks: old ? (old.chunks || 0) : 0
            }), 20000, 'catalog meta write');

            // نمحي البناء القديم قبل-السابق (السابق منخليه لزوار عم يحمّلوا هلق)
            if (old && old.prevBuildId && old.prevBuildId !== buildId) {
                const del = db.batch();
                for (let i = 0; i < (old.prevChunks || 0); i++) del.delete(settings.doc(WEB_CHUNK_PREFIX + old.prevBuildId + '_' + i));
                await withTimeout(del.commit(), 30000, 'catalog cleanup').catch(e => console.warn('[ProductSync] تنظيف الكتالوج القديم', e));
            }
            console.info(`[ProductSync] كتالوج الموقع: ${all.length} صنف متوفر من ${state.map.size} في ${chunks.length} أجزاء (${Math.round(totalBytes / 1024)}KB)`);
            return { count: all.length, total: state.map.size, chunks: chunks.length, bytes: totalBytes };
        } finally {
            webBuilding = false;
        }
    }

    /** بناء تلقائي للكتالوج: كل 5 دقايق بيفحص، وبيبني إذا في تغييرات ومضى minAgeMs على آخر بناء */
    let webAutoTimer = null;
    let webMeta; // undefined = لسا ما انقرأ، null = ما في كتالوج
    function autoWebCatalog(opts = {}) {
        if (webAutoTimer || !state.db) return;
        // 10 دقايق: الزوار ما بقى عندن قراءة مباشرة للمنتجات (حماية سعر الكلفة)، فالكتالوج هو مصدرهم الوحيد
        const minAgeMs = opts.minAgeMs || 10 * 60 * 1000;
        state.db.collection('settings').doc(WEB_META_DOC).onSnapshot(
            s => { webMeta = s.exists ? s.data() : null; },
            e => console.warn('[ProductSync] web_catalog meta', e));
        const tick = async () => {
            try {
                if (webBuilding || !navigator.onLine || state.status !== 'live' || !state.map.size) return;
                if (opts.canRun && !opts.canRun()) return;
                if (webMeta === undefined) return;
                if (webMeta) {
                    if (Date.now() - toMillis(webMeta.builtAt) < minAgeMs) return;
                    const newest = (webMeta.builtAtMs || 0) + SAFETY_MARGIN_MS;
                    let changed = (webMeta.count || 0) !== state.map.size || (webMeta.v || 1) < WEB_CATALOG_VERSION;
                    if (!changed) for (const p of state.map.values()) { if (toMillis(p.syncAt) > newest) { changed = true; break; } }
                    if (!changed) return;
                }
                await buildWebCatalog();
            } catch (e) {
                console.warn('[ProductSync] بناء كتالوج الموقع تلقائياً فشل:', e);
            }
        };
        webAutoTimer = setInterval(tick, 5 * 60 * 1000);
        setTimeout(tick, 45 * 1000 + Math.random() * 60 * 1000);
    }

    // ================= تصفير المخزون لبدء جردة جديدة =================
    // الفكرة: منكتب stock=0 على السيرفر بلا ختم syncAt (حتى ما تقرأ كل الأجهزة 15,000 تغيير)،
    // ومنكتب إشارة وحدة settings/stock_reset، وكل جهاز بيصفّر نسخته المحلية لحاله (صفر قراءات).
    // الأصناف اللي ما انجردت بعد التصفير بتضل تنباع عادي بالكاشير (مخزونها "مش معروف" لسا).
    const RESET_DOC = 'stock_reset';
    const RESET_PROGRESS_KEY = 'stopshop_stock_reset_progress_v1';
    let resetUnsub = null;
    state.stockReset = null;

    function isUncountedSinceReset(p) {
        const r = state.stockReset;
        if (!r || !r.resetAtMs || !p) return false;
        return toMillis(p.lastCountedAt) < r.resetAtMs;
    }

    async function applyStockReset(r) {
        if (!r || !r.resetId || !r.resetAtMs) return;
        state.stockReset = r;
        metaSet('stockReset', r).catch(() => {});
        let applied = null;
        try { applied = await metaGet('appliedResetId'); } catch (e) {}
        if (applied === r.resetId || !state.map.size) return;
        const changed = [];
        state.map.forEach(p => {
            // اللي انجرد أو تغيّر بعد التصفير منتركه
            if (toMillis(p.lastCountedAt) >= r.resetAtMs || toMillis(p.syncAt) >= r.resetAtMs) return;
            if (Number(p.stock) === 0 && p.isOutOfStock === true) return;
            p.stock = 0;
            p.isOutOfStock = true;
            changed.push(p);
        });
        if (changed.length) {
            emit(null);
            await withTimeout(idbPut(changed), 30000, 'idb reset').catch(e => console.warn('[ProductSync] حفظ التصفير محلياً', e));
        }
        await metaSet('appliedResetId', r.resetId).catch(() => {});
        console.info(`[ProductSync] تصفير المخزون (${r.resetId}): ${changed.length} صنف`);
    }

    function watchStockReset() {
        if (resetUnsub || !state.db) return;
        resetUnsub = state.db.collection('settings').doc(RESET_DOC).onSnapshot(s => {
            if (!s.exists) return;
            const d = s.data() || {};
            applyStockReset({ resetId: d.resetId, resetAtMs: d.resetAtMs || toMillis(d.resetAt) })
                .catch(e => console.warn('[ProductSync] stock_reset', e));
        }, e => console.warn('[ProductSync] stock_reset listener', e));
    }

    function stockResetProgress() {
        try { return JSON.parse(localStorage.getItem(RESET_PROGRESS_KEY) || 'null'); } catch (e) { return null; }
    }

    /** تصفير كل المخزون (للإدارة فقط). بيكمّل من وين وقف إذا انقطع (مثلاً خلصت حصة الكتابة) */
    async function resetAllStock({ by = '', onProgress } = {}) {
        const db = state.db;
        if (!db || state.status !== 'live' || !state.map.size) throw new Error('الأصناف لسا مش متزامنة — جرّب بعد شوي');
        if (!navigator.onLine) throw new Error('بدّها إنترنت');
        const save = p => localStorage.setItem(RESET_PROGRESS_KEY, JSON.stringify(p));
        let prog = stockResetProgress();

        if (!prog || prog.done) {
            // اللائحة منحسبها قبل إشارة التصفير (الإشارة بتصفّر النسخة المحلية فوراً)
            const ids = [];
            state.map.forEach(p => { if (!(Number(p.stock) === 0 && p.isOutOfStock === true)) ids.push(p.id); });
            const resetAtMs = await getServerNow(db);
            prog = { resetId: 'r' + Date.now().toString(36), resetAtMs, ids, index: 0, done: false };
            save(prog);
            await withTimeout(db.collection('settings').doc(RESET_DOC).set({
                resetId: prog.resetId, resetAtMs, by, status: 'running', count: ids.length,
                resetAt: firebase.firestore.FieldValue.serverTimestamp()
            }), 20000, 'reset doc');
        }

        const isQuota = e => /quota|exhausted|429/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || ''));
        const upd = { stock: 0, isOutOfStock: true }; // بلا ختم syncAt عن قصد
        const products = db.collection('products');
        const BATCH = 400;
        while (prog.index < prog.ids.length) {
            const slice = prog.ids.slice(prog.index, prog.index + BATCH);
            try {
                const b = db.batch();
                slice.forEach(id => b.update(products.doc(String(id)), upd));
                await withTimeout(b.commit(), 90000, 'reset batch');
            } catch (e) {
                if (isQuota(e)) throw new Error('حصة الكتابة خالصة لليوم — كمّل بكرا بعد الساعة 10 من نفس الزر، بيكمّل من وين وقف');
                // صنف ممحي بيفشّل الدفعة كلها: منكمّلها واحد واحد ومنتخطّى الممحي
                for (const id of slice) {
                    try { await withTimeout(products.doc(String(id)).update(upd), 30000, 'reset one'); }
                    catch (e2) { if (isQuota(e2)) throw new Error('حصة الكتابة خالصة لليوم — كمّل بكرا بعد الساعة 10 من نفس الزر'); }
                }
            }
            prog.index += slice.length;
            save(prog);
            if (onProgress) try { onProgress(prog.index, prog.ids.length); } catch (e) {}
        }
        prog.done = true;
        save(prog);
        await db.collection('settings').doc(RESET_DOC).set({
            status: 'done', doneAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true }).catch(() => {});
        // كتالوج الموقع ما بيعرف بالتصفير لحاله (ما في ختم) — منبنيه هلق
        try { await buildWebCatalog(); } catch (e) { console.warn('[ProductSync] كتالوج بعد التصفير', e); }
        return { count: prog.ids.length };
    }

    // أكواد الفلت المعلّقة حد الميزان (29/12/2026): بتفتح نافذة الوزن لحالها. الأصفار بتفرق: 0172 غير 172
    const LOOSE_CODES = {};
    [[1000, '0101 0113 0114 0117 0118 0141 0142 0131 097 098 099 0172 182 068 0159 29 30 163 164 3 4 5 6 7 16 17'],
        [200, '170 171 172 173 174 175 0100 024 178 54 55 180 188 11 53 0127 0147']].forEach(([g, l]) => l.split(' ').forEach(c => { LOOSE_CODES[c] = g; }));

    // اسم وسعر كيلو مقترحين من القطع القديمة (الأحدث بيغلب)
    function kiloGuess(set) {
        const top = f => { const m = {}; set.forEach(o => { const v = f(o.p); if (v) m[v] = (m[v] || 0) + 1; }); return Object.keys(m).sort((a, b) => m[b] - m[a])[0] || ''; };
        const mid = a => a.map(o => o.kg).sort((x, y) => x - y)[a.length >> 1];
        const kg = mid([...set].sort((a, b) => b.at - a.at).slice(0, 5));
        const step = [.5, .25, .1, .05, .01].find(s => Math.abs(Math.round(kg / s) * s - kg) <= kg * .01) || .01;
        const all = set.map(o => o.kg).sort((a, b) => a - b), lo = all[Math.floor(all.length * .1)], hi = all[Math.floor((all.length - 1) * .9)];
        return { name: top(p => String(p.name || '').trim()).replace(/\s+حبة$/, ''), category: top(p => p.category === 'undefined' || p.category === 'عام' ? '' : p.category) || 'أجبان وألبان',
            by: ProductSync.kiloMaker(top(p => ProductSync.kiloMaker(p.name))), price: Math.round(Math.round(kg / step) * step * 100) / 100, count: set.length, mixed: hi > lo * 1.06 ? [lo, hi] : null };
    }

    const ProductSync = {
        hideAutoImage,
        /**
         * يبدأ المزامنة. onProducts(list, changedIds) تُستدعى فوراً بالنسخة المحلية ثم مع كل تغيير.
         */
        async start(db, { onProducts, onStatus } = {}) {
            if (onProducts) state.listeners.push(onProducts);
            if (onStatus) state.statusListeners.push(onStatus);
            if (state.started) { if (onProducts && state.map.size) onProducts(Array.from(state.map.values()), null); return; }
            state.started = true;
            state.db = db;

            // 1) عرض فوري من IndexedDB (بدون أي قراءة من Firebase)
            try {
                const local = await idbGetAll();
                local.forEach(p => state.map.set(p.id, hideAutoImage(p)));
            } catch (e) { console.warn('[ProductSync] idb read', e); }
            // آخر تصفير مخزون معروف (حتى بلا إنترنت الكاشير بيعرف شو انجرد وشو لأ)
            try { const r = await metaGet('stockReset'); if (r && r.resetId) state.stockReset = r; } catch (e) {}

            // ترحيل لمرة واحدة من كاش localStorage القديم (للعرض فقط حتى يكتمل التنزيل)
            if (!state.map.size) {
                for (const k of OLD_LS_KEYS) {
                    try {
                        const old = JSON.parse(localStorage.getItem(k) || '[]');
                        old.forEach(p => { if (p && p.id) state.map.set(String(p.id), hideAutoImage(Object.assign({}, p, { id: String(p.id) }))); });
                        if (state.map.size) break;
                    } catch (e) {}
                }
            }
            if (state.map.size) emit(null);

            // 2) مزامنة مع السحابة
            try { await boot(); }
            catch (e) {
                console.warn('[ProductSync] boot', e);
                setStatus('error', e);
                scheduleRetry();
            }
            global.addEventListener('online', () => { if (!state.live) boot().catch(() => scheduleRetry()); });
        },

        /** حقول يجب إضافتها لكل كتابة على مستند منتج */
        stamp() {
            return { syncAt: firebase.firestore.FieldValue.serverTimestamp(), lastUpdated: Date.now() };
        },

        /** ⚖️ السعر لكم غرام (0 = مش فلت). اللي انحفظ عالصنف بيغلب، وإلا لائحة أكواد المحل */
        looseGrams(p) {
            if (!p || p.isManual) return 0;
            if (p.looseGrams !== undefined && p.looseGrams !== null) return Number(p.looseGrams) || 0;
            return LOOSE_CODES[String(p.barcode || '').trim()] || 0;
        },

        // ---------- 🧀 ملصقات الجبنة: 27 + رقم الصنف (5) + الوزن بالغرام (5) + رقم التحقق ----------
        // صنف الكيلو = منتج عادي باركودو أول 7 أرقام من الملصق، وسعرو للكيلو (looseGrams = 1000).
        // إذا مورّدين بيستعملوا نفس الرقم، التاني بيصير 2701380-2
        kiloLabel(raw) {
            const c = String(raw || '').replace(/\s+/g, '');
            if (!/^27\d{11}$/.test(c)) return null;
            let s = 0;
            for (let i = 0; i < 12; i++) s += c[i] * (i % 2 ? 3 : 1);
            const grams = Number(c.slice(7, 12));
            return (10 - s % 10) % 10 === Number(c[12]) && grams > 0 && grams <= 30000 ? { code: c, key: c.slice(0, 7), grams } : null;
        },
        isKilo: p => !!p && Number(p.looseGrams) === 1000 && /^27\d{5}(-\d)?$/.test(String(p.barcode || '')),
        kiloMaker: name => { const m = /طيب|جنوب|غنام|عنام/.exec(String(name || '')); return m ? m[0].replace('عنام', 'غنام') : ''; },
        /** كل أرقام الجبنة: أصناف الكيلو + القطع القديمة اللي لسا بلا سعر كيلو (مجموعة لكل مورّد) */
        kiloGroups(list, onlyKey = '') {
            const map = new Map();
            (list || []).forEach(p => {
                const b = String((p && p.barcode) || '');
                if (b[0] !== '2' || b[1] !== '7' || (onlyKey && !b.startsWith(onlyKey))) return;
                const kilo = ProductSync.isKilo(p), l = kilo ? null : ProductSync.kiloLabel(b);
                if (!kilo && !l) return;
                const key = b.slice(0, 7);
                if (!map.has(key)) map.set(key, { key, kilos: [], old: [] });
                if (kilo) map.get(key).kilos.push(p);
                else if (Number(p.price) > 0) map.get(key).old.push({ p, kg: p.price * 1000 / l.grams, by: ProductSync.kiloMaker(p.name), at: Number(p.updatedAt) || Number(p.createdAt) || 0 });
            });
            return [...map.values()].map(g => {
                const by = new Map();
                g.old.forEach(o => { if (o.by) by.set(o.by, [...(by.get(o.by) || []), o]); });
                // اسم مورّد مكتوب مرة أو مرتين بس = غلطة كتابة مش جبنة تانية
                let sets = [...by.values()].filter(s => s.length >= 3).sort((a, b) => b.length - a.length);
                if (sets.length < 2) sets = g.old.length ? [g.old] : [];
                const made = g.kilos.map(p => ProductSync.kiloMaker(p.name));
                if (made.length) sets = made.includes('') || sets.length < 2 ? [] : sets.filter(s => !made.includes(s[0].by));
                return { key: g.key, kilos: g.kilos.sort((a, b) => String(a.barcode).localeCompare(String(b.barcode))), todo: sets.map(kiloGuess) };
            });
        },

        /** كلفة مكتوبة بالليرة بخانة الدولار (400000 بدل 4.44) بترجع بالدولار. غير هيك بترجع متل ما هي */
        costUSD(cost, price, rate) {
            const c = Number(cost);
            return c >= 1000 && c > (Number(price) || 0) * 20 && Number(rate) > 1000 ? Math.round(c / rate * 10000) / 10000 : cost;
        },

        /** غلطات الإدخال الشائعة: ليرة بخانة الدولار، أو باركود انمسح بخانة السعر أو الاسم. بترجّع نص المشكلة أو '' */
        entryProblem(name, priceUSD) {
            if (Number(priceUSD) >= 500) return 'السعر طالع ' + Math.round(priceUSD).toLocaleString('en-US') + ' دولار! إذا السعر بالليرة غيّر العملة لليرة، وإذا انمسح باركود بخانة السعر امسحو';
            if (/^\d{6,}$/.test(String(name || '').replace(/\s/g, ''))) return 'الاسم طالع رقم باركود. اكتب اسم الصنف';
            return '';
        },

        /** تسجيل حذف منتج حتى تحذفه باقي الأجهزة من نسختها */
        markDeleted(db, id, batch) {
            const ref = (db || state.db).collection('deleted_products').doc(String(id));
            const data = { deletedAt: firebase.firestore.FieldValue.serverTimestamp() };
            if (batch) batch.set(ref, data); else return ref.set(data);
        },

        /** تحديث النسخة المحلية فوراً (مثلاً خصم المخزون أوفلاين أو منتج جديد) */
        putLocal(list) {
            const arr = (Array.isArray(list) ? list : [list]).filter(p => p && p.id).map(p => sanitize(p, p.id));
            arr.forEach(p => state.map.set(p.id, Object.assign({}, state.map.get(p.id) || {}, p)));
            // منحفظ السطر كامل (كان ينحفظ الجزء المعدّل بس، فيطلع الصنف بلا اسم وسعر بعد التحديث إذا السحابة مسكّرة)
            idbPut(arr.map(p => state.map.get(p.id))).catch(e => console.warn('[ProductSync] putLocal', e));
        },

        /** تنزيل كامل يدوي (15,000 قراءة) — للطوارئ فقط */
        async fullResync() {
            stopListening();
            const n = await fullSync();
            listen();
            return n;
        },

        /** معلومات للتشخيص تظهر للمستخدم */
        info() {
            return {
                count: state.map.size,
                status: state.status,
                live: state.live,
                localDb: idbBroken ? 'broken' : (state.savedLocally === false ? 'save-failed' : 'ok'),
                lastSync: state.lastSyncMs ? new Date(state.lastSyncMs + SAFETY_MARGIN_MS) : null
            };
        },

        /** تصفير المخزون لجردة جديدة */
        resetAllStock,
        isUncountedSinceReset,
        stockResetProgress,
        get stockReset() { return state.stockReset; },

        /** كتالوج الموقع للزوار */
        buildWebCatalog,
        availableForWeb,
        autoWebCatalog,
        compactForWeb,
        get webCatalogMeta() { return webMeta; },

        getAll() { return Array.from(state.map.values()); },
        get size() { return state.map.size; },
        get status() { return state.status; },
        get lastSyncMs() { return state.lastSyncMs; },
        toMillis
    };

    global.ProductSync = ProductSync;
})(window);
