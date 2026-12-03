# EMMAUS — Jalan Bareng, Cerita Tanpa Nama

Aplikasi Android Kotlin + WebView, minimum Android 8.0 (API 26).

## Status versi awal
Antarmuka, navigasi, pilihan topik, doa offline, timer lokal 45 menit, daftar Romo melalui Google Sheet CSV, dan permohonan doa via WhatsApp tersedia. Chat langsung dengan Romo BELUM terhubung: pesan hanya ditampilkan pada perangkat, tidak dikirim dan tidak disimpan. Timer berjalan di perangkat, bukan server. Aplikasi belum memverifikasi pendamping; hanya paroki yang boleh memasukkan pendamping yang sudah diverifikasi ke Sheet.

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
