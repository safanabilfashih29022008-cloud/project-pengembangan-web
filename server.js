const express = require('express');
const mysql = require('mysql2/promise');
const crypto = require('crypto');
const path = require('path');

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ===== Konfigurasi database (sesuaikan) =====
const db = mysql.createPool({
  host: 'localhost', user: 'root', password: '', database: 'toko_db',
  waitForConnections: true, connectionLimit: 10
});

const sessions = {};
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const h = f => (req, res) => f(req, res).catch(e => res.status(500).json({ error: e.message }));

// ===== Login =====
app.post('/api/login', h(async (req, res) => {
  const [r] = await db.query('SELECT id,nama,role FROM users WHERE username=? AND password=?',
    [req.body.username, sha(req.body.password || '')]);
  if (!r.length) return res.status(401).json({ error: 'Username atau password salah' });
  const token = crypto.randomUUID();
  sessions[token] = r[0];
  res.json({ token, user: r[0] });
}));

// Semua API di bawah ini wajib login
app.use('/api', (req, res, next) => {
  const u = sessions[req.headers.authorization];
  if (!u) return res.status(401).json({ error: 'Silakan login terlebih dahulu' });
  req.user = u; next();
});

// ===== Dashboard =====
app.get('/api/dashboard', h(async (req, res) => {
  const [[a]] = await db.query('SELECT COUNT(*) jenis, COALESCE(SUM(stok),0) total_stok FROM barang');
  const [[b]] = await db.query('SELECT COUNT(*) trx, COALESCE(SUM(total),0) pendapatan FROM penjualan WHERE DATE(tanggal)=CURDATE()');
  const [low] = await db.query('SELECT kode,nama,stok,stok_min FROM barang WHERE stok<=stok_min ORDER BY stok');
  res.json({ ...a, ...b, low });
}));

// ===== Kategori =====
app.get('/api/kategori', h(async (req, res) => res.json((await db.query('SELECT * FROM kategori ORDER BY nama'))[0])));

// ===== Barang =====
app.get('/api/barang', h(async (req, res) => {
  const [r] = await db.query('SELECT b.*, k.nama kategori FROM barang b LEFT JOIN kategori k ON k.id=b.kategori_id ORDER BY b.nama');
  res.json(r);
}));
app.post('/api/barang', h(async (req, res) => {
  const b = req.body;
  await db.query('INSERT INTO barang(kode,nama,kategori_id,harga_beli,harga_jual,stok,stok_min) VALUES(?,?,?,?,?,?,?)',
    [b.kode, b.nama, b.kategori_id || null, b.harga_beli, b.harga_jual, b.stok || 0, b.stok_min || 5]);
  res.json({ ok: true });
}));
app.put('/api/barang/:id', h(async (req, res) => {
  const b = req.body;
  await db.query('UPDATE barang SET kode=?,nama=?,kategori_id=?,harga_beli=?,harga_jual=?,stok_min=? WHERE id=?',
    [b.kode, b.nama, b.kategori_id || null, b.harga_beli, b.harga_jual, b.stok_min, req.params.id]);
  res.json({ ok: true });
}));
app.delete('/api/barang/:id', h(async (req, res) => {
  try { await db.query('DELETE FROM barang WHERE id=?', [req.params.id]); res.json({ ok: true }); }
  catch { res.status(400).json({ error: 'Barang sudah dipakai di transaksi, tidak bisa dihapus' }); }
}));

// ===== Stok masuk =====
app.post('/api/stok-masuk', h(async (req, res) => {
  const { barang_id, jumlah, keterangan } = req.body;
  if (!(jumlah > 0)) return res.status(400).json({ error: 'Jumlah harus lebih dari 0' });
  await db.query('INSERT INTO stok_masuk(barang_id,jumlah,keterangan) VALUES(?,?,?)', [barang_id, jumlah, keterangan]);
  await db.query('UPDATE barang SET stok=stok+? WHERE id=?', [jumlah, barang_id]);
  res.json({ ok: true });
}));
app.get('/api/stok-masuk', h(async (req, res) => {
  const [r] = await db.query('SELECT s.*, b.nama, b.kode FROM stok_masuk s JOIN barang b ON b.id=s.barang_id ORDER BY s.id DESC LIMIT 50');
  res.json(r);
}));

// ===== Penjualan (transaksi + kurangi stok) =====
app.post('/api/penjualan', h(async (req, res) => {
  const { items, bayar } = req.body;
  if (!items || !items.length) return res.status(400).json({ error: 'Keranjang kosong' });
  const c = await db.getConnection();
  try {
    await c.beginTransaction();
    let total = 0; const rows = [];
    for (const it of items) {
      const [b] = await c.query('SELECT * FROM barang WHERE id=? FOR UPDATE', [it.barang_id]);
      if (!b.length) throw new Error('Barang tidak ditemukan');
      if (b[0].stok < it.jumlah) throw new Error('Stok ' + b[0].nama + ' tidak cukup (sisa ' + b[0].stok + ')');
      const sub = b[0].harga_jual * it.jumlah; total += sub;
      rows.push([b[0].id, it.jumlah, b[0].harga_jual, sub]);
    }
    if (bayar < total) throw new Error('Uang pembayaran kurang');
    const no = 'TRX' + Date.now();
    const [p] = await c.query('INSERT INTO penjualan(no_transaksi,user_id,total,bayar,kembalian) VALUES(?,?,?,?,?)',
      [no, req.user.id, total, bayar, bayar - total]);
    for (const r of rows) {
      await c.query('INSERT INTO detail_penjualan(penjualan_id,barang_id,jumlah,harga,subtotal) VALUES(?,?,?,?,?)', [p.insertId, ...r]);
      await c.query('UPDATE barang SET stok=stok-? WHERE id=?', [r[1], r[0]]);
    }
    await c.commit();
    res.json({ id: p.insertId, no_transaksi: no, total, kembalian: bayar - total });
  } catch (e) { await c.rollback(); res.status(400).json({ error: e.message }); }
  finally { c.release(); }
}));

app.get('/api/penjualan', h(async (req, res) => {
  const { dari, sampai } = req.query;
  const [r] = await db.query(
    `SELECT p.*, u.nama kasir FROM penjualan p LEFT JOIN users u ON u.id=p.user_id
     WHERE DATE(p.tanggal) BETWEEN COALESCE(?,'2000-01-01') AND COALESCE(?,'2999-12-31') ORDER BY p.id DESC`,
    [dari || null, sampai || null]);
  res.json(r);
}));
app.get('/api/penjualan/:id', h(async (req, res) => {
  const [r] = await db.query('SELECT d.*, b.nama FROM detail_penjualan d JOIN barang b ON b.id=d.barang_id WHERE penjualan_id=?', [req.params.id]);
  res.json(r);
}));

const PORT = 3000;
app.listen(PORT, () => console.log('Server berjalan di http://localhost:' + PORT));
