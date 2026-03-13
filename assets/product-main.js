/**
 * product-main.js
 * Handles: Gallery, Variant Selection, AJAX Cart (Drawer/Popup/Redirect), Tabs, Bundle
 */

/* ============================================================
   UTILITIES
   ============================================================ */
const money = (cents) =>
  Shopify?.currency
    ? new Intl.NumberFormat('en-US', { style: 'currency', currency: Shopify.currency.active }).format(cents / 100)
    : `$${(cents / 100).toFixed(2)}`;

/* ============================================================
   TOAST NOTIFICATION
   ============================================================ */
class PMToast {
  constructor() {
    this.el = document.querySelector('.pm-toast');
    if (!this.el) {
      this.el = document.createElement('div');
      this.el.className = 'pm-toast';
      document.body.appendChild(this.el);
    }
    this._timeout = null;
  }

  show(message, type = 'success', duration = 3000) {
    clearTimeout(this._timeout);
    this.el.className = `pm-toast pm-toast--${type}`;
    this.el.innerHTML = `
      ${type === 'success'
        ? `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><polyline points="9 12 11 14 15 10"/></svg>`
        : `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`
      }
      <span>${message}</span>
    `;
    this.el.classList.add('is-visible');
    this._timeout = setTimeout(() => this.el.classList.remove('is-visible'), duration);
  }
}

const toast = new PMToast();

/* ============================================================
   PRODUCT GALLERY
   ============================================================ */
class PMGallery {
  constructor(container) {
    this.container = container;
    this.mainImg = container.querySelector('.pm-gallery__main-img');
    this.mainWrap = container.querySelector('.pm-gallery__main');
    this.thumbs = Array.from(container.querySelectorAll('.pm-gallery__thumb'));
    this.prevBtn = container.querySelector('.pm-gallery__nav--prev');
    this.nextBtn = container.querySelector('.pm-gallery__nav--next');
    this.zoomBtn = container.querySelector('[data-zoom]');
    this.lightbox = document.querySelector('.pm-lightbox');
    this.lightboxImg = document.querySelector('.pm-lightbox__img');
    this.lightboxClose = document.querySelector('.pm-lightbox__close');
    this.currentIndex = 0;

    this._bindEvents();
  }

  _bindEvents() {
    this.thumbs.forEach((thumb, i) => {
      thumb.addEventListener('click', () => this.setActive(i));
    });

    this.prevBtn?.addEventListener('click', () => this.prev());
    this.nextBtn?.addEventListener('click', () => this.next());

    this.zoomBtn?.addEventListener('click', () => this.openLightbox());
    this.lightboxClose?.addEventListener('click', () => this.closeLightbox());
    this.lightbox?.addEventListener('click', (e) => {
      if (e.target === this.lightbox) this.closeLightbox();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.closeLightbox();
    });

    // Swipe support
    let startX = 0;
    this.mainWrap?.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; }, { passive: true });
    this.mainWrap?.addEventListener('touchend', (e) => {
      const diff = startX - e.changedTouches[0].clientX;
      if (Math.abs(diff) > 40) diff > 0 ? this.next() : this.prev();
    });
  }

  setActive(index) {
    if (index < 0 || index >= this.thumbs.length) return;
    this.currentIndex = index;

    const thumb = this.thumbs[index];
    const src = thumb.dataset.src;
    const alt = thumb.dataset.alt || '';

    this.thumbs.forEach(t => t.classList.remove('is-active'));
    thumb.classList.add('is-active');

    this.mainWrap?.classList.add('is-loading');
    const newImg = new Image();
    newImg.onload = () => {
      if (this.mainImg) {
        this.mainImg.src = src;
        this.mainImg.alt = alt;
      }
      this.mainWrap?.classList.remove('is-loading');
    };
    newImg.src = src;

    if (this.lightboxImg) this.lightboxImg.src = src;
  }

  prev() {
    this.setActive((this.currentIndex - 1 + this.thumbs.length) % this.thumbs.length);
  }

  next() {
    this.setActive((this.currentIndex + 1) % this.thumbs.length);
  }

  openLightbox() {
    if (!this.lightbox || !this.mainImg) return;
    this.lightboxImg.src = this.mainImg.src;
    this.lightbox.classList.add('is-open');
    document.body.style.overflow = 'hidden';
  }

  closeLightbox() {
    this.lightbox?.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  // Called by variant picker to switch to variant image
  switchToMediaId(mediaId) {
    const targetThumb = this.thumbs.find(t => t.dataset.mediaId === String(mediaId));
    if (targetThumb) {
      const index = this.thumbs.indexOf(targetThumb);
      this.setActive(index);
    }
  }
}

