# EMMAUS — Jalan Bareng, Cerita Tanpa Nama

Aplikasi Android Kotlin + WebView, minimum Android 8.0 (API 26).

## Status versi awal
Antarmuka, navigasi, pilihan topik, doa offline, timer lokal 45 menit, daftar pendamping melalui Google Sheet CSV, dan permohonan doa via WhatsApp tersedia. Chat langsung dengan Romo BELUM terhubung: pesan hanya ditampilkan pada perangkat, tidak dikirim dan tidak disimpan. Timer berjalan di perangkat, bukan server. Aplikasi belum memverifikasi pendamping; hanya paroki yang boleh memasukkan pendamping yang sudah diverifikasi ke Sheet.

## Konfigurasi
Edit app/src/main/assets/config.js saja: namaParoki, nomorWA (format internasional tanpa +), linkSheetRomo, dan durasiSesiMenit.

## Contoh Google Sheet
Buat tab Romo Online. Baris header: Nama Panggilan | Status | Topik yang dilayani | Jam Online
Contoh:
| Nama Panggilan | Status | Topik yang dilayani | Jam Online |
|---|---|---|---|
| Romo Yosef | ONLINE | Duka, Iman Goyah | 19.00 - 21.00 |
| Romo Paulus | OFFLINE | Relasi, Keluarga | Besok 08.00 |

Publikasikan tab sebagai CSV melalui File → Share → Publish to web, lalu masukkan URL spreadsheet ke config.js. Sheet harus dapat dibaca publik (Viewer). Jangan masukkan data pribadi.

## Cara Build Jadi APK di Android Studio dalam 7 Langkah
1. Instal Android Studio versi stabil. Instal Android SDK Platform 35 dan JDK 17 saat diminta.
2. Unduh ZIP repository GitHub project10dollar-png/emmaus atau pilih Get from VCS di Android Studio.
3. Jika memakai Get from VCS, tempel https://github.com/project10dollar-png/emmaus, pilih folder tujuan, lalu Clone.
4. Tunggu Gradle Sync. Jika diminta memasang SDK atau komponen, pilih Install. Pastikan Gradle memakai JDK 17.
5. Buka app/src/main/assets/config.js dan ganti nama paroki, nomor WhatsApp, serta link Google Sheet CSV.
6. Pilih menu Build → Build Bundle(s) / APK(s) → Build APK(s), lalu tunggu selesai.
7. Klik locate pada notifikasi build. APK debug ada di app/build/outputs/apk/debug/app-debug.apk. Salin dan beri nama Emmaus-v1.0.apk.

## Privasi dan batas pastoral
EMMAUS bukan pengganti Sakramen Tobat/Pengakuan Dosa. Untuk pengakuan dosa, umat harus datang langsung kepada Romo di gereja. Jangan gunakan prototipe ini untuk keadaan darurat. Sebelum rilis publik, implementasikan backend percakapan yang diaudit, enkripsi transport, otorisasi pendamping paroki, kebijakan tanpa penyimpanan isi chat, penghapusan sesi yang dapat diverifikasi, serta prosedur pastoral. Jangan mengiklankan chat langsung sebelum backend dan verifikasi aktif.

## Struktur
MainActivity Kotlin, index.html, style.css, app.js, config.js, AndroidManifest.xml, settings.gradle, build.gradle, app/build.gradle.


## Pendaftaran dan verifikasi pastor
Halaman awal memiliki pintu masuk khusus pastor. Formulir mencakup nama gerejawi, nama tampilan, foto profil, keuskupan, paroki/tempat pelayanan, tanggal tahbisan, uskup penahbis (opsional), bidang pelayanan, kontak resmi untuk verifikasi, dan dokumen pendukung opsional. Foto dapat dipratinjau di perangkat.

**Aturan status:** akun yang belum diverifikasi tidak boleh muncul di daftar umat. Titik hijau hanya untuk pastor yang sudah diverifikasi dan sedang online/tersedia; offline menggunakan titik abu-abu. Status verifikasi berbeda dari status online.

**Batas prototipe:** formulir ini belum mengirim data atau berkas ke server. Verifikasi sebenarnya memerlukan petugas keuskupan/paroki, penyimpanan privat, kontrol akses, dan proses persetujuan. Jangan meletakkan dokumen atau kontak privat dalam Google Sheet publik.


## Pelaporan dugaan penyalahgunaan
Halaman percakapan menyediakan tombol Laporkan Percakapan. Formulir meminta nama pastor, tanggal/waktu kejadian, tema percakapan, dan kronologi ringkas dugaan perilaku abuse/mencurigakan. Laporan bersifat sensitif dan tidak boleh dimasukkan ke Google Sheet publik atau ditampilkan kepada pastor yang dilaporkan. Saat ini formulir hanya melakukan validasi lokal; belum ada kanal pengiriman, penyimpanan aman, atau tim penerima laporan. Jangan mengklaim laporan terkirim.

Daftar pendamping menampilkan semua pastor berstatus `VERIFIED`: titik hijau untuk `ONLINE`, titik merah untuk `OFFLINE`. Hanya pastor online yang dapat dipilih untuk memulai sesi.


## Backend pelaporan terpisah

