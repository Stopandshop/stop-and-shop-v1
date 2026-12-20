// ============================================================
// Stop & Shop — 🔔 الإشعارات (حتى لو التطبيق مسكّر)
// بيشتغل مع push-worker.js (Cloudflare Worker مجاني) — ما في أي كلفة على Firebase
// ============================================================
(function () {
    const LS_URL = 'stopshop_push_url';
    const LS_ADMIN = 'stopshop_push_admin';
    const LS_ROLE = 'stopshop_push_role';
    const LS_ASKED = 'stopshop_push_asked_at';

    function baseUrl() {
        return String(localStorage.getItem(LS_URL) || window.STOPSHOP_PUSH_URL || '').trim().replace(/\/+$/, '');
    }
    function unb64u(str) {
        str = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
        while (str.length % 4) str += '=';
        const bin = atob(str);
        const out = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
        return out;
    }
    async function post(path, body, opts) {
        const u = baseUrl();
        if (!u) throw new Error('رابط سيرفر الإشعارات مش محطوط');
        const res = await fetch(u + path, Object.assign({
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body || {})
        }, opts || {}));
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
        return data;
    }

    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isStandalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;

    function supported() {
        return location.protocol === 'https:' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    }
    function whyNot() {
        if (location.protocol !== 'https:') return 'الإشعارات بتشتغل بس من الموقع (https)، مش من ملف عالكمبيوتر';
        if (isIOS && !isStandalone()) return 'عالآيفون: لازم تحمّل التطبيق أوّل (زر المشاركة ⬆️ ← Add to Home Screen) وتفتحو من الأيقونة';
        if (!('PushManager' in window)) return 'هالمتصفح ما بيدعم الإشعارات';
        if (!baseUrl()) return 'سيرفر الإشعارات مش مركّب بعد';
        return '';
    }

    async function currentSub() {
        if (!supported()) return null;
        const reg = await navigator.serviceWorker.ready;
        return reg.pushManager.getSubscription();
    }

    async function subscribe(role, adminKey) {
        const why = whyNot();
        if (why) throw new Error(why);
        const perm = await Notification.requestPermission();
        if (perm !== 'granted') throw new Error('ما سمحت بالإشعارات — فيك تسمح من إعدادات الموقع بالمتصفح');
        const reg = await navigator.serviceWorker.ready;
        const keyRes = await fetch(baseUrl() + '/key').then(r => r.json());
        if (!keyRes.publicKey) throw new Error('السيرفر ما ردّ بالمفتاح');
        let sub = await reg.pushManager.getSubscription();
        // إذا الاشتراك القديم معمول بمفتاح تاني، منعيدو
        if (sub && sub.options && sub.options.applicationServerKey) {
            const old = new Uint8Array(sub.options.applicationServerKey);
            const now = unb64u(keyRes.publicKey);
            if (old.length !== now.length || old.some((b, i) => b !== now[i])) { await sub.unsubscribe(); sub = null; }
        }
        if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(keyRes.publicKey) });
        await post('/subscribe', { subscription: sub.toJSON(), role, key: adminKey || '' });
        localStorage.setItem(LS_ROLE, role);
        return true;
    }

    async function unsubscribe() {
        const sub = await currentSub();
        if (!sub) return;
        try { await post('/unsubscribe', { endpoint: sub.endpoint }); } catch (e) {}
        await sub.unsubscribe();
        localStorage.removeItem(LS_ROLE);
    }

    // للزبون: بعد ما يبعت طلب، منخبّر صاحب المحل (رسالة ثابتة، ما فيها مفتاح)
    function notifyOrder(o) {
        if (!baseUrl()) return;
        try {
            post('/order', {
                orderId: o.orderId, total: o.total, phone: o.phone, count: o.count
            }, { keepalive: true }).catch(() => {});
        } catch (e) {}
    }

    // للإدارة: إشعار لكل الزبائن (20 بكل دفعة لحد ما يخلصوا)
    async function broadcast(msg, onProgress) {
        const key = adminKey();
        if (!key) throw new Error('كلمة سر الإشعارات مش محطوطة');
        let cursor = null, sent = 0, removed = 0, failed = 0, rounds = 0;
        do {
            const r = await post('/broadcast', Object.assign({}, msg, { key, cursor }));
            if (r.skipped) return { sent: 0, skipped: true };
            sent += r.sent || 0; removed += r.removed || 0; failed += r.failed || 0;
            cursor = r.cursor;
            if (onProgress) onProgress(sent);
            if (++rounds > 900) break;
        } while (cursor);
        return { sent, removed, failed };
    }

    // 🛵 الزبون: ربط هالتلفون بطلبو حتى يوصلو "طلبك بالطريق" وغيرها
    async function bindTracking(trackId, ask) {
        if (!baseUrl() || !trackId || whyNot()) return false;
        if (Notification.permission !== 'granted') {
            if (!ask) return false;
            const perm = await Notification.requestPermission();
            if (perm !== 'granted') return false;
        }
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            const keyRes = await fetch(baseUrl() + '/key').then(r => r.json());
            sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(keyRes.publicKey) });
        }
        await post('/track-sub', { trackId, subscription: sub.toJSON() });
        try { localStorage.setItem('stopshop_track_bound_' + trackId, '1'); } catch (e) {}
        return true;
    }
    function isTrackingBound(trackId) { return localStorage.getItem('stopshop_track_bound_' + trackId) === '1'; }

    // 🛵 الإدارة: إشعار لزبون طلب معيّن
    async function trackNotify(trackId, title, body) {
        const key = adminKey();
        if (!key || !baseUrl()) return null;
        return post('/track-notify', { key, trackId, title, body });
    }

    async function stats() {
        const u = baseUrl();
        const res = await fetch(u + '/stats?key=' + encodeURIComponent(adminKey()));
        return res.json();
    }

    function adminKey() { return localStorage.getItem(LS_ADMIN) || ''; }
    function setConfig(url, key) {
        if (url != null) { url = String(url).trim(); url ? localStorage.setItem(LS_URL, url) : localStorage.removeItem(LS_URL); }
        if (key != null) { key = String(key).trim(); key ? localStorage.setItem(LS_ADMIN, key) : localStorage.removeItem(LS_ADMIN); }
    }

    // ---------- شريط صغير للزبون: "بدك نخبرك بالعروض؟" ----------
    function maybeAskCustomer() {
        if (whyNot() || Notification.permission !== 'default') return;
        if (localStorage.getItem(LS_ROLE)) return;
        const last = Number(localStorage.getItem(LS_ASKED)) || 0;
        if (Date.now() - last < 7 * 86400000) return;
        const bar = document.createElement('div');
        bar.id = 'push-ask-bar';
        bar.dir = 'rtl';
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;z-index:99999;background:#111;color:#fff;border-radius:16px;padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:Tajawal,Cairo,sans-serif;max-width:520px;margin:auto;';
        bar.innerHTML = `
            <img src="icon-192.png" alt="" style="width:44px;height:44px;border-radius:10px;background:#fff;">
            <div style="flex:1;font-size:.92rem;line-height:1.4;"><b>🔔 بدك نخبّرك؟</b><br>بالأصناف الجديدة وكل ما يتغيّر سعر</div>
            <button type="button" id="push-ask-yes" style="background:#e74c3c;color:#fff;border:0;border-radius:10px;padding:9px 14px;font-weight:bold;font-family:inherit;cursor:pointer;">إيه</button>
            <button type="button" id="push-ask-no" style="background:transparent;color:#aaa;border:0;font-family:inherit;cursor:pointer;">لاحقاً</button>`;
        document.body.appendChild(bar);
        const close = () => { localStorage.setItem(LS_ASKED, String(Date.now())); bar.remove(); };
        bar.querySelector('#push-ask-no').onclick = close;
        bar.querySelector('#push-ask-yes').onclick = async () => {
            close();
            try { await subscribe('customer'); alert('✅ تمام! رح يوصلك إشعار بكل جديد من Stop & Shop'); }
            catch (e) { alert('⚠️ ' + (e.message || e)); }
        };
    }

    window.PushClient = {
        supported, whyNot, subscribe, unsubscribe, currentSub, notifyOrder, broadcast, stats,
        bindTracking, isTrackingBound, trackNotify,
        baseUrl, adminKey, setConfig, maybeAskCustomer, role: () => localStorage.getItem(LS_ROLE) || ''
    };
})();
