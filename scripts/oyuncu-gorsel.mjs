import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const footballHost = 'https://v3.football.api-sports.io';
const besiktasId = 549;
const legacyPath = /^img\/[a-f0-9]{14}-160\.png$/;
const localPath = /^img\/oyuncu\/[a-f0-9]{24}\.webp$/;
const seasonPath = /^(futbol|basketbol)-20\d{2}-\d{2}\.json$/;
const maxBytes = 2 * 1024 * 1024;
const maxImagePixels = 4_000_000;
const words = value => String(value ?? '').toLocaleLowerCase('tr').normalize('NFKD')
  .replace(/\p{Diacritic}/gu, '').replace(/ı/g, 'i').replace(/[.'’]/g, '').match(/[a-z0-9]+/g) || [];
const nameKey = value => words(value).sort().join(' ');
const teamKey = p => words(p.teamCode || p.teamId || p.team).join('');
const isBesiktas = p => teamKey(p) === 'bes' || words(p.team).includes('besiktas');
const photoKey = (player, byTeam) => byTeam ? `${teamKey(player)}|${nameKey(player.name)}` : nameKey(player.name);

function photoIndex(players, byTeam = false) {
  const index = new Map();
  for (const player of players || []) {
    if (!localPath.test(player.photo || '') || !nameKey(player.name)) continue;
    const key = photoKey(player, byTeam);
    const options = index.get(key) || new Set();
    options.add(player.photo);
    index.set(key, options);
  }
  return index;
}

function linkKnownPhotos(players, index, byTeam = false) {
  for (const player of players || []) {
    if (localPath.test(player.photo || '')) continue;
    const options = index.get(photoKey(player, byTeam));
    if (options?.size === 1) [player.photo] = options;
  }
}

export function preservePlayerPhotos(previous, next, byTeam = false) {
  linkKnownPhotos(next?.players, photoIndex(previous?.players, byTeam), byTeam);
}

export function allowedImageUrl(value, provider) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash) return null;
  if (provider === 'futbol') {
    return url.hostname === 'media.api-sports.io' && /^\/football\/players\/\d+\.png$/.test(url.pathname) ? url : null;
  }
  // This path identifies EuroLeague's tenant, so arbitrary Cortex CDN galleries are excluded.
  const fromEuroLeague = url.hostname === 'media-cdn.cortextech.io'
    && /^\/1dU3kpCqReRp93\/[a-z0-9]+\/[a-f0-9-]{36}\.png$/i.test(url.pathname);
  return provider === 'basketbol' && fromEuroLeague ? url : null;
}

function imageSignature(content) {
  return (content[0] === 0xff && content[1] === 0xd8 && content[2] === 0xff)
    || content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
    || (content.toString('ascii', 0, 4) === 'RIFF' && content.toString('ascii', 8, 12) === 'WEBP');
}

async function boundedBytes(response) {
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > maxBytes) {
    throw new Error('Görsel indirilemedi veya boyut sınırını aştı.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new Error('Görsel boyut sınırını aştı.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function downloadPlayerImage(value, provider, fetcher = fetch) {
  const url = allowedImageUrl(value, provider);
  if (!url) throw new Error('Portre adresi izin verilen kaynaktan gelmiyor.');
  const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(12_000) });
  if (!/^image\/(png|jpeg|webp)(?:;|$)/i.test(response.headers.get('content-type') || '')) {
    throw new Error('Portre yanıtı görüntü biçiminde değil.');
  }
  const content = await boundedBytes(response);
  if (!imageSignature(content)) throw new Error('Portre biçimi doğrulanamadı.');
  return content;
}

