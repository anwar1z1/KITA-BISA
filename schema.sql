-- Skema Database Produksi Kita Berprestasi (Supabase / PostgreSQL)
-- Jalankan seluruh skrip ini di SQL Editor Supabase.

create extension if not exists "pgcrypto";

-- 1. Tabel Profil Pengguna (terhubung ke auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  role text not null check (role in ('pengajar', 'siswa')),
  name text not null,
  subject text default 'Aljabar Dasar',
  kelas text,
  phone text,
  avatar_url text,
  teacher_id uuid references public.profiles(id) on delete set null,
  teacher_code text unique,
  allowed_packages text[] default array['pemula', 'biasa', 'lanjut'],
  package_descriptions jsonb default '{
    "pemula": "Materi dasar dan pengenalan konsep",
    "biasa": "Latihan pemahaman standar",
    "lanjut": "Soal analisis dan pendalaman",
    "ekstra": "Tantangan khusus (terbuka otomatis jika nilai >= 90)"
  }'::jsonb,
  created_at timestamptz default now()
);

-- 2. Tabel Bank Soal (kunci jawaban dilindungi RLS agar tidak terbaca siswa)
create table if not exists public.questions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null default 'Aljabar Dasar',
  package_id text not null check (package_id in ('pemula', 'biasa', 'lanjut', 'ekstra')),
  question_text text not null,
  options jsonb not null,
  answer_index integer not null check (answer_index between 0 and 3),
  explanation text not null,
  image_url text,
  video_url text,
  created_at timestamptz default now()
);

create index if not exists idx_questions_lookup
  on public.questions (teacher_id, subject, package_id);

-- 3. Tabel Hasil Nilai Siswa
create table if not exists public.results (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  package_id text not null,
  score integer not null,
  correct_count integer not null,
  total_questions integer not null,
  category text not null check (category in ('Kurang Baik', 'Bagus', 'Sangat Baik')),
  extra_unlocked boolean default false,
  extra_score integer,
  created_at timestamptz default now()
);

create index if not exists idx_results_teacher_student
  on public.results (teacher_id, student_id, created_at desc);

-- 4. Tabel Notifikasi Pengajar
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  subject text not null,
  package_id text not null,
  score integer not null,
  level text not null,
  message text not null,
  is_read boolean default false,
  created_at timestamptz default now()
);

-- 5. Tabel Saran Pembelajaran
create table if not exists public.advices (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  text text not null,
  created_at timestamptz default now()
);

-- Aktifkan Row-Level Security (RLS)
alter table public.profiles enable row level security;
alter table public.questions enable row level security;
alter table public.results enable row level security;
alter table public.notifications enable row level security;
alter table public.advices enable row level security;

-- Trigger pengaman agar pengguna tidak bisa memanipulasi role atau teacher_id sendiri
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
security definer
as $$
begin
  -- Jika dipanggil dari browser oleh user biasa (bukan superuser/service_role)
  if auth.uid() is not null then
    if new.role is distinct from old.role then
      raise exception 'Perubahan role tidak diizinkan.';
    end if;
    if new.teacher_id is distinct from old.teacher_id then
      raise exception 'Perubahan teacher_id tidak diizinkan.';
    end if;
    if new.teacher_code is distinct from old.teacher_code then
      raise exception 'Perubahan teacher_code tidak diizinkan.';
    end if;
    -- Siswa tidak boleh mengubah allowed_packages miliknya sendiri
    if auth.uid() = old.id and old.role = 'siswa' and new.allowed_packages is distinct from old.allowed_packages then
      raise exception 'Siswa tidak dapat mengubah akses paket sendiri.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_protect_profile_sensitive_columns on public.profiles;
create trigger trg_protect_profile_sensitive_columns
  before update on public.profiles
  for each row execute function public.protect_profile_sensitive_columns();

-- Kebijakan Profiles
drop policy if exists "Pengguna membaca profil sendiri atau siswa bimbingannya" on public.profiles;
create policy "Pengguna membaca profil sendiri atau siswa bimbingannya"
  on public.profiles for select
  using (
    auth.uid() = id
    or auth.uid() = teacher_id
    or id = (select p.teacher_id from public.profiles p where p.id = auth.uid())
  );

drop policy if exists "Pengajar mengelola siswa miliknya" on public.profiles;
create policy "Pengajar mengelola siswa miliknya"
  on public.profiles for update
  using (auth.uid() = id or auth.uid() = teacher_id)
  with check (auth.uid() = id or auth.uid() = teacher_id);

