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
  titleCase,
  list,
  authSession,
  api,
  status,
  orderTime,
  linkWhatsApp,
  download,
  readLocal,
} from './core.js';
import { createMatcher, voiceSearchLanguage } from './search.js';
import { parseProductCSV, csv, errorCSV } from './product-csv.js';
import { openProductImageEditor, validateImage } from './image-edit.js';
import { ownerPushPanel, refreshOwnerPush, revokeOnLogout } from './owner-push.js';
const root = document.querySelector('#app'),
  ownerPage = true;
let unsubscribe;
let pages = {}, viewGeneration = 0;
let orderHistoryFilters={}, historyRequest=0, historyError=false;
const pagedTab = () => ({ Orders:'orders', Products:'products' })[tab];
const activeOrder = o => ['pending','revision','accepted','preparing','ready','out_for_delivery'].includes(o.status);
async function fetchPage(kind, cursor = null, append = false) {
  const generation = viewGeneration, request=kind==='orders'?++historyRequest:0;
  let result;
  try {
    result=kind==='orders'
      ? await api('orderHistory',{...orderHistoryFilters,cursor})
      : await api('staffPage?kind=' + kind + (cursor ? '&cursor=' + encodeURIComponent(cursor) : ''));
  } catch(error) {
    if(kind==='orders' && generation===viewGeneration && request===historyRequest){historyError=true;render();}
    throw error;
  }
  if(generation!==viewGeneration || (kind==='orders'&&request!==historyRequest))return;
  const previous = append ? pages[kind]?.rows || [] : [];
  pages[kind] = { rows: [...new Map([...previous, ...result.rows].map(r => [r.id,r])).values()], next: result.next };
  if(kind==='orders')historyError=false;
}
function morePage(kind) {
  const p = pages[kind];
  const label=kind==='orders'&&!p?.rows.length?'Search older orders':'Load more';
  return p?.next ? button(label, run(async () => { await fetchPage(kind,p.next,true); render(); })) : null;
}
async function applyHistoryFilters(filters) {
  orderHistoryFilters=filters; pages.orders=undefined;historyError=false;
  const generation=++viewGeneration;
  render();
  await fetchPage('orders');
  if(generation===viewGeneration)render();
}
function openHistoryFilters() {
  const dialog=el('dialog',{class:'panel order-history-filter','aria-label':'Order history filters'});
  const current=orderHistoryFilters;
  const stateSelect=select('status',[['','All statuses'],['completed','Completed'],['rejected','Rejected'],['cancelled','Cancelled']],current.status||'');
  const period=select('period',[['','All dates'],['today','Today'],['yesterday','Yesterday'],['last7','Last 7 days'],['last30','Last 30 days'],['custom','Custom dates']],current.period||'');
  const type=select('type',[['','All types'],['pickup','Pickup'],['delivery','Delivery']],current.type||'');
  const name=input('name',current.name||'',{type:'search',maxlength:80,placeholder:'Customer name'});
  const phone=input('phone',current.phone||'',{type:'tel',maxlength:24,placeholder:'Mobile number',inputmode:'tel'});
  const from=input('from',current.from||'',{type:'date'}),to=input('to',current.to||'',{type:'date'});
  const custom=el('div',{class:'order-history-dates'},field('From',from),field('To',to));
  const error=el('p',{role:'alert',class:'muted',hidden:true});
  const syncDates=()=>{const enabled=period.value==='custom';custom.hidden=!enabled;from.disabled=to.disabled=!enabled;from.required=to.required=enabled;};
  period.addEventListener('change',syncDates);syncDates();
  const apply=async data=>{
    dialog.close();
    await applyHistoryFilters(data);
  };
  const formNode=el('form',{class:'stack',onsubmit:run(async()=>{
    if(period.value==='custom' && (!from.value||!to.value||from.value>to.value)){error.textContent='Choose a valid date range.';error.hidden=false;return;}
    if(!/^[0-9+()\s-]*$/.test(phone.value)){error.textContent='Enter a valid mobile number.';error.hidden=false;return;}
    await apply({status:stateSelect.value,period:period.value,type:type.value,name:name.value.trim(),phone:phone.value.trim(),
      ...(period.value==='custom'?{from:from.value,to:to.value}:{})});
  })},
    field('Order status',stateSelect),field('Date range',period),custom,field('Order type',type),
    field('Customer name',name),field('Mobile number',phone),error,
    el('div',{class:'order-history-filter-actions'},button('Reset',run(async()=>apply({}))),formButton('Apply')));
  dialog.append(el('div',{class:'row between'},el('h2',{},'Order filters'),
    button('Close',()=>dialog.close())),formNode);
  dialog.addEventListener('close',()=>{dialog.remove();document.querySelector('.order-history-filter-trigger')?.focus({preventScroll:true});},{once:true});
  dialog.addEventListener('click',event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();}});
  document.body.append(dialog);dialog.showModal();
}
function ordersView() {
  const p=pages.orders;
  const filtered=Object.values(orderHistoryFilters).some(Boolean);
  return [
    ...overview().filter(activeOrder).map(orderView),
    el('div',{class:'order-history-heading row between'},el('h2',{},'Order history'),
      el('button',{type:'button',class:'secondary order-history-filter-trigger','aria-label':'Filter order history','aria-haspopup':'dialog',
        title:'Filter order history','data-active':String(filtered),onclick:openHistoryFilters},ownerIcon('filter'))),
    ...(p?.rows||[]).map(orderView),
    historyError ? el('p',{class:'muted',role:'status'},'Could not load order history. Try again.') :
      !p ? el('p',{class:'muted',role:'status'},'Loading order history…') :
      !p.rows.length&&!p.next ? el('p',{class:'muted',role:'status'},filtered?'No matching orders.':'No order history yet.') :
      !p.rows.length&&p.next ? el('p',{class:'muted',role:'status'},'No matches in this batch. Search older orders.') : null,
    historyError&&!p ? button('Retry history',run(async()=>{await fetchPage('orders');render();})) : morePage('orders')
  ];
}
let addingProduct = false;
const selectedProducts = new Set();
let ownerQuery = '', ownerCategory = '', ownerSort = 'default';
function ownerProductPrice(p) { const values = list(p.variants).filter(v => v.enabled !== false).map(v => v.offer ?? v.price).filter(Number.isFinite); return values.length ? Math.min(...values) : Infinity; }
function ownerProductRows() { const matchesQuery = createMatcher(ownerQuery); const rows = list(state.products).filter(p => matchesQuery(p, state.categories?.[p.category]?.name) && (!ownerCategory || p.category === ownerCategory)); if (ownerSort === 'az' || ownerSort === 'za') rows.sort((a,b) => a.name.localeCompare(b.name) * (ownerSort === 'az' ? 1 : -1)); if (ownerSort === 'low' || ownerSort === 'high') rows.sort((a,b) => (ownerProductPrice(a) - ownerProductPrice(b)) * (ownerSort === 'low' ? 1 : -1)); return rows; }
function updateOwnerResults() { if (tab === 'Products') { const target = document.querySelector('#owner-product-results'); if (target) { target.replaceChildren(...ownerProductCards()); updateBulkBar(); } } else if (tab === 'Categories') { const matchesQuery = createMatcher(ownerQuery); document.querySelectorAll('.simple-category-list li').forEach(li => { li.hidden = !matchesQuery({name:li.dataset.categoryName}); }); } }
let activeOwnerSpeech;
function ownerHeaderSearch() {
  const field = input('ownerSearch', ownerQuery, {type:'search', inputmode:'search', autocomplete:'off', placeholder:'Search...', 'aria-label':'Search products or categories'});
  function updateSearch() { ownerQuery = field.value; updateOwnerResults(); }
  field.addEventListener('input', event => { if (!event.isComposing) updateSearch(); });
  field.addEventListener('compositionend', updateSearch);
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech) return el('div',{class:'search header-search'},field);
  const voice = button('🎙', () => {
    if (activeOwnerSpeech) { activeOwnerSpeech.abort(); activeOwnerSpeech = undefined; reset(); return; }
    if (!navigator.onLine) { notice('Reconnect to use voice search.','warning'); return; }
    try {
      const speech = new Speech(); activeOwnerSpeech = speech; speech.lang = voiceSearchLanguage(navigator.language);
      speech.onstart = () => { voice.classList.add('listening'); voice.textContent = '●'; voice.setAttribute('aria-label','Listening…'); voice.setAttribute('aria-pressed','true'); };
      speech.onresult = e => { if (activeOwnerSpeech !== speech) return; if (!field.isConnected) return; field.value = e.results[0][0].transcript; updateSearch(); };
      speech.onerror = e => { if (activeOwnerSpeech !== speech) return; if (e.error !== 'aborted') notice('Voice search unavailable. Try typing your search.','warning'); activeOwnerSpeech = undefined; reset(); };
      speech.onend = () => { if (activeOwnerSpeech === speech) activeOwnerSpeech = undefined; reset(); };
      speech.start();
    } catch { activeOwnerSpeech = undefined; reset(); notice('Voice search unavailable. Try typing your search.','warning'); }
  }, 'secondary voice-button');
  function reset() { voice.classList.remove('listening'); voice.textContent = '🎙'; voice.setAttribute('aria-label','Voice search'); voice.setAttribute('aria-pressed','false'); }
  reset();
  return el('div',{class:'search header-search'},field,voice);
}
function goTab(name, openEditor = false) {
  addingProduct = name === 'Products' && openEditor === true;
  selectedProducts.clear();
  tab = name; viewGeneration++; render(); window.scrollTo(0,0);
  if (['Orders','Products','Customers','Owner'].includes(name)) void refresh().catch(e => notice(e.message,'error'));
}
let state,
  session,
  tab = new URLSearchParams(location.search).get('orders') === '1' ? 'Orders' : 'Dashboard',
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
  if (!navigator.onLine) return;
  const generation = viewGeneration;
  const next = await api('dashboard' + (tab === 'Products' ? '?products=1' : ['Customers','Owner'].includes(tab) ? '?full=1' : ''));
  if (generation !== viewGeneration || !navigator.onLine) return;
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
  if (renderNow && pagedTab() && tab !== 'Products') await fetchPage(pagedTab());
  if (generation !== viewGeneration) return;
  if (renderNow) render();
  else updateCounts();
  if (!unsubscribe && session.watch) unsubscribe = await session.watch('staff', () => void syncStaff());
}
async function save(action, data, message = 'Saved.') {
  await api(action, data);
  notice(message,'success');
  await refresh();
}
function updateCounts() {
  const node = document.querySelector('#live-counts');
  if (!node) return;
  const orders = overview();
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
  for (const [key, value] of Object.entries({ viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) svg.setAttribute(key, value);
  const paths = {
    home: ['M3 10.5 10.5 4a2.3 2.3 0 0 1 3 0l7.5 6.5V19a2 2 0 0 1-2 2h-4v-6a2 2 0 0 0-2-2h-2a2 2 0 0 0-2 2v6H5a2 2 0 0 1-2-2Z'],
    orders: ['M8 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-2M8 4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1ZM8 11h8m-8 5h8'],
    products: ['M4 7l8-4 8 4v10l-8 4-8-4ZM4 7l8 4 8-4M12 11v10M8 5l8 4'],
    analytics: ['M4 4v14a2 2 0 0 0 2 2h14M8 15v-4m5 4V7m5 8V4'],
    more: ['M5 6h14M5 12h14M5 18h14'],
    sun: ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5'],
    moon: ['M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z'],
    plus: ['M12 5v14', 'M5 12h14'],
    upload: ['M12 16V3', 'M7 8l5-5 5 5', 'M4 16v4h16v-4'],
    download: ['M12 3v13','M7 11l5 5 5-5','M4 16v4h16v-4'],
    filter: ['M3 4h18l-7 8v7l-4 2v-9Z'],
    refresh: ['M20 11a8 8 0 1 0-2.3 6', 'M20 4v7h-7'],
    sound: ['M3 9v6h4l5 4V5L7 9H3', 'M16 9a4 4 0 0 1 0 6', 'M19 6a8 8 0 0 1 0 12'],
    mute: ['M3 9v6h4l5 4V5L7 9H3', 'M16 9l6 6', 'M22 9l-6 6'],
    catalogue: ['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
    individual: ['M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12'],
    profile: ['M4 21v-2a8 8 0 0 1 16 0v2', 'M15.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0'],
  };
  for (const d of paths[name]) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.append(path);
  }
  return svg;
}
const themeToggle = el('button', {type:'button', class:'theme-toggle'});
function applyOwnerTheme(dark) {
  document.documentElement.dataset.customerTheme = dark ? 'dark' : 'light';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  themeToggle.setAttribute('aria-pressed', String(dark));
  themeToggle.replaceChildren(ownerIcon(dark ? 'moon' : 'sun'));
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#211a30' : '#7040cf');
}
themeToggle.addEventListener('click', () => {
  const dark = document.documentElement.dataset.customerTheme !== 'dark';
  applyOwnerTheme(dark);
  try { localStorage.setItem('sunny.darkMode', JSON.stringify(dark)); } catch {}
});
document.querySelector('header .top').prepend(themeToggle);
applyOwnerTheme(readLocal('sunny.darkMode', false));
function ownerOrderControls() {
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
  return el('div', { class: 'row owner-overview-actions owner-order-controls', role: 'group', 'aria-label': 'Order controls' },
    el('button', { type: 'button', class: 'secondary owner-icon-action', 'aria-label': 'Refresh', title: 'Refresh orders', onclick: run(async () => refresh()) }, ownerIcon('refresh')),
    sound);
}
function signIn() {
  root.dataset.staffView = 'signin';
  document.querySelector('header .owner-order-controls')?.remove();
  if (session.preview) {
    root.replaceChildren(panel('Development demo — mock data only', button('Enter owner demo', run(async () => { await session.signIn('owner@demo.invalid', ''); await refresh(); }), 'primary')));
    return;
  }
  if (ownerPage) {
    root.replaceChildren(el('section', { class: 'panel stack welcome-screen owner-welcome' },
      el('img', { src: '/icons/sunny-192.png', alt: '', width: 80, height: 80 }),
      el('h1', {}, 'Owner sign-in'),
      el('p', { class: 'muted' }, 'Manage your Sunny Store. Authorized owner accounts only.'),
      form('Sign in', async (data) => {
        await session.signIn(data.email, data.password);
        try { await refresh(); notice(''); void refreshOwnerPush(session, redrawPush); }
        catch (error) { await session.signOut(); throw error; }
      },
        field('Email', input('email', '', { type: 'email', autocomplete: 'username', required: true })),
        field('Password', input('password', '', { type: 'password', autocomplete: 'current-password', required: true }))),
      el('a', { class: 'owner-entry-link owner-back-shopping', href: '/' }, 'Back to shopping')));
    return;
  }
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
      el('span', { class: 'order-summary-name' }, order.name || 'Deleted customer'),
      ' · ',
      el('span', { class: 'order-summary-status', 'data-status': order.status }, status(order.status)),
      ' · ',
      el('span', { class: 'order-summary-amount' }, money(order.total)),
      el('span', { class: 'muted', style: 'display:block; flex-basis:100%; overflow-wrap:anywhere; white-space:normal' },
        order.fulfilment === 'delivery' ? 'Address: ' + (order.address || 'Not available') : 'Pickup from store'),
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
      [order.phone && 'Phone: ' + order.phone, order.preferred && 'Preferred time: ' + order.preferred, order.instructions && 'Instructions: ' + order.instructions].filter(Boolean).join(' · '),
    ),
    linkWhatsApp(order.phone, [
      'Hello' + (order.name ? ' ' + order.name : '') + ',',
      '',
      'Greetings from Sunny Store!',
      '',
      '*Order ID:* ' + order.id,
      '*Status:* ' + status(order.status),
      '*Fulfilment:* ' + status(order.fulfilment),
      '*Order total:* ' + money(order.total),
      '',
      'Thank you for shopping with Sunny Store.'
    ].join('\n'), { label: 'Send WhatsApp Message', className: 'order-whatsapp-button' }) || '',
    el(
      'ul',
      {},
      order.lines.map((l) =>
        el(
          'li',
          {},
          titleCase(l.name) +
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
  if (['pending', 'revision'].includes(order.status)) {
    decisions.append(
      button('Accept order', run(async () => {
        if (order.fulfilment === 'delivery' && !window.confirm('Confirm that the delivery address is within 10 km.')) return;
        await save('accept', { id: order.id, radiusVerified: order.fulfilment === 'delivery' });
      }), 'primary'),
      action('Reject order', 'reject'),
    );
  } else if (['accepted', 'preparing', 'ready', 'out_for_delivery'].includes(order.status)) {
    decisions.append(action('Mark Completed', 'status', { status: 'completed' }));
  }
  if (decisions.children.length) details.append(decisions);
  return el('article', { class: 'panel order-card staff-order', 'data-status': order.status }, details);
}
async function compress(file) {
  validateImage(file);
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
  if (!navigator.onLine) throw Error('Reconnect before uploading images.');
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
    images = (product.images || []).filter(Boolean).map(url=>({url}));
  const preview = el('div', { class: 'product-editor-images' }),
    files = input('uploads', '', { type: 'file', accept: 'image/*', multiple: true }),
    camera = input('camera', '', { type: 'file', accept: 'image/*', capture: 'environment' });
  for (const picker of [files, camera]) picker.addEventListener('change', () => {
    const chosen = [...picker.files];
    picker.value = '';
    if (images.length + chosen.length > 3) { notice('Use up to three images.'); return; }
    try { chosen.forEach(validateImage); } catch(error) {notice(error.message,'error');return;}
    images.push(...chosen.map(file=>({file})));
    showImages();
  });
  function showImages() {
    preview.replaceChildren(...images.map((entry,i)=>{
      const src=entry.file?URL.createObjectURL(entry.file):entry.url;
      const img=el('img',{alt:'Product image '+(i+1),width:76,height:76});
      if(entry.file) {
        const release=()=>URL.revokeObjectURL(src);
        img.addEventListener('load',release,{once:true});
        img.addEventListener('error',release,{once:true});
      }
      img.src=src;
      const edit=button('Edit image '+(i+1),run(async()=>{
        await openProductImageEditor(entry,i+1,file=>{
          const at=images.indexOf(entry);
          if(at!==-1 && preview.isConnected) {images[at]={file};showImages();}
        });
      }));
      return el('div',{class:'product-editor-image'},img,
        el('div',{class:'product-editor-image-actions'},
          edit,button('Remove image '+(i+1),()=>{images.splice(i,1);showImages();}),
          entry.file?el('small',{class:'muted'},'Not uploaded yet'):null));
    }));
  }
  showImages();
  function addVariant(v = {}) {
    const type = select(
      'type',
      [
        ['packaged', 'Packet product'],
        ['loose', 'Loose product'],
      ],
      v.type || 'packaged',
    );
    const minimum = field('Minimum purchase weight (g)', number('min', v.min || 1, { min: 1 }));
    const updateType = () => { minimum.hidden = type.value !== 'loose'; minimum.querySelector('input').disabled = minimum.hidden; };
    type.addEventListener('change', updateType);
    updateType();
    const row = el(
      'fieldset',
      { class: 'stack' },
      field('Pack size / Weight', input('label', v.label, { required: true, maxlength: 70, placeholder: 'e.g. 500 g, 1 kg, Loose' })),
      field('Type', type),
      field(
        'Price (₹ per package or kilogram)',
        number('price', v.price === undefined ? '' : v.price / 100, { min: 0.01, step: 0.01 }),
      ),
      field(
        'Offer price (₹, optional)',
        number('offer', v.offer == null ? '' : v.offer / 100, { min: 0.01, step: 0.01, required: false }),
      ),
      minimum,
      el('label', {}, checked('enabled', v.enabled !== false), 'Available to customers'),
    );
    row.dataset.variant = v.id || crypto.randomUUID();
    row.append(button('Remove size', () => row.remove()));
    variants.append(row);
  }
  const existing = list(product.variants);
  if (existing.length) existing.forEach(addVariant);
  else addVariant();
  const categories = list(state.categories).sort((a, b) => a.position - b.position);
  return form(
    'Save product',
    async (data, node) => {
      const imageEntries = [...images];
      if (imageEntries.length > 3) throw Error('Use up to three images.');
      const lines = [...variants.children].map((row) => {
        const value = (name) => row.querySelector('[name=' + name + ']').value;
        const ticked = (name) => row.querySelector('[name=' + name + ']').checked;
        return {
          id: row.dataset.variant,
          label: value('label'),
          price: paise(value('price')),
          offer: value('offer') ? paise(value('offer')) : null,
          type: value('type'),
          min: value('type') === 'loose' ? Number(value('min')) : 1,
          enabled: ticked('enabled'),
        };
      });
      const uploaded = [];
      for (const entry of imageEntries) uploaded.push(entry.file ? await upload(entry.file) : entry.url);
      await save('product', {
        id: product.id,
        editExisting: Boolean(product.id),
        name: titleCase(data.name),
        description: data.description,
        keywords: data.keywords,
        category: data.category,
        images: uploaded,
        enabled: node.elements.available.checked,
        variants: lines,
      });
    },
    field('Product name', input('name', titleCase(product.name), { required: true, maxlength: 100 })),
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
    el('div', { class: 'product-image-choices' }, field('Choose image files', files), field('Take photo (camera)', camera)),
    el('p', { class: 'muted' }, 'Up to three images in total.'),
    el('label', {}, checked('available', !product.deleted && product.enabled !== false), 'Visible to customers'),
    variants,
    button('Add another size', () => addVariant()),
  );
}
let importingProducts = false;
function showImportSummary(filename, parsed, result, errors) {
  const dialog = el('dialog', { class:'panel import-summary', 'aria-labelledby':'import-summary-title' });
  const close = () => dialog.close();
  const counts = [
    ['Added rows', result.added, 'added'],
    ['Updated rows', result.updated, 'updated'],
    ['Unchanged rows', result.unchanged, 'unchanged'],
    ['Rejected rows', errors.length, 'rejected'],
  ];
  dialog.append(
    el('div', { class:'import-summary-heading' },
      el('div', {}, el('h2', { id:'import-summary-title' }, 'Import Completed'),
        el('p', { class:'muted' }, filename + ' · ' + parsed.records.length + ' rows processed')),
      el('button', { type:'button', class:'secondary import-summary-x', 'aria-label':'Close import summary', onclick:close }, '×')),
    el('dl', { class:'import-summary-counts' }, counts.map(([label,count,kind]) =>
      el('div', { class:'import-summary-stat', 'data-result':kind },
        el('dt', {}, label), el('dd', {}, String(count))))),
    el('p', { class:'muted' }, result.newProducts + ' new products · ' + result.newVariants + ' additional size variants'),
    errors.length ? el('section', { class:'import-summary-errors' },
      el('h3', {}, 'Rejected Rows and Reasons'),
      el('div', { class:'import-summary-table', tabindex:'0', role:'region', 'aria-label':'Rejected rows' },
        el('table', {},
          el('thead', {}, el('tr', {}, ['CSV Row','Product','Reason'].map(label => el('th', { scope:'col' }, label)))),
          el('tbody', {}, errors.map(({record,reason}) => el('tr', {},
            el('td', {}, String(record.line)), el('td', {}, record.data.name || '—'), el('td', {}, reason)))))),
      button('Download Error CSV', () => download(filename.replace(/\.csv$/i,'') + '-errors.csv',
        errorCSV(parsed.header, errors),'text/csv;charset=utf-8'))) : null,
    button('Close', close, 'primary'));
  // The summary is independent of dashboard re-rendering and has no dismissal timer.
  dialog.addEventListener('close', () => {
    dialog.remove();
    document.querySelector('button[aria-label="Upload CSV"]')?.focus({preventScroll:true});
  }, { once:true });
  document.body.append(dialog);
  dialog.showModal();
}
function productActions() {
  const picker = input('productCsv', '', { type:'file', accept:'.csv,text/csv', hidden:true, 'aria-label':'Product CSV file' });
  const editor = el('section', { class:'panel stack', hidden:!addingProduct }, el('h2', {}, 'Add new item'),
    list(state.categories).length ? productEditor() : el('p', {}, 'Create a category first.'));
  const importButton = el('button', { type:'button', class:'secondary product-action', title:'Upload CSV', 'aria-label':'Upload CSV', disabled:importingProducts, onclick:() => picker.click() }, ownerIcon('upload'), 'Upload');
  picker.addEventListener('change', run(async () => {
    const file = picker.files[0]; picker.value = '';
    if (!file || importingProducts) return;
    importingProducts = true; importButton.disabled = true;
    try {
      if (!/\.csv$/i.test(file.name) || file.size > 95000) throw Error('Choose a CSV file smaller than 95 KB.');
      const parsed = parseProductCSV(await file.text());
      if (!window.confirm('Import ' + parsed.records.length + ' CSV rows? Matching items will be updated; invalid rows will be rejected.')) return;
      const errors = parsed.records.filter(record => record.reason).map(record => ({record,reason:record.reason}));
      const valid = parsed.records.filter(record => !record.reason);
      const result = valid.length ? await api('importProducts', { rows:valid.map(record => record.data) }) :
        {added:0,updated:0,unchanged:0,newProducts:0,newVariants:0,errors:[]};
      for (const error of result.errors || []) {
        const record = valid[error.index];
        if (record) errors.push({ record, reason:error.reason });
      }
      errors.sort((a,b) => a.record.line - b.record.line);
      showImportSummary(file.name, parsed, result, errors);
      // An unsuccessful refresh must not hide the outcome of a successful import.
      try { if (valid.length) await refresh(); window.scrollTo(0,0); }
      catch { notice('Import saved. Refresh the product list to see changes.','warning'); }
    } finally {
      importingProducts = false;
      importButton.disabled = false;
      document.querySelector('button[aria-label="Upload CSV"]')?.removeAttribute('disabled');
    }
  }));
  return [el('div', { class:'product-actions' },
    el('button', { type:'button', class:'secondary product-action', 'aria-expanded':String(addingProduct), onclick:e => { addingProduct = editor.hidden; editor.hidden = !addingProduct; e.currentTarget.setAttribute('aria-expanded',String(addingProduct)); } }, ownerIcon('plus'), 'Add'),
    importButton,
    el('button',{type:'button',class:'secondary product-action',title:'Download CSV','aria-label':'Download CSV',onclick:exportCatalog},ownerIcon('download'),'Download'),picker), editor];
}
function exportCatalog() {
  download('sunny-products.csv',csv([
    ['Product Name','Category','Type','Size','Price','Offer Price','Minimum Weight','Description','Image URL','Product ID','Variant ID'],
    ...list(state.products).flatMap(p=>list(p.variants).map(v=>[p.name,state.categories?.[p.category]?.name,v.type,v.label,v.price/100,v.offer==null?'':v.offer/100,v.min,p.description,p.images?.[0],p.id,v.id]))
  ]),'text/csv');
}
function updateBulkBar() {
  const bar=document.querySelector('#owner-bulk-bar');
  if(!bar)return;
  const rows=ownerProductRows();
  const chosen=rows.filter(p=>selectedProducts.has(p.id));
  bar.replaceChildren(el('label',{},el('input',{type:'checkbox',checked:rows.length>0&&chosen.length===rows.length,disabled:!rows.length,onchange:e=>{rows.forEach(p=>e.target.checked?selectedProducts.add(p.id):selectedProducts.delete(p.id));updateOwnerResults();}}),'Select All'),el('span',{},chosen.length+' Selected'),...(chosen.length ? [button('Bulk Prices',()=>openBulkPrices(chosen)),button('Clear',()=>{selectedProducts.clear();updateOwnerResults();})] : []));
}
function openBulkPrices(products) {
  const variants=products.flatMap(p=>list(p.variants).map(v=>({p,v})));
  if(variants.length>100){notice('Select up to 100 product sizes.');return;}
  const dialog=el('dialog',{class:'panel catalog-dialog','aria-label':'Bulk price editing'});
  const fields=variants.map(({p,v})=>({p,v,control:number('price',v.price/100,{min:0.01,step:0.01})}));
  dialog.append(el('h2',{},'Bulk Price Editing'),form('Save Prices',async()=>{
    const changes=fields.filter(x=>paise(x.control.value)!==x.v.price).map(x=>({product:x.p.id,variant:x.v.id,price:paise(x.control.value)}));
    if(!changes.length){dialog.close();return;}
    if(!confirm('Update '+changes.length+' prices? Offers above the new price will be removed.'))return;
    await api('bulk',{changes});selectedProducts.clear();dialog.close();await refresh();notice('Prices updated.','success');
  },...fields.map(x=>field(titleCase(x.p.name)+' · '+x.v.label,x.control))),button('Cancel',()=>dialog.close()));
  dialog.addEventListener('close',()=>dialog.remove());document.body.append(dialog);dialog.showModal();
}
document.addEventListener('click',event=>{document.querySelectorAll('.catalog-menu[open],.owner-filter-menu[open]').forEach(menu=>{if(!menu.contains(event.target))menu.open=false;});});
function ownerProductCards() {
  const rows=ownerProductRows();
  if(!rows.length)return [el('p',{class:'muted'},'No matching products.')];
  return rows.map(p=>{
    const options=list(p.variants).filter(v=>v.enabled!==false),price=ownerProductPrice(p);
    const hidden=p.deleted || p.enabled===false;
    const label=hidden?'Not Visible to Customer':!options.length?'No Active Options':options.length===1?options[0].label:options.length+' Options';
    const editor=el('details',{class:'catalog-editor'},el('summary',{},'Edit Product'));
    editor.addEventListener('toggle',()=>{if(editor.open&&editor.children.length===1)editor.append(productEditor(p));});
    const menu=el('details',{class:'catalog-menu'},el('summary',{'aria-label':'Actions for '+titleCase(p.name)},'⋮'),
      el('div',{class:'catalog-menu-popup'},
        button('Edit Product',()=>{editor.open=true;menu.open=false;}),
        button(hidden?'Make Visible to Customer':'Not Visible to Customer',run(async()=>{
          menu.open=false;
          await save('productState',{id:p.id,mode:hidden?'show':'hide'},hidden?'Product visible to customers.':'Product hidden from customers.');
        })),
        button('Delete Product',run(async()=>{
          menu.open=false;
          if(!confirm('Permanently delete '+p.name+' and all its sizes? This cannot be undone. Existing orders will be preserved.'))return;
          await save('productState',{id:p.id,mode:'purge',confirmPermanent:true},'Product permanently deleted.');
          selectedProducts.delete(p.id);
        }))));
    menu.addEventListener('toggle',()=>{
      if(!menu.open)return;
      document.querySelectorAll('.catalog-menu[open]').forEach(other=>{if(other!==menu)other.open=false;});
      const summary=menu.querySelector('summary');
      const popup=menu.querySelector('.catalog-menu-popup');
      const nav=document.querySelector('.owner-bottom-nav');
      const navRect=nav?.getBoundingClientRect();
      const bottom=navRect?.height?Math.min(window.innerHeight,navRect.top):window.innerHeight;
      const rect=summary.getBoundingClientRect();
      menu.classList.toggle('opens-up',rect.bottom+popup.offsetHeight+4>bottom && rect.top>popup.offsetHeight+4);
    });
    menu.addEventListener('keydown',e=>{if(e.key==='Escape'){menu.open=false;menu.querySelector('summary').focus();}});
    return el('article',{class:'catalog-card panel'},el('div',{class:'catalog-row'},
      el('input',{type:'checkbox','aria-label':'Select '+p.name,checked:selectedProducts.has(p.id),onchange:e=>{e.target.checked?selectedProducts.add(p.id):selectedProducts.delete(p.id);updateBulkBar();}}),
      p.images?.[0]?el('img',{class:'catalog-thumb',src:p.images[0],alt:'',loading:'lazy',onerror:e=>{const img=e.currentTarget;img.replaceWith(el('span',{class:'catalog-thumb'},ownerIcon('products')));}}):el('span',{class:'catalog-thumb'},ownerIcon('products')),
      el('div',{class:'catalog-info'},el('strong',{},titleCase(p.name)),el('small',{},[label,Number.isFinite(price)?(options.length>1?'From ':'')+money(price):''].filter(Boolean).join(' · '))),
      button('Edit',()=>{editor.open=!editor.open;}),menu),editor);
  });
}
function products() {
  const categories = list(state.categories).sort((a,b)=>(a.position ?? 0)-(b.position ?? 0));
  const choices = [['','All'],...categories.map(c=>[c.id,titleCase(c.name)])];
  const strip = el('div',{class:'owner-category-strip',role:'group','aria-label':'Product categories'});
  const chips = choices.map(([id,label])=>el('button',{
    type:'button',class:'owner-category-chip secondary','aria-pressed':String(ownerCategory===id),
    onclick:()=>{
      ownerCategory=id; selectedProducts.clear();
      chips.forEach((chip,i)=>chip.setAttribute('aria-pressed',String(choices[i][0]===id)));
      updateOwnerResults();
    }
  },label));
  strip.append(...chips);
  const sorter=select('ownerSort',[['default','Default'],['az','Name A–Z'],['za','Name Z–A'],['low','Price Low to High'],['high','Price High to Low']],ownerSort);
  const filter=el('details',{class:'owner-filter-menu'},el('summary',{'aria-label':'Filter and sort products',title:'Filter and sort products'},ownerIcon('filter')),
    el('div',{class:'owner-filter-popup'},field('Sort By',sorter)));
  sorter.addEventListener('change',()=>{ownerSort=sorter.value;updateOwnerResults();filter.open=false;filter.querySelector('summary').focus();});
  filter.addEventListener('keydown',e=>{if(e.key==='Escape'){filter.open=false;filter.querySelector('summary').focus();}});
  queueMicrotask(()=>{updateBulkBar();const active=strip.querySelector('[aria-pressed="true"]');if(active)strip.scrollLeft=Math.max(0,active.offsetLeft-strip.offsetLeft);});
  return [...productActions(),el('div',{class:'owner-product-filters'},strip,filter),el('div',{id:'owner-bulk-bar',class:'catalog-bulk'}),el('div',{id:'owner-product-results',class:'stack'},ownerProductCards())];
}
function categories() {
  const categories = list(state.categories).sort((a, b) => a.position - b.position);
  const matchesQuery = createMatcher(ownerQuery);
  return [
    panel('Add Category', form('Add Category', async data => save('category', { name: data.name }),
      field('Category Name', input('name', '', { required: true, maxlength: 80 }))),
      button('Add General Categories', run(async () => {
        if (window.confirm('Add suggested grocery categories? Existing categories will be kept.'))
          await save('category', { operation: 'defaults' }, 'General categories added.');
      }), 'secondary')),
    panel('Existing Categories', el('ul', { class: 'simple-category-list' },
      categories.map(c => el('li', { 'data-category-name': c.name, hidden: !matchesQuery({name:c.name}) }, el('div', { class: 'row between', style: 'flex-wrap:wrap;gap:8px' },
        el('span', {}, c.name),
        c.name.trim().toLowerCase() === 'other' ? el('small', { class: 'muted' }, 'Default') :
          el('div', { class: 'row', style: 'gap:8px' },
            button('Edit', run(async () => {
              const name = window.prompt('Edit Category Name', c.name);
              if (name !== null && name.trim() && name.trim() !== c.name) await save('category', { id: c.id, name }, 'Category updated.');
            }), 'secondary'),
            button('Delete', run(async () => {
              if (window.confirm('Delete ' + c.name + '? Its products will move to Other.'))
                await save('category', { id: c.id, operation: 'delete' }, 'Category deleted.');
            }), 'secondary'))))))),
  ];
}
function customers() {
  const search = input('search', '', {
      type: 'search',
      placeholder: 'Name or mobile number',
      'aria-label': 'Search customers',
    }),
    results = el('div');
  const normalizeName = name => String(name || '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-IN');
  const normalizePhone = phone => {
    const digits = String(phone || '').replace(/\D/g, '');
    return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  };
  const groups = new Map();
  for (const [uid, c] of Object.entries(state.customers || {})) {
    const name = normalizeName(c.name), phone = normalizePhone(c.phone);
    // Never combine incomplete identities simply because a field is missing.
    const key = JSON.stringify(name && phone ? [name, phone] : ['uid', uid]);
    let group = groups.get(key);
    if (!group) {
      group = { customer: c, uids: new Set() };
      groups.set(key, group);
    }
    group.uids.add(uid);
    if (Number(c.consentAt || 0) >= Number(group.customer.consentAt || 0)) group.customer = c;
  }
  function show() {
    const term = search.value.trim().toLocaleLowerCase('en-IN');
    const digits = term.replace(/\D/g, '');
    const phoneSearch = digits && /^[+\d\s()-]+$/.test(term);
    results.replaceChildren(
      ...[...groups.values()]
        .filter(({ customer: c }) => !term ||
          (c.name + ' ' + c.phone).toLocaleLowerCase('en-IN').includes(term) ||
          (phoneSearch && normalizePhone(c.phone).includes(normalizePhone(term))))
        .map(({ customer: c, uids }) =>
          el(
            'details',
            { class: 'panel customer-record' },
            el('summary', {}, c.name + ' · ' + c.phone),
            el('p', {}, c.address),
            linkWhatsApp(c.phone, 'Hello from Sunny Store'),
            el(
              'ul',
              {},
              overview()
                .filter(o => uids.has(o.uid))
                .map(o => el('li', {}, o.id.slice(0, 8) + ' · ' + status(o.status) + ' · ' + money(o.total))),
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
          .map((p) => el('li', {}, titleCase(p.name) + ' · ' + p.count + ' order lines')),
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
            backgroundColor: '#7040cf',
          },
        ],
      },
    });
  }
  period.addEventListener('change', () => void show().catch((e) => notice(e.message,'error')));
  setTimeout(() => void show().catch((e) => notice(e.message,'error')), 0);
  return [panel('Completed order value', field('Period', period), stats, canvas)];
}
function redrawPush() { if (state?.role === 'owner' && tab === 'Settings') render(); }
function settings() {
  const s = state.shopSettings || {},
    logo = input('logo', '', { type: 'file', accept: 'image/*' });
  return [
    ownerPushPanel(session, redrawPush),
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
function owner() {
  const backup = input('backup', '', { type: 'file', accept: '.json,application/json', required: true });
  return [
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
let changingCustomerView = false;
function customerViewButton() {
  const mode = state.shopSettings?.customerProductView === 'individual' ? 'individual' : 'catalogue';
  const next = mode === 'catalogue' ? 'individual' : 'catalogue';
  return el('button', {type:'button', class:'secondary customer-view-toggle', disabled:changingCustomerView,
    'aria-label':'Customer view: '+mode+'. Switch to '+next, title:'Change how customers browse products',
    'data-mode':mode, onclick:run(async () => {
      if (changingCustomerView) return;
      changingCustomerView = true;
      try {
        await api('settings', {customerProductView:next});
        if (state) {
          state.shopSettings = {...state.shopSettings,customerProductView:next};
          notice('Customer view: '+titleCase(next),'success');
        }
      } finally {
        changingCustomerView = false;
        if (state && tab === 'Dashboard') render();
      }
    })}, ownerIcon(mode), el('span', {}, titleCase(mode)),el('small',{},'Customer view'));
}
function dashboard() {
  const accepted = overview().filter(o => o.status === 'accepted');
  const metric = (label, value, status) => el('div', { class: 'panel staff-metric', 'data-status': status },
    el('span', { class: 'muted' }, label), el('strong', { class: 'metric' }, String(value)));
  const go = goTab;
  return [
    el('div', { class: 'staff-metrics' },
      metric('Accepted orders', accepted.length, 'accepted'),
      metric('Completed orders', Object.values(state.dailyAnalytics || {}).reduce((sum,d) => sum + (d.count || 0),0), 'completed')),
    el('section', { class: 'panel stack' }, el('h2', {}, 'Quick actions'),
      el('div', { class: 'staff-quick-actions' }, button('Add product', () => go('Products', true), 'primary'),
        customerViewButton(), button('View orders', () => go('Orders')))),
    el('h2', {}, 'Recent orders'),
    ...accepted.slice(0, 5).map(orderView),
    accepted.length ? null : el('p', { class:'muted' }, 'No accepted orders yet.'),
  ];
}
function render() {
  root.dataset.staffView = 'dashboard';
  const tabs = {
    Dashboard: dashboard,
    Orders: ordersView,
    Products: products,
    Categories: categories,
    Customers: customers,
    Analytics: analytics,
  };
  if (state.role === 'owner') {
    tabs.Settings = settings;
    tabs.Owner = owner;
  }
  const goOwner = goTab;
  const signOutOwner = run(async () => {
    await revokeOnLogout(session);
    unsubscribe?.();
    unsubscribe = undefined;
    await session.signOut();
    state = undefined;
    pages = {}; viewGeneration++;orderHistoryFilters={};historyError=false;
    known.clear();
    openedOrder = undefined;
    tab = 'Dashboard';
    localStorage.removeItem('sunny.onboardedV2');
    location.assign('/');
  });
  const ownerMenu = ownerPage ? el('dialog', { class: 'profile-drawer owner-menu', 'aria-label': 'Owner menu' }) : null;
  if (ownerMenu) ownerMenu.addEventListener('close', () => {
    const more = document.querySelector('.owner-bottom-nav button:last-child');
    more?.setAttribute('aria-expanded', 'false');
    more?.focus({preventScroll:true});
  });
  if (ownerPage) {
    const header = document.querySelector('header .top');
    if (activeOwnerSpeech) { activeOwnerSpeech.abort(); activeOwnerSpeech = undefined; }
    header.querySelector('.header-search')?.remove();
    header.querySelector('.owner-order-controls')?.remove();
    if (tab === 'Dashboard') header.append(ownerOrderControls());
    if (['Products','Categories'].includes(tab)) header.append(ownerHeaderSearch());

    ownerMenu.append(
      el('div', { class: 'profile-drawer-heading row between' }, el('h2', {}, 'Owner account'),
        el('button', { type: 'button', class: 'secondary profile-close', 'aria-label': 'Close owner menu', onclick: () => ownerMenu.close() }, '×')),
      el('section', { class: 'profile-menu-identity' }, el('strong', {}, 'Store owner'), el('p', { class: 'muted' }, 'Manage your shop')),
      el('nav', { class: 'profile-menu-links', 'aria-label': 'Owner options' },
        ...['Analytics', 'Customers', 'Settings', 'Owner'].map(name =>
          button(name, () => { ownerMenu.close(); goOwner(name); }, 'profile-menu-item'))),
      button('Sign out', signOutOwner, 'secondary'),
      el('a', { class: 'owner-entry-link owner-back-shopping', href: '/' }, 'Back to shopping'));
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
    pages = {}; viewGeneration++;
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
              () => goTab(name),
              tab === name ? 'primary' : 'secondary',
            ),
          ),
        ),
      ),
      el(
        'section',
        { class: 'workspace-content', 'aria-label': tab },
        ownerPage ? null : el(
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
      ...[['Dashboard','home'],['Orders','orders'],['Products','products'],['Categories','catalogue']].map(([name, symbol]) =>
        el('button', { type: 'button', class: tab === name ? 'mobile-nav-active' : '', 'aria-current': tab === name ? 'page' : null, onclick: () => goOwner(name) }, el('span', { class: 'nav-symbol', 'aria-hidden': 'true' }, ownerIcon(symbol)), name)),
      el('button', { type: 'button', 'aria-haspopup':'dialog', 'aria-expanded':'false', onclick: event => { ownerMenu.showModal(); event.currentTarget.setAttribute('aria-expanded','true'); } }, el('span', { class: 'nav-symbol', 'aria-hidden': 'true' }, ownerIcon('more')), 'More'))] : []),
  );
  updateCounts();
}
function showOwnerOffline() {
  document.querySelector('.product-image-editor[open]')?.close();
  document.querySelector('.order-history-filter[open]')?.close();
  orderHistoryFilters={};historyError=false;
  viewGeneration++;
  unsubscribe?.(); unsubscribe = undefined;
  state = undefined; pages = {}; known.clear(); openedOrder = undefined;
  if (activeOwnerSpeech) { activeOwnerSpeech.abort(); activeOwnerSpeech = undefined; }
  document.querySelector('header .header-search')?.remove();
  document.querySelector('header .owner-order-controls')?.remove();
  root.dataset.staffView = 'offline';
  root.replaceChildren(panel('You are offline', el('p', {role:'status'}, 'Reconnect to sign in and manage orders, products or customer records. No private records are available offline.'),
    el('a', {class:'owner-entry-link', href:'/'}, 'Back to shopping')));
}
window.addEventListener('offline', showOwnerOffline);
window.addEventListener('online', () => { if (root.dataset.staffView === 'offline') location.reload(); });
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/owner/sw.js', {scope:'/owner/'}).catch(() => {}));
}
async function start() {
  if (!navigator.onLine) { showOwnerOffline(); return; }
  try {
    session = await authSession();
    if (session.preview) { const banner = el('p', {class:'panel', role:'status'}, 'DEVELOPMENT DEMO — mock data only'); root.before(banner); }
    if (session.user() && !session.user().isAnonymous) { await refresh(); void refreshOwnerPush(session, redrawPush); }
    else signIn();
  } catch (error) {
    if (!navigator.onLine) { showOwnerOffline(); return; }
    notice(error.message,'error');
    if (session) signIn();
    else root.replaceChildren(el('p', {}, 'The dashboard requires an online connection.'));
  }
}
void start();
let staffSyncing = false;
async function syncStaff() {
  if (staffSyncing || !state || document.hidden || !navigator.onLine) return;
  staffSyncing = true;
  try {
    const editing =
      document.activeElement?.closest('input,textarea,select,button') ||
      document.querySelector('details[open],.order-history-filter[open]');
    await refresh(['Dashboard', 'Orders'].includes(tab) && !editing);
  } catch (error) {
    notice(error.message,'error');
  } finally { staffSyncing = false; }
}
let lastStaffPoll = 0;
setInterval(() => {
  const now = Date.now();
  if (document.hidden || !navigator.onLine || now - lastStaffPoll < (unsubscribe ? 180000 : 60000)) return;
  lastStaffPoll = now; void syncStaff();
}, 60000);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { void syncStaff(); if (state?.role === 'owner') void refreshOwnerPush(session, redrawPush); }
});
