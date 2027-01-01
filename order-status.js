// ============================================================
// Stop & Shop — 🛵 حالة التوصيل (متل Toters)
// الإدارة بتغيّر حالة الطلب ← الزبون بيشوفها بصفحة track.html وبيوصلو إشعار
//   order_tracking/{orderDocId}  ← نسخة صغيرة عامة (بلا رقم تلفون ولا عنوان) الزبون بيقرأها
//   orders/{orderDocId}.delivery ← نفس الحالة جوّا الطلب (للإدارة)
// ============================================================
(function () {
    const STEPS = {
        accepted:  { icon: '✅', label: 'استلمنا طلبك', btn: '✅ قبول الطلب', color: '#16a34a' },
        preparing: { icon: '🧺', label: 'عم نجهّز طلبك', btn: '🧺 عم نجهّز', color: '#d97706' },
        out:       { icon: '🛵', label: 'طلبك بالطريق', btn: '🛵 طلع عالتوصيل', color: '#2563eb' },
        delivered: { icon: '🏠', label: 'وصل الطلب', btn: '🏠 وصل', color: '#0f766e' },
        cancelled: { icon: '❌', label: 'انلغى الطلب', btn: '❌ إلغاء', color: '#dc2626' }
    };
    const ORDER = ['accepted', 'preparing', 'out', 'delivered'];
    const fmtTime = ms => new Date(ms).toLocaleTimeString('ar-LB', { hour: 'numeric', minute: '2-digit' });

    function pushText(status, etaAt, note) {
        const eta = etaAt ? ` — بيوصلك تقريباً الساعة ${fmtTime(etaAt)}` : '';
        switch (status) {
            case 'accepted': return ['✅ استلمنا طلبك!', 'عم نجهّزلك ياه' + eta];
            case 'preparing': return ['🧺 عم نجهّز طلبك', 'شوي وبيطلع عالتوصيل' + eta];
            case 'out': return ['🛵 طلبك بالطريق!', 'السائق طلع لعندك' + eta + ' · تابعو عالخريطة'];
            case 'delivered': return ['🏠 وصل طلبك', 'صحتين! شكراً لأنك اخترت Stop & Shop ❤️'];
            case 'cancelled': return ['❌ انلغى طلبك', note ? 'السبب: ' + note : 'تواصل معنا للتفاصيل'];
        }
        return ['Stop & Shop', ''];
    }

    // 📶 النت بيقطع لحظة ("Connection failed"): منعيد لحالنا. كل خطوة هون آمنة إذا انعادت (الخصم مرة وحدة)
    const isNetError = e => /unavailable|deadline|connection|offline|network|timeout|failed to fetch/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || e));
    const isQuota = e => /quota|exhausted|429/i.test(String((e && e.code) || '') + ' ' + String((e && e.message) || e));
    async function withRetry(run) {
        for (let i = 0; ; i++) {
            let timer;
            try {
                return await Promise.race([run(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('timeout')), 8000); })]);
            } catch (e) {
                if (!isNetError(e) || i >= 3 || e.message === 'timeout') throw e; // ما ردّ: بيروح عالطابور بدل ما ينطر الموظف
                await new Promise(r => setTimeout(r, 1000 * (i + 1)));
            } finally { clearTimeout(timer); }
        }
    }
    function errorText(e) {
        if (isNetError(e)) return 'النت ضعيف أو مقطوع. تأكد من النت واكبس مرة تانية (المخزون ما بينخصم مرتين).';
        if (isQuota(e)) return 'خلصت حصة Firebase المجانية لليوم. بترجع الساعة 10 الصبح.';
        return (e && e.message) || String(e);
    }
    function busyBar(text) {
        document.getElementById('order-busy-bar')?.remove();
        if (!text) return;
        const bar = document.createElement('div');
        bar.id = 'order-busy-bar';
        bar.dir = 'rtl';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483000;background:#1e293b;color:#fff;border-radius:999px;padding:10px 20px;font-family:Tajawal,Cairo,sans-serif;font-weight:bold;box-shadow:0 8px 24px rgba(0,0,0,.35);';
        bar.textContent = text;
        document.body.appendChild(bar);
    }

    // ============================================================
    // 📦 قبول الطلب = خصم المخزون + النقاط (مرة وحدة بس، من أي جهاز). والإلغاء بيرجّعهن
    // المجموع الحقيقي بينحسب من أسعار المحل، مش من اللي بعتو متصفح الزبون
    // ============================================================
    const pointsOf = d => d ? Math.max(0, Number(d.totalPoints !== undefined ? d.totalPoints : d.points) || 0) : 0;
    function orderQty(o) {
        const qty = new Map();
        (Array.isArray(o.items) ? o.items : []).forEach(it => {
            if (!it) return;
            const id = String(it.id || it.barcode || '').trim();
            const q = Math.min(999, Math.max(0, parseInt(it.quantity != null ? it.quantity : it.qty, 10) || 0));
            if (id && q && !id.includes('/')) qty.set(id, (qty.get(id) || 0) + q);
        });
        return qty;
    }
    const writePoints = (tx, userRef, pubRef, phone, balance, extra) => {
        const at = firebase.firestore.FieldValue.serverTimestamp();
        tx.set(userRef, Object.assign({ phone, points: balance, totalPoints: balance }, extra), { merge: true });
        tx.set(pubRef, { points: balance, updatedAt: at });
    };

    async function settleOrder(docId) {
        const db = firebase.firestore(), now = () => firebase.firestore.FieldValue.serverTimestamp();
        const orderRef = db.collection('orders').doc(docId);
        let mine = null; // نتيجة محاولة سابقة: يمكن وصلت والجواب ضاع
        return withRetry(() => db.runTransaction(async tx => {
            const snap = await tx.get(orderRef);
            if (!snap.exists) throw new Error('الطلب مش موجود');
            const o = snap.data() || {};
            const st = (o.delivery && o.delivery.status) || '';
            if (o.status === 'confirmed') return mine || { already: true, st };
            if (o.status === 'cancelled' || (o.delivery && o.delivery.status === 'cancelled')) throw new Error('هالطلب ملغى');

            const qty = orderQty(o), ids = [...qty.keys()];
            const refs = ids.map(id => db.collection('products').doc(id));
            const snaps = await Promise.all(refs.map(r => tx.get(r)));
            const phone = String(o.customerPhone == null ? '' : o.customerPhone).replace(/[\s\-().]/g, '');
            const phoneOk = /^\+?[0-9]{6,15}$/.test(phone);
            const userRef = phoneOk ? db.collection('users').doc(phone) : null;
            const userSnap = userRef ? await tx.get(userRef) : null;

            // كل القراءات قبل الكتابات
            let realTotal = 0;
            const missing = [], shortages = [], stockTaken = [];
            snaps.forEach((ps, i) => {
                const q = qty.get(ids[i]);
                if (!ps.exists) { missing.push(ids[i]); return; }
                const p = ps.data() || {};
                realTotal += (parseFloat(p.price) || 0) * q;
                const cur = Math.max(0, Number(p.stock) || 0);
                const uncounted = !!(window.ProductSync && ProductSync.isUncountedSinceReset &&
                    ProductSync.isUncountedSinceReset({ lastCountedAt: p.lastCountedAt }));
                if (q > cur && !uncounted) shortages.push({ id: ids[i], name: String(p.name || ''), qty: q, available: cur });
                const next = Math.max(0, cur - q);
                stockTaken.push({ id: ids[i], qty: cur - next, sold: q });
                tx.update(refs[i], {
                    stock: next,
                    isOutOfStock: next <= 0 && !uncounted,
                    soldCount: (Number(p.soldCount) || 0) + q,
                    ...ProductSync.stamp()
                });
            });
            realTotal = Math.round(realTotal * 100) / 100;
            const points = userRef ? Math.floor(realTotal / 5) : 0;
            if (points > 0) writePoints(tx, userRef, db.collection('loyalty_public').doc(phone), phone,
                pointsOf(userSnap.exists ? userSnap.data() : null) + points, { lastOrder: now() });

            tx.update(orderRef, {
                status: 'confirmed',
                confirmedAt: now(),
                verifiedTotal: realTotal,
                pointsCredited: points,
                missingProducts: missing,
                stockShortages: shortages,
                stockTaken
            });
            return mine = { claimed: Number(o.total) || 0, realTotal, points, missing, shortages, phoneOk, st };
        }));
    }

    // إلغاء طلب انخصم: البضاعة بترجع عالرف بالمخزون، والنقاط بتنشال
    async function unsettleOrder(docId) {
        const db = firebase.firestore();
        const orderRef = db.collection('orders').doc(docId);
        return withRetry(() => db.runTransaction(async tx => {
            const snap = await tx.get(orderRef);
            const o = snap.exists ? snap.data() || {} : {};
            if (o.status !== 'confirmed') return false;
            let taken = Array.isArray(o.stockTaken) ? o.stockTaken : null;
            if (!taken) { // طلب تأكد قبل هالتعديل
                const short = new Map((o.stockShortages || []).map(s => [s.id, Number(s.available) || 0]));
                taken = [...orderQty(o)].map(([id, q]) => ({ id, qty: short.has(id) ? Math.min(q, short.get(id)) : q, sold: q }));
            }
            const refs = taken.map(t => db.collection('products').doc(t.id));
            const snaps = await Promise.all(refs.map(r => tx.get(r)));
            const phone = String(o.customerPhone == null ? '' : o.customerPhone).replace(/[\s\-().]/g, '');
            const points = Number(o.pointsCredited) || 0;
            const userRef = points > 0 && phone ? db.collection('users').doc(phone) : null;
            const userSnap = userRef ? await tx.get(userRef) : null;

            snaps.forEach((ps, i) => {
                if (!ps.exists) return;
                const p = ps.data() || {}, cur = Math.max(0, Number(p.stock) || 0), next = cur + (Number(taken[i].qty) || 0);
                tx.update(refs[i], Object.assign({
                    stock: next,
                    soldCount: Math.max(0, (Number(p.soldCount) || 0) - (Number(taken[i].sold) || 0)),
                    ...ProductSync.stamp()
                }, cur <= 0 && next > 0 ? { isOutOfStock: false } : {}));
            });
            if (userRef && userSnap.exists) writePoints(tx, userRef, db.collection('loyalty_public').doc(phone), phone,
                Math.max(0, pointsOf(userSnap.data()) - points), {});
            tx.update(orderRef, { status: 'cancelled', stockReturned: true, pointsCredited: 0 });
            return true;
        }));
    }

    function settleNotes(r) {
        const n = [];
        if (Math.abs(r.claimed - r.realTotal) > 0.01) n.push(`⚠️ المجموع اللي وصل من الزبون $${r.claimed.toFixed(2)}، بس بأسعار المحل $${r.realTotal.toFixed(2)}. اعتمد سعر المحل.`);
        if (!r.phoneOk) n.push('⚠️ رقم الهاتف غير صالح، ما انضافت نقاط.');
        if (r.missing.length) n.push(`❓ منتجات مش موجودة بالمحل: ${r.missing.length}`);
        if (r.shortages.length) n.push('📦 نقص بالمخزون: ' + r.shortages.map(s => `${s.name} (طلب ${s.qty}، موجود ${s.available})`).join('، '));
        return n;
    }

    // ============================================================
    // 📥 الحصة خلصت أو النت مقطوع: القبول بينحفظ عالجهاز وبيترفع لحالو بالترتيب. الموظف ما بينطر
    // ============================================================
    const Q_KEY = 'stopshop_order_actions_v1';
    let waitUntil = 0, flushing = false, lastList = null;
    const readQ = () => { try { return JSON.parse(localStorage.getItem(Q_KEY)) || []; } catch (e) { return []; } };
    const writeQ = list => localStorage.setItem(Q_KEY, JSON.stringify(list));
    const canWait = e => isNetError(e) || isQuota(e);
    const holdOff = e => { waitUntil = Date.now() + (isNetError(e) ? 30000 : 5 * 60000); };
    function enqueue(act) {
        writeQ([...readQ(), { uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), ...act }]);
        queueChanged();
    }
    function queueChanged() {
        if (lastList && lastList.box.isConnected) renderActiveList(lastList.box, lastList.orders, lastList.opts);
        if (typeof window.onOrderQueueChanged === 'function') window.onOrderQueueChanged();
    }
    // الطلب متل ما صار عنا، حتى لو السحابة لسا ما عرفت
    function overlay(list) {
        const q = readQ();
        if (!q.length) return list || [];
        return (list || []).map(o => {
            const acts = q.filter(a => a.docId === o.docId);
            if (!acts.length) return o;
            const r = { ...o, delivery: { ...o.delivery, times: { ...(o.delivery && o.delivery.times) } }, waitingUpload: true };
            acts.forEach(a => {
                r.status = a.status === 'cancelled' ? 'cancelled' : 'confirmed';
                if (a.status === 'settle') return;
                r.delivery.status = a.status; r.delivery.etaAt = a.etaAt; r.delivery.times[a.status] = a.at;
            });
            return r;
        });
    }
    const overlayOne = (docId, o) => overlay([{ ...o, docId }])[0];
    // تنبيه الأسعار من نسخة الجهاز، لأن السحابة ما بتردّ
    function localNotes(order) {
        const all = typeof products !== 'undefined' && Array.isArray(products) ? products : [];
        if (!all.length) return [];
        const r = { claimed: Number(order.total || order.totalPrice) || 0, realTotal: 0, missing: [], shortages: [], phoneOk: true };
        const byId = new Map(all.map(p => [String(p.id), p]));
        orderQty(order).forEach((q, id) => {
            const p = byId.get(id);
            if (!p) { r.missing.push(id); return; }
            r.realTotal += (parseFloat(p.price) || 0) * q;
            const cur = Math.max(0, Number(p.stock) || 0);
            if (q > cur && !(window.ProductSync && ProductSync.isUncountedSinceReset && ProductSync.isUncountedSinceReset(p))) r.shortages.push({ name: p.name || '', qty: q, available: cur });
        });
        if (r.missing.length) r.realTotal = r.claimed;
        return settleNotes(r);
    }
    function savedHere(text) {
        document.getElementById('order-saved-bar')?.remove();
        const bar = document.createElement('div');
        bar.id = 'order-saved-bar';
        bar.dir = 'rtl';
        bar.setAttribute('role', 'status');
        bar.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:2147483000;max-width:92vw;background:#166534;color:#fff;border-radius:14px;padding:12px 20px;font-family:Tajawal,Cairo,sans-serif;font-weight:bold;box-shadow:0 8px 24px rgba(0,0,0,.35);';
        bar.textContent = text;
        document.body.appendChild(bar);
        setTimeout(() => bar.remove(), 7000);
    }
    async function sendQueued(a) {
        if (a.status === 'cancelled') await unsettleOrder(a.docId);
        else {
            const done = await settleOrder(a.docId);
            // جهاز تاني سبقنا بالحالة: ما منرجّعها لورا
            if (a.status === 'settle' || ORDER.indexOf(done.st) >= ORDER.indexOf(a.status)) return;
        }
        await saveDelivery(a);
    }
    async function flushQueue() {
        if (flushing || !navigator.onLine || Date.now() < waitUntil || !readQ().length) return;
        flushing = true;
        const run = async () => {
            for (let a = readQ()[0]; a; a = readQ()[0]) {
                try { await sendQueued(a); } catch (e) {
                    console.warn('order queue', e);
                    if (!/مش موجود|ملغى/.test((e && e.message) || '')) { holdOff(e); return; } // بينضل محفوظ
                    alert(`⚠️ الطلب ${a.order.orderId || ''}: ${e.message}. ما انخصم شي من المخزون.`);
                }
                writeQ(readQ().filter(x => x.uid !== a.uid));
                queueChanged();
            }
        };
        try { if (navigator.locks) await navigator.locks.request('stopshop-order-actions', { ifAvailable: true }, l => l && run()); else await run(); }
        finally { flushing = false; }
    }
    setInterval(flushQueue, 60000);
    setTimeout(flushQueue, 12000);
    window.addEventListener('online', () => { waitUntil = 0; setTimeout(flushQueue, 2000); });

    function saveDelivery(a) {
        const db = firebase.firestore(), o = a.order || {};
        return withRetry(() => {
            const batch = db.batch();
            const upd = { 'delivery.status': a.status, ['delivery.times.' + a.status]: a.at, 'delivery.etaAt': a.etaAt };
            if (a.note) upd['delivery.note'] = a.note;
            batch.update(db.collection('orders').doc(a.docId), upd);
            batch.set(db.collection('order_tracking').doc(a.docId), {
                orderId: String(o.orderId || '').slice(0, 20), status: a.status, times: { [a.status]: a.at }, etaAt: a.etaAt, note: a.note || '',
                total: o.total, count: o.count, pieces: o.pieces, createdAt: o.createdAt,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            }, { merge: true });
            return batch.commit();
        });
    }
    // خصم المخزون لحالو (طلب انقبل قبل، أو زر التأكيد بالإدارة)
    async function settleSafe(docId, order) {
        if (!readQ().some(a => a.docId === docId) && navigator.onLine && Date.now() >= waitUntil) {
            try { return await settleOrder(docId); } catch (e) { if (!canWait(e)) throw e; holdOff(e); }
        }
        enqueue({ docId, status: 'settle', etaAt: null, note: '', at: Date.now(), order: { orderId: (order && order.orderId) || '' } });
        return { queued: true };
    }

    // تغيير الحالة: كتابتين بس (الطلب + نسخة التتبّع)
    async function setDeliveryStatus(docId, order, status) {
        if (!STEPS[status]) return false;
        order = order || {};
        const cur = order.delivery || {};
        let etaAt = cur.etaAt || null;
        let note = '';
        const nice = typeof window.askDelivery === 'function';
        if (nice) {
            const a = await window.askDelivery(status, order);
            if (!a) return false;
            if (status === 'accepted' || status === 'out') etaAt = Date.now() + Math.max(2, Math.min(600, Number(a.minutes) || 30)) * 60000;
            else etaAt = null;
            if (status === 'preparing') etaAt = cur.etaAt || null;
            note = String(a.note || '').slice(0, 120);
        } else if (status === 'accepted') {
            const m = prompt('⏱️ قديش دقيقة لحتى يوصل الطلب للزبون؟', '30');
            if (m === null) return false;
            const n = Math.max(5, Math.min(600, parseInt(m, 10) || 30));
            etaAt = Date.now() + n * 60000;
        } else if (status === 'out') {
            const m = prompt('🛵 قديش دقيقة الطريق لعند الزبون؟', '15');
            if (m === null) return false;
            const n = Math.max(2, Math.min(300, parseInt(m, 10) || 15));
            etaAt = Date.now() + n * 60000;
        } else if (status === 'cancelled') {
            const r = prompt('سبب الإلغاء (بيشوفو الزبون، فيك تتركو فاضي):', '');
            if (r === null) return false;
            note = String(r).slice(0, 120);
            etaAt = null;
        } else if (status === 'delivered') {
            etaAt = null;
        }
        const now = Date.now();
        const items = Array.isArray(order.items) ? order.items : [];
        const act = { docId, status, etaAt, note, at: now, order: {
            orderId: String(order.orderId || ''), total: Number(order.total || order.totalPrice) || 0, count: items.length,
            pieces: items.reduce((s, it) => s + (Number(it.quantity != null ? it.quantity : it.qty) || 1), 0),
            createdAt: order.timestamp && order.timestamp.toMillis ? order.timestamp.toMillis() : (cur.createdAt || now)
        } };
        let later = readQ().some(a => a.docId === docId) || !navigator.onLine || Date.now() < waitUntil;
        if (!later) {
            busyBar('⏳ عم نحفظ...');
            try {
                // المخزون أول شي: إذا ما زبط، الحالة ما بتتغيّر والموظف بيعرف
                if (status === 'cancelled') await unsettleOrder(docId);
                else if (order.status !== 'confirmed') {
                    const done = await settleOrder(docId);
                    const notes = done.already ? [] : settleNotes(done);
                    if (notes.length) alert('✅ انخصم المخزون.\n' + notes.join('\n'));
                }
                await saveDelivery(act);
            } catch (e) {
                if (!canWait(e)) throw e;
                holdOff(e);
                later = true;
            }
            busyBar('');
        }
        if (later) {
            const notes = status === 'cancelled' || order.status === 'confirmed' ? [] : localNotes(order);
            enqueue(act);
            savedHere('✅ انحفظ عالجهاز: ' + STEPS[status].label + '. بيترفع لحالو بس يرجع الاتصال مع Firebase.');
            if (notes.length) alert('✅ انحفظ الطلب.\n' + notes.join('\n'));
        }
        // إشعار للزبون (إذا سمح بالإشعارات)
        try {
            if (window.PushClient && PushClient.adminKey()) {
                const [t, b] = pushText(status, etaAt, note);
                PushClient.trackNotify(docId, t, b).catch(() => {});
            }
        } catch (e) {}
        if (status === 'out' && !nice) { // الكاشير ثابت بالمحل: الموقع المباشر من تلفون السائق
            if (confirm('📍 بدك تشارك موقعك المباشر مع الزبون؟\n(خلّي الصفحة مفتوحة عالتلفون وانت عم توصّل)')) startDriverShare(docId);
        }
        if (status === 'delivered' || status === 'cancelled') stopDriverShare();
        return true;
    }

    // 📍 مشاركة موقع السائق (كتابة وحدة كل 20 ثانية بالكتير، وبس إذا تحرّك 25 متر)
    let watchId = null, shareDoc = null, lastSent = 0, lastPos = null, pendingPos = null, sendTimer = null;
    function distM(a, b) {
        const R = 6371000, toR = x => x * Math.PI / 180;
        const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
        const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(h));
    }
    function sendPos(p) {
        lastSent = Date.now();
        lastPos = p;
        firebase.firestore().collection('order_tracking').doc(shareDoc).set({
            driver: { lat: p.lat, lng: p.lng, acc: p.acc, at: Date.now() }
        }, { merge: true }).catch(e => console.warn('driver loc', e));
    }
    function startDriverShare(docId) {
        if (!('geolocation' in navigator)) { alert('هالجهاز ما بيدعم تحديد الموقع'); return; }
        stopDriverShare();
        shareDoc = docId;
        watchId = navigator.geolocation.watchPosition(pos => {
            const p = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), acc: Math.round(pos.coords.accuracy || 0) };
            if (lastPos && distM(lastPos, p) < 25) return;
            const wait = 20000 - (Date.now() - lastSent);
            if (wait <= 0) { sendPos(p); return; }
            pendingPos = p;
            if (!sendTimer) sendTimer = setTimeout(() => { sendTimer = null; if (pendingPos) { sendPos(pendingPos); pendingPos = null; } }, wait);
        }, err => {
            alert('⚠️ ما قدرت آخد موقعك: ' + (err.message || err.code) + '\nاسمح بالموقع من إعدادات المتصفح.');
            stopDriverShare();
        }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 });
        showShareBar();
    }
    function stopDriverShare() {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        watchId = null; shareDoc = null; lastPos = null; pendingPos = null;
        clearTimeout(sendTimer); sendTimer = null;
        const bar = document.getElementById('driver-share-bar');
        if (bar) bar.remove();
    }
    function showShareBar() {
        let bar = document.getElementById('driver-share-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'driver-share-bar';
            bar.dir = 'rtl';
            bar.style.cssText = 'position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:100001;background:#2563eb;color:#fff;border-radius:999px;padding:8px 14px;font-family:Tajawal,sans-serif;font-weight:bold;box-shadow:0 8px 24px rgba(0,0,0,.3);display:flex;gap:10px;align-items:center;';
            document.body.appendChild(bar);
        }
        bar.innerHTML = `<span>📍 عم تشارك موقعك مع الزبون</span>
            <button type="button" style="background:#fff;color:#2563eb;border:0;border-radius:999px;padding:4px 10px;font-weight:bold;cursor:pointer;font-family:inherit;">وقّف</button>`;
        bar.querySelector('button').onclick = stopDriverShare;
    }

    // أزرار الحالة جوّا نافذة تفاصيل الطلب
    function deliveryControlsHtml(docId, order) {
        const d = (order && order.delivery) || {};
        const st = d.status || '';
        const times = d.times || {};
        const idx = ORDER.indexOf(st);
        const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        const steps = ORDER.map((k, i) => {
            const done = idx >= i;
            return `<div style="flex:1;text-align:center;min-width:60px;">
                <div style="width:34px;height:34px;margin:auto;border-radius:50%;display:grid;place-items:center;font-size:1rem;background:${done ? STEPS[k].color : '#e5e7eb'};color:#fff;">${STEPS[k].icon}</div>
                <div style="font-size:.72rem;margin-top:3px;color:${done ? '#111' : '#9ca3af'};font-weight:bold;">${STEPS[k].label}</div>
                <div style="font-size:.68rem;color:#6b7280;">${times[k] ? fmtTime(times[k]) : ''}</div>
            </div>`;
        }).join('');
        const next = st === 'cancelled' || st === 'delivered' ? [] : ORDER.slice(idx + 1);
        const btn = k => `<button type="button" onclick="OrderStatus.set(${esc(JSON.stringify(docId))}, '${k}')" style="background:${STEPS[k].color};color:#fff;border:0;border-radius:10px;padding:10px;cursor:pointer;font-family:inherit;font-weight:bold;flex:1;min-width:120px;">${STEPS[k].btn}</button>`;
        return `<div style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin:10px 0;">
            <div style="font-weight:bold;margin-bottom:8px;">🛵 حالة التوصيل ${st === 'cancelled' ? '<span style="color:#dc2626;">— ملغى</span>' : ''}
                ${d.etaAt && (st === 'accepted' || st === 'preparing' || st === 'out') ? `<span style="color:#2563eb;font-size:.85rem;"> · بيوصل تقريباً ${fmtTime(d.etaAt)}</span>` : ''}</div>
            <div style="display:flex;gap:4px;margin-bottom:10px;">${steps}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${next.length ? btn(next[0]) : ''}
                ${next.length > 1 ? next.slice(1).map(btn).join('') : ''}
                ${st === 'out' ? `<button type="button" onclick="OrderStatus.shareLocation(${esc(JSON.stringify(docId))})" style="background:#0ea5e9;color:#fff;border:0;border-radius:10px;padding:10px;cursor:pointer;font-family:inherit;font-weight:bold;flex:1;min-width:120px;">📍 شارك موقعي</button>` : ''}
                ${st && st !== 'cancelled' && st !== 'delivered' ? btn('cancelled') : (!st ? btn('cancelled') : '')}
            </div>
            <div style="font-size:.75rem;color:#64748b;margin-top:6px;">💡 كل كبسة بتوصل للزبون إشعار، وبيشوفها بصفحة "تتبّع طلبي".</div>
        </div>`;
    }

    // كاش آخر طلب انفتح (لحتى الزر يعرف معلومات الطلب)
    const cache = new Map();
    const working = new Set(); // كبستين ورا بعض = مرة وحدة
    async function setFromButton(docId, status) {
        if (working.has(docId)) return;
        working.add(docId);
        let order = cache.get(docId);
        try {
            if (!order) order = (window.webRecentOrders || []).find(o => o.docId === docId);
            if (!order) {
                const d = await withRetry(() => firebase.firestore().collection('orders').doc(docId).get());
                order = d.exists ? d.data() : {};
            }
            const ok = await setDeliveryStatus(docId, overlayOne(docId, order), status);
            if (ok) {
                if (!readQ().some(a => a.docId === docId)) cache.delete(docId);
                // إذا نافذة التفاصيل مفتوحة منحدّثها (لائحة الطلبات الجارية بتتحدّث لحالها)
                if (document.getElementById('order-details-modal') && typeof window.openOrderDetails === 'function') window.openOrderDetails(docId, true);
                if (typeof window.onDeliveryStatusChanged === 'function') window.onDeliveryStatusChanged(docId, status);
            }
        } catch (e) {
            console.warn('order status', e);
            busyBar('');
            alert('⚠️ ما زبط تغيير الحالة: ' + errorText(e));
        } finally { working.delete(docId); busyBar(''); }
    }

    // ============================================================
    // 📋 الطلبات الجارية (لائحة وحدة للموقع والكاشير)
    // ============================================================
    const escH = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    function orderMs(o) {
        const t = o.timestamp || o.date;
        if (t && typeof t.toMillis === 'function') return t.toMillis();
        if (t && t.seconds) return t.seconds * 1000;
        return (o.delivery && o.delivery.times && (o.delivery.times.accepted || 0)) || 0;
    }
    function isActive(o) {
        const st = (o.delivery && o.delivery.status) || '';
        if (st === 'delivered' || st === 'cancelled') return false;
        const ms = orderMs(o);
        return !ms || Date.now() - ms < 36 * 3600000;
    }
    function agoText(ms) {
        if (!ms) return '';
        const m = Math.round((Date.now() - ms) / 60000);
        if (m < 1) return 'هلق';
        if (m < 60) return `من ${m} د`;
        const h = Math.floor(m / 60);
        return `من ${h} س${m % 60 ? ' و' + (m % 60) + ' د' : ''}`;
    }
    function renderActiveList(box, orders, opts) {
        if (!box) return 0;
        opts = opts || {};
        lastList = { box, orders, opts };
        const list = overlay(orders).filter(isActive).sort((a, b) => {
            const ra = ORDER.indexOf((a.delivery && a.delivery.status) || ''), rb = ORDER.indexOf((b.delivery && b.delivery.status) || '');
            return ra - rb || orderMs(a) - orderMs(b);
        });
        if (!list.length) {
            box.innerHTML = '<p style="text-align:center;color:#64748b;padding:24px;">✓ ما في طلبات جارية هلق</p>';
            return 0;
        }
        if (opts.onOpen) window.__openOrderFromList = opts.onOpen;
        const rate = Number(window.exchangeRate) || Number(localStorage.getItem('exchangeRate')) || 89500;
        box.innerHTML = list.map(o => {
            const docId = o.docId;
            cache.set(docId, o);
            const d = o.delivery || {};
            const st = d.status || '';
            const step = STEPS[st];
            const idx = ORDER.indexOf(st);
            const next = ORDER[idx + 1];
            const total = Number(o.total || o.totalPrice) || 0;
            const late = d.etaAt && Date.now() > d.etaAt;
            const chip = step
                ? `<span style="background:${step.color};color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;">${step.icon} ${step.label}</span>`
                : `<span style="background:#f59e0b;color:#fff;border-radius:999px;padding:3px 10px;font-size:.8rem;">🆕 جديد — ناطر قبول</span>`;
            const id = escH(JSON.stringify(docId));
            return `<div style="border:1px solid ${step ? '#e2e8f0' : '#fcd34d'};background:${step ? '#fff' : '#fffbeb'};border-radius:14px;padding:12px;margin-bottom:10px;font-family:inherit;">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                    <b>🧾 #${escH(o.orderId || docId)}</b> ${chip}
                </div>
                ${o.waitingUpload ? '<div style="font-size:.82rem;font-weight:bold;color:#92400e;">⏳ محفوظ عالجهاز، بيترفع لحالو</div>' : ''}
                <div style="display:flex;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:6px 0;font-size:.88rem;color:#334155;">
                    <span>💰 ${(Math.round(total * rate / 500) * 500).toLocaleString()} ل.ل · $${total.toFixed(2)}</span>
                    <span>🕒 ${agoText(orderMs(o))}</span>
                </div>
                <div style="font-size:.85rem;color:#475569;">
                    ${o.customerPhone ? `📞 <a href="tel:${escH(o.customerPhone)}" style="direction:ltr;display:inline-block;">${escH(o.customerPhone)}</a>` : ''}
                    ${o.manualAddress ? ` · 📍 ${escH(String(o.manualAddress).slice(0, 60))}` : ''}
                </div>
                ${o.deliveryDate || o.deliveryTime ? `<div style="font-size:.88rem;margin-top:4px;font-weight:bold;color:#4338ca;">🚚 ${escH([o.deliveryDate, o.deliveryTime].filter(Boolean).join(' — '))}</div>` : ''}
                ${d.etaAt && st !== '' ? `<div style="font-size:.85rem;margin-top:4px;color:${late ? '#dc2626' : '#2563eb'};font-weight:bold;">⏱️ ${late ? 'متأخّر! كان لازم يوصل' : 'بيوصل تقريباً'} ${fmtTime(d.etaAt)}</div>` : ''}
                <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
                    ${!st ? `<button type="button" onclick="OrderStatus.set(${id}, 'accepted')" style="background:#16a34a;color:#fff;border:0;border-radius:10px;padding:9px 12px;cursor:pointer;font-family:inherit;font-weight:bold;flex:2;">✅ قبول الطلب</button>`
                        : next ? `<button type="button" onclick="OrderStatus.set(${id}, '${next}')" style="background:${STEPS[next].color};color:#fff;border:0;border-radius:10px;padding:9px 12px;cursor:pointer;font-family:inherit;font-weight:bold;flex:2;">${STEPS[next].btn}</button>` : ''}
                    ${opts.onOpen ? `<button type="button" onclick="window.__openOrderFromList(${id})" style="background:#334155;color:#fff;border:0;border-radius:10px;padding:9px 12px;cursor:pointer;font-family:inherit;font-weight:bold;flex:1;">👁️ تفاصيل</button>` : ''}
                    <button type="button" onclick="OrderStatus.set(${id}, 'cancelled')" style="background:#fee2e2;color:#b91c1c;border:0;border-radius:10px;padding:9px 12px;cursor:pointer;font-family:inherit;font-weight:bold;">❌</button>
                </div>
            </div>`;
        }).join('');
        return list.length;
    }
    function countActive(orders) { return overlay(orders).filter(isActive).length; }

    window.OrderStatus = {
        STEPS, ORDER,
        renderActiveList, countActive, isActive,
        set: setFromButton,
        settle: settleOrder, settleSafe, settleNotes, errorText,
        overlay, flush: flushQueue, queued: () => readQ().length, cached: id => cache.get(id),
        setDeliveryStatus,
        controlsHtml: (docId, order) => { cache.set(docId, order); order = overlayOne(docId, order); return deliveryControlsHtml(docId, order); },
        shareLocation: startDriverShare,
        stopShare: stopDriverShare
    };
})();