export async function footballSquad(key, fetcher = fetch) {
  if (!key) throw new Error('API_SPORTS_KEY tanımlı değil.');
  const url = new URL('/players/squads', footballHost);
  url.searchParams.set('team', String(besiktasId));
  const response = await fetcher(url, {
    headers: { 'x-apisports-key': key }, redirect: 'error', signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`API-Sports kadrosu alınamadı (HTTP ${response.status}).`);
  // Treat provider errors as statuses only. Do not echo an API response or request credentials.
  const result = JSON.parse((await boundedBytes(response)).toString('utf8'));
  if (result.errors && Object.values(result.errors).length) throw new Error('API-Sports kadro isteği reddedildi.');
  const members = Array.isArray(result.response)
    ? result.response.find(row => row.team?.id === besiktasId)?.players : null;
  if (!Array.isArray(members) || !members.length) throw new Error('API-Sports Beşiktaş kadrosu dönmedi.');
  return members.filter(row => Number.isSafeInteger(row.id) && row.id > 0 && words(row.name).length
    && allowedImageUrl(row.photo, 'futbol')?.pathname === `/football/players/${row.id}.png`);
}

export function matchFootballPlayer(player, members) {
  const key = nameKey(player.name);
  const same = members.filter(row => nameKey(row.name) === key);
  if (same.length) return same.length === 1 ? same[0] : null;
  const full = words(player.name);
  const number = Number(player.no);
  if (full.length < 2 || !Number.isInteger(number) || number < 1) return null;
  const abbreviated = members.filter(row => {
    const [initial, ...surname] = words(row.name);
    return initial?.length === 1 && full[0][0] === initial
      && surname.length > 0 && surname.length < full.length
      && full.slice(-surname.length).join(' ') === surname.join(' ')
      && number === Number(row.number);
  });
  if (abbreviated.length === 1) return abbreviated[0];
  // Kaynakta forma numarası boşsa (farklıysa değil): baş harf + soyadı kadroda tek oyuncuya çıkıyorsa kabul et
  const soyad = full.slice(-1)[0];
  const tekSoyad = members.filter(row => {
    const w = words(row.name);
    return w.length > 1 && w[w.length - 1] === soyad && w[0][0] === full[0][0] && !(Number(row.number) > 0);
  });
  return tekSoyad.length === 1 && members.filter(row => words(row.name).slice(-1)[0] === soyad).length === 1 ? tekSoyad[0] : null;
}

function writePhoto(root, convert) {
  const outputs = new Map();
  return (content) => {
    const id = createHash('sha256').update(content).digest('hex').slice(0, 24);
    if (!outputs.has(id)) outputs.set(id, (async () => {
      const relative = `img/oyuncu/${id}.webp`;
      const target = path.join(root, 'docs', relative);
      const image = await convert(content);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, image);
      return relative;
    })());
    return outputs.get(id);
  };
}

async function transcode(content) {
  if (!imageSignature(content)) throw new Error('Fotoğraf biçimi desteklenmiyor.');
  const sharp = createRequire(import.meta.url)('sharp');
  const image = sharp(content, { limitInputPixels: maxImagePixels, failOn: 'warning' });
  const meta = await image.metadata();
  if (!['png', 'jpeg', 'webp'].includes(meta.format) || (meta.pages || 1) !== 1) throw new Error('Portre tek kare olmalı.');
  // Leave transparent cut-outs' entire heads visible inside each square render.
  return image.rotate().resize(128, 128, { fit: 'contain', background: '#00000000' })
    .webp({ quality: 82 }).toBuffer();
}

async function collections(root) {
  const dir = path.join(root, 'docs/data');
  const entries = (await readdir(dir)).filter(name => seasonPath.test(name) || /^api-(futbol|basketbol)\.json$/.test(name));
  return Promise.all(entries.map(async name => {
    const file = path.join(dir, name);
    const original = await readFile(file, 'utf8');
    return { name, file, original, data: JSON.parse(original) };
  }));
}

async function writeCollections(list) {
  for (const item of list) {
    const updated = JSON.stringify(item.data);
    if (JSON.stringify(JSON.parse(item.original)) !== updated) await writeFile(item.file, updated);
  }
}

