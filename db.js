const Database = require('better-sqlite3');
const db = new Database(process.env.DB_PATH || 'data.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price_cents INTEGER NOT NULL CHECK (price_cents > 0),
  shape TEXT NOT NULL,
  color TEXT NOT NULL,
  stock INTEGER NOT NULL DEFAULT 20 CHECK (stock >= 0)
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  subtotal_cents INTEGER NOT NULL,
  shipping_cents INTEGER NOT NULL,
  total_cents INTEGER NOT NULL,
  card_last4 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'paid',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  name TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  qty INTEGER NOT NULL CHECK (qty > 0)
);
`);

if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n === 0) {
  const add = db.prepare('INSERT INTO products (name, category, price_cents, shape, color, stock) VALUES (?,?,?,?,?,?)');
  [
    ['Tall Ash Mug', 'Mugs', 2800, 'mug', '#2f4ba0'],
    ['Moss Espresso Cup', 'Mugs', 2200, 'mug', '#5b7f5a'],
    ['Wide Noodle Bowl', 'Bowls', 3600, 'bowl', '#c9b08a'],
    ['Harbor Cereal Bowl', 'Bowls', 3200, 'bowl', '#3c6e8f'],
    ['Bottle Vase', 'Vases', 5400, 'vase', '#8a3f36'],
    ['Stem Vase, Slate', 'Vases', 4800, 'vase', '#4a5566'],
    ['Dinner Plate', 'Plates', 3000, 'plate', '#d8d2c4'],
    ['Speckle Side Plate', 'Plates', 2400, 'plate', '#9db8a6'],
  ].forEach(p => add.run(...p, 20));
}

module.exports = db;
