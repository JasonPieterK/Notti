// Is this password one that guessing programs try first? Checked here, because the server never sees the password.
const WORDS = `password passphrase passw0rd kata sandi katasandi rahasia sayang sayangku cintaku bismillah alhamdulillah indonesia jakarta bandung surabaya garuda merdeka
qwerty qwertyuiop qwertyui asdfgh asdfghjkl zxcvbn zxcvbnm azerty qazwsx qazwsxedc qweasdzxc iloveyou iloveu loveyou letmein welcome admin administrator login master
dragon monkey football baseball basketball superman batman spiderman pokemon sunshine princess shadow michael jordan charlie jennifer computer internet samsung google
whatever trustno startrek starwars liverpool chelsea arsenal barcelona manchester manutd juventus realmadrid persib persija naruto doraemon notti notes catatan secret
changeme default guest access hello helloworld freedom mustang killer flower butterfly chocolate diamond forever family summer winter spring autumn blink blackpink bangtan`.split(/\s+/);
const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890123456789', 'qwertyuiopasdfghjklzxcvbnm', 'qazwsxedcrfvtgbyhnujmikolp'];
const RUNS = ROWS.flatMap(r => [r, [...r].reverse().join('')]);
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', 8: 'b', '@': 'a', '$': 's', '!': 'i' };

/** Takes known words, keyboard runs, repeats, years and the person's own email out. Little left means easy to guess. */
export function common(password, email = '') {
  const low = password.toLowerCase(), names = email.toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 3);
  const words = [...WORDS, ...names].filter(x => x.length > 3).sort((a, b) => b.length - a.length);
  const left = text => {
    let rest = text.replace(/[^\p{L}\p{N}]/gu, ''), score = 0;
    for (const w of words) if (rest.includes(w)) { rest = rest.split(w).join(' '); score++; }
    rest = rest.replace(/(19|20)\d\d/g, () => { score++; return ' '; });
    // Runs such as 1234, abcd or asdf count as one character.
    for (let i = 0; i < rest.length;) {
      let n = 1;
      while (i + n < rest.length && RUNS.some(r => r.includes(rest.slice(i, i + n + 1)))) n++;
      if (rest[i] !== ' ') score++;
      i += n > 2 ? n : 1;
    }
    return score;
  };
  const unleet = [...low].map(c => LEET[c] || c).join('');
  return /^(.{1,5})\1+.{0,3}$/su.test(low) || new Set(low).size < 5 || Math.min(left(low), left(unleet)) < 6;
}
