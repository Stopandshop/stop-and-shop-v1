// =========================================================
// 📷 قراءة الباركود من الكاميرا (سريعة)
//   const cam = BarcodeReader.open(videoElement, { onReady, onCode, onTorch, onFail });
//   cam.stop();  cam.torch(true);
// - منقرا من صورة الكاميرا بدقتها الكاملة، مش من حجم المربع عالشاشة
// - كل صورة بتمرق على 3 قرّاء بالترتيب:
//   1) قارئ EAN/UPC تبعنا (تحت): أسرع شي، وبيشتغل على كل التلفونات والاتجاهات الأربعة
//   2) قارئ التلفون نفسو (BarcodeDetector) إذا موجود: أندرويد
//   3) مكتبة html5-qrcode (مثبّتة على 2.3.8) كل كم صورة: لباقي الأنواع متل CODE-128
// =========================================================
(function () {
    'use strict';

    // ---------- قارئ EAN-13 / UPC-A / EAN-8 (باركود معظم البضاعة): بيقرا من سطر واحد بالصورة ----------
    // عرض الخطوط الأربعة لكل رقم من 0 لـ 9
    const EAN_BARS = [[3, 2, 1, 1], [2, 2, 2, 1], [2, 1, 2, 2], [1, 4, 1, 1], [1, 1, 3, 2], [1, 2, 3, 1], [1, 1, 1, 4], [1, 3, 1, 2], [1, 2, 1, 3], [3, 1, 1, 2]];
    // الرقم الأول بـ EAN-13 مخبّى بترتيب الأرقام الستة الأولى (1 = معكوس)
    const EAN_FIRST = ['000000', '001011', '001101', '001110', '010011', '011001', '011100', '010101', '010110', '011010'];

    // سطر إضاءة → عرض كل خط أسود/أبيض ورا بعض (بأجزاء البكسل). flat = قدّيش لازم يتغيّر الضو لنعتبرو خط
    function eanRuns(line, n, flat) {
        const at = [], val = [];
        let lo = line[0], loX = 0, hi = line[0], hiX = 0, dir = 0;
        for (let x = 1; x < n; x++) {
            const v = line[x];
            if (v > hi) { hi = v; hiX = x; }
            if (v < lo) { lo = v; loX = x; }
            if (dir >= 0 && hi - v > flat) { at.push(hiX); val.push(hi); dir = -1; lo = v; loX = x; }
            else if (dir <= 0 && v - lo > flat) { at.push(loX); val.push(lo); dir = 1; hi = v; hiX = x; }
        }
        if (dir) { at.push(dir > 0 ? hiX : loX); val.push(dir > 0 ? hi : lo); }
        const runs = [];
        let last = 0;
        for (let i = 1; i < at.length; i++) {
            // منمشي من الأسود صوب الأبيض لحد ما يثبت الضو: هيدا لون الورقة (الخلفية وراها ممكن تكون أفتح منها)
            const toRight = val[i - 1] < val[i], black = toRight ? at[i - 1] : at[i], white = toRight ? at[i] : at[i - 1], step = toRight ? 1 : -1;
            let x = black, paper = line[black], still = 0;
            while (x !== white && !(still > 4 && paper - line[black] > flat)) {
                x += step;
                if (line[x] > paper + flat * 0.2) { paper = line[x]; still = 0; } else still++;
            }
            const mid = (line[black] + paper) / 2;
            for (x = black; line[x + step] < mid; ) x += step;
            const edge = x + step * (mid - line[x]) / (line[x + step] - line[x]);
            runs.push(edge - last);
            last = edge;
        }
        runs.push(n - last);
        return { runs, firstBlack: val.length > 1 && val[0] < val[1] ? 0 : 1 };
    }

    // بيجرّب كل مكان ممكن يبلّش منو الباركود. half = عدد الأرقام بكل نص (6 أو 4)
    function eanDecode(r, firstBlack, half) {
        const count = 11 + 8 * half, modules = 11 + 14 * half, mid = 3 + 4 * half, end = count - 3;
        for (let s = firstBlack; s + count <= r.length; s += 2) {
            const guard = (r[s] + r[s + 1] + r[s + 2]) / 3;
            if (s > 0 && r[s - 1] < guard * 3.5) continue;                            // لازم فراغ أبيض قبل
            if (r[s] > guard * 1.8 || r[s + 1] > guard * 1.8 || r[s + 2] > guard * 1.8) continue;
            let total = 0;
            for (let i = 0; i < count; i++) total += r[s + i];
            const m = total / modules;
            if (guard < m * 0.5 || guard > m * 1.5) continue;
            if (s + count < r.length && r[s + count] < m * 3.5) continue;             // وفراغ أبيض بعد
            const c = s + mid, e = s + end;
            const midW = r[c] + r[c + 1] + r[c + 2] + r[c + 3] + r[c + 4], endW = r[e] + r[e + 1] + r[e + 2];
            if (Math.abs(midW - 5 * m) > 2 * m || Math.abs(endW - 3 * m) > 1.4 * m) continue;
            // الحبر أو الغباش بيعرّض الأسود عن الأبيض: منعرف قدّيش من خطوط الحدود ومنصلّح
            const fix = ((r[s] + r[s + 2] + r[c + 1] + r[c + 3] + r[e] + r[e + 2]) / 6 - (r[s + 1] + r[c] + r[c + 2] + r[c + 4] + r[e + 1]) / 5) / 2;
            let digits = '', order = '', worst = 0, sum = 0;
            for (let d = 0; d < half * 2 && worst < 2.2; d++) {
                const right = d >= half, p = s + 3 + d * 4 + (right ? 5 : 0), sign = right ? -1 : 1;   // عالشمال الرقم ببلّش أبيض، وعاليمين أسود
                const w = r[p] + r[p + 1] + r[p + 2] + r[p + 3], k = 7 / w;
                if (w < 5 * m || w > 9 * m) { worst = 9; break; }
                const a = (r[p] + sign * fix) * k, b = (r[p + 1] - sign * fix) * k, g = (r[p + 2] + sign * fix) * k, h = (r[p + 3] - sign * fix) * k;
                let best = 9, digit = 0, flip = 0;
                for (let i = 0; i < 10; i++) {
                    const q = EAN_BARS[i];
                    const d1 = Math.abs(a - q[0]) + Math.abs(b - q[1]) + Math.abs(g - q[2]) + Math.abs(h - q[3]);
                    if (d1 < best) { best = d1; digit = i; flip = 0; }
                    if (right || half === 4) continue;
                    const d2 = Math.abs(a - q[3]) + Math.abs(b - q[2]) + Math.abs(g - q[1]) + Math.abs(h - q[0]);
                    if (d2 < best) { best = d2; digit = i; flip = 1; }
                }
                digits += digit; if (!right) order += flip;
                worst = Math.max(worst, best); sum += best;
            }
            if (worst >= 2.2 || sum > half * 2) continue;
            if (half === 6) { const first = EAN_FIRST.indexOf(order); if (first < 0) continue; digits = first + digits; }
            let check = 0;
            for (let i = digits.length - 1, w = 1; i >= 0; i--, w = 4 - w) check += digits[i] * w;
            if (check % 10 === 0) return half === 6 && digits[0] === '0' ? digits.slice(1) : digits;   // UPC-A = 12 رقم
        }
        return '';
    }

    // [مسافة، وزن، حساسية]: متل ما هي، منعّمة (ضو خفيف)، ومشدودة بدرجتين (صورة مغبّشة)
    const EAN_TRIES = [[0, 0, 0.22], [1, 0.25, 0.15], [3, -0.6, 0.25], [5, -0.8, 0.25]];
    // سطر واحد: منجرّبو متل ما هو، وبعدين منعّم (ضو خفيف)، وبعدين مشدود (صورة مغبّشة)، وكل مرة عادي ومقلوب
    const eanWork = new Float32Array(4096);
    function eanReadLine(line, n) {
        let lo = 255, hi = 0;
        for (let x = 0; x < n; x++) { const v = line[x]; if (v < lo) lo = v; if (v > hi) hi = v; }
        if (hi - lo < 24) return '';
        for (const [near, weight, part] of EAN_TRIES) {
            let src = line;
            if (near) {
                src = eanWork;
                for (let x = 0; x < n; x++) src[x] = line[x] * (1 - 2 * weight) + (line[x < near ? 0 : x - near] + line[x + near < n ? x + near : n - 1]) * weight;
            }
            const { runs, firstBlack } = eanRuns(src, n, Math.max(8, (hi - lo) * part));
            if (runs.length < 43) continue;
            const back = runs.slice().reverse(), backBlack = (runs.length - 1 - firstBlack) % 2;
            const code = eanDecode(runs, firstBlack, 6) || eanDecode(back, backBlack, 6) || eanDecode(runs, firstBlack, 4) || eanDecode(back, backBlack, 4);
            if (code) return code;
        }
        return '';
    }

    // ---------- من صورة الكاميرا للرقم ----------
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const canvas = document.createElement('canvas'), small = document.createElement('canvas');
    const line = new Float32Array(4096);
    let pen = null, smallPen = null;

    // الجزء المبيّن من الصورة (الفيديو معبّى بـ object-fit: cover)، ومنّو الـ 60% اللي بالنص
    function grab(video) {
        const vw = video.videoWidth, vh = video.videoHeight, bw = video.clientWidth || vw, bh = video.clientHeight || vh;
        const k = Math.min(vw / bw, vh / bh), w = Math.round(bw * k), h = Math.round(bh * k * 0.6);
        if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
        pen = pen || canvas.getContext('2d', { willReadFrequently: true });
        pen.drawImage(video, (vw - w) / 2, (vh - h) / 2, w, h, 0, 0, w, h);
    }

    // 24 سطر بالعرض و16 بالطول، من النص للأطراف. سطرين متفقين على نفس الرقم = أكيد (sure)
    function readLines() {
        const w = canvas.width, h = canvas.height, px = pen.getImageData(0, 0, w, h).data, seen = new Set();
        for (const turn of [false, true]) {
            const count = turn ? 16 : 24, length = Math.min(line.length, turn ? h : w), across = turn ? w : h;
            const along = turn ? w * 4 : 4, side = turn ? 4 : w * 4;
            for (let i = 0; i < count; i++) {
                const from = 0.5 + Math.ceil(i / 2) * (i % 2 ? 1 : -1) / count * 0.92;
                let p = Math.max(0, Math.min(across - 4, Math.round(across * from))) * side;
                for (let x = 0; x < length; x++, p += along) {      // معدّل 4 سطور ورا بعض (بيخفف الحبيبات)
                    let sum = 0;
                    for (let j = 0, q = p; j < 4; j++, q += side) sum += px[q] * 77 + px[q + 1] * 150 + px[q + 2] * 29;
                    line[x] = sum / 1024;
                }
                const code = eanReadLine(line, length);
                if (code && seen.has(code)) return { code, sure: true };
                if (code) seen.add(code);
            }
        }
        return seen.size ? { code: seen.values().next().value, sure: false } : null;
    }

    let nativePromise = null;
    function nativeReader() {
        if (!nativePromise) nativePromise = (async () => {
            try {
                if (!('BarcodeDetector' in window)) return null;
                const supported = await BarcodeDetector.getSupportedFormats();
                const formats = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf'].filter(f => supported.includes(f));
                return formats.includes('ean_13') ? new BarcodeDetector({ formats }) : null;
            } catch (e) { return null; }
        })();
        return nativePromise;
    }
    async function readNative(detector) {
        const codes = await Promise.race([detector.detect(canvas), sleep(1500).then(() => { throw new Error('timeout'); })]);
        const far = c => Math.hypot(c.boundingBox.x + c.boundingBox.width / 2 - canvas.width / 2, c.boundingBox.y + c.boundingBox.height / 2 - canvas.height / 2);
        const near = codes.filter(c => c.rawValue).sort((a, b) => far(a) - far(b))[0];      // أكتر من باركود: الأقرب للنص
        return near ? { code: near.rawValue, sure: false } : null;
    }

    let library = null;
    function libraryReader() {
        if (library || typeof Html5Qrcode === 'undefined') return library;
        try {
            const F = Html5QrcodeSupportedFormats, holder = document.createElement('div');
            holder.id = 'barcode-reader-lib'; holder.hidden = true;     // المكتبة بدها عنصر، بس ما منستعمل كاميرتها
            document.body.appendChild(holder);
            const reader = new Html5Qrcode(holder.id, { verbose: false, useBarCodeDetectorIfSupported: false, formatsToSupport: [F.CODE_128, F.EAN_13, F.EAN_8, F.UPC_A, F.UPC_E, F.CODE_39, F.ITF] }).qrcode;
            if (reader && typeof reader.decodeAsync === 'function') library = reader;
        } catch (e) { console.warn('[BarcodeReader] library', e); }
        return library;
    }
    async function readLibrary(turn) {      // بالدور: كل العرض، النص مكبّر، وبالطول
        const reader = libraryReader();
        if (!reader) return null;
        const w = canvas.width, h = canvas.height;
        small.width = 1000; small.height = 120;
        smallPen = smallPen || small.getContext('2d', { willReadFrequently: true });
        if (turn === 2) { smallPen.translate(0, 120); smallPen.rotate(-Math.PI / 2); smallPen.drawImage(canvas, w * 0.25, 0, w * 0.5, h, 0, 0, 120, 1000); smallPen.resetTransform(); }
        else { const part = turn ? 0.5 : 1; smallPen.drawImage(canvas, w * (1 - part) / 2, h * (1 - part * 0.8) / 2, w * part, h * part * 0.8, 0, 0, 1000, 120); }
        try { return { code: (await reader.decodeAsync(small)).text, sure: false }; } catch (e) { return null; }   // ما في باركود بهالصورة
    }

    // ---------- الكاميرا ----------
    async function openCamera() {
        const md = navigator.mediaDevices;
        if (!md || !md.getUserMedia) throw { name: 'Unsupported' };
        // آيفون (ما بيعطي deviceMemory) والتلفونات القوية: صورة أدق للباركودات الزغيرة. الباقي: أخف وأسرع
        const hd = !navigator.deviceMemory || navigator.deviceMemory >= 8;
        try {
            return await md.getUserMedia({ audio: false, video: { facingMode: 'environment', width: { ideal: hd ? 1920 : 1280 }, height: { ideal: hd ? 1080 : 720 } } });
        } catch (e) {
            if (/NotAllowed|NotFound|Security/i.test((e && e.name) || '')) throw e;
            return md.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
        }
    }
    // تركيز تلقائي وضو إذا الكاميرا بتدعمهن (المتصفح ما بيعطي هالمعلومات إلا بعد شوي من ما تشتغل)
    async function tune(cam, track, on) {
        await sleep(600);
        if (!cam.live || !track.getCapabilities) return;
        const can = track.getCapabilities() || {};
        if ((can.focusMode || []).includes('continuous')) track.applyConstraints({ advanced: [{ focusMode: 'continuous' }] }).catch(() => {});
        if (can.torch && on.onTorch) on.onTorch();
    }
    // الصورة الجاية من الكاميرا (وإذا المتصفح ما بيخبّرنا فيها: بعد شوي)
    const nextPicture = video => new Promise(done => {
        const timer = setTimeout(done, video.requestVideoFrameCallback ? 80 : 15);
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(() => { clearTimeout(timer); done(); });
    });

    async function run(cam, video, on, fail) {
        let native = null, nativeErrors = 0, pictures = 0;
        nativeReader().then(d => { native = d; });      // منجهّزو والكاميرا عم تفتح
        const stream = await openCamera();
        if (!cam.live) { stream.getTracks().forEach(t => t.stop()); return; }   // سكّر قبل ما تفتح الكاميرا
        cam.stream = stream;
        const track = stream.getVideoTracks()[0], since = Date.now();
        track.onended = () => fail({ name: 'CameraEnded' });
        video.muted = true;
        video.srcObject = stream;
        video.play().catch(() => {});
        tune(cam, track, on);
        while (cam.live) {
            await nextPicture(video);
            if (!cam.live) return;
            if (video.readyState < 2 || !video.videoWidth) {
                if (Date.now() - since > 10000) throw { name: 'NoPicture' };
                continue;
            }
            if (!pictures++ && on.onReady) on.onReady();
            grab(video);
            let hit = readLines();
            if (!hit && native) {
                try { hit = await readNative(native); nativeErrors = 0; } catch (e) { if (++nativeErrors > 2) native = null; }
            }
            if (!hit && pictures % 4 === 0) hit = await readLibrary(pictures / 4 % 3);
            if (hit && cam.live) on.onCode(hit.code, hit.sure);
        }
    }

    function open(video, on) {
        const cam = { live: true, stream: null, torchOn: false };
        const fail = e => { if (cam.live) { cam.stop(); on.onFail(e); } };
        cam.stop = () => {
            cam.live = false;
            if (!cam.stream) return;
            cam.stream.getTracks().forEach(t => t.stop());
            if (video.srcObject === cam.stream) video.srcObject = null;
            cam.stream = null;
        };
        cam.torch = async want => {
            const track = cam.stream && cam.stream.getVideoTracks()[0];
            try { await track.applyConstraints({ advanced: [{ torch: want }] }); cam.torchOn = want; } catch (e) {}
            return cam.torchOn;
        };
        run(cam, video, on, fail).catch(fail);
        return cam;
    }

    function explain(e) {
        const n = String((e && (e.name || e.message)) || e);
        if (/Unsupported/.test(n)) return 'هالمتصفح ما بيفتح الكاميرا. افتح الصفحة من Chrome أو Safari';
        if (/NotAllowed|Security/i.test(n)) return 'ما في إذن للكاميرا. اسمح فيها من إعدادات المتصفح (🔒 حد العنوان)';
        if (/NotFound/i.test(n)) return 'ما لقينا كاميرا على هالجهاز';
        if (/NotReadable|TrackStart/i.test(n)) return 'الكاميرا مشغولة ببرنامج تاني';
        return 'الكاميرا ما اشتغلت، جرّب كمان مرة';
    }

    // كاميرا بتضل مفتوحة جوّا الصفحة (جرد): const cam = BarcodeReader.panel(div, { onCode, onStop }); cam.stop()
    // - الباركود بينحسب مرة وحدة مهما ضل قدام الكاميرا. لينحسب كمان مرة لازم يغيب ثانية ونص (وإلا بيزيد العدّ غلط)
    // - onCode إذا رجّعت false يعني ما أخدنا القراية، ومنجرّب كمان
    // - onStop(رسالة) إذا الكاميرا وقفت لحالها
    const AWAY = 1500;
    function panel(box, on) {
        box.innerHTML = `<div style="position:relative;height:min(42vh,300px);background:#000;overflow:hidden;">
            <video playsinline muted autoplay style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;"></video>
            <div style="position:absolute;left:6%;right:6%;top:24%;bottom:24%;border:3px solid #fff;border-radius:14px;box-shadow:0 0 0 2000px rgba(0,0,0,.3);pointer-events:none;"><i style="position:absolute;left:5%;right:5%;top:50%;height:2px;background:#ff334f;"></i></div>
            <button type="button" title="ضو الكاميرا" style="display:none;position:absolute;top:8px;left:8px;width:46px;height:46px;border:none;border-radius:50%;background:rgba(0,0,0,.6);font-size:1.3rem;">🔦</button>
        </div>`;
        const video = box.querySelector('video'), light = box.querySelector('button'), seen = new Map();
        let maybe = '', maybeAt = 0;
        const cam = open(video, {
            onTorch() { light.style.display = 'block'; },
            onCode(code, sure) {
                const now = Date.now();
                if (!video.clientWidth) return;                     // الكاميرا مش مبيّنة (تبويب تاني)
                if (now - (seen.get(code) || 0) < AWAY) { seen.set(code, now); return; }
                if (!sure && !(code === maybe && now - maybeAt < AWAY)) { maybe = code; maybeAt = now; return; }   // منتأكد بقرايتين
                if (on.onCode(code) !== false) seen.set(code, Date.now());
            },
            onFail(e) { console.warn('[BarcodeReader]', e); panelStop(); on.onStop(explain(e)); }
        });
        light.onclick = async () => { light.style.background = await cam.torch(!cam.torchOn) ? '#facc15' : 'rgba(0,0,0,.6)'; };
        const hidden = () => { if (document.hidden && cam.stream) { panelStop(); on.onStop(''); } };
        document.addEventListener('visibilitychange', hidden);
        function panelStop() { cam.stop(); document.removeEventListener('visibilitychange', hidden); box.innerHTML = ''; }
        return { stop: panelStop };
    }

    window.BarcodeReader = { open, panel };
})();
