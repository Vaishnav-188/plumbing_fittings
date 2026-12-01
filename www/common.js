/**
 * common.js
 * Handles Navigation Bar injection and Global Cart State (LocalStorage).
 */

// --- CONFIGURATION ---
const CART_STORAGE_KEY = 'plumbing_cart_v1';
const META_STORAGE_KEY = 'plumbing_meta_v1';

// Determine Relative Path to Root
function getPathToRoot() {
    const path = window.location.pathname.toUpperCase();
    if (path.includes('/PVC/') || path.includes('/CPVC/') || path.includes('/UPVC/') || path.includes('/EXTRA_FITTINGS_ITEMS/')) {
        return '../';
    }
    return './';
}

const ROOT = getPathToRoot();

/**
 * Detects which category the current page belongs to.
 * Used to tag cart items at the time of addition.
 */
function getItemCategory() {
    const path = window.location.pathname.toUpperCase();
    if (path.includes('/CPVC/'))                return 'CPVC Fittings';
    if (path.includes('/UPVC/'))               return 'UPVC Fittings';
    if (path.includes('/PVC/'))                return 'PVC Fittings';
    if (path.includes('/EXTRA_FITTINGS_ITEMS/')) return 'Extra Items';
    return 'Uncategorized';
}

// Fixed display order for categories in the cart table
const CATEGORY_ORDER = ['CPVC Fittings', 'PVC Fittings', 'UPVC Fittings', 'Extra Items'];

// --- NAVIGATION DATA ---
const NAV_STRUCTURE = [
    { name: 'Home', link: 'index.html' },
    {
        name: 'CPVC Fittings',
        dropdown: [
            { name: '3/4" CPVC Fittings', link: 'CPVC/cpvc.html' }
        ]
    },
    {
        name: 'PVC Fittings',
        dropdown: [
            { name: '1 1/2" PVC Fittings', link: 'PVC/1_1_2_INCH.html' },
            { name: '2 1/2" PVC Fittings', link: 'PVC/2_1_2_INCH.html' },
            { name: '4" PVC Fittings', link: 'PVC/4_INCH.html' }
        ]
    },
    {
        name: 'UPVC Fittings',
        dropdown: [
            { name: '1" UPVC Fittings', link: 'UPVC/1INCH.html' },  
            { name: '1 1/4" UPVC Fittings', link: 'UPVC/1_1_4_INCH.html' },
            { name: '1 1/2" UPVC Fittings', link: 'UPVC/1_1_2_INCH.html' },
            { name: '3/4" UPVC Fittings', link: 'UPVC/3_4_INCH.html' }
        ]
    },
    {
        name: 'Extra Items',
        dropdown: [
            { name: 'Extra List', link: 'EXTRA_FITTINGS_ITEMS/one.html' }
        ]
    }
];

// --- INITIALIZATION ---
document.addEventListener('DOMContentLoaded', () => {
    injectNavbar();
    initializeCartDisplay();
    initializeGlobalInputs();
    injectGlobalFooter();
});

/**
 * Injects a single dynamic footer, replacing any static one.
 */
function injectGlobalFooter() {
    // Remove any hardcoded static footer first
    const existing = document.querySelector('footer');
    if (existing) existing.remove();

    const footer = document.createElement('footer');
    footer.className = 'dynamic-footer';
    footer.innerHTML = `
        <p><strong>Plumbing Fittings List</strong></p>
        <p>Built for: <strong>S. Anbalagan</strong> | Contact: <a href="tel:+919842513183" style="color:#7bb9e8; text-decoration:none;">98425 13183</a></p>
        <p style="font-size:11px; color:#aaa; margin-top:5px;">© ${new Date().getFullYear()} All Rights Reserved.</p>
    `;
    document.body.appendChild(footer);
}

