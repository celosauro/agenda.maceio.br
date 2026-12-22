/**
 * Coleta de uma rodada com o actor `instagram-post-scraper`, em duas etapas:
 *
 * 1. detecção no modo básico, sem fixados (barata, mas sem slides nem local);
 * 2. detalhes dos posts novos, buscados pela URL.
 *
 * Entre as duas, posts que já estão no cache são descartados. Todo post novo é
 * detalhado, não só carrosséis: sem o local marcado, eventos fora da casa
 * sairiam com o endereço padrão do perfil.
 */
import { runActor } from './apify-client.js';
import { BASIC_ROW_USD, DETAILED_ROW_USD } from './collection-plan.mjs';
import { postShortcode } from './curated-posts.js';
import { normalizeVenueKey } from './venues.mjs';

export const DEFAULT_POST_ACTOR_ID = 'apify~instagram-post-scraper';

export function detectionInput({ usernames, since, limit }) {
  return {
    username: usernames,
    resultsLimit: limit,
    onlyPostsNewerThan: since,
    skipPinnedPosts: true,
    dataDetailLevel: 'basicData',
  };
}

export function detailsInput(urls) {
  return { username: urls, dataDetailLevel: 'detailedData' };
}

function mentionedUsernames(item) {
  const inCaption = [...String(item.caption || '').matchAll(/@([\w.]+)/g)].map((match) =>
    match[1].replace(/\.+$/, ''),
  );
  return new Set([...(item.mentions || []), ...inCaption].map((name) => name.toLowerCase()));
}

// "Maceió, Alagoas, Brasil" marca a cidade, não um local.
const CITY_ONLY_RE = /^(?:maceio|alagoas|al|brasil|brazil)(?: (?:maceio|alagoas|al|brasil|brazil))*$/;

/** Perfil monitorado a que o post pertence, ou null se não houver um só. */
function findMonitored(item, profiles) {
  const owner = profiles.find((profile) => profile.username === item.ownerUsername);
  if (owner) return owner;

  const venue = normalizeVenueKey(item.locationName);
  if (venue && !CITY_ONLY_RE.test(venue)) {
    const matches = profiles.filter((profile) =>
      [profile.name, profile.defaultLocation, profile.username].some(
        (value) => normalizeVenueKey(value) === venue,
      ),
    );
    // Local de terceiros: uma menção não pode emprestar o endereço de outra casa.
    return matches.length === 1 ? matches[0] : null;
  }

  const mentioned = mentionedUsernames(item);
  const matches = profiles.filter((profile) => mentioned.has(profile.username.toLowerCase()));
  return matches.length === 1 ? matches[0] : null;
}

/**
 * Posts em colaboração chegam com o usuário do outro autor. Sem um perfil
 * monitorado claro, usa os dados do próprio autor em vez de herdar o local de
 * um perfil qualquer.
 */
export function attributeProfile(item, profiles) {
  const monitored = findMonitored(item, profiles);
  if (monitored) return monitored;

  const name = item.ownerFullName || item.ownerUsername;
  return {
    username: item.ownerUsername,
    category: 'SHOW',
    name,
    defaultLocation: name,
    defaultAddress: 'Maceió - AL',
    enabled: true,
  };
}

const isPost = (item) => Boolean(item?.id && item?.shortCode);

export async function collectRound({
  token,
  actorId = DEFAULT_POST_ACTOR_ID,
  usernames,
  since,
  limit,
  profiles,
  cache,
  geminiAvailable,
  retryUrls = [],
  runActorImpl = runActor,
}) {
  const rows = await runActorImpl({
    token,
    actorId,
    input: detectionInput({ usernames, since, limit }),
  });

  const unique = [...new Map(rows.filter(isPost).map((item) => [item.id, item])).values()];
  for (const username of usernames) {
    if (unique.filter((item) => item.ownerUsername === username).length >= limit) {
      console.warn(`  ⚠️ @${username} atingiu o limite de ${limit} posts; pode haver outros além dele.`);
    }
  }

  const isKnown = (item) => {
    const entry = cache[item.id];
    return Boolean(entry) && !(entry.method === 'pending-gemini' && geminiAvailable);
  };
  const fresh = unique.filter((item) => !isKnown(item));

  // Posts que falharam em rodadas anteriores: os já resolvidos saem da lista sem
  // custo; os pendentes do Gemini esperam a chave voltar.
  const cachedByUrl = new Map(Object.values(cache).map((entry) => [entry.permalink, entry]));
  const waitsForKey = (url) =>
    cachedByUrl.get(url)?.method === 'pending-gemini' && !geminiAvailable;
  const isResolved = (url) =>
    cachedByUrl.has(url) && cachedByUrl.get(url).method !== 'pending-gemini';
  const retriedUrls = retryUrls.filter((url) => !waitsForKey(url));

  const urls = [
    ...new Set([
      ...fresh.map((item) => item.url),
      ...retriedUrls.filter((url) => !isResolved(url)),
    ]),
  ];

  let details = [];
  if (urls.length > 0) {
    try {
      details = await runActorImpl({ token, actorId, input: detailsInput(urls) });
    } catch (error) {
      if (error.fatal) throw error;
      console.warn(`  ⚠️ Falha ao detalhar ${urls.length} post(s): ${error.message}`);
    }
  }

  const detailByCode = new Map(details.filter(isPost).map((item) => [item.shortCode, item]));
  const posts = [];
  const failedUrls = [];

  for (const url of urls) {
    const item = detailByCode.get(postShortcode(url));
    if (item) posts.push({ item, profile: attributeProfile(item, profiles) });
    else failedUrls.push(url);
  }

  return {
    posts,
    known: unique.length - fresh.length,
    rows: rows.length,
    detailed: details.length,
    costUsd: rows.length * BASIC_ROW_USD + details.length * DETAILED_ROW_USD,
    failedUrls,
    retriedUrls,
  };
}
