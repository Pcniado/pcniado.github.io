(() => {
    const all = Array.isArray(window.INSOMNIAC_ARCHIVE_IMAGES) ? window.INSOMNIAC_ARCHIVE_IMAGES : [];
    const $ = s => document.querySelector(s);
    const grid = $('#archive-grid');
    const search = $('#archive-search');
    const filter = $('#archive-project');
    const count = $('#archive-count');
    const prev = $('#archive-prev');
    const next = $('#archive-next');
    const pos = $('#archive-pos');
    const modal = $('#archive-lightbox');
    if (!grid || !search || !filter || !modal) return;

    const mImg = modal.querySelector('.panel img');
    const mTitle = modal.querySelector('.meta h3');
    const mInfo = modal.querySelector('.meta .info');
    const mSources = modal.querySelector('.meta .sources');
    const mOpen = modal.querySelector('.meta .open');

    const PER_PAGE = 24;
    let page = 0;
    let filtered = all.slice();
    let active = -1;
    let lastFocus = null;
    let view = 'dither';
    try { view = localStorage.getItem('archive-view') || 'dither'; } catch { /* private mode */ }

    [...new Set(all.map(x => x.project))].sort((a, b) => a.localeCompare(b)).forEach(p => {
        const o = document.createElement('option');
        o.value = p;
        o.textContent = p.toLowerCase();
        filter.appendChild(o);
    });

    // the heat chart's columns double as a filter
    const columns = [...document.querySelectorAll('[data-project]')];
    const syncColumns = () => columns.forEach(b => b.setAttribute('aria-pressed', String(!!filter.value && b.dataset.project === filter.value)));
    columns.forEach(b => b.addEventListener('click', () => {
        filter.value = filter.value === b.dataset.project ? '' : b.dataset.project;
        apply();
    }));

    // ?project=… from the home page chart
    const wanted = new URLSearchParams(location.search).get('project');
    if (wanted && [...filter.options].some(o => o.value === wanted)) filter.value = wanted;

    const bytes = v => !Number.isFinite(v) ? '' : v >= 1048576 ? (v / 1048576).toFixed(1) + ' mb' : Math.round(v / 1024) + ' kb';
    const survey = n => n.replace(/\.htm$/i, '');
    const thumb = item => item.file.replace(/^archive\/img\/(\d+)\.\w+$/, 'archive/thumb/$1.png');
    const name = item => item.file.split('/').pop();

    function card(item, index) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'thumb';
        b.setAttribute('aria-label', `open ${name(item)} from ${survey(item.source)}`);

        const pic = document.createElement('span');
        // thumbnails are white ink on transparent: the filter runs on the whole tile
        pic.className = view === 'dither' ? 'pic thermal' : 'pic';
        const img = document.createElement('img');
        img.alt = '';
        img.loading = 'lazy';
        img.decoding = 'async';
        if (view === 'dither') {
            img.src = thumb(item);
            img.className = 'dither';
        } else {
            img.src = item.file;
        }
        pic.appendChild(img);

        const cap = document.createElement('span');
        cap.className = 'cap';
        cap.innerHTML = '<span class="src"></span><span class="no"></span>';
        cap.querySelector('.src').textContent = name(item);
        cap.querySelector('.no').textContent = String(item.id).padStart(3, '0');

        const proj = document.createElement('span');
        proj.className = 'pj';
        proj.textContent = item.project.toLowerCase();

        b.append(pic, cap, proj);
        b.addEventListener('click', () => open(index));
        return b;
    }

    function render() {
        const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
        page = Math.min(page, pages - 1);
        const start = page * PER_PAGE;
        const shown = filtered.slice(start, start + PER_PAGE);

        const frag = document.createDocumentFragment();
        shown.forEach((item, i) => frag.appendChild(card(item, start + i)));
        grid.replaceChildren(frag);

        if (!shown.length) {
            const p = document.createElement('p');
            p.className = 'empty';
            p.textContent = 'nothing matches that.';
            grid.appendChild(p);
        }

        count.textContent = filtered.length === all.length
            ? `${all.length} images`
            : `${filtered.length} of ${all.length} images`;
        pos.textContent = `page ${page + 1} / ${pages}`;
        prev.disabled = page === 0;
        next.disabled = page >= pages - 1;
    }

    function apply() {
        const q = search.value.trim().toLowerCase();
        const p = filter.value;
        filtered = all.filter(item => {
            if (p && item.project !== p) return false;
            if (!q) return true;
            return [item.project, item.source, item.original, item.file, ...(item.sources || [])].join(' ').toLowerCase().includes(q);
        });
        page = 0;
        syncColumns();
        render();
    }

    function go(delta) {
        page += delta;
        render();
        grid.closest('section').scrollIntoView({ block: 'start' });
    }

    function open(index) {
        const item = filtered[index];
        if (!item) return;
        if (modal.hidden) lastFocus = document.activeElement;
        active = index;
        mImg.src = item.file;
        mImg.alt = `${item.project} archive image from ${survey(item.source)}`;
        mTitle.textContent = survey(item.source);
        mInfo.textContent = `${item.project.toLowerCase()} · ${name(item)} · ${item.width || '?'}×${item.height || '?'} · ${bytes(item.bytes)} · ${index + 1} of ${filtered.length}`;
        mSources.replaceChildren();
        const label = document.createElement('span');
        label.textContent = item.sources.length > 1 ? `found in ${item.sources.length} surveys:` : 'source:';
        const ul = document.createElement('ul');
        item.sources.forEach(s => {
            const li = document.createElement('li');
            li.textContent = s;
            ul.appendChild(li);
        });
        mSources.append(label, ul);
        mOpen.href = item.file;
        modal.hidden = false;
        document.body.classList.add('locked');
        modal.querySelector('.x').focus();
    }

    function close() {
        modal.hidden = true;
        mImg.removeAttribute('src');
        document.body.classList.remove('locked');
        // land back on the page the image is on
        const p = Math.floor(active / PER_PAGE);
        if (p !== page) { page = p; render(); }
        const target = grid.children[active - page * PER_PAGE];
        (target || lastFocus)?.focus?.();
    }

    function step(d) {
        if (!filtered.length) return;
        open((active + d + filtered.length) % filtered.length);
    }

    document.querySelectorAll('.seg [data-view]').forEach(b => {
        b.setAttribute('aria-pressed', String(b.dataset.view === view));
        b.addEventListener('click', () => {
            view = b.dataset.view;
            try { localStorage.setItem('archive-view', view); } catch { /* ignore */ }
            document.querySelectorAll('.seg [data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
            render();
        });
    });

    search.addEventListener('input', apply);
    filter.addEventListener('change', apply);
    prev.addEventListener('click', () => go(-1));
    next.addEventListener('click', () => go(1));
    modal.querySelector('.x').addEventListener('click', close);
    modal.querySelector('.prev').addEventListener('click', () => step(-1));
    modal.querySelector('.next').addEventListener('click', () => step(1));
    modal.addEventListener('click', e => { if (e.target === modal) close(); });
    document.addEventListener('keydown', e => {
        if (modal.hidden) return;
        if (e.key === 'Escape') close();
        else if (e.key === 'ArrowLeft') step(-1);
        else if (e.key === 'ArrowRight') step(1);
        else if (e.key === 'Tab') {
            // keep focus inside the viewer
            const f = [...modal.querySelectorAll('button, a[href]')];
            const i = f.indexOf(document.activeElement);
            if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
            else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
        }
    });

    apply();
})();