// --- NAVBAR GENERATOR ---
function injectNavbar() {
    const navContainer = document.createElement('div');
    navContainer.id = 'navbar-container';

    let navHTML = `
        <nav class="navbar">
            <div class="brand-logo">
                <a href="${ROOT}index.html">PLUMBING FITTINGS</a>
            </div>
            <div class="menu-toggle" id="mobile-menu">
                <span class="bar"></span>
                <span class="bar"></span>
                <span class="bar"></span>
            </div>
            <ul class="nav-links">
    `;

    NAV_STRUCTURE.forEach(item => {
        if (item.dropdown) {
            navHTML += `
                <li class="dropdown">
                    <a href="javascript:void(0)" class="dropbtn">${item.name} ▾</a>
                    <div class="dropdown-content">
            `;
            item.dropdown.forEach(sub => {
                navHTML += `<a href="${ROOT}${sub.link}">${sub.name}</a>`;
            });
            navHTML += `</div></li>`;
        } else {
            navHTML += `<li><a href="${ROOT}${item.link}">${item.name}</a></li>`;
        }
    });

    navHTML += `</ul></nav>`;
    navContainer.innerHTML = navHTML;
    document.body.prepend(navContainer);

    const menuToggle = document.getElementById('mobile-menu');
    const navLinks = document.querySelector('.nav-links');

    if (menuToggle && navLinks) {
        menuToggle.addEventListener('click', () => {
            menuToggle.classList.toggle('is-active');
            navLinks.classList.toggle('active');
        });
    }

    const dropdowns = document.querySelectorAll('.dropdown');
    dropdowns.forEach(drop => {
        drop.addEventListener('click', () => {
            if (window.innerWidth <= 768) {
                drop.classList.toggle('active');
            }
        });
    });
}


// --- CART STATE MANAGEMENT ---

