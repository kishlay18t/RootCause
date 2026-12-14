/**
 * api.js — shared fetch helpers for RootCause frontend
 *
 * Exported utilities:
 *   requireAuth()              — redirect to /login.html if not logged in; returns token
 *   apiGet(url, token)         — GET + JSON + auth header
 *   apiPost(url, token, body)  — POST + JSON + auth header
 *   apiPatch(url, token, body) — PATCH + JSON + auth header
 *   formatDate(iso)            — "28 Oct 2026, 12:34 pm"
 *   statusChip(status, type)   — HTML string with icon + plain-language word
 */

export function requireAuth() {
    let token = null;
    try {
        token = localStorage.getItem('rc_token');
    } catch (e) {
        // localStorage not available
    }

    if (!token) {
        window.location.replace('/login.html');
        return null;
    }
    return token;
}

async function apiFetch(url, token, options = {}) {
    const res = await fetch(url, {
        ...options,
        headers: {
            'Content-Type': 'application/json',
            ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
            ...(options.headers || {})
        }
    });

    if (res.status === 401) {
        // Token expired or invalid — clear storage and redirect to login
        try {
            localStorage.removeItem('rc_token');
            localStorage.removeItem('rc_user');
        } catch (e) {}
        window.location.replace('/login.html');
        throw new Error('Session expired. Please sign in again.');
    }

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
        const err = new Error(data.message || `HTTP ${res.status}`);
        err.status = res.status;
        err.data   = data;
        throw err;
    }

    return data;
}

export function apiGet(url, token) {
    return apiFetch(url, token, { method: 'GET' });
}

export function apiPost(url, token, body) {
    return apiFetch(url, token, { method: 'POST', body: JSON.stringify(body) });
}

export function apiPatch(url, token, body) {
    return apiFetch(url, token, { method: 'PATCH', body: JSON.stringify(body) });
}

export function formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('en-IN', {
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit'
    });
}

/**
 * Inline SVG icons for statuses — renders identically across all operating systems.
 */
export const STATUS_SVGS = {
    OPEN: `<span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="6" r="4.5" stroke="currentColor" stroke-width="1.5"/></svg></span>`,
    LIKELY: `<span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 6L5 8.5L9.5 3.5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`,
    RULED_OUT: `<span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M3 3L9 9M9 3L3 9" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg></span>`,
    UNCLEAR: `<span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><circle cx="6" cy="9.5" r="0.8" fill="currentColor"/><path d="M4 4.5C4 3.4 4.9 2.5 6 2.5C7.1 2.5 8 3.4 8 4.5C8 5.4 7.4 5.9 6.8 6.3C6.3 6.7 6 7.1 6 7.8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg></span>`,
    ROOT: `<span class="chip-icon" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12" fill="none"><path d="M2.5 11V2M2.5 2.5H9.5L8 5.5L9.5 8.5H2.5" fill="#E0A526" stroke="#17242A" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`
};

/**
 * Status chips (Section 2 & 3 of design brief)
 * Always icon + plain language word. Never color alone.
 */
export function statusChip(status, type = 'hyp') {
    if (type === 'hyp') {
        switch (status) {
            case 'OPEN':
                return `<span class="status-chip status-open">${STATUS_SVGS.OPEN} Not tested yet</span>`;
            case 'SUPPORTED':
                return `<span class="status-chip status-likely">${STATUS_SVGS.LIKELY} Looks likely</span>`;
            case 'REJECTED':
                return `<span class="status-chip status-ruled-out">${STATUS_SVGS.RULED_OUT} Ruled out</span>`;
            case 'INCONCLUSIVE':
                return `<span class="status-chip status-unclear">${STATUS_SVGS.UNCLEAR} Can't tell yet</span>`;
            case 'CONFIRMED':
                return `<span class="status-chip status-root">${STATUS_SVGS.ROOT} Root cause</span>`;
            default:
                return `<span class="status-chip status-open">${escapeHtml(status)}</span>`;
        }
    } else {
        // Bug stage
        const formatted = {
            REPORTED: 'Reported',
            INVESTIGATING: 'Investigating',
            RESOLVED: 'Resolved',
            CLOSED: 'Closed'
        }[status] || status;
        return `<span class="status-chip status-stage">${escapeHtml(formatted)}</span>`;
    }
}

// Backward compatibility alias for any existing callers
export const statusBadge = statusChip;

export const api = {
    getToken: () => {
        try { return localStorage.getItem('rc_token'); } catch (e) { return null; }
    },
    getUser: () => {
        try { return JSON.parse(localStorage.getItem('rc_user')); } catch (e) { return null; }
    },
    getBugs: () => {
        const token = requireAuth();
        return apiGet('/api/bugs', token);
    },
    getBug: (id) => {
        const token = requireAuth();
        return apiGet(`/api/bugs/${id}`, token);
    },
    createBug: (payload) => {
        const token = requireAuth();
        return apiPost('/api/bugs', token, payload);
    },
    updateBug: (id, payload) => {
        const token = requireAuth();
        return apiPatch(`/api/bugs/${id}`, token, payload);
    }
};

function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

