# Laporan Ujian (13 Dis 2026)

## 1. Pangkalan data Supabase sebenar (melalui SQL, peranan disimulasikan) — 95/95 lulus
Ujian dijalankan dalam satu transaksi yang dibatalkan; tiada data ujian tertinggal.
- RLS aktif pada 7 jadual, tiada polisi membuka baris; anon tiada akses skema.
- Anon tidak boleh panggil 14 fungsi hos, baca 7 jadual atau tulis keputusan.
- Pengguna log masuk yang bukan hos ditolak pada 14 fungsi hos.
- Pendaftaran, pendua, pusingan penuh, Team ID/Set tidak sah.
- Remove Team, New phone (keputusan dan cubaan dikekalkan).
- Masa: Start kedua tidak menetapkan semula; tempoh tepat; tarikh akhir dikuatkuasakan.
- Jawapan: kod salah, tunggu, sifar di depan, sekali sahaja, token palsu.
- 5 pusingan, 50 pasukan, 45 mata; kunci tetapan rasmi.
- Pusingan Voided dan rekod arkib tiada mata dan tiada masa ranking.
- Reset event ujian tidak mengubah data pertandingan.
- 28/28 fungsi yang dipasang sama tepat dengan `supabase/setup.sql`.
- Penasihat keselamatan Supabase: 7 INFO (RLS tanpa polisi, disengajakan) dan amaran fungsi SECURITY DEFINER boleh dipanggil (reka bentuk; akses diuji di atas).

## 2. Pelayar (mod demo, Chromium tanpa paparan) — lulus
Aliran penuh Host/Projector/Player, termasuk pembaikan Remove Team; video WebM dan MP3 sintetik; 8 ujian peraturan demo; halaman semakan sistem.

## 3. BELUM diuji
- Aplikasi bercakap dengan Supabase melalui internet (API, log masuk hos, Realtime).
- Permintaan serentak sebenar dan 30 sambungan (guna `docs/check.html`).
- iPhone Safari, Android Chrome, QR sebenar, projector sebenar, MP4 H.264.
- Gangguan rangkaian; GitHub Pages.
