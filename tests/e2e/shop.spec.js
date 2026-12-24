import { test, expect } from '@playwright/test';
const product = (page, name) =>
  page.getByRole('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
async function signIn(context, owner = false) {
  const page = await context.newPage();
  await page.goto('/owner/');
  await page.getByLabel('Email').fill('owner@example.test');
  await page.getByLabel('Password').fill('demo-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Owner dashboard' })).toBeAttached();
  return page;
}
async function checkout(page, name) {
  await page.getByRole('button', { name: /Cart · 1/ }).click();
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Mobile number').fill('9999999999');
  await page.getByRole('checkbox').check();
}
async function place(page) {
  await page.getByRole('button', { name: 'Place order' }).click();
  await expect(page.getByRole('heading', { name: 'My orders' })).toBeVisible();
}
async function openOrders(page) {
  await page.getByRole('button', { name: 'Browse groceries' }).click();
  await page.getByRole('navigation', { name: 'Mobile customer navigation' }).getByRole('button', { name: 'Orders', exact: true }).click();
}
test('mobile guest pickup moves from catalogue to staff acceptance and receipt', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await product(page, 'Milk').getByRole('button', { name: 'Add to cart' }).click();
  await checkout(page, 'Pilot Customer');
  await place(page);
  await expect(page.getByRole('heading', { name: 'Sunny Store order receipt' })).toBeVisible();
  const staff = await signIn(context);
  await staff.getByRole('button', {name:'View orders',exact:true}).click();
  await staff.getByText(/Pilot Customer · Pending/).click();
  await staff.getByRole('button', { name: 'Accept order' }).click();
  await expect(staff.getByText(/Pilot Customer · Accepted/)).toBeVisible();
  await openOrders(page);
  await expect(page.getByText('Accepted', { exact: true })).toBeVisible();
});
test('delivery address and simplified order workflow sync to customer', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await page.getByRole('searchbox', { name: 'Search groceries' }).fill('चावल');
  await product(page, 'Basmati Rice').getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('button', { name: /Cart · 1/ }).click();
  await page.getByLabel('Weight (g)').fill('6500');
  await page.getByLabel('Weight (g)').blur();
  await page.getByRole('button', { name: 'Checkout' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Delivery Test');
  await page.getByLabel('Mobile number').fill('9999999999');
  await page.getByRole('checkbox').check();
  await page.getByLabel('Fulfilment', { exact: true }).selectOption('delivery');
  await page.getByLabel('Delivery address').fill('Test address in Kirari');
  await place(page);
  const staff = await signIn(context);
  await staff.getByRole('button', {name:'View orders',exact:true}).click();
  const card = staff.locator('article.staff-order').filter({ hasText: 'Delivery Test' });
  await expect(card).toContainText('Test address in Kirari');
  await card.locator('summary').click();
  await expect(card.getByRole('button', { name: 'Reject order' })).toBeVisible();
  await expect(card.getByText('Revise order', { exact: true })).toHaveCount(0);
  staff.once('dialog', dialog => dialog.accept());
  await card.getByRole('button', { name: 'Accept order' }).click();
  await expect(card).toHaveAttribute('data-status', 'accepted');
  if (!(await card.getByRole('button', { name: 'Mark Completed' }).isVisible())) await card.locator('summary').click();
  await card.getByRole('button', { name: 'Mark Completed' }).click();
  await expect(card).toHaveAttribute('data-status', 'completed');
  await page.reload();
  await page.getByRole('navigation', { name: 'Mobile customer navigation' }).getByRole('button', { name: 'Orders', exact: true }).click();
  await expect(page.locator('article.customer-order').filter({ hasText: 'Delivery Test' })).toHaveAttribute('data-status', 'completed');
  const owner = await signIn(context, true);
  await owner.getByRole('button', { name: 'More', exact: true }).click();
  await owner.getByRole('dialog', { name: 'Owner menu' }).getByRole('button', { name: 'Owner', exact: true }).click();
  await expect(owner.getByRole('heading', { name: 'Customer deletion requests' })).toBeVisible();
  await expect(owner.getByRole('heading', { name: 'Activity log' })).toHaveCount(0);
});
test('built storefront reloads catalogue and cart offline', async ({ page, context }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await product(page, 'Milk').getByRole('button', { name: 'Add to cart' }).click();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(false);
  await page.reload();
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(product(page, 'Milk')).toBeVisible();
  await page.getByRole('button', { name: /Cart · 1/ }).click();
  await expect(page.getByText('Milk · 500 ml')).toBeVisible();
});

test('mobile welcome, navigation and staff dashboard are available', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Continue as guest' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('navigation', { name: 'Mobile customer navigation' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue as guest' })).toHaveCount(0);
  const staff = await signIn(context);
  await expect(staff.getByText('Pending orders', { exact: true })).toHaveCount(0);
  await expect(staff.getByText('Accepted orders', { exact: true })).toBeVisible();
  await expect(staff.getByRole('heading', { name: 'Quick actions' })).toBeVisible();
});

