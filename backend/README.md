# EMMAUS API

Backend ringan untuk pendaftaran pendamping dan laporan perlindungan EMMAUS.

## Arsitektur sederhana
- Satu pintu masuk ADMIN EMMAUS di dalam aplikasi Android.
- Satu akun pemilik dibuat dari environment variables; tidak ada pendaftaran admin publik.
- Setelah login, pemilik melihat dua bagian: verifikasi pendamping dan laporan pengaduan.
- Akun pemilik memiliki akses ke kedua bagian. Kredensial tidak disimpan di APK atau GitHub.
- PostgreSQL dapat menggunakan Neon Free; API dapat diuji pada Render Free. Paket gratis memiliki batas dan bukan jaminan layanan selalu aktif.

## Konfigurasi
1. Buat database PostgreSQL (misalnya Neon) dan salin connection string ke `DATABASE_URL`.
2. Buat kunci enkripsi dengan `openssl rand -base64 32`; masukkan ke `REPORT_ENCRYPTION_KEY`. Simpan cadangan aman.
3. Atur `OWNER_ADMIN_USERNAME` dan `OWNER_ADMIN_PASSWORD` di Environment/Secrets Render. Password minimal 14 karakter.
4. Set `CORS_ORIGINS=null` untuk Android WebView lokal.
5. Isi `apiBaseUrl` di `app/src/main/assets/config.js` setelah API online dan diuji.

Jangan commit file .env, password, connection string, atau kunci enkripsi. Jangan mengirim rahasia melalui chat.

## Alur pendamping
Pendaftar otomatis berstatus PENDING dan OFFLINE. Pemilik membuka ADMIN EMMAUS, memeriksa biodata serta identitas melalui jalur gerejawi resmi, lalu memilih VERIFIKASI atau TOLAK. Hanya akun VERIFIED dapat login dan mengaktifkan ONLINE.

## Laporan pengaduan
Isi laporan dienkripsi AES-256-GCM sebelum disimpan. Akses memerlukan sesi ADMIN. Sistem menghapus laporan yang berumur lebih dari 30 hari saat server mulai dan setiap enam jam selama server aktif. Catatan audit tidak menyimpan isi laporan. Penghapusan otomatis tidak menjamin salinan di luar database (misalnya ekspor atau backup penyedia) ikut terhapus; periksa kebijakan retensi database dan jangan mengekspor isi laporan.

## API utama
- `POST /api/portal/login` — satu login pemilik, menghasilkan sesi untuk kedua panel.
- `POST /api/admin/logout`, `GET /api/admin/me`, `POST /api/admin/password`
- `GET /api/admin/reports`, `PATCH /api/admin/reports/:reference/status`, `GET /api/admin/audit`
- `GET /api/reviewers/companions?status=PENDING`, `PATCH /api/reviewers/companions/:id/status`, `GET /api/reviewers/audit`
- `POST /api/companions/register`, `POST /api/companions/login`, `PATCH /api/companions/me/presence`, `GET /api/companions`

## Batasan paket gratis
Render Free dapat tidur ketika tidak aktif dan memiliki batas layanan. Neon Free memiliki kuota. Gunakan hanya data uji sampai konfigurasi produksi, backup, dan prosedur perlindungan selesai diuji. Jangan janjikan anonimitas absolut karena penyedia jaringan dapat memproses metadata koneksi.
