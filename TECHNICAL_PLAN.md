# TECHNICAL SPECIFICATION & IMPLEMENTATION PLAN
## Proyek: Local Remove.bg Engine (Intel NPU Accelerated)
**Single Source of Truth (SSOT)** — Dokumen Arsitektur, Desain Sistem, dan Rencana Kerja

---

## 1. Executive Summary & Hardware Target

Aplikasi ini adalah alternatif lokal, privat, dan offline untuk layanan remove.bg, yang dirancang khusus untuk memanfaatkan akselerator **Intel NPU (Intel AI Boost / Meteor Lake NPU 3720)** pada laptop **Intel Core Ultra 7 155H**. Seluruh proses segmentasi gambar berjalan 100% lokal di perangkat tanpa dependensi cloud API, tanpa batas kuota, dan hemat daya baterai.

### 1.1 Spesifikasi Hardware Host & Lingkungan
| Komponen | Spesifikasi / Konfigurasi | Peran dalam Sistem |
| :--- | :--- | :--- |
| **Processor** | Intel Core Ultra 7 155H (16 Core / 22 Threads) | Image Pre/Post-processing, server API runtime |
| **NPU** | Intel(R) AI Boost (Driver: `ComputeAccelerator`) | Primary Inference Engine (Matrix multiplication, FP16) |
| **iGPU** | Intel Arc Graphics (128 EU Xe-LPG) | Secondary Fallback Inference Device (OpenVINO GPU) |
| **Host OS** | Windows 11 64-bit | Platform OS host |
| **Python** | Python 3.13.x (64-bit) | Backend Core & Inference Pipeline |
| **Node.js** | Node.js v24.x & Vite / React | Modern Web Application Frontend |
| **Inference Runtime** | Intel OpenVINO Toolkit (v2026.4+) | Model Compiler, Model Caching, NPU Execution Plugin |

---

## 2. Arsitektur AI Inference & NPU Pipeline

### 2.1 Model AI Pemotong Latar Belakang
Model yang dipilih adalah arsitektur *Dichotomous Image Segmentation* / *High-Resolution Background Removal*:
1. **Model Utama (Kualitas Maksimal): BRIA RMBG-1.4 / BiRefNet**
   - Resolusi Input: `[1, 3, 1024, 1024]` (Static Tensor Shape untuk NPU)
   - Presisi: `FP16` (Dioptimalkan untuk INT8/FP16 NPU vector engine)
   - Karakteristik: Sangat presisi pada helai rambut (*fine details*), batas semi-transparan, perhiasan, dan pakaian kompleks.
2. **Model Alternatif / Cepat: IS-Net / U2Net-Lite**
   - Resolusi Input: `[1, 3, 512, 512]`
   - Karakteristik: Latensi sangat rendah (<100ms pada NPU), cocok untuk preview instan atau batch processing gambar dalam jumlah besar.

### 2.2 Alur Kompilasi & Eksekusi NPU (OpenVINO Engine)
```
[Input Image (Resolusi Asli)]
           │
           ▼
[Letterbox Preprocessing] ──> Resize aspect-ratio preserved ke 1024x1024 + Normalisasi RGB [0..1]
           │
           ▼
[OpenVINO Core (Device: NPU)]
     ├── Cek Disk Model Cache (.blob / .cl_cache) -> Warm boot <100ms
     └── Fallback Chain: NPU (Intel AI Boost) ──(jika gagal)──> GPU (Intel Arc) ──> CPU
           │
           ▼
[Inference Output (Raw Mask: 1x1x1024x1024 Sigmoid Tensor)]
           │
           ▼
[Postprocessing & Alpha Matting]
     ├── Unpadding (kembalikan ke koordinat dan aspect ratio asli)
     ├── Bilateral / Guided Filter / Alpha Feathering (menghilangkan color bleeding / fringing)
     └── Composite Engine (Transparan, Ganti Warna, Ganti Background, atau Blur Bokeh)
           │
           ▼
[Output PNG/WebP RGBA (Resolusi Asli)]
```

### 2.3 Mitigasi Kendala NPU (Risiko & Solusi Teknis)
1. **Dynamic Tensor Shape Tidak Didukung Penuh di NPU**:
   - *Masalah*: NPU Intel membutuhkan dimensi tensor statis saat kompilasi model grafik.
   - *Solusi*: Input selalu di-letterbox ke matriks statis `1x3x1024x1024` dengan padding simetris. Matriks invers padding diaplikasikan saat post-processing untuk mengembalikan koordinat piksel asli 1:1 tanpa distorsi aspek rasio.
2. **First-Inference Latency (Kompilasi Model Lambat pada Cold Start)**:
   - *Masalah*: Kompilasi model ONNX ke format native NPU blob memakan waktu 5-15 detik saat pertama kali dijalankan.
   - *Solusi*: Aktifkan `ov::cache_dir` pada OpenVINO Core. Model dikompilasi sekali ke disk cache lokal (`./model_cache`). Startup berikutnya instan (<100ms).
3. **Color Fringing / Halo di Sekitar Tepi Subjek**:
   - *Masalah*: Background putih atau kontras tinggi sering meninggalkan artefak warna tepi 1-2 piksel.
   - *Solusi*: Post-processing pipeline menyertakan modul *Alpha Decontaminate / Feathering* menggunakan NumPy dan OpenCV.

---

## 3. Desain Arsitektur Sistem

Sistem dibagi menjadi 2 layer modular dengan decoupling total:

```
┌────────────────────────────────────────────────────────┐
│  FRONTEND: Vite + React + TailwindCSS (Port 5173)      │
│  - Interactive Before/After Comparison Slider          │
│  - Drag & Drop, Clipboard Paste (Ctrl+V)               │
│  - Background Editor (Color, Blur, Custom Image)       │
│  - Batch Processing Manager with Universal Sort & Page │
│  - Hardware Monitor Badge (NPU Active / Latency ms)   │
└───────────────────────────┬────────────────────────────┘
                            │ REST API / WebSocket
┌───────────────────────────▼────────────────────────────┐
│  BACKEND: Python 3.13 FastAPI Service (Port 7860)      │
│  - Model Management & OpenVINO NPU Pipeline            │
│  - Pre/Post Processing Engine (Pillow, OpenCV, NumPy)  │
│  - Batch Task Queue & SQLite Job History Store         │
│  - Hardware Diagnostics API (Intel AI Boost Telemetry) │
└────────────────────────────────────────────────────────┘
```

### 3.1 Spesifikasi REST API Backend

