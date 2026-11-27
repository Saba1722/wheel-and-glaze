const $ = s => document.querySelector(s);
const money = c => '$' + (c / 100).toFixed(2);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ls = {
  get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

let byId = {}, cats = ['All'], cat = 'All', sort = 'featured';
let cart = ls.get('wg_cart', {}), token = ls.get('wg_token', null), user = null;
let mode = 'in', afterAuth = null;

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function art(t, g) {
  const s = {
    mug: `<rect x="24" y="26" width="46" height="50" rx="9" fill="${g}"/><path d="M70 38h7a9 9 0 010 26h-7" fill="none" stroke="${g}" stroke-width="6"/>`,
    bowl: `<path d="M12 40h76a38 34 0 01-76 0z" fill="${g}"/>`,
    vase: `<path d="M42 14h16v16c20 12 24 32 14 50H28c-10-18-6-38 14-50z" fill="${g}"/>`,
    plate: `<ellipse cx="50" cy="56" rx="42" ry="16" fill="${g}"/><ellipse cx="50" cy="55" rx="28" ry="9" fill="#fff" opacity=".25"/>`
  }[t];
  return `<svg viewBox="0 0 100 100" aria-hidden="true">${s}</svg>`;
}

function toast(m) {
  const t = $('#toast'); t.textContent = m; t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2200);
}

/* ----- Products ----- */
function renderBar() {
  $('#bar').innerHTML = cats.map(c => `<button class="chip" data-cat="${esc(c)}" aria-pressed="${c === cat}">${esc(c)}</button>`).join('') +
    `<select id="sort" aria-label="Sort products"><option value="featured">Featured</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option><option value="name">Name</option></select>`;
  $('#sort').value = sort;
}
async function loadProducts() {
  try {
    const list = await api(`/products?category=${encodeURIComponent(cat)}&sort=${sort}`);
    list.forEach(p => byId[p.id] = p);
    $('#grid').innerHTML = list.map(p => `<article class="card"><div class="tile">${art(p.shape, p.color)}</div>
      <h3>${esc(p.name)}</h3><span class="meta">${esc(p.category)}${p.stock < 1 ? ' · Sold out' : ''}</span>
      <div class="row"><span class="price">${money(p.price_cents)}</span><button class="btn" data-add="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>Add to cart</button></div></article>`).join('');
  } catch (e) { $('#grid').innerHTML = `<p class="err">${esc(e.message)} Is the server running?</p>`; }
}

/* ----- Cart ----- */
const lines = () => Object.entries(cart).filter(([id]) => byId[id]).map(([id, qty]) => ({ p: byId[id], qty }));
const count = () => lines().reduce((a, l) => a + l.qty, 0);
const subtotal = () => lines().reduce((a, l) => a + l.p.price_cents * l.qty, 0);
const shipping = () => subtotal() === 0 || subtotal() >= 7500 ? 0 : 600;
function renderCart() {
  ls.set('wg_cart', cart);
  $('#cartBtn').textContent = `Cart (${count()})`;
  const ls_ = lines();
  $('#lines').innerHTML = ls_.length ? ls_.map(({ p, qty }) => `<div class="line"><div class="tile">${art(p.shape, p.color)}</div>
    <div><strong>${esc(p.name)}</strong><div class="qty"><button data-dec="${p.id}" aria-label="Decrease quantity">−</button><span>${qty}</span><button data-inc="${p.id}" aria-label="Increase quantity">+</button></div></div>
    <div class="price">${money(p.price_cents * qty)}</div></div>`).join('') : '<p class="meta">Your cart is empty. Add a piece to get started.</p>';
  $('#sum').innerHTML = ls_.length ? `<div><span>Subtotal</span><span>${money(subtotal())}</span></div><div><span>Shipping</span><span>${shipping() ? money(shipping()) : 'Free'}</span></div><div class="total"><span>Total</span><span>${money(subtotal() + shipping())}</span></div>` : '';
  $('#checkout').disabled = !ls_.length;
}
function setQty(id, d) {
  const max = byId[id]?.stock ?? 99;
  cart[id] = Math.min((cart[id] || 0) + d, max);
  if (cart[id] <= 0) delete cart[id];
  renderCart();
}

/* ----- Auth ----- */
function setMode(m) {
  mode = m;
  $('#authTitle').textContent = m === 'in' ? 'Sign in' : 'Create account';
  $('#aGo').textContent = m === 'in' ? 'Sign in' : 'Create account';
  $('#nameWrap').hidden = m === 'in';
  $('#tabIn').setAttribute('aria-pressed', m === 'in');
  $('#tabUp').setAttribute('aria-pressed', m === 'up');
  $('#aErr').textContent = '';
}
function openAuth(cb) { afterAuth = cb || null; setMode('in'); $('#authDlg').showModal(); }
function renderAcct() {
  $('#acct').textContent = user ? `${user.name} · Sign out` : 'Sign in';
  $('#ordersBtn').hidden = !user;
}
async function submitAuth() {
  const body = { email: $('#aEmail').value, password: $('#aPass').value, name: $('#aName').value };
  try {
    const data = await api(mode === 'in' ? '/login' : '/register', { method: 'POST', body });
    token = data.token; user = data.user; ls.set('wg_token', token);
    $('#authDlg').close(); $('#aPass').value = ''; renderAcct(); toast(`Welcome, ${user.name}`);
    if (afterAuth) { const f = afterAuth; afterAuth = null; f(); }
  } catch (e) { $('#aErr').textContent = e.message; }
}
function signOut() { token = null; user = null; ls.set('wg_token', null); renderAcct(); toast('Signed out'); }

