// Notti's own page templates, in English and Indonesian.
// Lines: "# " heading, "[] " to-do, "- " bullet, "1 " step, "> " toggle, "! " callout, "| a | b" table row, "---" line.
export const GROUPS = ['work', 'study', 'personal'];
export const TEMPLATES = [
  { id: 'week', group: 'work', icon: '🗓️', title: ['Weekly plan', 'Rencana mingguan'], lines: [['! What matters most this week', '# Top three', '[] ', '[] ', '[] ', '# Monday to Friday', '> Monday', '> Tuesday', '> Wednesday', '> Thursday', '> Friday'], ['! Yang paling penting minggu ini', '# Tiga utama', '[] ', '[] ', '[] ', '# Senin sampai Jumat', '> Senin', '> Selasa', '> Rabu', '> Kamis', '> Jumat']] },
  { id: 'brief', group: 'work', icon: '🧭', title: ['Project brief', 'Ringkasan proyek'], lines: [['# Goal', '', '# Why now', '', '# Who it is for', '- ', '# Done means', '[] ', '# Risks', '- '], ['# Tujuan', '', '# Kenapa sekarang', '', '# Untuk siapa', '- ', '# Selesai berarti', '[] ', '# Risiko', '- ']] },
  { id: 'tasks', group: 'work', icon: '✅', title: ['Tasks', 'Tugas'], db: 'tasks' },
  { id: 'projects', group: 'work', icon: '📊', title: ['Projects', 'Proyek'], db: 'projects' },
  { id: 'class', group: 'study', icon: '🎓', title: ['Class notes', 'Catatan kelas'], lines: [['! Subject and date', '# Key ideas', '- ', '# Details', '', '# Words to learn', '| Word | Meaning', '|  | ', '# Questions', '[] '], ['! Mata pelajaran dan tanggal', '# Gagasan utama', '- ', '# Rincian', '', '# Istilah baru', '| Istilah | Arti', '|  | ', '# Pertanyaan', '[] ']] },
  { id: 'revision', group: 'study', icon: '📚', title: ['Revision plan', 'Rencana belajar'], lines: [['# Exam', '', '# Topics', '| Topic | Day | Ready', '|  |  | ', '|  |  | ', '# Before the exam', '[] Sleep well', '[] Pack pens'], ['# Ujian', '', '# Topik', '| Topik | Hari | Siap', '|  |  | ', '|  |  | ', '# Sebelum ujian', '[] Tidur cukup', '[] Siapkan pena']] },
  { id: 'reading', group: 'study', icon: '📖', title: ['Reading list', 'Daftar bacaan'], db: 'reading' },
  { id: 'journal', group: 'personal', icon: '🌙', title: ['Daily journal', 'Jurnal harian'], lines: [['# Grateful for', '1 ', '1 ', '1 ', '# What happened', '', '# Tomorrow', '[] '], ['# Bersyukur atas', '1 ', '1 ', '1 ', '# Yang terjadi', '', '# Besok', '[] ']] },
  { id: 'trip', group: 'personal', icon: '🧳', title: ['Trip plan', 'Rencana perjalanan'], lines: [['# Bookings', '| What | When | Cost', '| Travel |  | ', '| Stay |  | ', '# Pack', '[] Passport', '[] Charger', '[] Medicine', '# Days', '> Day 1', '> Day 2'], ['# Pesanan', '| Apa | Kapan | Biaya', '| Transportasi |  | ', '| Penginapan |  | ', '# Bawaan', '[] Paspor', '[] Pengisi daya', '[] Obat', '# Hari', '> Hari 1', '> Hari 2']] },
  { id: 'recipe', group: 'personal', icon: '🍳', title: ['Recipe', 'Resep'], lines: [['! Serves and time', '# You need', '- ', '# Steps', '1 ', '---', '# Next time', ''], ['! Porsi dan waktu', '# Bahan', '- ', '# Langkah', '1 ', '---', '# Lain kali', '']] },
  { id: 'habits', group: 'personal', icon: '🌱', title: ['Habit tracker', 'Pelacak kebiasaan'], lines: [['| Habit | Mon | Tue | Wed | Thu | Fri | Sat | Sun', '| Water |  |  |  |  |  |  | ', '| Walk |  |  |  |  |  |  | ', '| Read |  |  |  |  |  |  | '], ['| Kebiasaan | Sen | Sel | Rab | Kam | Jum | Sab | Min', '| Minum air |  |  |  |  |  |  | ', '| Jalan kaki |  |  |  |  |  |  | ', '| Membaca |  |  |  |  |  |  | ']] },
];
const KINDS = { '#': 'h', '[]': 'todo', '-': 'ul', 1: 'ol', '>': 'toggle', '!': 'callout' };
export function blocksOf(lines) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith('|')) {
      const cells = line.slice(1).split('|').map(c => c.trim());
      if (out.at(-1)?.t === 'table') out.at(-1).r.push(cells); else out.push({ t: 'table', r: [cells] });
      continue;
    }
    const m = /^(\[\]|#|-|1|>|!) (.*)$/.exec(line);
    out.push(line === '---' ? { t: 'hr' } : m ? { t: KINDS[m[1]], h: m[2] } : { t: 'text', h: line });
  }
  return out;
}
