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

    // تغيير الحالة: كتابتين بس (الطلب + نسخة التتبّع)
    async function setDeliveryStatus(docId, order, status) {
        if (!STEPS[status]) return false;
        order = order || {};
        const cur = order.delivery || {};
        let etaAt = cur.etaAt || null;
        let note = '';
        if (status === 'accepted') {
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
        const pieces = items.reduce((s, it) => s + (Number(it.quantity != null ? it.quantity : it.qty) || 1), 0);
        const db = firebase.firestore();
        const batch = db.batch();
        const upd = { 'delivery.status': status, ['delivery.times.' + status]: now, 'delivery.etaAt': etaAt };
        if (note) upd['delivery.note'] = note;
        batch.update(db.collection('orders').doc(docId), upd);
        batch.set(db.collection('order_tracking').doc(docId), {
            orderId: String(order.orderId || '').slice(0, 20),
            status,
            times: { [status]: now },
            etaAt,
            note: note || '',
            total: Number(order.total || order.totalPrice) || 0,
            count: items.length,
            pieces,
            createdAt: order.timestamp && order.timestamp.toMillis ? order.timestamp.toMillis() : (cur.createdAt || now),
            updatedAt: firebase.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
        await batch.commit();
        // إشعار للزبون (إذا سمح بالإشعارات)
        try {
            if (window.PushClient && PushClient.adminKey()) {
                const [t, b] = pushText(status, etaAt, note);
                PushClient.trackNotify(docId, t, b).catch(() => {});
            }
        } catch (e) {}
        if (status === 'out') {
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
    async function setFromButton(docId, status) {
        let order = cache.get(docId);
        try {
            if (!order) {
                const d = await firebase.firestore().collection('orders').doc(docId).get();
                order = d.exists ? d.data() : {};
            }
            const ok = await setDeliveryStatus(docId, order, status);
            if (ok) {
                cache.delete(docId);
                // إذا نافذة التفاصيل مفتوحة منحدّثها (لائحة الطلبات الجارية بتتحدّث لحالها)
                if (document.getElementById('order-details-modal') && typeof window.openOrderDetails === 'function') window.openOrderDetails(docId, true);
                if (typeof window.onDeliveryStatusChanged === 'function') window.onDeliveryStatusChanged(docId, status);
            }
        } catch (e) {
            alert('⚠️ ما زبط تغيير الحالة: ' + (e.message || e));
        }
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
        const list = (orders || []).filter(isActive).sort((a, b) => {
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
    function countActive(orders) { return (orders || []).filter(isActive).length; }

    window.OrderStatus = {
        STEPS, ORDER,
        renderActiveList, countActive, isActive,
        set: setFromButton,
        setDeliveryStatus,
        controlsHtml: (docId, order) => { cache.set(docId, order); return deliveryControlsHtml(docId, order); },
        shareLocation: startDriverShare,
        stopShare: stopDriverShare
    };
})();