#### 1. `POST /api/v1/remove-bg`
Memproses single image dengan opsi output komposit.
- **Request (Multipart Form Data):**
  - `file`: File gambar (JPEG, PNG, WEBP, BMP, HEIC).
  - `model_name`: `rmbg-1.4` (default) | `isnet` | `u2net`.
  - `device`: `AUTO` (default NPU) | `NPU` | `GPU` | `CPU`.
  - `bg_mode`: `transparent` (default) | `color` | `image` | `blur`.
  - `bg_color`: Hex code (contoh: `#FFFFFF`) jika `bg_mode=color`.
  - `bg_image`: File gambar latar belakang jika `bg_mode=image`.
  - `blur_radius`: Integer (0-50) jika `bg_mode=blur`.
  - `refine_edges`: Boolean (default: `true`).
  - `format`: `png` (default) | `webp`.
- **Response Headers:**
  - `X-Inference-Device`: `NPU` | `GPU` | `CPU`.
  - `X-Inference-Time-Ms`: Waktu inferensi model (ms).
  - `X-Total-Process-Time-Ms`: Total waktu termasuk pre/post processing.
- **Response Body:** Binary image stream (`image/png` atau `image/webp`).

#### 2. `POST /api/v1/remove-bg/batch`
Memproses beberapa gambar sekaligus secara asinkron dengan worker queue.
- **Request (Multipart Form Data):**
  - `files[]`: Array gambar.
  - Opsi styling seragam (color/transparent).
- **Response (JSON):**
  - `job_id`: UUID tugas batch.
  - `total_files`: Jumlah gambar dalam antrean.
  - `status`: `processing`.

#### 3. `GET /api/v1/batch/{job_id}/status`
Polling status pengerjaan batch dan progress per gambar.
- **Response (JSON):**
  - `job_id`, `completed_count`, `total_files`, `status`, `items[]` (thumbnail URL, result URL, execution ms).

#### 4. `GET /api/v1/system/hardware`
Mengambil status real-time akselerator hardware.
- **Response (JSON):**
  - `npu_available`: Boolean (Intel AI Boost terdeteksi).
  - `npu_device_name`: String (e.g. `Intel(R) AI Boost / NPU 3720`).
  - `gpu_device_name`: String (e.g. `Intel(R) Arc(TM) Graphics`).
  - `available_devices`: `["NPU", "GPU", "CPU"]`.
  - `active_device`: `NPU`.
  - `model_loaded`: `rmbg-1.4`.

---

## 4. Skema Database & Penyimpanan Lokal (SQLite)

Untuk menyimpan riwayat pemrosesan lokal, metadata batch, dan audit trail, digunakan SQLite lokal (`./data/app_history.db`).

### 4.1 Entitas & DDL Skema

```sql
-- Tabel Riwayat Pemrosesan Gambar (History)
CREATE TABLE IF NOT EXISTS processing_history (
    id TEXT PRIMARY KEY,                       -- UUID v4
    original_filename TEXT NOT NULL,           -- Nama file asli
    original_filesize_bytes INTEGER NOT NULL,  -- Ukuran asli
    image_width INTEGER NOT NULL,              -- Lebar piksel
    image_height INTEGER NOT NULL,             -- Tinggi piksel
    model_used TEXT NOT NULL,                  -- e.g. 'rmbg-1.4'
    device_used TEXT NOT NULL,                 -- e.g. 'NPU', 'GPU', 'CPU'
    inference_time_ms REAL NOT NULL,           -- Waktu inferensi model murni
    total_time_ms REAL NOT NULL,               -- Total waktu pemrosesan
    bg_mode TEXT NOT NULL DEFAULT 'transparent',
    output_filepath TEXT NOT NULL,             -- Path file output di storage lokal
    thumbnail_filepath TEXT NOT NULL,          -- Path thumbnail preview
    created_at TEXT NOT NULL                   -- ISO 8601 UTC server timestamp
);

-- Index untuk sorting dan query paginasi
CREATE INDEX IF NOT EXISTS idx_history_created_at ON processing_history(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_history_device ON processing_history(device_used);
```

---

## 5. UI/UX Design System & Fitur Aplikasi

