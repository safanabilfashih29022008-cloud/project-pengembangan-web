CREATE DATABASE IF NOT EXISTS toko_db;
USE toko_db;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(100) NOT NULL,
  username VARCHAR(50) NOT NULL UNIQUE,
  password CHAR(64) NOT NULL,            -- SHA-256
  role ENUM('admin','kasir') DEFAULT 'kasir'
);

CREATE TABLE kategori (
  id INT AUTO_INCREMENT PRIMARY KEY,
  nama VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE barang (
  id INT AUTO_INCREMENT PRIMARY KEY,
  kode VARCHAR(30) NOT NULL UNIQUE,
  nama VARCHAR(150) NOT NULL,
  kategori_id INT,
  harga_beli DECIMAL(12,0) NOT NULL DEFAULT 0,
  harga_jual DECIMAL(12,0) NOT NULL DEFAULT 0,
  stok INT NOT NULL DEFAULT 0,
  stok_min INT NOT NULL DEFAULT 5,
  FOREIGN KEY (kategori_id) REFERENCES kategori(id) ON DELETE SET NULL
);

CREATE TABLE stok_masuk (
  id INT AUTO_INCREMENT PRIMARY KEY,
  barang_id INT NOT NULL,
  jumlah INT NOT NULL,
  keterangan VARCHAR(200),
  tanggal TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (barang_id) REFERENCES barang(id)
);

CREATE TABLE penjualan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  no_transaksi VARCHAR(30) NOT NULL UNIQUE,
  user_id INT,
  tanggal TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  total DECIMAL(12,0) NOT NULL,
  bayar DECIMAL(12,0) NOT NULL,
  kembalian DECIMAL(12,0) NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE detail_penjualan (
  id INT AUTO_INCREMENT PRIMARY KEY,
  penjualan_id INT NOT NULL,
  barang_id INT NOT NULL,
  jumlah INT NOT NULL,
  harga DECIMAL(12,0) NOT NULL,
  subtotal DECIMAL(12,0) NOT NULL,
  FOREIGN KEY (penjualan_id) REFERENCES penjualan(id) ON DELETE CASCADE,
  FOREIGN KEY (barang_id) REFERENCES barang(id)
);

-- Data awal (login: admin / admin123)
INSERT INTO users (nama, username, password, role) VALUES
('Administrator','admin',SHA2('admin123',256),'admin'),
('Kasir Toko','kasir',SHA2('kasir123',256),'kasir');

INSERT INTO kategori (nama) VALUES ('Makanan'),('Minuman'),('Kebutuhan Rumah'),('Alat Tulis');

INSERT INTO barang (kode,nama,kategori_id,harga_beli,harga_jual,stok,stok_min) VALUES
('BRG001','Indomie Goreng',1,2800,3500,100,20),
('BRG002','Aqua 600ml',2,2500,3500,60,12),
('BRG003','Teh Botol Sosro',2,3500,5000,40,10),
('BRG004','Sabun Mandi Lifebuoy',3,2800,4000,30,8),
('BRG005','Buku Tulis 38 Lembar',4,3000,4500,4,10);
