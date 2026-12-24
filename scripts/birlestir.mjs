// bjk-spor — S1 (A1, A5, A6): Tek maç kaydı birleştirici, bayatlık koruması ve asist notu ayrıştırıcı.
// Sıfır dış bağımlılık, saf fonksiyonlar (tarayıcı/Node test edilebilir).
'use strict';

const TR_CHAR_MAP = { ç: 'c', ğ: 'g', ı: 'i', İ: 'i', ö: 'o', ş: 's', ü: 'u', ø: 'o', ł: 'l', đ: 'd', ß: 'ss', æ: 'ae' };

export function foldText(s) {
  return String(s == null ? '' : s)
    .replace(/[çğıİöşüøłđßæ]/gi, ch => TR_CHAR_MAP[ch] || TR_CHAR_MAP[ch.toLowerCase()] || ch)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normKey(s) {
  return foldText(s).replace(/[^a-z0-9]/g, '');
}

const OPP_STOPWORDS = new Set([
  'fc', 'sk', 'sc', 'bk', 'fk', 'cf', 'ac', 'as', 'afc', 'bc', 'kk', 'cb', 'ik', 'if', 'kv', 'nk', 'bb', 'sf', 'sfk',
  'club', 'spor', 'kulubu', 'basketbol', 'basketball', 'basket', 'belediyesi', 'belediye', 'olympique',
  'istanbul', 'belgrade', 'belgrad', 'athens', 'munich', 'munih', 'milan', 'milano',
  'fuzul', 'tarfin', 'meridianbet', 'mozzart', 'bet', 'armani', 'kosner', 'vitoria', 'gasteiz',
  '04', '05', '1903', '1905', '1907', 'de', 'la', 'el', 'the', 'st',
]);

const OPP_ALIASES = new Map([
  ['fenerbahcetarfinistanbul', 'fenerbahce'],
  ['fenerbahcetarfin', 'fenerbahce'],
  ['fenerbahcebeko', 'fenerbahce'],
  ['fenerbahce', 'fenerbahce'],
  ['bayerleverkusen', 'leverkusen'],
  ['bayer04leverkusen', 'leverkusen'],
  ['leverkusen', 'leverkusen'],
  ['erzurumspor', 'erzurum'],
  ['erzurumsporfk', 'erzurum'],
  ['erzurumbb', 'erzurum'],
  ['erzurum', 'erzurum'],
  ['olympiquemarseille', 'marseille'],
  ['olympiquedemarseille', 'marseille'],
  ['marseille', 'marseille'],
  ['amedsf', 'amed'],
  ['amedsfk', 'amed'],
  ['amedsportif', 'amed'],
  ['armanioliimpiamilan', 'olimpiamilano'],
  ['armaniolimpiamilan', 'olimpiamilano'],
  ['olimpiamilan', 'olimpiamilano'],
  ['olimpiamilano', 'olimpiamilano'],
  ['ea7emporioarmanimilan', 'olimpiamilano'],
  ['bioteknokorfezbasket', 'bioteknokentkorfez'],
  ['bioteknokentkorfez', 'bioteknokentkorfez'],
  ['bioteknokentkorfezbelediyesi', 'bioteknokentkorfez'],
  ['korfezbasket', 'bioteknokentkorfez'],
  ['korfez', 'bioteknokentkorfez'],
  ['fcbayernmunich', 'bayernmunich'],
  ['bayernmunih', 'bayernmunich'],
  ['bayernmunich', 'bayernmunich'],
  ['crvenazvezdameridianbetbelgrade', 'crvenazvezda'],
  ['crvenazvezda', 'crvenazvezda'],
  ['partizanmozzartbetbelgrade', 'partizan'],
  ['partizan', 'partizan'],
  ['kosnerbaskoniavitoriagasteiz', 'baskonia'],
  ['baskonia', 'baskonia'],
  ['fcbarcelona', 'barcelona'],
  ['barcelona', 'barcelona'],
  ['panathinaikosaktorathens', 'panathinaikos'],
  ['panathinaikos', 'panathinaikos'],
  ['esenlereroksporbasketball', 'esenlererokspor'],
  ['esenlererokspor', 'esenlererokspor'],
  ['aliagapetkimspor', 'aliagapetkim'],
  ['aliagapetkim', 'aliagapetkim'],
  ['caykurrizespor', 'caykurrizespor'],
  ['rizespor', 'caykurrizespor'],
  ['goztepe', 'goztepe'],
  ['eyupspor', 'eyupspor'],
  ['gaziantepfk', 'gaziantepfk'],
  ['unionstgilloise', 'unionsaintgilloise'],
  ['unionsaintgilloise', 'unionsaintgilloise'],
  ['royaleunionsaintgilloise', 'unionsaintgilloise'],
  ['yukateldenizlibasket', 'yukateldenizli'],
  ['yukateldenizli', 'yukateldenizli'],
  ['merkezefendibelediyesidenizlibasket', 'yukateldenizli'],
  ['anadoluefessk', 'anadoluefes'],
  ['anadoluefes', 'anadoluefes'],
  ['bahcesehirkolejisk', 'bahcesehirkoleji'],
  ['bahcesehirkoleji', 'bahcesehirkoleji'],
  ['trabzonsporbk', 'trabzonspor'],
  ['trabzonspor', 'trabzonspor'],
  ['dubaibasketball', 'dubai'],
  ['dubai', 'dubai'],
  ['valenciabasket', 'valencia'],
  ['valencia', 'valencia'],
]);

export function normOpponent(name) {
  const full = normKey(name);
  if (!full) return '';
  if (OPP_ALIASES.has(full)) return OPP_ALIASES.get(full);
  const tokens = foldText(name)
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter(w => !OPP_STOPWORDS.has(w));
  const core = tokens.join('');
  if (OPP_ALIASES.has(core)) return OPP_ALIASES.get(core);
  return core || full;
}

function lev(a, b) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 3) return 9;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

