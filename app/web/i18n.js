// Every text in the app: [English, Indonesian].
const T = {
  'w.title': ['Write it down.\nFind it later.', 'Catat sekarang.\nCari nanti.'],
  'w.sub': ['Free notes that also work offline.', 'Catatan gratis, bisa dipakai tanpa internet.'],
  start: ['Get started', 'Mulai'],
  skip: ['Skip', 'Lewati'], back: ['Back', 'Kembali'], next: ['Continue', 'Lanjut'], done: ['Done', 'Selesai'], close: ['Close', 'Tutup'], cancel: ['Cancel', 'Batal'], home: ['Home', 'Beranda'],
  step: ['Step {n} of 3', 'Langkah {n} dari 3'],
  'g.title': ['What will you write?', 'Mau mencatat apa?'],
  'g.sub': ['Pick any. We add a starter note for each one.', 'Pilih bebas. Kami buatkan catatan awal untuk tiap pilihan.'],
  'g.add1': ['Add 1 starter note', 'Tambah 1 catatan awal'], 'g.add': ['Add {n} starter notes', 'Tambah {n} catatan awal'],
  shopping: ['Shopping', 'Belanja'], trip: ['Trips', 'Perjalanan'], recipe: ['Recipes', 'Resep'], study: ['Study notes', 'Catatan belajar'], idea: ['Ideas', 'Ide'], journal: ['Journal', 'Jurnal'],
  'q.title': ['What do you need to remember?', 'Apa yang perlu kamu ingat?'],
  'q.ph': ['Write it here', 'Tulis di sini'], 'q.try': ['Try:', 'Contoh:'], 'q.a': ['Call Mum', 'Telepon Ibu'], 'q.b': ['Pay the electric bill', 'Bayar listrik'], 'q.save': ['Save note', 'Simpan'],
  'm.title': ['Make it yours', 'Hias catatanmu'], 'm.sub': ['Add a cover and a sticker if you like.', 'Tambahkan sampul dan stiker kalau mau.'],
  cover: ['Cover', 'Sampul'], sticker: ['Sticker', 'Stiker'], none: ['None', 'Tanpa'], ownPhoto: ['Your photo', 'Foto sendiri'],
  hint: ['Tap here for your next note', 'Ketuk di sini untuk catatan berikutnya'], closeTip: ['Close tip', 'Tutup petunjuk'],
  now: ['Just now', 'Baru saja'], starter: ['Starter note', 'Catatan awal'],
  menu: ['Menu and filter', 'Menu dan filter'], search: ['Search', 'Cari'], new: ['New note', 'Catatan baru'],
  today: ['Today', 'Hari ini'], folders: ['Folders', 'Folder'], tags: ['Tags', 'Tag'], allNotes: ['All notes', 'Semua catatan'], newFolder: ['New folder', 'Folder baru'], folderName: ['Folder name', 'Nama folder'], rename: ['Rename', 'Ganti nama'], save: ['Save', 'Simpan'],
  deleteFolder: ['Delete folder', 'Hapus folder'], folderGone: ['Folder deleted. Its notes are in All notes.', 'Folder dihapus. Catatannya ada di Semua catatan.'],
  sort: ['Sort by', 'Urutkan'], updated: ['Last edited', 'Terakhir diubah'], created: ['Newest', 'Terbaru'], title: ['Title A to Z', 'Judul A sampai Z'],
  trash: ['Recently deleted', 'Baru dihapus'], 'trash.sub': ['Notes stay here for 30 days. Then they are deleted.', 'Catatan disimpan di sini 30 hari, lalu dihapus.'], 'trash.empty': ['No deleted notes.', 'Tidak ada catatan yang dihapus.'],
  settings: ['Settings', 'Pengaturan'], onDevice: ['Saved on this device', 'Tersimpan di perangkat ini'],
  'e.title': ['Write your first note', 'Tulis catatan pertamamu'], 'e.sub': ['It stays on this device. You do not need an account.', 'Tersimpan di perangkat ini. Tidak perlu akun.'],
  'f.empty': ['No notes here yet.', 'Belum ada catatan di sini.'],
  untitled: ['Untitled', 'Tanpa judul'], titlePh: ['Title', 'Judul'], bodyPh: ['Write, or tap + to add something', 'Tulis, atau ketuk + untuk menambah'],
  use: ['Start from:', 'Mulai dari:'],
  linked1: ['1 note links here', '1 catatan menaut ke sini'], linked: ['{n} notes link here', '{n} catatan menaut ke sini'],
  more: ['More', 'Lainnya'], share: ['Share', 'Bagikan'], pin: ['Pin to top', 'Sematkan di atas'], unpin: ['Unpin', 'Lepas sematan'], decorate: ['Cover and sticker', 'Sampul dan stiker'], move: ['Move to folder', 'Pindah ke folder'], noFolder: ['No folder', 'Tanpa folder'], copyNote: ['Make a copy', 'Buat salinan'], copyOf: ['{t} (copy)', '{t} (salinan)'], del: ['Delete', 'Hapus'],
  deleted: ['Note deleted', 'Catatan dihapus'], undo: ['Undo', 'Urungkan'], redo: ['Redo', 'Ulangi'], restore: ['Restore', 'Pulihkan'], forever: ['Delete forever', 'Hapus selamanya'], restored: ['Note restored', 'Catatan dipulihkan'],
  add: ['Add to this note', 'Tambah ke catatan'], style: ['Text style', 'Gaya teks'], hideKb: ['Hide keyboard', 'Tutup papan ketik'],
  text: ['Text', 'Teks'], 'text.d': ['Just write', 'Tulis saja'], h: ['Heading', 'Judul bagian'], 'h.d': ['Big text', 'Teks besar'], todo: ['To-do list', 'Daftar tugas'], 'todo.d': ['Tick things off', 'Centang yang selesai'], ul: ['Bullet list', 'Daftar poin'], 'ul.d': ['Short points', 'Poin singkat'], ol: ['Numbered list', 'Daftar nomor'], 'ol.d': ['Steps in order', 'Langkah berurutan'], quote: ['Quote', 'Kutipan'], 'quote.d': ['Words from someone', 'Kata orang lain'],
  table: ['Table', 'Tabel'], 'table.d': ['Rows and columns', 'Baris dan kolom'], draw: ['Drawing', 'Gambar'], 'draw.d': ['Pen, marker, ruler', 'Pena, spidol, penggaris'], photo: ['Photo', 'Foto'], 'photo.d': ['From this device', 'Dari perangkat ini'], audio: ['Voice recording', 'Rekaman suara'], 'audio.d': ['Use the microphone', 'Pakai mikrofon'], page: ['Page inside this note', 'Halaman di dalam catatan'], 'page.d': ['A note in a note', 'Catatan dalam catatan'], link: ['Link to a note', 'Tautan ke catatan'], 'link.d': ['Connect two notes', 'Hubungkan dua catatan'], hr: ['Line', 'Garis'], 'hr.d': ['Split the page', 'Pisahkan bagian'],
  bold: ['Bold', 'Tebal'], italic: ['Italic', 'Miring'], underline: ['Underline', 'Garis bawah'], strike: ['Strikethrough', 'Coret'], mark: ['Highlight', 'Stabilo'],
  noMatch: ['Nothing found', 'Tidak ditemukan'], removeItem: ['Remove', 'Hapus'], addRow: ['Add row', 'Tambah baris'], addCol: ['Add column', 'Tambah kolom'], delRow: ['Delete last row', 'Hapus baris terakhir'], delCol: ['Delete last column', 'Hapus kolom terakhir'], options: ['Options', 'Pilihan'], edit: ['Edit', 'Ubah'], removed: ['Removed', 'Dihapus'],
  recording: ['Recording', 'Merekam'], stop: ['Stop and save', 'Berhenti dan simpan'], noMic: ['Notti cannot use the microphone. Allow it in the phone settings.', 'Notti tidak bisa memakai mikrofon. Izinkan di pengaturan ponsel.'], badPhoto: ['Notti cannot open this picture.', 'Notti tidak bisa membuka gambar ini.'],
  pen: ['Pen', 'Pena'], marker: ['Marker', 'Spidol'], hl: ['Highlighter', 'Stabilo'], pencil: ['Pencil', 'Pensil'], eraser: ['Eraser', 'Penghapus'], ruler: ['Ruler: straight lines', 'Penggaris: garis lurus'], colour: ['Colour {n}', 'Warna {n}'], moreColours: ['More colours', 'Warna lain'], drawHere: ['Drawing area', 'Area gambar'],
  's.ph': ['Search your notes', 'Cari di catatanmu'], 's.clear': ['Clear search', 'Hapus pencarian'], 's.best': ['Best match', 'Paling cocok'], 's.also': ['Also about this', 'Juga tentang ini'], 's.none': ['No note matches “{q}”.', 'Tidak ada catatan yang cocok dengan “{q}”.'], 's.recent': ['Recent notes', 'Catatan terakhir'],
  general: ['General', 'Umum'], advanced: ['Advanced', 'Lanjutan'], language: ['Language', 'Bahasa'], backup: ['Save a backup', 'Simpan cadangan'], 'backup.d': ['One file with all notes, photos and recordings', 'Satu file berisi semua catatan, foto, dan rekaman'], restoreB: ['Restore a backup', 'Pulihkan cadangan'], 'restoreB.d': ['Adds the notes from a backup file', 'Menambahkan catatan dari file cadangan'], intro: ['Show the introduction again', 'Tampilkan pengenalan lagi'], erase: ['Delete all notes', 'Hapus semua catatan'], 'erase.d': ['Removes everything from this device', 'Menghapus semuanya dari perangkat ini'],
  'erase.q': ['Delete all notes from this device?', 'Hapus semua catatan dari perangkat ini?'], 'erase.w': ['You cannot undo this. Save a backup first if you want to keep them.', 'Ini tidak bisa dibatalkan. Simpan cadangan dulu kalau masih perlu.'], 'erase.y': ['Delete everything', 'Hapus semuanya'], erased: ['All notes deleted', 'Semua catatan dihapus'],
  'forever.q': ['Delete this note forever?', 'Hapus catatan ini selamanya?'], 'forever.w': ['You cannot undo this.', 'Ini tidak bisa dibatalkan.'],
  usage: ['{n} notes, {s} MB on this device', '{n} catatan, {s} MB di perangkat ini'], backupSaved: ['Backup saved', 'Cadangan disimpan'], backupBad: ['This file is not a Notti backup.', 'File ini bukan cadangan Notti.'], backupIn1: ['1 note restored', '1 catatan dipulihkan'], backupIn: ['{n} notes restored', '{n} catatan dipulihkan'], backupKeep: ['Notes are only on this device. Save a backup before you change phones or remove the app.', 'Catatan hanya ada di perangkat ini. Simpan cadangan sebelum ganti ponsel atau hapus aplikasi.'],
  noSave: ['Notti could not save. Free some space on this device.', 'Notti gagal menyimpan. Kosongkan ruang di perangkat ini.'], copied: ['Copied', 'Disalin'], failed: ['That did not work. Try again.', 'Gagal. Coba lagi.'],
  licences: ['Rubik font: SIL Open Font License. Phosphor icons: MIT License.', 'Fon Rubik: SIL Open Font License. Ikon Phosphor: MIT License.'],
};
export const lang = { now: 'en' };
export const setLang = l => { lang.now = l === 'id' ? 'id' : 'en'; document.documentElement.lang = lang.now; };
export const t = (k, v = {}) => T[k][lang.now === 'id' ? 1 : 0].replace(/\{(\w)\}/g, (_, x) => v[x]);
export const count = (k, n) => t(n === 1 ? k + '1' : k, { n });

