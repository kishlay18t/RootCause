/**
 * Shared layout component for RootCause
 * Injects consistent Spruce header band, institutional footer, and help drawer.
 */

// 24px SVG brand mark: one line forking into three small circles, one of them gold (#E0A526)
export const BRAND_SVG = `
<svg class="brand-mark" width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <path d="M12 21V13M12 13L6 8M12 13V6M12 13L18 8" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="6" cy="7" r="2.5" fill="#E3EDEC" stroke="#FFFFFF" stroke-width="1"/>
    <circle cx="12" cy="5" r="2.5" fill="#E3EDEC" stroke="#FFFFFF" stroke-width="1"/>
    <circle cx="18" cy="7" r="3" fill="#E0A526" stroke="#FFFFFF" stroke-width="1.2"/>
</svg>
`;

export function initLayout({ activeNav = '' } = {}) {
    let token = null;
    let user = null;
    try {
        token = localStorage.getItem('rc_token');
        const userStr = localStorage.getItem('rc_user');
        if (userStr) user = JSON.parse(userStr);
    } catch (e) {
        // localStorage gracefully handled
    }

    // ── Inject Header ──────────────────────────────────────────
    const headerEl = document.getElementById('site-header') || document.querySelector('header.site-header');
    if (headerEl) {
        headerEl.className = 'site-header';
        headerEl.innerHTML = `
            <div class="header-container">
                <a href="${token ? '/bugs.html' : '/'}" class="brand-link" aria-label="RootCause home">
                    ${BRAND_SVG}
                    <span class="brand-wordmark">RootCause</span>
                </a>

                <!-- Desktop Navigation -->
                <nav class="header-nav-desktop" aria-label="Main navigation">
                    <ul class="header-nav">
                        ${token ? `
                            <li><a href="/bugs.html" class="${activeNav === 'bugs' ? 'active' : ''}">Investigations</a></li>
                            <li><a href="/guide.html" class="${activeNav === 'guide' ? 'active' : ''}">User guide</a></li>
                        ` : `
                            <li><a href="/#how-it-works" class="${activeNav === 'how' ? 'active' : ''}">How it works</a></li>
                            <li><a href="/#research" class="${activeNav === 'research' ? 'active' : ''}">Research</a></li>
                            <li><a href="/guide.html" class="${activeNav === 'guide' ? 'active' : ''}">User guide</a></li>
                        `}
                    </ul>
                </nav>

                <!-- Desktop Actions -->
                <div class="header-actions-desktop">
                    ${token ? `
                        <button type="button" class="btn btn-sm btn-ghost" id="open-help-drawer-btn" style="color:#FFFFFF;">Help</button>
                        <div class="header-user">
                            <span>${user?.username ? escapeHtml(user.username) : 'Account'}</span>
                            <button type="button" id="header-logout-btn" aria-label="Sign out">Sign out</button>
                        </div>
                    ` : `
                        <a href="/login.html" class="header-nav-link header-signin-link" style="color:#FFFFFF; text-decoration:none; font-size:var(--text-xs); font-weight:500;">Sign in</a>
                        <a href="/register.html" class="btn-header-cta">Get started</a>
                    `}
                </div>

                <!-- Mobile Menu Button (< 720px) -->
                <button type="button" class="btn-menu-toggle" id="mobile-menu-toggle" aria-expanded="false" aria-controls="mobile-nav-panel" aria-label="Toggle navigation menu">
                    Menu
                </button>
            </div>

            <!-- Mobile Dropdown Panel (< 720px) -->
            <div class="mobile-nav-panel hidden" id="mobile-nav-panel">
                <ul class="mobile-nav-links">
                    ${token ? `
                        <li><a href="/bugs.html" class="${activeNav === 'bugs' ? 'active' : ''}">Investigations</a></li>
                        <li><a href="/guide.html" class="${activeNav === 'guide' ? 'active' : ''}">User guide</a></li>
                        <li><button type="button" class="mobile-menu-item-btn" id="mobile-help-btn">Help</button></li>
                        <li class="mobile-nav-divider"></li>
                        <li class="mobile-user-row">
                            <span>Signed in as <strong>${user?.username ? escapeHtml(user.username) : 'Account'}</strong></span>
                            <button type="button" id="mobile-logout-btn" class="text-link">Sign out</button>
                        </li>
                    ` : `
                        <li><a href="/#how-it-works" class="${activeNav === 'how' ? 'active' : ''}">How it works</a></li>
                        <li><a href="/#research" class="${activeNav === 'research' ? 'active' : ''}">Research</a></li>
                        <li><a href="/guide.html" class="${activeNav === 'guide' ? 'active' : ''}">User guide</a></li>
                        <li class="mobile-nav-divider"></li>
                        <li><a href="/login.html" class="mobile-signin-link">Sign in</a></li>
                        <li><a href="/register.html" class="btn btn-primary" style="width:100%; text-align:center; justify-content:center;">Get started</a></li>
                    `}
                </ul>
            </div>
        `;

        // Mobile menu toggle
        const menuToggle = document.getElementById('mobile-menu-toggle');
        const mobilePanel = document.getElementById('mobile-nav-panel');
        if (menuToggle && mobilePanel) {
            menuToggle.addEventListener('click', () => {
                const isExpanded = menuToggle.getAttribute('aria-expanded') === 'true';
                menuToggle.setAttribute('aria-expanded', !isExpanded);
                mobilePanel.classList.toggle('hidden');
            });
            // Close mobile menu when a nav link is clicked
            mobilePanel.querySelectorAll('a').forEach(link => {
                link.addEventListener('click', () => {
                    menuToggle.setAttribute('aria-expanded', 'false');
                    mobilePanel.classList.add('hidden');
                });
            });
        }

        const handleLogout = () => {
            try {
                localStorage.removeItem('rc_token');
                localStorage.removeItem('rc_user');
            } catch (e) {}
            window.location.replace('/login.html');
        };

        if (token) {
            const logoutBtn = document.getElementById('header-logout-btn');
            if (logoutBtn) logoutBtn.addEventListener('click', handleLogout);
            const mobileLogoutBtn = document.getElementById('mobile-logout-btn');
            if (mobileLogoutBtn) mobileLogoutBtn.addEventListener('click', handleLogout);

            const mobileHelpBtn = document.getElementById('mobile-help-btn');
            if (mobileHelpBtn) {
                mobileHelpBtn.addEventListener('click', () => {
                    if (mobilePanel) mobilePanel.classList.add('hidden');
                    if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
                    const drawer = document.getElementById('help-drawer-overlay');
                    if (drawer) drawer.classList.remove('hidden');
                });
            }
        }
    }

    if (token && user?.username === 'demo' && !document.getElementById('sample-mode-banner')) {
        const banner = document.createElement('div');
        banner.id = 'sample-mode-banner';
        banner.className = 'sample-mode-banner';
        banner.innerHTML = `You are viewing the sample investigation. Changes only affect the sample.
            <button type="button" id="reset-sample-btn">Reset sample</button>
            <a href="/register.html">Create your own account</a>`;
        headerEl?.insertAdjacentElement('afterend', banner);

        document.getElementById('reset-sample-btn')?.addEventListener('click', async () => {
            const button = document.getElementById('reset-sample-btn');
            button.disabled = true;
            button.textContent = 'Resetting…';
            try {
                const response = await fetch('/api/auth/demo/reset', { method: 'POST' });
                const data = await response.json();
                if (!response.ok) throw new Error(data.message || 'Could not reset sample');
                window.location.href = `/investigate.html?id=${data.bugId}`;
            } catch (err) {
                button.disabled = false;
                button.textContent = 'Reset sample';
                alert(err.message);
            }
        });
    }

    // ── Inject Footer ──────────────────────────────────────────
    const footerEl = document.getElementById('site-footer') || document.querySelector('footer.site-footer');
    if (footerEl) {
        footerEl.className = 'site-footer';
        footerEl.innerHTML = `
            <div class="footer-container">
                <div class="footer-credit">
                    RootCause is a mini project for B.Tech Computer Science and Engineering, Lloyd Institute of Engineering &amp; Technology, submitted to Dr. A.P.J. Abdul Kalam Technical University, Uttar Pradesh, Lucknow. Session 2026–27. Submitted by Kishlay Raj. Under the supervision of Ms. Priyanka Rahi, Assistant Professor.
                </div>
                <ul class="footer-links">
                    <li><a href="/guide.html">User guide</a></li>
                    <li><a href="/#how-it-works">How it works</a></li>
                    <li><a href="/#research">Research foundations</a></li>
                    ${token ? `<li><a href="/bugs.html">Your investigations</a></li>` : `<li><a href="/login.html">Sign in</a></li>`}
                </ul>
            </div>
        `;
    }

    // ── Inject Help Drawer ─────────────────────────────────────
    injectHelpDrawer();
}

