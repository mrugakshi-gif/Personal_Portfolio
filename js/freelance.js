(() => {
    const dialog = document.getElementById('freelance-dialog');
    const form = document.getElementById('freelance-form');
    if (!dialog || !form) return;

    const openTriggers = document.querySelectorAll('[data-open-freelance]');
    const closeBtn = document.getElementById('freelance-close');
    const cancelBtn = document.getElementById('freelance-cancel');
    const statusBox = document.getElementById('freelance-status');

    let lastTrigger = null;
    const phoneInput = document.getElementById('fl-phone');

    phoneInput?.addEventListener('beforeinput', event => {
        if (event.data && /[^0-9]/.test(event.data)) {
            event.preventDefault();
        }
    });

    phoneInput?.addEventListener('paste', event => {
        const pasted = event.clipboardData.getData('text');

        if (!/^[0-9]{1,10}$/.test(pasted)) {
            event.preventDefault();

            setFieldError(
                'phone',
                'Enter a 10-digit number without a country code.'
            );
        }
    });

    phoneInput?.addEventListener('input', () => {
        validateField('phone');
    });

    const fields = {
        name: document.getElementById('fl-name'),
        email: document.getElementById('fl-email'),
        phone: document.getElementById('fl-phone'),
        organisation: document.getElementById('fl-org'),
        service: document.getElementById('fl-service'),
        budget: document.getElementById('fl-budget'),
        budget_details: document.getElementById('fl-budget-details'),
        service_details: document.getElementById('fl-other'),
        deadline: document.getElementById('fl-deadline'),
        description: document.getElementById('fl-description'),
        consent: document.getElementById('fl-consent')
    };

    const errors = {
        name: document.getElementById('fl-name-error'),
        email: document.getElementById('fl-email-error'),
        phone: document.getElementById('fl-phone-error'),
        organisation: document.getElementById('fl-org-error'),
        service: document.getElementById('fl-service-error'),
        budget: document.getElementById('fl-budget-error'),
        budget_details: document.getElementById('fl-budget-details-error'),
        service_details: document.getElementById('fl-other-error'),
        deadline: document.getElementById('fl-deadline-error'),
        description: document.getElementById('fl-description-error'),
        consent: document.getElementById('fl-consent-error')
    };
    const otherWrapper = document.getElementById('fl-other-wrapper');
    const budgetDetailsWrapper = document.getElementById('fl-budget-details-wrapper');

    function updateOtherService() {
        const isOther = fields.service.value === 'consulting';

        otherWrapper.hidden = !isOther;
        fields.service_details.disabled = !isOther;
        fields.service_details.required = isOther;

        if (!isOther) {
            fields.service_details.value = '';
            setFieldError('service_details', '');
        }
    }

    function updateBudgetDetails() {
        const isFlexible = fields.budget.value === 'flexible';

        budgetDetailsWrapper.hidden = !isFlexible;
        fields.budget_details.disabled = !isFlexible;
        fields.budget_details.required = isFlexible;

        if (!isFlexible) {
            fields.budget_details.value = '';
            setFieldError('budget_details', '');
        }
    }

    fields.service.addEventListener('change', updateOtherService);
    fields.budget.addEventListener('change', updateBudgetDetails);

    updateOtherService();
    updateBudgetDetails();

    function setFieldError(key, message) {
        const input = fields[key];
        const errorEl = errors[key];
        if (!input || !errorEl) return;
        errorEl.textContent = message;
        if (message) {
            input.setAttribute('aria-invalid', 'true');
        } else {
            input.removeAttribute('aria-invalid');
        }
    }

    function clearStatus() {
        if (!statusBox) return;
        statusBox.hidden = true;
        statusBox.textContent = '';
        statusBox.classList.remove('is-success', 'is-error');
    }
    function todayIST() {
        const parts = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        }).formatToParts(new Date());

        const get = type =>
            parts.find(part => part.type === type).value;

        return `${get('year')}-${get('month')}-${get('day')}`;
    }

    fields.deadline.min = todayIST();
    function validateField(key) {
        const input = fields[key];
        if (!input) return true;
        const val = input.type === 'checkbox' ? input.checked : input.value.trim();

        switch (key) {
            case 'name':
                if (!val || val.length < 2) {
                    setFieldError(key, 'Please enter your name (at least 2 characters).');
                    return false;
                }
                break;
            case 'email':
                if (!val || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
                    setFieldError(key, 'Please enter a valid email address.');
                    return false;
                }
                break;
            case 'phone':
                if (val && !/^[0-9]{10}$/.test(val)) {
                    setFieldError(
                        key,
                        'Please enter exactly 10 digits or leave it blank.'
                    );
                    return false;
                }
                break;
            case 'service':
                if (!val) {
                    setFieldError(key, 'Please select a service.');
                    return false;
                }
                break;
            case 'budget':
                if (!val) {
                    setFieldError(key, 'Please select an estimated budget range.');
                    return false;
                }
                break;
            case 'service_details':
                if (
                    fields.service.value === 'consulting' &&
                    (val.length < 3 || val.length > 150)
                ) {
                    setFieldError(
                        key,
                        'Please specify your service in 3–150 characters.'
                    );
                    return false;
                }
                break;
            case 'budget_details':
                if (fields.budget.value === 'flexible') {
                    const amount = Number(val);
                    if (!/^\d+$/.test(val) || !Number.isInteger(amount) || amount < 1000 || amount > 1000000) {
                        setFieldError(
                            key,
                            'Please enter a whole INR amount between ₹1,000 and ₹10,00,000.'
                        );
                        return false;
                    }
                }
                break;
            case 'deadline':
                if (val && val < todayIST()) {
                    setFieldError(
                        key,
                        'Deadline cannot be in the past.'
                    );
                    return false;
                }
                break;
            case 'description':
                if (!val || val.length < 30 || val.length > 3000) {
                    setFieldError(
                        key,
                        'Please describe your project in 30–3000 characters.'
                    );
                    return false;
                }
                break;
            case 'consent':
                if (!val) {
                    setFieldError(key, 'Please confirm consent before sending.');
                    return false;
                }
                break;
            default:
                break;
        }

        setFieldError(key, '');
        return true;
    }

    function openDialog(trigger) {
        lastTrigger = trigger || null;
        clearStatus();
        if (typeof dialog.showModal === 'function') {
            dialog.showModal();
        } else {
            dialog.setAttribute('open', '');
        }
        fields.deadline.min = todayIST();
        fields.name?.focus();
    }

    function closeDialog() {
        if (typeof dialog.close === 'function') {
            dialog.close();
        } else {
            dialog.removeAttribute('open');
            lastTrigger?.focus();
        }
    }

    openTriggers.forEach(trigger => {
        trigger.addEventListener('click', event => {
            event.preventDefault();
            openDialog(trigger);
        });
    });

    closeBtn?.addEventListener('click', closeDialog);
    cancelBtn?.addEventListener('click', closeDialog);

    dialog.addEventListener('click', event => {
        if (event.target === dialog) {
            const rect = dialog.getBoundingClientRect();
            const outside =
                event.clientX < rect.left ||
                event.clientX > rect.right ||
                event.clientY < rect.top ||
                event.clientY > rect.bottom;
            if (outside) closeDialog();
        }
    });

    dialog.addEventListener('close', () => {
        lastTrigger?.focus();
    });

    Object.keys(fields).forEach(key => {
        const input = fields[key];
        if (!input) return;
        const evt = input.tagName === 'SELECT' || input.type === 'checkbox' || input.type === 'date'
            ? 'change'
            : 'input';
        input.addEventListener(evt, () => {
            if (input.getAttribute('aria-invalid') === 'true') {
                validateField(key);
            }
            clearStatus();
        });
    });

    form.addEventListener('submit', async event => {

        event.preventDefault();

        const submitBtn = form.querySelector('button[type="submit"]');

        if (submitBtn.disabled) return;

        clearStatus();

        const keys = Object.keys(fields);
        let firstInvalid = null;
        let allValid = true;

        // Preserve existing field validation
        keys.forEach(key => {
            const ok = validateField(key);

            if (!ok) {
                allValid = false;

                if (!firstInvalid) {
                    firstInvalid = fields[key];
                }
            }
        });

        if (!allValid) {

            statusBox.textContent =
                'Please fix the highlighted fields before submitting.';

            statusBox.classList.add('is-error');
            statusBox.hidden = false;

            firstInvalid?.focus();
            return;
        }

        // Collect form data
        const formData = new FormData(form);
        const data = Object.fromEntries(formData.entries());

        data.consent = fields.consent.checked;

        // Prevent duplicate submissions
        submitBtn.disabled = true;
        submitBtn.textContent = 'Submitting...';

        statusBox.textContent = 'Submitting your enquiry...';
        statusBox.hidden = false;

        try {

            // Send data to the backend
            const response = await fetch('/api/enquiries', {

                method: 'POST',

                headers: {
                    'Content-Type': 'application/json'
                },

                body: JSON.stringify(data)

            });

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.error || 'Submission failed.'
                );
            }

            // Display success after database insertion
            clearStatus();

            statusBox.textContent =
                'Thank you! Your enquiry has been submitted successfully.';

            statusBox.classList.add('is-success');
            statusBox.hidden = false;

            form.reset();
            updateOtherService();
            updateBudgetDetails();

            keys.forEach(key => setFieldError(key, ''));

        } catch (error) {

            clearStatus();

            statusBox.textContent =
                'Unable to submit your enquiry. Please try again.';

            statusBox.classList.add('is-error');
            statusBox.hidden = false;

            console.error('Enquiry submission failed:', error.message);

        } finally {

            submitBtn.disabled = false;
            submitBtn.textContent = 'Send enquiry';

        }

    });
})();