Sesuai panduan arsitektur pada [CLAUDE.md](file:///d:/MyProject/local-remove-bg/CLAUDE.md):
- **Skema Warna**:
  - Background Light: `#F8FAFC`, Background Dark: `#0F172A`
  - Accent / Primary Action: `#3B82F6` (Electric Blue)
  - Card & Container Dark: `#1E293B`
- **Tipografi**: Inter (Sans-serif).
- **Tema**: Dual-mode (Light Mode & Dark Mode) via Tailwind `dark:` classes dan persistensi tema.
- **Lokalisasi**:
  - Format waktu dan tanggal: Bahasa Indonesia (`id-ID`) via `Intl.DateTimeFormat` (contoh: `16 September 2026, 22.30 WIB`).
  - Format angka & ukuran: Standar Indonesia (`id-ID`).

### 5.1 Fitur Utama Antarmuka
1. **Hero Workspace Dropzone**:
   - Area drag & drop luas dengan animasi subtle glow saat file di-hover.
   - Dukungan Clipboard Paste (`Ctrl+V`) langsung dari tangkapan layar browser/desktop.
2. **Interactive Comparison Viewport**:
   - Slider Before/After interaktif dengan drag handle presisi tinggi.
   - Checkerboard background transparan beresolusi tinggi dengan zoom/pan.
3. **Background Replacement Studio**:
   - Tab *Transparent* (PNG/WebP).
   - Tab *Color Palette* (Preset warna formal pas foto: Merah KTP, Biru Paspor, Putih, Hitam, Custom Color Picker).
   - Tab *Custom Image* (Unggah latar belakang gedung, studio, pemandangan).
   - Tab *Bokeh Blur* (Slider intensitas blur latar belakang asli untuk efek portrait DSLR).
4. **Batch Processing & Data Table**:
   - Drag & drop hingga puluhan foto sekaligus.
   - **Tabel Paginasi Wajib**: Dropdown pemilih baris dibatasi строго ke **1-20 baris** dan **1-50 baris** sesuai aturan [CLAUDE.md](file:///d:/MyProject/local-remove-bg/CLAUDE.md). State halaman dan batas baris tersinkronisasi dengan URL query parameter (`?page=1&limit=20`).
   - **Universal Table Sort**: Header kolom (Nama File, Resolusi, Device, Waktu Eksekusi, Tanggal) mendukung klik-untuk-urut dengan indikator panah (`▲`/`▼`) dan default terurut *descending* berdasarkan `created_at`.
   - Tombol *Download All as ZIP*.
5. **NPU Hardware Telemetry Pill**:
   - Status badge di pojok navbar atas: `⚡ NPU Active: Intel AI Boost (168ms)` berwarna hijau aksen untuk memvalidasi penggunaan hardware NPU secara visual.

---

## 6. Rencana Implementasi Bertahap (Execution Phases)

### Fase 1: Setup Backend & OpenVINO NPU Pipeline (Target 1-2 Hari)
- [ ] Buat virtual environment Python & install `openvino`, `fastapi`, `uvicorn`, `opencv-python-headless`, `pillow`, `numpy`.
- [ ] Buat script konversi/download model RMBG-1.4 ke OpenVINO Intermediate Representation (IR: `.xml` & `.bin`) dengan presisi FP16 dan input statis `[1, 3, 1024, 1024]`.
- [ ] Implementasikan modul [engine/npu_engine.py](file:///d:/MyProject/local-remove-bg/backend/engine/npu_engine.py) dengan fallback device chain (`NPU` -> `GPU` -> `CPU`) dan persistent model cache.
- [ ] Uji benchmark eksekusi NPU vs CPU vs GPU dan verifikasi deteksi device `Intel(R) AI Boost`.
- [ ] Bangun API endpoint FastAPI (`/api/v1/remove-bg`, `/api/v1/system/hardware`).

### Fase 2: Pre/Post-processing & Efek Background (Target 1 Hari)
- [ ] Implementasikan fungsi letterbox simetris dan invers unpadding.
- [ ] Implementasikan guided filter / edge refinement untuk menghaluskan potongan rambut dan tepi tipis.
- [ ] Bangun modul komposit background (warna solid, gambar custom, gaussian blur).
- [ ] Integrasikan database SQLite untuk penyimpanan riwayat dan metadata gambar.

### Fase 3: Frontend Web UI (Vite + React + Tailwind) (Target 2 Hari)
- [ ] Inisialisasi project frontend menggunakan Vite + React + TypeScript + TailwindCSS.
- [ ] Konfigurasi Tailwind theme, Dark/Light mode, font Inter, dan warna identitas `#0F172A` & `#3B82F6`.
- [ ] Buat komponen Dropzone dengan dukungan Drag-and-Drop dan `Ctrl+V` clipboard paste.
- [ ] Buat komponen Before/After Slider dengan canvas/image masking.
- [ ] Buat panel editor penggantian background (warna pas foto, custom image, blur).
- [ ] Buat badge indikator hardware NPU real-time di header aplikasi.

### Fase 4: Batch Processing & Tabel Riwayat Terstandarisasi (Target 1 Hari)
- [ ] Buat antarmuka Batch Upload dengan progress bar per file.
- [ ] Buat tabel data riwayat pemrosesan dengan:
  - Universal click-to-sort di setiap header kolom (`▲`/`▼`).
  - Default sort `created_at DESC`.
  - Paginasi dengan URL query sync (`?page=1&limit=20` atau `?limit=50`).
  - Format tanggal dan angka regional Indonesia (`id-ID`).
- [ ] Tambahkan tombol export: Single PNG/WebP, Batch ZIP download.

### Fase 5: Pengujian Otomatis & Verifikasi Akhir (Target 1 Hari)
- [ ] Unit test inference pipeline (`pytest`) untuk menguji konsistensi dimensi tensor output.
- [ ] Integration test API endpoints (`TestClient`).
- [ ] Frontend automated/component tests untuk validasi paginasi tabel (hanya 20 & 50 baris), sorting, dan theme toggle.
- [ ] Validasi konsumsi daya dan performa latensi pada baterai vs charger laptop.

---

## 7. Rencana Verifikasi & Pengujian Otomatis

### 7.1 Automated Testing Plan
| Test Suite | File Pengujian | Target Cakupan |
| :--- | :--- | :--- |
| **NPU Device Test** | `tests/test_npu_device.py` | Memastikan OpenVINO mendeteksi `'NPU'` dan berhasil compile model ke NPU tanpa error |
| **Inference Integrity** | `tests/test_inference.py` | Menguji input gambar beragam aspect ratio (portrait, landscape, square) menghasilkan alpha channel yang valid |
| **API Endpoints** | `tests/test_api.py` | Menguji status 200 OK, validitas header `X-Inference-Device: NPU`, dan format data binary PNG/WebP |
| **UI Table Pagination** | `frontend/tests/pagination.test.tsx` | Memverifikasi opsi limit hanya 20 & 50, dan sinkronisasi ke URL parameter |
| **Universal Sort Test** | `frontend/tests/sorting.test.tsx` | Memverifikasi klik header mengubah arah sort dan default urutan descending |

### 7.2 Manual Acceptance Criteria
1. Pengguna dapat menjatuhkan (*drag & drop*) atau menekan `Ctrl+V` gambar apapun.
2. Background terhapus secara otomatis dalam waktu < 1 detik dengan akselerator `Intel(R) AI Boost`.
3. Badge status menampilkan status hijau `NPU Active: Intel AI Boost` beserta durasi inferensi.
4. Tabel riwayat menampilkan data dengan format tanggal Indonesia (`id-ID`), paginasi 20/50 baris, dan sorting interaktif.
5. Mode Gelap dan Terang berfungsi mulus tanpa layout glitch.

---

## 8. Spesifikasi Modul Touch-Up & Pen Refinement Tool (Fitur Kuas Manual)

Ketika model AI menyisakan artefak latar belakang (misal: celah di antara lengan dan pinggang, bayangan tipis, atau ornamen rumit) atau memotong objek subjek secara tidak sengaja, pengguna membutuhkan alat penyuntingan manual presisi tinggi (*Manual Touch-Up Brush*).

### 8.1 Arsitektur Eksekusi: Zero-Latency Client-Side Canvas Engine
Untuk memastikan sapuan kuas berjalan pada kecepatan 60 FPS tanpa lag dan tanpa beban komputasi jaringan/server:
- **Engine**: Menggunakan dual-layer HTML5 Offscreen/2D Canvas (`fgCanvas` dan `maskCanvas`).
- **Komposisi Piksel**:
  - `maskCanvas` menyimpan kanal alfa monokromatik (0-255).
  - Sapuan kuas memanipulasi kanal alfa menggunakan `globalCompositeOperation`:
    - **Mode Erase (Hapus Latar Sisa)**: `destination-out` $\rightarrow$ mengubah piksel area sapuan kuas menjadi transparan ($A = 0$).
    - **Mode Restore (Pulihkan Objek Asli)**: `source-over` dengan piksel asli dari gambar sumber $\rightarrow$ mengembalikan piksel ($A = 255$).
- **Latensi**: 0 ms (dieksekusi lokal langsung oleh GPU browser melalui WebGL/Canvas 2D context).

### 8.2 Spesifikasi Komponen & Kontrol UI (`RefineCanvas.tsx`)
| Kontrol / Alat | Spesifikasi Teknis | Fungsi |
| :--- | :--- | :--- |
| **Mode Toggle** | Enum `erase` \| `restore` | Berpindah antara menghapus sisa background atau memulihkan objek terpotong |
| **Brush Size** | Range slider: `5px` s/d `100px` (default: `25px`) | Mengatur diameter kuas |
| **Brush Softness** | Range slider: `0%` (Hard edge) s/d `100%` (Soft radial gradient) | Mengatur kehalusan tepi sapuan (*feathering*) |
| **Zoom & Pan** | Zoom level: `100%` s/d `500%`, drag pan dengan spasi/klik kanan | Memungkinkan penyuntingan detail rambut mikro dan sudut sempit |
| **Cursor Indicator** | Dynamic SVG / CSS circle overlay mengikuti kursor mouse | Menampilkan ukuran dan kelembutan kuas secara presisi |
| **Undo / Redo Stack**| Array `ImageData` mask (maksimal 20 snapshot, shortcut `Ctrl+Z` / `Ctrl+Y`) | Membatalkan atau mengulang sapuan kuas |
| **Background Preview**| Mode: Checkerboard Transparan, Warna Solid, atau Original Overlay (50% opacity) | Mempermudah melihat batas tepi gambar asli yang perlu dipulihkan |

### 8.3 Alur Integrasi Data
1. Setelah gambar selesai diproses oleh NPU, pengguna dapat mengklik tab **"Perbaiki Manual (Pen Tool)"** di Workspace.
2. Kanvas memuat gambar asli dan mask hasil inferensi NPU ke dalam resolusi 1:1.
3. Pengguna mencoret area yang ingin dihapus atau dipulihkan.
4. Hasil komposit kanvas dapat langsung diunduh (PNG/WebP) atau disimpan kembali ke riwayat database lokal.

---

## 9. Spesifikasi Smart Eraser & Auto-Detection Sisa Background

Seringkali model AI menyisakan artefak kecil di area kompleks (misal: celah di antara lengan dan pinggang, celah kacamata, tali tas, atau halo warna/fringing tipis di sekeliling rambut). Menghapusnya secara manual menggunakan kuas biasa membutuhkan ketelitian tinggi. Fitur **Smart Auto-Detect Eraser** dirancang untuk mendeteksi dan menghapus sisa-sisa tersebut secara cerdas dan semi-otomatis.

### 9.1 Tiga Mekanisme Pendeteksian Otomatis
Sistem mengombinasikan 3 algoritma deteksi lokal:

1. **Smart Magic Brush (Kuas Toleransi Warna Kontigu / Flood Eraser)**:
   - *Prinsip Kerja*: Ketika pengguna menyapukan kuas di sekitar area kotor, kuas mengambil sampel warna awal (*seed pixel*) di bawah titik klik.
   - Algoritma menghitung perbedaan warna CIELAB / RGB Euclidean distance:
     $$\Delta E = \sqrt{(R_1 - R_2)^2 + (G_1 - G_2)^2 + (B_1 - B_2)^2}$$
   - Hanya piksel dalam radius kuas yang memiliki kesamaan warna dengan latar ($\Delta E \le \text{Toleransi}$, default $15\% - 30\%$) yang dihapus.
   - *Manfaat*: Kuas dapat digerakkan secara bebas di dekat tepi baju/kulit tanpa takut merusak atau memotong baju pengguna.

2. **Auto-Clean Enclosed Gaps (Deteksi Otomatis Celah Terkurung / Floating Islands)**:
   - *Prinsip Kerja*: Menggunakan analisis komponen terhubung (*Connected Components Analysis* / Topological Fill) pada mask transparansi.
   - Menemukan pulau-pulau piksel kecil atau lubang terisolasi (*holes / enclosed artifacts*) yang memiliki variansi warna tinggi terhadap subjek di sekitarnya.
   - Tombol satu klik: **"⚡ Bersihkan Celah Otomatis"** yang memindai dan membersihkan rongga terisolasi berdiameter $< 50\text{px}$.

3. **Edge Defringe & Decontaminate (Pembersih Halo / Color Bleed Tepi Rambut)**:
   - *Prinsip Kerja*: Pada kontur transisi alpha ($0.1 < \alpha < 0.9$), warna asli latar belakang lama sering merembes (*color spill*).
   - Filter *Alpha Matting Decontamination* mengekstrak warna foreground murni dengan mengganti warna piksel tepi semi-transparan menggunakan warna piksel tetangga terdekat di dalam objek ($A = 1.0$).

### 9.2 Kontrol UI Modul Smart Eraser (`RefineCanvas.tsx`)
| Kontrol Baru | Spesifikasi | Fungsi |
| :--- | :--- | :--- |
| **Kuas Pintar (Magic Brush)** | Toggle Kuas Cerdas (Snap ke Warna Latar) | Menghapus hanya warna yang cocok dengan titik awal klik dalam radius kuas |
| **Slider Toleransi Warna** | Range: `5%` s/d `60%` (default: `25%`) | Sensitivitas pendeteksian warna sisa background |
| **Tombol "Auto-Bersihkan Celah"** | One-click Action Button | Memindai dan melubangi sisa background terisolasi di sela tubuh/aksesoris |
| **Tombol "Defringe Halo Tepi"** | One-click Action Button | Menghilangkan garis warna tipis (putih/hijau/kontras) di pinggiran potongan |
| **Overlay Deteksi Artefak** | Toggle Visualisasi Merah Berkedip | Memberi tanda visual pada area yang dicurigai sebagai sisa latar belakang |

---

## 10. Strategi Optimasi Foto Manusia dengan Latar Belakang Heterogen / Ramai (*Cluttered Background*)

Foto manusia di luar ruangan (jalanan, kafe, pepohonan, kamar berantakan) memiliki latar belakang heterogen dengan variasi warna, tekstur, dan pencahayaan yang sangat tinggi. Model umum sering kesulitan membedakan antara tekstur pakaian dengan objek latar belakang (misal bantal, sofa, atau orang lain di belakang).

Berikut 4 pilar arsitektur untuk mengatasi latar belakang heterogen:

### 10.1 Pilar 1: Model Human-Specific Matting (MODNet / BiRefNet-Portrait)
- *Akar Masalah*: RMBG-1.4 adalah model segmentasi objek umum (*general object segmentation*). Model ini tidak memiliki pemahaman anatomi tubuh manusia (*human anatomy prior*).
- *Solusi*: Integrasi model sekunder khusus portrait manusia:
  - **MODNet (Matting Objective Decomposition Network)**: Model khusus portrait manusia berbobot ringan (~25MB ONNX) yang dilatih khusus memisahkan manusia dari latar belakang acak (*unconstrained outdoor/indoor environments*).
  - Berjalan sangat cepat di NPU Intel (~60ms) dan tidak terkecoh oleh objek non-manusia di latar belakang.
- *Pilihan Profil di UI*: Dropdown **Profil Model**:
  - `Mode Portrait Manusia (MODNet/BiRefNet-Portrait)`: Khusus foto orang/selfie/pas foto di background ramai.
  - `Mode Objek Umum (RMBG-1.4)`: Untuk produk, hewan, mobil, furnitur.

### 10.2 Pilar 2: Slider Sensitivitas Pemotongan (Alpha Threshold / Cut Aggressiveness)
- *Akar Masalah*: Binarisasi mask pada output sigmoid default bernilai statis $0.5$. Pada latar belakang ramai dengan probabilitas abu-abu ($0.3 - 0.5$), sisa latar belakang sering lolos.
- *Solusi*: Menambahkan slider **Sensitivitas Pemotongan Latar**:
  - `Bersih Maksimal / Agresif (Threshold 0.65 - 0.75)`: Memangkas habis sisa-sisa background ramai yang samar/bertekstur.
  - `Seimbang (Threshold 0.50)`: Pengaturan standar.
  - `Pertahankan Detail Rambut Halus (Threshold 0.35)`: Untuk foto di studio dengan background polos agar rambut tipis tidak terpotong.

### 10.3 Pilar 3: Deteksi Wajah & Siluet Tubuh (Human Pose/Face Prior Bounding)
- *Akar Masalah*: Pada foto di tempat umum, model sering ikut memotong orang lain yang melintas di belakang atau patung/poster.
- *Solusi*: Deteksi wajah dan tubuh utama menggunakan detektor wajah ultra-cepat lokal (YuNet / Haar Cascade, latensi <5ms).
  - Mask di-masking secara gradien dari pusat tubuh utama, secara otomatis membuang 100% objek dan orang asing di luar fokus utama.

### 10.4 Pilar 4: Alat Seleksi Lasso / Poligon pada Kuas Pen ([RefineCanvas.tsx](file:///d:/MyProject/local-remove-bg/frontend/src/components/RefineCanvas.tsx))
- *Akar Masalah*: Pada background dengan banyak warna (misal: motif bunga/buku-buku), kuas toleransi warna tunggal (*single-seed*) harus diklik berulang kali.
- *Solusi*:
  - **Alat Lasso / Seleksi Area (Polygon Erase)**: Pengguna cukup melingkari area sisa yang ramai (misal celah antara lengan dan pinggang yang berisi pemandangan luar), dan seluruh area di dalam lingkaran lasso otomatis dipotong bersih tanpa merusak batas tepi tubuh.

---

## 11. Struktur Folder & Arsitektur Repositori

Struktur direktori dirancang dengan prinsip modularitas tinggi (*Clean Architecture*), memisahkan backend komputasi AI, antarmuka web, penyimpanan lokal, serta isolasi file besar (*large files*) melalui `.gitignore`.

```
local-remove-bg/
├── .gitignore                      # Aturan pengabaian git untuk model AI, foto storage, DB, & node_modules
├── CLAUDE.md                       # Workspace Rules, SLA, dan standar desain UI/UX
├── TECHNICAL_PLAN.md               # Single Source of Truth (SSOT) spesifikasi teknis dan panduan sistem
├── start_local_remove_bg.bat       # Script peluncur 1-klik (menjalankan backend & frontend secara simultan)
│
├── backend/                        # Layer backend Python FastAPI & Pipeline AI OpenVINO
│   ├── main.py                     # Entry point server REST API, CORS, dan static mounts
│   ├── database.py                 # Abstraksi database SQLite, audit trail, pagination 20/50, dan universal sort
│   ├── requirements.txt            # Daftar dependensi Python (openvino, fastapi, uvicorn, opencv, pillow)
│   ├── engine/                     # Core engine inferensi NPU
│   │   ├── __init__.py
│   │   └── npu_engine.py           # Inisialisasi OpenVINO NPU, fallback chain, letterbox, thresholding, matting
│   ├── models/                     # Direktori model AI (Diabaikan oleh git via .gitignore)
│   │   ├── rmbg-1.4.onnx           # File sumber ONNX BRIA RMBG-1.4 (~176 MB)
│   │   ├── rmbg-1.4-openvino-fp16/ # Model teroptimasi OpenVINO IR (.xml + .bin) FP16
│   │   └── model_cache/            # Cache kompilasi NPU blob (.blob) untuk warm boot instan (<100ms)
│   ├── scripts/                    # Skrip bantu pemeliharaan model
│   │   └── download_model.py       # Script download otomatis model RMBG-1.4 dan konversi ke OpenVINO FP16
│   └── tests/                      # Pengujian otomatis backend (Pytest)
│       └── test_api.py             # Uji hardware telemetri, inferensi transparan, dan validasi paginasi
│
├── data/                           # Direktori penyimpanan database lokal
│   ├── .gitkeep                    # Mempertahankan struktur folder pada git
│   └── app_history.db              # Database SQLite riwayat pemrosesan gambar lokal (Diabaikan oleh git)
│
├── storage/                        # Penyimpanan lokal hasil olah gambar (Diabaikan oleh git via .gitignore)
│   ├── outputs/                    # File gambar hasil potong latar belakang resolusi penuh (.png / .webp)
│   │   └── .gitkeep
│   └── thumbs/                     # File thumbnail resolusi ringan (200x200 .webp) untuk tabel riwayat
│       └── .gitkeep
│
└── frontend/                       # Layer antarmuka web modern (Vite + React 19 + TypeScript + TailwindCSS v4)
    ├── index.html                  # Dokumen HTML utama dengan Google Fonts Inter dan SEO tags
    ├── package.json                # Konfigurasi dependensi Node.js (React, Lucide, TailwindCSS)
    ├── vite.config.ts              # Konfigurasi Vite server, plugin TailwindCSS, dan proxy API ke port 7860
    ├── tsconfig.json               # Konfigurasi compiler TypeScript
    └── src/
        ├── main.tsx                # Titik masuk React DOM
        ├── index.css               # Styling global TailwindCSS, dual-mode theme tokens, dan pola checkerboard
        ├── App.tsx                 # Orkestrator halaman utama, manajemen state gambar, dan query sync URL
        ├── types/
        │   └── index.ts            # Definisi antarmuka TypeScript (HardwareInfo, ProcessSettings, HistoryItem)
        ├── utils/
        │   └── formatters.ts       # Formatters regional Indonesia (id-ID) untuk tanggal, angka, dan ukuran file
        └── components/
            ├── Navbar.tsx          # Bar navigasi atas, live NPU telemetry badge, device selector, theme toggle
            ├── Dropzone.tsx        # Area drag-and-drop foto dengan listener paste clipboard global (Ctrl+V)
            ├── ComparisonSlider.tsx# Slider interaktif perbandingan sebelum (Before) dan sesudah (After)
            ├── BackgroundStudio.tsx# Studio pengganti background (warna pas foto, bokeh blur, custom image, preset agresivitas)
            ├── RefineCanvas.tsx    # Kanvas koreksi manual: Kuas Pintar Auto-Detect, Erase/Restore, Lasso, Defringe
            ├── HistoryTable.tsx    # Tabel riwayat pemrosesan: Universal sort, pagination strictly 20/50 rows, id-ID format
            └── BatchModal.tsx      # Modal antrean pemrosesan banyak foto sekaligus secara sekuensial di NPU
```

---

## 12. Panduan Penggunaan & Operasional Aplikasi (Application Guide)

### 12.1 Persyaratan Sistem & Hardware
- **Sistem Operasi**: Windows 11 (64-bit).
- **Prosesor & NPU**: Intel Core Ultra 7 155H dengan **Intel(R) AI Boost** NPU aktif (Driver: `ComputeAccelerator`).
- **Python**: Python 3.10 – 3.13 (64-bit).
- **Node.js**: Node.js v18+ (disarankan v20 atau v24) dan `npm`.

---

### 12.2 Setup Awal & Instalasi (First-time Setup)

#### Langkah 1: Instalasi Dependensi Backend
Buka terminal PowerShell pada direktori proyek:
```powershell
python -m pip install -r backend/requirements.txt
```

#### Langkah 2: Unduh & Siapkan Model NPU (BRIA RMBG-1.4 FP16)
Jalankan skrip unduh dan konversi otomatis ke format native OpenVINO NPU:
```powershell
python backend/scripts/download_model.py
```
*Skrip ini akan mengunduh model ONNX resmi, mengonversinya ke bentuk tensor statis `[1, 3, 1024, 1024]` FP16, dan melakukan kompilasi uji coba pada perangkat NPU Intel AI Boost.*

#### Langkah 3: Instalasi Dependensi Frontend
Masuk ke direktori frontend dan instal paket Node.js:
```powershell
cd frontend
npm install
cd ..
```

---

### 12.3 Cara Menjalankan Aplikasi

#### Opsi A: Peluncuran 1-Klik (Rekomendasi)
Cukup klik dua kali file:
```
start_local_remove_bg.bat
```
Script ini akan secara otomatis:
1. Menjalankan server backend FastAPI pada `http://127.0.0.1:7860`.
2. Menjalankan dev server frontend Vite pada `http://localhost:5173`.
3. Membuka peramban (*browser*) ke alamat `http://localhost:5173`.

#### Opsi B: Peluncuran Manual Melalui Terminal
Jika ingin menjalankan secara terpisah untuk debugging:
- **Terminal 1 (Backend):**
  ```powershell
  python -m uvicorn backend.main:app --host 127.0.0.1 --port 7860
  ```
- **Terminal 2 (Frontend):**
  ```powershell
  cd frontend
  npm run dev
  ```

---

### 12.4 Panduan Penggunaan Fitur Antarmuka

#### 1. Memasukkan Foto (Drag & Drop atau Paste Instan)
- **Drag & Drop**: Tarik foto dari File Explorer dan lepaskan pada kotak *Dropzone*.
- **Clipboard Paste (`Ctrl+V`)**: Ambil tangkapan layar (*screenshot*) atau salin gambar apapun dari web/desktop, lalu tekan `Ctrl+V` di halaman aplikasi. Gambar langsung terunggah dan diproses secara otomatis.

#### 2. Memilih Mode Latar Belakang Baru (Studio Sidebar)
Pada panel kanan **Studio Latar Belakang**, pilih tab sesuai kebutuhan:
- **Transparan**: Menghasilkan file PNG/WebP transparan murni dengan checkerboard preview.
- **Warna Pas Foto**: Tersedia preset resmi instan:
  - *Merah KTP* (`#D32F2F`)
  - *Biru Paspor* (`#1976D2`)
  - *Putih Formal* (`#FFFFFF`)
  - *Hitam Studio*, *Abu-abu Netral*, atau pemilih warna kustom (*Hex Color Picker*).
- **Blur Bokeh**: Memburamkan latar belakang asli dengan slider radius blur untuk efek portrait kamera DSLR.
- **Gambar Kustom**: Unggah foto pemandangan, ruang kantor, atau studio untuk dijadikan latar belakang baru.

#### 3. Mengatasi Latar Belakang Ramai / Heterogen (Preset Agresivitas)
Jika foto diambil di kafe, jalanan, luar ruangan, atau ruangan yang berantakan:
- Pilih preset **"Bersih Ramai ⚡"** pada panel Studio sebelum atau sesudah memproses.
- Fitur ini menggunakan kurva kontras sigmoid terpusat (Threshold 0.68) yang menekan probabilitas bayangan dan tekstur abu-abu menjadi 0 (transparan), memangkas sisa-sisa latar belakang ramai secara otomatis.

#### 4. Kuas Koreksi Manual (Touch-Up Pen Tool)
Jika terdapat sisa background yang tidak sempurna atau ada bagian baju/rambut yang terpotong:
1. Klik tombol **"Buka Kuas"** pada kartu *Kuas Perbaiki Manual (Pen)*.
2. Kanvas beresolusi penuh 1:1 akan terbuka dengan latensi 0 ms.
3. **Pilih Mode:**
   - **Hapus Latar (`Erase` / Hotkey: `E`)**: Menghapus sisa latar belakang menjadi transparan.
   - **Pulihkan Objek (`Restore` / Hotkey: `R`)**: Mengembalikan piksel gambar asli yang tidak sengaja terpotong oleh AI.
   - **Kuas Pintar (`Smart Magic Brush` / Hotkey: `S`)**: Mengambil sampel warna klik pertama dan hanya menghapus warna latar yang cocok dalam toleransi, sehingga baju dan kulit aman dari terpotong.
   - **Lasso Potong**: Gambar garis melingkari area sisa background ramai $\rightarrow$ saat dilepas, seluruh area dalam lingkaran langsung terpotong bersih.
4. **Tombol 1-Klik:**
   - **⚡ Bersihkan Celah Otomatis**: Memindai dan melubangi sisa latar belakang yang terkurung di celah ketiak, lubang kacamata, atau sela perhiasan.
   - **✨ Bersihkan Halo Tepi**: Menghilangkan garis warna putih/kontras tipis di sekeliling batas potongan subjek (*Defringe*).
5. Klik **"Terapkan Hasil Koreksi"** untuk menyimpan hasil ke workspace utama.

#### 5. Pemrosesan Batch (Banyak Foto Sekaligus)
1. Klik tombol **"Pemrosesan Batch (Banyak Foto)"** pada header halaman utama.
2. Tarik puluhan foto sekaligus ke dalam modal antrean.
3. Klik **"Proses Semua di NPU"** $\rightarrow$ NPU akan memproses foto secara berurutan dengan latensi ~185ms per foto.
4. Unduh hasil potongan per berkas secara terorganisir.

#### 6. Manajemen Riwayat SQLite
- Seluruh riwayat tersimpan permanen di database lokal komputer Anda.
- **Universal Sort**: Klik header kolom manapun (*Nama Berkas*, *Resolusi*, *Ukuran*, *Perangkat*, *Waktu Inferensi*, *Waktu Selesai*) untuk mengurutkan secara interaktif dengan indikator panah (`▲`/`▼`).
- **Paginasi Ketat**: Gunakan pemilih baris per halaman yang dibatasi строго ke **1-20 Baris** dan **1-50 Baris**. State halaman tersinkronisasi otomatis dengan query parameter URL (`?page=1&limit=20`).

---

### 12.5 Panduan Git & Pengelolaan File Besar (*Large Files Policy*)

Untuk memastikan repositori dapat di-push ke GitHub atau remote repository tanpa terkena batasan ukuran berkas (maksimal 100 MB per file pada GitHub):
1. Seluruh bobot model AI (`.onnx`, `.bin`, `.xml`, cache `.blob` pada `backend/models/`) telah **diabaikan secara permanen** melalui file [.gitignore](file:///d:/MyProject/local-remove-bg/.gitignore).
2. Seluruh foto hasil olahan pengguna dan thumbnail pada direktori `storage/outputs/` dan `storage/thumbs/` diabaikan, hanya file `.gitkeep` yang dilacak untuk menjaga struktur direktori.
3. Database SQLite `data/app_history.db` diabaikan demi menjaga privasi data riwayat lokal.
4. Setiap developer yang melakukan *clone* repositori baru cukup menjalankan `python backend/scripts/download_model.py` sekali untuk mengunduh dan mengompilasi model secara mandiri di perangkat lokal.

---

### 12.6 Troubleshooting & FAQ

| Gejala / Permasalahan | Kemungkinan Penyebab | Solusi |
| :--- | :--- | :--- |
| **Badge menampilkan `CPU` bukan `NPU`** | Driver Intel AI Boost belum aktif atau model gagal terkompilasi ke plugin NPU | Pastikan Windows Device Manager mengenali `Intel(R) AI Boost` pada kelas *ComputeAccelerator*. Restart server backend untuk memicu deteksi ulang `openvino.Core()`. |
| **Port 7860 atau 5173 bentrok (*Address already in use*)** | Ada instance lama yang masih berjalan di latar belakang | Buka PowerShell dan matikan proses uvicorn/node: `Stop-Process -Name python, node -Force` lalu jalankan kembali `start_local_remove_bg.bat`. |
| **Download model lambat atau terputus** | Koneksi internet tidak stabil saat mengunduh ONNX (176 MB) dari HuggingFace | Jalankan ulang `python backend/scripts/download_model.py`. Skrip mendukung resume dan verifikasi integritas ukuran berkas. |
| **Kuas hapus terasa memotong baju** | Kuas bebas (*freehand*) mengenai baju tanpa toleransi warna | Aktifkan **Kuas Pintar (Hotkey `S`)** dan turunkan slider **Toleransi Warna** ke `15% - 20%`. |

---

## 13. Arsitektur E-Commerce Catalog Studio (Marketplace & Desty Ready)

### 13.1 Latar Belakang & Kebutuhan Bisnis
Modul **E-Commerce Catalog Studio** dikembangkan sebagai solusi *all-in-one* lokal untuk memotong ketergantungan pada Canva saat membuat foto katalog produk e-commerce:
1. **Sourcing Cepat**: Memasukkan foto kemasan dan foto produk loose langsung dari Google Gambar atau supplier via clipboard (`Ctrl+V`) atau URL tanpa perlu menyimpan berkas ke folder Download.
2. **Kombinasi Duo Otomatis**: Memadukan Kemasan (*Box/Pouch/Botol*) dan Loose (*Isi Produk*) ke dalam kanvas persegi standar marketplace dalam hitungan detik.
3. **Ekspor Multi-Saluran**: Memproduksi paket foto yang memenuhi syarat SEO dan algoritma pencarian Shopee, Tokopedia, Lazada, TikTok Shop, serta integrasi impor massal Desty Omnichannel.

### 13.2 Karakteristik & Parameter Teknis Studio
- **Resolusi Kanvas Terkunci**: **1200 × 1200 px** (High-DPI Master Canvas, menjamin ketajaman optimal di seluruh aplikasi mobile marketplace).
- **Mode Latar Belakang**:
  - *Putih Bersih (`#FFFFFF`)*: Standar wajib foto utama marketplace.
  - *Custom Background Tema*: Mendukung upload gambar tema pengguna (jalanan, luar angkasa, interior) serta preset SVG bawaan.
  - *Slider Transparansi (0% – 100%)*: Mengatur kepekatan latar belakang di atas alas putih agar produk utama tetap highlight.
  - *Slider Blur (0 – 30px)*: Efek bokeh depth-of-field alami layaknya kamera studio DSLR.
- **Realistic Ground Shadow Engine**: Algoritma bayangan kontak oval bertingkat (*multi-stop radial gradient*) di bawah alas produk dengan kontrol kepekatan (*opacity*) dan kelembutan (*blur*).
- **Safe Zone Guide Overlay**: Garis batas aman 8% padding (96px) serta simulasi area badge diskon / Star Seller di pojok kiri atas dan logo Bebas Ongkir di pojok kanan bawah.
- **Ekspor Format**: JPEG (~92% quality, <400 KB), PNG Transparan murni, dan WebP, dengan penamaan otomatis berbasis SKU (`${SKU}_01_cover_duo`, `${SKU}_02_kemasan_detail`, `${SKU}_03_loose_detail`) serta paket unduhan ZIP katalog instan via JSZip.

---

## 14. Spesifikasi & Rencana Pengembangan: Frame Preset & Auto-Crop Engine

Berdasarkan kebutuhan operasional pembuatan katalog, sistem studio ditingkatkan dengan 6 modul lanjutan:

### 14.1 Modul 1: Perbaikan Logika Tombol Proses Hapus Latar Belakang
- **Akar Masalah**: Pengecekan `file.type === 'image/png'` secara keliru menandai gambar PNG berlatar putih sebagai *"sudah terproses"*, sehingga state `processedUrl` terisi otomatis dan menyembunyikan tombol *"Hapus BG"* saat gambar 2 diunggah.
- **Solusi**:
  - Hapus penandaan otomatis `isAlreadyPng` sebagai hasil potongan. Seluruh gambar yang baru diunggah masuk ke status `raw` kecuali jika pengguna secara eksplisit memilih *"Gunakan sebagai PNG Transparan"*.
  - Sediakan tombol proses independen untuk setiap slot: **[⚡ Hapus BG Gambar 1]** dan **[⚡ Hapus BG Gambar 2]**, serta tombol master **[⚡ Proses Keduanya Sekaligus]** yang selalu terlihat jika terdapat minimal satu gambar yang belum dipotong.

### 14.2 Modul 2: Tombol Reset / Clear Image per Slot
- Tambahkan tombol aksi **Clear Image (`X` / Trash)** pada kartu Slot 1 (Kemasan) dan Slot 2 (Loose).
- Mengosongkan state berkas, URL blob, elemen gambar memori, dan mengembalikan slot ke status awal tanpa mengganggu slot lainnya.

### 14.3 Modul 3: Seleksi Interaktif Dua Arah (Two-Way Selection)
- **Seleksi dari Kartu**: Klik pada kartu Slot 1 atau Slot 2 akan mengaktifkan objek tersebut di kanvas (ditandai dengan border aktif dan fokus kontrol slider).
- **Seleksi dari Kanvas**: Klik langsung pada area bounding box produk di dalam kanvas 1200x1200px akan otomatis mengaktifkan objek tersebut dan menyorot kartu slot terkait di panel samping.
- Indikator visual jelas berupa garis putus-putus biru (*accent bounding ring*) pada objek yang sedang aktif di kanvas.

### 14.4 Modul 4: Auto-Crop Bounding Box Produk (Trim Transparent Borders)
- **Latar Belakang**: Output model AI seringkali memiliki margin transparan kosong yang lebar jika subjek aslinya berukuran kecil di tengah foto. Hal ini menyebabkan bounding box tidak akurat dan produk sulit disejajarkan.
- **Algoritma Auto-Trim**:
  1. Buat off-screen canvas berukuran gambar hasil potongan.
  2. Ekstrak data piksel RGBA menggunakan `getImageData(0, 0, width, height)`.
  3. Pindai saluran Alpha ($A > 10$):
     $$\text{minX} = \min(x), \quad \text{maxX} = \max(x), \quad \text{minY} = \min(y), \quad \text{maxY} = \max(y)$$
  4. Ekstrak sub-kanvas terpotong ketat (*tight bounding box*) $[\text{minX}, \text{minY}, \text{width}_{\text{tight}}, \text{height}_{\text{tight}}]$.
  5. Seluruh kalkulasi skala, bingkai, dan bayangan menggunakan dimensi bersih produk tanpa piksel transparan kosong.

### 14.5 Modul 5: Sistem Frame Container & Penyimpanan Template Kustom
- **Konsep Frame Container**: Kanvas 1200x1200px memiliki 2 wadah bingkai dinamis:
  - **Frame 1 (Wadah Gambar 1 / Kemasan)**: $\{x, y, \text{width}, \text{height}\}$
  - **Frame 2 (Wadah Gambar 2 / Loose)**: $\{x, y, \text{width}, \text{height}\}$
- **Fitur Preset & Template**:
  - Tombol **"Simpan sebagai Template Baru"**: Pengguna dapat mengatur posisi dan ukuran Frame 1 dan Frame 2 sesuai gaya toko mereka, lalu menyimpannya dengan nama khusus (contoh: *"Template Botol + Pouch"*, *"Template Sepatu + Kotak"*, *"Template Kosmetik Duo"*).
  - Data template disimpan secara permanen di `localStorage`.
  - Dropdown **"Pilih Template / Preset"**: Sekali klik, posisi dan dimensi Frame 1 dan Frame 2 langsung berganti secara presisi.

### 14.6 Modul 6: Penyesuaian Zoom In/Out & Posisi di dalam Frame
- Gambar 1 dan Gambar 2 otomatis ditempatkan di tengah (*centered*) di dalam Frame masing-masing.
- **Kontrol Zoom In / Zoom Out**: Slider zoom (10% – 300%) untuk menyesuaikan proporsi produk agar pas di dalam bingkai tanpa merusak aspect ratio asli.
- **Pan / Offset**: Pengguna dapat menggeser posisi produk relatif terhadap batas frame.
- **Opsi Clipping Frame**: Toggle batas potong rapi (*overflow hidden* opsional) atau *overflow visible* dengan panduan visual.

---

## 15. Dual-Mode Browser Engine (Vercel Deployment) & Studio Workspace Parity

### 15.1 Arsitektur Dual-Mode (Opsi A — Zero Server di Vercel)
- **Mengapa tidak memakai Serverless Python Vercel:** Paket `openvino` + `opencv-python-headless` + model `rmbg-1.4` melebihi batas bundle 250 MB serverless Vercel dan tidak memiliki Intel NPU.
- **Solusi Dual-Mode (`frontend/src/engine/browserRemoveBg.ts`):**
  - Saat frontend berjalan lokal bersama FastAPI (`/api/v1/system/hardware` merespons dalam 1200ms), inference tetap memakai **Local Intel NPU** (`/api/v1/remove-bg`).
  - Saat di-deploy ke **Vercel** (backend lokal tidak tersedia), aplikasi otomatis beralih ke **Browser AI (`@imgly/background-removal` — WebGPU / WASM)** yang berjalan 100% di browser pengguna (biaya server \$0, privasi foto tetap terjaga).
- **Konfigurasi Vercel (`frontend/vercel.json`):** Mengaktifkan header `Cross-Origin-Opener-Policy: same-origin` dan `Cross-Origin-Embedder-Policy: require-corp` agar multi-threaded WASM/WebGPU berjalan optimal, dengan root directory diarahkan ke `frontend/`.

### 15.2 Studio Workspace UX (`frontend/src/components/StudioWorkspace.tsx`)
- **Left Studio Sidebar**: Default minimize (`w-14`) dengan tombol cepat `Normal | Erase | Restore`; saat expand (`w-72`) menampilkan `Settings` (collapsible, default minimize: `Background Mode`, `Refine Edges`, `Mask Threshold`, `Clean Inner Cutouts` default `false`, `Output Format`) dan `Touch-Up Mode` di bawahnya.
- **Auto-Process & Symmetrical Split-Stage**: Drop/upload/paste langsung di kotak **Original** memicu proses otomatis tanpa tombol manual; kanvas **Original** dan **Result** sejajar 1:1.
- **Interactive Canvas & Touch-Up**: 3 mode eksplisit (`Normal` | `Erase` | `Restore`), checkbox `Magic (Auto)` dengan *flood-fill* berbasis toleransi warna + *click ripple*, kursor lingkaran bulat dinamis sesuai `Brush Size`, `Undo` (`Ctrl+Z`), `Reset`, animasi *scanning sweep*, serta klik kanan **Copy Image** (`navigator.clipboard.write`) & **Download**.

