# Pembaruan otomatis EMMAUS

Updater Android memeriksa GitHub Releases pada saat aplikasi dibuka (maksimal sekali setiap 6 jam). Jika tersedia versi yang lebih baru, aplikasi menampilkan dialog dan notifikasi. Pengguna tetap harus menyetujui pemasangan Android.

## Syarat agar updater benar-benar aktif

1. **Repo harus dapat dibaca publik oleh aplikasi.** Saat repo `project10dollar-png/emmaus` masih private, aplikasi tidak dapat membaca GitHub Releases secara anonim. Jangan memasukkan Personal Access Token GitHub ke APK. Setelah repo dipublikasikan, endpoint yang dipakai adalah:
   `https://api.github.com/repos/project10dollar-png/emmaus/releases/latest`
2. **Gunakan satu signing keystore permanen.** Semua rilis yang akan saling memperbarui harus ditandatangani dengan keystore dan alias yang sama. Jangan membuat keystore baru untuk setiap build dan jangan pernah memasukkan file keystore ke Git.
3. **Pasang empat GitHub Actions repository secrets** pada Settings → Secrets and variables → Actions:
   - `EMMAUS_KEYSTORE_BASE64`: isi file keystore dalam format Base64 satu baris.
   - `EMMAUS_KEYSTORE_PASSWORD`: password keystore.
   - `EMMAUS_KEY_ALIAS`: alias key.
   - `EMMAUS_KEY_PASSWORD`: password key.
4. **Rilis resmi dibuat dari branch main/master.** Workflow akan membangun APK release bertanda tangan, membuat SHA-256, lalu mengunggah `Emmaus.apk` dan `Emmaus.apk.sha256` ke GitHub Release. Push ke branch database-setup hanya menghasilkan APK debug untuk pengujian.

## Membuat keystore permanen

Jalankan sekali pada komputer pribadi yang aman (jangan di CI):

```bash
keytool -genkeypair -v -keystore emmaus-release.jks -alias emmaus -keyalg RSA -keysize 4096 -validity 10000
base64 -w 0 emmaus-release.jks
```

Simpan file `emmaus-release.jks` dan password-nya sebagai cadangan offline yang aman. Tempel keluaran Base64 sebagai secret `EMMAUS_KEYSTORE_BASE64`; masukkan password dan alias ke tiga secret lainnya. Jangan commit keystore, Base64, atau password ke repository.

## Catatan migrasi instalasi

APK debug yang dibuat oleh GitHub Actions memakai debug signing key milik runner dan **tidak dapat diperbarui langsung** dengan APK release yang ditandatangani keystore permanen. Instalasi pertama dari rilis resmi perlu dilakukan manual setelah rilis bertanda tangan tersedia. Setelah itu, rilis berikutnya dapat dipasang melalui updater selama keystore yang sama dipakai.

Updater mengunduh APK dari GitHub Releases, memeriksa SHA-256 sebelum membuka installer Android, lalu meminta persetujuan pengguna. Android tetap menampilkan konfirmasi pemasangan; aplikasi tidak memasang pembaruan secara diam-diam.