function getCart() {
    const stored = localStorage.getItem(CART_STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
}

function saveCart(cart) {
    localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    window.dispatchEvent(new Event('cartUpdated'));
}

function addItem(name, brand = null, unitMode = 'number') {
    if (brand === null) {
        const brandSelect = document.getElementById('brand');
        if (brandSelect) {
            if (brandSelect.value === "") {
                showToast("⚠️ Please select a BRAND first!", true);
                brandSelect.focus();
                return;
            }
            brand = brandSelect.value;
        } else {
            brand = "";
        }
    }

    const cart = getCart();
    const existingItem = cart.find(item => item.name === name && item.brand === brand);
    const currentQty = existingItem ? existingItem.qty : 0;

    // For weight items: default to 1 kg if new, or parse existing string
    const initQty = currentQty === 0 ? 1 : currentQty;
    showQtyModal(name, brand, 'add', initQty, unitMode);
}

function removeItem(name, brand = null) {
    if (brand === null) {
        const brandSelect = document.getElementById('brand');
        brand = brandSelect ? brandSelect.value : "";
    }

    const cart = getCart();
    const existingItem = cart.find(item => item.name === name && (brand === "" || item.brand === brand));

    if (!existingItem) {
        showToast("⚠️ Item is not in the list yet!", true);
        return;
    }

    // Detect unitMode from stored item (weight items have string qty like "2 kg")
    const unitMode = existingItem.unitMode || 'number';
    showQtyModal(name, existingItem.brand, 'remove', existingItem.qty, unitMode);
}

// --- QUANTITY MODAL ---

function showQtyModal(name, brand, mode, currentQty, unitMode = 'number') {
    const existing = document.getElementById('qtyModalOverlay');
    if (existing) existing.remove();

    // Parse existing value for weight items (e.g. "2 kg" → {value:2, unit:'kg'})
    let initValue = 1;
    let initUnit = 'kg';
    if (unitMode === 'weight' && typeof currentQty === 'string' && currentQty.includes(' ')) {
        const parts = currentQty.split(' ');
        initValue = parseFloat(parts[0]) || 1;
        initUnit = parts[1] || 'kg';
    } else if (typeof currentQty === 'number' && currentQty > 0) {
        initValue = currentQty;
    }

    const weightSelectHTML = unitMode === 'weight' ? `
        <select id="qtyUnitSelect" class="modal-weight-select">
            <option value="kg" ${initUnit === 'kg' ? 'selected' : ''}>kg</option>
            <option value="gm" ${initUnit === 'gm' ? 'selected' : ''}>gm</option>
        </select>
    ` : '';

    const overlay = document.createElement('div');
    overlay.className = 'qty-modal-overlay active';
    overlay.id = 'qtyModalOverlay';

    overlay.innerHTML = `
        <div class="qty-modal">
            <h3 id="qtyModalTitle">${mode === 'add' ? 'Set Quantity' : 'Update Quantity'}</h3>
            <p id="qtyModalSubtitle">${name}${brand ? ' (' + brand + ')' : ''}</p>
            <div class="modal-input-row">
                <input type="number" id="qtyModalInput" value="${initValue}" min="0" inputmode="${unitMode === 'weight' ? 'decimal' : 'numeric'}">
                ${weightSelectHTML}
            </div>
            <div class="qty-modal-btns">
                <button id="qtyConfirmBtn" class="qty-btn-confirm">✓ Confirm</button>
                <button id="qtyCancelBtn" class="qty-btn-cancel">✗ Cancel</button>
            </div>
        </div>
    `;

    document.body.appendChild(overlay);

    const input = document.getElementById('qtyModalInput');
    const confirmBtn = document.getElementById('qtyConfirmBtn');
    const title = document.getElementById('qtyModalTitle');

    input.focus();
    input.select();

    input.addEventListener('input', () => {
        const v = parseFloat(input.value);
        if (input.value === '' || v <= 0 || isNaN(v)) {
            title.textContent = '⚠️ Remove item?';
            confirmBtn.className = 'qty-btn-remove';
            confirmBtn.textContent = '🗑️ Remove';
        } else {
            title.textContent = mode === 'add' ? 'Set Quantity' : 'Update Quantity';
            confirmBtn.className = 'qty-btn-confirm';
            confirmBtn.textContent = '✓ Confirm';
        }
    });

    input.addEventListener('keyup', (e) => {
        if (e.key === 'Enter') confirmBtn.click();
        if (e.key === 'Escape') overlay.remove();
    });

    confirmBtn.addEventListener('click', () => {
        const v = parseFloat(input.value);
        if (!v || v <= 0) {
            removeCartItemEntirely(name, brand);
        } else {
            let finalQty;
            if (unitMode === 'weight') {
                const unit = document.getElementById('qtyUnitSelect')?.value || 'kg';
                finalQty = `${v} ${unit}`;
            } else {
                finalQty = Math.round(v);
            }
            updateCartItemQty(name, brand, finalQty, unitMode);
        }
        overlay.remove();
    });

    document.getElementById('qtyCancelBtn').addEventListener('click', () => overlay.remove());
    overlay.addEventListener('click', (e) => {
        if (e.target === overlay) overlay.remove();
    });
}

function updateCartItemQty(name, brand, qty, unitMode = 'number') {
    const cart = getCart();
    const existingItem = cart.find(item => item.name === name && item.brand === brand);
    if (existingItem) {
        existingItem.qty = qty;
        existingItem.unitMode = unitMode;
    } else {
        cart.push({
            id: Date.now() + Math.random(),
            name: name,
            brand: brand,
            qty: qty,
            unitMode: unitMode,
            category: getItemCategory(),
            sourcePage: document.title
        });
    }
    // Flag this item for the glow animation on next render
    window.__lastAdded = { name, brand };
    saveCart(cart);
    renderCartTable();
    const displayBrand = brand ? `(${brand})` : '';
    const displayQty = typeof qty === 'string' ? qty : `${qty} nos`;
    showToast(`✅ ${name} ${displayBrand} = ${displayQty}`);
}

function removeCartItemEntirely(name, brand) {
    let cart = getCart();
    cart = cart.filter(item => !(item.name === name && item.brand === brand));
    saveCart(cart);
    renderCartTable();
    showToast(`🗑️ Removed ${name} from list`);
}

function closeAllInlineEditors() {
    const overlay = document.getElementById('qtyModalOverlay');
    if (overlay) overlay.remove();
    document.querySelectorAll('[data-original-html]').forEach(el => {
        el.innerHTML = el.getAttribute('data-original-html');
        el.removeAttribute('data-original-html');
    });
}

// --- QUOTE ESCAPING ---
function escapeForOnclick(str) {
    if (!str) return "";
    return str.toString()
        .replace(/\\/g, '\\\\')
        .replace(/'/g, "\\'")
        .replace(/"/g, '&quot;');
}

// --- TOAST NOTIFICATIONS ---
function showToast(message, isError = false) {
    let toast = document.createElement("div");
    toast.className = isError ? "toast toast-error" : "toast toast-success";
    toast.innerText = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.classList.add("show"), 10);
    setTimeout(() => {
        toast.classList.remove("show");
        setTimeout(() => document.body.removeChild(toast), 300);
    }, 3000);
}

function parseDisplayDate(value) {
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(value ?? "").trim());
    if (!match) return null;

    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (year < 1 || month < 1 || month > 12) return null;

    const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [
        31,
        isLeapYear ? 29 : 28,
        31,
        30,
        31,
        30,
        31,
        31,
        30,
        31,
        30,
        31
    ][month - 1];
    if (day < 1 || day > daysInMonth) return null;

    return `${match[3]}-${match[2]}-${match[1]}`;
}

function formatDisplayDate(isoDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate ?? ""));
    if (!match) return "";

    const displayDate = `${match[3]}/${match[2]}/${match[1]}`;
    return parseDisplayDate(displayDate) ? displayDate : "";
}

