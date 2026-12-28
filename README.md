# KK SMART HUTANG

Aplikasi pencatatan piutang dan pembayaran untuk **KK PRINTING & STATIONERY**.

## Teknologi
- Frontend: HTML, CSS, JavaScript (vanilla)
- Backend: Google Apps Script Web App
- Database: Google Sheets

## Fitur tahap awal
- Dashboard ringkasan piutang
- Data pelanggan
- Pencatatan hutang dan pembayaran/cicilan
- Perhitungan saldo otomatis dan status transaksi
- Riwayat transaksi dan laporan
- Siap dikembangkan untuk cetak nota dan pengingat WhatsApp

## Struktur Google Sheets
Buat empat sheet dengan nama dan header berikut:

### PELANGGAN
`id_pelanggan | nama | telepon | alamat | tanggal_dibuat`

### HUTANG
`id_hutang | tanggal | id_pelanggan | keterangan | jumlah_awal | jatuh_tempo | status`

### PEMBAYARAN
`id_pembayaran | tanggal | id_hutang | jumlah_bayar | catatan`

### PENGATURAN
`kunci | nilai`

## Menjalankan aplikasi
1. Buat Google Spreadsheet khusus aplikasi.
2. Buka **Extensions → Apps Script**.
3. Salin isi `gas/Code.gs` ke proyek Apps Script.
4. Atur `SPREADSHEET_ID` pada konfigurasi.
5. Jalankan fungsi `setupDatabase` satu kali untuk membuat header sheet.
6. Deploy sebagai **Web app** dan salin URL deployment.
7. Buka `index.html` melalui hosting statis, lalu isi URL Apps Script pada Pengaturan koneksi.

> Jangan menyimpan data pelanggan, ID spreadsheet, token, atau kredensial di repositori publik. Batasi akses Google Spreadsheet dan deployment Apps Script. Untuk penggunaan nyata, aktifkan autentikasi admin dan batasi akses deployment sesuai kebutuhan.

## Status transaksi
- BELUM BAYAR: belum ada pembayaran dan belum melewati jatuh tempo.
- CICILAN: sudah dibayar sebagian.
- LUNAS: seluruh saldo telah dibayar.
- JATUH TEMPO: masih ada saldo dan tanggal jatuh tempo telah lewat.

Status dihitung dari tanggal dan saldo saat data dibaca; saldo tidak boleh negatif.