test('first screen supports saved details and keyboard search', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Welcome to Sunny Store' })).toBeVisible();
  await page.getByRole('button', { name: 'Enter your details' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Test Profile');
  await page.getByLabel('Mobile number').fill('9999999999');
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Save and continue' }).click();
  const search = page.getByRole('searchbox', { name: 'Search groceries' });
  await search.pressSequentially('milk');
  await expect(search).toHaveValue('milk');
  await expect(product(page, 'Milk')).toBeVisible();
  await expect(product(page, 'Sugar')).toHaveCount(0);
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'My profile' }).click();
  await expect(page.getByRole('heading', { name: 'Test Profile' })).toBeVisible();
});
test('voice button indicates listening and resets after recognition', async ({ page }) => {
  await page.addInitScript(() => {
    window.SpeechRecognition = class {
      start() { this.onstart?.(); }
      stop() { this.onend?.(); }
    };
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await page.getByRole('button', { name: 'Voice search' }).click();
  await expect(page.getByRole('button', { name: 'Listening…' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Listening…' }).click();
  await expect(page.getByRole('button', { name: 'Voice search' })).toHaveAttribute('aria-pressed', 'false');
});

test('compact sort and clean welcome screens', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#app')).not.toContainText(/\bnull\b/);
  await page.getByRole('button', { name: 'Enter your details' }).click();
  await expect(page.locator('#app')).not.toContainText(/\bnull\b/);
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('combobox', { name: 'Voice search language' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Sort products' }).selectOption('name');
  await expect(page.getByRole('combobox', { name: 'Sort products' })).toHaveValue('name');
});
test('packaged quantity steppers update cart totals and respect minimum', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  const milk = product(page, 'Milk');
  await expect(milk.getByRole('button', { name: 'Decrease quantity' })).toHaveCount(0);
  await expect(milk).not.toContainText(/\bnull\b/);
  await milk.getByRole('button', { name: 'Add to cart' }).click();
  await expect(milk.getByLabel('Quantity in cart')).toHaveText('1');
  await milk.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(milk.getByLabel('Quantity in cart')).toHaveText('2');
  await milk.getByRole('button', { name: 'Decrease quantity' }).click();
  await milk.getByRole('button', { name: 'Decrease quantity' }).click();
  await expect(milk.getByRole('button', { name: 'Add to cart' })).toBeVisible();
  await milk.getByRole('button', { name: 'Add to cart' }).click();
  await milk.getByRole('button', { name: 'Increase quantity' }).click();
  await page.getByRole('button', { name: /Cart · 1/ }).click();
  const cartMilk = page.getByRole('article').filter({ hasText: 'Milk · 500 ml' });
  await expect(cartMilk.getByLabel('Quantity', { exact: true })).toHaveValue('2');
  await cartMilk.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(page.locator('#cartTotal')).toHaveText('₹84.00');
  await cartMilk.getByRole('button', { name: 'Decrease quantity' }).click();
  await expect(page.locator('#cartTotal')).toHaveText('₹56.00');
});

test('compact profile drawer opens, closes and navigates to profile', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Profile', exact: true })).toBeHidden();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  const menu = page.getByRole('dialog', { name: /Your account/i });
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button', { name: /Edit Details/i })).toBeVisible();
  await expect(menu.getByText('Privacy', { exact: true })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Request data deletion' })).toHaveCount(0);
  await expect(menu.getByText('Help & FAQs', { exact: true })).toHaveCount(0);
  await expect(menu.getByRole('button', { name: 'Shopping cart' })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Close profile menu' }).click();
  await expect(menu).toBeHidden();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await menu.getByRole('button', { name: /My Profile/i }).click();
  await expect(page.getByRole('heading', { name: /Your profile/i })).toBeVisible();
});

test('customer can return to welcome without clearing cart', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await product(page, 'Milk').getByRole('button', { name: 'Add to cart' }).click();
  await page.getByRole('button', { name: 'Profile', exact: true }).click();
  await page.getByRole('button', { name: /Return to welcome/i }).click();
  await expect(page.getByRole('heading', { name: 'Welcome to Sunny Store' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Store owner sign in' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  await expect(page.getByRole('button', { name: /Cart · 1/ })).toBeVisible();
});
test('owner entry and mobile navigation work', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Store owner sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Owner sign-in' })).toBeVisible();
  await page.getByLabel('Email').fill('owner@example.test');
  await page.getByLabel('Password').fill('demo-password');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Owner dashboard' })).toBeAttached();
  const nav = page.getByRole('navigation', { name: 'Owner mobile navigation' });
  await expect(nav).toBeVisible();
  await nav.getByRole('button', { name: 'More' }).click();
  await expect(page.getByRole('dialog', { name: 'Owner menu' })).toBeVisible();
});

test('owner order controls appear without duplicate overview or inventory', async ({ context }) => {
  const page = await signIn(context, true);
  const nav = page.getByRole('navigation', { name: 'Owner mobile navigation' });
  const controls = page.getByRole('group', { name: 'Order controls' });
  await expect(page.locator('header').getByRole('group', { name:'Order controls' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Order overview' })).toHaveCount(0);
  await expect(page.getByText('Pending orders', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Awaiting confirmation', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Completed orders', { exact: true })).toBeVisible();
  await expect(page.locator('.staff-metric')).toHaveCount(2);
  const productsIcon=await nav.getByRole('button',{name:'Products',exact:true}).locator('svg path').first().getAttribute('d');
  const categoriesIcon=await nav.getByRole('button',{name:'Categories',exact:true}).locator('svg path').first().getAttribute('d');
  expect(productsIcon).not.toBe(categoriesIcon);
  await expect(page.getByText('Accepted orders', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await controls.getByRole('button', { name: 'Refresh', exact: true }).click();
  await nav.getByRole('button', { name: 'Orders', exact: true }).click();
  await expect(controls).toHaveCount(0);
  await nav.getByRole('button', { name: 'Products', exact: true }).click();
  await expect(controls).toHaveCount(0);
  await nav.getByRole('button', { name: 'Categories', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Existing Categories', exact: true })).toBeVisible();
  await expect(controls).toHaveCount(0);
  await nav.getByRole('button', { name: 'More', exact: true }).click();
  const menu = page.getByRole('dialog', { name: 'Owner menu' });
  await expect(menu.getByRole('button', { name: 'Inventory', exact: true })).toHaveCount(0);
  await menu.getByRole('button', { name: 'Analytics', exact: true }).click();
  await expect(controls).toHaveCount(0);
  await nav.getByRole('button', { name: 'Categories', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Existing Categories', exact: true })).toBeVisible();
  await expect(page.getByLabel('Display position')).toHaveCount(0);
  await nav.getByRole('button', { name: 'Products', exact: true }).click();
  const productTools = page.locator('.product-actions');
  await expect(page.locator('#owner-product-results')).toBeVisible();
  await expect(productTools.getByRole('button', { name: 'Upload CSV', exact: true })).toBeVisible();
  await expect(productTools.getByRole('button', { name: 'Download CSV', exact: true })).toBeVisible();
  await productTools.getByRole('button', { name: 'Add', exact: true }).click();
  const editor = page.locator('section.panel').filter({ has: page.getByRole('heading', { name: 'Add new item', exact: true }) });
  await expect(editor.getByLabel('Choose image files')).toBeVisible();
  await expect(editor.getByLabel('Take photo (camera)')).toHaveAttribute('capture', 'environment');
  await expect(editor.getByLabel('Minimum purchase weight (g)')).toBeHidden();
  await editor.getByLabel('Type', { exact: true }).selectOption('loose');
  await expect(editor.getByLabel('Minimum purchase weight (g)')).toBeVisible();
  await expect(editor.getByLabel('Initial stock (pieces or grams)')).toHaveCount(0);
});

test('owner PWA has independent identity and a private-data-free offline shell', async ({page, context}) => {
  await page.goto('/owner/');
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel="manifest"]').href)).json());
  expect(manifest.id).toBe('/owner/');
  expect(manifest.start_url).toBe('/owner/');
  expect(manifest.scope).toBe('/owner/');
  expect(manifest.display).toBe('standalone');
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL)).toContain('/owner/sw.js');
  const cacheEntries = await page.evaluate(async () => {
    const names = (await caches.keys()).filter(n => n.startsWith('sunny-owner-'));
    return (await Promise.all(names.map(async n => (await (await caches.open(n)).keys()).map(r => new URL(r.url).pathname)))).flat();
  });
  expect(cacheEntries).toContain('/owner/');
  expect(cacheEntries.every(p => p === '/owner/' || p === '/owner/manifest.webmanifest' || p.startsWith('/assets/') || p.startsWith('/icons/'))).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', {name:'You are offline'})).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
});
test('customer header has theme first, no profile button, and compact scrollable categories', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button', {name:'Continue as guest'}).click();
  const header = page.locator('header .top');
  await expect(header.locator('.profile-toggle')).toHaveCount(0);
  await expect(header.locator(':scope > :first-child')).toHaveClass('theme-toggle');
  const categories = page.getByRole('navigation', {name:'Categories'});
  await expect(categories).toHaveCSS('scrollbar-width','none');
  for (const width of [320,360,375,390,430,768,1024,1440]) {
    await page.setViewportSize({width,height:800});
    const bounds = await header.boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width + 1);
    const sun = await header.locator('.theme-toggle').boundingBox();
    const brand = await header.locator('.brand').boundingBox();
    expect(sun.x + sun.width).toBeLessThanOrEqual(brand.x + 1);
  }
});

test('owner header and bottom navigation fit all supported widths', async ({context}) => {
  const page = await signIn(context, true);
  const nav = page.getByRole('navigation', {name:'Owner mobile navigation'});
  await nav.getByRole('button', {name:'Products', exact:true}).click();
  const header = page.locator('header .top');
  await expect(header.getByRole('searchbox')).toBeVisible();
  await expect(header.locator('.profile-toggle')).toHaveCount(0);
  for (const width of [320,360,375,390,430,768,1024,1440]) {
    await page.setViewportSize({width,height:800});
    const sun = await header.locator('.theme-toggle').boundingBox();
    const brand = await header.locator('.brand').boundingBox();
    const search = await header.getByRole('searchbox').boundingBox();
    const footer = await nav.boundingBox();
    expect(sun.x + sun.width).toBeLessThanOrEqual(brand.x + 1);
    expect(brand.x + brand.width).toBeLessThanOrEqual(search.x + 1);
    expect(search.x + search.width).toBeLessThanOrEqual(width + 1);
    expect(footer.y).toBeGreaterThan(600);
    expect(footer.x + footer.width).toBeLessThanOrEqual(width + 1);
  }
  await nav.getByRole('button', {name:'More', exact:true}).click();
  await expect(page.getByRole('dialog',{name:'Owner menu'})).toBeVisible();
  await expect(page.locator('.owner-bottom-nav button:last-child')).toHaveAttribute('aria-expanded','true');
});
test('theme persists on reload and cart companion respects reduced motion', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(page.locator('html')).toHaveAttribute('data-customer-theme','dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-customer-theme','dark');
  await expect(page.getByRole('button',{name:'Switch to light mode'})).toBeVisible();
  const jelly = page.locator('.sunny-jelly');
  await page.emulateMedia({reducedMotion:'no-preference'});
  await expect(jelly.locator('.jelly-eyes')).toHaveCSS('animation-duration','2s');
  await expect(jelly).toHaveCSS('animation-name','sunny-jiggle');
  await page.emulateMedia({reducedMotion:'reduce'});
  await expect(jelly).toHaveCSS('animation-name','none');
  await expect(jelly.locator('.jelly-eyes')).toHaveCSS('animation-name','none');
});

test('customer and owner use equivalent multilingual and fuzzy product search', async ({page, context}) => {
  await page.goto('/');
  await page.getByRole('button', {name:'Continue as guest'}).click();
  await expect(product(page,'Milk')).toBeVisible();
  const owner = await signIn(context,true);
  const nav = owner.getByRole('navigation',{name:'Owner mobile navigation'});
  await nav.getByRole('button',{name:'Products',exact:true}).click();
  const customerSearch = page.getByRole('searchbox',{name:'Search groceries'});
  const ownerSearch = owner.getByRole('searchbox',{name:'Search products or categories'});
  const ownerMilk = owner.locator('#owner-product-results article').filter({has:owner.getByText('Milk',{exact:true})});
  await expect(ownerMilk).toBeVisible();
  for (const term of ['milk','mlik','mlk','doodh','दूध','dairy milk']) {
    await customerSearch.fill(term);
    await ownerSearch.fill(term);
    await expect(product(page,'Milk')).toBeVisible();
    await expect(ownerMilk).toBeVisible();
    await expect(product(page,'Sugar')).toHaveCount(0);
    await expect(owner.locator('#owner-product-results article').filter({has:owner.getByText('Sugar',{exact:true})})).toHaveCount(0);
  }
  await ownerSearch.fill('diary');
  await nav.getByRole('button',{name:'Categories',exact:true}).click();
  await expect(owner.locator('.simple-category-list li').filter({hasText:'Dairy'})).toBeVisible();
  await expect(owner.locator('.simple-category-list li').filter({hasText:'Pantry'})).toBeHidden();
});

 test('loose catalogue uses compact 250 gram increments', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue as guest' }).click();
  const rice = product(page, 'Basmati Rice');
  const milk = product(page, 'Milk');
  const add = rice.getByRole('button', { name: 'Add to cart' });
  await expect(add).toBeVisible();
  await expect(milk.getByRole('button', { name: 'Add to cart' })).toBeVisible();
  const initial = await add.boundingBox();
  const packaged = await milk.getByRole('button', { name: 'Add to cart' }).boundingBox();
  expect(initial.width).toBe(packaged.width);
  expect(initial.height).toBe(packaged.height);
  await expect(rice.getByLabel('Weight (g)')).toHaveCount(0);
  await add.click();
  await expect(rice.getByLabel('Quantity in cart')).toHaveText('250g');
  const stepper = await rice.locator('.catalog-cart-stepper').boundingBox();
  expect(stepper.width).toBe(initial.width);
  expect(stepper.height).toBe(initial.height);
  await rice.getByRole('button', { name: 'Increase quantity' }).click();
  await expect(rice.getByLabel('Quantity in cart')).toHaveText('500g');
  await rice.getByRole('button', { name: 'Decrease quantity' }).click();
  await expect(rice.getByLabel('Quantity in cart')).toHaveText('250g');
  await rice.getByRole('button', { name: 'Decrease quantity' }).click();
  await expect(add).toBeVisible();
});

 test('owner catalogue bulk toolbar and row action popup render correctly', async ({ context }) => {
  const owner = await signIn(context,true);
  await owner.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  const bar=owner.locator('#owner-bulk-bar');
  await expect(bar).toContainText('0 Selected');
  await expect(bar).not.toContainText(/null|undefined/i);
  const row=owner.locator('#owner-product-results article').filter({has:owner.getByText('Milk',{exact:true})});
  await expect(row).toBeVisible();
  await row.getByRole('checkbox').check();
  await expect(bar).toContainText('1 Selected');
  await bar.getByRole('button',{name:'Clear',exact:true}).click();
  await expect(bar).not.toContainText(/null|undefined/i);
  await row.locator('.catalog-menu summary').click();
  const popup=row.locator('.catalog-menu-popup');
  await expect(popup).toBeVisible();
  await expect(row).toHaveCSS('overflow','visible');
  await popup.getByRole('button',{name:'Edit Product',exact:true}).click();
  await expect(row.locator('.catalog-editor')).toHaveAttribute('open','');
  await expect(popup).toBeHidden();
});

test('owner catalogue compact actions, category chips and sort popup', async ({context}) => {
  const page=await signIn(context,true);
  await page.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  const tools=page.locator('.product-actions');
  await expect(tools.getByRole('button')).toHaveCount(3);
  await expect(page.locator('.owner-category-strip').getByRole('button',{name:'All',exact:true})).toHaveAttribute('aria-pressed','true');
  const dairy=page.locator('.owner-category-strip').getByRole('button',{name:'Dairy',exact:true});
  await dairy.click();
  await expect(dairy).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('#owner-product-results article').filter({has:page.getByText('Milk',{exact:true})})).toBeVisible();
  await expect(page.locator('#owner-product-results article').filter({has:page.getByText('Sugar',{exact:true})})).toHaveCount(0);
  await page.locator('.owner-filter-menu summary').click();
  await page.getByLabel('Sort By').selectOption('low');
  await expect(page.locator('.owner-filter-menu')).not.toHaveAttribute('open','');
  await expect(page.locator('#owner-product-results article').first()).toHaveCSS('margin-top','0px');
});

test('owner product editor keeps manual uploads but has no image library', async ({context}) => {
  const page=await signIn(context,true);
  await page.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  await expect(page.getByRole('button',{name:'Image Library',exact:true})).toHaveCount(0);
  await page.locator('.product-actions').getByRole('button',{name:'Add',exact:true}).click();
  await expect(page.getByLabel('Choose image files')).toBeVisible();
  await expect(page.getByLabel('Take photo (camera)')).toBeVisible();
  await expect(page.getByRole('button',{name:'Use Automatic Matching'})).toHaveCount(0);
});

test('existing owner alerts use dismissible floating toasts without shifting the page',async({context})=>{
  const page=await signIn(context,true);
  const controls=page.getByRole('group',{name:'Order controls'});
  const before=await controls.boundingBox();
  await controls.getByRole('button',{name:'Enable order alerts'}).click();
  const toast=page.locator('#notice .notice-toast');
  await expect(toast).toContainText('Order alerts on');
  await expect(page.locator('#notice')).toHaveCSS('position','fixed');
  expect(await controls.boundingBox()).toEqual(before);
  await toast.getByRole('button',{name:'Dismiss notification'}).click();
  await expect(toast).toHaveCount(0);
  await controls.getByRole('button',{name:'Mute order alerts'}).click();
  await expect(toast).toContainText('Order alerts muted');
  await expect(toast).toHaveCount(0,{timeout:5000});
});


test('owner CSV summary stays open, shows row reasons, downloads errors and supports repeat updates', async ({ context }) => {
  const page = await signIn(context, true);
  const nav = page.getByRole('navigation', { name: 'Owner mobile navigation' });
  await nav.getByRole('button', { name: 'Products', exact: true }).click();
  await expect(page.locator('#owner-product-results')).toBeVisible();
  const importFile = async content => {
    page.once('dialog', dialog => dialog.accept());
    await page.getByLabel('Product CSV file').setInputFiles({
      name:'example.csv',mimeType:'text/csv',buffer:Buffer.from(content),
    });
    const summary = page.getByRole('dialog', {name:'Import Completed'});
    await expect(summary).toBeVisible();
    return summary;
  };
  const heading = 'Product Name,Category,Type,Size,Price\n';
  const first = await importFile(heading+'CSV Test Flour,Pantry,packaged,1 kg,50\nMilk,Dairy,packaged,500 ml,29\nBad Product,Pantry,packaged,1 kg,0\nMissing Column,Pantry,packaged,1 kg');
  await expect(first.locator('[data-result="added"] dd')).toHaveText('1');
  await expect(first.locator('[data-result="updated"] dd')).toHaveText('1');
  await expect(first.locator('[data-result="rejected"] dd')).toHaveText('2');
  await expect(first.getByRole('row').filter({hasText:'Bad Product'})).toContainText('Price must be greater than zero');
  await expect(first.getByRole('row').filter({hasText:'Missing Column'})).toContainText('Expected 5 columns, found 4');
  const downloadPromise = page.waitForEvent('download');
  await first.getByRole('button', { name:'Download Error CSV' }).click();
  const file = await downloadPromise;
  expect(file.suggestedFilename()).toBe('example-errors.csv');
  const stream = await file.createReadStream();
  let report = '';
  for await (const chunk of stream) report += chunk.toString();
  expect(report).toContain('"Bad Product"');
  expect(report).toContain('"Error Reason"');
  expect(report).toContain('Price must be greater than zero');
  expect(report).toContain('Missing Column');
  await page.waitForTimeout(4500);
  await expect(first).toBeVisible();
  await first.getByRole('button', {name:'Close',exact:true}).click();
  await expect(first).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Upload CSV',exact:true})).toBeEnabled();
  const second = await importFile(heading+'CSV Test Flour,Pantry,packaged,1 kg,50\nMilk,Dairy,packaged,500 ml,30');
  await expect(second.locator('[data-result="unchanged"] dd')).toHaveText('1');
  await expect(second.locator('[data-result="updated"] dd')).toHaveText('1');
  await expect(second.locator('[data-result="rejected"] dd')).toHaveText('0');
  await expect(second.getByRole('button',{name:'Download Error CSV'})).toHaveCount(0);
  await second.getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.locator('#owner-product-results article').filter({hasText:'CSV Test Flour'})).toHaveCount(1);
});

test('compact variant dropdown stays beside fixed cart controls across mobile sizes', async ({page}) => {
  await page.route('**/api/catalog', async route => {
    const response = await route.fetch();
    const data = await response.json();
    const milk = data.products.find(p => p.id === 'milk');
    // The demo database is shared across tests; earlier CSV tests may update Milk.
    const standard = milk.variants.find(v => v.id === 'standard');
    standard.price = 2800;
    delete standard.offer;
    const rice = data.products.find(p => p.id === 'rice').variants[0];
    rice.price = 10000; rice.offer = 8000;
    milk.variants.push({
      id: 'large', label: '1 L', type: 'packaged', price: 5600, offer: 5000, min: 1,
    }, {id:'small',label:'100 ml',type:'packaged',price:1000,offer:900,min:1});
    await route.fulfill({response, json: data});
  });
  await page.goto('/');
  await page.getByRole('button', {name:'Continue as guest'}).click();
  const milk = product(page, 'Milk');
  const rice = product(page, 'Basmati Rice');
  const picker = milk.getByRole('button', {name:'Variant for Milk'});
  const choose = async id => {
    await picker.click();
    const popup = page.getByRole('dialog',{name:'Choose size for Milk'});
    await expect(popup).toBeVisible();
    await expect(popup.getByRole('radio')).toHaveText([/100 ml.*₹9/,/500 ml.*₹28/,/1 L.*₹50/]);
    expect((await popup.boundingBox()).width).toBeLessThanOrEqual(240);
    await expect(popup).not.toContainText(/was|₹56/);
    await popup.locator('[data-variant="'+id+'"]').click();
    await expect(popup).toBeHidden();
  };
  const face = milk.locator('.catalog-variant-select');
  const add = milk.getByRole('button', {name:'Add to cart'});
  await expect(picker).toBeVisible();
  await expect(milk.locator('.catalog-price')).toHaveCount(0);
  await expect(milk.getByText('Option', {exact:true})).toHaveCount(0);
  await expect(rice.locator('.catalog-price')).toHaveCount(1);
  await expect(rice.getByRole('combobox')).toHaveCount(0);
  await expect(add.locator('svg')).toHaveCount(1);
  await choose('large');
  await expect(face.locator('.catalog-variant-summary')).toContainText('1 L');
  await expect(face.locator('strong')).toHaveText('₹50');
  await expect(face.locator('del')).toHaveText('₹56');
  for (const width of [320, 360, 390, 768, 1024]) {
    await page.setViewportSize({width,height:800});
    for (const item of [face, rice.locator('.catalog-price')]) {
      const old = await item.locator('del').boundingBox(), current = await item.locator('strong').boundingBox();
      expect(old.x + old.width).toBeLessThanOrEqual(current.x + 1);
      expect(Math.abs(old.y + old.height - current.y - current.height)).toBeLessThan(5);
      expect(await item.locator('.catalog-price-pair').evaluate(node=>node.scrollWidth <= node.clientWidth + 1)).toBe(true);
    }
    const left = await face.boundingBox(), right = await add.boundingBox();
    const card = await milk.boundingBox();
    expect(left.x + left.width).toBeLessThanOrEqual(right.x + 1);
    expect(right.x + right.width).toBeLessThanOrEqual(card.x + card.width);
    expect(Math.abs(left.y + left.height / 2 - right.y - right.height / 2)).toBeLessThan(2);
  }
  await page.setViewportSize({width:390,height:800});
  const initial = await add.boundingBox();
  await add.click();
  await expect(picker).toHaveAttribute('data-variant','large');
  await expect(milk.getByLabel('Quantity in cart')).toHaveText('1');
  const stepper = await milk.locator('.catalog-cart-stepper').boundingBox();
  expect(stepper.width).toBe(initial.width);
  expect(stepper.height).toBe(initial.height);
  await milk.getByRole('button',{name:'Increase quantity'}).click();
  await expect(milk.getByLabel('Quantity in cart')).toHaveText('2');
  await choose('standard');
  await add.click();
  await choose('large');
  await expect(milk.getByLabel('Quantity in cart')).toHaveText('2');
  await expect(page.getByRole('button',{name:/Cart · 2 · ₹128\.00/})).toBeVisible();
  await expect(page.locator('.sunny-cart')).toHaveCSS('background-image', /linear-gradient/);
  await page.getByRole('button',{name:'Switch to dark mode'}).click();
  await expect(picker).toHaveAttribute('data-variant','large');
  await expect(page.locator('.sunny-cart')).toHaveCSS('background-image', /linear-gradient/);
  await expect(milk.locator('.catalog-cart-stepper button').first()).toHaveCSS('color','rgb(255, 255, 255)');
});

test('native PWA install button captures prompt, fits header and hides after installation', async ({page}) => {
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt',{cancelable:true});
    event.prompt = async () => { document.body.dataset.installPromptCalled = 'yes'; };
    event.userChoice = Promise.resolve({outcome:'accepted'});
    window.dispatchEvent(event);
  });
  const install = page.getByRole('button',{name:'Install Sunny Store'});
  await expect(install).toBeVisible();
  for (const width of [320,360,390,768,1024]) {
    await page.setViewportSize({width,height:800});
    const brand=await page.locator('header .brand').boundingBox();
    const action=await install.boundingBox();
    const search=await page.getByRole('searchbox',{name:'Search groceries'}).boundingBox();
    expect(brand.x + brand.width).toBeLessThanOrEqual(action.x + 1);
    expect(action.x + action.width).toBeLessThanOrEqual(search.x + 1);
    expect(search.x + search.width).toBeLessThanOrEqual(width + 1);
  }
  await install.click();
  await expect(page.locator('body')).toHaveAttribute('data-install-prompt-called','yes');
  await expect(install).toBeHidden();
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(install).toBeHidden();
});

test('glossy jelly bag reacts up and down at cart subtotal thresholds', async ({page}) => {
  await page.route('**/api/catalog', async route => {
    const response = await route.fetch();
    const data = await response.json();
    const variant = data.products.find(p => p.id === 'milk').variants[0];
    variant.price = 25000; delete variant.offer;
    await route.fulfill({response,json:data});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  const milk = product(page,'Milk'), bag = page.locator('.sunny-jelly');
  await expect(bag).toHaveAttribute('data-mood','sad');
  await milk.getByRole('button',{name:'Add to cart'}).click();
  await expect(bag).toHaveAttribute('data-mood','happy');
  const plus = milk.getByRole('button',{name:'Increase quantity'});
  const minus = milk.getByRole('button',{name:'Decrease quantity'});
  await plus.click();
  await expect(bag).toHaveAttribute('data-mood','excited');
  await plus.click(); await plus.click();
  await expect(bag).toHaveAttribute('data-mood','golden');
  await expect(bag.locator('.jelly-star-eyes')).toBeVisible();
  await minus.click();
  await expect(bag).toHaveAttribute('data-mood','excited');
  await minus.click(); await minus.click();
  await expect(bag).toHaveAttribute('data-mood','happy');
  await minus.click();
  await expect(bag).toHaveAttribute('data-mood','sad');
});

test('owner can hide, show and explicitly permanently delete a product', async ({context})=>{
  const owner=await signIn(context,true);
  owner.setDefaultTimeout(8000);
  const seed=await owner.evaluate(async()=>{
    const res=await fetch('/api/importProducts',{method:'POST',headers:{'Content-Type':'application/json','x-demo-role':'owner'},
      body:JSON.stringify({rows:[{name:'Visibility Test Product',category:'Dairy',type:'packaged',size:'100g',price:'50'}]})});
    return res.json();
  });
  expect(seed.added).toBe(1);
  await owner.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  const row=owner.locator('#owner-product-results article').filter({has:owner.getByText('Visibility Test Product',{exact:true})});
  const catalogueContains=()=>owner.evaluate(async()=>{
    const data=await (await fetch('/api/catalog',{cache:'no-store'})).json();
    return data.products.some(p=>p.name==='Visibility Test Product');
  });
  await expect(row).toBeVisible();
  await test.step('hide and make visible',async()=>{
    await row.locator('.catalog-menu summary').click();
    await row.getByRole('button',{name:'Not Visible to Customer',exact:true}).click();
    await expect(row.locator('.catalog-info small')).toContainText('Not Visible to Customer');
    expect(await catalogueContains()).toBe(false);
    await row.locator('.catalog-menu summary').click();
    await row.getByRole('button',{name:'Make Visible to Customer',exact:true}).click();
    await expect(row.locator('.catalog-info small')).not.toContainText('Not Visible to Customer');
    expect(await catalogueContains()).toBe(true);
  });
  await test.step('cancel then confirm permanent deletion',async()=>{
    await row.locator('.catalog-menu summary').click();
    owner.once('dialog',dialog=>dialog.dismiss());
    await row.getByRole('button',{name:'Delete Product',exact:true}).click();
    await expect(row).toBeVisible();
    await row.locator('.catalog-menu summary').click();
    owner.once('dialog',dialog=>dialog.accept());
    await row.getByRole('button',{name:'Delete Product',exact:true}).click();
    await expect(row).toHaveCount(0);
    expect(await catalogueContains()).toBe(false);
    const stored=await owner.evaluate(async()=>{
      const data=await (await fetch('/api/backup',{headers:{'x-demo-role':'owner'},cache:'no-store'})).json();
      return Object.values(data.state.products).some(p=>p.name==='Visibility Test Product');
    });
    expect(stored).toBe(false);
  });
});

test('compact product filters combine scrollable categories and current price range', async ({page})=>{
  await page.route('**/api/catalog',async route=>{
    const response=await route.fetch(), data=await response.json();
    const milk=data.products.find(p=>p.id==='milk'), rice=data.products.find(p=>p.id==='rice');
    milk.category='dairy';rice.category='pantry';
    milk.variants=[{id:'standard',label:'500 ml',type:'packaged',price:3000,offer:2800,min:1},
      {id:'large',label:'1 L',type:'packaged',price:6000,offer:5000,min:1}];
    rice.variants=[{id:'standard',label:'Loose rice',type:'loose',price:8000,min:50}];
    data.categories=[{id:'dairy',name:'Dairy'},{id:'pantry',name:'Pantry'},...Array.from({length:10},(_,i)=>({id:'extra-'+i,name:'Category '+i}))];
    data.products=[milk,rice];
    await route.fulfill({response,json:data});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  const trigger=page.getByRole('button',{name:'Filter products'});
  const popup=page.getByRole('dialog',{name:'Product filters'});
  await expect(page.locator('.catalog-count')).toHaveText('2 products');
  await trigger.click();
  expect((await trigger.boundingBox()).width).toBeLessThanOrEqual(34);
  await expect(popup).toBeVisible();
  expect(await popup.locator('.filter-category-list').evaluate(el=>el.scrollHeight>el.clientHeight)).toBe(true);
  await popup.getByRole('radio',{name:'Dairy'}).check();
  await popup.getByLabel('Min',{exact:true}).fill('45');
  await popup.getByLabel('Max',{exact:true}).fill('55');
  await popup.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(popup).toBeHidden();
  await expect(page.locator('.catalog-count')).toHaveText('1 product');
  await expect(product(page,'Milk')).toBeVisible();
  await expect(product(page,'Basmati Rice')).toHaveCount(0);
  await expect(trigger).toHaveAttribute('data-active','true');
  await trigger.click();
  await popup.getByRole('radio',{name:'All categories'}).check();
  await popup.getByLabel('Min',{exact:true}).fill('60');
  await popup.getByLabel('Max',{exact:true}).fill('90');
  await popup.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(product(page,'Basmati Rice')).toBeVisible();
  await expect(product(page,'Milk')).toHaveCount(0);
  await trigger.click();
  await popup.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(page.locator('.catalog-count')).toHaveText('2 products');
  await expect(trigger).toHaveAttribute('data-active','false');
});


test('owner switches customer storefront mode without changing the owner catalogue or product identities', async ({page,context}) => {
  const owner=await signIn(context,true);
  const headers={'x-demo-role':'owner'};
  const seed=await owner.request.post('/api/importProducts',{headers,data:{rows:[
    {name:'View Mode Test',category:'Dairy',type:'packaged',size:'100g',price:'10',offer:'9'},
    {name:'View Mode Test',category:'Dairy',type:'packaged',size:'500g',price:'78',offer:'70'},
  ]}});
  expect(seed.ok()).toBe(true);
  expect((await seed.json()).added).toBe(2);
  const mode=owner.locator('.customer-view-toggle');
  await expect(mode).toHaveAttribute('data-mode','catalogue');
  const quick=owner.locator('.staff-quick-actions');
  await expect(quick.locator(':scope > button')).toHaveCount(3);
  const catalogueData=async()=> (await (await owner.request.get('/api/catalog')).json()).products.find(p=>p.name==='View Mode Test');
  const original=await catalogueData();
  expect(original.variants).toHaveLength(2);
  const nav=owner.getByRole('navigation',{name:'Owner mobile navigation'});
  await nav.getByRole('button',{name:'Products',exact:true}).click();
  await owner.getByRole('searchbox').fill('View Mode Test');
  const ownerRow=owner.locator('#owner-product-results article').filter({hasText:'View Mode Test'});
  await expect(ownerRow).toHaveCount(1);
  await nav.getByRole('button',{name:'Dashboard',exact:true}).click();
  await page.route('**/api/catalog',async route=>{
    const response=await route.fetch(),data=await response.json();
    data.products.find(p=>p.id===original.id).images=['/icons/sunny-192.png'];
    await route.fulfill({response,json:data});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  const search=page.getByRole('searchbox',{name:'Search groceries'});
  await search.fill('View Mode Test');
  const cards=page.locator('.catalog-card[data-product-id="'+original.id+'"]');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.catalog-variant-trigger')).toBeVisible();
  await cards.getByRole('button',{name:'Add to cart'}).click();
  await mode.click();
  await expect(mode).toHaveAttribute('data-mode','individual');
  await page.reload();
  await search.fill('View Mode Test');
  await expect(cards).toHaveCount(2);
  await expect(cards.locator('.catalog-variant-trigger')).toHaveCount(0);
  await expect(cards.locator('img.product-image')).toHaveCount(2);
  for (const img of await cards.locator('img.product-image').all()) await expect(img).toHaveAttribute('src','/icons/sunny-192.png');
  const first=cards.filter({hasText:'100g'}), second=cards.filter({hasText:'500g'});
  await expect(first).toHaveCount(1);
  await expect(second).toHaveCount(1);
  await expect(first.locator('.catalog-price-pair strong')).toHaveText('₹9');
  await expect(second.locator('.catalog-price-pair strong')).toHaveText('₹70');
  await expect(second.locator('.catalog-price-pair del')).toHaveText('₹78');
  await expect(cards.locator('.catalog-cart-stepper')).toHaveCount(1);
  // Saving any individual size saves the product, not just that size.
  const saved = page.waitForResponse(response => response.url().endsWith('/api/favourite') && response.request().method()==='POST');
  await second.getByRole('button',{name:'Save favourite'}).click();
  expect((await saved).ok()).toBe(true);
  await expect(cards.getByRole('button',{name:'Remove favourite'})).toHaveCount(2);
  const customerNav=page.getByRole('navigation',{name:'Mobile customer navigation'});
  await customerNav.getByRole('button',{name:'Favourites',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Favourites',exact:true})).toBeVisible();
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.catalog-variant-trigger')).toBeVisible();
  await expect(cards.getByRole('button',{name:'Remove favourite'})).toHaveCount(1);
  await expect(page.locator('.catalog-count')).toHaveText('1 product');
  await cards.locator('.catalog-variant-trigger').click();
  const sizes=page.getByRole('dialog',{name:'Choose size for View Mode Test'});
  await expect(sizes.getByRole('radio')).toHaveCount(2);
  await sizes.getByRole('radio',{name:/500g/}).click();
  await expect(cards.locator('.catalog-price-pair strong')).toHaveText('₹70');
  // Removing the grouped card unsaves the entire product across all modes.
  const removed=page.waitForResponse(response=>response.url().endsWith('/api/favourite')&&response.request().method()==='POST');
  await cards.getByRole('button',{name:'Remove favourite'}).click();
  expect((await removed).ok()).toBe(true);
  await expect(cards).toHaveCount(0);
  await customerNav.getByRole('button',{name:'Home',exact:true}).click();
  await search.fill('View Mode Test');
  await expect(cards).toHaveCount(2);
  await expect(cards.getByRole('button',{name:'Save favourite'})).toHaveCount(2);
  await expect(cards.locator('.catalog-variant-trigger')).toHaveCount(0);
  await second.locator('.product-image-link').click();
  const large=original.variants.find(v=>v.label==='500g');
  await expect(page.locator('select[name="variant"]')).toHaveValue(large.id);
  await page.getByRole('button',{name:'← Back'}).click();
  const trigger=page.getByRole('button',{name:'Filter products'});
  await trigger.click();
  const popup=page.getByRole('dialog',{name:'Product filters'});
  await popup.getByLabel('Min',{exact:true}).fill('50');
  await popup.getByRole('button',{name:'Apply',exact:true}).click();
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('500g');
  await nav.getByRole('button',{name:'Products',exact:true}).click();
  await owner.getByRole('searchbox').fill('View Mode Test');
  await expect(ownerRow).toHaveCount(1);
  expect(await catalogueData()).toEqual(original);
  await nav.getByRole('button',{name:'Dashboard',exact:true}).click();
  await expect(mode).toHaveAttribute('data-mode','individual');
  await mode.click();
  await expect(mode).toHaveAttribute('data-mode','catalogue');
  await page.reload();
  await search.fill('View Mode Test');
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.catalog-variant-trigger')).toBeVisible();
  await expect(page.getByRole('button',{name:/Cart · 1/})).toBeVisible();
});

test('owner can crop, brighten and remove a plain image background locally, cancel or apply without uploading', async ({context})=>{
  const page=await signIn(context,true);
  await page.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  await page.locator('.product-actions').getByRole('button',{name:'Add',exact:true}).click();
  const editor=page.locator('section.panel').filter({has:page.getByRole('heading',{name:'Add new item',exact:true})});
  const png=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=100;c.height=80;
    const g=c.getContext('2d');g.fillStyle='#eeeeee';g.fillRect(0,0,100,80);
    g.fillStyle='#643214';g.fillRect(35,20,30,40);return c.toDataURL('image/png').split(',')[1];
  }),'base64');
  let uploads=0;
  await page.route('**/api/upload',route=>{uploads++;return route.abort();});
  await editor.getByLabel('Choose image files').setInputFiles({name:'test.png',mimeType:'image/png',buffer:png});
  await expect(editor.getByRole('img',{name:'Product image 1'})).toBeVisible();
  const edit=editor.getByRole('button',{name:'Edit image 1',exact:true});
  const popup=page.getByRole('dialog',{name:'Edit image 1'});
  const canvas=popup.locator('canvas');
  await edit.click();
  await expect(canvas).toHaveAttribute('width','100');
  await popup.getByText('Crop',{exact:true}).click();
  await popup.getByLabel('Left',{exact:true}).evaluate(el=>{el.value=20;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await expect(canvas).toHaveAttribute('width','80');
  await popup.getByLabel('Brightness',{exact:true}).evaluate(el=>{el.value=120;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await popup.getByLabel('Remove background',{exact:true}).check();
  await expect.poll(()=>canvas.evaluate(c=>c.getContext('2d').getImageData(0,0,1,1).data[3])).toBe(0);
  await expect.poll(()=>canvas.evaluate(c=>[...c.getContext('2d').getImageData(30,40,1,1).data])).toEqual([120,60,24,255]);
  await popup.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(popup).toHaveCount(0);
  await edit.click();
  await expect(canvas).toHaveAttribute('width','100');
  await popup.getByLabel('Brightness',{exact:true}).evaluate(el=>{el.value=120;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await popup.getByRole('button',{name:'Apply changes'}).click();
  await expect(popup).toHaveCount(0);
  await expect(editor.getByText('Not uploaded yet')).toBeVisible();
  expect(uploads).toBe(0);
  await edit.click();
  await expect.poll(()=>canvas.evaluate(c=>[...c.getContext('2d').getImageData(50,40,1,1).data])).toEqual([120,60,24,255]);
  await popup.getByRole('button',{name:'Close',exact:true}).click();
  await editor.getByRole('button',{name:'Remove image 1'}).click();
  await expect(edit).toHaveCount(0);
});

test('editing an existing owner image uploads only the replacement on save and preserves image order',async({context})=>{
  const page=await signIn(context,true);
  const urls=['https://res.cloudinary.com/test/image/upload/first.png','https://res.cloudinary.com/test/image/upload/second.png'];
  const replacement='https://res.cloudinary.com/test/image/upload/replacement.webp';
  const png=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement('canvas');c.width=40;c.height=30;
    const ctx=c.getContext('2d');ctx.fillStyle='#884422';ctx.fillRect(0,0,40,30);
    return c.toDataURL('image/png').split(',')[1];
  }),'base64');
  await page.route('**/api/dashboard?products=1',async route=>{
    const response=await route.fetch(),data=await response.json();
    data.products.milk.images=urls;
    await route.fulfill({response,json:data});
  });
  await page.route('https://res.cloudinary.com/test/image/upload/**',route=>route.fulfill({status:200,contentType:'image/png',headers:{'Access-Control-Allow-Origin':'*'},body:png}));
  let signatures=0,uploads=0,submitted;
  await page.route('**/api/upload',route=>{signatures++;return route.fulfill({json:{cloud:'test',signature:'mock'}});});
  await page.route('https://api.cloudinary.com/v1_1/test/image/upload',route=>{
    uploads++;
    return route.fulfill({json:{secure_url:replacement},headers:{'Access-Control-Allow-Origin':'*'}});
  });
  await page.route('**/api/product',route=>{submitted=route.request().postDataJSON();return route.fulfill({json:{ok:true}});});
  await page.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Products',exact:true}).click();
  const row=page.locator('#owner-product-results article').filter({has:page.getByText('Milk',{exact:true})});
  await row.getByRole('button',{name:'Edit',exact:true}).click();
  const edit=row.getByRole('button',{name:'Edit image 2',exact:true});
  await edit.click();
  const popup=page.getByRole('dialog',{name:'Edit image 2'});
  await expect(popup.locator('canvas')).toHaveAttribute('width','40');
  await popup.getByLabel('Brightness',{exact:true}).evaluate(el=>{el.value=110;el.dispatchEvent(new Event('input',{bubbles:true}));});
  await popup.getByRole('button',{name:'Apply changes'}).click();
  await expect(popup).toHaveCount(0);
  await expect(row.getByRole('img',{name:'Product image 1'})).toHaveAttribute('src',urls[0]);
  expect(signatures).toBe(0);
  await row.getByRole('button',{name:'Save product'}).click();
  await expect.poll(()=>submitted?.images).toEqual([urls[0],replacement]);
  expect(signatures).toBe(1);
  expect(uploads).toBe(1);
});

test('owner history combines five filters without hiding active orders', async ({page,context})=>{
  const post=async(role,action,data)=>{
    const response=await page.request.post('/api/'+action,{headers:{'x-demo-role':role},data});
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  const placeSynthetic=async(name,phone)=>(await post('customer','place',{
    requestId:'history-'+name.replaceAll(' ','-'),name,phone,consent:true,fulfilment:'pickup',payment:'cash',
    lines:[{product:'milk',variant:'standard',quantity:1}]
  })).id;
  const completed=await placeSynthetic('History Filter Target','8888881234');
  await post('owner','accept',{id:completed});
  await post('owner','status',{id:completed,status:'completed'});
  const rejected=await placeSynthetic('History Filter Rejected','8888881234');
  await post('owner','reject',{id:rejected});
  await placeSynthetic('History Filter Active','8888881234');
  const accepted=await placeSynthetic('Dashboard Accepted Only','8888881234');
  await post('owner','accept',{id:accepted});
  const forbidden=await page.request.post('/api/orderHistory',{headers:{'x-demo-role':'customer'},data:{}});
  expect(forbidden.status()).toBe(403);
  const staff=await signIn(context,true);
  await expect(staff.locator('article.staff-order').filter({hasText:'Dashboard Accepted Only'})).toBeVisible();
  await expect(staff.locator('article.staff-order:not([data-status=accepted])')).toHaveCount(0);
  await staff.getByRole('navigation',{name:'Owner mobile navigation'}).getByRole('button',{name:'Orders',exact:true}).click();
  const target=staff.locator('article.staff-order').filter({hasText:'History Filter Target'});
  const rejectedCard=staff.locator('article.staff-order').filter({hasText:'History Filter Rejected'});
  const active=staff.locator('article.staff-order').filter({hasText:'History Filter Active'});
  await expect(active).toBeVisible();
  await expect(target).toBeVisible();
  await expect(rejectedCard).toBeVisible();
  await staff.getByRole('button',{name:'Filter order history'}).click();
  const dialog=staff.getByRole('dialog',{name:'Order history filters'});
  await dialog.getByLabel('Order status').selectOption('completed');
  await dialog.getByLabel('Date range').selectOption('today');
  await dialog.getByLabel('Order type').selectOption('pickup');
  await dialog.getByLabel('Customer name').fill('history filter');
  await dialog.getByLabel('Mobile number').fill('1234');
  await dialog.getByRole('button',{name:'Apply'}).click();
  await expect(target).toBeVisible();
  await expect(rejectedCard).toHaveCount(0);
  await expect(active).toBeVisible();
  await staff.getByRole('button',{name:'Filter order history'}).click();
  await dialog.getByLabel('Date range').selectOption('yesterday');
  await dialog.getByRole('button',{name:'Apply'}).click();
  await expect(staff.getByText('No matching orders.')).toBeVisible();
  await expect(active).toBeVisible();
  await staff.getByRole('button',{name:'Filter order history'}).click();
  await dialog.getByRole('button',{name:'Reset'}).click();
  await expect(target).toBeVisible();
  await expect(rejectedCard).toBeVisible();
});

test('owner notification settings are safe in demo and notification links open Orders', async ({ context }) => {
  const staff = await signIn(context);
  await staff.getByRole('button', { name:'More', exact:true }).click();
  await staff.getByRole('dialog', { name:'Owner menu' }).getByRole('button', {name:'Settings',exact:true}).click();
  await expect(staff.getByRole('heading', {name:'Push notifications'})).toBeVisible();
  await expect(staff.getByText('Unavailable in this preview or browser')).toBeVisible();
  await expect(staff.getByRole('button',{name:'Enable notifications'})).toHaveCount(0);
  await staff.goto('/owner/?orders=1');
  await staff.getByLabel('Email').fill('owner@example.test');
  await staff.getByLabel('Password').fill('demo-password');
  await staff.getByRole('button',{name:'Sign in'}).click();
  await expect(staff.getByRole('heading',{name:'Order history'})).toBeVisible();
});

async function seedScrollCatalogue(page) {
  let requests = 0;
  await page.route('**/api/catalog', async route => {
    requests++;
    const response = await route.fetch(), data = await response.json();
    const template = data.products.find(p => p.id === 'milk');
    data.settings.customerProductView = 'catalogue';
    data.products = Array.from({length:65}, (_, i) => ({
      ...template, id:'scroll-'+i, name:i===64?'Dragonfruit Special':'Scroll Product '+String(i+1).padStart(2,'0'),
      category:i<45?'pantry':'dairy', images:[],
      variants:[{id:'standard',label:'500 ml',type:'packaged',price:1000+i,min:1}],
    }));
    await route.fulfill({response,json:data});
  });
  await page.route('**/api/dashboard', async route => {
    const response = await route.fetch(), data = await response.json();
    data.customerProductView = 'catalogue';
    await route.fulfill({response,json:data});
  });
  return () => requests;
}

test('customer catalogue automatically appends 20 cards on scroll without duplicate reads or lost cart state', async ({page}) => {
  const requests = await seedScrollCatalogue(page);
  await page.goto('/');
  const account = page.waitForResponse('**/api/dashboard');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  await account;
  const cards = page.locator('.catalog-card');
  await expect(page.locator('.catalog-count')).toHaveText('65 products');
  await expect(cards).toHaveCount(20);
  await expect(page.getByRole('button',{name:'Load 20 more'})).toBeHidden();
  await cards.first().getByRole('button',{name:'Add to cart'}).click();
  await expect(cards.first().getByLabel('Quantity in cart')).toHaveText('1');
  await cards.first().evaluate(card => { card.dataset.scrollTest = 'preserved'; });
  const before = requests();
  for (const expected of [40,60,65]) {
    await page.evaluate(() => window.scrollTo(0,document.documentElement.scrollHeight));
    await expect(cards).toHaveCount(expected);
    await expect(cards.first()).toHaveAttribute('data-scroll-test','preserved');
  }
  const ids = await cards.evaluateAll(nodes=>nodes.map(n=>n.dataset.productId));
  expect(new Set(ids).size).toBe(65);
  expect(requests()).toBe(before);
  await expect(page.locator('.catalog-load-sentinel')).toBeHidden();
  await expect(cards.first().getByLabel('Quantity in cart')).toHaveText('1');
  await page.getByRole('searchbox',{name:'Search groceries'}).fill('Dragonfruit Special');
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText('Dragonfruit Special');
  await page.getByRole('searchbox',{name:'Search groceries'}).fill('');
  await expect(cards).toHaveCount(20);
  await page.getByRole('combobox',{name:'Sort products'}).selectOption('high');
  await expect(cards.first()).toContainText('Dragonfruit Special');
  await expect(cards).toHaveCount(20);
  await page.getByRole('navigation',{name:'Categories'}).getByRole('button',{name:'Pantry'}).click();
  await expect(page.locator('.catalog-count')).toHaveText('45 products');
  await expect(cards).toHaveCount(20);
  await page.evaluate(() => window.scrollTo(0,document.documentElement.scrollHeight));
  await expect(cards).toHaveCount(40);
});

test('customer catalogue retains a manual fallback when IntersectionObserver is unavailable', async ({page}) => {
  await page.addInitScript(() => { window.IntersectionObserver = undefined; });
  await seedScrollCatalogue(page);
  await page.goto('/');
  await page.getByRole('button',{name:'Continue as guest'}).click();
  const cards = page.locator('.catalog-card');
  await expect(cards).toHaveCount(20);
  await page.getByRole('button',{name:'Load 20 more'}).click();
  await expect(cards).toHaveCount(40);
});
