import {
  el,
  button,
  field,
  input,
  select,
  checked,
  values,
  notice,
  run,
  money,
  readLocal,
  authSession,
  api,
  status,
  orderTime,
  linkWhatsApp,
} from './core.js';
import { createMatcher, quantityForBudget, voiceSearchLanguage } from './search.js';
const root = document.querySelector('#app');
let catalog = readLocal('sunny.catalog', {
    products: [],
    categories: [],
    settings: { name: 'Sunny Store', rounding: 5 },
  }),
  cart = readLocal('sunny.cart', []);
let watching = false, accountRequest, customerRequest, favouriteVersion = 0;
const pendingFavourites = new Map();
const isFavourite = id => pendingFavourites.get(id)?.desired ?? account?.favourites?.includes(id) ?? false;
let page = readLocal('sunny.onboardedV2', false) ? 'shop' : 'welcome',
  query = '',
  category = '',
  sort = 'default',
  limit = 20,
  onlyFavourites = false,
  account,
  loading = false,
  loaded = false;
const find = (line) => catalog.products.find((p) => p.id === line.product);
const variant = (line) => find(line)?.variants.find((v) => v.id === line.variant);
const price = (v) => v.offer ?? v.price;
const total = (v, n) => Math.round((price(v) * n) / (v.type === 'loose' ? 1000 : 1));
const subtotal = () =>
  cart.reduce((sum, line) => sum + (variant(line) ? total(variant(line), line.quantity) : 0), 0);
const formButton = (label) => el('button', { class: 'primary', type: 'submit' }, label);
const textArea = (name, value = '') => el('textarea', { name, maxlength: 500 }, value);
const settings = () => catalog.settings;
const active = (o) => !['completed', 'cancelled', 'rejected'].includes(o.status);
function saveCart() {
  localStorage.setItem('sunny.cart', JSON.stringify(cart));
  localStorage.removeItem('sunny.orderKey');
}
async function customer() {
  if (!customerRequest) customerRequest = (async () => {
    const session = await authSession();
    await session.customer();
  })().finally(() => { customerRequest = undefined; });
  return customerRequest;
}
async function refreshAccount() {
  if (accountRequest) return accountRequest;
  const version = favouriteVersion;
  accountRequest = (async () => {
    await customer();
    const next = await api('dashboard');
    if (version !== favouriteVersion && account) next.favourites = account.favourites;
    account = next;
    const session = await authSession();
    if (!watching && session.watch) {
      watching = true;
      void session.watch('customer', () => void syncOrders()).catch(() => { watching = false; });
    }
  })().finally(() => { accountRequest = undefined; });
  return accountRequest;
}
function loadAccountView() {
  void refreshAccount().then(refreshViewSafely).catch(() => {
    if (!account && (page === 'orders' || page === 'profile' || (page === 'shop' && onlyFavourites)))
      notice('Could not load your account. Please reconnect and try again.');
  });
}
function openAccountView(view) {
  navigate(view);
  loadAccountView();
}
function openFavourites() {
  onlyFavourites = true; category = ''; query = ''; limit = 20;
  openAccountView('shop');
}
function paintFavourite(id) {
  for (const node of root.querySelectorAll('[data-favourite-id]')) {
    if (node.dataset.favouriteId !== id) continue;
    const fav = isFavourite(id);
    node.textContent = fav ? '♥' : '♡';
    node.setAttribute('aria-label', fav ? 'Remove favourite' : 'Save favourite');
    node.setAttribute('aria-pressed', String(fav));
  }
}
function toggleFavourite(id) {
  const existing = pendingFavourites.get(id);
  if (existing) {
    existing.desired = !existing.desired;
    paintFavourite(id);
    return;
  }
  const task = { desired: !isFavourite(id) };
  pendingFavourites.set(id, task);
  paintFavourite(id);
  void (async () => {
    try {
      if (!account) await refreshAccount();
      let saved = account.favourites?.includes(id) ?? false;
      while (saved !== task.desired) {
        const desired = task.desired;
        await api('favourite', { id, enabled: desired });
        favouriteVersion++;
        const favourites = new Set(account.favourites || []);
        if (desired) favourites.add(id); else favourites.delete(id);
        account.favourites = [...favourites];
        saved = desired;
      }
    } catch {
      notice('Could not save favourite. Please try again.');
    } finally {
      pendingFavourites.delete(id);
      paintFavourite(id);
      if (page === 'shop' && onlyFavourites) refreshViewSafely();
    }
  })();
}
function navigate(view) {
  page = view;
  render();
  window.scrollTo(0, 0);
}
let catalogRequest;
function refreshCatalog() {
  return (catalogRequest ??= loadCatalog().finally(() => { catalogRequest = undefined; }));
}
async function loadCatalog() {
  const fresh = await api('catalog');
  catalog = fresh;
  loaded = true;
  localStorage.setItem('sunny.catalog', JSON.stringify(fresh));
  const filtered = cart.filter((line) => variant(line));
  if (filtered.length !== cart.length) {
    cart = filtered;
    saveCart();
    notice('Unavailable items were removed from your cart.');
  }
}
function looseStep() {
  const rounding = Number(settings().rounding) || 5;
  let a = 250, b = rounding;
  while (b) [a, b] = [b, a % b];
  return 250 / a * rounding;
}
function looseStart(v) {
  const step = looseStep();
  return Math.max(step, Math.ceil((v.min || 1) / step) * step);
}
function add(product, v, quantity) {
  const existing = cart.find((line) => line.product === product.id && line.variant === v.id);
  const min = v.type === 'loose' ? (v.min || 1) : 1;
  if (
    !Number.isSafeInteger(quantity) ||
    quantity < 1 || (existing?.quantity || 0) + quantity < min ||
    quantity > (v.type === 'loose' ? 1000000 : 999) ||
    (v.type === 'loose' && quantity % settings().rounding)
  )
    throw Error('Enter a valid quantity or weight.');
  if (existing) {
    if (existing.quantity + quantity > (v.type === 'loose' ? 1000000 : 999))
      throw Error('The cart quantity exceeds the limit.');
    existing.quantity += quantity;
  } else cart.push({ product: product.id, variant: v.id, quantity });
  saveCart();
}
// Reuse one decorative face across catalogue and detail renders.
const jelly = el('span', { class: 'sunny-jelly', 'aria-hidden': 'true' }, el('span', {}));
const jellyVisibility = typeof IntersectionObserver === 'function'
  ? new IntersectionObserver(entries => {
      jelly.classList.toggle('visible', entries[entries.length - 1].isIntersecting);
    })
  : null;
