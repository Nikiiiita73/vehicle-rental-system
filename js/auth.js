/**
 * DriveEase — Authentication, Backend Session Validation, Page Protection & Navbar Shell
 */
(() => {
  'use strict';

  const { DataStore, showToast, setFieldError, clearFormErrors, escapeHtml } = window.VRS;

  function getCurrentUser() {
    return DataStore.getSession();
  }

  /**
   * Protects pages by checking local token and verifying with GET /api/auth/me.
   */
  async function requireAuth(requiredRole = null) {
    const currentFile = window.location.pathname.split('/').pop() || 'index.html';
    const currentWithQuery = `${currentFile}${window.location.search}`;

    if (!DataStore.getToken()) {
      window.location.replace(`login.html?redirect=${encodeURIComponent(currentWithQuery)}&reason=auth`);
      return null;
    }

    let user = null;
    try {
      user = await DataStore.fetchCurrentUser();
    } catch (_) {
      user = getCurrentUser();
    }

    if (!user) {
      window.location.replace(`login.html?redirect=${encodeURIComponent(currentWithQuery)}&reason=auth`);
      return null;
    }

    if (requiredRole && user.role !== requiredRole) {
      window.location.replace('index.html?reason=forbidden');
      return null;
    }

    renderNavAuth(user);
    return user;
  }

  async function logout() {
    await DataStore.logout();
    showToast('You have been signed out.', 'info');
    window.setTimeout(() => {
      window.location.href = 'index.html';
    }, 300);
  }

  function renderNavAuth(session) {
    const adminLink = document.getElementById('nav-admin');
    if (adminLink) {
      adminLink.classList.toggle('hidden', !(session && session.role === 'admin'));
    }

    const authArea = document.getElementById('nav-auth-area');
    if (!authArea) return;

    if (session) {
      const initial = (session.name || session.username || 'U').charAt(0).toUpperCase();
      const roleLabel = session.role === 'admin' ? 'Admin' : 'Member';
      authArea.innerHTML = `
        <div style="display: flex; align-items: center; gap: 0.45rem;">
          <span class="user-pill" title="${escapeHtml(session.email)} (${roleLabel})">
            <span class="user-avatar">${escapeHtml(initial)}</span>
            <span class="user-name-text">${escapeHtml(session.name.split(' ')[0])}</span>
          </span>
          <button type="button" class="btn btn-secondary btn-sm" id="logout-btn">Logout</button>
        </div>
      `;
      const logoutBtn = document.getElementById('logout-btn');
      if (logoutBtn) logoutBtn.addEventListener('click', logout);
    } else {
      authArea.innerHTML = '<a href="login.html" class="btn btn-primary btn-sm">Sign In</a>';
    }
  }

  function initNavbar() {
    const page = document.body.dataset.page || '';
    const session = getCurrentUser();

    document.querySelectorAll('.nav-link[data-nav]').forEach((link) => {
      link.classList.toggle('active', link.dataset.nav === page);
    });

    renderNavAuth(session);

    // Sync session silently against backend on public pages too
    if (DataStore.getToken() && page !== 'booking' && page !== 'my-bookings' && page !== 'admin') {
      DataStore.fetchCurrentUser()
        .then((verified) => renderNavAuth(verified))
        .catch(() => {});
    }

    const navToggle = document.getElementById('nav-toggle');
    const navMenu = document.getElementById('nav-menu');
    if (navToggle && navMenu) {
      navToggle.addEventListener('click', () => {
        const isOpen = navMenu.classList.toggle('open');
        navToggle.setAttribute('aria-expanded', String(isOpen));
      });
    }

    const params = new URLSearchParams(window.location.search);
    const reason = params.get('reason');
    if (reason === 'auth') {
      showToast('Please sign in to continue.', 'warning');
    } else if (reason === 'forbidden') {
      showToast('Admin access is required for that page.', 'error');
    }
  }

  async function initAuthPage() {
    if (document.body.dataset.page !== 'login') return;

    const params = new URLSearchParams(window.location.search);
    const redirectTarget = params.get('redirect') || '';

    if (DataStore.getToken() && !params.get('switch')) {
      try {
        const existing = await DataStore.fetchCurrentUser();
        if (existing) {
          window.location.replace(
            redirectTarget || (existing.role === 'admin' ? 'admin.html' : 'vehicles.html')
          );
          return;
        }
      } catch (_) {
        // Stay on login page
      }
    }

    const tabLogin = document.getElementById('tab-login');
    const tabRegister = document.getElementById('tab-register');
    const loginForm = document.getElementById('login-form');
    const registerForm = document.getElementById('register-form');

    function switchTab(mode) {
      const isLogin = mode === 'login';
      tabLogin.classList.toggle('active', isLogin);
      tabRegister.classList.toggle('active', !isLogin);
      tabLogin.setAttribute('aria-selected', String(isLogin));
      tabRegister.setAttribute('aria-selected', String(!isLogin));
      loginForm.classList.toggle('hidden', !isLogin);
      registerForm.classList.toggle('hidden', isLogin);
      clearFormErrors(loginForm);
      clearFormErrors(registerForm);
    }

    tabLogin.addEventListener('click', () => switchTab('login'));
    tabRegister.addEventListener('click', () => switchTab('register'));

    const fillUserBtn = document.getElementById('fill-user-demo');
    const fillAdminBtn = document.getElementById('fill-admin-demo');
    if (fillUserBtn) {
      fillUserBtn.addEventListener('click', () => {
        switchTab('login');
        document.getElementById('login-identifier').value = 'alex';
        document.getElementById('login-password').value = 'user123';
      });
    }
    if (fillAdminBtn) {
      fillAdminBtn.addEventListener('click', () => {
        switchTab('login');
        document.getElementById('login-identifier').value = 'admin';
        document.getElementById('login-password').value = 'admin123';
      });
    }

    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(loginForm);

      const identifier = document.getElementById('login-identifier').value.trim();
      const password = document.getElementById('login-password').value;

      let valid = true;
      if (!identifier) {
        setFieldError('login-identifier', 'login-identifier-error', 'Username or email is required.');
        valid = false;
      }
      if (!password) {
        setFieldError('login-password', 'login-password-error', 'Password is required.');
        valid = false;
      }
      if (!valid) return;

      const submitBtn = loginForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      try {
        const user = await DataStore.login(identifier, password);
        showToast(`Welcome back, ${user.name}!`, 'success');
        const destination =
          redirectTarget || (user.role === 'admin' ? 'admin.html' : 'vehicles.html');
        window.setTimeout(() => {
          window.location.href = destination;
        }, 350);
      } catch (err) {
        setFieldError('login-password', 'login-password-error', err.message);
        showToast(err.message, 'error');
        submitBtn.disabled = false;
      }
    });

    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(registerForm);

      const name = document.getElementById('reg-name').value.trim();
      const username = document.getElementById('reg-username').value.trim();
      const email = document.getElementById('reg-email').value.trim();
      const password = document.getElementById('reg-password').value;
      const confirm = document.getElementById('reg-confirm').value;

      let valid = true;
      if (name.length < 2) {
        setFieldError('reg-name', 'reg-name-error', 'Enter your full name (at least 2 characters).');
        valid = false;
      }
      if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
        setFieldError('reg-username', 'reg-username-error', 'Username must be 3-20 letters, numbers, or underscores.');
        valid = false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setFieldError('reg-email', 'reg-email-error', 'Enter a valid email address.');
        valid = false;
      }
      if (password.length < 6) {
        setFieldError('reg-password', 'reg-password-error', 'Password must be at least 6 characters.');
        valid = false;
      }
      if (password !== confirm) {
        setFieldError('reg-confirm', 'reg-confirm-error', 'Passwords do not match.');
        valid = false;
      }
      if (!valid) return;

      const submitBtn = registerForm.querySelector('button[type="submit"]');
      submitBtn.disabled = true;

      try {
        await DataStore.register({ name, username, email, password });
        showToast('Account created! Welcome to DriveEase.', 'success');
        window.setTimeout(() => {
          window.location.href = redirectTarget || 'vehicles.html';
        }, 400);
      } catch (err) {
        const field = err.data && err.data.field;
        if (field === 'username') {
          setFieldError('reg-username', 'reg-username-error', err.message);
        } else if (field === 'email') {
          setFieldError('reg-email', 'reg-email-error', err.message);
        } else {
          showToast(err.message, 'error');
        }
        submitBtn.disabled = false;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    initNavbar();
    initAuthPage();
  });

  window.VRS.Auth = {
    getCurrentUser,
    requireAuth,
    logout
  };
})();
