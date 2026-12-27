/**
 * DriveEase — Admin Dashboard (Stats, Canvas Chart, Fleet CRUD, Bookings Management via Backend API)
 */
(() => {
  'use strict';

  const {
    DataStore,
    formatDate,
    formatCurrency,
    escapeHtml,
    showToast,
    setFieldError,
    clearFormErrors,
    Auth
  } = window.VRS;

  async function initAdminDashboard() {
    const session = await Auth.requireAuth('admin');
    if (!session) return;

    const statTotalVehicles = document.getElementById('stat-total-vehicles');
    const statAvailableVehicles = document.getElementById('stat-available-vehicles');
    const statTotalBookings = document.getElementById('stat-total-bookings');
    const statCompletedBookings = document.getElementById('stat-completed-bookings');
    const statTotalRevenue = document.getElementById('stat-total-revenue');
    const statActiveRentals = document.getElementById('stat-active-rentals');

    const vehiclesTbody = document.getElementById('admin-vehicles-tbody');
    const bookingsTbody = document.getElementById('admin-bookings-tbody');
    const vehicleSearchInput = document.getElementById('admin-vehicle-search');
    const bookingFilterSelect = document.getElementById('admin-booking-filter');
    const chartCanvas = document.getElementById('bookings-chart');

    const openAddBtn = document.getElementById('open-add-vehicle-btn');
    const vehicleModal = document.getElementById('vehicle-modal');
    const vehicleModalTitle = document.getElementById('vehicle-modal-title');
    const closeVehicleModalBtn = document.getElementById('close-vehicle-modal');
    const cancelVehicleModalBtn = document.getElementById('cancel-vehicle-modal-btn');
    const vehicleForm = document.getElementById('vehicle-form');

    const vfId = document.getElementById('vf-id');
    const vfName = document.getElementById('vf-name');
    const vfType = document.getElementById('vf-type');
    const vfPrice = document.getElementById('vf-price');
    const vfSeats = document.getElementById('vf-seats');
    const vfFuel = document.getElementById('vf-fuel');
    const vfTransmission = document.getElementById('vf-transmission');
    const vfColor = document.getElementById('vf-color');
    const vfDescription = document.getElementById('vf-description');
    const vfAvailable = document.getElementById('vf-available');

    const deleteModal = document.getElementById('delete-modal');
    const deleteModalText = document.getElementById('delete-modal-text');
    const closeDeleteModalBtn = document.getElementById('close-delete-modal');
    const cancelDeleteBtn = document.getElementById('cancel-delete-btn');
    const confirmDeleteBtn = document.getElementById('confirm-delete-btn');

    let pendingDeleteId = null;
    let cachedVehicles = [];
    let cachedBookings = [];
    let cachedStats = null;

    function renderStats() {
      if (!cachedStats) return;
      statTotalVehicles.textContent = String(cachedStats.totalVehicles);
      statAvailableVehicles.textContent = `${cachedStats.availableVehicles} available`;
      statTotalBookings.textContent = String(cachedStats.totalBookings);
      statCompletedBookings.textContent = `${cachedStats.completedBookings} completed`;
      statTotalRevenue.textContent = formatCurrency(cachedStats.totalRevenue);
      statActiveRentals.textContent = String(cachedStats.activeRentals);
    }

    function renderChart() {
      if (!chartCanvas || !cachedStats) return;
      const rect = chartCanvas.parentElement.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(300, rect.width);
      const height = 260;

      chartCanvas.width = width * dpr;
      chartCanvas.height = height * dpr;
      chartCanvas.style.width = `${width}px`;
      chartCanvas.style.height = `${height}px`;

      const ctx = chartCanvas.getContext('2d');
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const styles = getComputedStyle(document.documentElement);
      const textColor = styles.getPropertyValue('--text-muted').trim() || '#475569';
      const gridColor = styles.getPropertyValue('--border').trim() || '#e2e8f0';
      const primaryColor = styles.getPropertyValue('--primary').trim() || '#2563eb';
      const accentColor = styles.getPropertyValue('--accent').trim() || '#06b6d4';

      const data = cachedStats.categoryBreakdown || [];
      if (data.length === 0) return;

      const maxVal = Math.max(4, ...data.map((d) => Math.max(d.bookings, d.fleet)));
      const pad = { top: 20, right: 20, bottom: 38, left: 38 };
      const plotW = width - pad.left - pad.right;
      const plotH = height - pad.top - pad.bottom;

      ctx.strokeStyle = gridColor;
      ctx.fillStyle = textColor;
      ctx.font = '12px system-ui, sans-serif';
      ctx.lineWidth = 1;

      const steps = 4;
      for (let i = 0; i <= steps; i++) {
        const y = pad.top + (plotH / steps) * i;
        const val = Math.round(maxVal - (maxVal / steps) * i);
        ctx.beginPath();
        ctx.moveTo(pad.left, y);
        ctx.lineTo(width - pad.right, y);
        ctx.stroke();
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(val), pad.left - 8, y);
      }

      const groupW = plotW / data.length;
      const barW = Math.min(28, Math.max(12, groupW * 0.24));
      const gap = 6;

      data.forEach((d, idx) => {
        const centerX = pad.left + groupW * idx + groupW / 2;

        const bh = (d.bookings / maxVal) * plotH;
        const bx = centerX - barW - gap / 2;
        const by = pad.top + plotH - bh;
        ctx.fillStyle = primaryColor;
        ctx.fillRect(bx, by, barW, bh);

        ctx.fillStyle = textColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        ctx.fillText(String(d.bookings), bx + barW / 2, by - 3);

        const fh = (d.fleet / maxVal) * plotH;
        const fx = centerX + gap / 2;
        const fy = pad.top + plotH - fh;
        ctx.fillStyle = accentColor;
        ctx.fillRect(fx, fy, barW, fh);

        ctx.fillStyle = textColor;
        ctx.fillText(String(d.fleet), fx + barW / 2, fy - 3);

        ctx.textBaseline = 'top';
        ctx.fillText(d.type, centerX, pad.top + plotH + 10);
      });
    }

    function renderVehiclesTable() {
      const q = vehicleSearchInput.value.trim().toLowerCase();
      const vehicles = cachedVehicles.filter(
        (v) =>
          !q ||
          v.name.toLowerCase().includes(q) ||
          v.type.toLowerCase().includes(q) ||
          v.fuel.toLowerCase().includes(q)
      );

      if (vehicles.length === 0) {
        vehiclesTbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">
              No vehicles match "${escapeHtml(q)}".
            </td>
          </tr>
        `;
        return;
      }

      vehiclesTbody.innerHTML = vehicles
        .map(
          (v) => `
          <tr>
            <td>
              <div class="table-vehicle-cell">
                <img src="${v.image}" alt="${escapeHtml(v.name)}">
                <div>
                  <strong>${escapeHtml(v.name)}</strong>
                  <div style="font-size: 0.78rem; color: var(--text-light);">${escapeHtml(v.id)}</div>
                </div>
              </div>
            </td>
            <td>${escapeHtml(v.type)}</td>
            <td><strong>${formatCurrency(v.pricePerDay)}</strong></td>
            <td>${escapeHtml(v.seats)}S • ${escapeHtml(v.fuel)} • ${escapeHtml(v.transmission)}</td>
            <td>
              <button type="button" class="badge ${v.available ? 'badge-success' : 'badge-danger'} toggle-avail-btn" data-id="${escapeHtml(v.id)}" style="border: none;">
                ${v.available ? 'Available' : 'Unavailable'}
              </button>
            </td>
            <td>
              <div class="table-actions">
                <button type="button" class="btn btn-secondary btn-sm edit-vehicle-btn" data-id="${escapeHtml(v.id)}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm delete-vehicle-btn" data-id="${escapeHtml(v.id)}">Delete</button>
              </div>
            </td>
          </tr>
        `
        )
        .join('');

      vehiclesTbody.querySelectorAll('.toggle-avail-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const target = cachedVehicles.find((v) => v.id === btn.dataset.id);
          if (!target) return;
          try {
            const updated = await DataStore.updateVehicle(target.id, { available: !target.available });
            showToast(`${updated.name} marked ${updated.available ? 'Available' : 'Unavailable'}.`, 'info');
            await refreshAll();
          } catch (err) {
            showToast(err.message || 'Failed to update availability.', 'error');
          }
        });
      });

      vehiclesTbody.querySelectorAll('.edit-vehicle-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = cachedVehicles.find((item) => item.id === btn.dataset.id);
          if (v) openVehicleModal(v);
        });
      });

      vehiclesTbody.querySelectorAll('.delete-vehicle-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const v = cachedVehicles.find((item) => item.id === btn.dataset.id);
          if (v) openDeleteModal(v);
        });
      });
    }

    function renderBookingsTable() {
      const statusFilter = bookingFilterSelect.value;
      const filtered =
        statusFilter === 'All'
          ? cachedBookings
          : cachedBookings.filter((b) => b.status === statusFilter);

      if (filtered.length === 0) {
        bookingsTbody.innerHTML = `
          <tr>
            <td colspan="6" style="text-align: center; padding: 2rem; color: var(--text-muted);">
              No bookings in this status.
            </td>
          </tr>
        `;
        return;
      }

      bookingsTbody.innerHTML = filtered
        .map(
          (b) => `
          <tr>
            <td><strong>${escapeHtml(b.id)}</strong></td>
            <td>
              <div>${escapeHtml(b.driverName || b.userName)}</div>
              <div style="font-size: 0.78rem; color: var(--text-light);">${escapeHtml(b.driverPhone || '')}</div>
            </td>
            <td>${escapeHtml(b.vehicleName)} <small style="color: var(--text-light);">(${escapeHtml(b.vehicleType)})</small></td>
            <td>${formatDate(b.pickupDate)} → ${formatDate(b.returnDate)}</td>
            <td><strong>${formatCurrency(b.totalPrice)}</strong></td>
            <td>
              <select class="form-control booking-status-select" data-id="${escapeHtml(b.id)}" style="padding: 0.35rem 0.6rem; min-width: 130px;">
                <option value="Confirmed" ${b.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option>
                <option value="Completed" ${b.status === 'Completed' ? 'selected' : ''}>Completed</option>
                <option value="Cancelled" ${b.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option>
              </select>
            </td>
          </tr>
        `
        )
        .join('');

      bookingsTbody.querySelectorAll('.booking-status-select').forEach((sel) => {
        sel.addEventListener('change', async () => {
          try {
            const updated = await DataStore.updateBookingStatus(sel.dataset.id, sel.value);
            showToast(`Booking ${updated.id} updated to ${updated.status}.`, 'success');
            await refreshAll();
          } catch (err) {
            showToast(err.message || 'Failed to update status.', 'error');
            await refreshAll();
          }
        });
      });
    }

    function openVehicleModal(vehicle = null) {
      clearFormErrors(vehicleForm);
      if (vehicle) {
        vehicleModalTitle.textContent = `Edit ${vehicle.name}`;
        vfId.value = vehicle.id;
        vfName.value = vehicle.name;
        vfType.value = vehicle.type;
        vfPrice.value = vehicle.pricePerDay;
        vfSeats.value = vehicle.seats;
        vfFuel.value = vehicle.fuel;
        vfTransmission.value = vehicle.transmission;
        vfColor.value = vehicle.color || '#2563eb';
        vfDescription.value = vehicle.description || '';
        vfAvailable.checked = Boolean(vehicle.available);
      } else {
        vehicleModalTitle.textContent = 'Add New Vehicle';
        vehicleForm.reset();
        vfId.value = '';
        vfColor.value = '#2563eb';
        vfAvailable.checked = true;
      }
      vehicleModal.classList.remove('hidden');
    }

    function closeVehicleModal() {
      vehicleModal.classList.add('hidden');
    }

    function openDeleteModal(vehicle) {
      pendingDeleteId = vehicle.id;
      deleteModalText.textContent = `Are you sure you want to delete "${vehicle.name}" from the fleet?`;
      deleteModal.classList.remove('hidden');
    }

    function closeDeleteModal() {
      pendingDeleteId = null;
      deleteModal.classList.add('hidden');
    }

    vehicleForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(vehicleForm);

      const id = vfId.value.trim();
      const name = vfName.value.trim();
      const type = vfType.value;
      const pricePerDay = Number(vfPrice.value);
      const seats = Number(vfSeats.value);
      const fuel = vfFuel.value;
      const transmission = vfTransmission.value;
      const color = vfColor.value;
      const description = vfDescription.value.trim();
      const available = vfAvailable.checked;

      let valid = true;
      if (name.length < 2) {
        setFieldError('vf-name', 'vf-name-error', 'Enter a vehicle name.');
        valid = false;
      }
      if (!Number.isFinite(pricePerDay) || pricePerDay < 100) {
        setFieldError('vf-price', 'vf-price-error', 'Price per day must be at least ₹100.');
        valid = false;
      }
      if (!Number.isInteger(seats) || seats < 1 || seats > 20) {
        setFieldError('vf-seats', 'vf-seats-error', 'Seats must be between 1 and 20.');
        valid = false;
      }
      if (description.length < 5) {
        setFieldError('vf-description', 'vf-description-error', 'Enter a brief description.');
        valid = false;
      }
      if (!valid) return;

      const saveBtn = document.getElementById('save-vehicle-btn');
      saveBtn.disabled = true;

      try {
        const payload = {
          name,
          type,
          pricePerDay,
          seats,
          fuel,
          transmission,
          color,
          description,
          available
        };

        if (id) {
          await DataStore.updateVehicle(id, payload);
          showToast(`Updated ${name}.`, 'success');
        } else {
          await DataStore.createVehicle(payload);
          showToast(`Added ${name} to fleet.`, 'success');
        }

        closeVehicleModal();
        await refreshAll();
      } catch (err) {
        showToast(err.message || 'Failed to save vehicle.', 'error');
      } finally {
        saveBtn.disabled = false;
      }
    });

    confirmDeleteBtn.addEventListener('click', async () => {
      if (!pendingDeleteId) return;
      const target = cachedVehicles.find((v) => v.id === pendingDeleteId);
      confirmDeleteBtn.disabled = true;

      try {
        await DataStore.deleteVehicle(pendingDeleteId);
        showToast(`Deleted ${target ? target.name : 'vehicle'} from fleet.`, 'info');
        closeDeleteModal();
        await refreshAll();
      } catch (err) {
        showToast(err.message || 'Failed to delete vehicle.', 'error');
      } finally {
        confirmDeleteBtn.disabled = false;
      }
    });

    async function refreshAll() {
      try {
        const [stats, vehicles, bookings] = await Promise.all([
          DataStore.fetchAdminStats(),
          DataStore.fetchVehicles(),
          DataStore.fetchBookings({ scope: 'all' })
        ]);
        cachedStats = stats;
        cachedVehicles = vehicles;
        cachedBookings = bookings;
        renderStats();
        renderChart();
        renderVehiclesTable();
        renderBookingsTable();
      } catch (err) {
        showToast(err.message || 'Failed to load dashboard data.', 'error');
      }
    }

    openAddBtn.addEventListener('click', () => openVehicleModal(null));
    [closeVehicleModalBtn, cancelVehicleModalBtn].forEach((btn) =>
      btn.addEventListener('click', closeVehicleModal)
    );
    [closeDeleteModalBtn, cancelDeleteBtn].forEach((btn) =>
      btn.addEventListener('click', closeDeleteModal)
    );

    vehicleSearchInput.addEventListener('input', renderVehiclesTable);
    bookingFilterSelect.addEventListener('change', renderBookingsTable);
    window.addEventListener('resize', renderChart);
    window.addEventListener('vrs:themechange', renderChart);

    await refreshAll();
  }

  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.page === 'admin') {
      initAdminDashboard();
    }
  });
})();
