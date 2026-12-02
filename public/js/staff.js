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
  list,
  authSession,
  api,
  status,
  orderTime,
  linkWhatsApp,
  download,
} from './core.js';
const root = document.querySelector('#app'),
  ownerPage = location.pathname.startsWith('/owner');
let unsubscribe;
let state,
  session,
  tab = 'Dashboard',
  known = new Set(),
  audio,
  ownerSoundEnabled = false,
  openedOrder;
const formButton = (label) => el('button', { class: 'primary', type: 'submit' }, label);
const textarea = (name, value = '', attrs = {}) => el('textarea', { name, ...attrs }, value);
const panel = (title, ...content) => el('section', { class: 'panel stack' }, el('h2', {}, title), content);
const overview = () => list(state.orders).sort((a, b) => b.createdAt - a.createdAt);
const paise = (value) => Math.round(Number(value) * 100);
const number = (name, value = 0, attrs = {}) =>
  input(name, value, { type: 'number', min: 0, required: true, ...attrs });
function form(label, submit, ...fields) {
  const node = el(
    'form',
    { class: 'stack', onsubmit: run(async () => submit(values(node), node)) },
    fields,
    formButton(label),
  );
  return node;
}
async function refresh(renderNow = true) {
  const next = await api('dashboard');
  if (ownerPage && next.role !== 'owner') throw Error('Owner access required.');
  const newOrders = list(next.orders).filter((o) => !known.has(o.id) && o.status === 'pending');
  if (state && newOrders.length && audio && (!ownerPage || ownerSoundEnabled)) {
    const beep = audio.createOscillator(),
      gain = audio.createGain();
    gain.gain.value = 0.08;
    beep.connect(gain).connect(audio.destination);
    beep.frequency.value = 620;
    beep.start();
    beep.stop(audio.currentTime + 0.25);
  }
  known = new Set(list(next.orders).map((o) => o.id));
  state = next;
  if (renderNow) render();
  else updateCounts();
  if (!unsubscribe && session.watch) unsubscribe = await session.watch('staff', () => void syncStaff());
}
async function save(action, data, message = 'Saved.') {
  await api(action, data);
  notice(message);
  await refresh();
}
function updateCounts() {
  const node = document.querySelector('#live-counts');
  if (!node) return;
  const orders = overview();
  if (ownerPage) {
    const counts = [
      ['Pending orders', 'pending', orders.filter(o => o.status === 'pending').length],
      ['Awaiting confirmation', 'revision', orders.filter(o => o.status === 'revision').length],
      ['Cancellation requests', 'cancel', orders.filter(o => o.cancellationRequested).length],
    ];
    node.replaceChildren(...counts.map(([label, kind, count]) =>
      el('li', { class: 'owner-count-row', 'data-kind': kind },
        el('span', {}, label), el('strong', {}, String(count)))));
    return;
  }
  node.textContent =
    orders.filter((o) => o.status === 'pending').length +
    ' pending review · ' +
    orders.filter((o) => o.status === 'revision').length +
    ' awaiting confirmation · ' +
    orders.filter((o) => o.cancellationRequested).length +
    ' cancellation requests';
}
function ownerIcon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  const paths = {
    refresh: ['M20 11a8 8 0 1 0-2.3 6', 'M20 4v7h-7'],
    sound: ['M3 9v6h4l5 4V5L7 9H3', 'M16 9a4 4 0 0 1 0 6', 'M19 6a8 8 0 0 1 0 12'],
    mute: ['M3 9v6h4l5 4V5L7 9H3', 'M16 9l6 6', 'M22 9l-6 6'],
    profile: ['M4 21v-2a8 8 0 0 1 16 0v2', 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'],
  };
  for (const d of paths[name]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
function ownerOrderOverview() {
  const sound = el('button', { type: 'button', class: 'secondary owner-icon-action' });
  function updateSound() {
    const label = ownerSoundEnabled ? 'Mute order alerts' : 'Enable order alerts';
    sound.setAttribute('aria-label', label);
    sound.setAttribute('title', label);
    sound.setAttribute('aria-pressed', String(ownerSoundEnabled));
    sound.replaceChildren(ownerIcon(ownerSoundEnabled ? 'sound' : 'mute'));
  }
  sound.addEventListener('click', run(async () => {
    if (ownerSoundEnabled) {
      ownerSoundEnabled = false;
      await audio?.suspend();
    } else {
      audio ??= new AudioContext();
      await audio.resume();
      ownerSoundEnabled = true;
    }
    updateSound();
    notice(ownerSoundEnabled ? 'Order alerts on' : 'Order alerts muted');
  }));
  updateSound();
  return el('section', { class: 'panel dashboard-status owner-order-overview' },
    el('div', { class: 'row between owner-overview-heading' },
      el('h2', {}, 'Order overview'),
      el('div', { class: 'row owner-overview-actions' },
        el('button', { type: 'button', class: 'secondary owner-icon-action', 'aria-label': 'Refresh', title: 'Refresh orders', onclick: run(async () => refresh()) }, ownerIcon('refresh')),
        sound)),
    el('ul', { id: 'live-counts', 'aria-live': 'polite', class: 'owner-count-list' }));
}
function signIn() {
  root.dataset.staffView = 'signin';
  if (ownerPage) {
    root.replaceChildren(el('section', { class: 'panel stack welcome-screen owner-welcome' },
      el('img', { src: '/icons/sunny-192.png', alt: '', width: 80, height: 80 }),
      el('h1', {}, 'Owner sign-in'),
      el('p', { class: 'muted' }, 'Manage your Sunny Store. Authorized owner accounts only.'),
      form('Sign in', async (data) => {
        await session.signIn(data.email, data.password);
        try { await refresh(); notice(''); }
        catch (error) { await session.signOut(); throw error; }
      },
        field('Email', input('email', '', { type: 'email', autocomplete: 'username', required: true })),
        field('Password', input('password', '', { type: 'password', autocomplete: 'current-password', required: true }))),
      el('a', { class: 'owner-entry-link', href: '/' }, 'Back to shopping')));
    return;
  }
  root.replaceChildren(
    panel(
      ownerPage ? 'Owner sign-in' : 'Admin sign-in',
      el('img', { class: 'signin-logo', src: '/icons/sunny-192.png', alt: '', width: 64, height: 64 }),
      el('p', { class: 'muted' }, 'Secure staff access · Use your assigned email and password.'),
      form(
        'Sign in',
        async (data) => {
          await session.signIn(data.email, data.password);
          try {
            await refresh();
            notice('');
          } catch (error) {
            await session.signOut();
            throw error;
          }
        },
        field('Email', input('email', '', { type: 'email', autocomplete: 'username', required: true })),
        field(
          'Password',
          input('password', '', { type: 'password', autocomplete: 'current-password', required: true }),
        ),
      ),
    ),
  );
}
function orderView(order) {
  const action = (label, type, data = {}) =>
    button(
      label,
      run(async () => save(type, { id: order.id, ...data })),
    );
  const details = el(
    'details',
    {
      open: openedOrder === order.id,
      ontoggle: (e) => {
        if (e.currentTarget.open) openedOrder = order.id;
        else if (openedOrder === order.id) openedOrder = null;
      },
    },
    el(
      'summary',
      { class: 'staff-order-summary' },
      order.id.slice(0, 8) +
        ' · ' +
        (order.name || 'Deleted customer') +
        ' · ' +
        status(order.status) +
        ' · ' +
        money(order.total),
    ),
  );
  details.append(
    el(
      'p',
      {},
      orderTime(order.createdAt) + ' · ' + status(order.fulfilment) + ' · ' + status(order.payment),
    ),
    el(
      'p',
      {},
      [order.phone, order.address, order.preferred, order.instructions].filter(Boolean).join(' · '),
    ),
    linkWhatsApp(order.phone, 'Hello from Sunny Store about order ' + order.id) || '',
    el(
      'ul',
      {},
      order.lines.map((l) =>
        el(
          'li',
          {},
          l.name +
            ' · ' +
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
      { class: 'order-reference' },
      'Products ' + money(order.subtotal) + ' · Delivery ' + money(order.deliveryFee),
    ),
  );
  const decisions = el('div', { class: 'staff-decisions' });
  if (order.proposal) details.append(el('p', {}, 'Awaiting confirmation of ' + money(order.proposal.total)));
  if (['pending', 'revision'].includes(order.status)) {
    const revised = order.proposal || order;
    const listNode = el('div', { class: 'stack' });
    const variants = list(state.products)
      .filter((p) => p.enabled && !p.deleted && state.categories?.[p.category]?.enabled)
      .flatMap((p) =>
        list(p.variants)
          .filter((v) => v.enabled)
          .map((v) => [p.id + '/' + v.id, p.name + ' · ' + v.label]),
      );
    function addLine(line = {}) {
      const product = select('variant', variants, line.product + '/' + line.variant);
      const quantity = number('quantity', line.quantity || 1, { min: 1 });
      const price = number('price', line.unitPrice === undefined ? '' : line.unitPrice / 100, {
        required: false,
        step: 0.01,
        min: 0.01,
      });
      const row = el(
        'fieldset',
        {},
        field('Item', product),
        field('Quantity (pieces or grams)', quantity),
        field('New unit price (₹, optional)', price),
      );
      row.append(button('Remove line', () => row.remove()));
      listNode.append(row);
    }
    revised.lines.forEach(addLine);
    details.append(
      el(
        'details',
        { class: 'panel order-revision' },
        el('summary', {}, 'Revise order'),
        form(
          'Send for customer confirmation',
          async (data) => {
            const lines = [...listNode.children].map((row) => {
              const [product, variant] = row.querySelector('select').value.split('/'),
                price = row.querySelector('[name=price]').value;
              return {
                product,
                variant,
                quantity: Number(row.querySelector('[name=quantity]').value),
                ...(price ? { unitPrice: paise(price) } : {}),
              };
            });
            await save('revise', { id: order.id, lines, deliveryFee: paise(data.fee), reason: data.reason });
          },
          listNode,
          button('Add line', () => addLine()),
          order.fulfilment === 'delivery'
            ? field('Delivery charge (₹)', number('fee', revised.deliveryFee / 100, { step: 0.01 }))
            : null,
          field('Reason', input('reason', '', { maxlength: 300 })),
        ),
      ),
    );
    const reject = form(
      'Reject order',
      async (data) => save('reject', { id: order.id, reason: data.reason }),
      field('Reason', input('reason', '', { required: true, maxlength: 300 })),
    );
    reject.classList.add('order-reject');
    decisions.append(reject);
  }
  if (order.status === 'pending')
    decisions.prepend(
      form(
        'Accept order',
        async (data, node) => save('accept', { id: order.id, radiusVerified: node.elements.radius?.checked }),
        order.fulfilment === 'delivery'
          ? el('label', {}, checked('radius', false), 'I verified the address is within 10 km.')
          : null,
      ),
    );
  if (decisions.children.length) details.append(decisions);
  if (order.cancellationRequested)
    details.append(
      form(
        'Approve cancellation',
        async (data, node) =>
          save('resolveCancellation', {
            id: order.id,
            approve: true,
            restoreStock: node.elements.restore.checked,
          }),
        el('label', {}, checked('restore', true), 'Restore eligible stock'),
      ),
      action('Decline cancellation', 'resolveCancellation', { approve: false }),
    );
  else {
    const transitions = {
      accepted: ['preparing', 'Start preparing'],
      preparing:
        order.fulfilment === 'delivery' ? ['out_for_delivery', 'Dispatch'] : ['ready', 'Ready for pickup'],
      ready: ['completed', 'Complete order'],
      out_for_delivery: ['completed', 'Complete order'],
    };
    if (transitions[order.status]) {
      const [next, label] = transitions[order.status];
      details.append(
        action(label, 'status', { status: next }),
        button(
          'Request cancellation',
          run(async () => save('staffCancel', { id: order.id })),
        ),
      );
    }
  }
  return el('article', { class: 'panel order-card staff-order', 'data-status': order.status }, details);
}
async function compress(file) {
  if (
    !['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'].includes(file.type) ||
    file.size > 15000000
  )
    throw Error('Use a supported image under 15 MB.');
  const img = await createImageBitmap(file),
    ratio = Math.min(1, 800 / Math.max(img.width, img.height));
  const canvas = el('canvas', {
    width: Math.max(1, Math.round(img.width * ratio)),
    height: Math.max(1, Math.round(img.height * ratio)),
  });
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  let blob;
  for (const quality of [0.85, 0.7, 0.55, 0.4]) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (blob && blob.size <= 100000) break;
  }
  if (!blob || blob.type !== 'image/webp') throw Error('WebP conversion is unavailable in this browser.');
  return blob;
}
async function upload(file) {
  const blob = await compress(file),
    { cloud, ...signed } = await api('upload', {});
  const data = new FormData();
  for (const [key, value] of Object.entries(signed)) data.append(key, value);
  data.append('file', blob, 'product.webp');
  const response = await fetch(
    'https://api.cloudinary.com/v1_1/' + encodeURIComponent(cloud) + '/image/upload',
    { method: 'POST', body: data },
  );
  if (!response.ok) throw Error('Image upload failed.');
  return (await response.json()).secure_url;
}
function productEditor(product = {}) {
  const variants = el('div', { class: 'stack' }),
    images = (product.images || []).filter(Boolean);
  const preview = el('div', { class: 'row' }),
    files = input('uploads', '', { type: 'file', accept: 'image/*', multiple: true });
  function showImages() {
    preview.replaceChildren(
      ...images.map((url, i) =>
        el(
          'div',
          {},
          el('img', { src: url, alt: 'Product image ' + (i + 1), width: 70, loading: 'lazy' }),
          button('Remove image ' + (i + 1), () => {
            images.splice(i, 1);
            showImages();
          }),
        ),
      ),
    );
  }
  showImages();
  function addVariant(v = {}) {
    const type = select(
      'type',
      [
        ['packaged', 'Packaged'],
        ['loose', 'Loose'],
      ],
      v.type || 'packaged',
    );
    const row = el(
      'fieldset',
      { class: 'stack' },
      field('Variant label', input('label', v.label, { required: true, maxlength: 70 })),
      field('Type', type),
      field(
        'Price (₹ per package or kilogram)',
        number('price', v.price === undefined ? '' : v.price / 100, { min: 0.01, step: 0.01 }),
      ),
      field(
        'Offer price (₹, optional)',
        number('offer', v.offer == null ? '' : v.offer / 100, { min: 0.01, step: 0.01, required: false }),
      ),
      field('Minimum loose weight (g)', number('min', v.min || 1, { min: 1 })),
      field('Package weight for shared stock (g)', number('grams', v.grams || 1, { min: 1 })),
      field('Initial stock (pieces or grams)', number('stock', 0)),
      el('label', {}, checked('shared', v.shared), 'Use shared bulk stock'),
      el('label', {}, checked('enabled', v.enabled !== false), 'Available to customers'),
    );
    row.dataset.variant = v.id || crypto.randomUUID();
    row.append(button('Remove variant', () => row.remove()));
    variants.append(row);
  }
  const existing = list(product.variants);
  if (existing.length) existing.forEach(addVariant);
  else addVariant();
  const categories = list(state.categories).sort((a, b) => a.position - b.position);
  return form(
    'Save product',
    async (data, node) => {
      const imageFiles = [...files.files];
      if (images.length + imageFiles.length > 3) throw Error('Use up to three images.');
      const lines = [...variants.children].map((row) => {
        const value = (name) => row.querySelector('[name=' + name + ']').value;
        const ticked = (name) => row.querySelector('[name=' + name + ']').checked;
        return {
          id: row.dataset.variant,
          label: value('label'),
          price: paise(value('price')),
          offer: value('offer') ? paise(value('offer')) : null,
          type: value('type'),
          min: Number(value('min')),
          grams: Number(value('grams')),
          stock: Number(value('stock')),
          shared: ticked('shared'),
          enabled: ticked('enabled'),
        };
      });
      const uploaded = [];
      for (const file of imageFiles) uploaded.push(await upload(file));
      await save('product', {
        id: product.id,
        name: data.name,
        description: data.description,
        keywords: data.keywords,
        category: data.category,
        images: [...images, ...uploaded],
        enabled: node.elements.available.checked,
        variants: lines,
      });
    },
    field('Product name', input('name', product.name, { required: true, maxlength: 100 })),
    field(
      'Category',
      select(
        'category',
        categories.map((c) => [c.id, c.name]),
        product.category,
      ),
    ),
    field('Description', textarea('description', product.description || '', { maxlength: 1500 })),
    field('Search keywords', input('keywords', product.keywords, { maxlength: 500 })),
    preview,
    field('Upload images (up to 3 total)', files),
    el('label', {}, checked('available', product.enabled !== false), 'Product enabled'),
    variants,
    button('Add variant', () => addVariant()),
  );
}
function products() {
  return [
    panel(
      'Add product',
      list(state.categories).length
        ? el('details', {}, el('summary', {}, 'New product'), productEditor())
        : el('p', {}, 'Create a category first.'),
    ),
    ...list(state.products).map((p) =>
      el(
        'article',
        { class: 'panel' },
        el(
          'details',
          {},
          el('summary', {}, p.name + (p.deleted ? ' · Deleted' : p.enabled ? '' : ' · Disabled')),
          productEditor(p),
          button(
            p.deleted ? 'Recover product' : 'Soft-delete product',
            run(async () => save('productState', { id: p.id, mode: p.deleted ? 'recover' : 'delete' })),
          ),
        ),
      ),
    ),
  ];
}
function categories() {
  const editor = (c) =>
    form(
      c.id ? 'Save category' : 'Create category',
      async (data, node) =>
        save('category', {
          id: c.id,
          name: data.name,
          position: Number(data.position),
          enabled: node.elements.enabled.checked,
        }),
      field('Category name', input('name', c.name, { required: true, maxlength: 80 })),
      field('Display position', number('position', c.position || 0)),
      el('label', {}, checked('enabled', c.enabled !== false), 'Enabled'),
    );
  return [
    panel('Add category', editor({})),
    ...list(state.categories)
      .sort((a, b) => a.position - b.position)
      .map((c) => panel(c.name, editor(c))),
  ];
}
function inventory() {
  const rows = el('div', { class: 'stack' });
  const variants = list(state.products).flatMap((p) =>
    list(p.variants).map((v) => ({
      p,
      v,
      key: p.id + '/' + v.id,
      stock: p.id + ':' + (v.shared ? 'bulk' : v.id),
    })),
  );
  function addRow() {
    const row = el(
      'fieldset',
      {},
      field(
        'Variant',
        select(
          'variant',
          variants.map(({ p, v, key, stock }) => [
            key,
            p.name +
              ' · ' +
              v.label +
              ' · ' +
              (state.inventory?.[stock] || 0) +
              (v.shared || v.type === 'loose' ? ' g' : ' pieces'),
          ]),
        ),
      ),
      field(
        'Stock operation',
        select('mode', [
          ['add', 'Add'],
          ['reduce', 'Reduce'],
          ['set', 'Set'],
        ]),
      ),
      field('Stock quantity (optional)', number('quantity', '', { required: false })),
      field('New price (₹, optional)', number('price', '', { required: false, min: 0.01, step: 0.01 })),
    );
    row.append(button('Remove change', () => row.remove()));
    rows.append(row);
  }
  if (variants.length) addRow();
  return [
    panel(
      'Stock and bulk price changes',
      variants.length
        ? form(
            'Apply changes',
            async () => {
              const changes = [...rows.children]
                .map((row) => {
                  const value = (name) => row.querySelector('[name=' + name + ']').value;
                  const [product, variant] = value('variant').split('/');
                  return {
                    product,
                    variant,
                    mode: value('mode'),
                    ...(value('quantity') ? { quantity: Number(value('quantity')) } : {}),
                    ...(value('price') ? { price: paise(value('price')) } : {}),
                  };
                })
                .filter((c) => c.quantity !== undefined || c.price !== undefined);
              await save('bulk', { changes });
            },
            rows,
            button('Add another change', addRow),
          )
        : el('p', {}, 'Create a product first.'),
    ),
    !ownerPage ? panel(
      'Stock history',
      ...list(state.inventoryTransactions)
        .sort((a, b) => b.at - a.at)
        .slice(0, 50)
        .map((entry) =>
          el(
            'p',
            {},
            orderTime(entry.at) +
              ' · ' +
              Object.entries(entry.changes || {})
                .map(([id, delta]) => id + ' ' + (delta > 0 ? '+' : '') + delta)
                .join(', '),
          ),
        ),
    ) : null,
  ];
}
function customers() {
  const search = input('search', '', {
      type: 'search',
      placeholder: 'Name or mobile number',
      'aria-label': 'Search customers',
    }),
    results = el('div');
  function show() {
    results.replaceChildren(
      ...Object.entries(state.customers || {})
        .filter(([, c]) => (c.name + ' ' + c.phone).toLowerCase().includes(search.value.toLowerCase()))
        .map(([uid, c]) =>
          el(
            'details',
            { class: 'panel' },
            el('summary', {}, c.name + ' · ' + c.phone),
            el('p', {}, c.address),
            linkWhatsApp(c.phone, 'Hello from Sunny Store'),
            el(
              'ul',
              {},
              overview()
                .filter((o) => o.uid === uid)
                .map((o) =>
                  el('li', {}, o.id.slice(0, 8) + ' · ' + status(o.status) + ' · ' + money(o.total)),
                ),
            ),
          ),
        ),
    );
  }
  search.addEventListener('input', show);
  show();
  return [panel('Customers', search, results)];
}
function analytics() {
  const period = select(
      'period',
      [
        ['1', 'Daily'],
        ['7', 'Weekly'],
        ['30', 'Monthly'],
      ],
      '7',
    ),
    stats = el('div'),
    canvas = el('canvas', { role: 'img', 'aria-label': 'Completed order value by day' });
  let chart;
  async function show() {
    const { default: Chart } = await import('chart.js/auto');
    if (!canvas.isConnected) return;
    const current = new Date(),
      days = [];
    for (let i = Number(period.value) - 1; i >= 0; i--) {
      const date = new Date(current.getTime() - 86400000 * i);
      days.push(
        new Intl.DateTimeFormat('en-CA', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(date),
      );
    }
    const data = days.map((day) => state.dailyAnalytics?.[day] || {}),
      sum = (key) => data.reduce((s, row) => s + (row[key] || 0), 0),
      popular = {};
    for (const day of data)
      for (const [id, p] of Object.entries(day.products || {})) {
        popular[id] ??= { name: p.name, count: 0 };
        popular[id].count += p.count;
      }
    stats.replaceChildren(
      el('p', { class: 'metric' }, money(sum('value'))),
      el('p', {}, sum('count') + ' completed orders'),
      el('h3', {}, 'Popular products'),
      el(
        'ol',
        {},
        list(popular)
          .sort((a, b) => b.count - a.count)
          .slice(0, 10)
          .map((p) => el('li', {}, p.name + ' · ' + p.count + ' order lines')),
      ),
    );
    chart?.destroy();
    chart = new Chart(canvas, {
      type: 'bar',
      data: {
        labels: days,
        datasets: [
          {
            label: 'Completed order value (₹)',
            data: data.map((row) => (row.value || 0) / 100),
            backgroundColor: '#1757d2',
          },
        ],
      },
    });
  }
  period.addEventListener('change', () => void show().catch((e) => notice(e.message)));
  setTimeout(() => void show().catch((e) => notice(e.message)), 0);
  return [panel('Completed order value', field('Period', period), stats, canvas)];
}
function settings() {
  const s = state.shopSettings || {},
    logo = input('logo', '', { type: 'file', accept: 'image/*' });
  return [
    panel(
      'Shop settings',
      form(
        'Save settings',
        async (data, node) => {
          const changes = { ...data, rounding: Number(data.rounding) };
          delete changes.logo;
          for (const key of ['accepting', 'delivery', 'pickup']) changes[key] = node.elements[key].checked;
          if (logo.files[0]) changes.logo = await upload(logo.files[0]);
          else if (node.elements.clearLogo.checked) changes.logo = '';
          await save('settings', changes);
        },
        ['name', 'location', 'hours', 'phone', 'whatsapp', 'upi', 'announcement'].map((key) =>
          field(status(key), input(key, s[key] || '')),
        ),
        field('Upload branding image', logo),
        el('label', {}, checked('clearLogo', false), 'Remove branding image'),
        field(
          'Loose weight rounding',
          select(
            'rounding',
            [
              [1, '1 g'],
              [5, '5 g'],
              [10, '10 g'],
            ],
            s.rounding || 5,
          ),
        ),
        ['accepting', 'delivery', 'pickup'].map((key) =>
          el(
            'label',
            {},
            checked(key, s[key] !== false),
            key === 'accepting' ? 'Accept new orders' : status(key) + ' enabled',
          ),
        ),
      ),
    ),
  ];
}
function csv(rows) {
  return rows
    .map((row) =>
      row
        .map((value) => {
          const cell = String(value ?? '');
          return '"' + (/^[\s]*[=+\-@]|^[\t\r\n]/.test(cell) ? "'" : '') + cell.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
}
function owner() {
  const backup = input('backup', '', { type: 'file', accept: '.json,application/json', required: true });
  return [
    panel(
      'Administrators',
      el(
        'p',
        {},
        'Create the email/password account in Firebase Authentication, then grant access using its UID.',
      ),
      ...Object.entries(state.userRoles || {}).map(([uid, role]) =>
        el(
          'div',
          { class: 'row' },
          uid + ' · ' + role,
          role === 'admin'
            ? button(
                'Revoke',
                run(async () => save('manageAdmin', { uid, enabled: false })),
              )
            : null,
        ),
      ),
      form(
        'Grant admin access',
        async (data) => save('manageAdmin', { uid: data.uid, enabled: true }),
        field('Firebase user UID', input('uid', '', { required: true })),
      ),
    ),
    panel(
      'Activity log',
      ...list(state.activityLogs)
        .sort((a, b) => b.at - a.at)
        .slice(0, 100)
        .map((entry) =>
          el(
            'p',
            {},
            orderTime(entry.at) +
              ' · ' +
              entry.role +
              ' ' +
              entry.actor +
              ' · ' +
              entry.action +
              ' ' +
              entry.target,
          ),
        ),
    ),
    panel(
      'Customer deletion requests',
      ...list(state.deletionRequests).map((request) =>
        el(
          'div',
          { class: 'row' },
          request.uid + ' · ' + status(request.status),
          request.status === 'pending'
            ? button(
                'Process deletion',
                run(async () => {
                  if (confirm('Remove identifying information from customer records?'))
                    await save('processDeletion', { uid: request.uid });
                }),
              )
            : null,
        ),
      ),
    ),
    panel(
      'Exports and recovery',
      button('Export products CSV', () =>
        download(
          'sunny-products.csv',
          csv([
            ['Product', 'Category', 'Variant', 'Price INR', 'Offer INR', 'Stock', 'Deleted'],
            ...list(state.products).flatMap((p) =>
              list(p.variants).map((v) => [
                p.name,
                state.categories?.[p.category]?.name,
                v.label,
                v.price / 100,
                v.offer == null ? '' : v.offer / 100,
                state.inventory?.[p.id + ':' + (v.shared ? 'bulk' : v.id)] || 0,
                p.deleted,
              ]),
            ),
          ]),
          'text/csv',
        ),
      ),
      button('Export orders CSV', () =>
        download(
          'sunny-orders.csv',
          csv([
            ['Order', 'Date', 'Status', 'Fulfilment', 'Subtotal INR', 'Delivery INR', 'Total INR'],
            ...overview().map((o) => [
              o.id,
              orderTime(o.createdAt),
              o.status,
              o.fulfilment,
              o.subtotal / 100,
              o.deliveryFee / 100,
              o.total / 100,
            ]),
          ]),
          'text/csv',
        ),
      ),
      button(
        'Download JSON backup',
        run(async () =>
          download('sunny-backup.json', JSON.stringify(await api('backup'), null, 2), 'application/json'),
        ),
      ),
      el(
        'p',
        {},
        'Backups contain customer information. Store them securely. Back up Cloudinary originals separately. Restoring replaces store data and pauses order placement.',
      ),
      el(
        'details',
        {},
        el('summary', {}, 'Restore manual backup'),
        form(
          'Restore backup',
          async (data) => {
            if (confirm('Replace store records with this backup and pause checkout?'))
              await save('restore', {
                backup: JSON.parse(await backup.files[0].text()),
                confirm: data.confirm,
              });
          },
          field('Backup file', backup),
          field('Type RESTORE to confirm', input('confirm', '', { required: true })),
        ),
      ),
    ),
  ];
}
function dashboard() {
  const orders = overview();
  const metric = (label, value) => el('div', { class: 'panel staff-metric' },
    el('span', { class: 'muted' }, label), el('strong', { class: 'metric' }, String(value)));
  const go = (name) => { tab = name; render(); window.scrollTo(0, 0); };
  const out = list(state.products).filter(p => p.enabled && !p.deleted).filter(p =>
    list(p.variants).some(v => v.enabled && (state.inventory?.[p.id + ':' + (v.shared ? 'bulk' : v.id)] || 0) <= 0)).length;
  return [
    el('div', { class: 'staff-metrics' },
      metric('Pending orders', orders.filter(o => o.status === 'pending').length),
      metric('Accepted orders', orders.filter(o => o.status === 'accepted').length),
      metric('Completed orders', orders.filter(o => o.status === 'completed').length),
      metric('Out of stock products', out)),
    el('section', { class: 'panel stack' }, el('h2', {}, 'Quick actions'),
      el('div', { class: 'staff-quick-actions' }, button('Add product', () => go('Products'), 'primary'),
        button('Update stock', () => go('Inventory')), button('View orders', () => go('Orders')))),
    el('h2', {}, 'Recent orders'),
    ...orders.slice(0, 5).map(orderView),
    orders.length ? null : el('p', {}, 'No orders yet.'),
  ];
}
function render() {
  root.dataset.staffView = 'dashboard';
  const tabs = {
    Dashboard: dashboard,
    Orders: () => [
      el('h2', {}, 'Orders'),
      ...overview().map(orderView),
      overview().length ? null : el('p', {}, 'No orders yet.'),
    ],
    Products: products,
    Categories: categories,
    Inventory: inventory,
    Customers: customers,
    Analytics: analytics,
  };
  if (state.role === 'owner') {
    tabs.Settings = settings;
    tabs.Owner = owner;
  }
  const goOwner = (name) => { tab = name; render(); window.scrollTo(0, 0); };
  const signOutOwner = run(async () => {
    unsubscribe?.();
    unsubscribe = undefined;
    await session.signOut();
    state = undefined;
    known.clear();
    openedOrder = undefined;
    tab = 'Dashboard';
    localStorage.removeItem('sunny.onboardedV2');
    location.assign('/');
  });
  const ownerMenu = ownerPage ? el('dialog', { class: 'profile-drawer owner-menu', 'aria-label': 'Owner menu' }) : null;
  const ownerToggle = ownerPage ? el('button', { type: 'button', class: 'profile-toggle', 'aria-label': 'Open owner menu', 'aria-haspopup': 'dialog', onclick: () => ownerMenu.showModal() }, '◉') : null;
  if (ownerPage) {
    const header = document.querySelector('header .top');
    header.querySelector('.owner-header-toggle')?.remove();
    ownerToggle.replaceChildren(ownerIcon('profile'));
    ownerToggle.classList.add('owner-header-toggle');
    header.append(ownerToggle);
    ownerMenu.append(
      el('div', { class: 'profile-drawer-heading row between' }, el('h2', {}, 'Owner account'),
        el('button', { type: 'button', class: 'secondary profile-close', 'aria-label': 'Close owner menu', onclick: () => ownerMenu.close() }, '×')),
      el('section', { class: 'profile-menu-identity' }, el('strong', {}, 'Store owner'), el('p', { class: 'muted' }, 'Manage your shop')),
      el('nav', { class: 'profile-menu-links', 'aria-label': 'Owner options' },
        ...['Categories', 'Inventory', 'Customers', 'Settings', 'Owner'].map(name =>
          button(name, () => { ownerMenu.close(); goOwner(name); }, 'profile-menu-item'))),
      button('Sign out', signOutOwner, 'secondary'),
      el('a', { class: 'owner-entry-link', href: '/' }, 'Back to shopping'));
    ownerMenu.addEventListener('click', event => {
      if (event.target !== ownerMenu) return;
      const r = ownerMenu.getBoundingClientRect();
      if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) ownerMenu.close();
    });
  }
  root.replaceChildren(
    !ownerPage ? el(
      'div',
      { class: 'dashboard-heading row between' },
      el('h1', {}, ownerPage ? 'Owner dashboard' : 'Staff dashboard'),
      button(
        'Sign out',
        run(async () => {
          unsubscribe?.();
          unsubscribe = undefined;
          await session.signOut();
          state = undefined;
          tab = 'Dashboard';
          if (ownerPage) { localStorage.removeItem('sunny.onboardedV2'); location.assign('/'); }
          else signIn();
        }),
      ),
    ) : el('h1', { class: 'owner-visually-hidden' }, 'Owner dashboard'),
    el(
      'div',
      { class: 'workspace' },
      el(
        'aside',
        { class: 'workspace-sidebar', 'aria-label': 'Staff navigation' },
        el(
          'nav',
          { class: 'section-nav staff-section-nav', 'aria-label': 'Dashboard sections' },
          Object.keys(tabs).map((name) =>
            button(
              name,
              () => {
                tab = name;
                render();
              },
              tab === name ? 'primary' : 'secondary',
            ),
          ),
        ),
      ),
      el(
        'section',
        { class: 'workspace-content', 'aria-label': tab },
        ownerPage ? (['Dashboard', 'Orders'].includes(tab) ? ownerOrderOverview() : null) : el(
          'section',
          { class: 'panel dashboard-status' },
          el('p', { id: 'live-counts', 'aria-live': 'polite' }),
          el(
            'div',
            { class: 'row' },
            button(
              'Refresh',
              run(async () => refresh()),
            ),
            button(
              'Enable new-order sound',
              run(async () => {
                audio ??= new AudioContext();
                await audio.resume();
                notice('New-order sound is enabled while this dashboard is open.');
              }),
            ),
            state.role === 'owner' && !ownerPage ? el('a', { href: '/owner/' }, 'Owner dashboard') : null,
          ),
        ),
        ...(tabs[tab] || tabs.Orders)().filter(Boolean),
      ),
    ),
    ...(ownerPage ? [ownerMenu, el('nav', { class: 'owner-bottom-nav', 'aria-label': 'Owner mobile navigation' },
      ...[['Dashboard','⌂'],['Orders','▤'],['Products','▣'],['Analytics','▥']].map(([name, symbol]) =>
        el('button', { type: 'button', class: tab === name ? 'mobile-nav-active' : '', 'aria-current': tab === name ? 'page' : null, onclick: () => goOwner(name) }, el('span', { class: 'nav-symbol', 'aria-hidden': 'true' }, symbol), name)),
      el('button', { type: 'button', onclick: () => ownerMenu.showModal() }, el('span', { class: 'nav-symbol', 'aria-hidden': 'true' }, '☰'), 'More'))] : []),
  );
  updateCounts();
}
async function start() {
  try {
    session = await authSession();
    if (session.user() && !session.user().isAnonymous) await refresh();
    else signIn();
  } catch (error) {
    notice(error.message);
    if (session) signIn();
    else root.replaceChildren(el('p', {}, 'The dashboard requires an online connection.'));
  }
}
void start();
async function syncStaff() {
  if (!state || document.hidden || !navigator.onLine) return;
  try {
    const editing =
      document.activeElement?.closest('input,textarea,select,button') ||
      document.querySelector('details[open]');
    await refresh(['Dashboard', 'Orders'].includes(tab) && !editing);
  } catch (error) {
    notice(error.message);
  }
}
setInterval(syncStaff, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void syncStaff();
});
