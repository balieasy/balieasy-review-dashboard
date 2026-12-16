# Profile Audit dan Performance Insights

## Audit profil

Pilih satu atau semua lokasi, sinkronkan review, lalu buka **Profile Audit → Jalankan audit sekarang**. Klik cabang untuk melihat temuan dan membuka review, galeri, editor postingan, atau Google Maps. Audit hanya membaca profil. Tim tetap perlu mencocokkan pin, papan toko, dan jam operasional dengan kondisi di lapangan.

| Kelompok | Bobot | Kriteria internal |
| --- | ---: | --- |
| Informasi bisnis | 20 | Nama, alamat, deskripsi, telepon |
| Kategori dan layanan | 15 | Kategori utama dan layanan |
| Lokasi dan operasional | 15 | Jam reguler dan kendali profil |
| Foto dan video | 15 | Foto dalam 14 hari dan video dalam 30 hari |
| Review dan reputasi | 15 | Rating minimal 4,5, review dalam 30 hari dan antrean balasan kosong |
| Postingan | 10 | Postingan LIVE dibuat atau diperbarui dalam 14 hari |
| Konversi | 10 | HTTPS serta utm_source, utm_medium dan utm_campaign |

Skor 0–100 menggunakan kriteria internal yang dapat diubah di `app/profile-audit.ts`. Google tidak mengeluarkan skor ini. Cabang dengan data kurang lengkap tetap menampilkan hasil per butir. Review menggunakan hasil sinkronisasi dashboard maksimal tujuh hari sebelumnya. Hanya skor lengkap berusia kurang dari tujuh hari yang masuk rata-rata. Riwayat menampilkan satu skor lengkap terakhir per hari selama 30 hari kalender WITA.

## Performa

Pilih periode 7, 30 atau 90 hari hingga kemarin, 12 bulan kalender penuh, sejak awal tahun lalu hingga kemarin, atau rentang manual hingga 731 hari. Saat dashboard dibuka, satu proses memuat review, performa dan halaman pertama kata pencarian bulan penuh terakhir untuk seluruh cabang. **Sinkronkan semua** memperbarui data tersebut secara manual. Mengganti tanggal, interval, metrik dan lokasi menghitung ulang grafik di browser. Ketersediaan riwayat mengikuti data yang dikembalikan Google.

Klik pemilih lokasi, ketik nama bisnis atau alamat, lalu centang satu per satu atau gunakan **Pilih semua hasil**. Pilihan dari beberapa pencarian dapat digabung sebelum menekan **Terapkan**. Grafik menjumlahkan lokasi pilihan dan tabel merinci tiap cabang. Pilihan grup hanya berlaku di Performance Insights.

Pilih **Harian**, **Mingguan** (Senin–Minggu), **Bulanan**, **Kuartalan** (Q1–Q4), atau **Tahunan**. Mengganti interval menjumlahkan data harian yang sudah dimuat tanpa mengambilnya lagi. Tanda * di sumbu waktu berarti hanya sebagian periode kalender yang dipilih. Sorotan periode tertinggi hanya menggunakan periode kalender penuh dengan data lengkap. Arahkan kursor atau ketuk batang untuk melihat rentang dan nilainya.

Periode pembanding langsung mendahului periode pilihan dan durasinya sama. Dashboard menghitung perubahan persentase hanya bila kedua periode lengkap dan nilai awal lebih dari nol. Cabang dengan kenaikan dan penurunan terbesar dipilih berdasarkan selisih jumlah pada periode lengkap. Tanda * menandai total parsial.

Pilih satu lokasi untuk memuat kata pencarian per bulan penuh. Nilai seperti **< 15** menunjukkan batas yang dilaporkan Google. Dashboard mempertahankan batas tersebut tanpa mengubahnya menjadi jumlah pasti. Permintaan kata pencarian untuk bulan lain atau halaman berikutnya dimuat terpisah saat diminta, lalu digunakan kembali selama sesi. Dashboard menyimpan performa per lokasi secara terenkripsi di D1. Data baru digunakan kembali selama 15 menit. Sinkronisasi memperbarui 180 hari terakhir dan memuat ulang riwayat lama setelah tujuh hari. Cache berusia 30 hari tidak digunakan.

## Pengoperasian

Gunakan koneksi Business Profile milik workspace. Periksa akses ke Business Information, [Verifications](https://developers.google.com/my-business/reference/verifications/rest/v1/locations/getVoiceOfMerchantState), media dan postingan, serta Business Profile Performance untuk [metrik harian](https://developers.google.com/my-business/reference/performance/rest/v1/locations/fetchMultiDailyMetricsTimeSeries) dan [pencarian bulanan](https://developers.google.com/my-business/reference/performance/rest/v1/locations.searchkeywords.impressions.monthly/list). Tidak ada kredensial baru di kode.

Sesudah deploy dengan konfigurasi Cloudflare produksi, cron berjalan setiap Kamis, pukul 09.00–11.55 WITA. Setiap lima menit satu kelompok lokasi diperiksa berdasarkan urutan ID, dengan 36 slot per minggu. Audit menggunakan tabel settings D1 yang sudah ada dan dienkripsi seperti pengaturan dashboard lainnya. Saat dibaca, data audit yang berusia 30 hari atau lebih atau milik lokasi yang sudah dilepas dibersihkan. Penyambungan ulang dan pemutusan akun membersihkan audit workspace.

Jalankan `node tests/reports.mjs` untuk menguji perhitungan, kontrol akses, penyimpanan, dan jadwal dengan Google simulasi dan SQLite di memori. Jalankan `npm run build:cloudflare` dan `npm run check:cloudflare` sebelum rilis.
