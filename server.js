const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('./db');

const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || 'dev-secret-change-me';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || '').toLowerCase();
const FREE_SHIPPING_CENTS = 7500;
const SHIPPING_CENTS = 600;

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const fail = (res, code, error) => res.status(code).json({ error });
const token = u => jwt.sign({ id: u.id }, SECRET, { expiresIn: '7d' });
const publicUser = u => ({ id: u.id, name: u.name, email: u.email, isAdmin: !!u.is_admin });

function auth(req, res, next) {
  try {
    const { id } = jwt.verify((req.headers.authorization || '').replace('Bearer ', ''), SECRET);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) throw new Error();
    req.user = user;
    next();
  } catch { fail(res, 401, 'Please sign in.'); }
}
const adminOnly = (req, res, next) => req.user.is_admin ? next() : fail(res, 403, 'Admins only.');

/* ---------- Users ---------- */
app.post('/api/register', (req, res) => {
  const { name, password } = req.body || {};
  const email = String(req.body?.email || '').trim().toLowerCase();
  if (!String(name || '').trim()) return fail(res, 400, 'Enter your name.');
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail(res, 400, 'Enter a valid email address.');
  if (String(password || '').length < 6) return fail(res, 400, 'Use a password with at least 6 characters.');
  try {
    const info = db.prepare('INSERT INTO users (name, email, password_hash, is_admin) VALUES (?,?,?,?)')
      .run(name.trim(), email, bcrypt.hashSync(password, 10), email === ADMIN_EMAIL ? 1 : 0);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(info.lastInsertRowid);
    res.status(201).json({ token: token(user), user: publicUser(user) });
  } catch (e) {
    if (String(e.code).startsWith('SQLITE_CONSTRAINT')) return fail(res, 409, 'An account with this email already exists. Sign in instead.');
    console.error(e); fail(res, 500, 'Could not create the account.');
  }
});

app.post('/api/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!user || !bcrypt.compareSync(String(req.body?.password || ''), user.password_hash))
    return fail(res, 401, 'Email or password is incorrect.');
  res.json({ token: token(user), user: publicUser(user) });
});

app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user) }));

/* ---------- Products ---------- */
const SORTS = { featured: 'id ASC', low: 'price_cents ASC', high: 'price_cents DESC', name: 'name ASC' };

app.get('/api/categories', (req, res) =>
  res.json(db.prepare('SELECT DISTINCT category FROM products ORDER BY category').all().map(r => r.category)));

app.get('/api/products', (req, res) => {
  const { category, sort } = req.query;
  const order = SORTS[sort] || SORTS.featured;
  const rows = category && category !== 'All'
    ? db.prepare(`SELECT * FROM products WHERE category = ? ORDER BY ${order}`).all(category)
    : db.prepare(`SELECT * FROM products ORDER BY ${order}`).all();
  res.json(rows);
});

app.get('/api/products/:id', (req, res) => {
  const p = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
  p ? res.json(p) : fail(res, 404, 'Product not found.');
});

app.post('/api/products', auth, adminOnly, (req, res) => {
  const { name, category, shape, color } = req.body || {};
  const price = Math.round(Number(req.body?.price) * 100);
  const stock = Number.isInteger(req.body?.stock) ? req.body.stock : 20;
  if (!name || !category || !['mug', 'bowl', 'vase', 'plate'].includes(shape) || !/^#[0-9a-f]{6}$/i.test(color || '') || !(price > 0) || stock < 0)
    return fail(res, 400, 'Provide name, category, price, stock, shape (mug|bowl|vase|plate) and a #rrggbb color.');
  const info = db.prepare('INSERT INTO products (name, category, price_cents, shape, color, stock) VALUES (?,?,?,?,?,?)')
    .run(name, category, price, shape, color, stock);
  res.status(201).json(db.prepare('SELECT * FROM products WHERE id = ?').get(info.lastInsertRowid));
});

/* ---------- Orders ---------- */
const luhn = n => { let s = 0, alt = false; for (let i = n.length - 1; i >= 0; i--) { let d = +n[i]; if (alt) { d *= 2; if (d > 9) d -= 9; } s += d; alt = !alt; } return s % 10 === 0; };

app.post('/api/orders', auth, (req, res) => {
  const items = req.body?.items, pay = req.body?.payment || {};
  if (!Array.isArray(items) || !items.length) return fail(res, 400, 'Your cart is empty.');
  const card = String(pay.card || '').replace(/\s/g, '');
  const exp = String(pay.exp || '').match(/^(\d{2})\/(\d{2})$/);
  if (!/^\d{13,19}$/.test(card) || !luhn(card)) return fail(res, 400, 'Card number is not valid.');
  if (!exp || +exp[1] < 1 || +exp[1] > 12 || new Date(2000 + +exp[2], +exp[1], 1) <= new Date()) return fail(res, 400, 'Use a future expiry date as MM/YY.');
  if (!/^\d{3,4}$/.test(String(pay.cvc || ''))) return fail(res, 400, 'CVC should be 3 or 4 digits.');

  try {
    const order = db.transaction(() => {
      const lines = items.map(({ productId, qty }) => {
        const p = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
        if (!p || !Number.isInteger(qty) || qty < 1) throw new Error('Invalid item in cart.');
        if (p.stock < qty) throw new Error(`Only ${p.stock} of ${p.name} left in stock.`);
        return { p, qty };
      });
      const subtotal = lines.reduce((s, l) => s + l.p.price_cents * l.qty, 0);
      const shipping = subtotal >= FREE_SHIPPING_CENTS ? 0 : SHIPPING_CENTS;
      const code = 'WG-' + crypto.randomBytes(3).toString('hex').toUpperCase();
      // Demo payment: validated above, never charged, only the last 4 digits are kept.
      const info = db.prepare('INSERT INTO orders (code, user_id, subtotal_cents, shipping_cents, total_cents, card_last4) VALUES (?,?,?,?,?,?)')
        .run(code, req.user.id, subtotal, shipping, subtotal + shipping, card.slice(-4));
      for (const { p, qty } of lines) {
        db.prepare('INSERT INTO order_items (order_id, product_id, name, unit_price_cents, qty) VALUES (?,?,?,?,?)')
          .run(info.lastInsertRowid, p.id, p.name, p.price_cents, qty);
        db.prepare('UPDATE products SET stock = stock - ? WHERE id = ?').run(qty, p.id);
      }
      return { code, subtotal, shipping, total: subtotal + shipping };
    })();
    res.status(201).json(order);
  } catch (e) { fail(res, 400, e.message); }
});

app.get('/api/orders', auth, (req, res) => {
  const orders = db.prepare('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const items = db.prepare('SELECT * FROM order_items WHERE order_id = ?');
  res.json(orders.map(o => ({ ...o, items: items.all(o.id) })));
});

app.listen(PORT, () => console.log(`Wheel & Glaze running at http://localhost:${PORT}`));