export function sameOpponent(a, b) {
  const ka = normOpponent(a);
  const kb = normOpponent(b);
  if (!ka || !kb) return false;
  if (ka === kb) return true;
  const minL = Math.min(ka.length, kb.length);
  const maxL = Math.max(ka.length, kb.length);
  if (minL >= 5 && (ka.includes(kb) || kb.includes(ka)) && minL / maxL >= 0.55) return true;
  if (minL >= 6 && lev(ka, kb) <= 2) return true;
  return false;
}

export function isFriendlyCompetition(name) {
  return /friendl|haz[iı]rl[iı]k|exhibition|preseason/i.test(String(name || ''));
}

export function normCompetition(name, sport = 'futbol') {
  const raw = String(name || '').trim();
  const k = foldText(raw);
  if (isFriendlyCompetition(raw)) return 'Hazırlık';
  if (sport === 'basketbol') {
    if (/euroleague|turkish airlines euroleague|\be\b|^el$/i.test(k)) return 'EuroLeague';
    if (/bsl|super lig|basketbol super|turkiye sigorta|ing basketbol/i.test(k)) return 'BSL';
    if (/kupa|cup/i.test(k)) return 'Türkiye Kupası';
    return raw || 'EuroLeague';
  }
  if (/super (kupa|cup)/i.test(k)) return 'Süper Kupa';
  if (/super lig|turkish super|trendyol/i.test(k) && !/avrupa|uefa|europa|konferans|sampiyon/.test(k)) return 'Süper Lig';
  if (/konferans|conference/i.test(k)) return 'UEFA Konferans Ligi';
  if (/avrupa|europa/i.test(k)) return 'UEFA Avrupa Ligi';
  if (/sampiyon|champions/i.test(k)) return 'UEFA Şampiyonlar Ligi';
  if (/kupa|cup/i.test(k)) return 'Türkiye Kupası';
  return raw || 'Süper Lig';
}

export function isBjkName(s) {
  return /be[sş]ikta[sş]/i.test(String(s || ''));
}

// ---------- Tarih & KST yardımcıları ----------
export function hasExplicitTime(s) {
  return typeof s === 'string' && /T\d{2}:\d{2}/.test(s);
}

export function parseTimestampMs(s) {
  if (!s) return null;
  if (typeof s === 'number' && Number.isFinite(s)) return s;
  const str = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    // Saat bilinmiyorsa Türkiye gün sonu yerine UTC öğlen referansı (tarih farkı hesabında kayma olmasın)
    const ms = Date.parse(str + 'T12:00:00Z');
    return Number.isNaN(ms) ? null : ms;
  }
  const ms = Date.parse(str);
  return Number.isNaN(ms) ? null : ms;
}

export function toUtcDate(s) {
  if (!s) return null;
  const str = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const ms = Date.parse(str);
  if (Number.isNaN(ms)) return null;
  return new Date(ms).toISOString().slice(0, 10);
}

export function toKstDate(s) {
  if (!s) return null;
  const str = String(s).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
  const ms = Date.parse(str);
  if (Number.isNaN(ms)) return null;
  const kst = new Date(ms + 9 * 3600e3);
  return kst.toISOString().slice(0, 10);
}

