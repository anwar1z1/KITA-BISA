import './style.css';
import 'katex/dist/katex.min.css';
import { createIcons, icons } from 'lucide';
import Chart from 'chart.js/auto';
import { CLASS_OPTIONS, escapeHtml, renderMathInContainer } from './lib/security.js';
import {
  getCurrentProfile,
  registerStudent,
  registerTeacher,
  resetPassword,
  signInWithEmail,
  signOut
} from './services/authService.js';
import {
  fetchMyAdvices,
  fetchMyResults,
  fetchStudentQuestions,
  submitQuizToServer
} from './services/quizService.js';
import {
  buildWhatsAppUrl,
  deleteQuestion,
  exportResultsToExcel,
  fetchMyQuestions,
  fetchMyStudents,
  fetchNotifications,
  fetchTeacherResults,
  markAllNotificationsRead,
  parseDocxQuestions,
  saveQuestion,
  sendAdviceToStudent,
  updateQuestion,
  updateStudentPackages,
  updateTeacherSettings,
  uploadQuestionMedia
} from './services/teacherService.js';
import { generateQuestionVideoWebm } from './components/videoGenerator.js';

const root = document.getElementById('app-root');

const PACKAGES = [
  { id: 'pemula', label: 'Pemula', color: 'emerald' },
  { id: 'biasa', label: 'Biasa', color: 'indigo' },
  { id: 'lanjut', label: 'Lanjut', color: 'amber' },
  { id: 'ekstra', label: 'Ekstra', color: 'rose' }
];

const state = {
  authTab: 'login', // login | student | teacher | reset
  teacherTab: 'overview', // overview | questions | students | settings
  selectedPackage: 'pemula',
  editingQuestionId: null,
  fontScale: localStorage.getItem('kb_font') || 'md',
  darkMode: localStorage.getItem('kb_dark') === '1',
  quizSession: null, // { packageId, subject, questions, answers, currentIndex, result }
  chartInstance: null
};

function applyPreferences() {
  document.documentElement.classList.toggle('dark', state.darkMode);
  document.body.classList.remove('font-scale-sm', 'font-scale-md', 'font-scale-lg');
  document.body.classList.add(`font-scale-${state.fontScale}`);
}

function toYouTubeEmbedUrl(url) {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.hostname.includes('youtu.be')) {
      return `https://www.youtube.com/embed/${u.pathname.slice(1)}`;
    }
    if (u.hostname.includes('youtube.com')) {
      const v = u.searchParams.get('v');
      if (v) return `https://www.youtube.com/embed/${v}`;
      if (u.pathname.startsWith('/embed/')) return url;
    }
  } catch (e) {}
  return null;
}

function renderVideoBlock(videoUrl) {
  if (!videoUrl) return '';
  const embed = toYouTubeEmbedUrl(videoUrl);
  if (embed) {
    return `
      <div class="aspect-video w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-black">
        <iframe src="${escapeHtml(embed)}" class="w-full h-full" allowfullscreen loading="lazy"></iframe>
      </div>
    `;
  }
  return `
    <video controls class="w-full max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 bg-black">
      <source src="${escapeHtml(videoUrl)}" />
    </video>
  `;
}

function renderNavbar(profile) {
  return `
    <header class="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-30">
      <div class="flex items-center gap-2.5">
        <div class="w-9 h-9 rounded-xl bg-indigo-600 text-white font-extrabold flex items-center justify-center text-sm">KB</div>
        <div>
          <div class="font-extrabold text-slate-900 dark:text-white leading-tight">Kita Berprestasi</div>
          ${profile ? `<div class="text-xs text-slate-500 dark:text-slate-400">${escapeHtml(profile.role.toUpperCase())} • ${escapeHtml(profile.subject || '')}</div>` : '<div class="text-xs text-slate-500">Portal Belajar & Evaluasi</div>'}
        </div>
      </div>

      <div class="flex items-center gap-2 flex-wrap">
        <div class="inline-flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5 text-xs font-semibold">
          ${['sm', 'md', 'lg']
            .map(
              (sz) => `
            <button type="button" data-font="${sz}" class="btn-font px-2 py-1 rounded-md ${state.fontScale === sz ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm' : 'text-slate-600 dark:text-slate-300'}">
              ${sz === 'sm' ? 'Kecil' : sz === 'md' ? 'Sedang' : 'Besar'}
            </button>`
            )
            .join('')}
        </div>
        <button type="button" id="btn-toggle-dark" class="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
          <i data-lucide="${state.darkMode ? 'sun' : 'moon'}" class="w-3.5 h-3.5"></i>
          <span>${state.darkMode ? 'Terang' : 'Gelap'}</span>
        </button>
        ${
          profile
            ? `
          <span class="text-xs sm:text-sm font-semibold text-slate-700 dark:text-slate-200 px-2">${escapeHtml(profile.name)}</span>
          <button type="button" id="btn-prod-logout" class="px-3 py-1.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-300 text-xs font-bold hover:bg-rose-100">Keluar</button>
        `
            : ''
        }
      </div>
    </header>
  `;
}

function bindGlobalNavEvents(onRefresh) {
  document.querySelectorAll('.btn-font').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.fontScale = btn.dataset.font;
      localStorage.setItem('kb_font', state.fontScale);
      applyPreferences();
      onRefresh();
    });
  });

  const darkBtn = document.getElementById('btn-toggle-dark');
  if (darkBtn) {
    darkBtn.addEventListener('click', () => {
      state.darkMode = !state.darkMode;
      localStorage.setItem('kb_dark', state.darkMode ? '1' : '0');
      applyPreferences();
      onRefresh();
    });
  }

  const logoutBtn = document.getElementById('btn-prod-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      state.quizSession = null;
      await signOut();
      boot();
    });
  }
}