function validatePdfRequirements(cart) {
    document.querySelectorAll(".missing-brand-row").forEach(row => {
        row.classList.remove("missing-brand-row");
    });

    const siteInput = document.getElementById("Site");
    if (!siteInput?.value.trim()) {
        showToast("Please enter the Site Name.", true);
        siteInput?.scrollIntoView({ behavior: "smooth", block: "center" });
        siteInput?.focus();
        return false;
    }

    const dateInput = document.getElementById("date");
    const isoDate = parseDisplayDate(dateInput?.value);
    if (!String(dateInput?.value ?? "").trim()) {
        showToast("Please select the Date.", true);
        dateInput?.scrollIntoView({ behavior: "smooth", block: "center" });
        dateInput?.focus();
        return false;
    }
    if (!isoDate) {
        showToast("Please enter a valid Date in DD/MM/YYYY format.", true);
        dateInput?.scrollIntoView({ behavior: "smooth", block: "center" });
        dateInput?.focus();
        return false;
    }

    const missingBrandIndex = cart.findIndex(item =>
        item.category !== "Extra Items" && !String(item.brand ?? "").trim()
    );
    if (missingBrandIndex !== -1) {
        const missingBrandRow = document.querySelector(
            `[data-cart-item-index="${missingBrandIndex}"]`
        );
        if (missingBrandRow) {
            missingBrandRow.classList.add("missing-brand-row");
            missingBrandRow.tabIndex = -1;
            missingBrandRow.scrollIntoView({ behavior: "smooth", block: "center" });
            missingBrandRow.focus();
        }
        showToast("Please select a Brand for all selected items.", true);
        return false;
    }

    return true;
}

function openDatePicker() {
    const datePicker = document.getElementById("datePicker");
    if (!datePicker) return;

    if (typeof datePicker.showPicker === "function") {
        datePicker.showPicker();
    } else {
        datePicker.focus();
        datePicker.click();
    }
}

// --- GLOBAL METADATA PERSISTENCE ---
function initializeGlobalInputs() {
    const dateInput = document.getElementById('date');
    const datePicker = document.getElementById('datePicker');
    const siteInput = document.getElementById('Site');

    if (dateInput && siteInput) {
        const meta = JSON.parse(localStorage.getItem(META_STORAGE_KEY) || '{}');
        if (meta.date) {
            dateInput.value = formatDisplayDate(meta.date) ||
                (parseDisplayDate(meta.date) ? meta.date : "");
        }
        if (datePicker) datePicker.value = parseDisplayDate(dateInput.value) || "";
        if (meta.site) siteInput.value = meta.site;

        dateInput.addEventListener('input', () => {
            const isoDate = parseDisplayDate(dateInput.value);
            if (datePicker) datePicker.value = isoDate || "";
            if (isoDate) {
                meta.date = isoDate;
            } else {
                delete meta.date;
            }
            localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
        });

        datePicker?.addEventListener('change', () => {
            dateInput.value = formatDisplayDate(datePicker.value);
            meta.date = datePicker.value;
            localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
        });

        siteInput.addEventListener('input', () => {
            meta.site = siteInput.value;
            localStorage.setItem(META_STORAGE_KEY, JSON.stringify(meta));
        });
    }
}

// --- DISPLAY LOGIC ---
function initializeCartDisplay() {
    window.addEventListener('storage', (e) => {
        if (e.key === CART_STORAGE_KEY) renderCartTable();
    });
    renderCartTable();
}

