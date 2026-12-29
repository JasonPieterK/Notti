//! Notti search core. Runs as WebAssembly in the app; no network, no dependencies on the browser.
use serde::{Deserialize, Serialize};
use std::cell::RefCell;

#[derive(Deserialize)]
struct Input {
    id: String,
    title: String,
    tags: String,
    body: String,
}

struct Doc {
    id: String,
    title: Vec<String>,
    tags: Vec<String>,
    body: Vec<String>,
    raw: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Hit {
    pub id: String,
    pub score: u32,
    /// Text around the first match, split so the page can highlight `hit` safely.
    pub before: String,
    pub hit: String,
    pub after: String,
}

/// Words people type around the thing they want ("find my note about japan").
const FILLER: &[&str] = &[
    "find", "search", "show", "my", "me", "the", "a", "an", "note", "notes", "about", "for", "of", "in", "on", "to",
    "with", "where", "is", "are", "i", "cari", "carikan", "tampilkan", "catatan", "tentang", "yang", "di", "ke",
    "dari", "untuk", "dengan", "saya", "aku", "ku", "dan", "and",
];

fn fold(c: char) -> char {
    match c {
        'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' => 'a',
        'è' | 'é' | 'ê' | 'ë' | 'ē' => 'e',
        'ì' | 'í' | 'î' | 'ï' | 'ī' => 'i',
        'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ō' => 'o',
        'ù' | 'ú' | 'û' | 'ü' | 'ū' => 'u',
        'ñ' => 'n',
        'ç' => 'c',
        c => c,
    }
}

fn norm(word: &str) -> String {
    word.chars().flat_map(char::to_lowercase).map(fold).collect()
}

fn words(text: &str) -> impl Iterator<Item = &str> {
    text.split(|c: char| !c.is_alphanumeric()).filter(|w| !w.is_empty())
}

fn tokens(text: &str) -> Vec<String> {
    words(text).map(norm).collect()
}

/// True when the words differ by one typo: a changed, missing, extra or swapped letter.
fn one_typo(a: &str, b: &str) -> bool {
    let (a, b): (Vec<char>, Vec<char>) = (a.chars().collect(), b.chars().collect());
    let (short, long) = if a.len() <= b.len() { (&a, &b) } else { (&b, &a) };
    if long.len() - short.len() > 1 {
        return false;
    }
    let same = short.iter().zip(long).take_while(|(x, y)| x == y).count();
    if short.len() < long.len() {
        return short[same..] == long[same + 1..];
    }
    let rest = |n: usize| short.get(same + n..).unwrap_or(&[]) == long.get(same + n..).unwrap_or(&[]);
    rest(1) || (same + 1 < short.len() && short[same] == long[same + 1] && short[same + 1] == long[same] && rest(2))
}

/// 3 = same word, 2 = starts with it, 1 = one typo, 0 = no match.
fn quality(query: &str, word: &str) -> u32 {
    if word == query {
        3
    } else if word.starts_with(query) {
        2
    } else if query.chars().count() >= 4 && one_typo(query, word) {
        1
    } else {
        0
    }
}

fn best(query: &str, list: &[String]) -> u32 {
    list.iter().map(|w| quality(query, w)).max().unwrap_or(0)
}

fn snippet(raw: &str, query: &[String]) -> (String, String, String) {
    let found = words(raw)
        .map(|w| (w, query.iter().map(|q| quality(q, &norm(w))).max().unwrap_or(0)))
        .filter(|(_, q)| *q > 0)
        .max_by(|a, b| a.1.cmp(&b.1).then(std::cmp::Ordering::Greater)); // the first of the best
    let Some((word, _)) = found else {
        return (raw.chars().take(110).collect(), String::new(), String::new());
    };
    let start = word.as_ptr() as usize - raw.as_ptr() as usize;
    let (head, tail) = (&raw[..start], &raw[start + word.len()..]);
    let skip = head.chars().count().saturating_sub(32);
    let mut before: String = head.chars().skip(skip).collect();
    if skip > 0 {
        // Start on a whole word.
        before = format!("…{}", before.split_once(' ').map_or(before.as_str(), |(_, r)| r));
    }
    (before, word.to_string(), tail.chars().take(80).collect())
}

#[derive(Default)]
pub struct Index(Vec<Doc>);

impl Index {
    pub fn put(&mut self, json: &str) -> Result<(), serde_json::Error> {
        let n: Input = serde_json::from_str(json)?;
        self.remove(&n.id);
        self.0.push(Doc {
            title: tokens(&n.title),
            tags: tokens(&n.tags),
            body: tokens(&n.body),
            id: n.id,
            raw: n.body,
        });
        Ok(())
    }

    pub fn remove(&mut self, id: &str) {
        self.0.retain(|d| d.id != id);
    }