function renderAuthScreen() {
  root.innerHTML = `
    ${renderNavbar(null)}
    <main class="flex-1 flex items-center justify-center p-4 sm:p-6">
      <div class="bg-white dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 shadow-lg max-w-md w-full p-6 sm:p-8 space-y-5">
        <div>
          <h1 class="text-2xl font-extrabold text-slate-900 dark:text-white">Masuk atau Daftar</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">Gunakan akun siswa atau pengajar untuk mengakses bank soal dan evaluasi.</p>
        </div>

        <div class="grid grid-cols-3 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold gap-1">
          <button type="button" id="tab-login" class="py-2 rounded-lg ${state.authTab === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}">Masuk</button>
          <button type="button" id="tab-student" class="py-2 rounded-lg ${state.authTab === 'student' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}">Daftar Siswa</button>
          <button type="button" id="tab-teacher" class="py-2 rounded-lg ${state.authTab === 'teacher' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'}">Daftar Pengajar</button>
        </div>

        ${
          state.authTab === 'login'
            ? `
          <form id="prod-login-form" class="space-y-4">
            <div>
              <label class="block text-xs font-semibold mb-1">Email</label>
              <input id="login-email" type="email" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" placeholder="nama@sekolah.sch.id" />
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Password</label>
              <input id="login-pass" type="password" required class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            </div>
            <div id="login-err" class="hidden text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 p-2.5 rounded-lg"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm">Masuk</button>
            <button type="button" id="btn-to-reset" class="w-full text-xs text-indigo-600 dark:text-indigo-400 hover:underline">Lupa password?</button>
          </form>
        `
            : state.authTab === 'reset'
              ? `
          <form id="prod-reset-form" class="space-y-4">
            <p class="text-xs text-slate-600 dark:text-slate-300">Masukkan email terdaftar untuk menerima tautan pengaturan ulang password.</p>
            <input id="reset-email" type="email" required placeholder="Email akun Anda" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <div id="reset-msg" class="hidden text-xs p-2.5 rounded-lg"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm">Kirim Tautan Reset</button>
            <button type="button" id="btn-back-login" class="w-full text-xs text-slate-500 hover:underline">Kembali ke halaman masuk</button>
          </form>
        `
              : state.authTab === 'student'
                ? `
          <form id="prod-student-form" class="space-y-3">
            <input id="stu-name" type="text" required placeholder="Nama Lengkap Siswa" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <select id="stu-kelas" required class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm">
              <option value="">-- Pilih Kelas --</option>
              ${CLASS_OPTIONS.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join('')}
            </select>
            <input id="stu-phone" type="text" required placeholder="No. WhatsApp Orang Tua (cth: 0812...)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="stu-username" type="text" required placeholder="Username (tanpa spasi)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="stu-email" type="email" required placeholder="Email Siswa" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="stu-pass" type="password" required minlength="6" placeholder="Password (min. 6 karakter)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="stu-tcode" type="text" required placeholder="Kode Kelas Pengajar (cth: KLS-XXXXXX)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm uppercase" />
            <div id="stu-err" class="hidden text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 p-2.5 rounded-lg"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm">Daftar Sebagai Siswa</button>
          </form>
        `
                : `
          <form id="prod-reg-form" class="space-y-3">
            <input id="reg-name" type="text" required placeholder="Nama Lengkap & Gelar" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-subject" type="text" required placeholder="Mata Pelajaran (cth: Matematika)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-phone" type="text" required placeholder="No. HP / WhatsApp Pengajar" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-username" type="text" required placeholder="Username (tanpa spasi)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-email" type="email" required placeholder="Email Pengajar" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-pass" type="password" required minlength="6" placeholder="Password (min. 6 karakter)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <input id="reg-code" type="password" required placeholder="Kode Undangan Pengajar (dari Admin)" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            <div id="reg-err" class="hidden text-xs text-rose-600 bg-rose-50 dark:bg-rose-950/50 p-2.5 rounded-lg"></div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm">Daftar Pengajar</button>
          </form>
        `
        }

        <p class="text-[11px] text-center text-slate-400 pt-2 border-t border-slate-100 dark:border-slate-800">
          Data akun dan nilai disimpan aman di Supabase dengan enkripsi dan Row-Level Security (RLS).
        </p>
      </div>
    </main>
  `;

  bindGlobalNavEvents(renderAuthScreen);

  document.getElementById('tab-login').addEventListener('click', () => { state.authTab = 'login'; renderAuthScreen(); });
  document.getElementById('tab-student').addEventListener('click', () => { state.authTab = 'student'; renderAuthScreen(); });
  document.getElementById('tab-teacher').addEventListener('click', () => { state.authTab = 'teacher'; renderAuthScreen(); });

  const toReset = document.getElementById('btn-to-reset');
  if (toReset) toReset.addEventListener('click', () => { state.authTab = 'reset'; renderAuthScreen(); });
  const backLogin = document.getElementById('btn-back-login');
  if (backLogin) backLogin.addEventListener('click', () => { state.authTab = 'login'; renderAuthScreen(); });

  const loginForm = document.getElementById('prod-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('login-err');
      try {
        await signInWithEmail(
          document.getElementById('login-email').value.trim(),
          document.getElementById('login-pass').value
        );
        boot();
      } catch (err) {
        errEl.textContent = err.message || 'Gagal masuk.';
        errEl.classList.remove('hidden');
      }
    });
  }

  const resetForm = document.getElementById('prod-reset-form');
  if (resetForm) {
    resetForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msgEl = document.getElementById('reset-msg');
      try {
        await resetPassword(document.getElementById('reset-email').value.trim());
        msgEl.className = 'text-xs p-2.5 rounded-lg bg-emerald-50 text-emerald-700';
        msgEl.textContent = 'Tautan reset password telah dikirim ke email Anda.';
      } catch (err) {
        msgEl.className = 'text-xs p-2.5 rounded-lg bg-rose-50 text-rose-600';
        msgEl.textContent = err.message || 'Gagal mengirim tautan reset.';
      }
    });
  }

  const studentForm = document.getElementById('prod-student-form');
  if (studentForm) {
    studentForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('stu-err');
      try {
        await registerStudent({
          name: document.getElementById('stu-name').value.trim(),
          kelas: document.getElementById('stu-kelas').value,
          phone: document.getElementById('stu-phone').value.trim(),
          username: document.getElementById('stu-username').value.trim(),
          email: document.getElementById('stu-email').value.trim(),
          password: document.getElementById('stu-pass').value,
          teacherCode: document.getElementById('stu-tcode').value.trim()
        });
        boot();
      } catch (err) {
        errEl.textContent = err.message || 'Pendaftaran siswa gagal.';
        errEl.classList.remove('hidden');
      }
    });
  }

  const regForm = document.getElementById('prod-reg-form');
  if (regForm) {
    regForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('reg-err');
      try {
        await registerTeacher({
          name: document.getElementById('reg-name').value.trim(),
          subject: document.getElementById('reg-subject').value.trim(),
          phone: document.getElementById('reg-phone').value.trim(),
          username: document.getElementById('reg-username').value.trim(),
          email: document.getElementById('reg-email').value.trim(),
          password: document.getElementById('reg-pass').value,
          inviteCode: document.getElementById('reg-code').value.trim()
        });
        boot();
      } catch (err) {
        errEl.textContent = err.message || 'Pendaftaran gagal. Periksa kode undangan pengajar.';
        errEl.classList.remove('hidden');
      }
    });
  }

  createIcons({ icons });
}

