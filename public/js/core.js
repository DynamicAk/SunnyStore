export const money = (value) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
export const titleCase = value => String(value ?? '').replace(/\p{L}[\p{L}\p{M}]*/gu, word => word[0].toLocaleUpperCase('en-IN') + word.slice(1));
export const list = (value) => Object.values(value || {});
export function el(tag, attrs = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'class') element.className = value;
    else if (value !== false && value != null) element.setAttribute(name, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) if (child != null && child !== false) element.append(child);
  return element;
}
export const button = (text, onclick, kind = 'secondary') =>
  el('button', { type: 'button', class: kind, onclick }, text);
let fieldSequence = 0;
export function field(title, input) {
  input.id ||= 'sunny-field-' + ++fieldSequence;
  return el('div', { class: 'field' }, el('label', { for: input.id }, title), input);
}
export const input = (name, value = '', attrs = {}) => el('input', { name, value, ...attrs });
export const select = (name, options, value) =>
  el(
    'select',
    { name },
    options.map(([id, label]) => el('option', { value: id, selected: id === value }, label)),
  );
export const status = (s) => s.replaceAll('_', ' ').replace(/^./, (a) => a.toUpperCase());
export const orderTime = (t) =>
  new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(t);
export const checked = (name, value) => el('input', { type: 'checkbox', name, checked: value });
export const values = (form) => Object.fromEntries(new FormData(form));
let noticeTimer, noticeFadeTimer;
export function notice(message) {
  const node = document.querySelector('#notice');
  if (!node) return;
  clearTimeout(noticeTimer);
  clearTimeout(noticeFadeTimer);
  node.classList.remove('notice-fading');
  node.textContent = message || '';
  if (!message) return;
  noticeFadeTimer = setTimeout(() => node.classList.add('notice-fading'), 2750);
  noticeTimer = setTimeout(() => {
    node.textContent = '';
    node.classList.remove('notice-fading');
  }, 3000);
}
export function run(callback) {
  return async (event) => {
    event?.preventDefault();
    const button = event?.submitter ?? event?.currentTarget;
    const lock = button instanceof HTMLButtonElement;
    if (lock) button.disabled = true;
    try {
      await callback(event);
    } catch (error) {
      notice(error.message);
    } finally {
      if (lock) button.disabled = false;
    }
  };
}
export const readLocal = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
};
export function linkWhatsApp(number, text, options = {}) {
  const digits = String(number || '').replace(/\D/g, '');
  return digits
    ? el(
        'a',
        {
          href:
            'https://wa.me/' +
            (digits.length === 10 ? '91' : '') +
            digits +
            '?text=' +
            encodeURIComponent(text),
          target: '_blank',
          rel: 'noopener',
          ...(options.className ? { class: options.className } : {}),
        },
        options.label || 'WhatsApp',
      )
    : null;
}
const previewDemo = import.meta.env.VITE_SUNNY_DEMO === 'true' && /^(develop|deploy-preview-\\d+)--storesunny\\.netlify\\.app$/.test(location.hostname);
let session;
export async function authSession() {
  return (session ??= createSession().catch(error => { session = undefined; throw error; }));
}
async function createSession() {
  const config = await api('config');
  if (config.demo) {
    const key = 'sunny-demo-role:' + (location.pathname === '/' ? 'customer' : 'staff');
    let role = config.preview ? sessionStorage.getItem(key) : null;
    const setRole = (value) => { role = value; if (config.preview) { if (value) sessionStorage.setItem(key,value); else sessionStorage.removeItem(key); } };
    return {
      preview: Boolean(config.preview),
      user: () => role,
      customer: async () => {
        setRole('customer');
      },
      signIn: async (email) => {
        if (!email.startsWith('owner')) throw Error('Owner access required.');
        setRole('owner');
      },
      signOut: async () => {
        setRole(null);
      },
      headers: async () => ({ 'X-Demo-Role': role }),
    };
  }
  const [{ initializeApp }, authSdk] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
  ]);
  const app = initializeApp(config.firebase, location.pathname === '/' ? 'sunny-customer' : 'sunny-staff');
  const auth = authSdk.getAuth(app);
  await auth.authStateReady();
  return {
    user: () => auth.currentUser,
    customer: async () => {
      if (!auth.currentUser?.isAnonymous) await authSdk.signInAnonymously(auth);
    },
    signIn: (email, password) => authSdk.signInWithEmailAndPassword(auth, email, password),
    signOut: () => authSdk.signOut(auth),
    watch: async (scope, callback) => {
      const { getDatabase, ref, onValue } = await import('firebase/database');
      const path = scope === 'staff' ? 'staff' : 'customers/' + auth.currentUser.uid;
      let initial = true;
      return onValue(
        ref(getDatabase(app), 'store/signals/' + path),
        () => {
          if (!initial) callback();
          initial = false;
        },
        () => {},
      );
    },
    headers: async () => ({
      Authorization: 'Bearer ' + (await auth.currentUser.getIdToken()),
    }),
  };
}
const publicRequests = new Map();
export function api(action, data) {
  if (data !== undefined || !['config','catalog'].includes(action)) return requestApi(action, data);
  if (!publicRequests.has(action)) {
    publicRequests.set(action, requestApi(action).finally(() => publicRequests.delete(action)));
  }
  return publicRequests.get(action);
}
async function requestApi(action, data) {
  if (data !== undefined && !navigator.onLine) throw Error('You are offline. Reconnect before saving changes.');
  if (previewDemo) {
    const { mockApi } = await import('./preview-demo.js');
    const role = ['catalog','config'].includes(action) ? null : (await authSession()).user();
    return mockApi(action, data, role);
  }
  const isPublic = ['catalog', 'config'].includes(action);
  const headers = isPublic ? {} : await (await authSession()).headers();
  const response = await fetch(
    '/api/' + action,
    data === undefined
      ? { headers, ...(isPublic ? {} : { cache:'no-store' }) }
      : {
          method: 'POST',
          cache: 'no-store',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  );
  const result = await response.json().catch(() => ({ error: 'The store service is unavailable.' }));
  if (response.status === 429) {
    const seconds = Number(response.headers.get('Retry-After'));
    throw Error('Too many requests. Try again' + (Number.isFinite(seconds) && seconds > 0 ? ' in ' + seconds + ' seconds.' : ' shortly.'));
  }
  if (!response.ok) throw new Error(result.error || 'The request failed.');
  return result;
}
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
