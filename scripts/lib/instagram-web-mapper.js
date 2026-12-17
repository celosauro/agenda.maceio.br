/**
 * Mapper do JSON do `web_profile_info` para os formatos que o pipeline atual
 * já consome (itens de post no formato do actor da Apify e `details` de perfis
 * no formato do sync).
 *
 * Nenhuma lib existente é alterada: a PoC produz exatamente o mesmo contrato
 * para que parser heurístico, classificação, slides de carrossel, Gemini,
 * normalização e dedupe funcionem sem adaptação.
 */

const TYPENAME_TO_TYPE = {
  GraphImage: 'Image',
  GraphVideo: 'Video',
  GraphSidecar: 'Sidecar',
  XDTGraphImage: 'Image',
  XDTGraphVideo: 'Video',
  XDTGraphSidecar: 'Sidecar',
};

function toIsoTimestamp(unixSeconds) {
  const seconds = Number(unixSeconds);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

function mediaTypeOf(node) {
  const byTypename = TYPENAME_TO_TYPE[node?.__typename];
  if (byTypename) return byTypename;
  if (node?.is_video === true) return 'Video';
  if (Array.isArray(node?.edge_sidecar_to_children?.edges)) return 'Sidecar';
  return node?.__typename ? String(node.__typename) : null;
}

function captionOf(node) {
  return node?.edge_media_to_caption?.edges?.[0]?.node?.text || '';
}

function childPostsOf(node) {
  const edges = node?.edge_sidecar_to_children?.edges;
  if (!Array.isArray(edges)) return [];

  return edges
    .map((edge) => edge?.node)
    .filter(Boolean)
    .map((child) => ({
      id: child.id || null,
      shortCode: child.shortcode || null,
      type: mediaTypeOf(child),
      displayUrl: child.display_url || null,
      // Vídeos de carrossel não têm display_url em algumas respostas; o
      // collectMediaSlides aceita thumbnailUrl como alternativa.
      thumbnailUrl: child.thumbnail_src || null,
      isVideo: Boolean(child.is_video),
    }));
}

function imagesOf(node, childPosts) {
  const urls = [];

  for (const child of childPosts) {
    const url = child.displayUrl || child.thumbnailUrl;
    if (url) urls.push(url);
  }

  // Post simples: `images` com a única URL mantém o fallback do
  // collectMediaSlides coerente com o que o actor devolve.
  if (urls.length === 0 && node?.display_url) urls.push(node.display_url);

  return urls;
}

/**
 * Converte um node de `edge_owner_to_timeline_media` (ou de
 * `edge_felix_video_timeline`) para o item de post esperado pelo pipeline.
 */
export function mapTimelineNodeToItem(node, { username, inputUrl = null } = {}) {
  if (!node?.id || !node?.shortcode) return null;

  const ownerUsername = node?.owner?.username || username || null;
  const childPosts = childPostsOf(node);
  const permalink = `https://www.instagram.com/p/${node.shortcode}/`;

  return {
    id: String(node.id),
    shortCode: node.shortcode,
    type: mediaTypeOf(node),
    caption: captionOf(node),
    url: permalink,
    permalink,
    displayUrl: node.display_url || null,
    thumbnailUrl: node.thumbnail_src || null,
    images: imagesOf(node, childPosts),
    childPosts,
    timestamp: toIsoTimestamp(node.taken_at_timestamp),
    ownerUsername,
    ownerFullName: node?.owner?.full_name || null,
    ownerId: node?.owner?.id || null,
    inputUrl: inputUrl || (ownerUsername ? `https://www.instagram.com/${ownerUsername}` : null),
    locationName: node?.location?.name || null,
    isVideo: Boolean(node.is_video),
    isPinned: Boolean(node.is_pinned),
    commentsDisabled: Boolean(node.comments_disabled),
  };
}

/**
 * Lista os posts do usuário (feed + timeline de vídeo quando houver), já no
 * formato de item, ordenados do mais recente para o mais antigo e sem pins
 * duplicados. O corte por janela/limite fica com o chamador.
 */
export function mapUserToPostItems(user, { username } = {}) {
  const key = username || user?.username || null;
  const inputUrl = key ? `https://www.instagram.com/${key}` : null;
  const nodes = [];

  for (const edge of user?.edge_owner_to_timeline_media?.edges || []) {
    if (edge?.node) nodes.push(edge.node);
  }

  // Reels recentes às vezes só aparecem na timeline de vídeo.
  for (const edge of user?.edge_felix_video_timeline?.edges || []) {
    if (edge?.node) nodes.push(edge.node);
  }

  const seen = new Set();
  const items = [];

  for (const node of nodes) {
    const item = mapTimelineNodeToItem(node, { username: key, inputUrl });
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    items.push(item);
  }

  items.sort((a, b) => {
    const timeA = Date.parse(a.timestamp || '') || 0;
    const timeB = Date.parse(b.timestamp || '') || 0;
    return timeB - timeA;
  });

  return items;
}

/**
 * Converte o usuário para o formato `details` que `profile-sync.js` consome
 * (inferCategory, extractAddress, mergeMetadata etc.).
 */
export function mapUserToProfileDetails(user, { username } = {}) {
  const key = user?.username || username || '';

  return {
    username: key,
    fullName: user?.full_name || '',
    biography: user?.biography || '',
    followersCount: user?.edge_followed_by?.count ?? null,
    followsCount: user?.edge_follow?.count ?? null,
    postsCount: user?.edge_owner_to_timeline_media?.count ?? null,
    verified: Boolean(user?.is_verified),
    private: Boolean(user?.is_private),
    businessCategoryName: user?.business_category_name || '',
    url: key ? `https://www.instagram.com/${key}/` : null,
  };
}