function renderCartTable() {
    const tbody = document.querySelector("#outputTable tbody");
    if (!tbody) return;

    const cart = getCart();
    tbody.innerHTML = "";

    if (cart.length === 0) {
        tbody.innerHTML = "<tr><td colspan='5' style='text-align:center;'>No items selected yet.</td></tr>";
        return;
    }

    // --- Group items by category in fixed order ---
    const groups = {};
    cart.forEach(item => {
        const cat = item.category || 'Uncategorized';
        if (!groups[cat]) groups[cat] = [];
        groups[cat].push(item);
    });

    let rowNumber = 1;

    // Render known categories in fixed order
    CATEGORY_ORDER.forEach(catName => {
        const items = groups[catName];
        if (!items || items.length === 0) return;

        // Category header row
        tbody.innerHTML += `
            <tr class="category-header-row">
                <td colspan="5">${catName.toUpperCase()}</td>
            </tr>
        `;

        items.forEach(item => {
            const displayBrand = item.brand ? item.brand : '-';
            const escapedName  = escapeForOnclick(item.name);
            const escapedBrand = escapeForOnclick(item.brand || '');

            tbody.innerHTML += `
                <tr data-cart-item-index="${cart.indexOf(item)}">
                    <td>${rowNumber++}</td>
                    <td>${item.name}</td>
                    <td class="item-actions">
                        <button class="btn btn-remove action-btn" style="padding: 2px 6px; font-size: 0.8rem; margin-right: 5px; min-width: 20px; display: inline-block;" onclick="removeItem('${escapedName}', '${escapedBrand}')">-</button>
                        <span style="font-weight: 600; display: inline-block; min-width: 20px; text-align: center;">${item.qty}</span>
                        <button class="btn btn-add action-btn" style="padding: 2px 6px; font-size: 0.8rem; margin-left: 5px; min-width: 20px; display: inline-block;" onclick="addItem('${escapedName}', '${escapedBrand}')">+</button>
                    </td>
                    <td>${displayBrand}</td>
                    <td>
                        <button class="btn btn-remove action-btn" onclick="globalDelete('${escapedName}', '${escapedBrand}')">X</button>
                    </td>
                </tr>
            `;
        });
    });

    // Render any uncategorized items (backward compatibility)
    const uncatItems = groups['Uncategorized'];
    if (uncatItems && uncatItems.length > 0) {
        tbody.innerHTML += `
            <tr class="category-header-row">
                <td colspan="5">OTHER ITEMS</td>
            </tr>
        `;
        uncatItems.forEach(item => {
            const displayBrand = item.brand ? item.brand : '-';
            const escapedName  = escapeForOnclick(item.name);
            const escapedBrand = escapeForOnclick(item.brand || '');

            tbody.innerHTML += `
                <tr data-cart-item-index="${cart.indexOf(item)}">
                    <td>${rowNumber++}</td>
                    <td>${item.name}</td>
                    <td class="item-actions">
                        <button class="btn btn-remove action-btn" style="padding: 2px 6px; font-size: 0.8rem; margin-right: 5px; min-width: 20px; display: inline-block;" onclick="removeItem('${escapedName}', '${escapedBrand}')">-</button>
                        <span style="font-weight: 600; display: inline-block; min-width: 20px; text-align: center;">${item.qty}</span>
                        <button class="btn btn-add action-btn" style="padding: 2px 6px; font-size: 0.8rem; margin-left: 5px; min-width: 20px; display: inline-block;" onclick="addItem('${escapedName}', '${escapedBrand}')">+</button>
                    </td>
                    <td>${displayBrand}</td>
                    <td>
                        <button class="btn btn-remove action-btn" onclick="globalDelete('${escapedName}', '${escapedBrand}')">X</button>
                    </td>
                </tr>
            `;
        });
    }

    // --- Apply glow animation to the newly added/updated row ---
    if (window.__lastAdded) {
        const { name, brand } = window.__lastAdded;
        const allRows = tbody.querySelectorAll('tr:not(.category-header-row)');
        allRows.forEach(row => {
            const cells = row.querySelectorAll('td');
            if (cells.length >= 4) {
                const rowName  = cells[1]?.textContent?.trim();
                const rowBrand = cells[3]?.textContent?.trim();
                const targetBrand = brand || '-';
                if (rowName === name && rowBrand === targetBrand) {
                    row.classList.add('glow-row');
                }
            }
        });
        window.__lastAdded = null;
    }
}

function globalDelete(name, brand) {
    let cart = getCart();
    if (brand === 'null' || brand === 'undefined') brand = "";
    cart = cart.filter(item => !(item.name === name && item.brand === brand));
    saveCart(cart);
    renderCartTable();
}

// --- EXPOSE TO GLOBAL SCOPE ---
window.addItem = addItem;
window.removeItem = removeItem;
window.globalDelete = globalDelete;
window.validatePdfRequirements = validatePdfRequirements;
window.openDatePicker = openDatePicker;
window.parseDisplayDate = parseDisplayDate;
window.formatDisplayDate = formatDisplayDate;