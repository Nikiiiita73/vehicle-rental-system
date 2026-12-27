/**
 * DriveEase — Home Landing & Vehicles Catalog Filtering/Sorting (Backend API)
 */
(() => {
  'use strict';

  const { DataStore, createVehicleCardElement, escapeHtml, showToast } = window.VRS;

  const CATEGORY_META = [
    { type: 'Car', emoji: '🚗', label: 'Cars' },
    { type: 'SUV', emoji: '🚙', label: 'SUVs' },
    { type: 'Bike', emoji: '🏍️', label: 'Bikes' },
    { type: 'Scooter', emoji: '🛵', label: 'Scooters' },
    { type: 'Van', emoji: '🚐', label: 'Vans' }
  ];

  async function initHomePage() {
    const heroForm = document.getElementById('hero-search-form');
    if (heroForm) {
      heroForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const q = document.getElementById('hero-search-query').value.trim();
        const type = document.getElementById('hero-search-type').value;
        const params = new URLSearchParams();
        if (q) params.set('q', q);
        if (type && type !== 'All') params.set('type', type);
        const queryStr = params.toString();
        window.location.href = queryStr ? `vehicles.html?${queryStr}` : 'vehicles.html';
      });
    }

    try {
      const vehicles = await DataStore.fetchVehicles();

      const totalEl = document.getElementById('hero-total-vehicles');
      if (totalEl) {
        totalEl.textContent = `${vehicles.length}+`;
      }

      const catGrid = document.getElementById('category-grid');
      if (catGrid) {
        catGrid.innerHTML = CATEGORY_META.map((cat) => {
          const count = vehicles.filter((v) => v.type === cat.type).length;
          return `
            <a href="vehicles.html?type=${encodeURIComponent(cat.type)}" class="category-card">
              <div class="category-emoji" aria-hidden="true">${cat.emoji}</div>
              <div class="category-name">${escapeHtml(cat.label)}</div>
              <div class="category-count">${count} vehicle${count === 1 ? '' : 's'}</div>
            </a>
          `;
        }).join('');
      }

      const featuredGrid = document.getElementById('featured-vehicles-grid');
      if (featuredGrid) {
        const featured = vehicles
          .filter((v) => v.available)
          .sort((a, b) => (b.rating || 0) - (a.rating || 0))
          .slice(0, 6);

        featuredGrid.innerHTML = '';
        if (featured.length === 0) {
          featuredGrid.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
              <div class="empty-state-icon">🚘</div>
              <h3>No featured vehicles available right now</h3>
              <p>Check the full fleet page or ask an admin to add vehicles.</p>
            </div>
          `;
        } else {
          featured.forEach((v) => featuredGrid.appendChild(createVehicleCardElement(v)));
        }
      }
    } catch (err) {
      showToast(err.message || 'Could not load vehicles from server.', 'error');
    }
  }

  async function initVehiclesPage() {
    const grid = document.getElementById('vehicles-grid');
    if (!grid) return;

    const searchInput = document.getElementById('filter-search');
    const typeSelect = document.getElementById('filter-type');
    const fuelSelect = document.getElementById('filter-fuel');
    const priceSelect = document.getElementById('filter-price');
    const sortSelect = document.getElementById('filter-sort');
    const availableCheckbox = document.getElementById('filter-available');
    const resetBtn = document.getElementById('reset-filters-btn');
    const resultsCount = document.getElementById('results-count');

    const params = new URLSearchParams(window.location.search);
    if (params.get('q')) searchInput.value = params.get('q');
    if (params.get('type')) typeSelect.value = params.get('type');

    let totalFleetCount = 0;

    async function applyFilters() {
      try {
        const filters = {
          q: searchInput.value.trim(),
          type: typeSelect.value,
          fuel: fuelSelect.value,
          maxPrice: priceSelect.value,
          available: availableCheckbox.checked,
          sort: sortSelect.value
        };

        const filtered = await DataStore.fetchVehicles(filters);
        const isUnfiltered =
          !filters.q &&
          filters.type === 'All' &&
          filters.fuel === 'All' &&
          filters.maxPrice === 'all' &&
          !filters.available;

        if (isUnfiltered || totalFleetCount === 0) {
          const allVehicles = isUnfiltered ? filtered : await DataStore.fetchVehicles();
          totalFleetCount = allVehicles.length;
        }

        resultsCount.textContent = `Showing ${filtered.length} of ${totalFleetCount} vehicles`;
        grid.innerHTML = '';

        if (filtered.length === 0) {
          grid.innerHTML = `
            <div class="empty-state" style="grid-column: 1 / -1;">
              <div class="empty-state-icon">🔍</div>
              <h3>No vehicles match your filters</h3>
              <p>Try clearing your search term or widening the price and fuel filters.</p>
              <button type="button" class="btn btn-primary" id="empty-reset-btn">Reset All Filters</button>
            </div>
          `;
          const emptyResetBtn = document.getElementById('empty-reset-btn');
          if (emptyResetBtn) emptyResetBtn.addEventListener('click', resetFilters);
          return;
        }

        filtered.forEach((v) => grid.appendChild(createVehicleCardElement(v)));
      } catch (err) {
        resultsCount.textContent = 'Failed to load fleet';
        showToast(err.message || 'Unable to fetch vehicles.', 'error');
      }
    }

    function resetFilters() {
      searchInput.value = '';
      typeSelect.value = 'All';
      fuelSelect.value = 'All';
      priceSelect.value = 'all';
      sortSelect.value = 'featured';
      availableCheckbox.checked = false;
      applyFilters();
    }

    let searchTimer = null;
    searchInput.addEventListener('input', () => {
      window.clearTimeout(searchTimer);
      searchTimer = window.setTimeout(applyFilters, 180);
    });

    [typeSelect, fuelSelect, priceSelect, sortSelect, availableCheckbox].forEach((el) => {
      el.addEventListener('change', applyFilters);
    });
    resetBtn.addEventListener('click', resetFilters);

    await applyFilters();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const page = document.body.dataset.page;
    if (page === 'home') initHomePage();
    if (page === 'vehicles') initVehiclesPage();
  });
})();
