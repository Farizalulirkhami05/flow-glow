# Flow Glow (n8n + 9Router)

Ekstensi Chrome yang menambahkan animasi glow mengalir pada garis workflow **n8n** dan diagram **9Router**, sehingga arah dan urutan alur lebih mudah diikuti.

> Animasi ini hanya efek visual. Ia tidak menunjukkan status eksekusi yang sebenarnya, termasuk tanda centang pada node.

## Tampilan

### n8n
![Animasi pada workflow n8n](docs/demo-n8n.png)

### 9Router
![Animasi pada diagram 9Router](docs/demo-9router.png)

## Versi

| Folder | Versi | Untuk |
|---|---|---|
| [`n8n`](n8n) | 2.10.0 | n8n saja |
| [`n8n-9router`](n8n-9router) | 2.14.0 | n8n dan 9Router |

Pasang **salah satu saja** agar animasi tidak dobel. Penjelasan menu di bawah mengacu pada versi 2.14.0.

## Pemasangan

1. Di halaman repo, klik **Code → Download ZIP**, lalu ekstrak.
2. **Sesuaikan domain.** Buka `manifest.json` di folder versi yang dipilih, lalu ganti isi `matches` dengan alamat Anda:
   ```json
   "matches": [
     "https://n8n.domain-anda.com/*",
     "https://9router.domain-anda.com/*"
   ]
   ```
   Pada versi 2.14.0, alamat 9Router harus diawali `9router.` agar dikenali. Alamat n8n lokal dapat ditulis `http://localhost/*`.
3. Buka `chrome://extensions`.
4. Aktifkan **Developer mode** di kanan atas.
5. Klik **Load unpacked**, lalu pilih folder `n8n-9router` atau `n8n` (yang berisi `manifest.json`).
6. Refresh halaman n8n atau 9Router.
7. Klik ikon puzzle di Chrome, lalu pin **Flow Glow**.

Jangan hapus atau pindahkan folder tersebut setelah dipasang. Setelah mengubah file, klik tombol **Reload** pada kartu ekstensi, lalu refresh halaman.

## Menu

Klik ikon ekstensi untuk membuka popup. Saklar di kanan atas menyalakan atau mematikan animasi. Tab **n8n** dan **9Router** memiliki pengaturan masing-masing.

<details>
<summary><b>Tampilan menu n8n</b> (klik untuk membuka)</summary>
<br>

<table>
<tr><th>Mode dan warna</th><th>RGB dan sub-node</th><th>Efek dan glow</th></tr>
<tr><td valign="top"><img src="docs/popup-n8n-mode.png" width="240" alt="Mode dan warna"></td><td valign="top"><img src="docs/popup-n8n-warna.png" width="240" alt="RGB dan sub-node"></td><td valign="top"><img src="docs/popup-n8n-efek.png" width="240" alt="Efek dan glow"></td></tr>
</table>

</details>

<details>
<summary><b>Tampilan menu 9Router</b> (klik untuk membuka)</summary>
<br>

<table>
<tr><th>Mode dan warna</th><th>Efek dan glow</th></tr>
<tr><td valign="top"><img src="docs/popup-9router-mode.png" width="240" alt="Mode dan warna"></td><td valign="top"><img src="docs/popup-9router-efek.png" width="240" alt="Efek dan glow"></td></tr>
</table>

</details>

### Mode

| Mode | Fungsi |
|---|---|
| Alur Workflow | Menyala bergiliran sesuai urutan node |
| Serentak | Semua garis mengalir bersamaan |
| Titik Berjalan | Titik-titik glow bergerak di sepanjang garis |
| Titik + Alur Workflow | Titik berjalan dan garis menyala bergiliran |
| Animasi Mati | Tampilan asli tanpa efek |

### Warna

| Pengaturan | Fungsi |
|---|---|
| Preset warna | 8 warna siap pakai |
| Rona, Terang, Kode hex | Membuat warna sendiri |
| Simpan ke palet | Menyimpan hingga 8 warna. Klik kanan untuk menghapus |
| RGB bergantian | RGB Klasik, Cyberpunk, atau Lava Sunset. Klik lagi untuk mematikan |

### Khusus n8n

| Pengaturan | Fungsi |
|---|---|
| Naik / Turun / Bolak-balik | Arah aliran antara AI Agent dan sub-node |
| Centang node yang dilewati | Menampilkan tanda centang pada node |
| Panah menyala | Memberi glow pada panah |
| Glow border saat node dilewati | Memberi glow pada tepi node |
| Warna centang ikut glow | Jika dimatikan, warna centang bisa dipilih sendiri |

### Khusus 9Router

| Pengaturan | Fungsi |
|---|---|
| Semua Agent | Semua garis menyala, arah tiap garis acak |
| Agent Acak | 1–3 agent menyala bergantian, arah acak |
| Agent Acak + Titik Glow | Titik glow di semua garis, agent acak menyala |
| Ikuti Mode | Memakai pilihan pada bagian Mode |
| Kedut halus pada node | Efek denyut pada node |

### Glow

| Pengaturan | Fungsi |
|---|---|
| Mengalir tanpa henti | Aliran berjalan terus tanpa menunggu giliran |
| Intensitas | Kekuatan cahaya (0–250%) |
| Garis utama (n8n) | Jika dimatikan, hanya garis sub-node yang dianimasikan |
| Balik arah | Membalik arah aliran |
| Kecepatan | Mengatur cepat lambatnya animasi |

## Pemecahan masalah

| Masalah | Solusi |
|---|---|
| Animasi tidak muncul | Cek domain di `manifest.json`, reload ekstensi, lalu refresh halaman |
| Animasi dobel | Nonaktifkan salah satu versi |
| `Manifest file is missing` | Pilih folder yang langsung berisi `manifest.json` |

## Privasi

Ekstensi menyimpan pengaturan secara lokal di browser. Izin yang dipakai hanya `storage` dan `activeTab`.

## Lisensi

[MIT](LICENSE)
