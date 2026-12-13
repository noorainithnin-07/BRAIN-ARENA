# Panduan Pemasangan

## Sudah siap (tiada tindakan)
- Projek Supabase "Brain Arena" (Singapore, Free) dicipta.
- Pangkalan data dipasang dan diuji.
- Alamat dan publishable key sudah diisi dalam `docs/config.js`.

## Langkah 1: cipta akaun hos (anda)
1. Buka https://supabase.com/dashboard/project/xgfpubacevzhgfbndmtc dalam Chrome.
2. Menu kiri: **Authentication** → **Users** → **Add user** → **Create new user**.
3. Isi e-mel dan kata laluan anda (simpan di tempat selamat), tandakan **Auto Confirm User**, tekan **Create user**.
4. Beritahu Claude "Akaun hos siap". Claude akan menjadikannya hos. Jangan hantar kata laluan.

## Langkah 2: tutup pendaftaran awam (anda)
**Authentication** → **Sign In / Providers** → matikan **Allow new users to sign up** → **Save**.

## Langkah 3: semakan sistem (anda, selepas hos didaftarkan)
1. Nyahzip `brain-arena.zip` (klik dua kali).
2. Buka folder `brain-arena` → `docs` → klik dua kali `check.html` (buka dengan Chrome).
3. Masukkan e-mel dan kata laluan hos → **Jalankan semakan**.
4. Salin laporan dalam kotak dan hantar kepada Claude.
Jangkaan: semua baris bermula dengan LULUS.

## Langkah 4: GitHub Pages (kemudian, satu langkah demi satu)
Claude akan membimbing anda. Repositori Pages percuma adalah awam; kod rasmi dan kata laluan tiada dalam fail.

## Ingatan
- Projek percuma boleh dijeda jika kurang digunakan selama seminggu. Semak beberapa hari sebelum acara.
- Jangan masukkan kad kredit atau aktifkan pelan berbayar.
- Jangan salin secret / service_role key ke mana-mana fail.

## Ujian peranti sebenar (selepas laman web siap)
| # | Ujian | Jangkaan |
|---|---|---|
| 1 | iPhone dan Android imbas QR | Kedua-duanya muncul di Host |
| 2 | Team ID sama pada telefon kedua | Ditolak |
| 3 | Start Mission | Kiraan sama pada semua skrin |
| 4 | Kod salah, kemudian kod demo (Set A = 123) | Merah dan bip; kemudian peti terbuka |
| 5 | Refresh telefon dan host | Keputusan kekal |
| 6 | Matikan Wi-Fi telefon, hidupkan semula | Menyambung semula |
| 7 | Remove dan New phone | Telefon lama kembali ke borang daftar |
| 8 | Export CSV, buka dalam Excel | Data betul |
| 9 | Projector dengan video MP4 dan muzik MP3 sebenar | Dimainkan |