function injectHelpDrawer() {
    let drawerOverlay = document.getElementById('help-drawer-overlay');
    let lastFocusedElement = null;
    const closeDrawer = () => {
        drawerOverlay.classList.add('hidden');
        lastFocusedElement?.focus();
    };
    const openDrawer = () => {
        lastFocusedElement = document.activeElement;
        drawerOverlay.classList.remove('hidden');
        drawerOverlay.querySelector('#close-help-drawer-btn')?.focus();
    };
    if (!drawerOverlay) {
        drawerOverlay = document.createElement('div');
        drawerOverlay.id = 'help-drawer-overlay';
        drawerOverlay.className = 'help-drawer-overlay hidden';
        drawerOverlay.setAttribute('role', 'dialog');
        drawerOverlay.setAttribute('aria-modal', 'true');
        drawerOverlay.setAttribute('aria-label', 'Help and guidance');

        drawerOverlay.innerHTML = `
            <div class="help-drawer">
                <div class="help-drawer-header">
                    <h3 style="margin:0; font-size:var(--text-md);">Guidance &amp; glossary</h3>
                    <button type="button" class="help-drawer-close" id="close-help-drawer-btn" aria-label="Close help drawer"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M4.5 4.5L13.5 13.5M13.5 4.5L4.5 13.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
                </div>

                <div>
                    <h4 style="font-size:var(--text-base); margin-bottom:8px;">How it works in 4 steps</h4>
                    <ol style="padding-left:20px; margin:0; font-size:var(--text-xs); line-height:1.6;">
                        <li><strong>Report the bug:</strong> State what happened, what you expected, and any error code.</li>
                        <li><strong>Pick ideas to test:</strong> RootCause suggests likely causes with plain-language reasons.</li>
                        <li><strong>Weigh the evidence:</strong> Record tests, logs, or observations and update each idea.</li>
                        <li><strong>Save the case:</strong> When the root cause is confirmed, archive the fix for future bugs.</li>
                    </ol>
                </div>

                <div>
                    <h4 style="font-size:var(--text-base); margin-bottom:8px;">Status meanings</h4>
                    <div style="display:flex; flex-direction:column; gap:8px; font-size:var(--text-xs);">
                        <div><span class="status-chip status-open"><span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="4.5" stroke="currentColor" stroke-width="1.5"/></svg></span> Not tested yet</span> — idea proposed but unverified</div>
                        <div><span class="status-chip status-likely"><span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6L5 8.5L9.5 3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></span> Looks likely</span> — evidence supports this cause</div>
                        <div><span class="status-chip status-ruled-out"><span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 3L9 9M9 3L3 9" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></span> Ruled out</span> — evidence points away from this</div>
                        <div><span class="status-chip status-unclear"><span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="9.5" r="0.8" fill="currentColor"/><path d="M4 4.5C4 3.4 4.9 2.5 6 2.5C7.1 2.5 8 3.4 8 4.5C8 5.4 7.4 5.9 6.8 6.3C6.3 6.7 6 7.1 6 7.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span> Can't tell yet</span> — test was inconclusive</div>
                        <div><span class="status-chip status-root"><span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 11V2M2.5 2.5H9.5L8 5.5L9.5 8.5H2.5" fill="#E0A526" stroke="#17242A" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span> Root cause</span> — confirmed true cause (gold)</div>
                    </div>
                </div>

                <div>
                    <h4 style="font-size:var(--text-base); margin-bottom:8px;">Plain vocabulary</h4>
                    <dl style="margin:0; font-size:var(--text-xs); line-height:1.6;">
                        <dt><strong>Idea (hypothesis):</strong></dt>
                        <dd style="margin:0 0 8px 0; color:var(--ink-muted);">A specific explanation of what might be causing the bug.</dd>
                        <dt><strong>Evidence:</strong></dt>
                        <dd style="margin:0 0 8px 0; color:var(--ink-muted);">Empirical test results, logs, or observations that support or refute an idea.</dd>
                        <dt><strong>Activity notes:</strong></dt>
                        <dd style="margin:0 0 8px 0; color:var(--ink-muted);">Chronological steps taken during your diagnosis.</dd>
                    </dl>
                </div>

                <div style="margin-top:auto; padding-top:16px; border-top:1px solid var(--line); display:flex; flex-direction:column; gap:10px;">
                    <a href="/guide.html" class="btn btn-secondary btn-sm" style="width:100%;">Read full printable guide</a>
                    <button type="button" class="btn btn-ghost btn-sm" id="drawer-tour-btn" style="width:100%; display:none;">Take the guided tour</button>
                </div>
            </div>
        `;
        document.body.appendChild(drawerOverlay);

        const closeBtn = document.getElementById('close-help-drawer-btn');
        closeBtn.addEventListener('click', closeDrawer);

        drawerOverlay.addEventListener('click', (e) => {
            if (e.target === drawerOverlay) closeDrawer();
        });

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && !drawerOverlay.classList.contains('hidden')) {
                closeDrawer();
            }
            if (e.key === 'Tab' && !drawerOverlay.classList.contains('hidden')) {
                const focusable = [...drawerOverlay.querySelectorAll('a, button:not([disabled])')];
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        });
    }

    const openBtn = document.getElementById('open-help-drawer-btn');
    if (openBtn) {
        openBtn.addEventListener('click', () => {
            openDrawer();
        });
    }
}

function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
