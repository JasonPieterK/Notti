// Notti's own page templates, in English and Indonesian, and what the introduction makes from them.
// Lines: "# " heading, "[] " to-do, "[x] " done to-do, "- " bullet, "1 " step, "> " toggle, "! " callout, "| a | b" table row, "---" line.
// A template is headings and empty lines. It holds no words that look like someone else's notes.
/** Each group has one colour, for its cards and for the callouts in its pages. */
export const GROUPS = { plan: 'yellow', study: 'blue', work: 'purple', home: 'green', travel: 'orange', journal: 'pink' };
export const TEMPLATES = [
  // Plan
  { id: 'day', group: 'plan', icon: 'sun', art: 'plant', title: ['Day plan', 'Rencana hari ini'], lines: [
    ['# Morning', '[] ', '# Afternoon', '[] ', '# Evening', '[] ', '---', '# Can wait', '- '],
    ['# Pagi', '[] ', '# Siang', '[] ', '# Malam', '[] ', '---', '# Bisa nanti', '- ']] },
  { id: 'week', group: 'plan', icon: 'calendar-dots', art: 'idea', title: ['Weekly plan', 'Rencana mingguan'], lines: [
    ['# Top three', '[] ', '# Days', '| Day | Plan', '|  |  ', '# Look back', '> What went well', '> What to change next week'],
    ['# Tiga utama', '[] ', '# Hari', '| Hari | Rencana', '|  |  ', '# Lihat kembali', '> Yang berjalan baik', '> Yang diubah minggu depan']] },
  { id: 'goals', group: 'plan', icon: 'target', art: 'trip', title: ['Goals', 'Target'], lines: [
    ['# My goal', '', '# Why I want it', '', '# Steps', '[] ', '# Check in', '| Date | How it goes', '|  |  '],
    ['# Targetku', '', '# Alasannya', '', '# Langkah', '[] ', '# Catatan kemajuan', '| Tanggal | Kemajuan', '|  |  ']] },
  { id: 'habits', group: 'plan', icon: 'plant', art: 'plant', title: ['Habit tracker', 'Pelacak kebiasaan'], lines: [
    ['| Habit | Mon | Tue | Wed | Thu | Fri | Sat | Sun', '|  |  |  |  |  |  |  |  ', '# What helps me', '- '],
    ['| Kebiasaan | Sen | Sel | Rab | Kam | Jum | Sab | Min', '|  |  |  |  |  |  |  |  ', '# Yang membantuku', '- ']] },
  // Study
  { id: 'class', group: 'study', icon: 'graduation-cap', art: 'study', title: ['Class notes', 'Catatan kelas'], lines: [
    ['# Key ideas', '- ', '# New words', '| Word | Meaning', '|  |  ', '# Questions', '[] ', '# Summary', ''],
    ['# Gagasan utama', '- ', '# Istilah baru', '| Istilah | Arti', '|  |  ', '# Pertanyaan', '[] ', '# Ringkasan', '']] },
  { id: 'revision', group: 'study', icon: 'books', art: 'study', title: ['Revision plan', 'Rencana belajar'], lines: [
    ['# Topics', '| Topic | Day | How sure', '|  |  |  ', '# Practice', '[] ', '# The day before', '[] '],
    ['# Topik', '| Topik | Hari | Seberapa yakin', '|  |  |  ', '# Latihan', '[] ', '# Sehari sebelumnya', '[] ']] },
  { id: 'essay', group: 'study', icon: 'pencil-simple', art: 'idea', title: ['Essay outline', 'Kerangka esai'], lines: [
    ['# My answer in one line', '', '# Points', '> First point', '> Second point', '> Third point', '# Sources', '| Source | Page | What it says', '|  |  |  ', '# Before I hand it in', '[] '],
    ['# Jawabanku dalam satu baris', '', '# Poin', '> Poin pertama', '> Poin kedua', '> Poin ketiga', '# Sumber', '| Sumber | Halaman | Isinya', '|  |  |  ', '# Sebelum dikumpulkan', '[] ']] },
  { id: 'reading', group: 'study', icon: 'book-open', art: 'study', title: ['Reading list', 'Daftar bacaan'], db: 'reading', rows: [] },
  // Work
  { id: 'tasks', group: 'work', icon: 'check-circle', art: 'idea', title: ['Tasks', 'Tugas'], db: 'tasks', rows: [] },
  { id: 'projects', group: 'work', icon: 'chart-bar', art: 'trip', title: ['Projects', 'Proyek'], db: 'projects', rows: [] },
  { id: 'meeting', group: 'work', icon: 'chat-circle', art: 'cat', title: ['Meeting notes', 'Catatan rapat'], lines: [
    ['# To discuss', '1 ', '# Decided', '- ', '# Who does what', '| Who | What | By when', '|  |  |  '],
    ['# Yang dibahas', '1 ', '# Keputusan', '- ', '# Siapa mengerjakan apa', '| Siapa | Apa | Kapan', '|  |  |  ']] },
  { id: 'brief', group: 'work', icon: 'compass', art: 'idea', title: ['Project brief', 'Ringkasan proyek'], lines: [
    ['# Goal', '', '# Who it is for', '- ', '# In and out', '| We do | We do not', '|  |  ', '# Done means', '[] ', '# Risks', '- '],
    ['# Tujuan', '', '# Untuk siapa', '- ', '# Batasannya', '| Dikerjakan | Tidak dikerjakan', '|  |  ', '# Selesai berarti', '[] ', '# Risiko', '- ']] },
  // Home
  { id: 'shopping', group: 'home', icon: 'shopping-cart', art: 'shopping', title: ['Shopping list', 'Daftar belanja'], lines: [
    ['# Fruit and vegetables', '[] ', '# Kitchen', '[] ', '# House', '[] ', '---', '# Not this week', '- '],
    ['# Buah dan sayur', '[] ', '# Dapur', '[] ', '# Rumah', '[] ', '---', '# Tidak minggu ini', '- ']] },
  { id: 'recipe', group: 'home', icon: 'cooking-pot', art: 'recipe', title: ['Recipe', 'Resep'], lines: [
    ['# What you need', '- ', '# Steps', '1 ', '# Next time', ''],
    ['# Bahan', '- ', '# Langkah', '1 ', '# Lain kali', '']] },
  { id: 'budget', group: 'home', icon: 'coins', art: 'plant', title: ['Monthly budget', 'Anggaran bulanan'], lines: [
    ['# Bills', '| Bill | Amount | Day', '|  |  |  ', '# Paid', '[] ', '# Saving for', '- '],
    ['# Tagihan', '| Tagihan | Jumlah | Tanggal', '|  |  |  ', '# Sudah dibayar', '[] ', '# Menabung untuk', '- ']] },
  { id: 'cleaning', group: 'home', icon: 'broom', art: 'cat', title: ['Cleaning plan', 'Jadwal bersih-bersih'], lines: [
    ['# Every day', '[] ', '# Every week', '[] ', '# Every month', '[] '],
    ['# Setiap hari', '[] ', '# Setiap minggu', '[] ', '# Setiap bulan', '[] ']] },
  // Travel
  { id: 'trip', group: 'travel', icon: 'airplane', art: 'trip', title: ['Trip plan', 'Rencana perjalanan'], lines: [
    ['# Bookings', '| What | When | Cost', '|  |  |  ', '# Before I go', '[] ', '# Days', '> Day 1', '> Day 2', '> Day 3', '# Good to know', '- '],
    ['# Pesanan', '| Apa | Kapan | Biaya', '|  |  |  ', '# Sebelum berangkat', '[] ', '# Hari', '> Hari 1', '> Hari 2', '> Hari 3', '# Perlu diketahui', '- ']] },
  { id: 'packing', group: 'travel', icon: 'suitcase-rolling', art: 'trip', title: ['Packing list', 'Daftar bawaan'], lines: [
    ['# In my hand', '[] ', '# In the bag', '[] ', '# Last minute', '[] '],
    ['# Dibawa di tangan', '[] ', '# Di dalam tas', '[] ', '# Terakhir', '[] ']] },
  { id: 'dayout', group: 'travel', icon: 'map-trifold', art: 'plant', title: ['Day out', 'Jalan sehari'], lines: [
    ['| Time | Place', '|  |  ', '# How we get there', '- ', '# If it rains', '- '],
    ['| Jam | Tempat', '|  |  ', '# Cara ke sana', '- ', '# Kalau hujan', '- ']] },
  { id: 'places', group: 'travel', icon: 'map-pin', art: 'rain', title: ['Places to go', 'Tempat tujuan'], lines: [
    ['# Eat', '[] ', '# See', '[] ', '# Been there', '| Place | Go again?', '|  |  '],
    ['# Makan', '[] ', '# Lihat', '[] ', '# Sudah pernah', '| Tempat | Ke sana lagi?', '|  |  ']] },
  // Journal
  { id: 'journal', group: 'journal', icon: 'moon', art: 'rain', title: ['Daily journal', 'Jurnal harian'], lines: [
    ['# What happened', '', '# Something good', '- ', '# On my mind', '', '# Tomorrow', '[] '],
    ['# Yang terjadi', '', '# Hal baik', '- ', '# Yang kupikirkan', '', '# Besok', '[] ']] },
  { id: 'gratitude', group: 'journal', icon: 'heart', art: 'plant', title: ['Gratitude', 'Rasa syukur'], lines: [
    ['# Three good things', '1 ', '# Someone to thank', '', '# Why today was enough', ''],
    ['# Tiga hal baik', '1 ', '# Seseorang yang ingin kuberi terima kasih', '', '# Kenapa hari ini cukup', '']] },
  { id: 'mood', group: 'journal', icon: 'cloud-sun', art: 'cat', title: ['Mood log', 'Catatan suasana hati'], lines: [
    ['| Day | Mood | Why', '|  |  |  ', '# What lifts me up', '- ', '# What drains me', '- '],
    ['| Hari | Suasana hati | Kenapa', '|  |  |  ', '# Yang membuatku semangat', '- ', '# Yang membuatku lelah', '- ']] },
  { id: 'idea', group: 'journal', icon: 'lightbulb', art: 'idea', title: ['Idea page', 'Halaman ide'], lines: [
    ['# Why it is good', '- ', '# What could stop it', '- ', '# First small step', '[] ', '# More ideas', '- '],
    ['# Kenapa ini bagus', '- ', '# Apa yang bisa menghambat', '- ', '# Langkah kecil pertama', '[] ', '# Ide lain', '- ']] },
];
// The pages a new person finds on Home.
export const STARTER_LINES = [
  ['Good to have you here. Try these:', '[] Tap this box to tick it', '[] Type / on an empty line to add things', '[] Press the pencil at the bottom for a new page', '# Good to know', '- All your pages are under Private on Home. The arrow opens the pages inside.', '- Notti works offline. Your pages stay on this device unless you turn on sync.'],
  ['Senang kamu di sini. Coba ini:', '[] Ketuk kotak ini untuk mencentang', '[] Ketik / di baris kosong untuk menambah sesuatu', '[] Ketuk pensil di bawah untuk halaman baru', '# Perlu diketahui', '- Semua halamanmu ada di bawah Pribadi di Beranda. Panah membuka halaman di dalamnya.', '- Notti bisa tanpa internet. Halamanmu tetap di perangkat ini kecuali sinkronisasi dinyalakan.']];
