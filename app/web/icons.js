// Page icons. A page keeps the name of its icon; pages from older versions keep an emoji, shown as the nearest icon.
import ALL from './iconset.js';

const OLD = Object.fromEntries(('📝 note-pencil 📌 push-pin ✅ check-circle ⭐ star 🔥 fire 💡 lightbulb 📚 books 📖 book-open 📓 notebook 📅 calendar-blank 🗓 calendar-dots 🗂 folders 📁 folder 📄 file-text 📊 chart-bar 📈 chart-line-up 💼 briefcase 💻 laptop 📱 device-mobile ✉ envelope 📞 phone 🔒 lock 🔑 key 🧰 toolbox 🛠 wrench ⚙ gear 🏠 house 🏫 student 🏢 buildings 🏥 hospital 🏖 umbrella 🏔 mountains 🗺 map-trifold ✈ airplane 🚗 car 🚲 bicycle 🚆 train 🛒 shopping-cart 🛍 handbag 💰 coins 💳 credit-card 🎁 gift 🍳 cooking-pot 🍜 bowl-food 🍎 orange 🥗 carrot ☕ coffee 🌱 plant 🌵 cactus 🌸 flower 🍂 leaf 🌙 moon ☀ sun 🌧 cloud-rain 🐱 cat 🐶 dog 🐰 rabbit 🦊 paw-print 🎵 music-notes 🎬 film-slate 🎨 palette 📷 camera 🎮 game-controller ⚽ soccer-ball 🏃 person-simple-run 🧘 person-simple-tai-chi ❤ heart 👋 hand-waving 😀 smiley 🤔 question 🎉 confetti 🚀 rocket 🎯 target '
  + '🎓 graduation-cap 📍 map-pin 💛 heart 🌤 cloud-sun ✏ pencil-simple 💬 chat-circle 🧭 compass 🧑 user 🔎 magnifying-glass 🧳 suitcase-rolling 🍽 fork-knife 🧹 broom 🙏 hands-praying 💪 barbell 🧺 basket 💸 money 🧾 receipt 🎂 cake 🎒 backpack 🧪 flask 🧬 dna').split(' ').reduce((out, x, i, all) => (i % 2 ? [...out, [all[i - 1], x]] : out), []));

/** The name of the icon for what a page holds; '' when it holds none. */
export const iconName = v => (!v ? '' : ALL[v] ? v : OLD[v.replaceAll('️', '')] || 'file-text');
export const iconPath = v => (v ? ALL[iconName(v)][0] : '');
export const pic = v => `<svg class="pic" viewBox="0 0 256 256" aria-hidden="true"><path d="${iconPath(v)}"/></svg>`;
/** For a CSS mask, where only an address can go. */
export const picUrl = v => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><path d="${iconPath(v)}"/></svg>`)}")`;

const COMMON = [...new Set(Object.values(OLD))];
// Indonesian words for the English search words of the set.
const ID = Object.fromEntries(('rumah house buku book catatan note tulis pencil pena pen kalender calendar tanggal calendar jam clock waktu clock bintang star hati heart cinta heart api fire lampu lightbulb ide lightbulb folder folder berkas file dokumen file surat envelope pesan chat telepon phone ponsel mobile komputer laptop kunci key gembok lock alat tools pengaturan gear sekolah school kuliah graduation belajar student kantor office kerja briefcase tas bag koper suitcase peta map lokasi map pesawat airplane mobil car sepeda bicycle motor motorcycle kereta train bus bus kapal boat belanja shopping uang money bayar payment hadiah gift makanan food makan fork minum drink kopi coffee teh tea buah fruit sayur carrot masak cooking kue cake tanaman plant pohon tree bunga flower daun leaf bulan moon matahari sun hujan rain awan cloud salju snow petir lightning gunung mountain laut waves air drop kucing cat anjing dog burung bird ikan fish kuda horse serangga bug hewan animal musik music lagu music film film video video kamera camera foto image gambar image permainan game bola ball olahraga sport lari run orang person pengguna user keluarga users anak baby wajah smiley senyum smiley sedih sad tangan hand mata eye telinga ear kesehatan health obat pill dokter stethoscope rumahsakit hospital grafik chart target target tujuan target centang check benar check salah x tanya question seru warning bahaya warning bendera flag lonceng bell cari search tambah plus hapus trash sampah trash simpan save unduh download unggah upload tautan link global globe dunia globe internet wifi baterai battery listrik plug jaringan network data database kode code robot robot roket rocket piala trophy medali medal mahkota crown ibadah church masjid mosque doa pray pakaian shirt sepatu sneaker kacamata glasses payung umbrella tidur bed kursi chair pintu door jendela window bersih broom sabun soap gunting scissors palu hammer obeng wrench lensa magnifying').split(' ').reduce((out, x, i, all) => (i % 2 ? [...out, [all[i - 1], x]] : out), []));

/** Up to `max` icon names for the typed words, English or Indonesian; common ones first. */
export function findIcons(q, max = 200) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return COMMON;
  const starts = (text, w) => (` ${text}`).includes(` ${w}`);
  const hit = name => words.every(w => {
    const also = ID[w] ? [ID[w]] : w.length > 2 ? Object.keys(ID).filter(k => k.startsWith(w)).map(k => ID[k]) : [];
    return [w, ...also].some(x => starts(ALL[name][1], x));
  });
  const rank = name => (name === words.join('-') || name === ID[words[0]] ? 0 : name.startsWith(words[0]) ? 1 : COMMON.includes(name) ? 2 : 3);
  return Object.keys(ALL).filter(hit).sort((a, b) => rank(a) - rank(b)).slice(0, max);
}
