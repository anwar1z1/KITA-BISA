import { supabase } from '../lib/supabaseClient.js';

export async function signInWithEmail(email, password) {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return getCurrentProfile();
}

export async function registerTeacher({ email, password, inviteCode, name, subject, phone, username }) {
  const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({ email, password });
  if (signUpErr) throw signUpErr;

  if (!signUpData?.session) {
    throw new Error(
      'Akun dibuat, namun konfirmasi email Supabase masih aktif. Verifikasi email Anda atau matikan "Confirm email" di Dashboard Supabase Auth.'
    );
  }

  const { data, error: rpcErr } = await supabase.rpc('register_teacher_with_code', {
    p_code: inviteCode,
    p_username: username,
    p_name: name,
    p_subject: subject,
    p_phone: phone
  });
  if (rpcErr) throw rpcErr;
  return data;
}

export async function registerStudent({ email, password, teacherCode, name, kelas, phone, username }) {
  const { data: signUpData, error: signUpErr } = await supabase.auth.signUp({ email, password });
  if (signUpErr) throw signUpErr;

  if (!signUpData?.session) {
    throw new Error(
      'Akun dibuat, namun konfirmasi email Supabase masih aktif. Verifikasi email Anda atau matikan "Confirm email" di Dashboard Supabase Auth.'
    );
  }

  const { data, error: rpcErr } = await supabase.rpc('register_student_with_code', {
    p_teacher_code: teacherCode,
    p_username: username,
    p_name: name,
    p_kelas: kelas,
    p_phone: phone
  });
  if (rpcErr) throw rpcErr;
  return data;
}

export async function resetPassword(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin
  });
  if (error) throw error;
}

export async function getCurrentProfile() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();
  if (error) throw error;

  if (data?.role === 'siswa' && data.teacher_id) {
    const { data: teacher } = await supabase
      .from('profiles')
      .select('id, name, subject, teacher_code, package_descriptions')
      .eq('id', data.teacher_id)
      .single();
    if (teacher) {
      data.teacher_profile = teacher;
    }
  }

  return data;
}

export async function signOut() {
  await supabase.auth.signOut();
}
