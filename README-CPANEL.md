# Panduan Deploy Backup Klinik Assalaam ke cPanel (Node.js App)

Folder `assalam-cpanel` ini adalah **versi backup mandiri** yang berjalan menggunakan Node.js di cPanel (*Setup Node.js App*) tanpa mengubah aplikasi utama di Vercel.

## Langkah Deploy di cPanel

1. **Siapkan Database (opsional jika ingin DB terpisah):**
   - Buat database MySQL baru di menu **MySQL Databases** cPanel (atau tetap gunakan kredensial TiDB Cloud Anda).
   - Catat `host`, `database`, `username`, dan `password`.

2. **Upload File:**
   - Compress isi folder `assalam-cpanel` menjadi `.zip` (tidak perlu menyertakan `node_modules`).
   - Upload ke folder di cPanel (misalnya `/home/user/assalam-cpanel`) lalu Extract.

3. **Buat Aplikasi di "Setup Node.js App":**
   - **Node.js version:** Pilih **20.x** atau **22.x** (minimal >= 20).
   - **Application mode:** `Production`
   - **Application root:** `assalam-cpanel` (sesuai folder tempat extract).
   - **Application URL:** Pilih domain/subdomain Anda.
   - **Application startup file:** `server.js`

4. **Install Dependencies:**
   - Klik tombol **Run NPM Install** di halaman *Setup Node.js App* (akan menginstal `mysql2` dan `better-auth`).

5. **Atur Environment Variables:**
   - Tambahkan variabel sesuai `.env.example` di bagian **Environment variables** pada *Setup Node.js App* (atau buat file `.env` di dalam folder `assalam-cpanel`).
   - Pastikan `BETTER_AUTH_URL` sesuai dengan domain cPanel Anda (misal `https://klinikassalaam.com`).
   - Jika memakai MySQL bawaan cPanel, set `TIDB_SSL=false`. Jika memakai TiDB Cloud, set `TIDB_SSL=true`.

6. **Restart & Jalankan:**
   - Klik **Restart** pada *Setup Node.js App*.
   - Buka URL domain Anda di browser.