function reconcileClubPhotos(list) {
  for (const sport of ['futbol', 'basketbol']) {
    const feed = list.find(item => item.name === `api-${sport}.json`)?.data;
    const club = list.filter(item => item.name.startsWith(sport + '-')).flatMap(item => item.data.players || []);
    const official = (feed?.players || []).filter(isBesiktas);
    linkKnownPhotos(official, photoIndex(club));
    linkKnownPhotos(club, photoIndex(official));
  }
}

export async function migrateBundledPhotos(root, legacyRoot = root, convert = transcode) {
  const list = await collections(root);
  const store = writePhoto(root, convert);
  let count = 0;
  for (const item of list) {
    for (const player of item.data.players || []) {
      if (!legacyPath.test(player.photo || '')) continue;
      player.photo = await store(await readFile(path.join(legacyRoot, 'docs', player.photo)));
      count += 1;
    }
  }
  reconcileClubPhotos(list);
  await writeCollections(list);
  return count;
}

async function fillProviderQueue(queue, store, provider, fetcher) {
  let position = 0;
  let success = 0;
  let failed = 0;
  const tasks = [...queue];
  await Promise.all(Array.from({ length: Math.min(4, tasks.length) }, async () => {
    while (position < tasks.length) {
      const [url, players] = tasks[position++];
      try {
        const photo = await store(await downloadPlayerImage(url, provider, fetcher));
        for (const player of players) player.photo = photo;
        success += 1;
      } catch {
        // The source can omit portraits. Keep initials and do not echo remote payloads.
        failed += 1;
      }
    }
  }));
  return { success, failed };
}

export async function updatePlayerPhotos(root, env, { fetcher = fetch, convert = transcode } = {}) {
  const choices = [
    ['futbol', env.BJK_SPOR_FUTBOL_GORSEL === 'true'],
    ['basketbol', env.BJK_SPOR_EUROLEAGUE_GORSEL === 'true'],
  ];
  if (!choices.some(([, enabled]) => enabled)) return {};
  const list = await collections(root);
  reconcileClubPhotos(list);
  const store = writePhoto(root, convert);
  const results = {};
  for (const [provider, enabled] of choices) {
    if (!enabled) continue;
    const api = list.find(item => item.name === `api-${provider}.json`)?.data;
    const latest = list.filter(item => item.name.startsWith(provider + '-')).sort((a, b) => b.name.localeCompare(a.name))[0]?.data;
    const queue = new Map();
    const add = (url, player) => {
      if (localPath.test(player.photo || '') || !allowedImageUrl(url, provider)) return;
      const entries = queue.get(url) || [];
      entries.push(player);
      queue.set(url, entries);
    };
    if (provider === 'futbol') {
      const members = await footballSquad(env.API_SPORTS_KEY, fetcher);
      for (const player of [...(latest?.players || []), ...(api?.players || []).filter(isBesiktas)]) {
        add(matchFootballPlayer(player, members)?.photo, player);
      }
    } else {
      for (const player of api?.players || []) add(player.img, player);
    }
    results[provider] = await fillProviderQueue(queue, store, provider, fetcher);
  }
  reconcileClubPhotos(list);
  await writeCollections(list);
  return results;
}

async function main(args) {
  const [command, root = '.', legacyRoot = root] = args;
  if (command === 'yerel') {
    const count = await migrateBundledPhotos(root, legacyRoot);
    console.log(`${count} yerel oyuncu fotoğrafı WebP olarak taşındı.`);
  } else if (command === 'guncelle') {
    const statuses = Object.entries(await updatePlayerPhotos(root, process.env));
    if (!statuses.length) console.log('Oyuncu fotoğrafları için yayın izni tanımlı bir kaynak yok.');
    for (const [provider, stats] of statuses) console.log(`${provider}: ${stats.success} yeni portre, ${stats.failed} alınamayan portre.`);
  } else {
    throw new Error('Kullanım: node scripts/oyuncu-gorsel.mjs yerel|guncelle');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(() => {
    console.error('Oyuncu fotoğrafları güncellenemedi. Yayın ayarını ve kaynak erişimini kontrol edin.');
    process.exitCode = 1;
  });
}