/* ----- Checkout ----- */
function openPay() {
  const total = subtotal() + shipping();
  $('#payBody').innerHTML = `<p class="meta">Order total: <strong>${money(total)}</strong></p>
  <label>Name on card<input id="pName" value="${esc(user.name)}" autocomplete="cc-name"></label>
  <label>Card number<input id="pNum" inputmode="numeric" placeholder="4242 4242 4242 4242" autocomplete="cc-number"></label>
  <div class="two"><label>Expiry<input id="pExp" placeholder="MM/YY" autocomplete="cc-exp"></label><label>CVC<input id="pCvc" inputmode="numeric" placeholder="123" autocomplete="cc-csc"></label></div>
  <p class="err" id="pErr" role="alert"></p>
  <button class="btn" id="pGo" style="width:100%">Pay ${money(total)}</button>
  <p class="note">Demo payment. Use 4242 4242 4242 4242 with any future date. No card is charged and only the last 4 digits are saved.</p>`;
  $('#payDlg').showModal();
}
async function pay() {
  const btn = $('#pGo'); btn.disabled = true; btn.textContent = 'Processing payment…'; $('#pErr').textContent = '';
  try {
    const order = await api('/orders', { method: 'POST', body: {
      items: lines().map(l => ({ productId: l.p.id, qty: l.qty })),
      payment: { card: $('#pNum').value, exp: $('#pExp').value.trim(), cvc: $('#pCvc').value.trim() }
    }});
    cart = {}; renderCart(); $('#drawer').classList.remove('open');
    $('#payBody').innerHTML = `<p style="color:var(--ok);font-weight:600">Payment received</p><p>Order <strong>${esc(order.code)}</strong> for ${money(order.total)} is confirmed and saved to your order history.</p><button class="btn" data-close style="width:100%">Keep shopping</button>`;
    loadProducts();
  } catch (e) {
    $('#pErr').textContent = e.message; btn.disabled = false; btn.textContent = 'Try again';
  }
}
async function showOrders() {
  $('#ordersBody').innerHTML = '<p class="meta">Loading…</p>'; $('#ordersDlg').showModal();
  try {
    const orders = await api('/orders');
    $('#ordersBody').innerHTML = orders.length ? orders.map(o => `<div class="order"><strong>${esc(o.code)}</strong> · ${money(o.total_cents)}
      <div class="meta">${new Date(o.created_at + 'Z').toLocaleString()} · card ending ${esc(o.card_last4)}</div>
      ${o.items.map(i => `<div class="meta">${i.qty} × ${esc(i.name)}</div>`).join('')}</div>`).join('') : '<p class="meta">No orders yet.</p>';
  } catch (e) { $('#ordersBody').innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}

/* ----- Events ----- */
document.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.cat) { cat = t.dataset.cat; renderBar(); loadProducts(); }
  else if (t.dataset.add) { setQty(t.dataset.add, 1); toast('Added to cart'); }
  else if (t.dataset.inc) setQty(t.dataset.inc, 1);
  else if (t.dataset.dec) setQty(t.dataset.dec, -1);
  else if (t.hasAttribute('data-close')) t.closest('dialog').close();
  else if (t.id === 'cartBtn') $('#drawer').classList.add('open');
  else if (t.id === 'closeCart') $('#drawer').classList.remove('open');
  else if (t.id === 'acct') user ? signOut() : openAuth();
  else if (t.id === 'ordersBtn') showOrders();
  else if (t.id === 'tabIn') setMode('in');
  else if (t.id === 'tabUp') setMode('up');
  else if (t.id === 'aGo') submitAuth();
  else if (t.id === 'checkout') user ? openPay() : openAuth(openPay);
  else if (t.id === 'pGo') pay();
});
document.addEventListener('change', e => { if (e.target.id === 'sort') { sort = e.target.value; loadProducts(); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#drawer').classList.remove('open'); });

(async function init() {
  try {
    const all = await api('/products'); all.forEach(p => byId[p.id] = p);
    cats = ['All', ...await api('/categories')];
  } catch {}
  renderBar(); renderCart(); renderAcct(); await loadProducts(); renderCart();
  if (token) { try { user = (await api('/me')).user; } catch { token = null; ls.set('wg_token', null); } renderAcct(); }
})();
