import { supabase } from '../lib/supabaseClient.js';
import * as XLSX from 'xlsx';
import mammoth from 'mammoth';

export async function fetchMyStudents(teacherId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, name, kelas, phone, avatar_url, allowed_packages')
    .eq('role', 'siswa')
    .eq('teacher_id', teacherId)
    .order('name');
  if (error) throw error;
  return data || [];
}

export async function updateStudentPackages(studentId, allowedPackages) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ allowed_packages: allowedPackages })
    .eq('id', studentId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function fetchMyQuestions(teacherId, subject) {
  const { data, error } = await supabase
    .from('questions')
    .select('*')
    .eq('teacher_id', teacherId)
    .eq('subject', subject)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function uploadQuestionMedia(file, teacherId, folder = 'questions') {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
  const safePath = `${teacherId}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from('media-soal').upload(safePath, file);
  if (error) throw error;
  const { data } = supabase.storage.from('media-soal').getPublicUrl(safePath);
  return data.publicUrl;
}

export async function saveQuestion(payload) {
  const { data, error } = await supabase.from('questions').insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function updateQuestion(id, payload) {
  const { data, error } = await supabase.from('questions').update(payload).eq('id', id).select().single();
  if (error) throw error;
  return data;
}

export async function deleteQuestion(id) {
  const { error } = await supabase.from('questions').delete().eq('id', id);
  if (error) throw error;
}

export async function fetchTeacherResults(teacherId) {
  const { data, error } = await supabase
    .from('results')
    .select('*, student:profiles!results_student_id_fkey(name, kelas, phone)')
    .eq('teacher_id', teacherId)
    .order('score', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchNotifications(teacherId) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('teacher_id', teacherId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) throw error;
  return data || [];
}

export async function markAllNotificationsRead(teacherId) {
  const { error } = await supabase
    .from('notifications')
    .update({ is_read: true })
    .eq('teacher_id', teacherId)
    .eq('is_read', false);
  if (error) throw error;
}

export async function sendAdviceToStudent(teacherId, studentId, text) {
  const { data, error } = await supabase
    .from('advices')
    .insert({ teacher_id: teacherId, student_id: studentId, text })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateTeacherSettings(teacherId, { subject, package_descriptions }) {
  const { data, error } = await supabase
    .from('profiles')
    .update({ subject, package_descriptions })
    .eq('id', teacherId)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function parseDocxQuestions(file) {
  const arrayBuffer = await file.arrayBuffer();
  const { value } = await mammoth.extractRawText({ arrayBuffer });
  const lines = value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  const items = [];
  let current = null;
  let mode = 'question';

  for (const line of lines) {
    const qMatch = line.match(/^(\d+)[\.\)]\s*(.+)$/);
    if (qMatch && !line.match(/^[A-D][\.\)]/i)) {
      if (current && current.options.length >= 2) items.push(current);
      current = {
        question_text: qMatch[2].trim(),
        options: [],
        answer_index: 0,
        explanation: ''
      };
      mode = 'question';
      continue;
    }

    if (!current) continue;

    const optMatch = line.match(/^([A-D])[\.\)]\s*(.+)$/i);
    if (optMatch) {
      const idx = optMatch[1].toUpperCase().charCodeAt(0) - 65;
      current.options[idx] = optMatch[2].trim();
      mode = 'option';
      continue;
    }

    const keyMatch = line.match(/^Kunci\s*:\s*([A-D])/i);
    if (keyMatch) {
      current.answer_index = keyMatch[1].toUpperCase().charCodeAt(0) - 65;
      mode = 'key';
      continue;
    }

    const expMatch = line.match(/^Pembahasan\s*:\s*(.*)$/i);
    if (expMatch) {
      current.explanation = expMatch[1].trim();
      mode = 'explanation';
      continue;
    }

    if (mode === 'question') {
      current.question_text += ' ' + line;
    } else if (mode === 'explanation') {
      current.explanation = (current.explanation ? current.explanation + ' ' : '') + line;
    }
  }

  if (current && current.options.length >= 2) items.push(current);

  return items.map((it) => ({
    ...it,
    options: [0, 1, 2, 3].map((i) => it.options[i] || `Pilihan ${String.fromCharCode(65 + i)}`),
    explanation: it.explanation || 'Pembahasan belum diisi.'
  }));
}

export function exportResultsToExcel(results, subject) {
  const sorted = [...results].sort((a, b) => (b.score || 0) - (a.score || 0));
  const rows = sorted.map((r, idx) => ({
    Peringkat: idx + 1,
    Nama_Siswa: r.student?.name || '-',
    Kelas: r.student?.kelas || '-',
    Mata_Pelajaran: r.subject,
    Paket: r.package_id.toUpperCase(),
    Benar: r.correct_count,
    Total_Soal: r.total_questions,
    Nilai: r.score,
    Kategori: r.category,
    Tanggal: new Date(r.created_at).toLocaleString('id-ID')
  }));

  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Rekap Nilai');
  const slug = (subject || 'nilai').toLowerCase().replace(/[^a-z0-9]+/g, '_');
  XLSX.writeFile(wb, `rekap_nilai_${slug}.xlsx`);
}

export function buildWhatsAppUrl(phone, message) {
  let clean = String(phone || '').replace(/[^0-9]/g, '');
  if (!clean) return null;
  if (clean.startsWith('0')) clean = '62' + clean.slice(1);
  return `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
}
