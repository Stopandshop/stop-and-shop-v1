/*
 * auth-gate.js — تسجيل دخول الموظفين عبر Firebase Authentication (مجاني)
 *
 * قواعد Firestore تسمح بالتعديل والقراءة الحساسة فقط لحساب المتجر المسجّل.
 * تسجيل الدخول مرة واحدة على كل جهاز، ويبقى محفوظاً (حتى بدون إنترنت).
 *
 * الاستعمال:
 *   AuthGate.require({ title: 'الكاشير' }).then(user => { ...تشغيل الصفحة... });
 *   AuthGate.isSignedIn()   → هل الجهاز مسجّل؟
 *   AuthGate.signOut()      → تسجيل خروج الجهاز
 *
 * يتطلب تحميل firebase-auth (أو firebase-auth-compat) وتهيئة firebase.initializeApp قبل الاستدعاء.
 */
(function (global) {
    'use strict';

    let readyPromise = null;
    let overlay = null;

    // اسم المستخدم بيتحوّل داخلياً لإيميل وهمي (Firebase بيطلب صيغة إيميل): admin → admin@stopshop.local
    const USER_DOMAIN = 'stopshop.local';
    function usernameToEmail(u) {
        u = String(u || '').trim().toLowerCase();
        if (u.includes('@')) return u;          // إذا كتب إيميل كامل منقبله متل ما هو
        return u.replace(/\s+/g, '') + '@' + USER_DOMAIN;
    }

    const ERRORS = {
        'auth/invalid-email': 'اسم المستخدم فيه أحرف مش مسموحة — استعمل أحرف إنكليزي وأرقام بس',
        'auth/user-not-found': 'اسم المستخدم أو كلمة السر غلط',
        'auth/wrong-password': 'اسم المستخدم أو كلمة السر غلط',
        'auth/invalid-credential': 'اسم المستخدم أو كلمة السر غلط',
        'auth/invalid-login-credentials': 'اسم المستخدم أو كلمة السر غلط',
        'auth/too-many-requests': 'محاولات كتيرة غلط — استنى شوي وجرّب',
        'auth/network-request-failed': 'ما في إنترنت — أول تسجيل دخول بدّه إنترنت',
        'auth/user-disabled': 'هالحساب موقّف',
        'auth/configuration-not-found': 'تسجيل الدخول مش مفعّل بـ Firebase: Authentication ← Sign-in method ← فعّل Email/Password',
        'auth/operation-not-allowed': 'تسجيل الدخول بالإيميل مش مفعّل بـ Firebase: Authentication ← Sign-in method ← فعّل Email/Password'
    };

    function auth() {
        if (!global.firebase || typeof firebase.auth !== 'function') {
            throw new Error('firebase-auth غير محمّل في هذه الصفحة');
        }
        return firebase.auth();
    }

    function buildOverlay(title) {
        if (overlay) return overlay;
        overlay = document.createElement('div');
        overlay.id = 'auth-gate-overlay';
        overlay.setAttribute('dir', 'rtl');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:linear-gradient(135deg,#1e293b,#0f172a);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Cairo,Tahoma,sans-serif;';
        overlay.innerHTML = `
            <form id="auth-gate-form" style="background:#fff;border-radius:18px;padding:24px;width:100%;max-width:360px;text-align:center;box-shadow:0 20px 60px rgba(0,0,0,.35);">
                <div style="font-size:2.4rem;">🔐</div>
                <h3 style="margin:8px 0 2px;color:#1e293b;">${title || 'تسجيل دخول المتجر'}</h3>
                <p style="margin:0 0 14px;color:#64748b;font-size:.85rem;">اسم المستخدم وكلمة السر — مرة وحدة على هالجهاز</p>
                <input id="auth-gate-email" type="text" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="اسم المستخدم" required
                    style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:8px;border:2px solid #e2e8f0;border-radius:12px;font-size:1rem;direction:ltr;text-align:center;font-family:inherit;">
                <input id="auth-gate-pass" type="password" autocomplete="current-password" placeholder="كلمة السر" required
                    style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:10px;border:2px solid #e2e8f0;border-radius:12px;font-size:1rem;direction:ltr;text-align:center;font-family:inherit;">
                <div id="auth-gate-error" style="color:#dc2626;font-weight:700;font-size:.85rem;min-height:1.2em;margin-bottom:8px;"></div>
                <button id="auth-gate-btn" type="submit"
                    style="width:100%;padding:12px;border:none;border-radius:12px;background:#e84855;color:#fff;font-weight:800;font-size:1rem;cursor:pointer;font-family:inherit;">دخول</button>
            </form>`;
        document.body.appendChild(overlay);

        const form = overlay.querySelector('#auth-gate-form');
        const btn = overlay.querySelector('#auth-gate-btn');
        const err = overlay.querySelector('#auth-gate-error');
        form.addEventListener('submit', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const email = usernameToEmail(overlay.querySelector('#auth-gate-email').value);
            const pass = overlay.querySelector('#auth-gate-pass').value;
            if (!email || email.startsWith('@') || !pass) return;
            btn.disabled = true;
            btn.textContent = 'جاري الدخول...';
            err.textContent = '';
            try {
                await auth().signInWithEmailAndPassword(email, pass);
                // onAuthStateChanged يكمل الباقي
            } catch (ex) {
                err.textContent = ERRORS[ex.code] || ('خطأ: ' + (ex.message || ex.code));
                btn.disabled = false;
                btn.textContent = 'دخول';
            }
        });
        // منع اختصارات الصفحة (F9، Esc...) من العمل خلف شاشة الدخول
        overlay.addEventListener('keydown', e => e.stopPropagation());
        setTimeout(() => overlay.querySelector('#auth-gate-email').focus(), 100);
        return overlay;
    }

    function hideOverlay() {
        if (overlay) { overlay.remove(); overlay = null; }
    }

    // ================= 🔑 الرموز السرية (بدل كتابتها بالكود) =================
    // محفوظة مشفّرة (SHA-256) بـ Firestore: secure/pins — ما بيقرأها إلا حساب المتجر.
    // أول مرة بيُطلب رمز من نوع معيّن: الرمز اللي بينكتب بيصير هو الرمز الدائم (بعد تأكيد).
    const PIN_CACHE_KEY = 'stopshop_pin_hashes_v1';
    let pinsCache = null;

    async function sha256Hex(text) {
        const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    function pinHash(kind, pin) { return sha256Hex('stopshop-pin:' + kind + ':' + String(pin).trim()); }
    function pinsRef() { return firebase.firestore().collection('secure').doc('pins'); }

    async function loadPins(force) {
        if (pinsCache && !force) return pinsCache;
        try {
            const snap = await Promise.race([
                pinsRef().get(),
                new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
            ]);
            pinsCache = snap.exists ? (snap.data() || {}) : {};
            try { localStorage.setItem(PIN_CACHE_KEY, JSON.stringify(pinsCache)); } catch (e) {}
        } catch (e) {
            // بلا إنترنت: منستعمل آخر نسخة محفوظة على الجهاز
            try { pinsCache = JSON.parse(localStorage.getItem(PIN_CACHE_KEY) || 'null'); } catch (e2) { pinsCache = null; }
            if (!pinsCache) throw new Error('ما قدرنا نتحقق من الرمز (بدّها إنترنت أول مرة)');
        }
        return pinsCache;
    }

    async function savePin(kind, pin) {
        const h = await pinHash(kind, pin);
        await pinsRef().set({ [kind]: h, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
        pinsCache = Object.assign({}, pinsCache || {}, { [kind]: h });
        try { localStorage.setItem(PIN_CACHE_KEY, JSON.stringify(pinsCache)); } catch (e) {}
    }

    const AuthGate = {
        /**
         * يتحقق من رمز سري من نوع kind (مثلاً 'reports'). label اسم المكان للرسائل.
         * أول مرة (ما في رمز محفوظ): بيعرض اعتماد الرمز المكتوب كرمز دائم.
         */
        async checkPin(kind, entered, label) {
            entered = String(entered == null ? '' : entered).trim();
            if (!entered) return false;
            if (!auth().currentUser) { alert('لازم تسجيل دخول حساب المتجر أولاً'); return false; }
            const h = await pinHash(kind, entered);
            // ⚡ سريع: إذا الرمز مطابق للنسخة المحفوظة عالجهاز منفتح فوراً، ومنحدّث النسخة من السيرفر بالخلفية
            let local = pinsCache;
            if (!local) { try { local = JSON.parse(localStorage.getItem(PIN_CACHE_KEY) || 'null'); } catch (e) { local = null; } }
            if (local && local[kind] && local[kind] === h) {
                pinsCache = local;
                loadPins(true).catch(() => {});
                return true;
            }
            let pins;
            try { pins = await loadPins(); } catch (e) { alert('⚠️ ' + e.message); return false; }
            if (pins[kind]) {
                if (pins[kind] === h) return true;
                // يمكن انغيّر الرمز من جهاز تاني: منعيد القراءة مرة
                try { pins = await loadPins(true); } catch (e) {}
                return pins[kind] === h;
            }
            if (!confirm(`🔑 ما في رمز سري متعيّن لـ "${label || kind}" لسا.\n\nبدك تعتمد الرمز اللي كتبته هلق كرمز دائم؟`)) return false;
            if (entered.length < 4) { alert('الرمز لازم يكون 4 أرقام/أحرف أو أكتر'); return false; }
            const again = prompt('أعد كتابة نفس الرمز للتأكيد:');
            if (String(again || '').trim() !== entered) { alert('❌ الرمزين مش متطابقين'); return false; }
            try { await savePin(kind, entered); } catch (e) { alert('❌ ما انحفظ الرمز: ' + (e.message || e)); return false; }
            alert('✅ انحفظ الرمز. من هلق بتستعمله لـ "' + (label || kind) + '"');
            return true;
        },

        /** تغيير رمز سري (بيطلب القديم إذا موجود) */
        async changePin(kind, label) {
            if (!auth().currentUser) { alert('لازم تسجيل دخول حساب المتجر أولاً'); return false; }
            let pins;
            try { pins = await loadPins(true); } catch (e) { alert('⚠️ ' + e.message); return false; }
            if (pins[kind]) {
                const old = prompt(`الرمز الحالي لـ "${label}":`);
                if (old === null) return false;
                if (pins[kind] !== await pinHash(kind, old)) { alert('❌ الرمز الحالي غلط'); return false; }
            }
            const n1 = prompt(`الرمز الجديد لـ "${label}" (4 أرقام/أحرف أو أكتر):`);
            if (n1 === null) return false;
            if (String(n1).trim().length < 4) { alert('الرمز قصير'); return false; }
            const n2 = prompt('أعد كتابة الرمز الجديد:');
            if (String(n2 || '').trim() !== String(n1).trim()) { alert('❌ الرمزين مش متطابقين'); return false; }
            try { await savePin(kind, n1); } catch (e) { alert('❌ ' + (e.message || e)); return false; }
            alert('✅ تغيّر الرمز');
            return true;
        },

        /** ينتظر تسجيل الدخول (يعرض شاشة الدخول إذا لزم) ثم يرجع المستخدم */
        require(opts = {}) {
            if (readyPromise) return readyPromise;
            readyPromise = new Promise((resolve, reject) => {
                let resolved = false;
                let unsub = null;
                unsub = auth().onAuthStateChanged(user => {
                    if (user) {
                        hideOverlay();
                        if (!resolved) { resolved = true; resolve(user); }
                    } else {
                        const show = () => {
                            const ov = buildOverlay(opts.title);
                            if (opts.cancelable && !ov.querySelector('#auth-gate-cancel')) {
                                const c = document.createElement('button');
                                c.type = 'button';
                                c.id = 'auth-gate-cancel';
                                c.textContent = 'إلغاء';
                                c.style.cssText = 'width:100%;margin-top:8px;padding:10px;border:2px solid #e2e8f0;border-radius:12px;background:#fff;color:#475569;font-weight:700;cursor:pointer;font-family:inherit;';
                                c.onclick = () => {
                                    if (resolved) return;
                                    resolved = true;
                                    if (unsub) unsub();
                                    hideOverlay();
                                    readyPromise = null; // يقدر يرجع يجرّب بعدين
                                    reject(new Error('cancelled'));
                                };
                                ov.querySelector('#auth-gate-form').appendChild(c);
                            }
                        };
                        if (document.body) show(); else document.addEventListener('DOMContentLoaded', show);
                    }
                });
            });
            return readyPromise;
        },

        /** مثل require لكن لا يعرض شاشة دخول: يرجع المستخدم إذا كان مسجّلاً مسبقاً على الجهاز، وإلا null */
        current() {
            return new Promise(resolve => {
                try {
                    const unsub = auth().onAuthStateChanged(u => { unsub(); resolve(u || null); });
                } catch (e) { resolve(null); }
            });
        },

        isSignedIn() {
            try { return !!auth().currentUser; } catch (e) { return false; }
        },

        get user() {
            try { return auth().currentUser; } catch (e) { return null; }
        },

        async signOut() {
            if (!confirm('تسجيل خروج هالجهاز من حساب المتجر؟ رح يطلب الإيميل وكلمة السر مرة تانية.')) return;
            await auth().signOut();
            location.reload();
        }
    };

    global.AuthGate = AuthGate;
})(window);
