/* BJK Spor — basketbol oyuncu adı normalleştirme ve tekilleştirme (ortak modül)
   Tarayıcıda window.PlayerNames, Node betiklerinde require('../docs/player-names.js') ile kullanılır.
   Amaç: tüm basketbol oyuncularını "Adı Soyadı" biçiminde ve tekilleşmiş göstermek:
   - "LAST, FIRST" (EuroLeague API / Excel) → "First Last IV/Jr."
   - "Soyadı Adı" yazılmış Excel satırları → "Adı Soyadı" (ör. "Crawford Jordon" → "Jordan Crawford")
   - yazım farkı / sıra farkı ile oluşan kopya satırları aynı takımda (ve ligde) ağırlıklı ortalamayla birleştirmek. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PlayerNames = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Alnum, küçük harf, Türkçe/diacritic sadeleştirilmiş anahtar
  function normKey(s) {
    return String(s == null ? '' : s).toLocaleLowerCase('tr').normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9]/g, '');
  }

  // Türkçe büyük harfleri doğru küçülten yardımcı (I→ı riski olmadan; İ→i, I→i)
  const UPPER_TO_LOWER = { 'İ': 'i', 'I': 'i', 'Ş': 'ş', 'Ğ': 'ğ', 'Ç': 'ç', 'Ö': 'ö', 'Ü': 'ü', 'Â': 'â', 'Î': 'î', 'Û': 'û' };
  function smartLower(s) {
    let out = '';
    for (const ch of String(s)) {
      if (UPPER_TO_LOWER[ch]) out += UPPER_TO_LOWER[ch];
      else if (/[A-Z]/.test(ch)) out += ch.toLowerCase();
      else out += ch;
    }
    return out;
  }

  // Bilinen özel yazımlar (token bazında). Anahtar: normKey(token)
  const CASE_FIX = {
    daquan: 'DaQuan', dejulius: 'DeJulius', mckissic: 'McKissic', mckinley: 'McKinley',
    mccollum: 'McCollum', mcneace: 'McNeace', mcintyre: 'McIntyre', mckinney: 'McKinney',
    deshawn: 'DeShawn', deandre: 'DeAndre', dangelo: "D'Angelo", oshae: "O'Shae",
  };

  // Sıra düzeltmeleri: ham ad (normKey) → kanonik "Adı Soyadı"
  // Kaynak Excel'de "Soyadı Adı" yazılmış oyuncular ve yazım/sıra kopyaları.
  const CANON_RAW = {
    // EuroLeague (el)
    sestinanate: 'Nathan Sestina',
    washingtontyty: 'Tyty Washington Jr.',
    perrinzach: 'Zacharie Perrin',
    baldwinwade: 'Wade Baldwin IV',
    howardmarkus: 'Markus Howard',
    koncharjohn: 'John Konchar',
    plotasnikos: 'Nikos Plotas',
    rogkavopoulosnikos: 'Nikolaos Rogkavopoulos',
    lauvergnejoffrey: 'Joffrey Lauvergne',
    sybandja: 'Bandja Sy',
    smithnick: 'Nick Smith Jr.',
    maozinhajoao: 'Joao Maozinha',
    // Basketbol Süper Ligi (bsl)
    abmasmax: 'Max Abmas',
    akyazilithomas: 'Thomas Akyazili',
    cookkeandre: 'Keandre Cook',
    gorenertibet: 'Tibet Gorener',
    hanlanolivier: 'Olivier Hanlan',
    hortonchris: 'Chris Horton',
    thomaskhyri: 'Khyri Thomas',
    uthoffjarrod: 'Jarrod Uthoff',
    yilmazozan: 'Ozan Yilmaz',
    osmaniercan: 'Ercan Osmani',
    papagiannisgeorgios: 'Georgios Papagiannis',
    russelldaron: 'Daron Russell',
    yustasanti: 'Santi Yusta',
    fenemenruzgar: 'Ruzgar Fenemen',
    koyunalex: 'Alex Koyun',
    perezalexei: 'Alexei Perez',
    birsenmetecan: 'Metecan Birsen',
    walkerivlonnie: 'Lonnie Walker IV',
    sissokomady: 'Mady Sissoko',
    davismike: 'Mike Davis Jr.',
    webbjames: 'James Webb III',
    binghammarcus: 'Marcus Bingham',
    yanckadir: 'Kadir Yanc',
    gulaslangani: 'Gani Gulaslan',
    karamuhammed: 'Muhammed Kara',
    crawfordjordon: 'Jordan Crawford',
    munsonkendall: 'Kendall Munson',
    sayilihakan: 'Hakan Sayili',
    starksmarkel: 'Markel Starks',
    yapiciegemen: 'Egemen Yapici',
    yildizyalin: 'Yalin Yildiz',
    apaydinleon: 'Leon Apaydin',
    browngabriel: 'Gabriel Brown',
    carterterrell: 'Terrell Carter',
    reynoldsshavar: 'Shavar Reynolds',
    bostonbj: 'B.J. Boston',
    hammroyce: 'Royce Hamm',
    mestogluyigit: 'Yigit Mestoglu',
    tillmanxavier: 'Xavier Tillman',
    yeboahakwasi: 'Akwasi Yeboah',
    harrisonshaquille: 'Shaquille Harrison',
    guneyalican: 'Alican Guney',
    baileyvictor: 'Victor Bailey',
    kyhrijaquanthomas: 'Khyri Jaquan Thomas',
  };

  // EuroLeague API'sinden (LAST, FIRST) elde edilen ad/sözlük tohumları
  const SEED_FIRST = 'aj alberto alec alessandro aliou alize allan alvaro amir andreas andres ante anthony antonio arijan armando armoni arnas austin azuolas bo bodian bonzie both brancou braxton bruno cameron carlik carsen chima chris christian chuma clement codi collin conor cory damian damion dan daniel dario darius daulton david davion davis dejan derrick devon dj donta duane dustin dwayne dylan dzanan ebuka edgaras elie elijah ercan ethan eugene evan facundo filip frank furkan gabriele garrison georgios giampaolo gonzalo guerschon hugo ignas isaac ish j jacob jae jaime jared jaron jasiel jason jaylen jeremy jerian jimmy joel johannes johnny jonas jordan josep josh juancho justin justinian kai kamar kameron keaton keenan kendrick kenneth kessler kevarrius kevin kobi konstantinos kosta kostas kyle lamar leandro leopold luca mamadi maodo marcio marcowen marcus marek mario marius marjon marko mathias matteo matthew mbaye mckinley metecan mfiondu mikael miles moses mouhamed mouhamet moustapha nadir nathan neal nick nicolo nigel nikola ognjen olek olivier omari oscar oshae ousmane patty pj rasheed rj robert rodions rokas roman saben santi sasha scottie sebastian semi sertac shane shavon stanley stefan sterling sylvain tadas tai talen terry theo thomas timothe tj tomas tommaso tonye tornike tosan tremont trent tyrese tyrique tyson tyty umoja vasilije vladimir wade walter wendell wenyen will william yam yves zach';
  const SEED_LAST = 'abalde allman alston ayayi bacon bacot badio balcerowski baldasso baldwin baugh beauchamp bello bertans besson bingham birsen blakeney blazevic blossomgame bolmaro bolomboy bonga brissett brizuela brooks brown bryant burnell butkevicius butler campazzo cardenas carr carter cavaliere clark clyburn coffey cole colson corbalan crowder da dada davidovac dejulius diakite diarra diop diouf dobric dokossi dotson dozier duarte edwards etienne evans evbuomwan fall faried faye feliz fernando fodzo forrest fournier francisco franks frazier frisch gabriel gach german gibson grant grigonis guduric hackett hall hayes hayesdavis hernangomez herrera hifi hoard hommes horton izundu jantunen jekiri jessup johnson joksimovic jokubaitis jones joseph juzang kabengele key klintman kokila koloko kondic korkmaz kramer kurucs lakic larkin lawson leaf leday lee lessort lighty lo loyd lucic luwawucabarrot madar malcolm maledon martin massa mathews melli micic millermcintyre mills milutinov minaya mintz mirotic mitoglou moneke moore morgan musa ndiaye nebo nkamhoua norris nowell ntilikina nunn nwora obst odiase ojeleye okeke okobo omoruyi osetkowski osmani oturu pajola papagiannis papanikolaou parra payne peters petrusev pons pradilla procida puerto punter rayman rhoden ricci rivero robinson saintsupery sako sanli santos sargiunas saric satoransky sedekerskis sestina shengelia shields shorts silva simmons sleva smith sorkin spagnolo stevens stewart strazel tanaskovic tarpey tavares taylor theis thiemann thompson toppin tubelis tucker ulanovas umude valanciunas vezenkov vildoza voigtmann wainright walkup wallace ward warren washington waters weilerbabb wilbekin wiley wright yabusele yusta zizic';
  // BSL/EL/BJK verisindeki doğru sıralı adlardan eklenen yaygın adlar (otomatik ters çevirmeyi önlemek için)
  const SEED_EXTRA_FIRST = 'kadir berk furkan melih onuralp yigit yiğit oemer omer efe can kaan mustafa mahir yaman yusuf sehmus burak emirhan tolga ridvan cevher anil dogus mete ata goktug emircan kerem sadik yagiz zek bugrahan bugra kevrem sarp ege mert berkay canberk enes kartal ozgur muhsin yunus metecan ali emir cengiz tarik salih ibrahim ismail mehmet ahmet hasan huseyin osman fatih serkan hakan murat ilker volkan sinan baris cem deniz arda alp eren altan atahan paulius metahan daron erkan mike yohan myles mathis edwin lorenz markus kenan zacharie rolands niels justus tobias daquan lonnie patrick johnathan nemanja marcelinho abdrahamane agustin juan dwight khadeen tomer john gur iffe devin diego nicola stefano tyler bryant jean omiros nikos panagiotis eleftherios dimitris nikolaos joao maozinha joffrey vanja bandja derek gabriel sergio eli maksym mouhamadou awudu davide francesco kaodirichi dovydas deividas killian mady dain rodrigue andrej shaquielle max keandre tibet anzejs khyri jarrod ozan ismet aleksa malachi damien isiaha luka maxim mateusz marcquise trevion peyton dogan ty edon alexei qj boubacar okben boo matt alex bryce javon leyton martynas brandon ergi warren nate metehan amadou egehan errick james keye dallas demircan oumar vrenz berkan chimezie aleksej dyshawn jerome kj alen nysier fabian roberto gani muhammed michal ishmael steven yavuz rashard cyril xavier kendall yakuba markel briante egemen yalin leon terrell jamuni shavar mantas yigitcan treshawn bj isaiah troy royce brady akwasi ismael kris jerrick tim tony uros mustapha victor tyron jhonathan erten brae chasson player ruzgar shaquille alican emanuel muhaymin adem';
  const EXTRA_FIRST = new Set(SEED_EXTRA_FIRST.split(/\s+/).map(normKey).filter(Boolean));

  const FIRST = new Set(SEED_FIRST.split(/\s+/).map(normKey).filter(Boolean));
  const LAST = new Set(SEED_LAST.split(/\s+/).map(normKey).filter(Boolean));
  for (const x of EXTRA_FIRST) FIRST.add(x);

  // Takma ad eşleştirmeleri (aynı oyuncunun kısa/uzun adı) — kimlik anahtarı için
  const TOKEN_ALIAS = {
    nate: 'nathan', nikos: 'nikolaos', zach: 'zacharie', zachary: 'zacharie',
    tyty: 'tyty', tj: 'tj', pj: 'pj', rj: 'rj', aj: 'aj', kj: 'kj', dj: 'dj', bj: 'bj',
  };

  const SUFFIX_RE = /^(jr\.?|sr\.?|ii|iii|iv|v)$/i;
  function canonSuffix(s) {
    const k = normKey(s);
    if (k === 'jr') return 'Jr.';
    if (k === 'sr') return 'Sr.';
    if (k === 'ii') return 'II';
    if (k === 'iii') return 'III';
    if (k === 'iv') return 'IV';
    if (k === 'v') return 'V';
    return '';
  }

  function titleSegment(seg, origToken) {
    if (!seg) return '';
    const key = normKey(seg);
    if (CASE_FIX[key]) return CASE_FIX[key];
    // 2 harfli baş harf ikilileri: Tj, Pj, Rj, Aj... → TJ, PJ, RJ, AJ
    if (/^[a-zA-Z][jJ]$/.test(seg) && seg.length === 2) return seg.toUpperCase();
    const hasLower = /[a-zçğıöşüâîû]/.test(seg);
    const hasUpper = /[A-ZÇĞİÖŞÜÂÎÛ]/.test(seg);
    if (hasLower && hasUpper) {
      const upRatio = (seg.match(/[A-ZÇĞİÖŞÜÂÎÛ]/g) || []).length / seg.length;
      if (upRatio > 0.6) {
        // DeJULIUS gibi: tamamı büyük yazılmış kabul edip baş harf dışını küçült
        const low = smartLower(seg);
        return (low.charAt(0) === 'i' && seg.charAt(0) === 'İ' ? 'İ' : low.charAt(0).toUpperCase()) + low.slice(1);
      }
      return seg;
    }
    const low = smartLower(seg);
    const first = low.charAt(0) === 'i' && seg.charAt(0) === 'İ' ? 'İ' : low.charAt(0).toUpperCase();
    return first + low.slice(1);
  }

  function titleToken(tok) {
    if (!tok) return '';
    // Noktalı baş harf grubu: B.J., P.J., Q.J., A.J., K.J.
    if (/^([A-Za-z]\.)+[A-Za-z]?\.?$/.test(tok)) return tok.toUpperCase().replace(/\s+/g, '');
    // Tire / kesme işareti: her parçayı ayrı biçimlendir
    const parts = tok.split(/([-'])/);
    return parts.map(p => (p === '-' || p === "'" ? p : titleSegment(p, tok))).join('');
  }

  function looksLikeSuffix(tok) {
    return SUFFIX_RE.test(String(tok || '').replace(/\.$/, ''));
  }

  // Ham adı {tokens (First Last sırasına çevrilmemiş ham haliyle), suffix} olarak ayrıştır.
  // "LAST, FIRST" → tokens: [FIRST..., LAST...]; "First Last, Jr." → tokens: [First, Last], suffix Jr.
  function parseNameParts(raw) {
    let s = String(raw == null ? '' : raw).replace(/\s+/g, ' ').trim();
    let suffix = '';
    if (!s) return { tokens: [], suffix: '' };
    if (s.includes(',')) {
      const parts = s.split(',').map(x => x.trim()).filter(Boolean);
      if (parts.length >= 2) {
        if (looksLikeSuffix(parts[1].replace(/\s+/g, ''))) {
          // "First Last, Jr."
          suffix = canonSuffix(parts[1]);
          s = parts[0];
        } else {
          // "LAST [SUFFIX], FIRST ..."
          let lastPart = parts[0];
          const firstPart = parts.slice(1).join(' ');
          const lw = lastPart.split(' ').filter(Boolean);
          if (lw.length > 1 && looksLikeSuffix(lw[lw.length - 1])) {
            suffix = canonSuffix(lw.pop());
            lastPart = lw.join(' ');
          }
          s = (firstPart + ' ' + lastPart).replace(/\s+/g, ' ').trim();
        }
      }
    }
    let toks = s.split(' ').filter(Boolean);
    if (toks.length > 1 && looksLikeSuffix(toks[toks.length - 1])) {
      suffix = suffix || canonSuffix(toks.pop());
    }
    return { tokens: toks, suffix };
  }

  // Genel "Soyadı Adı" → "Adı Soyadı" düzeltmesi: son belirteç bilinen bir adsa ve ilki değilse çevir.
  function fixOrder(tokens) {
    if (tokens.length < 2) return tokens;
    const fk = normKey(tokens[0]);
    const lk = normKey(tokens[tokens.length - 1]);
    const fFirst = FIRST.has(fk), lFirst = FIRST.has(lk);
    // Yalnızca son belirteç kesin bir ad ve ilki değilse çevir (soyadların ad listesiyle çakışmasına karşı muhafazakâr)
    if (lFirst && !fFirst) return [tokens[tokens.length - 1], ...tokens.slice(0, -1)];
    return tokens;
  }

  // Tek adı "Adı Soyadı [Jr./IV]" biçimine getirir.
  function toFirstLast(raw) {
    if (raw == null) return '';
    const rawStr = String(raw).replace(/\s+/g, ' ').trim();
    if (!rawStr) return '';
    const ck = normKey(rawStr);
    if (CANON_RAW[ck]) return CANON_RAW[ck];
    const parsed = parseNameParts(rawStr);
    let toks = parsed.tokens.slice();
    if (!toks.length) return rawStr;
    toks = fixOrder(toks);
    // Düzeltme sonrası tekrar haritaya bak (ör. başka sırada yazılmış olabilir)
    const k2 = normKey(toks.join(' '));
    if (CANON_RAW[k2]) return CANON_RAW[k2];
    const formatted = toks.map(titleToken).join(' ');
    return parsed.suffix ? `${formatted} ${parsed.suffix}` : formatted;
  }

  // Kimlik anahtarı: sıra/son ek fark etmeksizin normalize edilmiş belirteçler (takma ad eşlemesiyle)
  function identityKey(raw) {
    const { tokens } = parseNameParts(toFirstLast(raw));
    return tokens.map(normKey).filter(Boolean).map(t => TOKEN_ALIAS[t] || t).sort().join(' ');
  }

  function lev(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 2) return 9;
    const m = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      let prev = m[0]; m[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const tmp = m[j];
        m[j] = Math.min(m[j] + 1, m[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
        prev = tmp;
      }
    }
    return m[b.length];
  }

  function tokensSimilar(a, b) {
    if (a === b) return true;
    const aa = TOKEN_ALIAS[a] || a, bb = TOKEN_ALIAS[b] || b;
    if (aa === bb) return true;
    if (Math.min(a.length, b.length) >= 4 && lev(a, b) <= 1) return true;
    if (Math.min(a.length, b.length) >= 3 && (a.startsWith(b) || b.startsWith(a))) return true;
    return false;
  }

  // İki adın aynı kişi olma ihtimali (harf sırası karışık, tek harf yazım hatası, kısaltma)
  function namesLikelySame(a, b) {
    const ta = parseNameParts(toFirstLast(a)).tokens.map(normKey).filter(Boolean);
    const tb = parseNameParts(toFirstLast(b)).tokens.map(normKey).filter(Boolean);
    if (!ta.length || ta.length !== tb.length) return false;
    const sa = [...ta].sort(), sb = [...tb].sort();
    let diffs = 0;
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] === sb[i]) continue;
      if (tokensSimilar(sa[i], sb[i])) diffs++;
      else return false;
    }
    return diffs <= 1;
  }

  const STAT_KEYS = ['min', 'pts', 'p2m', 'p2a', 'p3m', 'p3a', 'ftm', 'fta', 'reb', 'ast', 'stl', 'to', 'blk', 'pir'];

  function namePreferenceScore(name, games) {
    // daha çok maç, son ek (Jr./III/IV) varlığı, daha uzun ad → tercih
    const p = parseNameParts(name);
    return (p.suffix ? 1000 : 0) + name.replace(/[^A-Za-zÇĞİÖŞÜçğıöşü]/g, '').length * 10 + (games || 0);
  }

  function sameStats(a, b) {
    if (a.m !== b.m || (a.gs || 0) !== (b.gs || 0)) return false;
    for (const k of STAT_KEYS) {
      if (typeof a[k] === 'number' || typeof b[k] === 'number') {
        if (Math.abs((+a[k] || 0) - (+b[k] || 0)) > 1e-6) return false;
      }
    }
    return true;
  }

  function mergeGroup(rows) {
    if (rows.length === 1) return rows[0];
    // Aynı istatistiğe sahip birebir kopya satırlar varsa onları at
    const uniq = [];
    for (const r of rows) {
      if (!uniq.some(u => sameStats(u, r))) uniq.push(r);
    }
    if (uniq.length === 1) return uniq[0];
    const totalM = uniq.reduce((t, r) => t + (+r.m || 0), 0);
    const totalGs = uniq.reduce((t, r) => t + (+r.gs || 0), 0);
    const merged = { ...uniq[0] };
    merged.m = totalM;
    merged.gs = totalGs;
    for (const k of STAT_KEYS) {
      if (uniq.some(r => typeof r[k] === 'number')) {
        const v = totalM ? uniq.reduce((t, r) => t + ((+r[k] || 0) * (+r.m || 0)), 0) / totalM : 0;
        merged[k] = +v.toFixed(3);
      }
    }
    const teams = [];
    for (const r of uniq) for (const t of (r.teams || [r.team])) if (t && !teams.includes(t)) teams.push(t);
    merged.team = teams.join(' / ');
    if (teams.length > 1) merged.teams = teams;
    else delete merged.teams;
    // Kanonik ad: tüm kümede en uzun/tam yazım (ör. Nikolaos, Nathan, Tyty Washington Jr.)
    let best = toFirstLast(uniq[0].name), bestScore = namePreferenceScore(best, totalM);
    for (const r of uniq.slice(1)) {
      const n = toFirstLast(r.name);
      const sc = namePreferenceScore(n, totalM);
      if (sc > bestScore) { best = n; bestScore = sc; }
    }
    merged.name = best;
    return merged;
  }

  // Lig oyuncu listesini (lig-basketbol.json el/bsl) normalize et ve kopyaları birleştir.
  function normalizeLeaguePlayers(players) {
    if (!Array.isArray(players)) return players;
    const rows = players.map(p => ({ ...p, name: toFirstLast(p.name) }));
    // 1) Aynı kimlik anahtarı → küme
    const groups = new Map();
    for (const r of rows) {
      const key = identityKey(r.name);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    // 2) Aynı takımda yazım farkı (ör. Jordon/Jordan, Crowford/Crawford) → birleştir (union-find)
    const keys = [...groups.keys()];
    const parent = new Map(keys.map(k => [k, k]));
    const find = x => { while (parent.get(x) !== x) { parent.set(x, parent.get(parent.get(x))); x = parent.get(x); } return x; };
    const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
    const rep = new Map(keys.map(k => [k, groups.get(k).map(r => toFirstLast(r.name))[0]]));
    const teamSet = new Map(keys.map(k => [k, new Set(groups.get(k).flatMap(r => r.teams || [r.team || '']))]));
    for (let i = 0; i < keys.length; i++) {
      for (let j = i + 1; j < keys.length; j++) {
        const ka = keys[i], kb = keys[j];
        if (find(ka) === find(kb)) continue;
        // aynı takımda mı?
        let shared = false;
        for (const t of teamSet.get(ka)) if (t && teamSet.get(kb).has(t)) { shared = true; break; }
        if (!shared) continue;
        if (namesLikelySame(rep.get(ka), rep.get(kb))) union(ka, kb);
      }
    }
    const merged = new Map();
    for (const k of keys) {
      const root = find(k);
      if (!merged.has(root)) merged.set(root, []);
      merged.get(root).push(...groups.get(k));
    }
    const out = [];
    for (const k of keys) {
      const root = find(k);
      if (!merged.has(root)) continue;
      out.push(mergeGroup(merged.get(root)));
      merged.delete(root);
    }
    return out;
  }

  // Beşiktaş kadrosu gibi tekil listelerde sadece adları biçimlendir (oyun kayıtlarını bozmadan).
  function formatNames(players) {
    if (!Array.isArray(players)) return players;
    return players.map(p => ({ ...p, name: toFirstLast(p.name) }));
  }

  // API oyuncu listesi: adları "Adı Soyadı" yap
  function normalizeApiPlayers(players) {
    if (!Array.isArray(players)) return players;
    return players.map(p => ({ ...p, name: toFirstLast(p.name) }));
  }

  return {
    normKey, toFirstLast, identityKey, namesLikelySame, normalizeLeaguePlayers,
    formatNames, normalizeApiPlayers, parseNameParts, STAT_KEYS, _FIRST: FIRST,
  };
});
