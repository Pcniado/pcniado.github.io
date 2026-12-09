/* heat.js — thermal fields, computed in the browser. no images.
 *
 *   <canvas class="heat" data-seed="dat1-gui"></canvas>
 *       a field seeded from a string: same string, same picture.
 *   data-text="pcniado"           letters become the heat sources
 *   data-fit="0.9" data-gain="1"  how wide the text is set, how hot it runs
 *   data-size="0.5"               text height as a share of the field, so tags match
 *                                 change data-text later and the heat moves over
 *   data-values="173,136,17,..."  one source per value, its area ∝ the value (a chart)
 *   data-live                     keeps moving while on screen; the cursor is warm
 *                                 (an ancestor with data-warm extends that to the whole element)
 *   data-res="3"                  css pixels per field pixel (lower = finer)
 *   <span class="spot"></span>     next to the canvas: follows the hottest point,
 *                                 like the max marker on a thermal camera
 *
 * thermal cameras have low resolution sensors, so the field is computed small
 * and the browser scales it up. it pauses off screen and in background tabs,
 * and holds still for prefers-reduced-motion.
 */
(() => {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // an ironbow-style palette: cold to white-hot
    const STOPS = [
        [0.0, 0x07050f], [0.16, 0x1e0c52], [0.33, 0x5b1b8c], [0.49, 0xb2267a],
        [0.63, 0xe9452c], [0.77, 0xf98b1c], [0.89, 0xfdd55b], [1.0, 0xfffbea],
    ];
    const LUT = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
        const t = i / 255;
        let k = 0;
        while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++;
        const [t0, c0] = STOPS[k], [t1, c1] = STOPS[k + 1];
        const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));
        for (let c = 0; c < 3; c++) {
            const a = (c0 >> (16 - 8 * c)) & 255, b = (c1 >> (16 - 8 * c)) & 255;
            LUT[i * 3 + c] = a + (b - a) * f;
        }
    }
    window.pcHeatPalette = STOPS;

    const fnv = s => {
        let h = 0x811c9dc5;
        for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
        return h >>> 0;
    };
    const rng = seed => () => {
        seed = (seed + 0x6d2b79f5) | 0;
        let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    // smooth value noise on a wrapping 32×32 lattice
    function noise(rand) {
        const N = 32, g = new Float32Array(N * N).map(rand);
        return (x, y) => {
            const xi = Math.floor(x), yi = Math.floor(y);
            let fx = x - xi, fy = y - yi;
            fx = fx * fx * (3 - 2 * fx);
            fy = fy * fy * (3 - 2 * fy);
            const x0 = ((xi % N) + N) % N, y0 = ((yi % N) + N) % N, x1 = (x0 + 1) % N, y1 = (y0 + 1) % N;
            const a = g[y0 * N + x0], b = g[y0 * N + x1], c = g[y1 * N + x0], d = g[y1 * N + x1];
            return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
        };
    }

    // three box blurs ≈ a gaussian
    function blur(src, w, h, r) {
        const tmp = new Float32Array(src.length);
        let a = src, b = tmp;
        for (let pass = 0; pass < 3; pass++) {
            for (let y = 0; y < h; y++) {
                let acc = 0;
                for (let x = -r; x <= r; x++) acc += a[y * w + Math.min(w - 1, Math.max(0, x))];
                for (let x = 0; x < w; x++) {
                    b[y * w + x] = acc / (2 * r + 1);
                    acc += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
                }
            }
            for (let x = 0; x < w; x++) {
                let acc = 0;
                for (let y = -r; y <= r; y++) acc += b[Math.min(h - 1, Math.max(0, y)) * w + x];
                for (let y = 0; y < h; y++) {
                    a[y * w + x] = acc / (2 * r + 1);
                    acc += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x];
                }
            }
        }
        return a;
    }

    function textMask(text, w, h, fill, scale) {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        const family = getComputedStyle(document.documentElement).getPropertyValue('--display').trim() || 'sans-serif';
        let size = h * (scale || 0.72);
        ctx.font = `900 ${size}px ${family}`;
        const fit = (w * fill) / ctx.measureText(text).width;
        size = Math.min(size, size * fit);
        ctx.font = `900 ${size}px ${family}`;
        ctx.fillStyle = '#fff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h * 0.53);
        const px = ctx.getImageData(0, 0, w, h).data;
        const m = new Float32Array(w * h);
        for (let i = 0; i < m.length; i++) m[i] = px[i * 4] / 255;
        // soften the edges only when there are pixels to spare
        const core = w > 240 ? blur(Float32Array.from(m), w, h, 1) : Float32Array.from(m);
        const glow = blur(m, w, h, Math.max(1, Math.round(size / 16)));
        // the letters stay hot, the blur is the warmth leaking out of them
        for (let i = 0; i < m.length; i++) m[i] = Math.max(core[i] * 0.8, glow[i] * 0.9);
        return m;
    }

    function setup(cv) {
        const d = cv.dataset;
        const rand = rng(fnv(d.seed || d.text || d.values || cv.id || 'heat'));
        const n1 = noise(rand), n2 = noise(rand);
        const res = +d.res || 4;
        const ctx = cv.getContext('2d');
        const st = { w: 0, h: 0, img: null, mask: null, prev: null, k: 1, t: rand() * 100, mouse: { x: 0.5, y: 0.5, heat: 0, on: false } };
        const makeMask = () => d.text ? textMask(d.text, st.w, st.h, +d.fit || 0.74, +d.size) : null;
        const spot = cv.parentElement.querySelector('.spot');
        const spotLabel = spot && spot.querySelector('b');
        const sp = { x: -1, y: -1 };

        // heat sources: from values (a chart), or scattered by the seed
        let blobs;
        if (d.values) {
            const v = d.values.split(',').map(Number), max = Math.max(...v);
            // r is a fraction of one column's width (see frame); area follows the value
            blobs = v.map((x, i) => ({
                x: (i + 0.5) / v.length, y: 0.5, r: Math.max(0.08, 0.5 * Math.sqrt(x / max)), a: 0.3 + 0.7 * (x / max), col: true,
                ph: rand() * 6.28, sp: 0.2 + rand() * 0.3, dr: 0.01,
            }));
        } else {
            // behind text the sources are only ambient warmth, so the letters stay readable
            const k = d.text ? 3 : 3 + Math.floor(rand() * 3);
            blobs = Array.from({ length: k }, () => ({
                x: 0.12 + rand() * 0.76, y: 0.15 + rand() * 0.7,
                r: d.text ? 0.22 + rand() * 0.25 : 0.12 + rand() * 0.22,
                a: d.text ? 0.1 + rand() * 0.18 : 0.45 + rand() * 0.45,
                ph: rand() * 6.28, sp: 0.15 + rand() * 0.35, dr: 0.03 + rand() * 0.05,
            }));
        }
        const base = d.text ? 0.05 : 0.08;
        const gain = +d.gain || 0.74;

        function size() {
            const r = cv.getBoundingClientRect();
            // small canvases get finer pixels, so text stays legible on phones
            const px = Math.max(1.5, Math.min(res, r.width / 170));
            const w = Math.max(8, Math.round(r.width / px)), h = Math.max(8, Math.round(r.height / px));
            if (w === st.w && h === st.h) return false;
            st.w = cv.width = w;
            st.h = cv.height = h;
            st.img = ctx.createImageData(w, h);
            st.mask = makeMask();
            st.prev = null;
            st.k = 1;
            return true;
        }

        function frame() {
            const { w, h, img, mask, t, mouse, k } = st;
            const prev = k < 1 ? st.prev : null;
            if (!w) return;
            const px = img.data, aspect = w / h, colw = aspect / blobs.length;
            const g = rand;
            let max = -1, mx = 0, my = 0;
            for (let y = 0; y < h; y++) {
                const v = y / h;
                for (let x = 0; x < w; x++) {
                    const u = x / w;
                    let f = base + 0.22 * n1(u * 5 + t * 0.21, v * 5 - t * 0.13) + 0.1 * n2(u * 13 - t * 0.3, v * 13 + t * 0.2);
                    for (const b of blobs) {
                        const bx = b.x + Math.sin(t * b.sp + b.ph) * b.dr, by = b.y + Math.cos(t * b.sp * 0.8 + b.ph) * b.dr;
                        const dx = (u - bx) * aspect, dy = v - by;
                        const r = b.col ? b.r * colw : b.r;
                        f += b.a * Math.exp(-(dx * dx + dy * dy) / (r * r));
                    }
                    if (mask) {
                        const i = y * w + x;
                        f += (prev ? prev[i] + (mask[i] - prev[i]) * k : mask[i]) * gain;
                    }
                    if (mouse.heat > 0.01) {
                        const dx = (u - mouse.x) * aspect, dy = v - mouse.y;
                        f += 0.55 * mouse.heat * Math.exp(-(dx * dx + dy * dy) / 0.012);
                    }
                    if (f > max) { max = f; mx = x; my = y; }
                    f += (g() - 0.5) * 0.035; // sensor noise
                    const i = Math.max(0, Math.min(255, (f * 0.86 * 255) | 0)) * 3, o = (y * w + x) * 4;
                    px[o] = LUT[i];
                    px[o + 1] = LUT[i + 1];
                    px[o + 2] = LUT[i + 2];
                    px[o + 3] = 255;
                }
            }
            ctx.putImageData(img, 0, 0);
            if (spot) {
                const tx = (mx + 0.5) / w, ty = (my + 0.5) / h;
                // ease toward the new maximum so the marker doesn't jitter
                const k = sp.x < 0 ? 1 : 0.35;
                sp.x += (tx - sp.x) * k;
                sp.y += (ty - sp.y) * k;
                spot.style.left = (sp.x * 100).toFixed(2) + '%';
                spot.style.top = (sp.y * 100).toFixed(2) + '%';
                // keep the label inside the frame
                spot.classList.toggle('flip', (1 - sp.x) * cv.clientWidth < 110);
                spot.classList.toggle('low', sp.y * cv.clientHeight < 44);
                const v = 'max ' + Math.min(1, max * 0.86).toFixed(2);
                if (spotLabel && spotLabel.textContent !== v) spotLabel.textContent = v;
            }
        }

        size();
        frame();
        new ResizeObserver(() => { if (size()) frame(); }).observe(cv);

        // new text: the old letters cool down while the new ones warm up
        new MutationObserver(() => {
            if (!st.w) return;
            st.prev = st.k < 1 && st.prev ? st.prev.map((p, i) => p + (st.mask[i] - p) * st.k) : st.mask;
            st.mask = makeMask();
            st.k = d.live === undefined || reduced ? 1 : 0;
            frame();
        }).observe(cv, { attributes: true, attributeFilter: ['data-text'] });

        if (d.live === undefined) return;

        // the cursor is warm. inside [data-warm] it heats the field from anywhere in that element
        const host = cv.closest('[data-warm]') || cv;
        host.addEventListener('pointermove', e => {
            const r = cv.getBoundingClientRect();
            st.mouse.x = Math.max(-0.15, Math.min(1.15, (e.clientX - r.left) / r.width));
            st.mouse.y = Math.max(-0.15, Math.min(1.15, (e.clientY - r.top) / r.height));
            st.mouse.on = true;
        });
        host.addEventListener('pointerleave', () => { st.mouse.on = false; });

        let visible = false, raf = 0, last = 0;
        const loop = now => {
            raf = 0;
            if (!visible) return;
            if (now - last > 40) {
                const dt = Math.min(0.1, (now - (last || now)) / 1000);
                last = now;
                if (!reduced) st.t += dt;
                if (st.k < 1) st.k = Math.min(1, st.k + dt / 0.6);
                const m = st.mouse;
                m.heat += ((m.on ? 1 : 0) - m.heat) * (m.on ? 0.12 : 0.04);
                frame();
            }
            raf = requestAnimationFrame(loop);
        };
        const wake = () => { if (visible && !raf) raf = requestAnimationFrame(loop); };
        new IntersectionObserver(([e]) => { visible = e.isIntersecting && !document.hidden; wake(); }).observe(cv);
        document.addEventListener('visibilitychange', () => {
            const r = cv.getBoundingClientRect();
            visible = !document.hidden && r.bottom > 0 && r.top < innerHeight;
            wake();
        });
    }

    // the palette as a legend strip
    document.querySelectorAll('.heat-scale').forEach(el => {
        el.style.background = `linear-gradient(90deg, ${STOPS.map(([t, c]) => `#${c.toString(16).padStart(6, '0')} ${t * 100}%`).join(', ')})`;
    });

    const start = () => document.querySelectorAll('canvas.heat').forEach(setup);
    // text fields need the display face loaded before they measure it
    (document.fonts && document.fonts.load ? document.fonts.load('900 100px Archivo') : Promise.resolve()).then(start, start);
})();
