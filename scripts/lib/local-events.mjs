/**
 * Filtro de cidade da agenda.
 *
 * A coleta pode trazer posts de perfis de Maceió anunciando eventos em outras
 * cidades (ex.: Garanhuns, Arapiraca). Como o endereço do perfil costuma ser
 * apenas o padrão "Maceió - AL", a checagem usa título, local e endereço do
 * evento — nunca a descrição, que frequentemente cita a cidade de origem de
 * artistas convidados.
 *
 * Esta regra é usada pela publicação (`scripts/lib/events.mjs`), pela coleta
 * (`scripts/ingest/instagram-pipeline.js` e `scripts/ingest/merge-chunks.mjs`) e pelo carrossel
 * do fim de semana. A versão da SPA fica em `src/data/allEvents.ts`; mantenha as
 * duas em sincronia.
 */

/**
 * Cidades que não pertencem à agenda de Maceió. Ajuste aqui se necessário.
 * A lista prioriza cidades vizinhas e capitais que aparecem com frequência em
 * divulgações de eventos. Cidades da região metropolitana continuam válidas.
 */
export const NON_LOCAL_CITIES = [
  'garanhuns',
  'arapiraca',
  'recife',
  'caruaru',
  'petrolina',
  'salvador',
  'fortaleza',
  'joao pessoa',
  'sao paulo',
  'rio de janeiro',
  'belo horizonte',
  'brasilia',
  'porto de galinhas',
  'curitiba',
  // Distrito de Penedo (AL): posts de visitas culturais não são eventos aqui.
  'ilha do ferro',
];

function normalizeKey(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const NON_LOCAL_KEYS = NON_LOCAL_CITIES.map((city) => normalizeKey(city));

// Linhas de legenda que costumam trazer o endereço do evento. Usadas apenas
// como trava de segurança dos posts curados: menções a convidados ("do Recife")
// não contam, mas uma linha "📍 ..., Curitiba" conta.
const DESCRIPTION_ADDRESS_RE =
  /(?:📍|endere[cç]o|localiza[cç][aã]o|local\s*:|address\s*:)/i;

function descriptionAddressHaystack(event) {
  const lines = String(event?.description || '').split(/\r?\n/);
  const addressLines = lines.filter((line) => DESCRIPTION_ADDRESS_RE.test(line));
  return normalizeKey(addressLines.join(' '));
}

/**
 * Detecta eventos claramente de outra cidade pelo título/local/endereço.
 * Usa palavras inteiras para não confundir "Natal" (data) com a cidade.
 *
 * Eventos de posts curados (aba `Posts` da planilha) chegam com
 * `cityOverride: true`: a curadoria já verificou que o evento é em Maceió e o
 * filtro automático não deve descartá-lo. A exceção é uma linha de endereço na
 * legenda apontando para outra cidade — nesse caso o post foi listado por
 * engano ou lista vários eventos, e o evento é descartado.
 */
export function isOutsideMaceio(event, cities = NON_LOCAL_CITIES) {
  const keys =
    cities === NON_LOCAL_CITIES
      ? NON_LOCAL_KEYS
      : cities.map((city) => normalizeKey(city));

  if (event?.cityOverride === true) {
    const addressText = descriptionAddressHaystack(event);
    if (!addressText) return false;

    const addressHaystack = ` ${addressText} `;
    return keys.some((city) => city && addressHaystack.includes(` ${city} `));
  }

  const haystack = ` ${normalizeKey(
    `${event?.title || ''} ${event?.location || ''} ${event?.address || ''}`,
  )} `;

  return keys.some((city) => city && haystack.includes(` ${city} `));
}

/** Remove de uma lista os eventos claramente de outra cidade. */
export function filterLocalEvents(events) {
  return events.filter((event) => !isOutsideMaceio(event));
}