Folder `backend/` berisi API Node.js dan skema PostgreSQL khusus laporan perlindungan. Backend ini terpisah dari aplikasi Android dan tidak memakai Google Sheet publik.

### Fitur yang diterapkan dalam kode
- `POST /api/reports`: menerima laporan anonim tanpa meminta nama, email, atau nomor telepon.
- Enkripsi isi laporan dengan AES-256-GCM sebelum disimpan; referensi dan status dipisahkan dari isi terenkripsi.
- Login admin dengan tiga akun yang di-bootstrap dari secret server, hash password Argon2id, token sesi acak yang hash-nya disimpan di database, dan masa berlaku 8 jam.
- Endpoint dashboard untuk membaca laporan, mengubah status, dan melihat audit log.
- Pembatasan percobaan login dan pengiriman laporan, validasi input, batas ukuran request, CORS, Helmet, dan respons tanpa cache.
- Tidak ada endpoint pendaftaran admin publik dan tidak ada endpoint bagi pastor untuk membaca laporan.

### Konfigurasi rahasia server
Atur variabel berikut di hosting, jangan commit nilainya ke Git:
- `DATABASE_URL`: gunakan URL koneksi internal PostgreSQL pada region yang sama.
- `REPORT_ENCRYPTION_KEY`: base64 dari 32 byte acak kriptografis. Simpan cadangan kunci dengan aman. **Jangan mengganti atau kehilangan kunci ini**, karena laporan lama tidak dapat didekripsi tanpanya.
- `ADMIN1_USERNAME` / `ADMIN1_PASSWORD`, `ADMIN2_USERNAME` / `ADMIN2_PASSWORD`, `ADMIN3_USERNAME` / `ADMIN3_PASSWORD`. Setiap password minimal 14 karakter, unik, dan tidak digunakan di layanan lain.
- `CORS_ORIGINS=null` untuk aplikasi Android WebView lokal. Tambahkan origin HTTPS lain hanya jika memang digunakan.

Contoh membuat kunci enkripsi: `openssl rand -base64 32`. Jangan mengirimkan kunci atau password kepada siapa pun melalui chat.

### Deploy
Blueprint Render berada di `backend/render.yaml`. Blueprint mengatur satu web service Node dan satu PostgreSQL privat di Frankfurt. Paket yang tercantum adalah paket berbayar agar penyimpanan laporan tidak bergantung pada database gratis sementara. **Belum ada layanan atau database yang dibuat dari file ini.** Deploy harus dilakukan setelah meninjau biaya, membuat tiga kredensial admin secara aman, dan mengatur kunci enkripsi. Setelah backend live dan diuji, isi `apiBaseUrl` di `app/src/main/assets/config.js` dengan URL HTTPS layanan tersebut.

### Batas dan pengamanan operasional
Ini adalah implementasi awal yang perlu diuji sebelum dipakai menerima laporan nyata. Sebelum penggunaan publik, tetapkan petugas perlindungan independen, prosedur eskalasi dan respons, kebijakan retensi/penghapusan, prosedur pemulihan database dan cadangan kunci, serta uji keamanan. Admin tidak boleh membagikan isi laporan di luar tim berwenang. Jangan menjanjikan anonimitas absolut: hosting dan jaringan dapat memproses metadata koneksi. Hindari memasukkan identitas pelapor ke dalam kronologi bila tidak diperlukan.


## Dua jalur EMMAUS: didengarkan atau mendampingi
Halaman awal kini menawarkan dua pilihan:
- **Saya ingin didengarkan**: umat melanjutkan ke pilihan topik dan daftar pendamping.
- **Saya ingin mendengarkan & mendampingi**: calon pendamping memilih salah satu kategori: **Katekis awam**, **Frater / Suster**, atau **Imam**.

Formulir pendaftaran bersama meminta kategori, nama gerejawi, nama tampilan, foto profil, keuskupan, paroki/komunitas/tarekat, tanggal tahbisan/kaul jika berlaku, uskup/pembina (jika diketahui), bidang pelayanan, kontak resmi untuk verifikasi, dan dokumen pendukung opsional. Kategori dan informasi pelayanan ditampilkan pada kartu pendamping.

### Verifikasi dan kehadiran
- Setiap profil memiliki status verifikasi yang terpisah dari status kehadiran. Hanya `VERIFIED` yang muncul untuk umat; status `PENDING` atau belum terverifikasi tidak ditampilkan.
- Pendamping terverifikasi dapat tercantum `ONLINE` (titik hijau) atau `OFFLINE` (titik merah). Hanya yang online dapat dipilih.
- Template CSV direktori kini memiliki kolom `Jenis Pendamping` untuk Katekis awam, Frater / Suster, atau Imam.
- **Batas tahap ini:** pendaftaran belum tersambung ke backend dan tidak mengirim foto/dokumen. Toggle Online/Offline pada layar pendaftaran adalah pratinjau lokal, belum mengubah status publik. Untuk mengaktifkan pendaftaran, verifikasi, login pendamping, dan pengaturan kehadiran yang benar-benar tersimpan, perlu API akun pendamping tersendiri dengan proses verifikasi gerejawi. Status di direktori masih dikelola melalui CSV.