/* ============================================================
   VARIANT PICKER
   ============================================================ */
class PMVariantPicker {
  constructor(container) {
    this.container = container;
    this.productData = JSON.parse(container.querySelector('[data-product-json]').textContent);
    this.variants = this.productData.variants;
    this.options = this.productData.options;
    this.selectedOptions = [...(this.productData.selected_or_first_available_variant?.options || [])];

    this.priceEl = container.querySelector('[data-price-current]');
    this.comparePriceEl = container.querySelector('[data-price-compare]');
    this.priceBadgeEl = container.querySelector('[data-price-badge]');
    this.stockEl = container.querySelector('[data-stock]');
    this.variantInput = container.querySelector('input[name="id"]');
    this.atcBtn = container.querySelector('[data-atc-btn]');

    this._bindOptionButtons();
  }

  _bindOptionButtons() {
    this.container.querySelectorAll('[data-option-btn]').forEach(btn => {
      btn.addEventListener('click', () => {
        const optionIndex = parseInt(btn.dataset.optionIndex);
        const value = btn.dataset.value;

        // Update selected options
        this.selectedOptions[optionIndex] = value;

        // Update active states for this option group
        this.container.querySelectorAll(`[data-option-index="${optionIndex}"]`).forEach(b => {
          b.classList.toggle('is-active', b.dataset.value === value);
        });

        // Update option label text
        const labelEl = this.container.querySelector(`[data-option-label="${optionIndex}"]`);
        if (labelEl) labelEl.textContent = value;

        this._updateVariant();
      });
    });
  }

  _findVariant() {
    return this.variants.find(v =>
      v.options.every((opt, i) => opt === this.selectedOptions[i])
    );
  }

  _updateVariant() {
    const variant = this._findVariant();

    if (!variant) {
      if (this.atcBtn) {
        this.atcBtn.disabled = true;
        this.atcBtn.querySelector('.pm-btn__text').textContent = 'Unavailable';
      }
      return;
    }

    // Update hidden input
    if (this.variantInput) this.variantInput.value = variant.id;

    // Update prices
    if (this.priceEl) this.priceEl.textContent = money(variant.price);
    if (this.comparePriceEl) {
      if (variant.compare_at_price && variant.compare_at_price > variant.price) {
        this.comparePriceEl.textContent = money(variant.compare_at_price);
        this.comparePriceEl.style.display = '';
        if (this.priceBadgeEl) {
          const pct = Math.round((1 - variant.price / variant.compare_at_price) * 100);
          this.priceBadgeEl.textContent = `Save ${pct}%`;
          this.priceBadgeEl.style.display = '';
        }
      } else {
        this.comparePriceEl.style.display = 'none';
        if (this.priceBadgeEl) this.priceBadgeEl.style.display = 'none';
      }
    }

    // Update stock
    if (this.stockEl) {
      const available = variant.available;
      this.stockEl.className = `pm-stock pm-stock--${available ? 'in' : 'out'}`;
      this.stockEl.querySelector('.pm-stock__label').textContent = available ? 'In Stock' : 'Out of Stock';
    }

    // Update ATC button
    if (this.atcBtn) {
      this.atcBtn.disabled = !variant.available;
      this.atcBtn.querySelector('.pm-btn__text').textContent = variant.available ? 'Add to Cart' : 'Sold Out';
    }

    // Update URL
    const url = new URL(window.location.href);
    url.searchParams.set('variant', variant.id);
    window.history.replaceState({}, '', url.toString());

    // Switch gallery image
    if (variant.featured_media) {
      const gallery = window.pmGallery;
      if (gallery) gallery.switchToMediaId(variant.featured_media.id);
    }

    // Dispatch event for other components
    document.dispatchEvent(new CustomEvent('pm:variantChange', { detail: { variant } }));
  }
}

