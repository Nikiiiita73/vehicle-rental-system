/**
 * DriveEase — Booking Flow, Double-Booking Prevention & My Bookings (Backend API)
 */
(() => {
  'use strict';

  const {
    DataStore,
    COUPONS,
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
    getStatusBadgeHtml,
    Auth
  } = window.VRS;

  async function initBookingPage() {
    const session = await Auth.requireAuth();
    if (!session) return;

    const form = document.getElementById('booking-form');
    const vehicleSelect = document.getElementById('booking-vehicle');
    const pickupInput = document.getElementById('pickup-date');
    const returnInput = document.getElementById('return-date');
    const driverNameInput = document.getElementById('driver-name');
    const driverPhoneInput = document.getElementById('driver-phone');
    const locationSelect = document.getElementById('pickup-location');
    const notesInput = document.getElementById('booking-notes');
    const couponInput = document.getElementById('coupon-input');
    const applyCouponBtn = document.getElementById('apply-coupon-btn');
    const couponFeedback = document.getElementById('coupon-feedback');

    const previewBox = document.getElementById('summary-vehicle-preview');
    const bookedDatesList = document.getElementById('booked-dates-list');

    const summaryRate = document.getElementById('summary-rate');
    const summaryDays = document.getElementById('summary-days');
    const summarySubtotal = document.getElementById('summary-subtotal');
    const summaryDiscountRow = document.getElementById('summary-discount-row');
    const summaryDiscountLabel = document.getElementById('summary-discount-label');
    const summaryDiscount = document.getElementById('summary-discount');
    const summaryGst = document.getElementById('summary-gst');
    const summaryTotal = document.getElementById('summary-total');

    const confirmModal = document.getElementById('confirmation-modal');
    const confirmModalBody = document.getElementById('confirm-modal-body');
    const closeConfirmModal = document.getElementById('close-confirm-modal');

    let appliedCoupon = '';
    let vehicles = [];
    let currentBookedRanges = [];

    try {
      vehicles = await DataStore.fetchVehicles();
    } catch (err) {
      showToast(err.message || 'Unable to load vehicles.', 'error');
      return;
    }

    if (vehicles.length === 0) {
      showToast('No vehicles found in fleet.', 'error');
      return;
    }

    vehicleSelect.innerHTML = vehicles
      .map((v) => {
        const suffix = v.available ? `${formatCurrency(v.pricePerDay)}/day` : 'Unavailable';
        return `<option value="${escapeHtml(v.id)}" ${v.available ? '' : 'disabled'}>
          ${escapeHtml(v.name)} (${escapeHtml(v.type)}) — ${suffix}
        </option>`;
      })
      .join('');

    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get('vehicleId');
    const requestedVehicle = vehicles.find((v) => v.id === requestedId);
    if (requestedVehicle && requestedVehicle.available) {
      vehicleSelect.value = requestedVehicle.id;
    } else {
      const firstAvail = vehicles.find((v) => v.available);
      if (firstAvail) {
        vehicleSelect.value = firstAvail.id;
      }
      if (requestedVehicle && !requestedVehicle.available) {
        showToast(`${requestedVehicle.name} is currently unavailable. Please choose another ride.`, 'warning');
      }
    }

    const today = todayISO();
    pickupInput.min = today;
    returnInput.min = addDaysISO(today, 1);
    pickupInput.value = today;
    returnInput.value = addDaysISO(today, 2);
    driverNameInput.value = session.name || '';

    function getSelectedVehicle() {
      return vehicles.find((v) => v.id === vehicleSelect.value) || null;
    }

    async function loadVehicleAvailability() {
      const vehicle = getSelectedVehicle();
      if (!vehicle) return;

      previewBox.innerHTML = `
        <img src="${vehicle.image}" alt="${escapeHtml(vehicle.name)}">
        <div>
          <strong style="display: block; font-size: 1rem;">${escapeHtml(vehicle.name)}</strong>
          <span style="font-size: 0.84rem; color: var(--text-muted);">
            ${escapeHtml(vehicle.type)} • ${escapeHtml(vehicle.seats)} Seats • ${escapeHtml(vehicle.fuel)} • ${escapeHtml(vehicle.transmission)}
          </span>
        </div>
      `;

      try {
        const detail = await DataStore.fetchVehicleById(vehicle.id);
        currentBookedRanges = detail.bookedRanges || [];
      } catch (_) {
        currentBookedRanges = [];
      }

      if (currentBookedRanges.length === 0) {
        bookedDatesList.innerHTML = '<li style="color: var(--success); font-weight: 600;">No upcoming conflicts — wide open!</li>';
      } else {
        bookedDatesList.innerHTML = currentBookedRanges
          .map((b) => `<li class="booked-date-chip">${formatDate(b.pickupDate)} → ${formatDate(b.returnDate)}</li>`)
          .join('');
      }
    }

    function updateSummary() {
      const vehicle = getSelectedVehicle();
      if (!vehicle) return;

      const days = diffDays(pickupInput.value, returnInput.value);
      const validDays = days > 0 ? days : 0;
      const pricing = calculatePricing(vehicle.pricePerDay, validDays, appliedCoupon);

      summaryRate.textContent = `${formatCurrency(vehicle.pricePerDay)} / day`;
      summaryDays.textContent = `${validDays} day${validDays === 1 ? '' : 's'}`;
      summarySubtotal.textContent = formatCurrency(pricing.subtotal);

      if (pricing.coupon && pricing.discountAmount > 0) {
        summaryDiscountRow.classList.remove('hidden');
        summaryDiscountLabel.textContent = `Discount (${pricing.coupon.code})`;
        summaryDiscount.textContent = `-${formatCurrency(pricing.discountAmount)}`;
      } else {
        summaryDiscountRow.classList.add('hidden');
      }

      summaryGst.textContent = formatCurrency(pricing.gstAmount);
      summaryTotal.textContent = formatCurrency(pricing.total);
    }

    function validateDates(showConflictError = true) {
      setFieldError('pickup-date', 'pickup-date-error', '');
      setFieldError('return-date', 'return-date-error', '');

      const pickup = pickupInput.value;
      const ret = returnInput.value;

      if (!pickup) {
        setFieldError('pickup-date', 'pickup-date-error', 'Pickup date is required.');
        return false;
      }
      if (pickup < today) {
        setFieldError('pickup-date', 'pickup-date-error', 'Pickup date cannot be in the past.');
        return false;
      }
      if (!ret) {
        setFieldError('return-date', 'return-date-error', 'Return date is required.');
        return false;
      }
      if (ret <= pickup) {
        setFieldError('return-date', 'return-date-error', 'Return date must be after pickup date.');
        return false;
      }

      if (showConflictError) {
        const conflict = hasDateConflict(currentBookedRanges, pickup, ret);
        if (conflict) {
          setFieldError(
            'return-date',
            'return-date-error',
            `Already booked from ${formatDate(conflict.pickupDate)} to ${formatDate(conflict.returnDate)}.`
          );
          return false;
        }
      }

      return true;
    }

    vehicleSelect.addEventListener('change', async () => {
      await loadVehicleAvailability();
      validateDates();
      updateSummary();
    });

    pickupInput.addEventListener('change', () => {
      if (pickupInput.value) {
        returnInput.min = addDaysISO(pickupInput.value, 1);
      }
      validateDates();
      updateSummary();
    });

    returnInput.addEventListener('change', () => {
      validateDates();
      updateSummary();
    });

    applyCouponBtn.addEventListener('click', () => {
      const code = couponInput.value.trim().toUpperCase();
      couponFeedback.style.color = '';

      if (!code) {
        appliedCoupon = '';
        couponFeedback.textContent = '';
        updateSummary();
        return;
      }

      if (COUPONS[code]) {
        appliedCoupon = code;
        couponFeedback.style.color = 'var(--success)';
        couponFeedback.textContent = `Applied ${COUPONS[code].label}`;
        showToast(`Coupon ${code} applied!`, 'success');
      } else {
        appliedCoupon = '';
        couponFeedback.style.color = 'var(--danger)';
        couponFeedback.textContent = 'Invalid code. Try SAVE10, FIRST20, or WEEKEND15.';
        showToast('Invalid coupon code.', 'warning');
      }
      updateSummary();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      clearFormErrors(form);

      const vehicle = getSelectedVehicle();
      let isValid = true;

      if (!vehicle || !vehicle.available) {
        setFieldError('booking-vehicle', 'booking-vehicle-error', 'Please select an available vehicle.');
        isValid = false;
      }

      if (!validateDates(true)) {
        isValid = false;
      }

      const driverName = driverNameInput.value.trim();
      const driverPhone = driverPhoneInput.value.trim();
      const pickupLocation = locationSelect.value;

      if (driverName.length < 2) {
        setFieldError('driver-name', 'driver-name-error', 'Enter the driver’s full name.');
        isValid = false;
      }

      if (!/^\d{10,15}$/.test(driverPhone.replace(/[\s\-+]/g, ''))) {
        setFieldError('driver-phone', 'driver-phone-error', 'Enter a valid 10-15 digit phone number.');
        isValid = false;
      }

      if (!isValid) {
        showToast('Please fix the highlighted errors before confirming.', 'error');
        return;
      }

      const submitBtn = document.getElementById('confirm-booking-btn');
      submitBtn.disabled = true;

      try {
        const newBooking = await DataStore.createBooking({
          vehicleId: vehicle.id,
          pickupDate: pickupInput.value,
          returnDate: returnInput.value,
          driverName,
          driverPhone,
          pickupLocation,
          notes: notesInput.value.trim(),
          couponCode: appliedCoupon
        });

        showToast(`Booking ${newBooking.id} confirmed!`, 'success');
        await loadVehicleAvailability();

        confirmModalBody.innerHTML = `
          <p style="margin-bottom: 1rem;">Your reservation is locked in! Save your booking reference below.</p>
          <div class="receipt-box">
            <div class="receipt-grid">
              <div><span>Booking ID</span><strong>${escapeHtml(newBooking.id)}</strong></div>
              <div><span>Vehicle</span><strong>${escapeHtml(newBooking.vehicleName)}</strong></div>
              <div><span>Pickup</span><strong>${formatDate(newBooking.pickupDate)}</strong></div>
              <div><span>Return</span><strong>${formatDate(newBooking.returnDate)}</strong></div>
              <div><span>Location</span><strong>${escapeHtml(newBooking.pickupLocation)}</strong></div>
              <div><span>Total Paid (incl. GST)</span><strong>${formatCurrency(newBooking.totalPrice)}</strong></div>
            </div>
          </div>
        `;
        confirmModal.classList.remove('hidden');
      } catch (err) {
        if (err.status === 409 && err.data && err.data.conflict) {
          const c = err.data.conflict;
          setFieldError(
            'return-date',
            'return-date-error',
            `Already booked from ${formatDate(c.pickupDate)} to ${formatDate(c.returnDate)}.`
          );
          await loadVehicleAvailability();
        }
        showToast(err.message || 'Booking failed.', 'error');
      } finally {
        submitBtn.disabled = false;
      }
    });

    if (closeConfirmModal) {
      closeConfirmModal.addEventListener('click', () => confirmModal.classList.add('hidden'));
    }

    await loadVehicleAvailability();
    updateSummary();
  }

  async function initMyBookingsPage() {
    const session = await Auth.requireAuth();
    if (!session) return;

    const listEl = document.getElementById('my-bookings-list');
    const tabsEl = document.getElementById('booking-status-tabs');

    const cancelModal = document.getElementById('cancel-modal');
    const cancelModalText = document.getElementById('cancel-modal-text');
    const confirmCancelBtn = document.getElementById('confirm-cancel-btn');
    const keepBookingBtn = document.getElementById('keep-booking-btn');
    const closeCancelModal = document.getElementById('close-cancel-modal');

    const receiptModal = document.getElementById('receipt-modal');
    const receiptModalBody = document.getElementById('receipt-modal-body');
    const closeReceiptModal = document.getElementById('close-receipt-modal');
    const closeReceiptFooterBtn = document.getElementById('close-receipt-footer-btn');
    const printReceiptBtn = document.getElementById('print-receipt-btn');

    let currentFilter = 'All';
    let pendingCancelId = null;
    let allUserBookings = [];
    let vehicles = [];

    function openCancelModal(booking) {
      pendingCancelId = booking.id;
      cancelModalText.textContent = `Cancel reservation ${booking.id} for ${booking.vehicleName} (${formatDate(booking.pickupDate)} → ${formatDate(booking.returnDate)})?`;
      cancelModal.classList.remove('hidden');
    }

    function closeCancelDialog() {
      pendingCancelId = null;
      cancelModal.classList.add('hidden');
    }

    function openReceiptModal(booking) {
      receiptModalBody.innerHTML = `
        <div class="receipt-box">
          <div class="receipt-header">
            <div>
              <strong style="font-size: 1.1rem;">DriveEase Rental Receipt</strong>
              <div style="font-size: 0.82rem; color: var(--text-light);">Ref: ${escapeHtml(booking.id)}</div>
            </div>
            ${getStatusBadgeHtml(booking.status)}
          </div>
          <div class="receipt-grid">
            <div><span>Customer</span><strong>${escapeHtml(booking.driverName || booking.userName)}</strong></div>
            <div><span>Phone</span><strong>${escapeHtml(booking.driverPhone || '—')}</strong></div>
            <div><span>Vehicle</span><strong>${escapeHtml(booking.vehicleName)} (${escapeHtml(booking.vehicleType)})</strong></div>
            <div><span>Pickup Location</span><strong>${escapeHtml(booking.pickupLocation)}</strong></div>
            <div><span>Pickup Date</span><strong>${formatDate(booking.pickupDate)}</strong></div>
            <div><span>Return Date</span><strong>${formatDate(booking.returnDate)}</strong></div>
          </div>
          <div class="price-breakdown" style="margin-bottom: 0;">
            <div class="price-row"><span>${booking.days} day(s) × ${formatCurrency(booking.ratePerDay)}</span><span>${formatCurrency(booking.subtotal)}</span></div>
            ${
              booking.discountAmount > 0
                ? `<div class="price-row discount"><span>Promo (${escapeHtml(booking.couponCode)})</span><span>-${formatCurrency(booking.discountAmount)}</span></div>`
                : ''
            }
            <div class="price-row"><span>GST (18%)</span><span>${formatCurrency(booking.gstAmount)}</span></div>
            <div class="price-row total"><span>Grand Total</span><span>${formatCurrency(booking.totalPrice)}</span></div>
          </div>
        </div>
      `;
      receiptModal.classList.remove('hidden');
    }

    function renderBookings() {
      const filtered =
        currentFilter === 'All'
          ? allUserBookings
          : allUserBookings.filter((b) => b.status === currentFilter);

      listEl.innerHTML = '';

      if (filtered.length === 0) {
        listEl.innerHTML = `
          <div class="empty-state">
            <div class="empty-state-icon">🗓️</div>
            <h3>No ${currentFilter === 'All' ? '' : currentFilter.toLowerCase() + ' '}bookings found</h3>
            <p>${allUserBookings.length === 0 ? 'You have not booked any vehicles yet.' : 'Try selecting another status filter above.'}</p>
            <a href="vehicles.html" class="btn btn-primary">Browse Vehicles</a>
          </div>
        `;
        return;
      }

      filtered.forEach((b) => {
        const vehicle = vehicles.find((v) => v.id === b.vehicleId);
        const thumb = vehicle
          ? vehicle.image
          : window.VRS.createVehicleSvg(b.vehicleType, '#2563eb', b.vehicleName);

        const card = document.createElement('article');
        card.className = 'booking-item';
        card.innerHTML = `
          <img src="${thumb}" alt="${escapeHtml(b.vehicleName)}" class="booking-thumb">
          <div>
            <div style="display: flex; align-items: center; gap: 0.65rem; flex-wrap: wrap;">
              <strong style="font-size: 1.08rem;">${escapeHtml(b.vehicleName)}</strong>
              ${getStatusBadgeHtml(b.status)}
              <span style="font-size: 0.82rem; color: var(--text-light);">#${escapeHtml(b.id)}</span>
            </div>
            <div class="booking-meta">
              <span>📅 ${formatDate(b.pickupDate)} → ${formatDate(b.returnDate)} (${b.days} day${b.days === 1 ? '' : 's'})</span>
              <span>📍 ${escapeHtml(b.pickupLocation)}</span>
              ${b.couponCode ? `<span>🏷️ Coupon: ${escapeHtml(b.couponCode)}</span>` : ''}
            </div>
          </div>
          <div class="booking-actions">
            <div style="font-size: 1.2rem; font-weight: 800; color: var(--primary);">${formatCurrency(b.totalPrice)}</div>
            <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
              <button type="button" class="btn btn-secondary btn-sm receipt-btn" data-id="${escapeHtml(b.id)}">🧾 Receipt</button>
              ${
                b.status === 'Confirmed'
                  ? `<button type="button" class="btn btn-danger btn-sm cancel-btn" data-id="${escapeHtml(b.id)}">Cancel</button>`
                  : ''
              }
            </div>
          </div>
        `;
        listEl.appendChild(card);
      });

      listEl.querySelectorAll('.receipt-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const booking = allUserBookings.find((b) => b.id === btn.dataset.id);
          if (booking) openReceiptModal(booking);
        });
      });

      listEl.querySelectorAll('.cancel-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const booking = allUserBookings.find((b) => b.id === btn.dataset.id);
          if (booking) openCancelModal(booking);
        });
      });
    }

    async function loadBookings() {
      try {
        [allUserBookings, vehicles] = await Promise.all([
          DataStore.fetchBookings(),
          DataStore.fetchVehicles()
        ]);
        renderBookings();
      } catch (err) {
        showToast(err.message || 'Failed to load bookings.', 'error');
      }
    }

    tabsEl.addEventListener('click', (e) => {
      const btn = e.target.closest('.tab-btn');
      if (!btn) return;
      currentFilter = btn.dataset.status;
      tabsEl.querySelectorAll('.tab-btn').forEach((t) => t.classList.toggle('active', t === btn));
      renderBookings();
    });

    confirmCancelBtn.addEventListener('click', async () => {
      if (!pendingCancelId) return;
      const targetId = pendingCancelId;
      confirmCancelBtn.disabled = true;
      try {
        await DataStore.cancelBooking(targetId);
        showToast(`Booking ${targetId} cancelled.`, 'info');
        closeCancelDialog();
        await loadBookings();
      } catch (err) {
        showToast(err.message || 'Could not cancel booking.', 'error');
      } finally {
        confirmCancelBtn.disabled = false;
      }
    });

    [keepBookingBtn, closeCancelModal].forEach((btn) => btn.addEventListener('click', closeCancelDialog));
    [closeReceiptModal, closeReceiptFooterBtn].forEach((btn) =>
      btn.addEventListener('click', () => receiptModal.classList.add('hidden'))
    );
    printReceiptBtn.addEventListener('click', () => window.print());

    await loadBookings();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const page = document.body.dataset.page;
    if (page === 'booking') initBookingPage();
    if (page === 'my-bookings') initMyBookingsPage();
  });
})();
