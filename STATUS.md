# BRAIN ARENA — Status Projek (13 Dis 2026)

**Fasa 2 — Integrasi backend.** Pangkalan data dipasang dan diuji. Menunggu akaun hos.

## Keputusan pemilik
- Reka bentuk visual belum diluluskan; penambahbaikan ditangguhkan.
- Pemasangan pangkalan data tanpa pemadaman (diluluskan 13 Dis).
- Jangan ulang ujian pangkalan data tempatan yang disekat.

## Status
| Bahagian | Dilaksanakan | Diuji | Dideploy |
|---|---|---|---|
| Pangkalan data, keselamatan, peraturan | Ya | Ya, 95 semakan SQL pada Supabase sebenar | Ya (projek xgfpubacevzhgfbndmtc) |
| Sambungan app ke Supabase, Realtime, log masuk | Ya | Belum | Tidak |
| Halaman semakan sistem (check.html) | Ya | Mod demo sahaja | Tidak |
| Host, Projector, Player | Ya | Mod demo dalam pelayar | Tidak |
| GitHub Pages | Fail sedia | Belum | Tidak |

## Seterusnya
1. Pemilik: cipta akaun hos (Auth > Users). Claude: daftarkan sebagai hos.
2. Pemilik: matikan "Allow new users to sign up".
3. Pemilik: jalankan docs/check.html dan hantar laporan.
4. GitHub Pages, ujian peranti sebenar, rintis.

## Menunggu kelulusan (boleh diubah dalam Settings)
- Tunggu 5 s selepas kod salah; 30 s selepas 5 cubaan; tiada had cubaan.
- Masa ranking pasukan gagal: kosong.
- Team ID sekali sahaja dalam event rasmi; tiada pendaftaran selepas Start.

## Isu diketahui
- 10 pasukan perlukan dua salinan Set A–E; set sama berkongsi kod.
- Selepas "New phone", sesiapa yang tahu kod misi, Team ID dan Set boleh mengambil tempat itu sehingga pasukan menyertai semula.
- Hanya pusingan semasa boleh dibatalkan daripada panel.
- CSV memaparkan pusingan Voided sebagai rekod audit (0 mata, tiada masa ranking).

Butiran ujian: panduan/LAPORAN-UJIAN.md dalam ZIP.
