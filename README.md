# Dashboard Penjualan Laras Satwa

Frontend di GitHub Pages, data lewat API Google Apps Script.

## Setup
1. Apps Script: backup dulu, ganti isi Code.gs dengan `gas/Code.gs`, hapus file Index.
2. Deploy > New deployment > Web app. Execute as: **Me**. Who has access: **Anyone**.
3. Copy URL `/exec`, tempel ke `config.js`.
4. Buat repo di GitHub, upload semua isi folder ini.
5. Settings > Pages > Deploy from a branch > `main` / root.

Setiap ubah Code.gs: Deploy > Manage deployments > edit > New version (URL tetap sama).

## Keamanan
- Ganti password `admin123` sebelum URL dibagikan.
- Jangan simpan password, token, atau data penjualan di repo.
