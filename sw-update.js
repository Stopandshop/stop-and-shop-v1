// 🔄 لما ينزل تحديث جديد عالموقع: بيطلع شريط "في نسخة جديدة — اكبس لتحدّث"
// (الصفحات اللي بتضل مفتوحة طول النهار متل الكاشير ما كانت تاخد التحديث إلا بعد تحديث يدوي)
(function () {
    if (!('serviceWorker' in navigator) || !/^https?:$/.test(location.protocol)) return;
    let hadController = !!navigator.serviceWorker.controller;
    let shown = false;

    // بالموقع: حفظ الملفات بالخلفية بينطر لتخلص البضاعة، حتى ما يزاحمها عالنت الضعيف
    (window.siteReady || Promise.resolve()).then(() => navigator.serviceWorker.register('./sw.js')).then(reg => {
        // منفحص إذا في تحديث كل 15 دقيقة، وكل ما ترجع عالصفحة
        setInterval(() => reg.update().catch(() => {}), 15 * 60000);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
    }).catch(() => {});

    navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!hadController) { hadController = true; return; } // أول تثبيت، مش تحديث
        showBar();
    });

    function showBar() {
        if (shown || !document.body) return;
        shown = true;
        const bar = document.createElement('div');
        bar.id = 'sw-update-bar';
        bar.dir = 'rtl';
        bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;margin:0 auto;width:fit-content;max-width:94vw;z-index:2147483000;background:#2563eb;color:#fff;border-radius:14px;padding:11px 14px;display:flex;gap:10px;align-items:center;box-shadow:0 10px 30px rgba(0,0,0,.35);font-family:Tajawal,Cairo,sans-serif;font-weight:bold;';
        bar.innerHTML = '<span>🔄 في نسخة جديدة</span>' +
            '<button type="button" id="sw-update-go" style="background:#fff;color:#2563eb;border:0;border-radius:10px;padding:7px 12px;font-weight:bold;font-family:inherit;cursor:pointer;">حدّث هلق</button>' +
            '<button type="button" id="sw-update-later" style="background:transparent;color:#dbeafe;border:0;font-family:inherit;cursor:pointer;">بعدين</button>';
        document.body.appendChild(bar);
        bar.querySelector('#sw-update-go').onclick = () => {
            // الكاشير: إذا في أصناف بالفاتورة منحذّر قبل ما نعيد التحميل
            try {
                // eslint-disable-next-line no-undef
                const c = typeof cart !== 'undefined' ? cart : null;
                if (Array.isArray(c) && c.length && /cashier/.test(location.pathname) && !confirm('في أصناف بالفاتورة. بدك تحدّث هلق؟ (الفاتورة بتضل محفوظة)')) return;
            } catch (e) {}
            location.reload();
        };
        bar.querySelector('#sw-update-later').onclick = () => bar.remove();
    }
})();
