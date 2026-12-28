/*
 * web-catalog.js — تحميل الأصناف لزوار الموقع بأقل عدد قراءات
 *
 * قبل: كل زائر = 15,000 قراءة.
 * هلق:  1 قراءة (وصف الكتالوج) + ~7 أجزاء (مرة وحدة لكل بناء، بعدها من ذاكرة الجهاز)
 *       + قراءة وحدة كل 10 دقايق لفحص إذا انبنى كتالوج أجدد.
 * الكتالوج بيبنيه الكاشير/الإدارة تلقائياً (ProductSync.autoWebCatalog) كل 10 دقايق إذا في تغييرات.
 * 🔐 الزوار ما بيقرأوا products مباشرة (القواعد بتمنع) حتى ما ينكشف سعر الكلفة.
 *
 * يتطلب product-sync.js (لـ compactForWeb) و firebase-firestore.
 */
(function (global) {
    'use strict';

    const META_DOC = 'web_catalog';
    const CHUNK_PREFIX = 'webcat_';
    const DB_NAME = 'stopshop_webcat';
    const STORE = 'kv';

    function withTimeout(p, ms, label) {
        return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout: ' + label)), ms))]);
    }

    // ---------- ذاكرة الجهاز (IndexedDB) ----------
    let idbP = null;
    function idb() {
        if (idbP) return idbP;
        idbP = withTimeout(new Promise((res, rej) => {
            if (!global.indexedDB) { rej(new Error('no indexedDB')); return; }
            const r = indexedDB.open(DB_NAME, 1);
            r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE); };
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
            r.onblocked = () => rej(new Error('blocked'));
        }), 4000, 'webcat idb open');
        return idbP;
    }
    async function idbGet(key) {
        const d = await idb();
        return withTimeout(new Promise((res, rej) => {
            const r = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
            r.onsuccess = () => res(r.result);
            r.onerror = () => rej(r.error);
        }), 8000, 'webcat idb get');
    }
    async function idbSet(key, val) {
        const d = await idb();
        return new Promise((res, rej) => {
            const tx = d.transaction(STORE, 'readwrite');
            tx.objectStore(STORE).put(val, key);
            tx.oncomplete = () => res();
            tx.onerror = () => rej(tx.error);
        });
    }

    function compact(p) {
        if (global.ProductSync && ProductSync.compactForWeb) return ProductSync.compactForWeb(p);
        return p;
    }

    const clean = p => (global.ProductSync && ProductSync.hideAutoImage ? ProductSync.hideAutoImage(p) : p);

    // ---------- المحرك ----------
    const state = { db: null, map: new Map(), onProducts: null, onStatus: null, unsubP: null, unsubD: null, stopped: false };

    function emit(partial) {
        if (state.stopped || !state.onProducts) return;
        try { state.onProducts(Array.from(state.map.values()), !!partial); } catch (e) { console.error(e); }
    }
    function status(s, info) { if (state.onStatus) try { state.onStatus(s, info); } catch (e) {} }

    async function readMeta(fromServer) {
        const snap = await withTimeout(
            state.db.collection('settings').doc(META_DOC).get(fromServer ? { source: 'server' } : undefined),
            20000, 'catalog meta');
        return snap.exists ? snap.data() : null;
    }

    const mapOf = items => new Map(items.map(p => [String(p.id), clean(p)]));

    async function loadChunks(meta) {
        const settings = state.db.collection('settings'), n = meta.chunks || 0;
        const part = async i => {
            const s = await settings.doc(CHUNK_PREFIX + meta.buildId + '_' + i).get();
            if (!s.exists) throw new Error('catalog chunk missing');
            return JSON.parse(s.data().data || '[]');
        };
        return withTimeout((async () => {
            // أول زيارة: أول دفعة لحالها وبتبيّن فوراً، والباقي بيكمّل وراها
            const first = n ? await part(0) : [];
            if (n > 1 && !state.map.size) { state.map = mapOf(first); emit(true); }
            const rest = await Promise.all(Array.from({ length: Math.max(0, n - 1) }, (_, i) => part(i + 1)));
            return first.concat(...rest);
        })(), 90000, 'catalog chunks');
    }

    // 🔐 الزوار ما بقى عندن قراءة مباشرة لـ products (فيها سعر الكلفة) — الكتالوج هو المصدر الوحيد.
    // بدل التحديث المباشر: كل 10 دقايق قراءة وحدة لوصف الكتالوج، وإذا انبنى جديد منحمّله.
    const POLL_MS = 10 * 60 * 1000;
    let currentBuildId = null;

    async function applyBuild(meta) {
        const items = await loadChunks(meta);
        if (state.stopped) return;
        state.map = mapOf(items);
        currentBuildId = meta.buildId;
        emit();
        idbSet('catalog', { buildId: meta.buildId, builtAtMs: meta.builtAtMs, items }).catch(() => {});
    }

    function startPolling() {
        stopListening();
        state.unsubP = setInterval(async () => {
            if (state.stopped || (global.document && document.hidden)) return;
            try {
                const meta = await readMeta(true);
                if (meta && meta.buildId && meta.buildId !== currentBuildId) {
                    await applyBuild(meta);
                    status('live');
                }
            } catch (e) { console.warn('[WebCatalog] فحص تحديث الكتالوج:', e); }
        }, POLL_MS);
    }

    function stopListening() {
        if (state.unsubP) { clearInterval(state.unsubP); state.unsubP = null; }
    }

    // ما في كتالوج مبني بعد (لازم الكاشير أو الإدارة تبنيه)
    async function fallbackFull() {
        console.warn('[WebCatalog] ما في كتالوج مبني بعد — افتح الكاشير أو اضغط "تحديث كتالوج الموقع" من الإدارة.');
        status('fallback');
        throw new Error('no web catalog yet');
    }

    const WebCatalog = {
        async start(db, { onProducts, onStatus, onError } = {}) {
            state.db = db;
            state.onProducts = onProducts;
            state.onStatus = onStatus;
            state.stopped = false;

            // 1) عرض فوري من ذاكرة الجهاز (إذا زار قبل)
            let cached = null;
            try { cached = await idbGet('catalog'); } catch (e) {}
            if (cached && Array.isArray(cached.items) && cached.items.length) {
                state.map = new Map(cached.items.map(p => [String(p.id), clean(p)]));
                currentBuildId = cached.buildId || null;
                emit();
            }

            try {
                // 2) وصف الكتالوج (قراءة وحدة)
                let meta = await readMeta(false);
                if (!meta || !meta.buildId) { await fallbackFull(); return; }

                // 3) إذا في بناء أجدد من اللي بالجهاز: منحمّل الأجزاء (~7 قراءات)
                if (!cached || cached.buildId !== meta.buildId) {
                    try { await applyBuild(meta); }
                    catch (e) {
                        // انبنى كتالوج جديد بنص التحميل — منعيد مرة وحدة
                        meta = await readMeta(true);
                        if (!meta || !meta.buildId) { await fallbackFull(); return; }
                        await applyBuild(meta);
                    }
                }
                if (state.stopped) return;
                status('live');

                // 4) فحص دوري خفيف (قراءة وحدة كل 10 دقايق) لنسخة أحدث من الكتالوج
                startPolling();
            } catch (e) {
                console.warn('[WebCatalog] فشل التحميل:', e);
                status('error', e);
                if (!state.map.size && onError) onError(e);
            }
        },

        /** إيقاف (مثلاً عند دخول الإدارة والتحويل للمزامنة الكاملة) */
        stop() {
            state.stopped = true;
            stopListening();
        },

        getAll() { return Array.from(state.map.values()); },
        get size() { return state.map.size; }
    };

    global.WebCatalog = WebCatalog;
})(window);