export const STARTER_TASKS = [['Write my first note', 'Tulis catatan pertamaku'], ['Add something to this list', 'Tambahkan sesuatu ke daftar ini'], ['Tick a task when it is done', 'Centang tugas yang sudah selesai']];
export const templateOf = id => TEMPLATES.find(x => x.id === id);

const KINDS = { '#': 'h', '[]': 'todo', '[x]': 'todo', '-': 'ul', 1: 'ol', '>': 'toggle', '!': 'callout' };
export function blocksOf(lines, colour) {
  const out = [];
  for (const line of lines) {
    if (line.startsWith('|')) {
      const cells = line.slice(1).split('|').map(c => c.trim());
      if (out.at(-1)?.t === 'table') out.at(-1).r.push(cells); else out.push({ t: 'table', r: [cells] });
      continue;
    }
    const m = /^(\[\]|\[x\]|#|-|1|>|!) (.*)$/.exec(line);
    out.push(line === '---' ? { t: 'hr' } : m ? { t: KINDS[m[1]], h: m[2], ...(m[1] === '[x]' && { done: true }), ...(m[1] === '!' && colour && { k: 'bg-' + colour }) } : { t: 'text', h: line });
  }
  return out;
}

// ---- The introduction: what Notti is for, one question about it, and the page each answer makes.
// An answer is [English, Indonesian, template]. `own` is the template for words the person types; '' is an empty page.
// `base` is what a choice makes when its question has no answer.
export const USES = [
  { id: 'study', icon: 'books', art: 'study', base: ['class', 'revision'], own: 'class', ask: ['Which subjects?', 'Mata pelajaran apa?'], ph: ['Another subject', 'Pelajaran lain'], say: [['Maths', 'Matematika', 'class'], ['Biology', 'Biologi', 'class'], ['History', 'Sejarah', 'class'], ['English', 'Bahasa Inggris', 'class']] },
  { id: 'work', icon: 'briefcase', art: 'idea', base: ['tasks', 'meeting'], own: 'brief', ask: ['What do you keep track of at work?', 'Apa yang kamu catat di tempat kerja?'], ph: ['A project name', 'Nama proyek'], say: [['Tasks', 'Tugas', 'tasks'], ['Meetings', 'Rapat', 'meeting'], ['Projects', 'Proyek', 'projects'], ['Goals', 'Target', 'goals']] },
  { id: 'home', icon: 'house', art: 'shopping', base: ['shopping', 'recipe'], own: '', ask: ['What do you look after at home?', 'Apa yang kamu urus di rumah?'], ph: ['Something else', 'Yang lain'], say: [['Shopping', 'Belanja', 'shopping'], ['Recipes', 'Resep', 'recipe'], ['Bills', 'Tagihan', 'budget'], ['Cleaning', 'Bersih-bersih', 'cleaning']] },
  { id: 'travel', icon: 'airplane', art: 'trip', base: ['trip', 'packing'], own: 'trip', ask: ['Where do you want to go?', 'Mau pergi ke mana?'], ph: ['Another place', 'Tempat lain'], say: [['Bali', 'Bali', 'trip'], ['Tokyo', 'Tokyo', 'trip'], ['Singapore', 'Singapura', 'trip'], ['Day trips', 'Jalan sehari', 'dayout']] },
  { id: 'journal', icon: 'moon', art: 'rain', base: ['journal'], own: '', ask: ['What do you want to write about?', 'Mau menulis tentang apa?'], ph: ['Something else', 'Yang lain'], say: [['My day', 'Hariku', 'journal'], ['Gratitude', 'Rasa syukur', 'gratitude'], ['Mood', 'Suasana hati', 'mood'], ['Habits', 'Kebiasaan', 'habits']] },
  { id: 'ideas', icon: 'lightbulb', art: 'plant', base: ['idea'], own: 'idea', ask: ['Ideas for what?', 'Ide untuk apa?'], ph: ['Something else', 'Yang lain'], say: [['Business', 'Bisnis', 'idea'], ['Writing', 'Tulisan', 'idea'], ['Gifts', 'Hadiah', 'idea'], ['Weekends', 'Akhir pekan', 'idea']] },
];
/** The templates that fit what the person said Notti is for. */
export const forYou = uses => [...new Set(USES.filter(u => uses.includes(u.id)).flatMap(u => [...u.base, ...u.say.map(s => s[2])]))].map(templateOf);
