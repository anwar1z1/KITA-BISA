export function wrapLines(ctx, text, maxWidth, font) {
  ctx.font = font;
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function fitTextBlock(ctx, text, maxWidth, maxHeight, sizes, weight = 'bold') {
  for (const sz of sizes) {
    const font = `${weight} ${sz}px Inter, sans-serif`;
    const lineH = Math.round(sz * 1.32);
    const lines = wrapLines(ctx, text, maxWidth, font);
    if (lines.length * lineH <= maxHeight) {
      return { font, lineH, lines };
    }
  }
  const lastSz = sizes[sizes.length - 1];
  const font = `${weight} ${lastSz}px Inter, sans-serif`;
  const lineH = Math.round(lastSz * 1.3);
  const maxLines = Math.max(1, Math.floor(maxHeight / lineH));
  return { font, lineH, lines: wrapLines(ctx, text, maxWidth, font).slice(0, maxLines) };
}

export async function generateQuestionVideoWebm({ subject, packageId, questionText, options = [] }) {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser ini tidak mendukung perekaman video kanvas (MediaRecorder).');
  }

  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 540;
  const ctx = canvas.getContext('2d');

  const stream = canvas.captureStream(30);
  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  const done = new Promise((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };
  });

  recorder.start();

  const totalFrames = 150; // ~5 detik @ 30fps
  for (let frame = 0; frame < totalFrames; frame++) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#4f46e5';
    ctx.fillRect(40, 36, 260, 36);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px Inter, sans-serif';
    ctx.fillText(`${subject || 'Soal'} • ${(packageId || 'pemula').toUpperCase()}`, 56, 60);

    const qBlock = fitTextBlock(ctx, questionText, 880, 180, [30, 26, 22, 18], 'bold');
    ctx.font = qBlock.font;
    ctx.fillStyle = '#f8fafc';
    qBlock.lines.forEach((ln, idx) => {
      ctx.fillText(ln, 40, 120 + idx * qBlock.lineH);
    });

    const revealCount = Math.min(options.length, Math.floor(frame / 25) + 1);
    for (let i = 0; i < revealCount; i++) {
      const y = 320 + i * 48;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(40, y, 880, 38);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '600 18px Inter, sans-serif';
      const label = `${String.fromCharCode(65 + i)}. ${options[i] || ''}`;
      ctx.fillText(label.slice(0, 72), 56, y + 25);
    }

    await new Promise((r) => setTimeout(r, 33));
  }

  recorder.stop();
  return done;
}
