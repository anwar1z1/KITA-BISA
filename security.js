import renderMathInElement from 'katex/contrib/auto-render';

export const CLASS_OPTIONS = [
  'TK A', 'TK B',
  'Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6',
  'Kelas 7A', 'Kelas 7B', 'Kelas 7C', 'Kelas 8A', 'Kelas 8B', 'Kelas 9A',
  'Kelas 10', 'Kelas 11', 'Kelas 12'
];

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderMathInContainer(el) {
  if (!el) return;
  try {
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true }
      ],
      throwOnError: false
    });
  } catch (e) {}
}
