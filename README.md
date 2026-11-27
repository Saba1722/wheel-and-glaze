# Wheel & Glaze

A full-stack ceramics store.

- **Frontend** (`public/`): product grid, category filter, sorting, cart, sign-in, checkout, order history.
- **Backend** (`server.js`): Express API with registration, login (JWT), products, and orders.
- **Database** (`db.js`): SQLite file `data.db` with users, products, orders and order items. It is created and seeded with 8 products on first run.

## Run it

```bash
npm install
npm start
```

Open http://localhost:3000.

## Environment variables (optional)

| Name | Purpose |
| --- | --- |
| `PORT` | Server port (default 3000) |
| `JWT_SECRET` | Secret used to sign login tokens. Set a long random value in production. |
| `ADMIN_EMAIL` | The account registered with this email can add products |
| `DB_PATH` | Where to store the SQLite file (default `data.db`) |

## API

| Method | Route | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/register` | | Create an account `{name, email, password}` |
| POST | `/api/login` | | Sign in `{email, password}` |
| GET | `/api/me` | user | Current user |
| GET | `/api/products?category=Mugs&sort=low` | | List products (sort: featured, low, high, name) |
| GET | `/api/products/:id` | | One product |
| POST | `/api/products` | admin | Add `{name, category, price, stock, shape, color}` |
| POST | `/api/orders` | user | Place an order `{items:[{productId, qty}], payment:{card, exp, cvc}}` |
| GET | `/api/orders` | user | Your order history |

Add a product as admin:

```bash
curl -X POST http://localhost:3000/api/products \
  -H "Authorization: Bearer YOUR_TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"Olive Jug","category":"Vases","price":42,"stock":10,"shape":"vase","color":"#6b7a3a"}'
```

## Payments

Checkout runs a demo payment. The server validates the card, recalculates prices from the database, checks stock, and saves the order, but it never charges anything. To take real payments, replace that step in `POST /api/orders` with Stripe (or similar) and never store full card numbers.

## Deploying

GitHub Pages cannot run a backend. Host this on a Node service such as Render, Railway or Fly.io, and keep `data.db` on a persistent disk (or move to Postgres).