-- Kebijakan Questions (hanya pengajar pemilik yang bisa membaca answer_index & mengedit)
drop policy if exists "Pengajar mengelola soal miliknya" on public.questions;
create policy "Pengajar mengelola soal miliknya"
  on public.questions for all
  using (auth.uid() = teacher_id)
  with check (auth.uid() = teacher_id);

-- View aman untuk siswa (tanpa kolom answer_index & explanation, dan terfilter per pengajar & paket)
create or replace view public.student_questions_view as
  select q.id, q.teacher_id, q.subject, q.package_id, q.question_text, q.options, q.image_url, q.video_url
  from public.questions q
  join public.profiles p on p.id = auth.uid()
  where (
    (p.role = 'siswa' and p.teacher_id = q.teacher_id and q.package_id = any(p.allowed_packages))
    or (p.role = 'pengajar' and q.teacher_id = p.id)
  );

grant select on public.student_questions_view to authenticated;

-- Kebijakan Results, Notifications, Advices
drop policy if exists "Siswa dan pengajar melihat nilai terkait" on public.results;
create policy "Siswa dan pengajar melihat nilai terkait"
  on public.results for select
  using (auth.uid() = student_id or auth.uid() = teacher_id);

drop policy if exists "Pengajar melihat notifikasi miliknya" on public.notifications;
create policy "Pengajar melihat notifikasi miliknya"
  on public.notifications for all
  using (auth.uid() = teacher_id)
  with check (auth.uid() = teacher_id);

drop policy if exists "Siswa dan pengajar melihat saran terkait" on public.advices;
create policy "Siswa dan pengajar melihat saran terkait"
  on public.advices for select
  using (auth.uid() = student_id or auth.uid() = teacher_id);

drop policy if exists "Pengajar membuat saran untuk siswanya" on public.advices;
create policy "Pengajar membuat saran untuk siswanya"
  on public.advices for insert
  with check (auth.uid() = teacher_id);

-- 6. Fungsi Penilaian Sisi Server (mencegah kecurangan ubah skor di browser)
create or replace function public.submit_quiz_attempt(
  p_package_id text,
  p_subject text,
  p_answers jsonb -- format: [{"question_id": "...", "selected": 0}, ...]
)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_student public.profiles;
  v_total integer := 0;
  v_correct integer := 0;
  v_score integer := 0;
  v_category text;
  v_item jsonb;
  v_q record;
  v_review jsonb := '[]'::jsonb;
begin
  select * into v_student from public.profiles where id = auth.uid();
  if v_student.id is null or v_student.role <> 'siswa' then
    raise exception 'Hanya siswa yang dapat mengirim jawaban kuis.';
  end if;

  if v_student.teacher_id is null then
    raise exception 'Akun siswa belum terhubung ke pengajar.';
  end if;

  if not (p_package_id = any(v_student.allowed_packages)) then
    raise exception 'Anda belum memiliki akses ke paket soal ini.';
  end if;

  for v_item in select * from jsonb_array_elements(p_answers) loop
    select id, answer_index, explanation into v_q
    from public.questions
    where id = (v_item->>'question_id')::uuid
      and teacher_id = v_student.teacher_id
      and package_id = p_package_id
      and subject = p_subject;

    if v_q.id is not null then
      v_total := v_total + 1;
      if v_q.answer_index = (v_item->>'selected')::integer then
        v_correct := v_correct + 1;
      end if;
      v_review := v_review || jsonb_build_array(
        jsonb_build_object(
          'question_id', v_q.id,
          'correct_index', v_q.answer_index,
          'selected_index', (v_item->>'selected')::integer,
          'explanation', v_q.explanation
        )
      );
    end if;
  end loop;

  if v_total = 0 then
    raise exception 'Tidak ada soal valid yang dikirimkan.';
  end if;

  v_score := round((v_correct::numeric / v_total::numeric) * 100);

  v_category := case
    when v_score <= 60 then 'Kurang Baik'
    when v_score <= 80 then 'Bagus'
    else 'Sangat Baik'
  end;

  insert into public.results (
    student_id, teacher_id, subject, package_id,
    score, correct_count, total_questions, category, extra_unlocked
  ) values (
    v_student.id, v_student.teacher_id, p_subject, p_package_id,
    v_score, v_correct, v_total, v_category, (v_score >= 90)
  );

  -- Buka paket ekstra otomatis jika nilai >= 90
  if v_score >= 90 and not ('ekstra' = any(v_student.allowed_packages)) then
    update public.profiles
    set allowed_packages = array_append(allowed_packages, 'ekstra')
    where id = v_student.id;
  end if;

  insert into public.notifications (
    teacher_id, student_id, subject, package_id, score, level, message
  ) values (
    v_student.teacher_id, v_student.id, p_subject, p_package_id, v_score, v_category,
    format('%s memperoleh %s poin (%s) pada paket %s.', v_student.name, v_score, v_category, p_package_id)
  );

  return jsonb_build_object(
    'score', v_score,
    'correct_count', v_correct,
    'total_questions', v_total,
    'category', v_category,
    'extra_unlocked', (v_score >= 90),
    'review', v_review
  );
