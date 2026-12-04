# Kita Berprestasi — Versi Produksi Siap Publik (Vite + Supabase + Vercel)

Platform belajar, bank soal, dan evaluasi siswa (CBT) berbasis cloud yang dapat dijalankan **100% gratis** menggunakan paket gratis **Supabase** dan **Vercel Hobby**.

## Fitur Utama
- **Autentikasi & Isolasi Data (RLS):** Login, lupa password, pendaftaran pengajar dengan kode undangan admin, dan pendaftaran siswa menggunakan **Kode Kelas Pengajar** (`KLS-XXXXXX`).
- **Keamanan Kunci Jawaban & Penilaian Server:** Kunci jawaban tidak pernah dikirim ke browser siswa sebelum kuis dikumpulkan; nilai dihitung di server PostgreSQL melalui RPC `submit_quiz_attempt`.
- **Dashboard Pengajar Lengkap:** Manajemen bank soal (`Pemula`, `Biasa`, `Lanjut`, `Ekstra`), impor soal Word (`.docx`) via Mammoth.js, dukungan rumus matematika KaTeX, generator video soal `.webm`, grafik distribusi nilai (Chart.js), ekspor Excel (`.xlsx`), kirim saran ke siswa, serta tombol notifikasi WhatsApp ke orang tua.
- **Mode Siswa:** Pengerjaan kuis per paket, tampilan pembahasan setelah selesai, buka otomatis Paket Ekstra jika nilai >= 90, pengaturan ukuran huruf, dan mode gelap/terang.

## Langkah Deploy Gratis (Rp0/bulan)
1. **Siapkan Supabase (Free Plan):**
   - Buat proyek baru di [Supabase](https://supabase.com), buka **SQL Editor**, lalu jalankan seluruh isi `supabase/schema.sql`.
   - Tambahkan kode undangan pengajar pertama melalui SQL Editor:
     ```sql
     insert into public.teacher_invite_codes (code, description, max_uses)
     values ('GURU-2026-SMG', 'Kode Pengajar Awal', 50);
     ```
   - Di menu **Authentication -> Providers -> Email**, matikan opsi **Confirm email** jika ingin siswa dan pengajar bisa langsung masuk setelah mendaftar tanpa menunggu verifikasi email.
2. **Deploy ke Vercel (Hobby Plan):**
   - Unggah folder proyek ini ke repositori GitHub.
   - Hubungkan repositori ke [Vercel](https://vercel.com), lalu tambahkan Environment Variables:
     - `VITE_SUPABASE_URL`
     - `VITE_SUPABASE_ANON_KEY`
   - Klik **Deploy**.

## Tips Menjaga Kuota Gratis
- Gunakan tautan video YouTube (*unlisted*) untuk video pembahasan agar kuota Storage (1 GB) dan Egress (5 GB/bulan) Supabase tidak cepat habis.
- Proyek Supabase gratis akan dijeda otomatis (*paused*) jika tidak ada aktivitas selama 7 hari; cukup buka dashboard Supabase untuk mengaktifkannya kembali.
