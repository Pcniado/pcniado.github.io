/* script.js — shared by every page.
 * nav progress, write-up lists, the article page, copy-link [#] buttons,
 * and the character-field flash on whatever the URL points at.
 */
(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const $ = (s, el = document) => el.querySelector(s);
    const $$ = (s, el = document) => [...el.querySelectorAll(s)];
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    /* ── scroll position in the nav hairline ─────────────────── */
    const progress = $('.progress');
    if (progress) {
        let queued = false;
        const update = () => {
            queued = false;
            const max = document.documentElement.scrollHeight - innerHeight;
            progress.style.setProperty('--p', max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
        };
        addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
        addEventListener('resize', update);
        update();
    }

    /* ── write-ups ───────────────────────────────────────────── */
    const list = typeof articles !== 'undefined' ? articles : [];
    const base = document.body.dataset.base || '';

    const tagline = tags => (tags || []).map(esc).join(' / ');

    const rows = $('#writeup-rows');
    if (rows) {
        rows.innerHTML = list.length ? list.map((a, i) => `
            <li id="w-${esc(a.id)}">
                <span class="when">${String(i + 1).padStart(2, '0')} · ${esc(a.date)}</span>
                <div class="name">
                    <h3><a href="${base}article.html?id=${encodeURIComponent(a.id)}">${esc(a.title)}</a></h3>
                    <p>${esc(a.description)}</p>
                </div>
                <p class="kind">${tagline(a.tags || [a.category])}</p>
                <span class="go" aria-hidden="true">read →</span>
            </li>`).join('') : '<li><span class="when">—</span><div class="name"><p>nothing yet.</p></div></li>';
    }

    const title = $('#article-title');
    if (title) {
        const id = new URLSearchParams(location.search).get('id');
        const idx = list.findIndex(a => a.id === id);
        const a = list[idx];
        const heat = $('#article-heat');
        if (a) {
            $('#article-index').textContent = `write-up ${String(idx + 1).padStart(2, '0')}`;
            title.textContent = a.title;
            $('#article-date').textContent = a.date;
            $('#article-tags').innerHTML = tagline(a.tags || [a.category]);
            $('#article-readtime').textContent = a.readTime;
            $('#article-desc').textContent = a.description;
            $('#article-body').innerHTML = a.content;
            document.title = `${a.title} — pcniado`;
        } else {
            $('#article-index').textContent = 'write-up ??';
            title.textContent = 'no write-up with that id.';
            $('#article-desc').textContent = 'it might have moved, or it never existed.';
            $('#article-body').innerHTML = '<p><a href="index.html#writeups">back to the list</a>.</p>';
        }
        // the title, in heat: it gathers out of nothing
        if (heat) heat.dataset.text = a ? a.title : 'not found';
    }

    /* ── shows: buttons switch the thermal screen and its panels ── */
    $$('[data-show]').forEach(show => {
        const heat = $('canvas.heat', show);
        const tabs = $$('[role="tab"]', show);
        const select = (tab, focus) => {
            tabs.forEach(t => {
                const on = t === tab;
                t.setAttribute('aria-selected', String(on));
                t.tabIndex = on ? 0 : -1;
                // one button can own several panels: the bar on the screen and the notes under it
                t.getAttribute('aria-controls').split(' ').forEach(id => { document.getElementById(id).hidden = !on; });
            });
            if (heat) heat.dataset.text = tab.dataset.name;
            if (focus) tab.focus();
        };
        // the address follows the pick, so it can be shared
        const keep = t => { if (t.dataset.hash) history.replaceState(null, '', '#' + t.dataset.hash); };
        tabs.forEach((t, i) => {
            t.addEventListener('click', () => { select(t); keep(t); });
            t.addEventListener('keydown', e => {
                const k = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
                const to = k ? tabs[(i + k + tabs.length) % tabs.length]
                    : e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs[tabs.length - 1] : null;
                if (to) { e.preventDefault(); select(to, true); keep(to); }
            });
        });
        // a link to a project (#dat1-gui) opens that project here
        const fromHash = () => {
            const t = tabs.find(x => x.dataset.hash === location.hash.slice(1));
            if (t) { select(t); show.scrollIntoView({ block: 'start' }); }
        };
        fromHash();
        addEventListener('hashchange', fromHash);
    });

    /* ── toast ───────────────────────────────────────────────── */
    const toast = (() => {
        let el, timer;
        return msg => {
            if (!el) {
                el = document.createElement('div');
                el.className = 'toast';
                el.setAttribute('role', 'status');
                el.setAttribute('aria-live', 'polite');
                document.body.appendChild(el);
            }
            el.textContent = msg;
            el.classList.remove('on');
            void el.offsetWidth;
            el.classList.add('on');
            clearTimeout(timer);
            timer = setTimeout(() => el.classList.remove('on'), 1600);
        };
    })();

    async function copy(text) {
        try {
            await navigator.clipboard.writeText(text);
            return true;
        } catch {
            const t = document.createElement('textarea');
            t.value = text;
            t.setAttribute('readonly', '');
            t.style.cssText = 'position:fixed;opacity:0';
            document.body.appendChild(t);
            t.select();
            let ok = false;
            try { ok = document.execCommand('copy'); } catch { ok = false; }
            t.remove();
            return ok;
        }
    }

    /* ── the character field: a short burst on the linked section ── */
    const GLYPHS = ['·', '+', 'x', '*', '0', '1'];
    const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#c9f53b';

    function field(ctx, w, h, size, time, alpha) {
        const cols = Math.ceil(w / size), rows = Math.ceil(h / size);
        ctx.fillStyle = accent;
        for (let y = 0; y < rows; y++) {
            for (let x = 0; x < cols; x++) {
                const d = Math.hypot(x - cols / 2, y - rows / 2);
                const v = (Math.sin(d * 0.1 - time * 2) + Math.sin(x * 0.2 + time) + Math.sin(y * 0.2 + time) + 3) / 6;
                ctx.globalAlpha = Math.max(0, (v * 0.5 + 0.05) * alpha);
                ctx.fillText(GLYPHS[Math.min(GLYPHS.length - 1, Math.floor(v * GLYPHS.length))], x * size + size / 2, y * size + size / 2);
            }
        }
        ctx.globalAlpha = 1;
    }

    function flash(el) {
        if (reduced) return;
        $$(':scope > .linked-field', el).forEach(o => o.remove());
        const r = el.getBoundingClientRect();
        if (!r.height) return;
        const c = document.createElement('canvas');
        c.className = 'linked-field';
        c.setAttribute('aria-hidden', 'true');
        el.prepend(c);
        const ctx = c.getContext('2d');
        const dpr = Math.min(devicePixelRatio || 1, 2);
        let w = 0, h = 0, start = null;
        const size = () => {
            const b = el.getBoundingClientRect();
            if (Math.round(b.width) === w && Math.round(b.height) === h) return;
            w = Math.round(b.width); h = Math.round(b.height);
            c.width = w * dpr; c.height = h * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.font = '14px "Plex Mono", monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
        };
        const step = now => {
            if (start === null) start = now;
            const p = (now - start) / 1300;
            if (p >= 1 || !c.isConnected) { c.remove(); return; }
            size();
            ctx.clearRect(0, 0, w, h);
            field(ctx, w, h, 22, now / 1000, (1 - p) ** 1.8 * 0.9);
            requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }

    function markLinked() {
        $$('.linked-field').forEach(e => e.remove());
        $$('.is-linked').forEach(e => e.classList.remove('is-linked'));
        let id = location.hash.slice(1);
        if (!id) return;
        try { id = decodeURIComponent(id); } catch { /* keep raw */ }
        const t = document.getElementById(id);
        if (!t || !t.matches('[data-share]')) return;
        t.classList.add('is-linked');
        flash(t);
    }

    /* ── copy-link buttons next to every shareable heading ───── */
    $$('[data-share][id]').forEach(target => {
        const heading = $('.label, h3, h2', target);
        if (!heading || $('.share', heading)) return;
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'share';
        b.textContent = '[#]';
        b.title = 'copy a link to this';
        b.setAttribute('aria-label', `copy link to ${heading.textContent.trim()}`);
        b.addEventListener('click', async e => {
            e.preventDefault();
            const url = `${location.origin}${location.pathname}#${target.id}`;
            history.replaceState(null, '', '#' + target.id);
            markLinked();
            toast((await copy(url)) ? 'link copied' : 'copy failed');
        });
        const aside = $('.aside', heading);
        aside ? heading.insertBefore(b, aside) : heading.appendChild(b);
    });

    /* in-page links scroll, keep the URL linkable, and flash */
    $$('a[href^="#"]').forEach(a => {
        a.addEventListener('click', e => {
            const hash = a.getAttribute('href');
            if (hash.length < 2) return;
            const t = document.getElementById(hash.slice(1));
            if (!t) return;
            e.preventDefault();
            t.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth' });
            history.pushState(null, '', hash);
            markLinked();
        });
    });

    markLinked();
    addEventListener('hashchange', markLinked);
})();
