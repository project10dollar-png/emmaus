# Administrasi sementara pendamping EMMAUS melalui GitHub

Untuk tahap sementara, file `companions.json` menjadi daftar administrasi internal repositori privat.

## Cara mengelola

1. Buka folder `data/` pada repositori privat EMMAUS.
2. Buka `companions.json`, lalu pilih Edit.
3. Tambahkan atau ubah data pendamping.
4. Gunakan status:
   - `PENDING`: menunggu pemeriksaan admin.
   - `VERIFIED`: identitas telah diperiksa melalui jalur gerejawi resmi.
   - `REJECTED`: pendaftaran ditolak.
5. Isi `updatedAt` dengan tanggal ISO, misalnya `2026-12-03`.
6. Commit perubahan. GitHub Actions akan memeriksa format dan aturan dasar data.

Contoh satu entri:

```json
{
  "id": "companion-001",
  "displayName": "Nama Tampilan",
  "role": "Katekis awam",
  "diocese": "Nama Keuskupan",
  "community": "Nama Paroki/Komunitas",
  "ministry": "Pendampingan iman",
  "verificationStatus": "PENDING",
  "presence": "OFFLINE"
}
```

## Aturan keamanan

- Repositori harus tetap **Private** dan akses kolaborator dibatasi.
- Jangan masukkan kata sandi, token, nomor telepon pribadi, email pribadi, alamat rumah, dokumen identitas, foto dokumen, atau kronologi laporan.
- Simpan hanya data minimum yang diperlukan untuk mengelola profil pendamping.
- Pendamping baru selalu dimulai dengan `PENDING` dan `OFFLINE`.
- Hanya setelah pemeriksaan gerejawi selesai, admin boleh mengubah status menjadi `VERIFIED`.
- Status kehadiran hanya boleh `ONLINE` untuk profil `VERIFIED`; selain itu harus `OFFLINE`.
- Jangan menyimpan laporan dugaan penyalahgunaan atau isi percakapan di GitHub, sekalipun repositori privat.

## Batas tahap GitHub-only

File ini adalah catatan administrasi internal untuk pemilik/admin. APK belum membaca atau menulis repositori privat ini secara langsung. Sinkronisasi langsung ke aplikasi memerlukan perantara tepercaya; jangan pernah menanam GitHub Personal Access Token di APK atau JavaScript aplikasi.