jellyVisibility?.observe(jelly);
document.addEventListener('visibilitychange', () => {
  jelly.classList.toggle('motion-paused', document.hidden);
  if (document.hidden) jelly.getAnimations().filter(animation => !('animationName' in animation)).forEach(animation => animation.cancel());
});

function cartButton() {
  const control = button('Cart · ' + cart.length + ' · ' + money(subtotal()), () => navigate('cart'), 'primary sunny-cart');
  control.prepend(jelly);
  return control;
}

function celebrateAdd() {
  if (!jelly.isConnected || !jelly.animate || document.hidden ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const bounds = jelly.getBoundingClientRect();
  if (bounds.bottom <= 0 || bounds.top >= innerHeight || !bounds.width) return;
  jelly.getAnimations().filter(animation => !('animationName' in animation)).forEach(animation => animation.cancel());
  jelly.animate([
    { transform: 'none' },
    { transform: 'scale(1.16,.76)' },
    { transform: 'translateY(-6px) scale(.9,1.15)' },
    { transform: 'scale(1.08,.9)' },
    { transform: 'none' },
  ], { duration: 390, easing: 'ease-out' });
}

function quantityStepper(quantity, increment = 1, labelText = 'Quantity') {
  const min = Number(quantity.min) || 1;
  const max = Number(quantity.max) || 999;
  quantity.max = String(max);
  quantity.setAttribute('inputmode', 'numeric');
  const adjust = (delta) => {
    const current = Number(quantity.value) || min;
    quantity.value = String(Math.max(min, Math.min(max, Math.trunc(current) + delta)));
    quantity.dispatchEvent(new Event('input', { bubbles: true }));
    quantity.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const minus = button('−', () => adjust(-increment), 'secondary qty-minus');
  const plus = button('+', () => adjust(increment), 'secondary qty-plus');
  minus.setAttribute('aria-label', 'Decrease quantity');
  plus.setAttribute('aria-label', 'Increase quantity');
  const sync = () => {
    minus.disabled = Number(quantity.value) <= min;
    plus.disabled = Number(quantity.value) >= max;
  };
  quantity.addEventListener('input', sync);
  quantity.addEventListener('change', sync);
  const wrapper = el('div', { class: 'quantity-stepper' }, minus, quantity, plus);
  quantity.id ||= 'sunny-quantity-' + (++quantitySequence);
  const label = el('label', { for: quantity.id }, labelText);
  sync();
  return el('div', { class: 'field quantity-field' }, label, wrapper);
}
let quantitySequence = 0;
function variantPicker(product) {
  const first = product.variants[0];
  const picker = select(
    'variant',
    product.variants.map((v) => [
      v.id,
      (v.label ?? '') + ' · ' + money(price(v)) + (v.type === 'loose' ? ' / kg' : ''),
    ]),
    page === 'product' && product.variants.some(v => v.id === detailVariantId) ? detailVariantId : first.id,
  );
  const controls = el('div', { class: 'variant-controls' });
  const action = el('div', { class: 'catalog-action' });
  const currentPrice = el('p', { class: 'catalog-price', 'aria-live': 'polite' });
  const form = el(
    'form',
    {
      class: 'product-purchase',
      onsubmit: run(async () => {
        const v = product.variants.find((v) => v.id === picker.value),
          count = Number(form.elements.quantity.value);
        add(product, v, count);
        render();
        celebrateAdd();
      }),
    },
    currentPrice,
    product.variants.length > 1 ? field('Option', picker) : null,
    el('div', { class: 'purchase-controls' }, controls, action),
  );
  function show() {
    const v = product.variants.find((v) => v.id === picker.value),
      loose = v.type === 'loose',
      rounding = settings().rounding;
    currentPrice.replaceChildren(
      el('strong', {}, money(price(v))),
      ...(v.offer != null && v.offer < v.price ? [el('del', {}, money(v.price))] : []),
      el('span', {}, loose ? '/ kg' : (v.label ?? '')),
    );
    form.classList.toggle('purchase-loose', loose);
    const weight = input('quantity', loose ? looseStart(v) : 1, {
      type: 'number',
      required: true,
      min: loose ? Math.ceil((v.min || 1) / rounding) * rounding : 1,
      step: loose ? rounding : 1,
    });
    const line = cart.find(item => item.product === product.id && item.variant === v.id);
    const increment = loose ? looseStep() : 1;
    const max = loose ? 1000000 : 999;
    if (line) {
      const minus = button('−', run(async () => {
        if (line.quantity - increment < (loose ? Math.max(looseStart(v), v.min || 1) : 1)) {
          cart = cart.filter(item => item !== line);
        } else {
          line.quantity -= increment;
        }
        saveCart();
        render();
      }), 'secondary qty-minus');
      const plus = button('+', run(async () => {
        add(product, v, increment);
        render();
        celebrateAdd();
      }), 'secondary qty-plus');
      minus.setAttribute('aria-label', 'Decrease quantity');
      plus.setAttribute('aria-label', 'Increase quantity');
      plus.disabled = line.quantity + increment > max;
      action.replaceChildren(el('div', { class: 'catalog-cart-stepper' }, minus,
        el('output', { 'aria-label': 'Quantity in cart', 'aria-live': 'polite' }, loose ? (line.quantity >= 1000 ? (line.quantity / 1000) + 'kg' : line.quantity + 'g') : String(line.quantity)), plus));
    } else {
      const addButton = formButton(page === 'product' ? 'Add to cart' : 'Add');
      addButton.setAttribute('aria-label', 'Add to cart');
      action.replaceChildren(addButton);
    }
    if (!loose || page !== 'product') {
      weight.type = 'hidden';
      controls.replaceChildren(weight);
      return;
    }
    const amount = input('amount', (total(v, Number(weight.value)) / 100).toFixed(2), {
      type: 'number',
      min: 0,
      step: '0.01',
    });
    const estimate = el('output', {}, money(total(v, Number(weight.value))));
    weight.addEventListener('input', () => {
      amount.value = (total(v, Number(weight.value)) / 100).toFixed(2);
      estimate.textContent = money(total(v, Number(weight.value)));
    });
    amount.addEventListener('input', () => {
      weight.value = quantityForBudget(Math.round(Number(amount.value) * 100), price(v), rounding);
      estimate.textContent = money(total(v, Number(weight.value)));
    });
    controls.replaceChildren(
      el('details', { class: 'loose-picker', open: true },
        el('summary', {}, 'Weight / budget'),
        el('div', { class: 'loose-fields' }, field('Weight (g)', weight), field('Budget (₹)', amount), estimate)),
    );
  }
  picker.addEventListener('change', () => { if (page === 'product') detailVariantId = picker.value; show(); });
  show();
  return form;
}
let selectedProductId, catalogueScroll = 0, detailImageIndex = 0, detailVariantId;
function openProduct(product) {
  selectedProductId = product.id;
  catalogueScroll = window.scrollY;
  detailImageIndex = 0;
  detailVariantId = undefined;
  navigate('product');
}
function backToCatalogue() {
  page = 'shop';
  render();
  window.scrollTo(0, catalogueScroll);
}
function productFavourite(product) {
  const fav = isFavourite(product.id);
  const favourite = button(fav ? '♥' : '♡', () => toggleFavourite(product.id), 'secondary favourite-button');
  favourite.dataset.favouriteId = product.id;
  favourite.setAttribute('aria-label', fav ? 'Remove favourite' : 'Save favourite');
  favourite.setAttribute('aria-pressed', String(fav));
  return favourite;
}
function productImage(product, src, lazy = true) {
  return src ? el('img', { class: 'product-image', src, alt: product.name, loading: lazy ? 'lazy' : 'eager' })
    : el('div', { class: 'product-image fallback', 'aria-hidden': 'true' }, product.name.slice(0, 1).toUpperCase());
}
function productCard(product) {
  const imageLink = el('button', { type: 'button', class: 'product-image-link', 'aria-label': 'View details for ' + product.name, onclick: () => openProduct(product) }, productImage(product, product.images?.[0]));
  return el('article', { class: 'card catalog-card' },
    el('div', { class: 'catalog-media' }, imageLink, productFavourite(product)),
    el('div', { class: 'catalog-card-body' },
      el('h2', {}, el('button', { type: 'button', class: 'product-name-link', onclick: () => openProduct(product) }, product.name)),
      variantPicker(product)));
}
function productView() {
  const product = catalog.products.find(item => item.id === selectedProductId);
  if (!product) return [el('p', {}, 'This product is no longer available.')];
  const images = (product.images || []).filter(Boolean);
  detailImageIndex = Math.min(detailImageIndex, Math.max(0, images.length - 1));
  const hero = el('div', { class: 'detail-hero' }, productImage(product, images[detailImageIndex], false), productFavourite(product));
  const thumbs = images.length > 1 ? el('div', { class: 'detail-thumbnails', 'aria-label': 'Product images' },
    images.map((src, index) => el('button', { type: 'button', class: 'detail-thumb', 'aria-label': 'View image ' + (index + 1), 'aria-pressed': String(index === detailImageIndex), onclick: () => {
      detailImageIndex = index;
      hero.querySelector('.product-image').src = src;
      thumbs.querySelectorAll('button').forEach((node, i) => node.setAttribute('aria-pressed', String(i === index)));
    } }, productImage(product, src)))) : null;
  return [
    el('article', { class: 'panel product-detail-panel' },
      el('div', { class: 'detail-gallery' }, hero, thumbs),
      el('div', { class: 'detail-info stack' },
        el('h1', {}, product.name),
        variantPicker(product),
        el('section', { class: 'detail-description' }, el('h2', {}, 'Product details'),
          el('p', {}, product.description || 'No additional description available.')))),
    el('div', { class: 'detail-cart-bar' }, cartButton())
  ];
}
function shop() {
  const s = settings();
  const search = input('search', query, {
    type: 'search',
    inputmode: 'search',
    autocomplete: 'off',
    placeholder: 'Search groceries',
    'aria-label': 'Search groceries',
  });
  const results = el('div', { class: 'grid' });
  const resultCount = el('p', { class: 'catalog-count', 'aria-live': 'polite' });
  const more = button('Load 20 more', () => {
    limit += 20;
    show();
  });
  const sorter = select(
    'sort',
    [
      ['default', 'Recommended'],
      ['name', 'Name A–Z'],
      ['low', 'Price low to high'],
      ['high', 'Price high to low'],
    ],
    sort,
  );
  sorter.setAttribute('aria-label', 'Sort products');
  function show() {
    const matchesQuery = createMatcher(query);
    const categoryNames = new Map(catalog.categories.map(c => [c.id, c.name]));
    const products = catalog.products.filter(
      (p) =>
        (!category || p.category === category) &&
        (!onlyFavourites || isFavourite(p.id)) &&
        matchesQuery(p, categoryNames.get(p.category)),
    );
    const from = (p) => Math.min(...p.variants.map(price));
    if (sort === 'name') products.sort((a, b) => a.name.localeCompare(b.name));
    if (sort === 'low' || sort === 'high')
      products.sort((a, b) => (from(a) - from(b)) * (sort === 'low' ? 1 : -1));
    resultCount.textContent = products.length + (products.length === 1 ? ' product' : ' products');
    results.replaceChildren(...products.slice(0, limit).map(productCard));
    if (!products.length)
      results.append(
        el('p', { class: 'muted' }, onlyFavourites && !account ? 'Loading favourites…' : loading && !loaded ? 'Loading groceries…' : onlyFavourites && !query && !category ? 'Tap the heart on a product to save it here.' : 'No matching groceries. Try another search or category.'),
      );
    more.hidden = products.length <= limit;
  }
  function updateSearch() {
    query = search.value;
    limit = 20;
    show();
  }
  search.addEventListener('input', (event) => {
    if (!event.isComposing) updateSearch();
  });
  search.addEventListener('compositionend', updateSearch);
  sorter.addEventListener('change', () => {
    sort = sorter.value;
    show();
  });
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  show();
  let recognition;
  const voice = Speech ? button('Voice search', () => {
    if (recognition) { recognition.stop(); return; }
    const speech = new Speech();
    recognition = speech;
    speech.lang = voiceSearchLanguage(navigator.language);
    const reset = () => {
      if (recognition !== speech) return;
      recognition = undefined;
      voice.classList.remove('listening');
      voice.textContent = '🎙';
      voice.setAttribute('aria-label', 'Voice search');
      voice.setAttribute('aria-pressed', 'false');
    };
    speech.onstart = () => {
      voice.classList.add('listening');
      voice.textContent = '●';
      voice.setAttribute('aria-label', 'Listening…');
      voice.setAttribute('aria-pressed', 'true');
    };
    speech.onresult = (event) => {
      if (!search.isConnected) return;
      search.value = event.results[0][0].transcript;
      updateSearch();
    };
    speech.onend = reset;
    speech.onerror = () => {
      reset();
      notice('Voice search unavailable. Try typing your search.');
    };
    try { speech.start(); }
    catch { reset(); notice('Voice search unavailable. Try typing your search.'); }
  }, 'secondary voice-button') : null;
  if (voice) voice.setAttribute('aria-pressed', 'false');
  const searchBar = el('div', { class: 'search header-search' }, search, voice);
  document.querySelector('header .top').append(searchBar);
  if (voice) { voice.setAttribute('aria-label', 'Voice search'); voice.textContent = '🎙'; }
  const filters = el(
    'div',
    { class: 'catalog-filters' },
    button(
      onlyFavourites ? 'Show all products' : 'Favourites',
      () => { onlyFavourites = !onlyFavourites; render(); if (onlyFavourites) loadAccountView(); },
    ),
  );
  const categories = el(
    'nav',
    { class: 'section-nav', 'aria-label': 'Categories' },
    [['', 'All groceries'], ...catalog.categories.map((c) => [c.id, c.name])].map(([id, label]) =>
      button(
        label,
        () => {
          category = id;
          limit = 20;
          render();
        },
        category === id ? 'primary' : 'secondary',
      ),
    ),
  );
  const shortcuts = el(
    'nav',
    { class: 'shop-shortcuts row', 'aria-label': 'Shopping shortcuts' },
    cartButton(),
    button(
      'My orders' + (account?.orders?.some(active) ? ' · Active' : ''),
      () => openAccountView('orders'),
    ),
  );
  return [
    el('div', { class: 'catalog-toolbar' }, shortcuts),
    s.announcement ? el('p', { class: 'store-announcement' }, s.announcement) : null,
    el(
      'div',
      { class: 'workspace' },
      el(
        'aside',
        { class: 'workspace-sidebar shop-sidebar', 'aria-label': 'Browse and filter' },
        el('h2', { class: 'category-heading' }, 'Categories'),
        el('div', { class: 'category-sort-row' },
          el('label', { class: 'compact-sort', title: 'Sort products' },
            el('span', { 'aria-hidden': 'true' }, '↕'), sorter),
          categories),
        filters,
      ),
      el(
        'section',
        { class: 'workspace-content catalog-content', 'aria-label': 'Grocery catalogue' },
        el(
          'div',
          { class: 'catalog-heading' },
          el(
            'h1',
            {},
            onlyFavourites
              ? 'Favourites'
              : catalog.categories.find((item) => item.id === category)?.name || 'Groceries',
          ),
          resultCount,
        ),
        results,
        more,
      ),
    ),
  ];
}
function cartView() {
  return [
    el('h1', {}, 'Your cart'),
    ...cart.filter(variant).map((line) => {
      const v = variant(line),
        p = find(line),
        loose = v.type === 'loose';
      const quantity = input('quantity', line.quantity, {
        type: 'number',
        min: loose ? Math.ceil(v.min / settings().rounding) * settings().rounding : 1,
        step: loose ? settings().rounding : 1,
        max: loose ? 1000000 : 999,
      });
      const lineTotal = el('strong', {}, money(total(v, line.quantity)));
      quantity.addEventListener('change', () => {
        if (!quantity.checkValidity() || !quantity.value) {
          quantity.value = line.quantity;
          return;
        }
        line.quantity = Number(quantity.value);
        saveCart();
        lineTotal.textContent = money(total(v, line.quantity));
        document.querySelector('#cartTotal').textContent = money(subtotal());
      });
      return el(
        'article',
        { class: 'panel cart-item' },
        el('div', { class: 'cart-item-image' }, productImage(p, p.images?.[0])),
        el('div', { class: 'cart-item-info' },
          el('h2', {}, p.name + ' · ' + (v.label ?? '')),
          lineTotal),
        el('div', { class: 'cart-item-controls' },
          quantityStepper(quantity, loose ? looseStep() : 1, loose ? 'Weight (g)' : 'Quantity'),
          button('Remove', () => {
            cart = cart.filter((item) => item !== line);
            saveCart();
            render();
          }, 'secondary cart-remove')),
      );
    }),
    el('p', {}, 'Subtotal ', el('strong', { id: 'cartTotal' }, money(subtotal()))),
    cart.length
      ? button(
          'Checkout',
          run(async () => {
            await refreshCatalog();
            await refreshAccount();
            navigate(cart.length ? 'checkout' : 'cart');
          }),
          'primary',
        )
      : el('p', {}, 'Your cart is empty.'),
  ];
}
function indiaMinute() {
  return new Date(Date.now() + 330 * 60000).toISOString().slice(0,16);
}
function checkout() {
  const s = settings(),
    profile = account?.profile || {};
  const options = [
    ...(s.delivery ? [['delivery', 'Home delivery']] : []),
    ...(s.pickup ? [['pickup', 'Shop pickup']] : []),
  ];
  if (!s.accepting || !options.length)
    return [el('h1', {}, 'Checkout'), el('p', {}, 'The shop is temporarily unavailable for new orders.')];
  const fulfilment = select(
    'fulfilment',
    options,
    options.find((o) => o[0] === 'pickup')?.[0] || options[0][0],
  );
  const address = textArea('address', profile.address || ''),
    addressField = field('Delivery address', address),
    hint = el('p');
  function show() {
    const delivery = fulfilment.value === 'delivery';
    addressField.hidden = !delivery;
    address.required = delivery;
    hint.textContent = delivery
      ? '₹500 minimum product subtotal. The shop verifies the 10 km radius and confirms any delivery charge with you.'
      : 'Collect from ' + s.location + '.';
  }
  fulfilment.addEventListener('change', show);
  show();
  const preferred = input('preferred', '', { type: 'datetime-local', min: indiaMinute() });
  const updatePreferredMin = () => { preferred.min = indiaMinute(); };
  preferred.addEventListener('focus', updatePreferredMin);
  preferred.addEventListener('change', updatePreferredMin);
  const form = el(
    'form',
    {
      class: 'panel stack',
      onsubmit: run(async () => {
        updatePreferredMin();
        if (preferred.value && preferred.value < preferred.min) {
          preferred.reportValidity();
          throw Error('Choose a preferred date and time that is not in the past (India time).');
        }
        if (!navigator.onLine) throw Error('Reconnect before placing an order.');
        const data = values(form);
        let requestId = localStorage.getItem('sunny.orderKey');
        if (!requestId) {
          requestId = crypto.randomUUID();
          localStorage.setItem('sunny.orderKey', requestId);
        }
        const result = await api('place', {
          ...data,
          consent: form.elements.consent.checked,
          requestId,
          lines: cart,
        });
        cart = [];
        saveCart();
        notice('Order placed. Reference ' + result.id.slice(0, 8) + '.');
        try {
          await refreshAccount();
        } finally {
          navigate('orders');
        }
      }),
    },
    field('Fulfilment', fulfilment),
    hint,
    field('Name', input('name', profile.name, { required: true, maxlength: 80, autocomplete: 'name' })),
    field(
      'Mobile number',
      input('phone', profile.phone, { type: 'tel', required: true, autocomplete: 'tel' }),
    ),
    addressField,
    field(
      'Payment at fulfilment',
      select(
        'payment',
        [
          ['cash', 'Cash'],
          ['upi', 'Direct UPI'],
        ],
        'cash',
      ),
    ),
    s.upi ? el('p', {}, 'Shop UPI ID ' + s.upi) : null,
    field('Preferred date and time (India, optional)', preferred),
    field('Special instructions (optional)', textArea('instructions')),
    el(
      'label',
      {},
      checked('consent', false),
      'I agree that Sunny Store can use my contact and order details to fulfil my order. I can request deletion from my profile menu.',
    ),
    el('section', { class: 'checkout-summary' },
      el('h2', {}, 'Order summary'),
      ...cart.filter(variant).map(line => el('div', { class: 'row between' },
        el('span', {}, find(line).name + ' · ' + variant(line).label),
        el('strong', {}, money(total(variant(line), line.quantity))))),
      el('div', { class: 'row between checkout-total' }, el('strong', {}, 'Product subtotal'), el('strong', {}, money(subtotal()))),
      el('p', { class: 'muted' }, 'Delivery charges, if applicable, will be confirmed by the shop.')),
    formButton('Place order'),
  );
  form.elements.consent.required = true;
  return [el('h1', {}, 'Checkout'), form];
}
function receipt(order) {
  return el(
    'div',
    { class: 'receipt' },
    el('h2', { class: 'receipt-heading' }, settings().name + ' order receipt'),
    el(
      'p',
      { class: 'order-reference' },
      el('span', { class: 'full-order-id' }, order.id),
      el('span', { class: 'short-order-id' }, '#' + order.id.slice(0, 8)),
      ' · ' + orderTime(order.createdAt),
    ),
    el('p', {}, order.name + ' · ' + status(order.fulfilment)),
    el(
      'ul',
      { class: 'receipt-lines' },
      order.lines.map((line) =>
        el(
          'li',
          {},
          line.name + ' · ' + line.label + ' × ' + line.quantity + (line.type === 'loose' ? ' g' : ''),
          el('strong', {}, money(line.total)),
        ),
      ),
    ),
    el(
      'dl',
      { class: 'receipt-totals' },
      el('dt', {}, 'Subtotal'),
      el('dd', {}, money(order.subtotal)),
      el('dt', {}, 'Delivery'),
      el('dd', {}, money(order.deliveryFee)),
      el('dt', { class: 'receipt-grand' }, 'Total'),
      el('dd', { class: 'receipt-grand' }, money(order.total)),
    ),
    el('p', { class: 'receipt-note' }, 'This receipt is not proof of payment.'),
  );
}
function orders() {
  const orders = account?.orders || [];
  return [
    el('section', { class: 'orders-heading' },
      el('h1', {}, 'My orders'),
      el('p', {}, 'Track your orders and view previous purchases.'),
      orders.length ? el('div', { class: 'orders-overview' },
        el('span', {}, el('strong', {}, String(orders.filter(active).length)), ' active'),
        el('span', {}, el('strong', {}, String(orders.filter(o => o.status === 'completed').length)), ' completed')) : null),
    ...(account?.orders || [])
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((o) => {
        const controls = [];
        if (active(o))
          controls.push(
            button(
              o.cancellationRequested
                ? 'Cancellation requested'
                : ['pending', 'revision'].includes(o.status)
                  ? 'Cancel order'
                  : 'Request cancellation',
              run(async () => {
                if (o.cancellationRequested) return;
                await api('cancel', { id: o.id });
                await refreshAccount();
                render();
              }),
            ),
          );
        if (o.proposal)
          controls.push(
            el(
              'div',
              { class: 'panel' },
              el('h3', {}, 'Proposed changes'),
              el('p', {}, o.proposal.reason),
              el(
                'ul',
                {},
                o.proposal.lines.map((l) =>
                  el(
                    'li',
                    {},
                    l.name +
                      ' ' +
                      l.label +
                      ' × ' +
                      l.quantity +
                      (l.type === 'loose' ? ' g' : '') +
                      ' · ' +
                      money(l.total),
                  ),
                ),
              ),
              el(
                'p',
                {},
                'Delivery ' + money(o.proposal.deliveryFee) + ' · New total ' + money(o.proposal.total),
              ),
              button(
                'Confirm revision',
                run(async () => {
                  await api('confirm', { id: o.id, proposal: o.proposal.id });
                  await refreshAccount();
                  render();
                }),
                'primary',
              ),
            ),
          );
        const entry = el(
          'article',
          { class: 'panel order-card customer-order', 'data-status': o.status },
          el('p', { class: 'pill order-status', 'data-status': o.status }, status(o.status)),
          o.reason ? el('p', {}, o.reason) : null,
          receipt(o),
          el(
            'div',
            { class: 'row tools order-actions' },
            linkWhatsApp(settings().whatsapp, [
              'Hello Sunny Store,',
              '',
              'I would like to enquire about my order.',
              '',
              '*Order ID:* ' + o.id,
              '*Status:* ' + status(o.status),
              '*Order total:* ' + money(o.total),
              '',
              'Thank you.'
            ].join('\n')),
            button('Print receipt', () => {
              entry.classList.add('print-target');
              document.body.classList.add('printing');
              window.print();
              document.body.classList.remove('printing');
              entry.classList.remove('print-target');
            }),
            button(
              'Buy again',
              run(async () => {
                await refreshCatalog();
                let count = 0;
                for (const l of o.lines) {
                  const v = variant(l);
                  if (v) {
                    try {
                      add(find(l), v, l.quantity);
                      count++;
                    } catch {
                      continue;
                    }
                  }
                }
                notice(
                  count === o.lines.length
                    ? 'Order items added to cart.'
                    : 'Some previous items are unavailable or have changed.',
                );
                navigate('cart');
              }),
            ),
            controls,
          ),
        );
        return entry;
      }),
    !account ? el('p', { class: 'muted' }, 'Loading orders…') : !orders.length ? el('section', { class: 'panel orders-empty' },
      el('div', { class: 'orders-empty-symbol', 'aria-hidden': 'true' }, '▤'),
      el('h2', {}, 'No orders yet'),
      el('p', { class: 'muted' }, 'Your grocery orders will appear here after checkout.'),
      button('Start shopping', () => { onlyFavourites = false; category = ''; query = ''; navigate('shop'); }, 'primary')) : null,
  ];
}
function finishWelcome() {
  localStorage.setItem('sunny.onboardedV2', 'true');
  navigate('shop');
  loadAccountView();
}
function detailsForm(onSaved) {
  const profile = account?.profile || {};
  const form = el('form', { class: 'panel stack', onsubmit: run(async () => {
    await customer();
    await api('saveProfile', { ...values(form), consent: form.elements.consent.checked });
    await refreshAccount();
    onSaved();
  }) },
    el('h2', {}, 'Enter your details'),
    field('Name', input('name', profile.name || '', { required: true, maxlength: 80, autocomplete: 'name' })),
    field('Mobile number', input('phone', profile.phone || '', { type: 'tel', inputmode: 'tel', required: true, maxlength: 24, autocomplete: 'tel' })),
    field('Delivery address (optional)', textArea('address', profile.address || '')),
    el('label', {}, checked('consent', false), 'I agree to Sunny Store using these details to manage my profile and fulfil orders.'),
    formButton('Save and continue'));
  form.elements.consent.required = true;
  return form;
}
function welcomeView() {
  const brand = settings();
  return [el('section', { class: 'welcome-screen panel stack' },
    el('img', { src: brand.logo || '/icons/sunny-192.png', alt: '', width: 88, height: 88 }),
    el('h1', {}, 'Welcome to ' + (brand.name || 'Sunny Store')),
    el('p', { class: 'muted' }, 'Your neighbourhood grocery store.'),
    button('Continue as guest', finishWelcome, 'primary'),
    button('Enter your details', () => navigate('details')),
    el('a', { class: 'owner-entry-link', href: '/owner/' }, 'Store owner sign in'),
    el('p', { class: 'muted' }, 'No password or OTP. Your saved details and orders are linked to this browser.'))];
}
// Native dialog supplies modal focus containment, Escape and background inertness.
const profileGlyph = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
profileGlyph.setAttribute('viewBox', '0 0 24 24');
profileGlyph.setAttribute('aria-hidden', 'true');
for (const [tag, attrs] of [['circle', { cx: 12, cy: 8, r: 3.5 }], ['path', { d: 'M4 21v-2a8 8 0 0 1 16 0v2' }]]) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  profileGlyph.append(node);
}

const profileDrawer = el('dialog', { class: 'profile-drawer', 'aria-labelledby': 'profile-menu-title' });
document.body.append(profileDrawer);
function closeProfileMenu() {
  if (profileDrawer.open) profileDrawer.close();
}
profileDrawer.addEventListener('close', () => {
  document.querySelector('.customer-mobile-nav button:last-child')?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('profile-menu-open');
  document.querySelector('.customer-mobile-nav button:last-child')?.focus({ preventScroll: true });
});
profileDrawer.addEventListener('click', (event) => {
  if (event.target !== profileDrawer) return;
  const r = profileDrawer.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeProfileMenu();
});
function openProfileMenu() {
  const brand = settings();
  const menuAction = (label, symbol, action) => el('button', {
    type: 'button', class: 'profile-menu-item', onclick: run(async () => { closeProfileMenu(); await action(); })
  }, el('span', { class: 'profile-menu-symbol', 'aria-hidden': 'true' }, symbol), el('span', {}, label), el('span', { 'aria-hidden': 'true' }, '›'));
  const accountPage = view => openAccountView(view);
  const faqContent = el('div', { class: 'profile-faq-content', 'aria-live': 'polite' });
  const faqSection = el('details', { class: 'profile-faq', ontoggle: async (event) => {
    if (!event.currentTarget.open || faqContent.dataset.loaded) return;
    faqContent.textContent = 'Loading…';
    try {
      const { faq } = await import('./faq.js');
      faqContent.textContent = faq;
      faqContent.dataset.loaded = 'true';
    } catch { faqContent.textContent = 'Help is unavailable offline. Please try again.'; }
  } }, el('summary', {}, 'Help & FAQs'), faqContent);
  const contactNumber = String(brand.phone || '').replace(/[^+0-9]/g, '');
  profileDrawer.replaceChildren(
    el('div', { class: 'profile-drawer-heading row between' },
      el('h2', { id: 'profile-menu-title' }, 'Your account'),
      el('button', { type: 'button', class: 'secondary profile-close', 'aria-label': 'Close profile menu', autofocus: true, onclick: closeProfileMenu }, '×')),
    el('section', { class: 'profile-menu-identity' },
      el('span', { class: 'profile-avatar', 'aria-hidden': 'true' }, profileGlyph.cloneNode(true)),
      el('strong', {}, account?.profile?.name || 'Guest customer')),
    el('nav', { class: 'profile-menu-links', 'aria-label': 'Account options' },
      menuAction('My profile', '◉', () => accountPage('profile')),
      menuAction('Edit personal details', '✎', async () => { await refreshAccount(); navigate('details'); }),
      menuAction('Shopping cart', '▣', () => navigate('cart'))),
    faqSection,
    el('section', { class: 'profile-contact stack' },
      el('h3', {}, 'Contact the shop'),
      el('p', {}, brand.location || 'Kirari Suleman Nagar, Delhi'),
      el('p', {}, 'Shop hours: ' + (brand.hours || '7 AM – 10 PM')),
      contactNumber ? el('a', { href: 'tel:' + contactNumber }, 'Call shop') : null,
      linkWhatsApp(brand.whatsapp, 'Hello Sunny Store')),
    el('section', { class: 'profile-privacy' },
      el('h3', {}, 'Privacy'),
      el('p', { class: 'muted' }, 'Your orders and favourites are linked to this browser. Clearing browser data or switching devices can remove access.'),
      el('button', { type: 'button', class: 'profile-delete-request', onclick: run(async () => {
        if (!window.confirm('Submit a request to delete your customer information?')) return;
        await customer();
        await api('requestDeletion', {});
        closeProfileMenu();
        notice('Deletion request submitted.');
      }) }, 'Request data deletion')),
    el('div', { class: 'profile-exit-actions' },
      el('a', { class: 'owner-entry-link', href: '/owner/' }, 'Store owner sign in'),
      button('Return to welcome', () => {
        closeProfileMenu();
        localStorage.removeItem('sunny.onboardedV2');
        onlyFavourites = false;
        category = '';
        query = '';
        notice('');
        navigate('welcome');
      })),
    el('p', { class: 'profile-menu-footer muted' }, brand.name || 'Sunny Store')
  );
  profileDrawer.showModal();
  document.querySelector('.customer-mobile-nav button:last-child')?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('profile-menu-open');
}
function profileView() {
  const p = account?.profile || {};
  return [
    el('h1', {}, 'Your profile'),
    el('section', { class: 'panel stack' },
      el('h2', {}, p.name || 'Guest customer'),
      el('p', { class: 'muted' }, 'No password or OTP required. Your account is linked to this browser.'),
      p.phone ? el('p', {}, 'Mobile: ' + p.phone) : null,
      p.address ? el('p', {}, 'Saved address: ' + p.address) : null,
      button('Edit personal details', () => navigate('details')),
      button('Browse groceries', () => { onlyFavourites = false; navigate('shop'); })),
  ];
}
function roundedIcon(path) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [k,v] of Object.entries({viewBox:'0 0 24 24', 'aria-hidden':'true', fill:'none', stroke:'currentColor', 'stroke-width':'1.8', 'stroke-linecap':'round', 'stroke-linejoin':'round'})) svg.setAttribute(k,v);
  const p = document.createElementNS(svg.namespaceURI, 'path');
  p.setAttribute('d',path); svg.append(p); return svg;
}
const themeToggle = el('button', {type:'button', class:'theme-toggle'});
function applyTheme(dark) {
  document.documentElement.dataset.customerTheme = dark ? 'dark' : 'light';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.replaceChildren(roundedIcon(dark ? 'M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z' : 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#172033' : '#2563EB');
}
themeToggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.customerTheme !== 'dark';
  applyTheme(dark);
  try { localStorage.setItem('sunny.darkMode', JSON.stringify(dark)); } catch {}
});
document.querySelector('header .top').prepend(themeToggle);
applyTheme(readLocal('sunny.darkMode', false));
function customerNav() {
  const item = (label, symbol, selected, callback) => el('button', {
    type: 'button', class: selected ? 'mobile-nav-active' : '',
    'aria-current': selected ? 'page' : null, 'aria-haspopup': label === 'Profile' ? 'dialog' : null, 'aria-expanded': label === 'Profile' ? String(profileDrawer.open) : null, onclick: callback
  }, el('span', { class: 'nav-symbol', 'aria-hidden': 'true' }, roundedIcon(symbol)), label);
  return el('nav', { class: 'customer-mobile-nav', 'aria-label': 'Mobile customer navigation' },
    item('Home', 'M3 10.5 10.5 4a2.3 2.3 0 0 1 3 0l7.5 6.5V19a2 2 0 0 1-2 2h-4v-6a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v6H5a2 2 0 0 1-2-2Z', page === 'shop' && !onlyFavourites, () => { onlyFavourites = false; category = ''; query = ''; navigate('shop'); }),
    item('Favourites', 'M20.8 5.8a5.5 5.5 0 0 0-7.8 0L12 6.9l-1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z', page === 'shop' && onlyFavourites, openFavourites),
    item('Orders', 'M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1ZM8 11h8m-8 5h8', page === 'orders', () => openAccountView('orders')),
    item('Profile', 'M12 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM4 21v-2a8 8 0 0 1 16 0v2', page === 'profile', openProfileMenu)
  );
}
function render() {
  document.querySelector('header .header-search')?.remove();
  root.dataset.view = page;
  const branding = settings();
  document
    .querySelector('.brand')
    .replaceChildren(
      ...(branding.logo ? [el('img', { src: branding.logo, alt: '', width: 30, height: 30 })] : []),
      branding.name || 'Sunny Store',
    );
  const views = { shop, product: productView, cart: cartView, checkout, orders, profile: profileView, welcome: welcomeView, details: () => [detailsForm(finishWelcome)] };
  root.replaceChildren(
    ['shop', 'welcome'].includes(page)
      ? nullNode()
      : el(
          'nav',
          { class: 'row tools' },
          page === 'product' ? button('← Back', backToCatalogue) : button(page === 'details' ? 'Back' : 'Browse groceries', () => navigate(page === 'details' ? (readLocal('sunny.onboardedV2', false) ? 'profile' : 'welcome') : 'shop')),
          page === 'checkout' ? button('Back to cart', () => navigate('cart')) : null,
        ),
    ...views[page]().filter(Boolean),
    ['welcome', 'details'].includes(page) ? nullNode() : customerNav(),
  );
}
function nullNode() {
  return document.createTextNode('');
}
function refreshViewSafely() {
  const focused = document.activeElement;
  // Never replace a live mobile text field during async catalogue updates.
  if (profileDrawer.open || focused?.matches('input, textarea, select') || page === 'details' || page === 'checkout') return;
  render();
}
loading = true;
render();
if (page === 'shop') loadAccountView();
void refreshCatalog()
  .catch(() => notice('Showing saved groceries. Reconnect for current prices and checkout.'))
  .finally(() => {
    loading = false;
    refreshViewSafely();
  });
if ('serviceWorker' in navigator)
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
async function syncOrders() {
  if (!account || !navigator.onLine || document.hidden || !['shop', 'orders'].includes(page)) return;
  try {
    const previous = JSON.stringify([account.orders, account.favourites]);
    await refreshAccount();
    const changed = previous !== JSON.stringify([account.orders, account.favourites]);
    if (changed) refreshViewSafely();
  } catch {
    /* The last successfully loaded order history remains visible. */
  }
}
let lastOrderPoll = 0;
setInterval(() => {
  const now = Date.now();
  if (document.hidden || !navigator.onLine || now - lastOrderPoll < (watching ? 180000 : 60000)) return;
  lastOrderPoll = now; void syncOrders();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void syncOrders();
});
window.addEventListener('online', () => {
  if (page === 'shop')
    void refreshCatalog()
      .then(refreshViewSafely)
      .catch(() => {});
});