/* ============================================================
   CART SYSTEM — qty +/-, remove, live subtotal
   ============================================================ */
class PMCart {
  constructor() {
    this.cartType         = document.querySelector('[data-cart-type]')?.dataset.cartType || 'drawer';
    this.drawer           = document.querySelector('.pm-drawer');
    this.drawerOverlay    = document.querySelector('.pm-drawer__overlay');
    this.drawerItemsEl    = document.getElementById('pm-drawer-items');
    this.drawerSubtotalEl = document.querySelector('[data-subtotal]');
    this.drawerCloseBtn   = document.querySelector('.pm-drawer__close');

    this._bindDrawerEvents();
  }

  _bindDrawerEvents() {
    this.drawerCloseBtn?.addEventListener('click', () => this.closeDrawer());
    this.drawerOverlay?.addEventListener('click',  () => this.closeDrawer());

    // Delegate: qty +/- and remove inside drawer
    this.drawerItemsEl?.addEventListener('click', async (e) => {
      const itemWrap = e.target.closest('[data-line-key]');
      if (!itemWrap) return;
      const key = itemWrap.dataset.lineKey;

      if (e.target.closest('[data-qty-plus]')) {
        const qtyEl = itemWrap.closest('.pm-drawer__item')?.querySelector('[data-qty-value]');
        const newQty = parseInt(qtyEl?.textContent || 1) + 1;
        await this._changeLineQty(key, newQty);
      } else if (e.target.closest('[data-qty-minus]')) {
        const qtyEl = itemWrap.closest('.pm-drawer__item')?.querySelector('[data-qty-value]');
        const newQty = Math.max(0, parseInt(qtyEl?.textContent || 1) - 1);
        await this._changeLineQty(key, newQty);
      } else if (e.target.closest('[data-remove-item]')) {
        await this._changeLineQty(key, 0);
      }
    });
  }

