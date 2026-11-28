import fs from 'node:fs'
import path from 'node:path'
import http from 'node:http'
import { fileURLToPath } from 'node:url'
import { neon } from '@neondatabase/serverless'

const root = path.dirname(fileURLToPath(import.meta.url))
loadEnv(path.join(root, '.env'))

const port = Number(process.env.PORT || 8000)
const databaseUrl = process.env.DATABASE_URL
const sql = databaseUrl ? neon(databaseUrl) : null
const allowedOrigins = (process.env.ALLOWED_ORIGINS || 'http://localhost:5173')
  .split(',').map(origin => origin.trim()).filter(Boolean)

function loadEnv(file) {
  if (!fs.existsSync(file)) return
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const match = line.match(/^([^#=\s]+)\s*=\s*(.*)$/)
    if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, '$2')
  }
}

function json(response, status, data, extraHeaders = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extraHeaders })
  response.end(JSON.stringify(data))
}

async function bodyJson(request) {
  let raw = ''
  for await (const chunk of request) {
    raw += chunk
    if (raw.length > 1_000_000) throw Object.assign(new Error('Сурамдын көлөмү өтө чоң.'), { status: 413 })
  }
  if (!raw) return {}
  try { return JSON.parse(raw) } catch { throw Object.assign(new Error('JSON форматы туура эмес.'), { status: 400 }) }
}

function protectedWrite(request) {
  const key = process.env.ADMIN_API_KEY
  return !key || request.headers.authorization === `Bearer ${key}`
}

function productRow(row) {
  return {
    ...row,
    category: row.category_id ? { id: row.category_id, name: row.category_name } : null,
    brand: row.brand_id ? { id: row.brand_id, name: row.brand_name } : null,
  }
}

const productSelect = sql
  ? `SELECT p.id, p.name, p.price, p.stock, p.rating, p.image, p.description,
      p.category_id, c.name AS category_name, p.brand_id, b.name AS brand_name,
      p.created_at, p.updated_at
     FROM products p LEFT JOIN categories c ON c.id = p.category_id
     LEFT JOIN brands b ON b.id = p.brand_id`
  : ''

async function initializeDatabase() {
  if (!sql) return
  await sql`CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`
  await sql`CREATE TABLE IF NOT EXISTS brands (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`
  await sql`CREATE TABLE IF NOT EXISTS products (
    id SERIAL PRIMARY KEY, name TEXT NOT NULL, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    brand_id INTEGER REFERENCES brands(id) ON DELETE SET NULL, price NUMERIC(12,2) NOT NULL DEFAULT 0,
    stock INTEGER NOT NULL DEFAULT 0, rating NUMERIC(2,1) NOT NULL DEFAULT 5,
    image TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`
  await sql`CREATE TABLE IF NOT EXISTS orders (
    id SERIAL PRIMARY KEY, customer_name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', items JSONB NOT NULL DEFAULT '[]'::jsonb,
    total_amount NUMERIC(12,2) NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'new',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`
  await sql`CREATE TABLE IF NOT EXISTS reviews (
    id SERIAL PRIMARY KEY, customer_name TEXT NOT NULL, rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT NOT NULL, product INTEGER REFERENCES products(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`

  for (const name of ['Тормоз системасы', 'Мотор тетиктери', 'Аккумуляторлор', 'Жарык берүү']) {
    await sql`INSERT INTO categories (name) VALUES (${name}) ON CONFLICT (name) DO NOTHING`
  }
  for (const name of ['Toyota', 'Hyundai', 'Kia', 'BOSCH', 'BREMBO', 'VARTA', 'MOBIL 1', 'NGK']) {
    await sql`INSERT INTO brands (name) VALUES (${name}) ON CONFLICT (name) DO NOTHING`
  }
}

