'use strict';

function widgetResults(season, limit = Infinity) {
  const football = season.sport === 'futbol';
  function score(value) {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const n = Number(value);
    return Number.isInteger(n) && n >= 0 ? n : null;
  }
  return season.matches.flatMap(match => {
    const goals = score(football ? match.Atılan : match.pts);
    const conceded = score(football ? match.Yenilen : match.opp);
    if (!match.date || goals === null || conceded === null) return [];
    const fields = football
      ? { rival: match.Rakip, home: match.Saha === 'İç saha', org: match.Organizasyon, round: match.Tur, venue: match.Stadyum }
      : { rival: match.rival, home: match.bjkHome, org: match.org, round: match.roundLabel, venue: match.venue };
    // Widget'taki Seul saati için; saat bilinmiyorsa alan hiç yazılmaz.
    const saat = match.hasTime && match.dateTime ? { dateTime: match.dateTime } : {};
    return [{ date: match.date, ...saat, ...fields, round: fields.round || '', venue: fields.venue || '',
      score: `${goals}-${conceded}`, res: (football ? match.Sonuç : match.res) || (goals === conceded ? 'B' : goals > conceded ? 'G' : 'M') }];
  }).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit);
}

module.exports = { widgetResults };