    pub fn search(&self, text: &str) -> Vec<Hit> {
        let all = tokens(text);
        let mut query: Vec<String> = all.iter().filter(|w| !FILLER.contains(&w.as_str())).cloned().collect();
        if query.is_empty() {
            query = all; // The user searched for a filler word itself.
        }
        if query.is_empty() {
            return vec![];
        }
        let mut hits: Vec<Hit> = self
            .0
            .iter()
            .filter_map(|d| {
                let per_word = query.iter().map(|q| best(q, &d.title) * 6 + best(q, &d.tags) * 4 + best(q, &d.body) * 2);
                let (score, matched) = per_word.fold((0, 0), |(s, m), x| (s + x, m + u32::from(x > 0)));
                if matched == 0 {
                    return None;
                }
                let (before, hit, after) = snippet(&d.raw, &query);
                // A note with every word beats a note with one strong word.
                Some(Hit { id: d.id.clone(), score: score + matched * 40, before, hit, after })
            })
            .collect();
        hits.sort_by(|a, b| b.score.cmp(&a.score));
        hits.truncate(50);
        hits
    }
}

thread_local!(static INDEX: RefCell<Index> = RefCell::default());

/// Memory for one string from JavaScript. The next call that takes `ptr, len` frees it.
#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    Box::into_raw(vec![0u8; len].into_boxed_slice()) as *mut u8
}

/// # Safety
/// `ptr` must come from `alloc(len)` and must not be used again.
unsafe fn take(ptr: *mut u8, len: usize) -> String {
    let bytes = Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len));
    String::from_utf8_lossy(&bytes).into_owned()
}

/// # Safety
/// See `take`.
#[no_mangle]
pub unsafe extern "C" fn put(ptr: *mut u8, len: usize) -> bool {
    let json = take(ptr, len);
    INDEX.with_borrow_mut(|i| i.put(&json).is_ok())
}

/// # Safety
/// See `take`.
#[no_mangle]
pub unsafe extern "C" fn remove(ptr: *mut u8, len: usize) {
    let id = take(ptr, len);
    INDEX.with_borrow_mut(|i| i.remove(&id));
}

/// Returns a JSON list after its length (4 bytes). JavaScript frees both with `release`.
/// One 32-bit value goes back: old WebViews cannot take a 64-bit one.
/// # Safety
/// See `take`.
#[no_mangle]
pub unsafe extern "C" fn search(ptr: *mut u8, len: usize) -> *mut u8 {
    let text = take(ptr, len);
    let hits = INDEX.with_borrow(|i| i.search(&text));
    let json = serde_json::to_vec(&hits).unwrap_or_default();
    let mut out = (json.len() as u32).to_le_bytes().to_vec();
    out.extend(json);
    Box::into_raw(out.into_boxed_slice()) as *mut u8
}

/// # Safety
/// See `take`.
#[no_mangle]
pub unsafe extern "C" fn release(ptr: *mut u8, len: usize) {
    drop(Box::from_raw(std::ptr::slice_from_raw_parts_mut(ptr, len)));
}

#[cfg(test)]
mod tests {
    use super::*;

    fn index() -> Index {
        let mut i = Index::default();
        for (id, title, tags, body) in [
            ("jp", "Japan trip", "travel", "Day 1 is Tokyo. Land at Haneda at 8:50, then the train to Asakusa."),
            ("pack", "Packing list", "", "Yen, adapter, warm socks for Japan"),
            ("cafe", "Café baru", "", "Kopi susu di Bandung"),
        ] {
            i.put(&serde_json::json!({"id": id, "title": title, "tags": tags, "body": body}).to_string()).unwrap();
        }
        i
    }
    fn ids(q: &str) -> Vec<String> {
        index().search(q).into_iter().map(|h| h.id).collect()
    }

    #[test]
    fn ranks_title_first_and_ignores_filler() {
        assert_eq!(ids("find my note about japan"), ["jp", "pack"]);
        assert_eq!(ids("cari catatan tentang bandung"), ["cafe"]);
    }
    #[test]
    fn forgives_accents_prefixes_and_one_typo() {
        assert_eq!(ids("cafe"), ["cafe"]);
        assert_eq!(ids("asak"), ["jp"]);
        for q in ["tokio", "tokoy", "toky", "tokyoo"] {
            assert_eq!(ids(q), ["jp"], "{q}");
        }
        assert!(ids("zebra").is_empty() && ids("  ").is_empty() && ids("?!").is_empty());
    }
    #[test]
    fn marks_the_match_and_replaces_notes() {
        let h = &index().search("asakusa")[0];
        assert_eq!(h.hit, "Asakusa");
        assert!(h.before.starts_with('…') && h.after == ".");
        let mut i = index();
        i.put(r#"{"id":"jp","title":"Bali","tags":"","body":""}"#).unwrap();
        assert!(i.search("tokyo").is_empty());
        i.remove("jp");
        assert!(i.search("bali").is_empty());
        assert!(i.put("not json").is_err());
    }
}
