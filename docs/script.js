document.addEventListener('DOMContentLoaded', async function () {
    const pageLoader = document.getElementById('page-loader');
    const toastEl = document.getElementById('toast');
    let activeCategory = 'ALL';
    let allCategoriesData = [];

    initBackgroundParticles();
    setContent('base-url', 'textContent', window.location.origin);

    const copyBaseBtn = document.getElementById('copy-base-url');
    if (copyBaseBtn) {
        copyBaseBtn.addEventListener('click', () => copyText(window.location.origin, 'Base URL copied!'));
    }

    try {
        const [endpointsRes, setRes] = await Promise.all([
            fetch('/endpoints'),
            fetch('/set')
        ]);
        const endpoints = await endpointsRes.json();
        const set = await setRes.json();

        const brandName = set?.name?.main || "Vinss API'S";
        setContent('api-icon', 'href', set.icon || '/image/icon.png');
        setContent('api-title', 'textContent', `${brandName} — Documentation`);
        setContent('api-name', 'textContent', brandName);
        setContent('api-desc', 'textContent', set.description || '');
        setContent('api-copyright', 'textContent', `© ${new Date().getFullYear()} ${set?.name?.copyright || brandName}. All rights reserved.`);
        setContent('api-info', 'href', set.info_url || '#');

        const totalEl = document.getElementById('total-count');
        if (totalEl) animateCount(totalEl, Number(endpoints.totalfitur) || 0);

        setupApiLinks(set);
        allCategoriesData = endpoints.endpoints || [];
        setupCategoryFilters(allCategoriesData);
        renderEndpoints(allCategoriesData, '');
        setupApiButtonHandlers();
        setupSearchFunctionality();
    } catch (error) {
        console.error('Error loading configuration:', error);
        const content = document.getElementById('api-content');
        if (content) {
            content.innerHTML = `<div class="glass-card rounded-2xl p-6 text-center text-red-400 text-sm">Failed to load API endpoints: ${escapeHtml(error.message)}</div>`;
        }
    } finally {
        hideLoader();
    }

    function hideLoader() {
        setTimeout(() => {
            if (!pageLoader) return;
            pageLoader.style.opacity = '0';
            pageLoader.style.visibility = 'hidden';
            setTimeout(() => {
                pageLoader.style.display = 'none';
            }, 550);
        }, 380);
    }

    function setContent(id, property, value) {
        const element = document.getElementById(id);
        if (element) element[property] = value;
    }

    function showToast(msg) {
        if (!toastEl) return;
        toastEl.textContent = msg;
        toastEl.classList.remove('translate-y-16', 'opacity-0');
        toastEl.classList.add('translate-y-0', 'opacity-100');
        clearTimeout(showToast._timer);
        showToast._timer = setTimeout(() => {
            toastEl.classList.add('translate-y-16', 'opacity-0');
            toastEl.classList.remove('translate-y-0', 'opacity-100');
        }, 1800);
    }

    async function copyText(text, message = 'Copied!') {
        try {
            await navigator.clipboard.writeText(text);
            showToast(message);
        } catch {
            showToast('Copy failed');
        }
    }

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function syntaxHighlightJson(json) {
        const escaped = escapeHtml(json);
        return escaped.replace(
            /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g,
            (match) => {
                let cls = 'json-number';
                if (/^"/.test(match)) {
                    cls = /:$/.test(match) ? 'json-key' : 'json-string';
                } else if (/true|false/.test(match)) {
                    cls = 'json-boolean';
                } else if (/null/.test(match)) {
                    cls = 'json-null';
                }
                return `<span class="${cls}">${match}</span>`;
            }
        );
    }

    function animateCount(el, target) {
        const duration = 900;
        const start = performance.now();
        function step(now) {
            const p = Math.min((now - start) / duration, 1);
            const eased = 1 - Math.pow(1 - p, 3);
            el.textContent = Math.floor(eased * target);
            if (p < 1) requestAnimationFrame(step);
            else el.textContent = target;
        }
        requestAnimationFrame(step);
    }

    function setupApiLinks(gtw) {
        const apiLinksContainer = document.getElementById('api-links');
        if (!apiLinksContainer) return;
        apiLinksContainer.innerHTML = '';

        if (gtw.links?.length) {
            gtw.links.forEach(link => {
                const a = document.createElement('a');
                a.href = link.url;
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
                a.className = 'inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 hover:bg-cyan-500/15 border border-white/10 hover:border-cyan-400/40 text-slate-300 hover:text-cyan-300 transition-all duration-200';
                a.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-cyan-400"></span><span>${escapeHtml(link.name)}</span>`;
                apiLinksContainer.appendChild(a);
            });
        }
    }

    function setupCategoryFilters(categories) {
        const container = document.getElementById('category-filters');
        if (!container) return;
        container.innerHTML = '';

        const allBtn = document.createElement('button');
        allBtn.className = 'cat-pill active';
        allBtn.textContent = `All (${categories.reduce((t, c) => t + c.items.length, 0)})`;
        allBtn.addEventListener('click', () => {
            activeCategory = 'ALL';
            updateActivePill(allBtn);
            applyFilters();
        });
        container.appendChild(allBtn);

        categories.forEach(cat => {
            const btn = document.createElement('button');
            btn.className = 'cat-pill';
            btn.textContent = `${cat.name} (${cat.items.length})`;
            btn.addEventListener('click', () => {
                activeCategory = cat.name;
                updateActivePill(btn);
                applyFilters();
            });
            container.appendChild(btn);
        });

        function updateActivePill(selected) {
            container.querySelectorAll('.cat-pill').forEach(p => p.classList.remove('active'));
            selected.classList.add('active');
        }
    }

    function applyFilters() {
        const searchInput = document.getElementById('api-search');
        const term = (searchInput?.value || '').toLowerCase().trim();
        renderEndpoints(allCategoriesData, term);
    }

    function renderEndpoints(categories, searchTerm) {
        const apiContent = document.getElementById('api-content');
        const emptyState = document.getElementById('empty-state');
        const searchMeta = document.getElementById('search-meta');
        if (!apiContent) return;

        apiContent.innerHTML = '';
        let totalVisible = 0;
        let cardDelayCounter = 0;

        categories.forEach(category => {
            if (activeCategory !== 'ALL' && category.name !== activeCategory) return;

            const items = category.items
                .map(itemData => {
                    const itemName = Object.keys(itemData)[0];
                    return { name: itemName, ...itemData[itemName] };
                })
                .filter(item => {
                    if (!searchTerm) return true;
                    return (
                        (item.name || '').toLowerCase().includes(searchTerm) ||
                        (item.desc || '').toLowerCase().includes(searchTerm) ||
                        (item.path || '').toLowerCase().includes(searchTerm) ||
                        (category.name || '').toLowerCase().includes(searchTerm)
                    );
                })
                .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

            if (!items.length) return;
            totalVisible += items.length;

            const section = document.createElement('section');
            const header = document.createElement('div');
            header.className = 'flex items-center justify-between mb-3.5';
            header.innerHTML = `
                <h3 class="text-lg sm:text-xl font-bold text-white flex items-center gap-2.5">
                    <span class="w-1.5 h-5 rounded-full bg-gradient-to-b from-cyan-400 to-indigo-500"></span>
                    ${escapeHtml(category.name)}
                </h3>
                <span class="text-[11px] font-mono text-slate-400 px-2.5 py-0.5 rounded-full bg-white/5 border border-white/10">
                    ${items.length} endpoint${items.length > 1 ? 's' : ''}
                </span>
            `;
            section.appendChild(header);

            const grid = document.createElement('div');
            grid.className = 'grid grid-cols-1 gap-3';

            items.forEach(item => {
                const card = document.createElement('div');
                card.className = 'api-card flex items-center justify-between gap-4 p-4 sm:px-5 rounded-xl';
                const delay = Math.min(cardDelayCounter * 28, 380);
                card.style.animationDelay = `${delay}ms`;
                cardDelayCounter++;

                const cleanPath = (item.path || '').split('?')[0];

                card.innerHTML = `
                    <div class="flex-grow min-w-0">
                        <div class="flex items-center gap-2 mb-0.5">
                            <span class="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/25 shrink-0">GET</span>
                            <h5 class="text-sm sm:text-base font-bold text-white truncate">${escapeHtml(item.name || 'Unnamed')}</h5>
                        </div>
                        <p class="text-xs text-slate-400 truncate">${escapeHtml(item.desc || 'No description')}</p>
                        <p class="text-[10px] font-mono text-slate-500 truncate mt-1">${escapeHtml(cleanPath)}</p>
                    </div>
                    <button
                        class="btn-glow px-4 py-2 text-xs font-bold font-mono text-white rounded-lg shrink-0 get-api-btn flex items-center gap-1.5"
                        data-api-path="${escapeHtml(item.path || '')}"
                        data-api-name="${escapeHtml(item.name || '')}"
                        data-api-desc="${escapeHtml(item.desc || '')}">
                        <span>TRY</span>
                        <i class="fas fa-arrow-right text-[10px]"></i>
                    </button>
                `;
                grid.appendChild(card);
            });

            section.appendChild(grid);
            apiContent.appendChild(section);
        });

        if (emptyState) {
            emptyState.classList.toggle('hidden', totalVisible > 0);
        }

        if (searchMeta) {
            if (searchTerm || activeCategory !== 'ALL') {
                searchMeta.classList.remove('hidden');
                searchMeta.textContent = `Showing ${totalVisible} endpoint${totalVisible === 1 ? '' : 's'}${searchTerm ? ` for "${searchTerm}"` : ''}`;
            } else {
                searchMeta.classList.add('hidden');
            }
        }
    }

    function setupSearchFunctionality() {
        const searchInput = document.getElementById('api-search');
        const clearBtn = document.getElementById('clear-search');
        if (!searchInput) return;

        searchInput.addEventListener('input', () => {
            if (clearBtn) clearBtn.classList.toggle('hidden', !searchInput.value);
            applyFilters();
        });

        if (clearBtn) {
            clearBtn.addEventListener('click', () => {
                searchInput.value = '';
                clearBtn.classList.add('hidden');
                searchInput.focus();
                applyFilters();
            });
        }

        // "/" shortcut to focus search
        document.addEventListener('keydown', (e) => {
            if (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') {
                e.preventDefault();
                searchInput.focus();
            }
        });
    }

    function setupApiButtonHandlers() {
        document.addEventListener('click', event => {
            const btn = event.target.closest('.get-api-btn');
            if (!btn) return;
            const { apiPath, apiName, apiDesc } = btn.dataset;
            openApiModal(apiName, apiPath, apiDesc);
        });
    }

    function openApiModal(name, endpoint, description) {
        const modal = document.getElementById('api-modal');
        const modalBackdrop = document.getElementById('modal-backdrop');
        const modalCard = document.getElementById('modal-card');
        const closeModalBtn = document.getElementById('close-modal');
        const submitApiBtn = document.getElementById('submit-api');
        const backParamsBtn = document.getElementById('back-params-btn');
        const modalTitle = document.getElementById('modal-title');
        const apiDescription = document.getElementById('api-description');
        const paramsContainer = document.getElementById('params-container');
        const responseContainer = document.getElementById('response-container');
        const responseData = document.getElementById('response-data');
        const responseStatus = document.getElementById('response-status');
        const responseTime = document.getElementById('response-time');
        const urlDisplayWrap = document.getElementById('url-display-wrap');
        const urlDisplayText = document.getElementById('url-display-text');
        const copyUrlBtn = document.getElementById('copy-url-btn');
        const copyResponseBtn = document.getElementById('copy-response-btn');

        let lastRawJson = '';

        responseContainer.classList.add('hidden');
        urlDisplayWrap.classList.add('hidden');
        backParamsBtn.classList.add('hidden');
        copyResponseBtn.classList.add('hidden');
        responseData.innerHTML = '';
        submitApiBtn.classList.remove('hidden');
        paramsContainer.classList.remove('hidden');
        paramsContainer.innerHTML = '';

        modalTitle.textContent = name;
        apiDescription.textContent = description;

        const url = new URL(endpoint, window.location.origin);
        const urlParams = url.search ? url.search.substring(1).split('&') : [];
        const keys = [];

        if (urlParams.length) {
            urlParams.forEach(param => {
                const [key] = param.split('=');
                if (key) keys.push(key);
            });
        } else {
            const matches = endpoint.match(/{([^}]+)}/g);
            if (matches) matches.forEach(m => keys.push(m.replace(/{|}/g, '')));
        }

        if (keys.length) {
            keys.forEach(key => {
                const isOptional = key.startsWith('_');
                const field = document.createElement('div');
                field.innerHTML = `
                    <label for="param-${escapeHtml(key)}" class="block text-xs font-mono text-slate-300 mb-1.5">
                        ${escapeHtml(key)}
                        ${isOptional
                            ? '<span class="text-slate-500 text-[10px]">(optional)</span>'
                            : '<span class="text-cyan-400 text-[10px]">*</span>'}
                    </label>
                    <input type="text" id="param-${escapeHtml(key)}"
                        class="w-full px-3.5 py-2.5 text-sm text-white bg-[#05070e]/80 border border-white/15 focus:outline-none focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 rounded-xl placeholder-slate-600 transition-all"
                        placeholder="Enter ${escapeHtml(key)}..." />
                    <div id="error-${escapeHtml(key)}" class="text-red-400 text-[11px] mt-1 hidden">This field is required</div>
                `;
                paramsContainer.appendChild(field);
            });
        } else {
            paramsContainer.innerHTML = `<div class="p-3 rounded-xl bg-white/[0.03] border border-white/10 text-xs text-slate-400"><i class="fas fa-check-circle text-emerald-400 mr-1.5"></i>No parameters required. Click Execute to test.</div>`;
        }

        modal.classList.remove('hidden');
        document.body.classList.add('noscroll');
        void modal.offsetWidth;
        modal.classList.add('opacity-100');
        modalBackdrop.classList.add('opacity-100');
        modalCard.classList.remove('scale-95', 'translate-y-3', 'opacity-0');
        modalCard.classList.add('scale-100', 'translate-y-0', 'opacity-100');

        const closeModal = () => {
            modal.classList.remove('opacity-100');
            modalBackdrop.classList.remove('opacity-100');
            modalCard.classList.add('scale-95', 'translate-y-3', 'opacity-0');
            modalCard.classList.remove('scale-100', 'translate-y-0', 'opacity-100');
            setTimeout(() => {
                modal.classList.add('hidden');
                document.body.classList.remove('noscroll');
            }, 260);
        };

        closeModalBtn.onclick = closeModal;
        modalBackdrop.onclick = closeModal;

        const onEsc = (e) => {
            if (e.key === 'Escape') {
                closeModal();
                document.removeEventListener('keydown', onEsc);
            }
        };
        document.addEventListener('keydown', onEsc);

        backParamsBtn.onclick = () => {
            paramsContainer.classList.remove('hidden');
            submitApiBtn.classList.remove('hidden');
            backParamsBtn.classList.add('hidden');
            responseContainer.classList.add('hidden');
            urlDisplayWrap.classList.add('hidden');
        };

        copyUrlBtn.onclick = () => copyText(urlDisplayText.textContent, 'Request URL copied!');
        copyResponseBtn.onclick = () => copyText(lastRawJson, 'Response JSON copied!');

        submitApiBtn.onclick = async () => {
            let isValid = true;
            const inputs = paramsContainer.querySelectorAll('input');
            inputs.forEach(input => {
                const paramName = input.id.replace('param-', '');
                const errEl = document.getElementById(`error-${paramName}`);
                input.classList.remove('input-shake');
                if (errEl) errEl.classList.add('hidden');

                if (!paramName.startsWith('_') && input.value.trim() === '') {
                    isValid = false;
                    if (errEl) errEl.classList.remove('hidden');
                    void input.offsetWidth;
                    input.classList.add('input-shake');
                }
            });
            if (!isValid) return;

            let apiUrl = endpoint;
            inputs.forEach(input => {
                const paramName = input.id.replace('param-', '');
                const paramValue = input.value;
                if (paramName.startsWith('_') && paramValue === '') return;

                if (apiUrl.includes(`{${paramName}}`)) {
                    apiUrl = apiUrl.replace(`{${paramName}}`, encodeURIComponent(paramValue));
                } else {
                    const urlObj = new URL(apiUrl, window.location.origin);
                    urlObj.searchParams.set(paramName, paramValue);
                    apiUrl = urlObj.pathname + urlObj.search;
                }
            });

            const fullUrl = new URL(apiUrl, window.location.origin).href;
            urlDisplayText.textContent = fullUrl;
            urlDisplayWrap.classList.remove('hidden');
            paramsContainer.classList.add('hidden');
            submitApiBtn.classList.add('hidden');
            backParamsBtn.classList.remove('hidden');
            responseContainer.classList.remove('hidden');
            copyResponseBtn.classList.add('hidden');
            responseData.innerHTML = `<div class="flex items-center justify-center gap-2.5 py-6 text-cyan-300"><i class="fas fa-circle-notch fa-spin"></i><span>Fetching response...</span></div>`;

            const startTime = performance.now();
            try {
                const response = await fetch(apiUrl, { method: 'GET' });
                const duration = Math.round(performance.now() - startTime);

                responseStatus.textContent = response.status;
                if (response.ok) {
                    responseStatus.className = 'px-2.5 py-0.5 text-[11px] font-mono font-semibold bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 rounded-md';
                } else if (response.status >= 400 && response.status < 500) {
                    responseStatus.className = 'px-2.5 py-0.5 text-[11px] font-mono font-semibold bg-amber-500/15 border border-amber-400/30 text-amber-300 rounded-md';
                } else {
                    responseStatus.className = 'px-2.5 py-0.5 text-[11px] font-mono font-semibold bg-red-500/15 border border-red-400/30 text-red-300 rounded-md';
                }
                responseTime.textContent = `${duration}ms`;

                const contentType = response.headers.get('content-type') || '';

                if (
                    contentType.includes('image/') ||
                    contentType.includes('video/') ||
                    contentType.includes('audio/') ||
                    contentType.includes('application/octet-stream')
                ) {
                    const blob = await response.blob();
                    const objectUrl = URL.createObjectURL(blob);

                    if (contentType.includes('image/')) {
                        responseData.innerHTML = `<img src="${objectUrl}" alt="Response Image" class="max-w-full h-auto rounded-lg mx-auto" />`;
                    } else if (contentType.includes('video/')) {
                        responseData.innerHTML = `<video controls class="max-w-full rounded-lg"><source src="${objectUrl}" type="${contentType}"></video>`;
                    } else if (contentType.includes('audio/')) {
                        responseData.innerHTML = `<audio controls class="w-full"><source src="${objectUrl}" type="${contentType}"></audio>`;
                    } else {
                        responseData.innerHTML = `
                            <div class="text-center p-4">
                                <p class="mb-3 text-slate-300">Binary data received (${blob.size} bytes)</p>
                                <a href="${objectUrl}" download="response-data" class="inline-block btn-glow px-4 py-2 text-white rounded-lg text-xs">Download File</a>
                            </div>`;
                    }
                } else if (contentType.includes('application/json')) {
                    const data = await response.json();
                    lastRawJson = JSON.stringify(data, null, 2);
                    responseData.innerHTML = `<pre class="whitespace-pre-wrap break-words leading-relaxed">${syntaxHighlightJson(lastRawJson)}</pre>`;
                    copyResponseBtn.classList.remove('hidden');
                } else {
                    const text = await response.text();
                    lastRawJson = text;
                    responseData.innerHTML = `<pre class="whitespace-pre-wrap break-words">${escapeHtml(text)}</pre>`;
                    copyResponseBtn.classList.remove('hidden');
                }
            } catch (error) {
                const duration = Math.round(performance.now() - startTime);
                responseStatus.textContent = 'ERR';
                responseStatus.className = 'px-2.5 py-0.5 text-[11px] font-mono font-semibold bg-red-500/15 border border-red-400/30 text-red-300 rounded-md';
                responseTime.textContent = `${duration}ms`;
                responseData.innerHTML = `<pre class="text-red-400">${escapeHtml(error.message)}</pre>`;
            }
        };
    }

    function initBackgroundParticles() {
        const canvas = document.getElementById('bg-canvas');
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        let w, h;

        const resize = () => {
            w = canvas.width = window.innerWidth;
            h = canvas.height = window.innerHeight;
        };
        resize();
        window.addEventListener('resize', resize);

        const count = Math.min(48, Math.floor(window.innerWidth / 28));
        const particles = Array.from({ length: count }, () => ({
            x: Math.random() * w,
            y: Math.random() * h,
            vx: (Math.random() - 0.5) * 0.4,
            vy: (Math.random() - 0.5) * 0.4,
            r: Math.random() * 1.8 + 0.8
        }));

        function draw() {
            ctx.clearRect(0, 0, w, h);
            for (let i = 0; i < particles.length; i++) {
                const p = particles[i];
                p.x += p.vx;
                p.y += p.vy;
                if (p.x < 0 || p.x > w) p.vx *= -1;
                if (p.y < 0 || p.y > h) p.vy *= -1;

                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(34, 211, 238, 0.5)';
                ctx.fill();

                for (let j = i + 1; j < particles.length; j++) {
                    const q = particles[j];
                    const dist = Math.hypot(p.x - q.x, p.y - q.y);
                    if (dist < 125) {
                        ctx.beginPath();
                        ctx.moveTo(p.x, p.y);
                        ctx.lineTo(q.x, q.y);
                        ctx.strokeStyle = `rgba(99, 102, 241, ${(1 - dist / 125) * 0.2})`;
                        ctx.lineWidth = 0.7;
                        ctx.stroke();
                    }
                }
            }
            requestAnimationFrame(draw);
        }
        draw();
    }
});
