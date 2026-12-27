/**
 * DriveEase — Shared API Client, Pricing, Date, SVG & UI Utilities
 * Communicates with the Ruby + SQLite REST backend (/api/*) while persisting
 * UI theme and auth token cleanly in localStorage.
 */
(() => {
  'use strict';

  const STORAGE_KEYS = {
    TOKEN: 'vrs_token',
    SESSION: 'vrs_session',
    THEME: 'vrs_theme'
  };

  const COUPONS = {
    SAVE10: { code: 'SAVE10', rate: 0.10, label: '10% Off (SAVE10)' },
    FIRST20: { code: 'FIRST20', rate: 0.20, label: '20% Off (FIRST20)' },
    WEEKEND15: { code: 'WEEKEND15', rate: 0.15, label: '15% Off (WEEKEND15)' }
  };

  const GST_RATE = 0.18;

  /**
   * Generates a crisp offline-ready SVG illustration data URI for any vehicle type.
   */
  function createVehicleSvg(type, color = '#2563eb', name = '') {
    const safeColor = /^#[0-9a-fA-F]{3,6}$/.test(color) ? color : '#2563eb';
    const label = String(name || type).slice(0, 24).replace(/[<>&"']/g, '');

    const silhouettes = {
      Car: `
        <path d="M58 122 L76 88 Q84 76 100 76 L195 76 Q214 76 228 92 L254 114 Q266 118 268 128 L268 142 Q268 148 260 148 L56 148 Q48 148 48 140 L48 128 Q48 122 58 122 Z" fill="${safeColor}"/>
        <path d="M88 86 L104 82 L188 82 L212 104 L82 104 Z" fill="#e2e8f0" opacity="0.92"/>
        <line x1="146" y1="82" x2="146" y2="104" stroke="#64748b" stroke-width="3"/>
        <circle cx="96" cy="148" r="21" fill="#0f172a"/><circle cx="96" cy="148" r="10" fill="#cbd5e1"/>
        <circle cx="222" cy="148" r="21" fill="#0f172a"/><circle cx="222" cy="148" r="10" fill="#cbd5e1"/>
      `,
      SUV: `
        <path d="M48 118 L60 76 Q66 66 82 66 L216 66 Q228 66 238 82 L262 112 Q272 116 272 128 L272 144 Q272 150 264 150 L50 150 Q42 150 42 142 L42 126 Q42 118 48 118 Z" fill="${safeColor}"/>
        <path d="M74 74 L132 74 L132 104 L64 104 Z" fill="#e2e8f0" opacity="0.92"/>
        <path d="M142 74 L210 74 L230 104 L142 104 Z" fill="#e2e8f0" opacity="0.92"/>
        <rect x="86" y="59" width="110" height="5" rx="2.5" fill="#334155"/>
        <circle cx="92" cy="150" r="24" fill="#0f172a"/><circle cx="92" cy="150" r="11" fill="#cbd5e1"/>
        <circle cx="224" cy="150" r="24" fill="#0f172a"/><circle cx="224" cy="150" r="11" fill="#cbd5e1"/>
      `,
      Van: `
        <path d="M44 68 Q44 58 56 58 L224 58 Q242 58 254 84 L268 114 L268 146 Q268 152 260 152 L48 152 Q40 152 40 144 L44 68 Z" fill="${safeColor}"/>
        <rect x="60" y="72" width="46" height="32" rx="4" fill="#e2e8f0" opacity="0.92"/>
        <rect x="114" y="72" width="46" height="32" rx="4" fill="#e2e8f0" opacity="0.92"/>
        <path d="M168 72 L224 72 L242 104 L168 104 Z" fill="#e2e8f0" opacity="0.92"/>
        <circle cx="90" cy="152" r="22" fill="#0f172a"/><circle cx="90" cy="152" r="10" fill="#cbd5e1"/>
        <circle cx="224" cy="152" r="22" fill="#0f172a"/><circle cx="224" cy="152" r="10" fill="#cbd5e1"/>
      `,
      Bike: `
        <circle cx="88" cy="144" r="26" fill="none" stroke="#0f172a" stroke-width="9"/>
        <circle cx="88" cy="144" r="9" fill="#94a3b8"/>
        <circle cx="228" cy="144" r="26" fill="none" stroke="#0f172a" stroke-width="9"/>
        <circle cx="228" cy="144" r="9" fill="#94a3b8"/>
        <path d="M88 144 L132 102 L182 102 L228 144" fill="none" stroke="#334155" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M124 94 Q156 80 186 92 L198 108 L138 112 Z" fill="${safeColor}"/>
        <path d="M180 86 L204 74 L214 82" fill="none" stroke="#0f172a" stroke-width="6" stroke-linecap="round"/>
      `,
      Scooter: `
        <circle cx="94" cy="148" r="21" fill="#0f172a"/><circle cx="94" cy="148" r="9" fill="#cbd5e1"/>
        <circle cx="220" cy="148" r="21" fill="#0f172a"/><circle cx="220" cy="148" r="9" fill="#cbd5e1"/>
        <path d="M72 132 Q74 102 118 104 L134 128 L178 128 L194 74 L208 74 L218 136 Q190 144 176 144 L92 144 Z" fill="${safeColor}"/>
        <path d="M188 74 L214 68" stroke="#0f172a" stroke-width="6" stroke-linecap="round"/>
        <rect x="88" y="96" width="44" height="10" rx="5" fill="#1e293b"/>
      `
    };

    const bodyShape = silhouettes[type] || silhouettes.Car;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200" width="320" height="200">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#f1f5f9"/>
          <stop offset="100%" stop-color="#dbeafe"/>
        </linearGradient>
      </defs>
      <rect width="320" height="200" fill="url(#bg)"/>
      <ellipse cx="160" cy="172" rx="115" ry="9" fill="#94a3b8" opacity="0.35"/>
      ${bodyShape}
      <text x="16" y="188" font-family="system-ui, sans-serif" font-size="11" font-weight="700" fill="#475569">${label}</text>
    </svg>`;

    return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
  }

  function hydrateVehicle(v) {
    if (!v) return null;
    return {
      ...v,
      image: v.image || createVehicleSvg(v.type, v.color, v.name)
    };
  }

  /**
   * Date helpers using UTC midnight math to prevent timezone drift.
   */
  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function addDaysISO(iso, days) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d + days));
    return dt.toISOString().slice(0, 10);
  }

  function diffDays(startIso, endIso) {
    if (!startIso || !endIso) return 0;
    const [y1, m1, d1] = startIso.split('-').map(Number);
    const [y2, m2, d2] = endIso.split('-').map(Number);
    if (!y1 || !y2) return 0;
    const t1 = Date.UTC(y1, m1 - 1, d1);
    const t2 = Date.UTC(y2, m2 - 1, d2);
    return Math.round((t2 - t1) / 86400000);
  }

  function formatDate(iso) {
    if (!iso) return '—';
    const [y, m, d] = iso.split('-').map(Number);
    if (!y || !m || !d) return iso;
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'UTC'
    });
  }

  function formatCurrency(amount) {
    const num = Number(amount) || 0;
    return `₹${Math.round(num).toLocaleString('en-IN')}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /**
   * Safe localStorage wrapper for session token & theme
   */
  const StorageHelper = {
    getRaw(key, fallback = null) {
      try {
        const val = localStorage.getItem(key);
        return val === null ? fallback : val;
      } catch (_) {
        return fallback;
      }
    },
    setRaw(key, value) {
      try {
        localStorage.setItem(key, value);
      } catch (_) {
        // Ignore storage write errors
      }
    },
    getJson(key, fallback = null) {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) return fallback;
        return JSON.parse(raw);
      } catch (_) {
        this.remove(key);
        return fallback;
      }
    },
    setJson(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (_) {
        // Ignore storage write errors
      }
    },
    remove(key) {
      try {
        localStorage.removeItem(key);
      } catch (_) {
        // Ignore storage removal errors
      }
    }
  };

  /**
   * HTTP API client communicating with Ruby + SQLite backend
   */
  async function apiRequest(path, options = {}) {
    const token = StorageHelper.getRaw(STORAGE_KEYS.TOKEN, '');
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {})
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
      headers['X-Auth-Token'] = token;
    }

    const fetchOptions = {
      method: options.method || 'GET',
      credentials: 'same-origin',
      headers
    };
    if (options.body !== undefined) {
      fetchOptions.body = JSON.stringify(options.body);
    }

    const response = await fetch(path, fetchOptions);
    let data = {};
    try {
      data = await response.json();
    } catch (_) {
      data = {};
    }

    if (!response.ok) {
      const err = new Error(data.error || `Request failed (${response.status})`);
      err.status = response.status;
      err.data = data;
      throw err;
    }

    return data;
  }

  /**
   * Backend-backed DataStore repository
   */
  const DataStore = {
    getToken() {
      return StorageHelper.getRaw(STORAGE_KEYS.TOKEN, '');
    },
    getSession() {
      const token = this.getToken();
      if (!token) return null;
      const user = StorageHelper.getJson(STORAGE_KEYS.SESSION, null);
      if (!user || typeof user.userId !== 'string') return null;
      return user;
    },
    setAuth(token, user) {
      StorageHelper.setRaw(STORAGE_KEYS.TOKEN, token);
      StorageHelper.setJson(STORAGE_KEYS.SESSION, user);
    },
    clearSession() {
      StorageHelper.remove(STORAGE_KEYS.TOKEN);
      StorageHelper.remove(STORAGE_KEYS.SESSION);
    },

    async login(identifier, password) {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: { identifier, password }
      });
      this.setAuth(data.token, data.user);
      return data.user;
    },

    async register(payload) {
      const data = await apiRequest('/api/auth/register', {
        method: 'POST',
        body: payload
      });
      this.setAuth(data.token, data.user);
      return data.user;
    },

    async logout() {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } catch (_) {
        // Always clear local auth state even if network call fails
      }
      this.clearSession();
    },

    async fetchCurrentUser() {
      if (!this.getToken()) return null;
      try {
        const data = await apiRequest('/api/auth/me');
        StorageHelper.setJson(STORAGE_KEYS.SESSION, data.user);
        return data.user;
      } catch (err) {
        if (err.status === 401) {
          this.clearSession();
          return null;
        }
        throw err;
      }
    },

    async fetchVehicles(filters = {}) {
      const params = new URLSearchParams();
      if (filters.q) params.set('q', filters.q);
      if (filters.type && filters.type !== 'All') params.set('type', filters.type);
      if (filters.fuel && filters.fuel !== 'All') params.set('fuel', filters.fuel);
      if (filters.maxPrice && filters.maxPrice !== 'all') params.set('maxPrice', filters.maxPrice);
      if (filters.available) params.set('available', 'true');
      if (filters.sort) params.set('sort', filters.sort);

      const qs = params.toString();
      const data = await apiRequest(qs ? `/api/vehicles?${qs}` : '/api/vehicles');
      return (data.vehicles || []).map(hydrateVehicle);
    },

    async fetchVehicleById(id) {
      const data = await apiRequest(`/api/vehicles/${encodeURIComponent(id)}`);
      return {
        vehicle: hydrateVehicle(data.vehicle),
        bookedRanges: data.bookedRanges || []
      };
    },

    async createVehicle(payload) {
      const data = await apiRequest('/api/vehicles', {
        method: 'POST',
        body: payload
      });
      return hydrateVehicle(data.vehicle);
    },

    async updateVehicle(id, payload) {
      const data = await apiRequest(`/api/vehicles/${encodeURIComponent(id)}`, {
        method: 'PUT',
        body: payload
      });
      return hydrateVehicle(data.vehicle);
    },

    async deleteVehicle(id) {
      return apiRequest(`/api/vehicles/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
    },

    async fetchBookings(options = {}) {
      const params = new URLSearchParams();
      if (options.scope) params.set('scope', options.scope);
      if (options.status && options.status !== 'All') params.set('status', options.status);
      const qs = params.toString();
      const data = await apiRequest(qs ? `/api/bookings?${qs}` : '/api/bookings');
      return data.bookings || [];
    },

    async createBooking(payload) {
      const data = await apiRequest('/api/bookings', {
        method: 'POST',
        body: payload
      });
      return data.booking;
    },

    async cancelBooking(id) {
      const data = await apiRequest(`/api/bookings/${encodeURIComponent(id)}/cancel`, {
        method: 'PATCH'
      });
      return data.booking;
    },

    async updateBookingStatus(id, status) {
      const data = await apiRequest(`/api/bookings/${encodeURIComponent(id)}/status`, {
        method: 'PATCH',
        body: { status }
      });
      return data.booking;
    },

    async fetchAdminStats() {
      return apiRequest('/api/admin/stats');
    }
  };

  /**
   * Checks whether [pickupDate, returnDate) overlaps any active range in bookedRanges.
   */
  function hasDateConflict(bookedRanges, pickupDate, returnDate) {
    if (!Array.isArray(bookedRanges)) return null;
    return (
      bookedRanges.find((r) => pickupDate < r.returnDate && returnDate > r.pickupDate) || null
    );
  }

  /**
   * Computes itemized rental pricing with coupon discount + 18% GST.
   */
  function calculatePricing(ratePerDay, days, couponCode = '') {
    const safeDays = Math.max(0, Number(days) || 0);
    const rate = Math.max(0, Number(ratePerDay) || 0);
    const subtotal = safeDays * rate;
    const normalizedCode = String(couponCode || '').trim().toUpperCase();
    const coupon = COUPONS[normalizedCode] || null;
    const discountAmount = coupon ? Math.round(subtotal * coupon.rate) : 0;
    const taxableAmount = Math.max(0, subtotal - discountAmount);
    const gstAmount = Math.round(taxableAmount * GST_RATE);
    const total = taxableAmount + gstAmount;

    return {
      days: safeDays,
      ratePerDay: rate,
      subtotal,
      coupon,
      discountAmount,
      taxableAmount,
      gstAmount,
      total
    };
  }

  /**
   * Toast notification system (replaces native alert)
   */
  function showToast(message, type = 'info') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'toast-container';
      document.body.appendChild(container);
    }

    const icons = {
      success: '✅',
      error: '❌',
      warning: '⚠️',
      info: 'ℹ️'
    };

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.setAttribute('role', 'status');

    const textSpan = document.createElement('span');
    textSpan.textContent = `${icons[type] || icons.info} ${message}`;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => toast.remove());

    toast.appendChild(textSpan);
    toast.appendChild(closeBtn);
    container.appendChild(toast);

    window.setTimeout(() => {
      if (toast.isConnected) toast.remove();
    }, 4000);
  }

  /**
   * Form validation UI helpers
   */
  function setFieldError(inputId, errorId, message) {
    const input = document.getElementById(inputId);
    const errorEl = document.getElementById(errorId);
    if (input) {
      input.classList.toggle('is-invalid', Boolean(message));
    }
    if (errorEl) {
      errorEl.textContent = message || '';
    }
  }

  function clearFormErrors(formEl) {
    if (!formEl) return;
    formEl.querySelectorAll('.is-invalid').forEach((el) => el.classList.remove('is-invalid'));
    formEl.querySelectorAll('.form-error').forEach((el) => {
      el.textContent = '';
    });
  }

  /**
   * Theme management (light / dark)
   */
  function applyTheme(theme) {
    const resolved = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', resolved);
    const btn = document.getElementById('theme-toggle');
    if (btn) {
      btn.textContent = resolved === 'dark' ? '☀️' : '🌙';
      btn.setAttribute('aria-label', resolved === 'dark' ? 'Switch to light mode' : 'Switch to dark mode');
    }
    StorageHelper.setRaw(STORAGE_KEYS.THEME, resolved);
    window.dispatchEvent(new CustomEvent('vrs:themechange', { detail: { theme: resolved } }));
  }

  function initTheme() {
    const savedTheme = StorageHelper.getRaw(STORAGE_KEYS.THEME, 'light');
    applyTheme(savedTheme);

    const toggleBtn = document.getElementById('theme-toggle');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        applyTheme(current === 'dark' ? 'light' : 'dark');
      });
    }
  }

  /**
   * Renders a reusable vehicle card element
   */
  function createVehicleCardElement(vehicle) {
    const hydrated = hydrateVehicle(vehicle);
    const card = document.createElement('article');
    card.className = 'vehicle-card';

    const statusBadge = hydrated.available
      ? '<span class="badge badge-success vehicle-status-tag">Available</span>'
      : '<span class="badge badge-danger vehicle-status-tag">Unavailable</span>';

    const bookAction = hydrated.available
      ? `<a href="booking.html?vehicleId=${encodeURIComponent(hydrated.id)}" class="btn btn-primary btn-sm">Book Now</a>`
      : `<button type="button" class="btn btn-secondary btn-sm" disabled>Unavailable</button>`;

    card.innerHTML = `
      <div class="vehicle-media">
        <img src="${hydrated.image}" alt="${escapeHtml(hydrated.name)}">
        <span class="vehicle-type-tag">${escapeHtml(hydrated.type)}</span>
        ${statusBadge}
      </div>
      <div class="vehicle-body">
        <div class="vehicle-header">
          <h3 class="vehicle-title">${escapeHtml(hydrated.name)}</h3>
          <span class="vehicle-rating" title="Customer rating">★ ${Number(hydrated.rating || 4.8).toFixed(1)}</span>
        </div>
        <p class="vehicle-desc">${escapeHtml(hydrated.description)}</p>
        <div class="vehicle-specs">
          <div class="vehicle-spec-item"><span>Seats</span><strong>${escapeHtml(hydrated.seats)}</strong></div>
          <div class="vehicle-spec-item"><span>Fuel</span><strong>${escapeHtml(hydrated.fuel)}</strong></div>
          <div class="vehicle-spec-item"><span>Gear</span><strong>${escapeHtml(hydrated.transmission)}</strong></div>
        </div>
        <div class="vehicle-footer">
          <div>
            <span class="price-tag">${formatCurrency(hydrated.pricePerDay)}</span>
            <span class="price-unit">/ day</span>
          </div>
          ${bookAction}
        </div>
      </div>
    `;

    return card;
  }

  function getStatusBadgeHtml(status) {
    const map = {
      Confirmed: 'badge-info',
      Completed: 'badge-success',
      Cancelled: 'badge-danger'
    };
    const cls = map[status] || 'badge-neutral';
    return `<span class="badge ${cls}">${escapeHtml(status)}</span>`;
  }

  document.addEventListener('DOMContentLoaded', initTheme);

  window.VRS = {
    STORAGE_KEYS,
    COUPONS,
    GST_RATE,
    StorageHelper,
    DataStore,
    createVehicleSvg,
    todayISO,
    addDaysISO,
    diffDays,
    formatDate,
    formatCurrency,
    escapeHtml,
    hasDateConflict,
    calculatePricing,
    showToast,
    setFieldError,
    clearFormErrors,
    createVehicleCardElement,
    getStatusBadgeHtml
  };
})();