async function handle(request, response) {
  const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`)
  const origin = request.headers.origin
  if (origin && allowedOrigins.includes(origin)) response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Vary', 'Origin')
  response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  if (request.method === 'OPTIONS') { response.writeHead(204); response.end(); return }
  if (url.pathname === '/health') { json(response, 200, { ok: true, databaseConfigured: Boolean(sql) }); return }
  if (!sql) { json(response, 503, { error: 'DATABASE_URL орнотулган эмес. backend/api/.env файлын караңыз.' }); return }

  const route = url.pathname.replace(/\/+$/, '') || '/'
  try {
    if (route === '/api/categories' && request.method === 'GET') {
      json(response, 200, await sql`SELECT id, name, description FROM categories ORDER BY name`); return
    }
    if (route === '/api/categories' && request.method === 'POST') {
      if (!protectedWrite(request)) { json(response, 401, { error: 'Уруксат жок.' }); return }
      const data = await bodyJson(request)
      const [saved] = await sql`INSERT INTO categories (name, description) VALUES (${String(data.name || '').trim()}, ${String(data.description || '').trim()}) RETURNING id, name, description`
      json(response, 201, saved); return
    }
    if (route === '/api/brands' && request.method === 'GET') {
      json(response, 200, await sql`SELECT id, name FROM brands ORDER BY name`); return
    }
    if (route === '/api/products' && request.method === 'GET') {
      const rows = await sql.query(`${productSelect} ORDER BY p.created_at DESC`)
      json(response, 200, rows.map(productRow)); return
    }
    const productMatch = route.match(/^\/api\/products\/(\d+)$/)
    if (productMatch && request.method === 'PATCH') {
      if (!protectedWrite(request)) { json(response, 401, { error: 'Уруксат жок.' }); return }
      const data = await bodyJson(request)
      const id = Number(productMatch[1])
      const category = Number(data.category) || null
      const brand = Number(data.brand) || null
      const [saved] = await sql`UPDATE products SET
        name = COALESCE(${data.name ?? null}, name), category_id = COALESCE(${category}, category_id),
        brand_id = COALESCE(${brand}, brand_id), price = COALESCE(${data.price ?? null}, price),
        stock = COALESCE(${data.stock ?? null}, stock), image = COALESCE(${data.image ?? null}, image),
        description = COALESCE(${data.description ?? null}, description), updated_at = NOW()
        WHERE id = ${id} RETURNING id`
      if (!saved) { json(response, 404, { error: 'Товар табылган жок.' }); return }
      const [row] = await sql.query(`${productSelect} WHERE p.id = $1`, [id])
      json(response, 200, productRow(row)); return
    }
    if (route === '/api/products' && request.method === 'POST') {
      if (!protectedWrite(request)) { json(response, 401, { error: 'Уруксат жок.' }); return }
      const data = await bodyJson(request)
      const [saved] = await sql`INSERT INTO products (name, category_id, brand_id, price, stock, rating, image, description)
        VALUES (${String(data.name || '').trim()}, ${Number(data.category) || null}, ${Number(data.brand) || null},
        ${Number(data.price) || 0}, ${Number(data.stock) || 0}, ${Number(data.rating) || 5},
        ${String(data.image || '')}, ${String(data.description || '')}) RETURNING id`
      const [row] = await sql.query(`${productSelect} WHERE p.id = $1`, [saved.id])
      json(response, 201, productRow(row)); return
    }
    if (route === '/api/orders' && request.method === 'GET') {
      json(response, 200, await sql`SELECT id, customer_name, email, phone, address, items, total_amount, status, created_at FROM orders ORDER BY created_at DESC`); return
    }
    if (route === '/api/orders' && request.method === 'POST') {
      const data = await bodyJson(request)
      const [saved] = await sql`INSERT INTO orders (customer_name, email, phone, address, items, total_amount)
        VALUES (${String(data.customer_name || data.name || '').trim()}, ${String(data.email || '')},
        ${String(data.phone || '')}, ${String(data.address || '')}, ${JSON.stringify(Array.isArray(data.items) ? data.items : [])}::jsonb,
        ${Number(data.total_amount ?? data.total) || 0})
        RETURNING id, customer_name, email, phone, address, items, total_amount, status, created_at`
      json(response, 201, saved); return
    }
    if (route === '/api/reviews' && request.method === 'GET') {
      const product = url.searchParams.get('product') || url.searchParams.get('productId')
      const rows = product
        ? await sql`SELECT id, customer_name, rating, comment, product, created_at FROM reviews WHERE product = ${Number(product)} ORDER BY created_at DESC`
        : await sql`SELECT id, customer_name, rating, comment, product, created_at FROM reviews ORDER BY created_at DESC`
      json(response, 200, rows); return
    }
    if (route === '/api/reviews' && request.method === 'POST') {
      const data = await bodyJson(request)
      const name = String(data.customer_name || '').trim()
      const comment = String(data.comment || '').trim()
      const rating = Math.round(Number(data.rating))
      if (!name || !comment || rating < 1 || rating > 5) { json(response, 400, { error: 'Аты-жөн, пикир жана 1–5 баа керек.' }); return }
      const [saved] = await sql`INSERT INTO reviews (customer_name, rating, comment, product)
        VALUES (${name}, ${rating}, ${comment}, ${Number(data.product) || null})
        RETURNING id, customer_name, rating, comment, product, created_at`
      json(response, 201, saved); return
    }
    json(response, 404, { error: 'API жолу табылган жок.' })
  } catch (error) {
    console.error('API request failed:', error.message)
    json(response, error.status || 500, { error: error.status ? error.message : 'Сервер сурамды аткара алган жок.' })
  }
}

const server = http.createServer(handle)
server.listen(port, '0.0.0.0', async () => {
  console.log(`AUTO PARTS API иштеп жатат: http://localhost:${port}`)
  if (!sql) console.warn('DATABASE_URL жок — backend/api/.env файлына Neon connection string кошуңуз.')
  else {
    try { await initializeDatabase(); console.log('Neon таблицалары даяр.') }
    catch (error) { console.error('Neon туташпай калды:', error.message) }
  }
})