  async _changeLineQty(key, qty) {
    if (this.drawerItemsEl) this.drawerItemsEl.style.opacity = '0.5';
    try {
      const res  = await fetch('/cart/change.js', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: key, quantity: qty })
      });
      const cart = await res.json();
      this._renderDrawerItems(cart);
      this._updateHeaderCount(cart.item_count);
    } catch (e) {
      console.error('Cart change failed:', e);
    } finally {
      if (this.drawerItemsEl) this.drawerItemsEl.style.opacity = '1';
    }
  }

  openDrawer() {
    if (!this.drawer) return;
    this.drawer.classList.add('is-open');
    this.drawerOverlay?.classList.add('is-open');
    document.body.style.overflow = 'hidden';
    this.refreshDrawer();
  }

  closeDrawer() {
    this.drawer?.classList.remove('is-open');
    this.drawerOverlay?.classList.remove('is-open');
    document.body.style.overflow = '';
  }

  async refreshDrawer() {
    try {
      const res  = await fetch('/cart.js');
      const cart = await res.json();
      this._renderDrawerItems(cart);
      this._updateHeaderCount(cart.item_count);
    } catch (e) {
      console.error('Cart fetch failed:', e);
    }
  }

  _renderDrawerItems(cart) {
    if (!this.drawerItemsEl) return;

    if (this.drawerSubtotalEl) {
      this.drawerSubtotalEl.textContent = money(cart.total_price);
    }

    if (cart.item_count === 0) {
      this.drawerItemsEl.innerHTML = `
        <div class="pm-drawer__empty">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48" style="opacity:.25;display:block;margin:0 auto 12px">
            <circle cx="9" cy="21" r="1"/><circle cx="20" cy="21" r="1"/>
            <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6"/>
          </svg>
          Your cart is empty
        </div>`;
      return;
    }

    this.drawerItemsEl.innerHTML = cart.items.map(item => {
      const img     = item.image ? `<img src="${item.image}" alt="${item.title}" loading="lazy">` : `<div class="pm-drawer__item-no-img"></div>`;
      const variant = item.variant_title && item.variant_title !== 'Default Title'
        ? `<div class="pm-drawer__item-variant">${item.variant_title}</div>` : '';
      return `
        <div class="pm-drawer__item">
          <div class="pm-drawer__item-img">${img}</div>
          <div class="pm-drawer__item-body">
            <div class="pm-drawer__item-top">
              <div class="pm-drawer__item-name">${item.product_title}</div>
              <button class="pm-drawer__remove" data-remove-item data-line-key="${item.key}" aria-label="Remove item">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="14" height="14">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6l-1 14H6L5 6"/>
                  <path d="M10 11v6M14 11v6M9 6V4h6v2"/>
                </svg>
              </button>
            </div>
            ${variant}
            <div class="pm-drawer__item-bottom">
              <div class="pm-drawer__qty-wrap">
                <button class="pm-drawer__qty-btn" data-qty-minus data-line-key="${item.key}" aria-label="Decrease">−</button>
                <span class="pm-drawer__qty-value" data-qty-value>${item.quantity}</span>
                <button class="pm-drawer__qty-btn" data-qty-plus data-line-key="${item.key}" aria-label="Increase">+</button>
              </div>
              <div class="pm-drawer__item-price">${money(item.final_line_price)}</div>
            </div>
          </div>
        </div>`;
    }).join('');
  }

  _updateHeaderCount(count) {
    document.querySelectorAll('[data-cart-count]').forEach(el => {
      el.textContent = count > 0 ? count : '';
    });
  }

  async addItem(items) {
    const res = await fetch('/cart/add.js', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ items })
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.description || 'Could not add to cart');
    }
    return res.json();
  }

  async handleAddToCart(items) {
    try {
      await this.addItem(items);
      if (this.cartType === 'drawer') {
        this.openDrawer();
      } else if (this.cartType === 'popup') {
        toast.show('Added to cart!', 'success');
      } else {
        window.location.href = '/cart';
      }
      const cartRes = await fetch('/cart.js');
      const cart    = await cartRes.json();
      this._updateHeaderCount(cart.item_count);
    } catch (e) {
      toast.show(e.message || 'Could not add to cart', 'error');
      throw e;
    }
  }
}

const pmCart = new PMCart();

/* ============================================================
   ADD TO CART BUTTON HANDLER
   ============================================================ */
function initAddToCart() {
  document.querySelectorAll('[data-atc-btn]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const form = btn.closest('[data-product-form]');
      if (!form) return;

      const variantId = parseInt(form.querySelector('input[name="id"]').value);
      const quantity = parseInt(form.querySelector('input[name="quantity"]')?.value || 1);

      if (!variantId) return;

      btn.classList.add('is-loading');
      btn.disabled = true;

      try {
        await pmCart.handleAddToCart([{ id: variantId, quantity }]);
      } finally {
        btn.classList.remove('is-loading');
        btn.disabled = false;
      }
    });
  });
}

/* ============================================================
   QUANTITY SELECTOR
   ============================================================ */
function initQuantitySelectors() {
  document.querySelectorAll('.pm-quantity__control').forEach(control => {
    const input = control.querySelector('.pm-quantity__input');
    const minusBtn = control.querySelector('[data-minus]');
    const plusBtn = control.querySelector('[data-plus]');

    if (!input) return;

    minusBtn?.addEventListener('click', () => {
      const min = parseInt(input.min) || 1;
      input.value = Math.max(min, parseInt(input.value) - 1);
    });

    plusBtn?.addEventListener('click', () => {
      const max = input.max ? parseInt(input.max) : Infinity;
      input.value = Math.min(max, parseInt(input.value) + 1);
    });

    input.addEventListener('change', () => {
      const min = parseInt(input.min) || 1;
      const max = input.max ? parseInt(input.max) : Infinity;
      input.value = Math.min(max, Math.max(min, parseInt(input.value) || min));
    });
  });
}

/* ============================================================
   RELATED PRODUCTS — Add to Cart buttons
   ============================================================ */