async function renderTeacherDashboard(profile) {
  const [students, questions, results, notifications] = await Promise.all([
    fetchMyStudents(profile.id),
    fetchMyQuestions(profile.id, profile.subject),
    fetchTeacherResults(profile.id),
    fetchNotifications(profile.id)
  ]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;
  const avgScore = results.length
    ? Math.round(results.reduce((acc, r) => acc + (r.score || 0), 0) / results.length)
    : 0;
  const pkgDescriptions = profile.package_descriptions || {};

  const filteredQuestions = questions.filter((q) => q.package_id === state.selectedPackage);
  const editingQ = state.editingQuestionId
    ? questions.find((q) => q.id === state.editingQuestionId)
    : null;

  root.innerHTML = `
    ${renderNavbar(profile)}
    <main class="max-w-6xl mx-auto w-full p-4 sm:p-6 space-y-6">
      <div class="bg-indigo-600 text-white rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div class="text-xs uppercase tracking-wider text-indigo-100 font-semibold">Kode Kelas Untuk Siswa</div>
          <div class="text-2xl font-extrabold tracking-wide mt-0.5">${escapeHtml(profile.teacher_code || 'BELUM-ADA')}</div>
          <p class="text-xs text-indigo-100 mt-1">Bagikan kode ini kepada siswa saat mereka mendaftar di tab "Daftar Siswa".</p>
        </div>
        <button type="button" id="btn-copy-code" class="px-4 py-2 rounded-xl bg-white text-indigo-700 font-bold text-xs hover:bg-indigo-50">Salin Kode Kelas</button>
      </div>

      <div class="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        ${[
          { id: 'overview', label: `Ringkasan${unreadCount ? ` (${unreadCount})` : ''}` },
          { id: 'questions', label: `Bank Soal (${questions.length})` },
          { id: 'students', label: `Siswa & Nilai (${students.length})` },
          { id: 'settings', label: 'Pengaturan Paket' }
        ]
          .map(
            (t) => `
          <button type="button" data-ttab="${t.id}" class="btn-ttab px-4 py-2 rounded-xl text-xs sm:text-sm font-bold ${state.teacherTab === t.id ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'}">
            ${escapeHtml(t.label)}
          </button>`
          )
          .join('')}
      </div>

      ${
        state.teacherTab === 'overview'
          ? `
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500">Total Siswa</div>
            <div class="text-2xl font-extrabold mt-1">${students.length}</div>
          </div>
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500">Total Soal (${escapeHtml(profile.subject)})</div>
            <div class="text-2xl font-extrabold mt-1">${questions.length}</div>
          </div>
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500">Total Pengerjaan</div>
            <div class="text-2xl font-extrabold mt-1">${results.length}</div>
          </div>
          <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800">
            <div class="text-xs text-slate-500">Rata-Rata Nilai</div>
            <div class="text-2xl font-extrabold mt-1">${avgScore}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800">
            <h3 class="font-bold text-sm mb-3">Distribusi Kategori Nilai</h3>
            <canvas id="teacher-score-chart" height="200"></canvas>
          </div>
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-sm">Notifikasi Terbaru</h3>
              ${unreadCount ? '<button type="button" id="btn-read-notif" class="text-xs text-indigo-600 font-semibold hover:underline">Tandai semua dibaca</button>' : ''}
            </div>
            <div class="space-y-2 max-h-64 overflow-y-auto">
              ${
                notifications.length
                  ? notifications
                      .map(
                        (n) => `
                  <div class="p-3 rounded-xl text-xs ${n.is_read ? 'bg-slate-50 dark:bg-slate-800/50' : 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800'}">
                    <div class="font-semibold">${escapeHtml(n.message)}</div>
                    <div class="text-slate-400 mt-0.5">${new Date(n.created_at).toLocaleString('id-ID')}</div>
                  </div>`
                      )
                      .join('')
                  : '<p class="text-xs text-slate-400">Belum ada notifikasi pengerjaan kuis.</p>'
              }
            </div>
          </div>
        </div>
      `
          : state.teacherTab === 'questions'
            ? `
        <div class="space-y-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="flex flex-wrap gap-2">
              ${PACKAGES.map(
                (p) => `
                <button type="button" data-pkg="${p.id}" class="btn-pkg px-3.5 py-1.5 rounded-xl text-xs font-bold ${state.selectedPackage === p.id ? 'bg-indigo-600 text-white' : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800'}">
                  ${p.label} (${questions.filter((q) => q.package_id === p.id).length})
                </button>`
              ).join('')}
            </div>

            <label class="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer">
              Impor Soal Word (.docx)
              <input type="file" id="input-docx" accept=".docx" class="hidden" />
            </label>
          </div>

          <form id="form-question" class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-sm">${editingQ ? 'Edit Soal' : `Tambah Soal (${state.selectedPackage.toUpperCase()})`}</h3>
              ${editingQ ? '<button type="button" id="btn-cancel-edit" class="text-xs text-rose-600 font-semibold">Batal Edit</button>' : ''}
            </div>
            <textarea id="q-text" rows="3" required placeholder="Tulis pertanyaan (mendukung LaTeX: $x^2 + 2x = 0$)" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm">${escapeHtml(editingQ?.question_text || '')}</textarea>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              ${[0, 1, 2, 3]
                .map(
                  (idx) => `
                <input id="q-opt-${idx}" type="text" required placeholder="Pilihan ${String.fromCharCode(65 + idx)}" value="${escapeHtml(editingQ?.options?.[idx] || '')}" class="px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />`
                )
                .join('')}
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Kunci Jawaban</label>
                <select id="q-ans" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm">
                  ${[0, 1, 2, 3]
                    .map((idx) => `<option value="${idx}" ${editingQ?.answer_index === idx ? 'selected' : ''}>Pilihan ${String.fromCharCode(65 + idx)}</option>`)
                    .join('')}
                </select>
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Link Video YouTube / MP4 (Opsional, hemat kuota)</label>
                <input id="q-video" type="url" placeholder="https://youtube.com/watch?v=..." value="${escapeHtml(editingQ?.video_url || '')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
              </div>
            </div>
            <textarea id="q-exp" rows="2" required placeholder="Pembahasan jawaban" class="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm">${escapeHtml(editingQ?.explanation || '')}</textarea>
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3 flex-wrap">
                <label class="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Gambar Soal: <input type="file" id="q-image-file" accept="image/*" class="text-xs ml-1" />
                </label>
                <button type="button" id="btn-gen-webm" class="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold">Buat Video .webm</button>
              </div>
              <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">
                ${editingQ ? 'Simpan Perubahan' : 'Simpan Soal'}
              </button>
            </div>
          </form>

          <div class="space-y-3">
            ${
              filteredQuestions.length
                ? filteredQuestions
                    .map(
                      (q, i) => `
                <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2">
                  <div class="flex items-start justify-between gap-3">
                    <div class="font-semibold text-sm">${i + 1}. ${escapeHtml(q.question_text)}</div>
                    <div class="flex gap-2 shrink-0">
                      <button type="button" data-edit="${q.id}" class="btn-edit-q text-xs font-bold text-indigo-600 hover:underline">Edit</button>
                      <button type="button" data-del="${q.id}" class="btn-del-q text-xs font-bold text-rose-600 hover:underline">Hapus</button>
                    </div>
                  </div>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                    ${(q.options || [])
                      .map(
                        (opt, idx) => `
                      <div class="px-2.5 py-1.5 rounded-lg ${idx === q.answer_index ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold' : 'bg-slate-50 dark:bg-slate-800'}">
                        ${String.fromCharCode(65 + idx)}. ${escapeHtml(opt)}
                      </div>`
                      )
                      .join('')}
                  </div>
                  <div class="text-xs text-slate-500 dark:text-slate-400"><strong>Pembahasan:</strong> ${escapeHtml(q.explanation)}</div>
                </div>`
                    )
                    .join('')
                : '<div class="text-sm text-slate-400 text-center py-8">Belum ada soal pada paket ini.</div>'
            }
          </div>
        </div>
      `
            : state.teacherTab === 'students'
              ? `
        <div class="space-y-6">
          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <h3 class="font-bold text-sm">Daftar Siswa & Akses Paket</h3>
            ${
              students.length
                ? `
              <div class="overflow-x-auto">
                <table class="w-full text-xs text-left">
                  <thead class="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th class="py-2 pr-3">Nama</th>
                      <th class="py-2 pr-3">Kelas</th>
                      <th class="py-2 pr-3">No. WA Ortu</th>
                      <th class="py-2 pr-3">Paket Terbuka</th>
                      <th class="py-2">Kirim Saran</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${students
                      .map(
                        (s) => `
                      <tr>
                        <td class="py-2.5 pr-3 font-semibold">${escapeHtml(s.name)}</td>
                        <td class="py-2.5 pr-3">${escapeHtml(s.kelas || '-')}</td>
                        <td class="py-2.5 pr-3">${escapeHtml(s.phone || '-')}</td>
                        <td class="py-2.5 pr-3">
                          <div class="flex flex-wrap gap-1.5">
                            ${PACKAGES.map((p) => {
                              const checked = (s.allowed_packages || []).includes(p.id);
                              return `
                                <label class="inline-flex items-center gap-1 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded">
                                  <input type="checkbox" class="chk-pkg" data-stu="${s.id}" data-pkg="${p.id}" ${checked ? 'checked' : ''} />
                                  <span>${p.label}</span>
                                </label>`;
                            }).join('')}
                          </div>
                        </td>
                        <td class="py-2.5">
                          <button type="button" data-advice="${s.id}" data-name="${escapeHtml(s.name)}" class="btn-send-advice px-2.5 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-300 font-semibold">Tulis Saran</button>
                        </td>
                      </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>`
                : '<p class="text-xs text-slate-400">Belum ada siswa yang mendaftar menggunakan Kode Kelas Anda.</p>'
            }
          </div>

          <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div class="flex items-center justify-between flex-wrap gap-2">
              <h3 class="font-bold text-sm">Rekap Nilai (Tertinggi ke Terendah)</h3>
              <button type="button" id="btn-export-xlsx" class="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Ekspor Excel (.xlsx)</button>
            </div>
            ${
              results.length
                ? `
              <div class="overflow-x-auto">
                <table class="w-full text-xs text-left">
                  <thead class="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                    <tr>
                      <th class="py-2 pr-3">Siswa</th>
                      <th class="py-2 pr-3">Kelas</th>
                      <th class="py-2 pr-3">Paket</th>
                      <th class="py-2 pr-3">Nilai</th>
                      <th class="py-2 pr-3">Kategori</th>
                      <th class="py-2">Laporan Ortu</th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                    ${results
                      .map((r) => {
                        const waMsg = `Halo Bapak/Ibu Wali Murid dari ${r.student?.name || 'Siswa'}, hasil evaluasi ${r.subject} paket ${r.package_id.toUpperCase()} memperoleh nilai ${r.score} (${r.category}).`;
                        const waUrl = buildWhatsAppUrl(r.student?.phone, waMsg);
                        return `
                          <tr>
                            <td class="py-2.5 pr-3 font-semibold">${escapeHtml(r.student?.name || '-')}</td>
                            <td class="py-2.5 pr-3">${escapeHtml(r.student?.kelas || '-')}</td>
                            <td class="py-2.5 pr-3 uppercase font-bold">${escapeHtml(r.package_id)}</td>
                            <td class="py-2.5 pr-3 font-extrabold text-indigo-600">${r.score}</td>
                            <td class="py-2.5 pr-3">${escapeHtml(r.category)}</td>
                            <td class="py-2.5">
                              ${waUrl ? `<a href="${escapeHtml(waUrl)}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 font-semibold hover:underline">Kirim WA</a>` : '<span class="text-slate-400">-</span>'}
                            </td>
                          </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
                : '<p class="text-xs text-slate-400">Belum ada hasil nilai masuk.</p>'
            }
          </div>
        </div>
      `
              : `
        <form id="form-settings" class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-w-2xl">
          <h3 class="font-bold text-sm">Pengaturan Mata Pelajaran & Deskripsi Paket</h3>
          <div>
            <label class="block text-xs font-semibold mb-1">Mata Pelajaran Aktif</label>
            <input id="set-subject" type="text" required value="${escapeHtml(profile.subject || '')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
          </div>
          ${PACKAGES.map(
            (p) => `
            <div>
              <label class="block text-xs font-semibold mb-1">Deskripsi Paket ${p.label}</label>
              <input id="set-desc-${p.id}" type="text" value="${escapeHtml(pkgDescriptions[p.id] || '')}" class="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 dark:bg-slate-800 text-sm" />
            </div>`
          ).join('')}
          <button type="submit" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold">Simpan Pengaturan</button>
        </form>
      `
      }
    </main>
  `;

  bindGlobalNavEvents(() => renderTeacherDashboard(profile));

  document.getElementById('btn-copy-code').addEventListener('click', async () => {
    await navigator.clipboard.writeText(profile.teacher_code || '');
    alert('Kode Kelas disalin: ' + profile.teacher_code);
  });

  document.querySelectorAll('.btn-ttab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.teacherTab = btn.dataset.ttab;
      renderTeacherDashboard(profile);
    });
  });

  if (state.teacherTab === 'overview') {
    const chartEl = document.getElementById('teacher-score-chart');
    if (chartEl) {
      if (state.chartInstance) state.chartInstance.destroy();
      const counts = {
        'Kurang Baik': results.filter((r) => r.category === 'Kurang Baik').length,
        Bagus: results.filter((r) => r.category === 'Bagus').length,
        'Sangat Baik': results.filter((r) => r.category === 'Sangat Baik').length
      };
      state.chartInstance = new Chart(chartEl, {
        type: 'bar',
        data: {
          labels: Object.keys(counts),
          datasets: [
            {
              label: 'Jumlah Pengerjaan',
              data: Object.values(counts),
              backgroundColor: ['#f43f5e', '#f59e0b', '#10b981'],
              borderRadius: 8
            }
          ]
        },
        options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
      });
    }

    const readBtn = document.getElementById('btn-read-notif');
    if (readBtn) {
      readBtn.addEventListener('click', async () => {
        await markAllNotificationsRead(profile.id);
        renderTeacherDashboard(profile);
      });
    }
  }

  if (state.teacherTab === 'questions') {
    document.querySelectorAll('.btn-pkg').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedPackage = btn.dataset.pkg;
        state.editingQuestionId = null;
        renderTeacherDashboard(profile);
      });
    });

    const cancelEdit = document.getElementById('btn-cancel-edit');
    if (cancelEdit) {
      cancelEdit.addEventListener('click', () => {
        state.editingQuestionId = null;
        renderTeacherDashboard(profile);
      });
    }

    document.querySelectorAll('.btn-edit-q').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editingQuestionId = btn.dataset.edit;
        renderTeacherDashboard(profile);
      });
    });

    document.querySelectorAll('.btn-del-q').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!confirm('Hapus soal ini?')) return;
        await deleteQuestion(btn.dataset.del);
        renderTeacherDashboard(profile);
      });
    });

    const docxInput = document.getElementById('input-docx');
    if (docxInput) {
      docxInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const parsed = await parseDocxQuestions(file);
          if (!parsed.length) {
            alert('Tidak ada soal yang terbaca. Pastikan format nomor 1., A.-D., Kunci:, dan Pembahasan:.');
            return;
          }
          for (const item of parsed) {
            await saveQuestion({
              teacher_id: profile.id,
              subject: profile.subject,
              package_id: state.selectedPackage,
              ...item
            });
          }
          alert(`Berhasil mengimpor ${parsed.length} soal ke paket ${state.selectedPackage.toUpperCase()}.`);
          renderTeacherDashboard(profile);
        } catch (err) {
          alert('Gagal mengimpor .docx: ' + err.message);
        }
      });
    }

    const genWebmBtn = document.getElementById('btn-gen-webm');
    if (genWebmBtn) {
      genWebmBtn.addEventListener('click', async () => {
        const qText = document.getElementById('q-text').value.trim();
        if (!qText) return alert('Isi teks soal terlebih dahulu.');
        const opts = [0, 1, 2, 3].map((i) => document.getElementById(`q-opt-${i}`).value.trim());
        genWebmBtn.disabled = true;
        genWebmBtn.textContent = 'Merekam .webm (~5 dtk)...';
        try {
          const blob = await generateQuestionVideoWebm({
            subject: profile.subject,
            packageId: state.selectedPackage,
            questionText: qText,
            options: opts
          });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `soal_${state.selectedPackage}.webm`;
          a.click();
          URL.revokeObjectURL(url);
        } catch (err) {
          alert(err.message);
        } finally {
          genWebmBtn.disabled = false;
          genWebmBtn.textContent = 'Buat Video .webm';
        }
      });
    }

    document.getElementById('form-question').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        let imageUrl = editingQ?.image_url || null;
        const imgFile = document.getElementById('q-image-file').files?.[0];
        if (imgFile) {
          imageUrl = await uploadQuestionMedia(imgFile, profile.id, 'images');
        }

        const payload = {
          teacher_id: profile.id,
          subject: profile.subject,
          package_id: state.selectedPackage,
          question_text: document.getElementById('q-text').value.trim(),
          options: [0, 1, 2, 3].map((i) => document.getElementById(`q-opt-${i}`).value.trim()),
          answer_index: Number(document.getElementById('q-ans').value),
          explanation: document.getElementById('q-exp').value.trim(),
          video_url: document.getElementById('q-video').value.trim() || null,
          image_url: imageUrl
        };

        if (editingQ) {
          await updateQuestion(editingQ.id, payload);
          state.editingQuestionId = null;
        } else {
          await saveQuestion(payload);
        }
        renderTeacherDashboard(profile);
      } catch (err) {
        alert('Gagal menyimpan soal: ' + err.message);
      }
    });
  }

  if (state.teacherTab === 'students') {
    document.querySelectorAll('.chk-pkg').forEach((chk) => {
      chk.addEventListener('change', async () => {
        const stuId = chk.dataset.stu;
        const allBoxes = [...document.querySelectorAll(`.chk-pkg[data-stu="${stuId}"]`)];
        const allowed = allBoxes.filter((b) => b.checked).map((b) => b.dataset.pkg);
        await updateStudentPackages(stuId, allowed);
      });
    });

    document.querySelectorAll('.btn-send-advice').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const text = prompt(`Tulis saran pembelajaran untuk ${btn.dataset.name}:`);
        if (!text || !text.trim()) return;
        await sendAdviceToStudent(profile.id, btn.dataset.advice, text.trim());
        alert('Saran berhasil dikirim ke siswa.');
      });
    });

    const expBtn = document.getElementById('btn-export-xlsx');
    if (expBtn) {
      expBtn.addEventListener('click', () => exportResultsToExcel(results, profile.subject));
    }
  }

  if (state.teacherTab === 'settings') {
    document.getElementById('form-settings').addEventListener('submit', async (e) => {
      e.preventDefault();
      const subject = document.getElementById('set-subject').value.trim();
      const package_descriptions = {};
      PACKAGES.forEach((p) => {
        package_descriptions[p.id] = document.getElementById(`set-desc-${p.id}`).value.trim();
      });
      await updateTeacherSettings(profile.id, { subject, package_descriptions });
      alert('Pengaturan berhasil disimpan.');
      boot();
    });
  }

  renderMathInContainer(root);
  createIcons({ icons });
}

async function renderStudentDashboard(profile) {
  const teacher = profile.teacher_profile;
  const activeSubject = teacher?.subject || profile.subject || 'Aljabar Dasar';
  const pkgDescs = teacher?.package_descriptions || {};

  if (state.quizSession) {
    const qs = state.quizSession;
    if (qs.result) {
      const reviewMap = new Map((qs.result.review || []).map((r) => [r.question_id, r]));
      root.innerHTML = `
        ${renderNavbar(profile)}
        <main class="max-w-3xl mx-auto w-full p-4 sm:p-6 space-y-6">
          <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <div class="text-xs font-bold uppercase text-indigo-600">Hasil Evaluasi • ${escapeHtml(qs.packageId.toUpperCase())}</div>
            <div class="text-5xl font-extrabold">${qs.result.score}</div>
            <div class="inline-block px-3 py-1 rounded-full text-xs font-bold bg-indigo-50 dark:bg-indigo-950 text-indigo-700 dark:text-indigo-300">
              ${escapeHtml(qs.result.category)} (${qs.result.correct_count}/${qs.result.total_questions} benar)
            </div>
            ${qs.result.extra_unlocked ? '<p class="text-xs font-semibold text-emerald-600">Selamat! Nilai >= 90, Paket Ekstra kini terbuka.</p>' : ''}
            <div>
              <button type="button" id="btn-finish-review" class="mt-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Kembali ke Beranda Siswa</button>
            </div>
          </div>

          <div class="space-y-3">
            <h3 class="font-bold text-sm">Pembahasan Soal</h3>
            ${qs.questions
              .map((q, idx) => {
                const rev = reviewMap.get(q.id);
                const isRight = rev && rev.selected_index === rev.correct_index;
                return `
                  <div class="bg-white dark:bg-slate-900 p-4 rounded-2xl border ${isRight ? 'border-emerald-200 dark:border-emerald-800' : 'border-rose-200 dark:border-rose-800'} space-y-2">
                    <div class="font-semibold text-sm">${idx + 1}. ${escapeHtml(q.question_text)}</div>
                    <div class="text-xs">
                      Jawaban Anda: <strong>${rev ? String.fromCharCode(65 + rev.selected_index) : '-'}</strong> •
                      Kunci: <strong class="text-emerald-600">${rev ? String.fromCharCode(65 + rev.correct_index) : '-'}</strong>
                    </div>
                    <div class="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl">
                      <strong>Pembahasan:</strong> ${escapeHtml(rev?.explanation || '')}
                    </div>
                  </div>`;
              })
              .join('')}
          </div>
        </main>
      `;

      bindGlobalNavEvents(() => renderStudentDashboard(profile));
      document.getElementById('btn-finish-review').addEventListener('click', () => {
        state.quizSession = null;
        boot();
      });
      renderMathInContainer(root);
      createIcons({ icons });
      return;
    }

    const q = qs.questions[qs.currentIndex];
    const selected = qs.answers[q.id];

    root.innerHTML = `
      ${renderNavbar(profile)}
      <main class="max-w-3xl mx-auto w-full p-4 sm:p-6 space-y-5">
        <div class="flex items-center justify-between">
          <div class="text-xs font-bold uppercase text-indigo-600">Paket ${escapeHtml(qs.packageId)} • Soal ${qs.currentIndex + 1} / ${qs.questions.length}</div>
          <button type="button" id="btn-quit-quiz" class="text-xs text-rose-600 font-semibold">Keluar Kuis</button>
        </div>

        <div class="bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-200 dark:border-slate-800 space-y-4">
          ${q.image_url ? `<img src="${escapeHtml(q.image_url)}" alt="Gambar soal" class="max-h-72 rounded-xl border border-slate-200 dark:border-slate-700 mx-auto" />` : ''}
          ${renderVideoBlock(q.video_url)}
          <div class="text-base font-semibold leading-relaxed">${escapeHtml(q.question_text)}</div>
          <div class="space-y-2.5">
            ${(q.options || [])
              .map(
                (opt, idx) => `
              <button type="button" data-opt="${idx}" class="btn-opt w-full text-left px-4 py-3 rounded-xl border text-sm font-medium transition ${selected === idx ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-bold' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'}">
                ${String.fromCharCode(65 + idx)}. ${escapeHtml(opt)}
              </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="flex items-center justify-between">
          <button type="button" id="btn-prev-q" ${qs.currentIndex === 0 ? 'disabled' : ''} class="px-4 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold disabled:opacity-40">Sebelumnya</button>
          ${
            qs.currentIndex < qs.questions.length - 1
              ? '<button type="button" id="btn-next-q" class="px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-bold">Selanjutnya</button>'
              : '<button type="button" id="btn-submit-quiz" class="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold">Kumpulkan Jawaban</button>'
          }
        </div>
      </main>
    `;

    bindGlobalNavEvents(() => renderStudentDashboard(profile));
    document.getElementById('btn-quit-quiz').addEventListener('click', () => {
      if (confirm('Batalkan pengerjaan kuis ini?')) {
        state.quizSession = null;
        renderStudentDashboard(profile);
      }
    });
    document.querySelectorAll('.btn-opt').forEach((btn) => {
      btn.addEventListener('click', () => {
        qs.answers[q.id] = Number(btn.dataset.opt);
        renderStudentDashboard(profile);
      });
    });
    document.getElementById('btn-prev-q').addEventListener('click', () => {
      if (qs.currentIndex > 0) {
        qs.currentIndex -= 1;
        renderStudentDashboard(profile);
      }
    });
    const nextBtn = document.getElementById('btn-next-q');
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        qs.currentIndex += 1;
        renderStudentDashboard(profile);
      });
    }
    const submitBtn = document.getElementById('btn-submit-quiz');
    if (submitBtn) {
      submitBtn.addEventListener('click', async () => {
        const payload = qs.questions.map((item) => ({
          question_id: item.id,
          selected: qs.answers[item.id] ?? -1
        }));
        submitBtn.disabled = true;
        submitBtn.textContent = 'Menilai...';
        try {
          qs.result = await submitQuizToServer(qs.packageId, qs.subject, payload);
          renderStudentDashboard(profile);
        } catch (err) {
          alert('Gagal mengirim jawaban: ' + err.message);
          submitBtn.disabled = false;
          submitBtn.textContent = 'Kumpulkan Jawaban';
        }
      });
    }

    renderMathInContainer(root);
    createIcons({ icons });
    return;
  }

  const [results, advices] = await Promise.all([
    fetchMyResults(profile.id),
    fetchMyAdvices(profile.id)
  ]);

  root.innerHTML = `
    ${renderNavbar(profile)}
    <main class="max-w-5xl mx-auto w-full p-4 sm:p-6 space-y-6">
      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 class="text-lg font-extrabold">Halo, ${escapeHtml(profile.name)}!</h2>
          <p class="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Kelas: ${escapeHtml(profile.kelas || '-')} • Pengajar: ${escapeHtml(teacher?.name || '-')} • Mapel: ${escapeHtml(activeSubject)}
          </p>
        </div>
      </div>

      ${
        advices.length
          ? `
        <div class="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4 rounded-2xl space-y-1">
          <div class="text-xs font-bold text-amber-800 dark:text-amber-300">Saran Terbaru dari Pengajar</div>
          <p class="text-sm text-amber-900 dark:text-amber-100">${escapeHtml(advices[0].text)}</p>
        </div>`
          : ''
      }

      <div>
        <h3 class="font-bold text-sm mb-3">Pilih Paket Evaluasi</h3>
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          ${PACKAGES.map((p) => {
            const unlocked = (profile.allowed_packages || []).includes(p.id);
            return `
              <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col justify-between gap-4 ${unlocked ? '' : 'opacity-60'}">
                <div>
                  <div class="text-xs font-bold uppercase text-indigo-600">${p.label}</div>
                  <p class="text-xs text-slate-500 dark:text-slate-400 mt-1">${escapeHtml(pkgDescs[p.id] || 'Paket soal latihan.')}</p>
                </div>
                <button type="button" data-start-pkg="${p.id}" ${unlocked ? '' : 'disabled'} class="btn-start-pkg w-full py-2 rounded-xl text-xs font-bold ${unlocked ? 'bg-indigo-600 hover:bg-indigo-700 text-white' : 'bg-slate-200 dark:bg-slate-800 text-slate-500 cursor-not-allowed'}">
                  ${unlocked ? 'Mulai Kuis' : 'Terkunci'}
                </button>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="bg-white dark:bg-slate-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
        <h3 class="font-bold text-sm">Riwayat Nilai Saya</h3>
        ${
          results.length
            ? `
          <div class="overflow-x-auto">
            <table class="w-full text-xs text-left">
              <thead class="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <tr>
                  <th class="py-2 pr-3">Tanggal</th>
                  <th class="py-2 pr-3">Paket</th>
                  <th class="py-2 pr-3">Benar</th>
                  <th class="py-2 pr-3">Nilai</th>
                  <th class="py-2">Kategori</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 dark:divide-slate-800">
                ${results
                  .map(
                    (r) => `
                  <tr>
                    <td class="py-2 pr-3">${new Date(r.created_at).toLocaleString('id-ID')}</td>
                    <td class="py-2 pr-3 uppercase font-bold">${escapeHtml(r.package_id)}</td>
                    <td class="py-2 pr-3">${r.correct_count}/${r.total_questions}</td>
                    <td class="py-2 pr-3 font-extrabold text-indigo-600">${r.score}</td>
                    <td class="py-2">${escapeHtml(r.category)}</td>
                  </tr>`
                  )
                  .join('')}
              </tbody>
            </table>
          </div>`
            : '<p class="text-xs text-slate-400">Belum ada riwayat pengerjaan kuis.</p>'
        }
      </div>
    </main>
  `;

  bindGlobalNavEvents(() => renderStudentDashboard(profile));

  document.querySelectorAll('.btn-start-pkg').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const pkgId = btn.dataset.startPkg;
      if (!profile.teacher_id) return alert('Akun Anda belum terhubung ke pengajar.');
      const questions = await fetchStudentQuestions(profile.teacher_id, activeSubject, pkgId);
      if (!questions.length) {
        return alert(`Belum ada soal pada paket ${pkgId.toUpperCase()} untuk mapel ${activeSubject}.`);
      }
      state.quizSession = {
        packageId: pkgId,
        subject: activeSubject,
        questions,
        answers: {},
        currentIndex: 0,
        result: null
      };
      renderStudentDashboard(profile);
    });
  });

  renderMathInContainer(root);
  createIcons({ icons });
}

async function boot() {
  applyPreferences();
  let profile = null;
  try {
    profile = await getCurrentProfile();
  } catch (e) {
    profile = null;
  }

  if (!profile) {
    renderAuthScreen();
    return;
  }

  if (profile.role === 'pengajar') {
    await renderTeacherDashboard(profile);
  } else {
    await renderStudentDashboard(profile);
  }
}

boot();
