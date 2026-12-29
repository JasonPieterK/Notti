// Notti's own page templates, in English and Indonesian, and what the introduction makes from them.
// Lines: "# " heading, "[] " to-do, "[x] " done to-do, "- " bullet, "1 " step, "> " toggle, "! " callout, "| a | b" table row, "---" line.
// Words in the templates are examples: they show what to write, and the person writes over them.
/** Each group has one colour, for its cards and for the callouts in its pages. */
export const GROUPS = { plan: 'yellow', study: 'blue', work: 'purple', home: 'green', travel: 'orange', journal: 'pink' };
export const TEMPLATES = [
  // Plan
  { id: 'day', group: 'plan', icon: 'sun', art: 'plant', title: ['Day plan', 'Rencana hari ini'], lines: [
    ['! One thing that must happen today', '# Morning', '[] Finish the hard task first', '# Afternoon', '[] Reply to messages', '# Evening', '[] Get things ready for tomorrow', '---', '# Can wait', '- '],
    ['! Satu hal yang harus selesai hari ini', '# Pagi', '[] Kerjakan yang paling sulit dulu', '# Siang', '[] Balas pesan', '# Malam', '[] Siapkan keperluan besok', '---', '# Bisa nanti', '- ']] },
  { id: 'week', group: 'plan', icon: 'calendar-dots', art: 'idea', title: ['Weekly plan', 'Rencana mingguan'], lines: [
    ['! What would make this a good week?', '# Top three', '[] Send the report', '[] Two walks', '[] Call Mum', '# Days', '| Day | Plan', '| Monday | ', '| Tuesday | ', '| Wednesday | ', '| Thursday | ', '| Friday | ', '| Weekend | ', '# Look back', '> What went well', '> What to change next week'],
    ['! Apa yang membuat minggu ini terasa baik?', '# Tiga utama', '[] Kirim laporan', '[] Jalan kaki dua kali', '[] Telepon Ibu', '# Hari', '| Hari | Rencana', '| Senin | ', '| Selasa | ', '| Rabu | ', '| Kamis | ', '| Jumat | ', '| Akhir pekan | ', '# Lihat kembali', '> Yang berjalan baik', '> Yang diubah minggu depan']] },
  { id: 'goals', group: 'plan', icon: 'target', art: 'trip', title: ['Goals', 'Target'], lines: [
    ['! Write a goal so small that you can start today', '# My goal', 'Run 5 km without stopping', '# Why I want it', 'More energy in the morning', '# Steps', '[x] Buy running shoes', '[] Run 1 km', '[] Run 3 km', '# Check in', '| Date | How it goes', '|  | '],
    ['! Tulis target yang cukup kecil untuk dimulai hari ini', '# Targetku', 'Lari 5 km tanpa berhenti', '# Alasannya', 'Lebih segar di pagi hari', '# Langkah', '[x] Beli sepatu lari', '[] Lari 1 km', '[] Lari 3 km', '# Catatan kemajuan', '| Tanggal | Kemajuan', '|  | ']] },
  { id: 'habits', group: 'plan', icon: 'plant', art: 'plant', title: ['Habit tracker', 'Pelacak kebiasaan'], lines: [
    ['! Start with one or two habits, not ten', '| Habit | Mon | Tue | Wed | Thu | Fri | Sat | Sun', '| Drink water | ✓ | ✓ |  |  |  |  | ', '| Walk | ✓ |  |  |  |  |  | ', '| Read |  |  |  |  |  |  | ', '# What helps me', '- Shoes next to the door'],
    ['! Mulai dari satu atau dua kebiasaan, jangan sepuluh', '| Kebiasaan | Sen | Sel | Rab | Kam | Jum | Sab | Min', '| Minum air | ✓ | ✓ |  |  |  |  | ', '| Jalan kaki | ✓ |  |  |  |  |  | ', '| Membaca |  |  |  |  |  |  | ', '# Yang membantuku', '- Sepatu di dekat pintu']] },
  // Study
  { id: 'class', group: 'study', icon: 'graduation-cap', art: 'study', title: ['Class notes', 'Catatan kelas'], lines: [
    ['! Topic, teacher and date', '# Key ideas', '- Write each idea in your own words', '- ', '# New words', '| Word | Meaning', '|  | ', '# Questions', '[] Ask in the next class', '# Summary', 'Three lines, written the same day'],
    ['! Topik, pengajar, dan tanggal', '# Gagasan utama', '- Tulis dengan kata-katamu sendiri', '- ', '# Istilah baru', '| Istilah | Arti', '|  | ', '# Pertanyaan', '[] Tanyakan di kelas berikutnya', '# Ringkasan', 'Tiga baris, ditulis di hari yang sama']] },
  { id: 'revision', group: 'study', icon: 'books', art: 'study', title: ['Revision plan', 'Rencana belajar'], lines: [
    ['! Exam, date and room', '# Topics', '| Topic | Day | How sure', '| Cells | Monday | 2 of 5', '|  |  | ', '# Practice', '[] One old exam, with a timer', '[] Explain a topic to a friend', '# The day before', '[] Pack pens and ID', '[] Sleep early'],
    ['! Ujian, tanggal, dan ruang', '# Topik', '| Topik | Hari | Seberapa yakin', '| Sel | Senin | 2 dari 5', '|  |  | ', '# Latihan', '[] Satu soal lama, pakai waktu', '[] Jelaskan satu topik ke teman', '# Sehari sebelumnya', '[] Siapkan pena dan kartu', '[] Tidur lebih awal']] },
  { id: 'essay', group: 'study', icon: 'pencil-simple', art: 'idea', title: ['Essay outline', 'Kerangka esai'], lines: [
    ['! The question, word for word', '# My answer in one line', '', '# Points', '> First point', '> Second point', '> Third point', '# Sources', '| Source | Page | What it says', '|  |  | ', '# Before I hand it in', '[] Read it aloud', '[] Check the sources'],
    ['! Pertanyaannya, kata demi kata', '# Jawabanku dalam satu baris', '', '# Poin', '> Poin pertama', '> Poin kedua', '> Poin ketiga', '# Sumber', '| Sumber | Halaman | Isinya', '|  |  | ', '# Sebelum dikumpulkan', '[] Baca dengan suara keras', '[] Periksa sumber']] },
  { id: 'reading', group: 'study', icon: 'book-open', art: 'study', title: ['Reading list', 'Daftar bacaan'], db: 'reading', rows: [
    [['The Little Prince', 'Pangeran Cilik'], 2, 0], [['A book from a friend', 'Buku dari teman'], 1], [['Next in line', 'Berikutnya'], 0]] },
  // Work
  { id: 'tasks', group: 'work', icon: 'check-circle', art: 'idea', title: ['Tasks', 'Tugas'], db: 'tasks', rows: [
    [['Reply to the oldest email', 'Balas email paling lama'], 1, 0], [['Book a room for Friday', 'Pesan ruang untuk Jumat'], 0, 1], [['Send the invoice', 'Kirim tagihan'], 2, 0]] },
  { id: 'projects', group: 'work', icon: 'chart-bar', art: 'trip', title: ['Projects', 'Proyek'], db: 'projects', rows: [
    [['New website', 'Situs web baru'], 1, 0], [['Office move', 'Pindah kantor'], 0, 1]] },
  { id: 'meeting', group: 'work', icon: 'chat-circle', art: 'cat', title: ['Meeting notes', 'Catatan rapat'], lines: [
    ['! Who, when and why we meet', '# To discuss', '1 Dates for the launch', '1 ', '# Decided', '- We start on the 12th', '# Who does what', '| Who | What | By when', '| Ana | Draft the plan | Friday', '|  |  | '],
    ['! Siapa, kapan, dan untuk apa', '# Yang dibahas', '1 Tanggal peluncuran', '1 ', '# Keputusan', '- Mulai tanggal 12', '# Siapa mengerjakan apa', '| Siapa | Apa | Kapan', '| Ana | Susun rencana | Jumat', '|  |  | ']] },
  { id: 'brief', group: 'work', icon: 'compass', art: 'idea', title: ['Project brief', 'Ringkasan proyek'], lines: [
    ['! The project in one line', '# Goal', 'What is different when we are done?', '# Who it is for', '- ', '# In and out', '| We do | We do not', '|  | ', '# Done means', '[] The client has tried it', '# Risks', '- '],
    ['! Proyek ini dalam satu baris', '# Tujuan', 'Apa yang berubah setelah selesai?', '# Untuk siapa', '- ', '# Batasannya', '| Dikerjakan | Tidak dikerjakan', '|  | ', '# Selesai berarti', '[] Klien sudah mencobanya', '# Risiko', '- ']] },
  // Home
  { id: 'shopping', group: 'home', icon: 'shopping-cart', art: 'shopping', title: ['Shopping list', 'Daftar belanja'], lines: [
    ['# Fruit and vegetables', '[] Bananas', '[] Spinach', '# Kitchen', '[x] Rice', '[] Eggs', '# House', '[] Soap', '---', '# Not this week', '- '],
    ['# Buah dan sayur', '[] Pisang', '[] Bayam', '# Dapur', '[x] Beras', '[] Telur', '# Rumah', '[] Sabun', '---', '# Tidak minggu ini', '- ']] },
  { id: 'recipe', group: 'home', icon: 'cooking-pot', art: 'recipe', title: ['Recipe', 'Resep'], lines: [
    ['! For 2 people, 20 minutes', '# What you need', '- 2 plates of cold rice', '- 2 eggs', '- 3 shallots', '# Steps', '1 Fry the shallots', '1 Add the rice and stir', '1 Put a fried egg on top', '# Next time', 'More chilli'],
    ['! Untuk 2 orang, 20 menit', '# Bahan', '- 2 piring nasi dingin', '- 2 telur', '- 3 bawang merah', '# Langkah', '1 Tumis bawang merah', '1 Masukkan nasi, aduk', '1 Taruh telur ceplok di atasnya', '# Lain kali', 'Tambah cabai']] },
  { id: 'budget', group: 'home', icon: 'coins', art: 'plant', title: ['Monthly budget', 'Anggaran bulanan'], lines: [
    ['! Money in this month', '# Bills', '| Bill | Amount | Day', '| Rent |  | 1', '| Electricity |  | 20', '| Internet |  | 25', '# Paid', '[] Rent', '[] Electricity', '[] Internet', '# Saving for', '- '],
    ['! Uang masuk bulan ini', '# Tagihan', '| Tagihan | Jumlah | Tanggal', '| Sewa |  | 1', '| Listrik |  | 20', '| Internet |  | 25', '# Sudah dibayar', '[] Sewa', '[] Listrik', '[] Internet', '# Menabung untuk', '- ']] },
  { id: 'cleaning', group: 'home', icon: 'broom', art: 'cat', title: ['Cleaning plan', 'Jadwal bersih-bersih'], lines: [
    ['# Every day', '[] Dishes', '[] Wipe the table', '# Every week', '[] Floors', '[] Bathroom', '[] Bed sheets', '# Every month', '[] Fridge', '[] Windows'],
    ['# Setiap hari', '[] Cuci piring', '[] Lap meja', '# Setiap minggu', '[] Lantai', '[] Kamar mandi', '[] Seprai', '# Setiap bulan', '[] Kulkas', '[] Jendela']] },
  // Travel
  { id: 'trip', group: 'travel', icon: 'airplane', art: 'trip', title: ['Trip plan', 'Rencana perjalanan'], lines: [
    ['! Where, when and with whom', '# Bookings', '| What | When | Cost', '| Flight |  | ', '| Hotel |  | ', '# Before I go', '[] Check the passport date', '[] Tell the bank', '# Days', '> Day 1', '> Day 2', '> Day 3', '# Good to know', '- '],
    ['! Ke mana, kapan, dan dengan siapa', '# Pesanan', '| Apa | Kapan | Biaya', '| Pesawat |  | ', '| Hotel |  | ', '# Sebelum berangkat', '[] Cek masa berlaku paspor', '[] Kabari bank', '# Hari', '> Hari 1', '> Hari 2', '> Hari 3', '# Perlu diketahui', '- ']] },
  { id: 'packing', group: 'travel', icon: 'suitcase-rolling', art: 'trip', title: ['Packing list', 'Daftar bawaan'], lines: [
    ['# In my hand', '[] Passport', '[] Phone and charger', '[] Medicine', '# In the bag', '[] Shirts', '[] Socks', '[] Rain jacket', '# Last minute', '[] Windows closed', '[] Keys'],
    ['# Dibawa di tangan', '[] Paspor', '[] Ponsel dan pengisi daya', '[] Obat', '# Di dalam tas', '[] Baju', '[] Kaus kaki', '[] Jas hujan', '# Terakhir', '[] Jendela tertutup', '[] Kunci']] },
  { id: 'dayout', group: 'travel', icon: 'map-trifold', art: 'plant', title: ['Day out', 'Jalan sehari'], lines: [
    ['! Meet at 9, at the station', '| Time | Place', '| 9:00 | Breakfast', '| 11:00 | Museum', '| 14:00 | ', '# How we get there', '- ', '# If it rains', '- '],
    ['! Kumpul jam 9 di stasiun', '| Jam | Tempat', '| 9.00 | Sarapan', '| 11.00 | Museum', '| 14.00 | ', '# Cara ke sana', '- ', '# Kalau hujan', '- ']] },
  { id: 'places', group: 'travel', icon: 'map-pin', art: 'rain', title: ['Places to go', 'Tempat tujuan'], lines: [
    ['# Eat', '[] The noodle shop Ana likes', '# See', '[] ', '# Been there', '| Place | Go again?', '| Old harbour | Yes, at sunset', '|  | '],
    ['# Makan', '[] Warung mi kesukaan Ana', '# Lihat', '[] ', '# Sudah pernah', '| Tempat | Ke sana lagi?', '| Pelabuhan lama | Ya, saat senja', '|  | ']] },
  // Journal
  { id: 'journal', group: 'journal', icon: 'moon', art: 'rain', title: ['Daily journal', 'Jurnal harian'], lines: [
    ['! Today in one word', '# What happened', '', '# Something good', '- ', '# On my mind', '', '# Tomorrow', '[] '],
    ['! Hari ini dalam satu kata', '# Yang terjadi', '', '# Hal baik', '- ', '# Yang kupikirkan', '', '# Besok', '[] ']] },
  { id: 'gratitude', group: 'journal', icon: 'heart', art: 'plant', title: ['Gratitude', 'Rasa syukur'], lines: [
    ['! Small things count', '# Three good things', '1 Coffee in the sun', '1 ', '1 ', '# Someone to thank', '', '# Why today was enough', ''],
    ['! Hal kecil juga berarti', '# Tiga hal baik', '1 Kopi di bawah matahari', '1 ', '1 ', '# Seseorang yang ingin kuberi terima kasih', '', '# Kenapa hari ini cukup', '']] },
  { id: 'mood', group: 'journal', icon: 'cloud-sun', art: 'cat', title: ['Mood log', 'Catatan suasana hati'], lines: [
    ['! No right or wrong answers', '| Day | Mood | Why', '| Monday | Calm | Slept well', '| Tuesday |  | ', '| Wednesday |  | ', '# What lifts me up', '- A walk', '# What drains me', '- '],
    ['! Tidak ada jawaban benar atau salah', '| Hari | Suasana hati | Kenapa', '| Senin | Tenang | Tidur nyenyak', '| Selasa |  | ', '| Rabu |  | ', '# Yang membuatku semangat', '- Jalan kaki', '# Yang membuatku lelah', '- ']] },
  { id: 'idea', group: 'journal', icon: 'lightbulb', art: 'idea', title: ['Idea page', 'Halaman ide'], lines: [
    ['! The idea in one line', '# Why it is good', '- ', '# What could stop it', '- ', '# First small step', '[] Tell one person about it', '# More ideas', '- '],
    ['! Idenya dalam satu baris', '# Kenapa ini bagus', '- ', '# Apa yang bisa menghambat', '- ', '# Langkah kecil pertama', '[] Ceritakan ke satu orang', '# Ide lain', '- ']] },
];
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