// Starter notes. A string is a line of text; "[] " is a to-do, "# " a heading, "- " a bullet, "1 " a numbered step.
const S = {
  shopping: [['Weekly shopping', '[] Rice', '[] Eggs', '[] Fruit'], ['Belanja mingguan', '[] Beras', '[] Telur', '[] Buah']],
  trip: [['My next trip', '# Before I go', '[] Book the hotel', '[] Pack a charger', '# Places to see', '- '], ['Perjalanan berikutnya', '# Sebelum berangkat', '[] Pesan hotel', '[] Bawa pengisi daya', '# Tempat yang mau dilihat', '- ']],
  recipe: [['A recipe to keep', '# What you need', '- ', '# How to make it', '1 '], ['Resep favorit', '# Bahan', '- ', '# Cara membuat', '1 ']],
  study: [['Study notes', '# Main idea', '', '# Words to learn', '- ', '# Questions to ask', '[] '], ['Catatan belajar', '# Gagasan utama', '', '# Istilah baru', '- ', '# Yang mau ditanyakan', '[] ']],
  idea: [['Ideas', '# The idea', '', '# First small step', '[] '], ['Ide', '# Idenya', '', '# Langkah kecil pertama', '[] ']],
  journal: [['My journal', '# Something good today', '', '# Something on my mind', ''], ['Jurnalku', '# Hal baik hari ini', '', '# Yang sedang kupikirkan', '']],
};
export const topics = Object.keys(S);
export function template(topic) {
  const [title, ...lines] = S[topic][lang.now === 'id' ? 1 : 0];
  const kinds = { '[]': 'todo', '#': 'h', '-': 'ul', 1: 'ol' };
  return { title, blocks: lines.map(l => { const m = /^(\[\]|#|-|1) (.*)$/.exec(l); return m ? { t: kinds[m[1]], h: m[2] } : { t: 'text', h: l }; }) };
}