end;
$$;

-- 7. Tabel Kode Undangan Pengajar (tersembunyi dari publik/siswa)
create table if not exists public.teacher_invite_codes (
  code text primary key,
  description text,
  is_active boolean default true,
  max_uses integer default 100,
  used_count integer default 0,
  created_at timestamptz default now()
);

alter table public.teacher_invite_codes enable row level security;

-- Contoh pengisian kode awal oleh Admin di SQL Editor:
-- insert into public.teacher_invite_codes (code, description, max_uses)
-- values ('GURU-2026-SMG', 'Kode Pendaftaran Pengajar Tahun Ajaran 2026', 50);

-- 8. Fungsi Pendaftaran Pengajar dengan Validasi Kode di Sisi Server
create or replace function public.register_teacher_with_code(
  p_code text,
  p_username text,
  p_name text,
  p_subject text,
  p_phone text
)
returns public.profiles
language plpgsql
security definer
as $$
declare
  v_uid uuid := auth.uid();
  v_invite public.teacher_invite_codes;
  v_profile public.profiles;
  v_tcode text;
begin
  if v_uid is null then
    raise exception 'Sesi belum aktif. Jika konfirmasi email aktif, silakan verifikasi email terlebih dahulu.';
  end if;

  select * into v_invite
  from public.teacher_invite_codes
  where code = trim(p_code) and is_active = true
  for update;

  if v_invite.code is null then
    raise exception 'Kode akses pengajar tidak valid atau sudah nonaktif.';
  end if;

  if v_invite.max_uses is not null and v_invite.used_count >= v_invite.max_uses then
    raise exception 'Kuota penggunaan kode akses pengajar sudah habis.';
  end if;

  update public.teacher_invite_codes
  set used_count = used_count + 1
  where code = v_invite.code;

  v_tcode := 'KLS-' || upper(substr(md5(v_uid::text || now()::text), 1, 6));

  insert into public.profiles (id, username, role, name, subject, phone, teacher_code)
  values (
    v_uid,
    trim(p_username),
    'pengajar',
    trim(p_name),
    coalesce(nullif(trim(p_subject), ''), 'Aljabar Dasar'),
    trim(p_phone),
    v_tcode
  )
  returning * into v_profile;

  return v_profile;
end;
$$;

-- 9. Fungsi Pendaftaran Siswa dengan Kode Kelas Pengajar
create or replace function public.register_student_with_code(
  p_teacher_code text,
  p_username text,
  p_name text,
  p_kelas text,
  p_phone text
)
returns public.profiles
language plpgsql
security definer
as $$
declare
  v_uid uuid := auth.uid();
  v_teacher public.profiles;
  v_profile public.profiles;
begin
  if v_uid is null then
    raise exception 'Sesi belum aktif. Jika konfirmasi email aktif, silakan verifikasi email terlebih dahulu.';
  end if;

  select * into v_teacher
  from public.profiles
  where role = 'pengajar'
    and upper(teacher_code) = upper(trim(p_teacher_code));

  if v_teacher.id is null then
    raise exception 'Kode Kelas / Pengajar tidak ditemukan. Minta kode yang benar kepada pengajar Anda.';
  end if;

  insert into public.profiles (id, username, role, name, subject, kelas, phone, teacher_id)
  values (
    v_uid,
    trim(p_username),
    'siswa',
    trim(p_name),
    v_teacher.subject,
    trim(p_kelas),
    trim(p_phone),
    v_teacher.id
  )
  returning * into v_profile;

  return v_profile;
end;
$$;

-- 10. Bucket & Kebijakan Storage untuk Media Soal
insert into storage.buckets (id, name, public)
values ('media-soal', 'media-soal', true)
on conflict (id) do nothing;

drop policy if exists "Publik membaca media soal" on storage.objects;
create policy "Publik membaca media soal"
  on storage.objects for select
  using (bucket_id = 'media-soal');

drop policy if exists "Pengajar mengunggah media soal" on storage.objects;
create policy "Pengajar mengunggah media soal"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'media-soal'
    and exists (
      select 1 from public.profiles
      where id = auth.uid() and role = 'pengajar'
    )
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "Pengajar menghapus media miliknya" on storage.objects;
create policy "Pengajar menghapus media miliknya"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'media-soal'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
