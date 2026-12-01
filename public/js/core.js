export const money = (value) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(value / 100);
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
export function notice(message) {
  document.querySelector('#notice').textContent = message;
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
export function linkWhatsApp(number, text) {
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
        },
        'WhatsApp',
      )
    : null;
}
let session;
export async function authSession() {
  return (session ??= createSession());
}
async function createSession() {
  const config = await api('config');
  if (config.demo) {
    let role;
    return {
      user: () => role,
      customer: async () => {
        role = 'customer';
      },
      signIn: async (email) => {
        role = email.startsWith('owner') ? 'owner' : 'admin';
      },
      signOut: async () => {
        role = null;
      },
      headers: async () => ({ 'X-Demo-Role': role }),
    };
  }
  const [{ initializeApp }, authSdk, checkSdk] = await Promise.all([
    import('firebase/app'),
    import('firebase/auth'),
    import('firebase/app-check'),
  ]);
  const app = initializeApp(config.firebase, location.pathname === '/' ? 'sunny-customer' : 'sunny-staff');
  const auth = authSdk.getAuth(app);
  const check = checkSdk.initializeAppCheck(app, {
    provider: new checkSdk.ReCaptchaV3Provider(config.siteKey),
    isTokenAutoRefreshEnabled: true,
  });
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
      'X-Firebase-AppCheck': (await checkSdk.getToken(check)).token,
    }),
  };
}
export async function api(action, data) {
  const isPublic = ['catalog', 'config'].includes(action);
  const headers = isPublic ? {} : await (await authSession()).headers();
  const response = await fetch(
    '/api/' + action,
    data === undefined
      ? { headers }
      : {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        },
  );
  const result = await response.json().catch(() => ({ error: 'The store service is unavailable.' }));
  if (!response.ok) throw new Error(result.error || 'The request failed.');
  return result;
}
export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  el('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
