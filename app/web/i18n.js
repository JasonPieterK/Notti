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
  hint: ['Tap here for your next page', 'Ketuk di sini untuk halaman berikutnya'], closeTip: ['Close tip', 'Tutup petunjuk'],
  now: ['Just now', 'Baru saja'], starter: ['Starter note', 'Catatan awal'],
  search: ['Search', 'Cari'], new: ['New page', 'Halaman baru'], inbox: ['Inbox', 'Kotak masuk'], workspace: ['Workspace menu', 'Menu ruang kerja'],
  today: ['Today', 'Hari ini'], yesterday: ['Yesterday', 'Kemarin'], week: ['Past 7 days', '7 hari terakhir'], older: ['Older', 'Lebih lama'],
  recents: ['Recents', 'Terbaru'], favorites: ['Favorites', 'Favorit'], private: ['Private', 'Pribadi'], noInside: ['No pages inside', 'Tidak ada halaman di dalamnya'],
  expand: ['Show pages inside {t}', 'Tampilkan halaman di dalam {t}'], pageOptions: ['Options for {t}', 'Pilihan untuk {t}'], addInside: ['Add a page inside {t}', 'Tambah halaman di dalam {t}'],
  'in.u': ['You are all caught up', 'Semua sudah terbaca'], 'in.s': ['Nothing new here.', 'Belum ada yang baru.'],
  rename: ['Rename', 'Ganti nama'], save: ['Save', 'Simpan'],
  trash: ['Trash', 'Sampah'], 'trash.sub': ['Pages stay here for 30 days. Then they are deleted.', 'Halaman disimpan di sini 30 hari, lalu dihapus.'], 'trash.empty': ['Trash is empty.', 'Sampah kosong.'],
  settings: ['Settings', 'Pengaturan'],
  untitled: ['Untitled', 'Tanpa judul'], titlePh: ['Title', 'Judul'], bodyPh: ['Write, or tap + to add something', 'Tulis, atau ketuk + untuk menambah'],
  use: ['Start from:', 'Mulai dari:'],
  linked1: ['1 note links here', '1 catatan menaut ke sini'], linked: ['{n} notes link here', '{n} catatan menaut ke sini'],
  more: ['More', 'Lainnya'], share: ['Share', 'Bagikan'], actions: ['Actions', 'Tindakan'], favorite: ['Add to Favorites', 'Tambah ke Favorit'], unfavorite: ['Remove from Favorites', 'Hapus dari Favorit'],
  copyPage: ['Copy page contents', 'Salin isi halaman'], duplicate: ['Duplicate', 'Duplikat'], copyOf: ['{t} (copy)', '{t} (salinan)'], move: ['Move to', 'Pindah ke'], del: ['Move to Trash', 'Buang ke Sampah'],
  addIcon: ['Add icon', 'Tambah ikon'], changeIcon: ['Change icon', 'Ganti ikon'], removeIcon: ['Remove icon', 'Hapus ikon'], icon: ['Icon', 'Ikon'], addCover: ['Add cover', 'Tambah sampul'], changeCover: ['Change cover', 'Ganti sampul'], path: ['View breadcrumb', 'Lihat jalur'],
  'font.': ['Default', 'Bawaan'], 'font.serif': ['Serif', 'Serif'], 'font.mono': ['Mono', 'Mono'],
  deleted: ['Moved to Trash', 'Dibuang ke Sampah'], undo: ['Undo', 'Urungkan'], redo: ['Redo', 'Ulangi'], restore: ['Restore', 'Pulihkan'], forever: ['Delete forever', 'Hapus selamanya'], restored: ['Page restored', 'Halaman dipulihkan'],
  add: ['Add to this note', 'Tambah ke catatan'], style: ['Text style', 'Gaya teks'], hideKb: ['Hide keyboard', 'Tutup papan ketik'],
  text: ['Text', 'Teks'], 'text.d': ['Just write', 'Tulis saja'], h: ['Heading 1', 'Judul 1'], 'h.d': ['Big section title', 'Judul bagian besar'], h2: ['Heading 2', 'Judul 2'], 'h2.d': ['Medium title', 'Judul sedang'], h3: ['Heading 3', 'Judul 3'], 'h3.d': ['Small title', 'Judul kecil'],
  toggle: ['Toggle list', 'Daftar lipat'], 'toggle.d': ['Hide lines under it', 'Sembunyikan isi di bawahnya'], th: ['Toggle heading 1', 'Judul lipat 1'], 'th.d': ['A title that folds', 'Judul yang bisa dilipat'], th2: ['Toggle heading 2', 'Judul lipat 2'], 'th2.d': ['A title that folds', 'Judul yang bisa dilipat'], th3: ['Toggle heading 3', 'Judul lipat 3'], 'th3.d': ['A title that folds', 'Judul yang bisa dilipat'],
  callout: ['Callout', 'Kotak sorotan'], 'callout.d': ['A box that stands out', 'Kotak yang menonjol'], video: ['Video', 'Video'], 'video.d': ['From this device', 'Dari perangkat ini'], file: ['File', 'Berkas'], 'file.d': ['Attach any file', 'Lampirkan berkas apa saja'], web: ['Web link', 'Tautan web'], 'web.d': ['A link as a card', 'Tautan berbentuk kartu'], code: ['Code', 'Kode'], 'code.d': ['With a copy button', 'Dengan tombol salin'], eq: ['Equation', 'Rumus'], 'eq.d': ['Maths, written in TeX', 'Matematika dalam TeX'], toc: ['Table of contents', 'Daftar isi'], 'toc.d': ['Links to the headings', 'Tautan ke judul'],
  basic: ['Basic', 'Dasar'], media: ['Media', 'Media'], advanced: ['Advanced', 'Lanjutan'], tomorrow: ['Tomorrow', 'Besok'], mention: ['Mention a page or date', 'Sebut halaman atau tanggal'],
  blockMenu: ['Block actions', 'Tindakan blok'], turnInto: ['Turn into', 'Ubah menjadi'], colourT: ['Colour', 'Warna'], up: ['Move up', 'Naikkan'], down: ['Move down', 'Turunkan'], indent: ['Indent', 'Geser ke dalam'], outdent: ['Outdent', 'Geser ke luar'],
  caption: ['Caption', 'Keterangan'], copyCode: ['Copy code', 'Salin kode'], saveFile: ['Save file', 'Simpan berkas'], openLink: ['Open link', 'Buka tautan'], editLink: ['Change address', 'Ganti alamat'],
  rowAbove: ['Insert row above', 'Sisipkan baris di atas'], rowBelow: ['Insert row below', 'Sisipkan baris di bawah'], colLeft: ['Insert column left', 'Sisipkan kolom di kiri'], colRight: ['Insert column right', 'Sisipkan kolom di kanan'], headRow: ['Header row on or off', 'Baris judul nyala atau mati'],
  tocEmpty: ['Add headings to list them here.', 'Tambah judul agar muncul di sini.'], tooBig: ['This file is larger than 50 MB.', 'Berkas ini lebih dari 50 MB.'], badInput: ['Check what you typed.', 'Periksa yang kamu ketik.'], fileSaved: ['File saved', 'Berkas disimpan'],
  'c.none': ['Default', 'Bawaan'], 'c.gray': ['Gray', 'Abu-abu'], 'c.brown': ['Brown', 'Cokelat'], 'c.orange': ['Orange', 'Jingga'], 'c.yellow': ['Yellow', 'Kuning'], 'c.green': ['Green', 'Hijau'], 'c.blue': ['Blue', 'Biru'], 'c.purple': ['Purple', 'Ungu'], 'c.pink': ['Pink', 'Merah muda'], 'c.red': ['Red', 'Merah'], 'c.bg': ['{c} background', 'Latar {c}'], todo: ['To-do list', 'Daftar tugas'], 'todo.d': ['Tick things off', 'Centang yang selesai'], ul: ['Bullet list', 'Daftar poin'], 'ul.d': ['Short points', 'Poin singkat'], ol: ['Numbered list', 'Daftar nomor'], 'ol.d': ['Steps in order', 'Langkah berurutan'], quote: ['Quote', 'Kutipan'], 'quote.d': ['Words from someone', 'Kata orang lain'],
  table: ['Table', 'Tabel'], 'table.d': ['Rows and columns', 'Baris dan kolom'], draw: ['Drawing', 'Gambar'], 'draw.d': ['Pen, marker, ruler', 'Pena, spidol, penggaris'], photo: ['Photo', 'Foto'], 'photo.d': ['From this device', 'Dari perangkat ini'], audio: ['Voice recording', 'Rekaman suara'], 'audio.d': ['Use the microphone', 'Pakai mikrofon'], page: ['Page inside this note', 'Halaman di dalam catatan'], 'page.d': ['A note in a note', 'Catatan dalam catatan'], link: ['Link to a note', 'Tautan ke catatan'], 'link.d': ['Connect two notes', 'Hubungkan dua catatan'], hr: ['Line', 'Garis'], 'hr.d': ['Split the page', 'Pisahkan bagian'],
  bold: ['Bold', 'Tebal'], italic: ['Italic', 'Miring'], underline: ['Underline', 'Garis bawah'], strike: ['Strikethrough', 'Coret'], mark: ['Highlight', 'Stabilo'],
  noMatch: ['Nothing found', 'Tidak ditemukan'], removeItem: ['Remove', 'Hapus'], delRow: ['Delete row', 'Hapus baris'], delCol: ['Delete column', 'Hapus kolom'], options: ['Options', 'Pilihan'], edit: ['Edit', 'Ubah'], removed: ['Removed', 'Dihapus'],
  recording: ['Recording', 'Merekam'], stop: ['Stop and save', 'Berhenti dan simpan'], noMic: ['Notti cannot use the microphone. Allow it in the phone settings.', 'Notti tidak bisa memakai mikrofon. Izinkan di pengaturan ponsel.'], badPhoto: ['Notti cannot open this picture.', 'Notti tidak bisa membuka gambar ini.'],
  pen: ['Pen', 'Pena'], marker: ['Marker', 'Spidol'], hl: ['Highlighter', 'Stabilo'], pencil: ['Pencil', 'Pensil'], eraser: ['Eraser', 'Penghapus'], ruler: ['Ruler: straight lines', 'Penggaris: garis lurus'], colour: ['Colour {n}', 'Warna {n}'], moreColours: ['More colours', 'Warna lain'], drawHere: ['Drawing area', 'Area gambar'],
  's.ph': ['Search for anything…', 'Cari apa saja…'], 's.clear': ['Close search', 'Tutup pencarian'], 's.none': ['No page matches “{q}”.', 'Tidak ada halaman yang cocok dengan “{q}”.'], 's.filter': ['Filter', 'Saring'], 's.titles': ['Titles only', 'Judul saja'], 's.newest': ['Last edited first', 'Terakhir diubah dulu'], 's.in': ['in {t}', 'di {t}'],
  preferences: ['Preferences', 'Preferensi'], theme: ['Theme', 'Tema'], 'theme.d': ['For Notti on this device', 'Untuk Notti di perangkat ini'], system: ['Use system setting', 'Ikuti sistem'], light: ['Light', 'Terang'], dark: ['Dark', 'Gelap'],
  language: ['Language', 'Bahasa'], 'language.d': ['For menus and buttons', 'Untuk menu dan tombol'], offline: ['Offline', 'Luring'], offlineAll: ['All pages work without internet.', 'Semua halaman bisa dibuka tanpa internet.'],
  backups: ['Backup', 'Cadangan'], backup: ['Save a backup', 'Simpan cadangan'], 'backup.d': ['One file with all pages, photos and recordings', 'Satu file berisi semua halaman, foto, dan rekaman'], restoreB: ['Restore a backup', 'Pulihkan cadangan'], 'restoreB.d': ['Adds the pages from a backup file', 'Menambahkan halaman dari file cadangan'],
  privacy: ['Privacy', 'Privasi'], privacyText: ['Your pages stay on this device. Notti sends nothing.', 'Halamanmu tetap di perangkat ini. Notti tidak mengirim apa pun.'], help: ['Help', 'Bantuan'], intro: ['Show the introduction again', 'Tampilkan pengenalan lagi'], danger: ['Danger zone', 'Zona berbahaya'], erase: ['Delete all pages', 'Hapus semua halaman'], 'erase.d': ['Removes everything from this device', 'Menghapus semuanya dari perangkat ini'],
  'erase.q': ['Delete all pages from this device?', 'Hapus semua halaman dari perangkat ini?'], 'erase.w': ['You cannot undo this. Save a backup first if you want to keep them.', 'Ini tidak bisa dibatalkan. Simpan cadangan dulu kalau masih perlu.'], 'erase.y': ['Delete everything', 'Hapus semuanya'], erased: ['All pages deleted', 'Semua halaman dihapus'],
  'forever.q': ['Delete this page forever?', 'Hapus halaman ini selamanya?'], 'forever.w': ['This also deletes the pages inside it. You cannot undo this.', 'Halaman di dalamnya ikut terhapus. Ini tidak bisa dibatalkan.'],
  usage: ['{n} pages, {s} MB on this device', '{n} halaman, {s} MB di perangkat ini'], backupSaved: ['Backup saved', 'Cadangan disimpan'], backupBad: ['This file is not a Notti backup.', 'File ini bukan cadangan Notti.'], backupIn1: ['1 page restored', '1 halaman dipulihkan'], backupIn: ['{n} pages restored', '{n} halaman dipulihkan'],
  noSave: ['Notti could not save. Free some space on this device.', 'Notti gagal menyimpan. Kosongkan ruang di perangkat ini.'], copied: ['Copied', 'Disalin'], failed: ['That did not work. Try again.', 'Gagal. Coba lagi.'],
  licences: ['Rubik font: SIL Open Font License. Phosphor icons and KaTeX: MIT License.', 'Fon Rubik: SIL Open Font License. Ikon Phosphor dan KaTeX: MIT License.'],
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
