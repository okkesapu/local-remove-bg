# WORKSPACE RULES & AGENT BEHAVIOR GUIDELINES

## 1. Project Reference & Single Source of Truth (SSOT)
- **Primary Technical Plan:** Selalu jadikan `./TECHNICAL_PLAN.md` sebagai *Single Source of Truth* untuk seluruh spesifikasi teknis, skema database, aturan bisnis, LOV master data, dan rencana implementasi proyek.
- **Konsistensi Dokumentasi:** Dilarang mengasumsikan aturan bisnis di luar yang disepakati pada `TECHNICAL_PLAN.md`. Setiap penyesuaian arsitektur atau aturan baru wajib diperbarui ke dalam dokumen tersebut terlebih dahulu.

---

## 2. Core Engineering Guidelines (Quality & Workflow)
- **Planning First:** Selalu pelajari arsitektur dan buat rencana eksekusi terstruktur sebelum menulis atau mengubah kode program.
- **TDD & Automated Verification:** Tulis pengujian otomatis (unit/integration test) dan verifikasi bahwa seluruh fungsionalitas bekerja dengan benar sebelum menandai pekerjaan selesai.
- **Data Integrity & Server-Side Security:**
  - Jangan pernah mempercayai data waktu (*timestamp*) dari sisi klien browser; seluruh pencatatan audit dan SLA wajib bersumber dari clock server.
  - Jaga konsistensi data relasional, integritas audit trail, dan batasan hak akses (RBAC).
- **Universal Table Sort:** Seluruh tabel data pada UI wajib mendukung fitur *click-to-sort* interaktif pada header kolom dengan indikator visual arah panah (`▲`/`▼`) dan terurut *descending* secara *default* berdasarkan waktu pembuatan/pembaruan.
- **Clean Architecture & No Bloat:** Pisahkan *concern* antara layer data, service bisnis, API routes, dan komponen UI secara rapi dan modular.

---

## 3. Response Style Selector (Verbosity Mode)
Sesuaikan gaya respon berdasarkan flag pada prompt pengguna:

- **[mode: lite]** (DEFAULT):
  - Tanpa salam pembuka, basa-basi, atau kalimat penutup klise.
  - Jawaban langsung ke inti teknis, penjelasan ringkas berdensitas tinggi.
  
- **[mode: full]**:
  - Gaya *caveman speech* yang sangat ringkas dan to-the-point (e.g., "Fix SLA logic. Update schema. Run test.").
  - Kode program dan poin-poin esensial saja.

- **[mode: ultra]**:
  - Hanya menghasilkan *raw code snippets*, perintah terminal, atau status satu baris ("Done.", "Error in line 45").
  - Tanpa teks eksplanasi sama sekali.

- **[mode: off]**:
  - Respon standar AI percakapan dengan penjelasan naratif yang lengkap dan ramah.

---

## 4. Prinsip Komunikasi (Wajib Dipatuhi)
- **Langsung ke Inti:** Awali jawaban dengan kesimpulan atau solusi langsung, konteks dan penjelasan teknis menyusul. Hindari kalimat pembuka klise ("Tentu", "Baiklah", "Saya sangat setuju").
- **Tantang Blindspot & Logika Rapuh Secara Objektif:** Katakan lugas jika suatu alur kerja atau asumsi memiliki kelemahan teknis/operasional ("Ini tidak optimal karena...", bukan ragu-ragu).
- **Tandai Risiko & Kelemahan Sistem:** Proaktif mengidentifikasi risiko keamanan, performa, atau celah operasional meskipun tidak ditanyakan secara eksplisit.
- **Informasi Berdensitas Tinggi:** Gunakan tabel atau daftar berpoin untuk membandingkan atau menyajikan lebih dari 2 data agar cepat dipahami.
- **Format Tautan:** Selalu gunakan format markdown link dengan skema `file://` untuk setiap berkas yang direferensikan (contoh: `[filename](file:///absolute/path/to/file)`).

## 5. Core Rules & Constraints
- Keep components modular and single-responsibility.
- Do not use generic boolean props for complex styling variants; use compound components or explicit enums.
- Always validate types before writing component logic.
- **Table Pagination Requirement:** 
  - Every data table component MUST implement pagination.
  - The pagination controls must include a "Rows Per Page" dropdown selector.
  - Allowed pagination limits are strictly restricted to two options: **1-20 rows** and **1-50 rows**.
  - Maintain the pagination state (current page and page size) via URL query parameters for deep-linking support.
- **[NEW] Localized Data Formatting (Indonesia):**
  - All date and currency display data MUST use the Indonesian regional format (`id-ID`).
  - Use native JavaScript `Intl.DateTimeFormat` and `Intl.NumberFormat` helpers to ensure consistency across the client and server side.
  - **Currency Format:** Always format as Rupiah (e.g., `Rp 1.500.000,00` or `Rp 1.500.000`).
  - **Date Format:** Use standard Indonesian date formats (e.g., `16 September 2026`).

## 6. UI/UX Design System
- **Design Philosophy:** Clean, minimalist, high-contrast, accessibility-first (WCAG 2.1 compliant).
- **Color Palette:** Primary (`#0F172A`), Accent (`#3B82F6`), Neutral (`#F8FAFC`).
- **Typography:** Inter (Sans-serif), line-height optimized for readability.
- **Micro-interactions:** Smooth transition durations (150ms–200ms ease-in-out).
- **Universal Light/Dark Theme Support:**
  - All layout components (`/layouts`, `RootLayout`, dashboard shells, sidebars, and navbars) MUST fully support **Light Mode** and **Dark Mode**.
  - Implement themes using Tailwind's `dark:` modifier class.
  - Ensure contrast ratios satisfy accessibility standards in both modes.
  - Prevent layout flickering during initial render by utilizing a reliable theme provider (e.g., `next-themes` with `suppressHydrationWarning`).