export function dayDiff(d1, d2) {
  if (!d1 || !d2) return Infinity;
  const a = Date.parse(String(d1).slice(0, 10) + 'T00:00:00Z');
  const b = Date.parse(String(d2).slice(0, 10) + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return Infinity;
  return Math.round((a - b) / 86400e3);
}

function minDayDiff(a, b) {
  const datesA = [...new Set([a.date, a.utcDate, a.kstDate].filter(Boolean))];
  const datesB = [...new Set([b.date, b.utcDate, b.kstDate].filter(Boolean))];
  let best = Infinity;
  for (const da of datesA) {
    for (const db of datesB) {
      const d = Math.abs(dayDiff(da, db));
      if (d < best) best = d;
    }
  }
  return best;
}

// ---------- A6: Asist notu ayrıştırma ----------
const PEN_RE = /^(?:pen|pen\.|penalti|penaltı|penalty|pk)$/i;
const OG_RE = /^(?:k\.?\s*k\.?|kk|kendi\s+kalesine|og|own\s+goal)$/i;

export function parseGoalNote(note) {
  const raw = String(note == null ? '' : note).trim();
  if (!raw) return { raw: '', clean: '', kind: 'none', assistPlayer: null };
  // Eksik/tek taraflı parantezleri (ör. "Hyeon-gyu Oh)" veya "(Orkun Kökçü") temizle
  const clean = raw.replace(/^[\s(\[]+/, '').replace(/[\s)\]]+$/, '').replace(/\s+/g, ' ').trim();
  if (!clean) return { raw, clean: '', kind: 'none', assistPlayer: null };
  if (PEN_RE.test(clean)) return { raw, clean: 'pen', kind: 'penalty', assistPlayer: null };
  if (OG_RE.test(clean)) return { raw, clean: 'k.k.', kind: 'own_goal', assistPlayer: null };
  // Bileşik not kontrolü (ör. "pen, ..." veya "k.k.")
  if (/^(?:pen|penalt[iı])\b/i.test(clean) && clean.length <= 12) return { raw, clean: 'pen', kind: 'penalty', assistPlayer: null };
  if (/^(?:k\.?\s*k\.?|kendi\s+kalesine)\b/i.test(clean)) return { raw, clean: 'k.k.', kind: 'own_goal', assistPlayer: null };
  return { raw, clean, kind: 'assist', assistPlayer: clean };
}

// ---------- A1: Tek maç kaydı birleştirme ----------
const numOrNull = v => {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function apiStatusKind(st) {
  const s = String(st || '').toUpperCase().trim();
  if (/^(PST|POST|PPD|CANC|ABD|SUSP|POSTPONED|CANCELLED)$/.test(s)) return 'postponed';
  if (/^(LIVE|IN|1H|2H|HT|ET|Q1|Q2|Q3|Q4|OT|BT|P)$/.test(s)) return 'live';
  if (/^(FT|AET|PEN|AOT|FINAL|PLAYED|RESULT)$/.test(s)) return 'finished';
  return 'scheduled';
}

function isOvertimeStatus(st, quarters) {
  const s = String(st || '').toUpperCase().trim();
  if (/^(AOT|OT|AET|PEN)$/.test(s)) return true;
  if (quarters && quarters.extra && Object.keys(quarters.extra).length > 0) return true;
  if (quarters && Array.isArray(quarters.home) && quarters.home.length > 4) return true;
  return false;
}

function calcResult(sport, bjkScore, oppScore) {
  if (bjkScore == null || oppScore == null) return null;
  if (bjkScore > oppScore) return 'G';
  if (bjkScore < oppScore) return 'M';
  return sport === 'futbol' ? 'B' : 'M';
}

function buildCanonicalId(sport, date, competition, rival, home) {
  const compSlug = normKey(competition).slice(0, 8) || 'mac';
  const oppSlug = normOpponent(rival).slice(0, 14) || 'rakip';
  return `${sport[0]}-${date || 'tarihsiz'}-${compSlug}-${home ? 'e' : 'd'}-${oppSlug}`;
}

function normalizeExcelMatch(sport, m, details, updatedFallback) {
  const isF = sport === 'futbol';
  const competition = normCompetition(isF ? m.Organizasyon : m.org, sport);
  if (competition === 'Hazırlık') return null;
  const rival = String(isF ? m.Rakip : m.rival || '').trim();
  const date = toUtcDate(m.date);
  if (!date || !rival) return null;
  const home = isF ? !/dep/i.test(String(m.Saha || '')) : Boolean(m.bjkHome);
  const bjkScore = numOrNull(isF ? m['Atılan'] : m.pts);
  const oppScore = numOrNull(isF ? m['Yenilen'] : m.opp);
  const hasScore = bjkScore != null && oppScore != null;
  const det = isF ? (details && details[date]) : null;
  const hasDetail = isF
    ? Boolean(det && Array.isArray(det.players) && det.players.length > 0)
    : Boolean(m.team && Object.keys(m.team).length > 0);
  return {
    sport,
    competition,
    round: String(isF ? (m.Tur || '') : (m.roundLabel || (m.round ? `${m.round}. tur` : ''))).trim(),
    home,
    rival,
    date,
    dateTime: m.dateTime || date,
    utcDate: date,
    kstDate: hasExplicitTime(m.dateTime) ? toKstDate(m.dateTime) : date,
    hasTime: hasExplicitTime(m.dateTime),
    venue: String(isF ? (m.Stadyum || '') : (m.venue || '')).trim(),
    bjkScore,
    oppScore,
    homeScore: hasScore ? (home ? bjkScore : oppScore) : null,
    awayScore: hasScore ? (home ? oppScore : bjkScore) : null,
    res: (isF ? m['Sonuç'] : m.res) || calcResult(sport, bjkScore, oppScore),
    status: hasScore ? (hasDetail ? 'detay tamam' : 'skor geldi') : 'planlandı',
    source: m.source || 'Excel',
    sources: Array.isArray(m.sources) ? [...new Set(m.sources)] : ['excel'],
    updated: m.updated || updatedFallback || null,
    apiId: m.apiId || null,
    excelNo: isF ? (m.No ?? null) : (m.no ?? null),
    overtime: Boolean(m.overtime),
    quarters: m.quarters || null,
    hasDetail,
    conflict: m.conflict || null,
    needsReview: Boolean(m.needsReview),
    reviewLabel: m.reviewLabel || null,
    _excelRaw: m,
    // Yalnız canlı kaynaktan yazılmış önceki kayıt Excel skoru sayılmaz (düzeltilen skor sahte çelişki üretmesin)
    _excelScore: hasScore && (!Array.isArray(m.sources) || m.sources.includes('excel')) ? { bjk: bjkScore, opp: oppScore } : null,
  };
}

function normalizeApiFixture(sport, fx, bjkTeamId, apiSource, apiChecked) {
  if (!fx || !fx.home || !fx.away) return null;
  const lgName = (fx.league && fx.league.name) || '';
  if (isFriendlyCompetition(lgName)) return null;
  const competition = normCompetition(lgName, sport);
  if (competition === 'Hazırlık') return null;

  const homeIsBjk = (bjkTeamId != null && String(fx.home.id) === String(bjkTeamId)) || isBjkName(fx.home.name);
  const awayIsBjk = (bjkTeamId != null && String(fx.away.id) === String(bjkTeamId)) || isBjkName(fx.away.name);
  if (!homeIsBjk && !awayIsBjk) return null;
  const home = homeIsBjk;
  const rival = String(home ? fx.away.name : fx.home.name || '').trim();
  if (!rival) return null;

  const rawDate = String(fx.date || '').trim();
  const utcDate = toUtcDate(rawDate);
  if (!utcDate) return null;
  const kstDate = toKstDate(rawDate);
  const hasTime = hasExplicitTime(rawDate);

  const kind = apiStatusKind(fx.status);
  const hs = numOrNull(fx.hs);
  const as = numOrNull(fx.as);
  const hasScore = (kind === 'finished' || kind === 'live') && hs != null && as != null;
  const bjkScore = hasScore ? (home ? hs : as) : null;
  const oppScore = hasScore ? (home ? as : hs) : null;
  const quarters = fx.quarters || null;
  const overtime = isOvertimeStatus(fx.status, quarters);

  let status = 'planlandı';
  if (kind === 'postponed') status = 'ertelendi';
  else if (kind === 'live') status = 'canlı';
  else if (kind === 'finished' && hasScore) status = fx.hasDetail ? 'detay tamam' : 'skor geldi';

  return {
    sport,
    competition,
    round: String((fx.league && fx.league.round) || '').trim(),
    home,
    rival,
    date: utcDate,
    dateTime: rawDate,
    utcDate,
    kstDate,
    hasTime,
    venue: String(fx.venue || '').trim(),
    bjkScore,
    oppScore,
    homeScore: hasScore ? hs : null,
    awayScore: hasScore ? as : null,
    res: kind === 'finished' ? calcResult(sport, bjkScore, oppScore) : null,
    status,
    source: fx.source || apiSource || (sport === 'futbol' ? 'ESPN' : 'EuroLeague'),
    sources: ['api'],
    updated: fx.updated || apiChecked || null,
    apiId: fx.id || null,
    excelNo: null,
    overtime,
    quarters,
    hasDetail: Boolean(fx.hasDetail),
    conflict: null,
    needsReview: false,
    reviewLabel: null,
    _apiRaw: fx,
    _apiStatus: fx.status,
    _apiScore: hasScore && kind === 'finished' ? { bjk: bjkScore, opp: oppScore } : null,
  };
}

function normalizeExtraFixture(sport, fx, sourceName, updatedFallback) {
  if (!fx) return null;
  const competition = normCompetition(fx.org || fx.league || (sport === 'basketbol' ? 'BSL' : 'Süper Lig'), sport);
  if (competition === 'Hazırlık') return null;

  let home, rival;
  if (fx.opp != null && typeof fx.home === 'boolean') {
    home = fx.home;
    rival = String(fx.opp).trim();
  } else if (fx.home && fx.away) {
    const hBjk = isBjkName(fx.home);
    const aBjk = isBjkName(fx.away);
    if (!hBjk && !aBjk) return null;
    home = hBjk;
    rival = String(home ? fx.away : fx.home).trim();
  } else {
    return null;
  }
  const rawDate = String(fx.date || '').trim();
  const utcDate = toUtcDate(rawDate);
  if (!utcDate || !rival) return null;
  const hasTime = hasExplicitTime(rawDate);
  const kind = apiStatusKind(fx.status);
  return {
    sport,
    competition,
    round: String(fx.round || fx.week || '').trim(),
    home,
    rival,
    date: utcDate,
    dateTime: rawDate,
    utcDate,
    kstDate: hasTime ? toKstDate(rawDate) : utcDate,
    hasTime,
    venue: String(fx.venue || '').trim(),
    bjkScore: null,
    oppScore: null,
    homeScore: null,
    awayScore: null,
    res: null,
    status: kind === 'postponed' ? 'ertelendi' : 'planlandı',
    source: fx.source || sourceName || 'Excel',
    sources: /^(EuroLeague|ESPN)$/i.test(String(fx.source || '')) ? ['api'] : ['excel'],
    updated: updatedFallback || null,
    apiId: fx.id || null,
    excelNo: null,
    overtime: false,
    quarters: null,
    hasDetail: false,
    conflict: null,
    needsReview: false,
    reviewLabel: null,
    note: fx.note || '',
  };
}

export function matchRecordsCompatible(a, b) {
  if (!a || !b) return false;
  if (a.sport !== b.sport) return false;
  if (a.competition !== b.competition) return false;
  if (a.home !== b.home) return false;
  if (!sameOpponent(a.rival, b.rival)) return false;
  return minDayDiff(a, b) <= 1;
}

function mergeTwo(base, incoming, nowIso) {
  const merged = { ...base };
  const sources = new Set([...(base.sources || []), ...(incoming.sources || [])]);
  merged.sources = [...sources];

  // Tarih & saat: kesin saatli (hasTime) canlı kaynak her zaman tarihsiz/saatsiz kaydı zenginleştirir
  if (incoming.hasTime && (!base.hasTime || incoming.sources.includes('api'))) {
    merged.dateTime = incoming.dateTime;
    merged.utcDate = incoming.utcDate;
    merged.kstDate = incoming.kstDate;
    merged.hasTime = true;
    // Excel'de tarih zaten varsa mevcut matris anahtarını (details[date]) koru; yoksa UTC tarihi al
    if (!base._excelRaw) merged.date = incoming.utcDate;
  }

  // Boş değerle ezmeme: venue, round, apiId, excelNo, quarters
  if (!merged.venue && incoming.venue) merged.venue = incoming.venue;
  if (!merged.round && incoming.round) merged.round = incoming.round;
  if (!merged.apiId && incoming.apiId) merged.apiId = incoming.apiId;
  if (merged.excelNo == null && incoming.excelNo != null) merged.excelNo = incoming.excelNo;
  if (!merged.quarters && incoming.quarters) merged.quarters = incoming.quarters;
  if (incoming.overtime) merged.overtime = true;
  if (incoming._excelRaw && !merged._excelRaw) merged._excelRaw = incoming._excelRaw;
  if (incoming._apiRaw && !merged._apiRaw) merged._apiRaw = incoming._apiRaw;
  if (incoming.hasDetail) merged.hasDetail = true;

  // Skor birleştirme & çelişki tespiti
  const exScore = base._excelScore || incoming._excelScore;
  const apScore = base._apiScore || incoming._apiScore;
  merged._excelScore = exScore || null;
  merged._apiScore = apScore || null;

  if (exScore && apScore) {
    if (exScore.bjk !== apScore.bjk || exScore.opp !== apScore.opp) {
      // İki kaynakta skor farklı: sessizce seçme, ikisini de sakla, "kontrol gerekli" işaretle
      merged.conflict = {
        excel: { bjk: exScore.bjk, opp: exScore.opp, score: `${exScore.bjk}-${exScore.opp}` },
        api: { bjk: apScore.bjk, opp: apScore.opp, score: `${apScore.bjk}-${apScore.opp}` },
        detectedAt: (base.conflict && base.conflict.detectedAt) || nowIso || new Date().toISOString(),
      };
      merged.needsReview = true;
      merged.reviewLabel = 'kontrol gerekli';
      // Canlı kaynak skoru ana skor olarak tutulurken Excel skoru conflict içinde saklanır
      merged.bjkScore = apScore.bjk;
      merged.oppScore = apScore.opp;
      merged.homeScore = merged.home ? apScore.bjk : apScore.opp;
      merged.awayScore = merged.home ? apScore.opp : apScore.bjk;
      merged.res = calcResult(merged.sport, apScore.bjk, apScore.opp);
    } else {
      merged.bjkScore = apScore.bjk;
      merged.oppScore = apScore.opp;
      merged.homeScore = merged.home ? apScore.bjk : apScore.opp;
      merged.awayScore = merged.home ? apScore.opp : apScore.bjk;
      merged.res = calcResult(merged.sport, apScore.bjk, apScore.opp);
      merged.conflict = null;
      merged.needsReview = false;
      merged.reviewLabel = null;
    }
  } else if (apScore) {
    merged.conflict = null;
    merged.needsReview = false;
    merged.reviewLabel = null;
    merged.bjkScore = apScore.bjk;
    merged.oppScore = apScore.opp;
    merged.homeScore = merged.home ? apScore.bjk : apScore.opp;
    merged.awayScore = merged.home ? apScore.opp : apScore.bjk;
    merged.res = calcResult(merged.sport, apScore.bjk, apScore.opp);
  } else if (exScore) {
    merged.bjkScore = exScore.bjk;
    merged.oppScore = exScore.opp;
    merged.homeScore = merged.home ? exScore.bjk : exScore.opp;
    merged.awayScore = merged.home ? exScore.opp : exScore.bjk;
    merged.res = calcResult(merged.sport, exScore.bjk, exScore.opp);
  } else if (incoming.status === 'canlı' && incoming.bjkScore != null && incoming.oppScore != null) {
    merged.bjkScore = incoming.bjkScore;
    merged.oppScore = incoming.oppScore;
    merged.homeScore = incoming.homeScore;
    merged.awayScore = incoming.awayScore;
  }

  // Durum önceliği: ertelendi (skor yoksa) > canlı > detay tamam > skor geldi > planlandı
  const hasFinalScore = merged.bjkScore != null && merged.oppScore != null && merged.res != null;
  if (incoming.status === 'ertelendi' && !hasFinalScore) {
    merged.status = 'ertelendi';
  } else if (incoming.status === 'canlı' && !hasFinalScore) {
    merged.status = 'canlı';
  } else if (hasFinalScore) {
    merged.status = merged.hasDetail ? 'detay tamam' : 'skor geldi';
  } else if (base.status === 'ertelendi') {
    merged.status = 'ertelendi';
  } else {
    merged.status = 'planlandı';
  }

  // Kaynak etiketi & güncellenme zamanı (tekrarsız ve idempotent)
  const baseApiLabel = String(base.source || '').replace(/\+Excel$/i, '');
  const incApiLabel = String(incoming.source || '').replace(/\+Excel$/i, '');
  if (sources.has('excel') && sources.has('api')) {
    const apiLabel = incoming.sources.includes('api') ? incApiLabel : (baseApiLabel !== 'Excel' ? baseApiLabel : (merged.sport === 'futbol' ? 'ESPN' : 'EuroLeague'));
    merged.source = `${apiLabel}+Excel`;
  } else if (incoming.sources.includes('api') && !sources.has('excel')) {
    merged.source = incApiLabel;
  } else if (incoming.hasTime && !base.hasTime) {
    merged.source = incoming.source;
  }

  // Rakip adı: Excel'deki Türkçe/düzgün adı koru, yoksa daha uzun temiz adı seç
  if (!base._excelRaw && incoming._excelRaw) {
    merged.rival = incoming.rival;
  } else if (!base._excelRaw && !incoming._excelRaw && incoming.source === 'drive-excel') {
    merged.rival = incoming.rival;
  }

  const tBase = base.updated ? Date.parse(base.updated) : 0;
  const tInc = incoming.updated ? Date.parse(incoming.updated) : 0;
  if (tInc > tBase) merged.updated = incoming.updated;

  return merged;
}

// ---------- KÜÇÜK 1: Türkçe takım görünen adları ----------
const DISPLAY_TEAM_NAMES = new Map([
  ['goztepe', 'Göztepe'],
  ['eyupspor', 'Eyüpspor'],
  ['caykurrizespor', 'Çaykur Rizespor'],
  ['rizespor', 'Çaykur Rizespor'],
  ['basaksehir', 'Başakşehir'],
  ['istanbulbasaksehir', 'Başakşehir'],
  ['kasimpasa', 'Kasımpaşa'],
  ['fenerbahce', 'Fenerbahçe'],
  ['fenerbahcetarfinistanbul', 'Fenerbahçe Tarfin'],
  ['fenerbahcetarfin', 'Fenerbahçe Tarfin'],
  ['fcbayernmunich', 'Bayern Münih'],
  ['bayernmunich', 'Bayern Münih'],
  ['bioteknokorfezbasket', 'Bioteknokent Körfez'],
  ['bioteknokentkorfez', 'Bioteknokent Körfez'],
  ['bioteknokentkorfezbelediyesi', 'Bioteknokent Körfez'],
  ['esenlereroksporbasketball', 'Esenler Erokspor'],
  ['aliagapetkimspor', 'Aliağa Petkim'],
  ['bahcesehirkolejisk', 'Bahçeşehir Koleji'],
  ['trabzonsporbk', 'Trabzonspor'],
  ['anadoluefessk', 'Anadolu Efes'],
  ['erzurumbb', 'Erzurumspor'],
]);

export function displayTeamName(name, sport = null) {
  const raw = String(name || '').trim();
  if (!raw) return '';
  const k = normKey(raw);
  if (DISPLAY_TEAM_NAMES.has(k)) {
    // Basketbolda EuroLeague Fenerbahçe için "Fenerbahçe Tarfin", futbolda "Fenerbahçe"
    if (k === 'fenerbahce' && sport === 'basketbol' && /tarfin/i.test(raw)) return 'Fenerbahçe Tarfin';
    return DISPLAY_TEAM_NAMES.get(k);
  }
  return raw;
}

// ---------- ENGEL 3: Kadro oyuncu adı eşleştirme (aksan + ad-soyad sırası farkı) ----------
function playerTokens(s) {
  return foldText(String(s || '').replace(/[-‐‑–—.,']/g, ' '))
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function matchSquadPlayer(rawName, squadPlayers) {
  const raw = String(rawName || '').trim();
  if (!raw || !Array.isArray(squadPlayers) || !squadPlayers.length) {
    return { matched: false, name: raw };
  }
  const names = squadPlayers.map(p => (typeof p === 'string' ? p : (p && p.name) || '')).filter(Boolean);
  const rawNorm = normKey(raw);
  const rawToks = playerTokens(raw);
  const rawSorted = [...rawToks].sort().join(' ');
  const rawSortedCompact = [...rawToks].sort().join('');

  // 1. Birebir katlanmış eşleşme (aksan farkları: Dusan Vlahovic -> Dušan Vlahović)
  for (const n of names) {
    if (normKey(n) === rawNorm) return { matched: true, name: n };
  }
  // 2. Sıra bağımsız parça eşleşmesi (ters sıralı adlar: Oh Hyeon-Gyu -> Hyeon-gyu Oh)
  for (const n of names) {
    const nt = playerTokens(n);
    const nSorted = [...nt].sort().join(' ');
    const nCompact = [...nt].sort().join('');
    if (nSorted === rawSorted || nCompact === rawSortedCompact) return { matched: true, name: n };
  }
  // 3. Baş harf + soyad veya alt küme eşleşmesi (ör. "V. Cerny" -> "Václav Černý")
  if (rawToks.length >= 2) {
    const rawLast = rawToks[rawToks.length - 1];
    const rawFirst = rawToks[0];
    const hits = names.filter(n => {
      const nt = playerTokens(n);
      if (nt.length < 2) return false;
      const nLast = nt[nt.length - 1];
      const nFirst = nt[0];
      return (nLast === rawLast && (nFirst.startsWith(rawFirst) || rawFirst.startsWith(nFirst)))
        || (nt.includes(rawLast) && nt.includes(rawFirst));
    });
    if (hits.length === 1) return { matched: true, name: hits[0] };
  }
  // 4. Yakın yazım (Levenshtein <= 2, sıralı parça üzerinde)
  if (rawSortedCompact.length >= 6) {
    let best = null;
    let bestDist = 9;
    let ties = 0;
    for (const n of names) {
      const nCompact = [...playerTokens(n)].sort().join('');
      const d = lev(rawSortedCompact, nCompact);
      if (d < bestDist) { bestDist = d; best = n; ties = 1; }
      else if (d === bestDist) ties++;
    }
    const maxAllowed = rawSortedCompact.length >= 10 ? 2 : 1;
    if (best && bestDist <= maxAllowed && ties === 1) return { matched: true, name: best };
  }
  return { matched: false, name: raw };
}

export function computeStaleness(unified, nowIso) {
  const nowMs = nowIso ? Date.parse(nowIso) : Date.now();
  const staleOver4h = [];
  const autoStaleOver4h = [];
  const manualStaleOver4h = [];
  const staleOver24h = [];

  for (const m of unified) {
    m.stale = false;
    m.staleHours = null;
    m.statusNote = null;
    m.criticalStale = false;
    m.autoSource = Boolean(m.apiId);
    m.manual = !m.apiId;

    if (m.status === 'ertelendi' || m.status === 'detay tamam' || m.status === 'skor geldi') continue;
    if (m.bjkScore != null && m.oppScore != null && m.res != null) continue;

    let kickoffMs = null;
    if (m.hasTime && m.dateTime) {
      kickoffMs = Date.parse(m.dateTime);
    } else if (m.date) {
      // Saatsiz maçta Türkiye günü bitiminden (23:59 +03:00 = 20:59 UTC) itibaren bayatlık ölç
      kickoffMs = Date.parse(`${m.date}T20:59:00Z`);
    }
    if (!kickoffMs || Number.isNaN(kickoffMs)) continue;

    const ageH = (nowMs - kickoffMs) / 3600e3;
    if (ageH >= 4) {
      m.stale = true;
      m.staleHours = Math.round(ageH * 10) / 10;
      if (m.autoSource) {
        m.statusNote = 'sonuç bekleniyor';
        m.criticalStale = ageH >= 24;
        autoStaleOver4h.push(m);
        if (m.criticalStale) staleOver24h.push(m);
      } else {
        // ENGEL 1: Otomatik kaynağı olmayan maç (ör. BSL) akışı kırmızı yapmaz; elle güncellenir etiketi taşır
        m.statusNote = 'sonuç bekleniyor · elle güncellenir';
        m.criticalStale = false;
        manualStaleOver4h.push(m);
      }
      staleOver4h.push(m);
    }
  }

  const played = unified
    .filter(m => m.bjkScore != null && m.oppScore != null && m.res != null)
    .sort((a, b) => (parseTimestampMs(b.dateTime || b.date) || 0) - (parseTimestampMs(a.dateTime || a.date) || 0));
  const latestPlayed = played[0] || null;

  // En son oynanması beklenen maç (>4 saat geçmiş ama skorsuz) en son oynanan maçtan yeniyse:
  // eski sonuç asla "son maç" diye sunulmaz!
  const latestPlayedMs = latestPlayed ? (parseTimestampMs(latestPlayed.dateTime || latestPlayed.date) || 0) : 0;
  const newerStale = staleOver4h
    .filter(m => (parseTimestampMs(m.dateTime || m.date) || 0) > latestPlayedMs)
    .sort((a, b) => (parseTimestampMs(b.dateTime || b.date) || 0) - (parseTimestampMs(a.dateTime || a.date) || 0));
  const pendingLatest = newerStale[0] || null;

  return {
    staleOver4h,
    autoStaleOver4h,
    manualStaleOver4h,
    staleOver24h,
    latestPlayed,
    pendingLatest,
    latestEffective: pendingLatest || latestPlayed,
  };
}

export function mergeMatches({
  sport,
  season = '2026-27',
  excelMatches = [],
  excelFixtures = [],
  apiFixtures = [],
  bjkTeamId = null,
  apiSource = null,
  apiChecked = null,
  bslUpcoming = [],
  details = null,
  excelUpdated = null,
  nowIso = null,
}) {
  const list = [];
  const upsert = item => {
    if (!item) return;
    const idx = list.findIndex(existing => matchRecordsCompatible(existing, item));
    if (idx >= 0) {
      list[idx] = mergeTwo(list[idx], item, nowIso);
    } else {
      list.push(item);
    }
  };

  // 1. Önce Excel oynanmış maçları (detaylı istatistiklerin sahibi)
  for (const m of excelMatches || []) {
    upsert(normalizeExcelMatch(sport, m, details, excelUpdated));
  }

  // 2. Canlı API fikstürleri (ESPN / EuroLeague — skor, kesin tarih/saat, canlı/ertelenmiş durum)
  const seasonStartYear = Number(String(season).slice(0, 4)) || 2026;
  const minSeasonDate = `${seasonStartYear}-07-20`;
  for (const fx of apiFixtures || []) {
    const uDate = toUtcDate(fx && fx.date);
    if (uDate && uDate < minSeasonDate) continue; // önceki sezon/yaz hazırlık maçlarını dışla
    upsert(normalizeApiFixture(sport, fx, bjkTeamId, apiSource, apiChecked));
  }

  // 3. BSL yaklaşan fikstürleri (saatli kayıtlar)
  if (sport === 'basketbol') {
    for (const u of bslUpcoming || []) {
      upsert(normalizeExtraFixture('basketbol', u, 'bsl-upcoming', excelUpdated));
    }
  }

  // 4. Excel içindeki ek fikstür listesi (BSL saat/tarih yedekleri — saatli olanları ezmez)
  for (const fx of excelFixtures || []) {
    upsert(normalizeExtraFixture(sport, fx, 'excel-fixture', excelUpdated));
  }

  // Kronolojik sıralama + Türkçe takım adı normalizasyonu + kararlı kimlik üretimi
  list.sort((a, b) => {
    const ta = parseTimestampMs(a.dateTime || a.date) || 0;
    const tb = parseTimestampMs(b.dateTime || b.date) || 0;
    if (ta !== tb) return ta - tb;
    return (a.excelNo || 9999) - (b.excelNo || 9999);
  });

  for (const m of list) {
    m.rival = displayTeamName(m.rival, m.sport);
    m.id = buildCanonicalId(m.sport, m.date, m.competition, m.rival, m.home);
  }

  const staleness = computeStaleness(list, nowIso);

  // İç yardımcıları temizle ama ham Excel referansını projeksiyon için dönen sonuçta sakla
  const unified = list.map(m => {
    const clean = { ...m };
    if (Array.isArray(clean.sources)) clean.sources = [...new Set(clean.sources)].sort();
    delete clean.note;
    delete clean._excelRaw;
    delete clean._apiRaw;
    delete clean._excelScore;
    delete clean._apiScore;
    delete clean._apiStatus;
    return clean;
  });

  return { unified, rawMerged: list, staleness };
}

// Tamamlanmış birleşik maçları mevcut futbol-2026-27.json / basketbol-2026-27.json matches biçimine yansıtır.
export function projectSeasonMatches(sport, rawMerged, details = null) {
  const isF = sport === 'futbol';
  const done = rawMerged.filter(m => m.bjkScore != null && m.oppScore != null && m.res != null);
  let maxNo = 0;
  for (const m of done) {
    if (m.excelNo != null && Number.isFinite(+m.excelNo)) maxNo = Math.max(maxNo, +m.excelNo);
  }

  return done.map(m => {
    const rivalName = displayTeamName(m.rival, sport);
    const meta = {
      id: m.id,
      status: m.status,
      source: m.source,
      sources: Array.isArray(m.sources) ? [...new Set(m.sources)].sort() : [],
      updated: m.updated,
      dateTime: m.dateTime,
      kstDate: m.kstDate,
      hasTime: m.hasTime,
      ...(m.apiId ? { apiId: m.apiId } : {}),
      ...(m.overtime ? { overtime: true } : {}),
      ...(m.quarters ? { quarters: m.quarters } : {}),
      ...(m.conflict ? { conflict: m.conflict, needsReview: true, reviewLabel: 'kontrol gerekli' } : {}),
    };

    if (m._excelRaw) {
      const copy = { ...m._excelRaw, ...meta };
      if (!m.conflict) { delete copy.conflict; delete copy.needsReview; delete copy.reviewLabel; }
      if (isF) {
        copy.Rakip = displayTeamName(copy.Rakip || rivalName, 'futbol');
        copy['Atılan'] = m.bjkScore;
        copy['Yenilen'] = m.oppScore;
        copy['Skor'] = `${m.bjkScore}-${m.oppScore}`;
        copy['Sonuç'] = m.res;
        copy['Puan'] = m.res === 'G' ? 3 : m.res === 'B' ? 1 : 0;
        copy['Averaj'] = m.bjkScore - m.oppScore;
        if (details && details[copy.date] && Array.isArray(details[copy.date].players) && details[copy.date].players.length) {
          copy.status = 'detay tamam';
        }
      } else {
        copy.rival = displayTeamName(copy.rival || rivalName, 'basketbol');
        if (copy.home && !isBjkName(copy.home)) copy.home = displayTeamName(copy.home, 'basketbol');
        if (copy.away && !isBjkName(copy.away)) copy.away = displayTeamName(copy.away, 'basketbol');
        copy.pts = m.bjkScore;
        copy.opp = m.oppScore;
        copy.hs = m.homeScore;
        copy.as = m.awayScore;
        copy.res = m.res;
      }
      return copy;
    }

    maxNo++;
    if (isF) {
      return {
        No: maxNo,
        date: m.date,
        Organizasyon: m.competition,
        Tur: m.round || '',
        Rakip: rivalName,
        Saha: m.home ? 'İç saha' : 'Deplasman',
        Stadyum: m.venue || '',
        'Atılan': m.bjkScore,
        'Yenilen': m.oppScore,
        Skor: `${m.bjkScore}-${m.oppScore}`,
        'Sonuç': m.res,
        Puan: m.res === 'G' ? 3 : m.res === 'B' ? 1 : 0,
        Averaj: m.bjkScore - m.oppScore,
        ...meta,
      };
    }

    const roundNum = (() => {
      const rm = /(\d+)/.exec(m.round || '');
      return rm ? Number(rm[1]) : null;
    })();
    return {
      no: maxNo,
      date: m.date,
      venue: m.venue || '',
      phase: 'Regular Season',
      round: roundNum,
      roundLabel: m.round || (roundNum ? `${roundNum}. tur` : ''),
      home: m.home ? 'Beşiktaş Fuzul İstanbul' : rivalName,
      away: m.home ? rivalName : 'Beşiktaş Fuzul İstanbul',
      hs: m.homeScore,
      as: m.awayScore,
      bjkHome: m.home,
      rival: rivalName,
      org: m.competition,
      pts: m.bjkScore,
      opp: m.oppScore,
      res: m.res,
      ...(m._teamBox ? { team: m._teamBox } : {}),
      ...meta,
    };
  });
}

// EuroLeague puan durumunu api-basketbol.json splits.E verisinden günceller (tüm 20 takım, güncel 6G-13M dahil).
export function syncEuroLeagueStandings(existingStandings, apiBasketbol) {
  const splits = apiBasketbol && apiBasketbol.splits && Array.isArray(apiBasketbol.splits.E) ? apiBasketbol.splits.E : null;
  if (!splits || splits.length < 16) return existingStandings || [];

  const list = Array.isArray(existingStandings) ? existingStandings.map(t => ({ ...t, rows: [...(t.rows || [])] })) : [];
  const elIdx = list.findIndex(t => /euroleague/i.test(t.name || ''));
  const prevRows = elIdx >= 0 ? list[elIdx].rows : [];
  const prevNameFor = teamName => {
    if (isBjkName(teamName)) {
      const hit = prevRows.find(r => isBjkName(r.team));
      return hit ? hit.team : 'Beşiktaş';
    }
    const hit = prevRows.find(r => sameOpponent(r.team, teamName));
    return displayTeamName(hit ? hit.team : teamName, 'basketbol');
  };

  const newRows = splits.map((s, i) => ({
    pos: i + 1,
    team: prevNameFor(s.team),
    p: s.all.m,
    w: s.all.w,
    l: s.all.l,
    f: s.all.pf,
    a: s.all.pa,
  }));

  if (elIdx >= 0) {
    list[elIdx] = { ...list[elIdx], rows: newRows };
  } else {
    list.unshift({ name: 'EuroLeague', rows: newRows });
  }
  return list;
}

// Birleşik maç listesinden takım özetini (genel + turnuva bazlı kayıt, form, seri, ortalama) hesaplar.
export function computeTeamSummary(sport, unified) {
  const isF = sport === 'futbol';
  const done = (unified || []).filter(m => m.bjkScore != null && m.oppScore != null && m.res != null);
  const byComp = {};
  let g = 0, b = 0, mCnt = 0, pf = 0, pa = 0, pts = 0;
  const seq = [];
  for (const x of done) {
    seq.push(x.res);
    if (x.res === 'G') { g++; if (isF) pts += 3; }
    else if (x.res === 'B') { b++; if (isF) pts += 1; }
    else mCnt++;
    pf += x.bjkScore;
    pa += x.oppScore;
    const c = x.competition || 'Diğer';
    if (!byComp[c]) {
      byComp[c] = isF
        ? { m: 0, g: 0, b: 0, l: 0, pf: 0, pa: 0, pts: 0 }
        : { m: 0, g: 0, l: 0, pf: 0, pa: 0 };
    }
    byComp[c].m++;
    byComp[c].pf += x.bjkScore;
    byComp[c].pa += x.oppScore;
    if (x.res === 'G') { byComp[c].g++; if (isF) byComp[c].pts += 3; }
    else if (x.res === 'B' && isF) { byComp[c].b++; byComp[c].pts += 1; }
    else byComp[c].l++;
  }
  const n = done.length;
  let winStreak = 0;
  for (let i = seq.length - 1; i >= 0 && seq[i] === 'G'; i--) winStreak++;
  let unbeatenStreak = 0;
  for (let i = seq.length - 1; i >= 0 && seq[i] !== 'M'; i--) unbeatenStreak++;

  return {
    sport,
    played: n,
    g,
    ...(isF ? { b } : {}),
    l: mCnt,
    pf, pa, diff: pf - pa,
    ppg: n ? +(isF ? pts / n : pf / n).toFixed(2) : 0,
    paAvg: n ? +(pa / n).toFixed(2) : 0,
    form: seq.slice(-5).join(''),
    winStreak,
    unbeatenStreak,
    byComp,
  };
}

