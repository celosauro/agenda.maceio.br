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

/**
 * Perfis cuja janela precisa voltar até um post que falhou. Se o dono não está
 * no lote, não dá para saber quem devolveu o post: voltam todos.
 */
export function holdTargets(username, usernames) {
  return usernames.includes(username) ? [username] : usernames;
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

  let details = [];
  if (fresh.length > 0) {
    try {
      details = await runActorImpl({
        token,
        actorId,
        input: detailsInput(fresh.map((item) => item.url)),
      });
    } catch (error) {
      if (error.fatal) throw error;
      console.warn(`  ⚠️ Falha ao detalhar ${fresh.length} post(s): ${error.message}`);
    }
  }

  const detailById = new Map(details.filter(isPost).map((item) => [item.id, item]));
  const posts = [];
  const failedPosts = [];

  for (const item of fresh) {
    const complete = detailById.get(item.id);
    if (complete) {
      posts.push({ item: complete, profile: attributeProfile(complete, profiles) });
      continue;
    }

    const owner = findMonitored(item, profiles)?.username;
    for (const username of holdTargets(owner, usernames)) {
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
