-- =========================================================================
-- SKEMA DATABASE SUPABASE: SMARTTREN HEBAT (MONITORING IBADAH RAMADHAN)
-- Jalankan seluruh skrip ini di Supabase SQL Editor -> klik RUN
-- =========================================================================

-- Aktifkan ekstensi UUID / gen_random_uuid()
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- -------------------------------------------------------------------------
-- 1. Tabel Kelas
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.kelas (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    nama_kelas VARCHAR(50) NOT NULL UNIQUE,
    tingkat VARCHAR(20),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- -------------------------------------------------------------------------
-- 2. Tabel Pengguna (6 Role: ADMIN, KEPSEK, KURIKULUM, KESISWAAN, WALI_KELAS, SISWA)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.users (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    identifier VARCHAR(50) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    nama_lengkap VARCHAR(100) NOT NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('ADMIN', 'KEPSEK', 'KURIKULUM', 'KESISWAAN', 'WALI_KELAS', 'SISWA')),
    jenis_kelamin CHAR(1) NOT NULL CHECK (jenis_kelamin IN ('L', 'P')),
    kelas_id UUID REFERENCES public.kelas(id) ON DELETE SET NULL,
    poin_total INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- -------------------------------------------------------------------------
-- 3. Tabel Laporan Ibadah Harian
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.laporan_ibadah (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    siswa_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    tanggal DATE NOT NULL,

    -- Status Khusus Siswi Perempuan (Haid / Uzur Syar'i)
    is_haid BOOLEAN DEFAULT FALSE,

    -- Checklist Sholat (8 Waktu: 5 Wajib + 3 Sunnah)
    sholat_subuh BOOLEAN DEFAULT FALSE,
    sholat_dzuhur BOOLEAN DEFAULT FALSE,
    sholat_ashar BOOLEAN DEFAULT FALSE,
    sholat_maghrib BOOLEAN DEFAULT FALSE,
    sholat_isya BOOLEAN DEFAULT FALSE,
    sholat_tarawih BOOLEAN DEFAULT FALSE,
    sholat_dhuha BOOLEAN DEFAULT FALSE,
    sholat_witir BOOLEAN DEFAULT FALSE,

    -- Ibadah Puasa
    status_puasa VARCHAR(20) DEFAULT 'PUASA' CHECK (status_puasa IN ('PUASA', 'UZUR_HAID', 'SAKIT', 'TIDAK_PUASA')),

    -- Tilawah Al-Qur'an
    tilawah_surat VARCHAR(100),
    tilawah_ayat VARCHAR(50),

    -- Kajian / Ceramah & Kegiatan Kebaikan Lainnya
    judul_ceramah VARCHAR(200),
    pemateri_ceramah VARCHAR(100),
    ringkasan_kajian TEXT,
    kegiatan_lain TEXT,

    -- Dokumentasi Foto & Poin
    foto_url TEXT,
    poin_didapat INTEGER DEFAULT 0,

    -- Komentar / Validasi Wali Kelas
    komentar_wali TEXT,
    wali_kelas_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
    komentar_at TIMESTAMP WITH TIME ZONE,

    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

    -- Mencegah duplikasi laporan untuk siswa & tanggal yang sama
    UNIQUE(siswa_id, tanggal)
);

-- -------------------------------------------------------------------------
-- 4. Data Awal (Kelas & Pengguna Contoh untuk Pengujian)
-- -------------------------------------------------------------------------
INSERT INTO public.kelas (id, nama_kelas, tingkat) VALUES
('11111111-1111-1111-1111-111111111111', 'XII - OTKP 1', 'XII'),
('22222222-2222-2222-2222-222222222222', 'XI - TKJ 2', 'XI')
ON CONFLICT (nama_kelas) DO NOTHING;

INSERT INTO public.users (identifier, password, nama_lengkap, role, jenis_kelamin, kelas_id, poin_total) VALUES
('admin', '123456', 'Administrator Sistem', 'ADMIN', 'L', NULL, 0),
('kepsek', '123456', 'Drs. H. Ahmad Fauzi, M.Pd', 'KEPSEK', 'L', NULL, 0),
('kurikulum', '123456', 'Siti Aminah, S.Pd', 'KURIKULUM', 'P', NULL, 0),
('kesiswaan', '123456', 'Budi Santoso, M.Pd', 'KESISWAAN', 'L', NULL, 0),
('wali1', '123456', 'Ibu Rina Marlina, S.Pd', 'WALI_KELAS', 'P', '11111111-1111-1111-1111-111111111111', 0),
('2024001', '123456', 'Aisyah Putri Ramadhani', 'SISWA', 'P', '11111111-1111-1111-1111-111111111111', 230),
('2024002', '123456', 'Fajar Nugroho', 'SISWA', 'L', '11111111-1111-1111-1111-111111111111', 110),
('2024003', '123456', 'Muhammad Rizky Pratama', 'SISWA', 'L', '11111111-1111-1111-1111-111111111111', 95),
('2024004', '123456', 'Nabila Khairunnisa', 'SISWA', 'P', '11111111-1111-1111-1111-111111111111', 180)
ON CONFLICT (identifier) DO NOTHING;

-- -------------------------------------------------------------------------
-- 5. Storage Bucket untuk Dokumentasi Foto Kegiatan
-- -------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('dokumentasi-ibadah', 'dokumentasi-ibadah', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public Access Dokumentasi" ON storage.objects;
CREATE POLICY "Public Access Dokumentasi" ON storage.objects
FOR ALL USING (bucket_id = 'dokumentasi-ibadah') WITH CHECK (bucket_id = 'dokumentasi-ibadah');

-- -------------------------------------------------------------------------
-- 6. Row Level Security (RLS) Policies
-- -------------------------------------------------------------------------
ALTER TABLE IF EXISTS public.kelas ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.laporan_ibadah ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow All Kelas" ON public.kelas;
CREATE POLICY "Allow All Kelas" ON public.kelas
FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow All Users" ON public.users;
CREATE POLICY "Allow All Users" ON public.users
FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow All Laporan" ON public.laporan_ibadah;
CREATE POLICY "Allow All Laporan" ON public.laporan_ibadah
FOR ALL USING (true) WITH CHECK (true);
