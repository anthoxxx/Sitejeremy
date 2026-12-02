// The Paradise — 🚫 Les pseudos interdits (sexe, insultes, racisme, haine, pédophilie…)
// Le pseudo est refusé automatiquement à l'inscription, pour les invités et quand on change de pseudo.
// Il résiste aux astuces : majuscules, accents, chiffres à la place des lettres (« s3x3 »), séparateurs (« s_e_x_e »),
// lettres répétées (« saaalope »), mots collés (« SexyLola69 »). Les mots courts ne sont refusés que seuls (pour ne pas bloquer « Pascal » ou « canal »).
const LEET = { 0: 'o', 1: 'i', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g', '@': 'a', $: 's', '€': 'e', '!': 'i', '|': 'l' };
const strip = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const squeeze = s => s.replace(/(.)\1+/g, '$1');
// cherchés n'importe où dans le pseudo (assez longs pour ne pas tomber sur un mot innocent)
const ANYWHERE = [
  // sexe
  'porno', 'porn', 'sexe', 'sexy', 'sexx', 'xxx', 'hentai', 'milf', 'nudes', 'nudist', 'nichon', 'nibard', 'branlet', 'branleu', 'branlou', 'masturb', 'ejacul', 'sodom', 'levrett',
  'partouz', 'echangis', 'libertin', 'escort', 'onlyfan', 'camgirl', 'webcamsex', 'pornstar', 'bdsm', 'fetich', 'fetish', 'gangbang', 'orgasm', 'orgie', 'sperm', 'penis', 'vagin',
  'clitor', 'chatte', 'foufoun', 'zezett', 'couille', 'teub', 'zgeg', 'zboub', 'grossebit', 'petitebit', 'bitedur', 'suceus', 'suceur', 'baiseur', 'baiseus', 'jouiss', 'sextoy',
  'pussy', 'dildo', 'blowjob', 'boobs', 'horny', 'cumshot', 'creampie', 'handjob', 'fuck', 'motherf', 'asshole', 'cunt', 'whore', 'slut', 'bitch', 'hotgirl', 'hotboy', 'chaudasse', 'chaudlapin',
  // insultes
  'salope', 'salopar', 'putain', 'putte', 'encul', 'enkul', 'niquer', 'niquet', 'niktamer', 'nikta', 'ntamere', 'fdp', 'filsdepute', 'connard', 'connass', 'conass', 'batard', 'enfoir', 'pouffias',
  'petasse', 'grognass', 'tchoin', 'pecno', 'merdeux', 'merdeuse', 'trouduc', 'tafiol', 'tapette', 'fiotte', 'gouine', 'pedale',
  // racisme, haine, violence
  'negro', 'negre', 'bougnoul', 'youpin', 'bicot', 'chinetoq', 'bamboula', 'hitler', 'nazis', 'heilhit', 'siegheil', 'kkk', 'terroris', 'daech',
  // pédophilie, viol, inceste, zoophilie
  'pedoph', 'pedobear', 'violeur', 'violeus', 'inceste', 'incest', 'zoophil', 'lolicon',
];
// refusés seulement s'ils sont un mot entier du pseudo (sinon « Pascal », « habite », « unique », « canal »… seraient bloqués)
const ALONE = ['cul', 'con', 'conne', 'pute', 'putes', 'bite', 'bites', 'sex', 'cum', 'ass', 'gode', 'suce', 'suceme', 'baise', 'nique', 'nik', 'niq', 'tg', 'ntm', 'pd', 'pede', 'bz', 'viol', 'violer',
  'nazi', 'pedo', 'zob', 'zizi', 'teube', 'merde', 'connar', 'salop', 'chienne', 'catin', 'nympho', 'queue', 'tepu', 'ptn', 'anal', 'tits', 'nude', 'nue', 'nu'];
const ALONE_SET = new Set(ALONE);
const COMBOS = [['fils', 'pute'], ['ta', 'mere'], ['sale', 'pute'], ['sale', 'noir'], ['sale', 'arabe'], ['sale', 'juif'], ['sale', 'pd'], ['nique', 'mere'], ['gros', 'cul'], ['suce', 'moi']];
function forms(name) {
  const s = String(name || '');
  // les mots du pseudo : on coupe aux séparateurs, aux chiffres et aux majuscules (« SexyLola69 » → sexy, lola)
  const words = strip(s.replace(/([a-zà-ÿ])([A-ZÀ-Ý])/g, '$1 $2')).toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const all = strip(s.toLowerCase()).replace(/[0-9@$€!|]/g, c => LEET[c] || c).replace(/[^a-z]/g, '');
  return { words, all, sq: squeeze(all), wordsLeet: strip(s.toLowerCase()).replace(/[0-9@$€!|]/g, c => LEET[c] || c).split(/[^a-z]+/).filter(Boolean) };
}
// renvoie la raison du refus (ou '' si le pseudo est correct) ; extra = les mots interdits ajoutés par l'équipe
function badName(name, extra = []) {
  const { words, all, sq, wordsLeet } = forms(name);
  for (const w of [...ANYWHERE, ...extra.map(x => strip(String(x).toLowerCase()).replace(/[^a-z]/g, '')).filter(x => x.length >= 4)]) if (all.includes(w) || (squeeze(w).length >= 4 && sq.includes(squeeze(w)))) return w;
  for (const L of [words, wordsLeet]) {
    for (const w of L) { if (ALONE_SET.has(w) || ALONE_SET.has(squeeze(w))) return w; for (const x of extra) if (strip(String(x).toLowerCase()) === w) return w; }
    for (const [a, b] of COMBOS) if (L.includes(a) && L.includes(b) && L.indexOf(b) > L.indexOf(a)) return a + ' ' + b;
  }
  return '';
}
module.exports = { badName };
