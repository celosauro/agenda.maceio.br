/**
 * Coleta de uma rodada com o actor `instagram-post-scraper`, em duas etapas:
 *
 * 1. detecção no modo básico, sem fixados (barata, mas sem slides nem local);
 * 2. detalhes só dos posts novos que precisam: carrosséis e colaborações.
 *
 * Entre as duas, posts que já estão no cache são descartados.
 */
import { runActor } from './apify-client.js';
import { BASIC_ROW_USD, DETAILED_ROW_USD } from './collection-plan.mjs';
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

/** Perfil monitorado a que o post pertence, ou null se não houver um só. */
function findMonitored(item, profiles) {
  const owner = profiles.find((profile) => profile.username === item.ownerUsername);
  if (owner) return owner;

  const venue = normalizeVenueKey(item.locationName);
  if (venue) {
    const matches = profiles.filter((profile) =>
      [profile.name, profile.defaultLocation, profile.username].some(
        (value) => normalizeVenueKey(value) === venue,
      ),
    );
    if (matches.length === 1) return matches[0];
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
  runActorImpl = runActor,
}) {
  const rows = await runActorImpl({
    token,
    actorId,
    input: detectionInput({ usernames, since, limit }),
  });

  const unique = [...new Map(rows.filter(isPost).map((item) => [item.id, item])).values()];
  const isKnown = (item) => {
    const entry = cache[item.id];
    return Boolean(entry) && !(entry.method === 'pending-gemini' && geminiAvailable);
  };
  const fresh = unique.filter((item) => !isKnown(item));

  const monitored = new Set(profiles.map((profile) => profile.username));
  const needsDetails = (item) =>
    item.type === 'Sidecar' || !monitored.has(item.ownerUsername);
  const pending = fresh.filter(needsDetails);

  let details = [];
  if (pending.length > 0) {
    try {
      details = await runActorImpl({
        token,
        actorId,
        input: detailsInput(pending.map((item) => item.url)),
      });
    } catch (error) {
      if (error.fatal) throw error;
      console.warn(`  ⚠️ Falha ao detalhar ${pending.length} post(s): ${error.message}`);
    }
  }

  const detailById = new Map(details.filter(isPost).map((item) => [item.id, item]));
  const posts = [];
  const failedPosts = [];

  for (const item of fresh) {
    const complete = needsDetails(item) ? detailById.get(item.id) : item;
    if (complete) {
      posts.push({ item: complete, profile: attributeProfile(complete, profiles) });
      continue;
    }

    // Sem saber de quem é o post, todos os perfis do lote voltam até ele.
    const owner = findMonitored(item, profiles);
    for (const username of owner ? [owner.username] : usernames) {
      failedPosts.push({ username, postedAt: item.timestamp });
    }
  }

  return {
    posts,
    known: unique.length - fresh.length,
    rows: rows.length,
    detailed: details.length,
    costUsd: rows.length * BASIC_ROW_USD + details.length * DETAILED_ROW_USD,
    failedPosts,
  };
}