function initRelatedATC() {
  // Use event delegation on the related section (handles async-loaded recommendations)
  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-related-atc]');
    if (!btn) return;

    const variantId = parseInt(btn.dataset.variantId);
    if (!variantId) return;

    btn.classList.add('is-loading');
    btn.disabled = true;

    try {
      await pmCart.handleAddToCart([{ id: variantId, quantity: 1 }]);
      // Brief "Added!" feedback
      const textEl = btn.querySelector('.pm-btn__text');
      if (textEl) {
        const orig = textEl.textContent;
        textEl.textContent = 'Added ✓';
        setTimeout(() => { textEl.textContent = orig; }, 1800);
      }
    } catch (e) {
      // error toast handled inside handleAddToCart
    } finally {
      btn.classList.remove('is-loading');
      btn.disabled = false;
    }
  });
}

/* ============================================================
   TABS — ID-based switching (index-independent, conflict-safe)
   ============================================================ */
function initTabs() {
  document.querySelectorAll('[data-tabs-component]').forEach(tabsEl => {
    // Skip if inline script in pm-tabs.liquid already initialised this
    if (tabsEl.dataset.tabsReady) return;
    tabsEl.dataset.tabsReady = 'true';

    const tabs   = tabsEl.querySelectorAll('[data-tab]');
    const panels = tabsEl.querySelectorAll('.pm-tabs__panel');

    function hideReviewsFallback() {
      const rPanel = tabsEl.querySelector('#pm-panel-reviews');
      if (!rPanel) return;
      const fallback = rPanel.querySelector('#pm-reviews-fallback');
      if (!fallback) return;
      const appSelectors = ['#shopify-product-reviews','.jdgm-widget','#loox-widget','#ali-reviews-widget','#ryviu-widget'];
      const hasContent = appSelectors.some(sel => {
        const el = rPanel.querySelector(sel);
        return el && el.innerHTML.trim().length > 0;
      });
      if (hasContent) fallback.style.display = 'none';
    }

    tabs.forEach(tab => {
      tab.addEventListener('click', () => {
        const targetId = 'pm-panel-' + tab.dataset.tab;
        tabs.forEach(t => { t.classList.remove('is-active'); t.setAttribute('aria-selected', 'false'); });
        tab.classList.add('is-active');
        tab.setAttribute('aria-selected', 'true');
        panels.forEach(p => p.classList.remove('is-active'));
        const target = tabsEl.querySelector('#' + targetId);
        if (target) target.classList.add('is-active');
        if (tab.dataset.tab === 'reviews') setTimeout(hideReviewsFallback, 400);
      });
    });

    hideReviewsFallback();
  });
}

/* ============================================================
   BUNDLE ADD TO CART
   ============================================================ */
function initBundle() {
  const bundleBtn = document.querySelector('[data-bundle-atc]');
  if (!bundleBtn) return;

  bundleBtn.addEventListener('click', async () => {
    const bundleContainer = bundleBtn.closest('.pm-bundle');
    const items = [];

    bundleContainer.querySelectorAll('[data-bundle-variant]').forEach(el => {
      const variantId = parseInt(el.dataset.bundleVariant);
      if (variantId) items.push({ id: variantId, quantity: 1 });
    });

    if (!items.length) return;

    bundleBtn.classList.add('is-loading');
    bundleBtn.disabled = true;

    try {
      await pmCart.handleAddToCart(items);
      toast.show(`${items.length} items added to cart!`, 'success');
    } catch (e) {
      // error already shown in handleAddToCart
    } finally {
      bundleBtn.classList.remove('is-loading');
      bundleBtn.disabled = false;
    }
  });
}

/* ============================================================
   RELATED PRODUCTS — Add to Cart buttons
   ============================================================ */

/* ============================================================
   INIT
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  // Gallery
  const galleryEl = document.querySelector('.pm-gallery');
  if (galleryEl) {
    window.pmGallery = new PMGallery(galleryEl);
  }

  // Variant picker
  const productInfoEl = document.querySelector('[data-product-info]');
  if (productInfoEl) {
    new PMVariantPicker(productInfoEl);
  }

  initAddToCart();
  initQuantitySelectors();
  initTabs();
  initBundle();
  initRelatedATC();
});
