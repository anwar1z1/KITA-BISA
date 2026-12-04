import { supabase } from '../lib/supabaseClient.js';

export async function fetchStudentQuestions(teacherId, subject, packageId) {
  const { data, error } = await supabase
    .from('student_questions_view')
    .select('*')
    .eq('teacher_id', teacherId)
    .eq('subject', subject)
    .eq('package_id', packageId);
  if (error) throw error;
  return data || [];
}

export async function submitQuizToServer(packageId, subject, answers) {
  const { data, error } = await supabase.rpc('submit_quiz_attempt', {
    p_package_id: packageId,
    p_subject: subject,
    p_answers: answers
  });
  if (error) throw error;
  return data;
}

export async function fetchMyResults(studentId) {
  const { data, error } = await supabase
    .from('results')
    .select('*')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function fetchMyAdvices(studentId) {
  const { data, error } = await supabase
    .from('advices')
    .select('*')
    .eq('student_id', studentId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}
