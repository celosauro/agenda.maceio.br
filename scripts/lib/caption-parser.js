/**
 * Parser heurístico de legendas do Instagram (pt-BR).
 *
 * Objetivo: extrair data, horário, título, local, preço e categoria sem IA.
 * Quando data ou título não são encontrados, o pipeline marca o item como
 * `needsGemini` e o extrator multimodal assume.
 */
import { isChurchLocation } from './church-location.js';
import {
  detectDanceFormat,
  detectDanceStyles,
  hasDanceEvidence,
} from './dance-styles.js';

const MACEIO_TZ = 'America/Maceio';
const MACEIO_OFFSET = '-03:00';

const WEEKDAYS = [
  ['domingo', 0],
  ['segunda', 1],
  ['terca', 2],
  ['quarta', 3],
  ['quinta', 4],
  ['sexta', 5],
  ['sabado', 6],
];

const MONTHS = {
  janeiro: 1,
  fevereiro: 2,
  marco: 3,
  abril: 4,
  maio: 5,
  junho: 6,
  julho: 7,
  agosto: 8,
  setembro: 9,
  outubro: 10,
  novembro: 11,
  dezembro: 12,
};

const MONTH_ABBR = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

const EMOJI_RE =
  /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}]/gu;

const EVENT_SIGNAL_RE =
  /\b(show|evento|festa|pagode|forro|samba|teatro|peca|festival|stand|comedia|exposicao|cinema|danca|dancar|dancando|baile|ingresso|entrada|atracao|apresentacao|lote|aberto|programacao|flyer|agenda|sexta|sabado|domingo|segunda|terca|quarta|quinta|hoje|amanha|dia \d|as \d+h)\b/;

// Sinais de música/show. Servem para desempatar palavras que também aparecem na
// divulgação de shows: "apresentar esse espetáculo", "no Teatro Gustavo Leite".
const MUSIC_SIGNAL_RE =
  /\b(banda|show|shows|turne|turnes|ao vivo|tributo|cantor|cantora|album|single|repertorio|acustico|cover|setlist|dj)\b/;

// Termos que só indicam teatro quando vêm junto do formato ou da linguagem
// teatral. Isolados são ambíguos: depois de remover acentos, "peça" (verbo
// pedir) vira "peca", e "espetáculo" é usado em show musical.
const THEATER_STRONG_RE =
  /\b(peca de teatro|espetaculo de teatro|teatral|encenacao|dramaturgia)\b/;

// Palavras teatrais que só valem sem sinal de música/show no texto.
const THEATER_AMBIGUOUS_RE = /\bteatro\b|\bespetaculo\b/;

// Post de venda/atendimento (encomenda, cardápio, reserva) não é evento, mesmo
// quando a legenda cita uma data ("dia 24", "sexta-feira"). O descarte só
// acontece quando nenhuma atração é anunciada, para não perder um show
// divulgado junto do cardápio.
const COMMERCE_RE =
  /\b(encomenda\w*|delivery|cardapio|menu|reserva\w*|pedido|faca seu pedido|peca (?:o|a|as|os|seu|sua|seus|suas|nosso|nossa|ja|agora|pelo|no whats)|porcao|porcoes|prato|pratos)\b/;

const ATTRACTION_RE =
  /\b(show|shows|banda|cantor\w*|dj|pagode|samba|forro|teatro|espetaculo|festival|stand[- ]?up|comedia|exposicao|mostra|cinema|danca|baile|apresentacao|atracao\w*|ingresso\w*|turne|ao vivo|tributo|cover|sarau|roda de|feirinha|oficina|workshop|palestra|encontro|evento)\b/;

// Tema natalino forte. "Natal" solto não basta: "especial de Natal" num bar ou
// show continua na categoria do local/ritmo.
const NATAL_STRONG_RE =
  /\b(?:coral|cantata|concerto|recital|auto|espetaculo|missa|novena|encontro|confraternizacao|festa|feira|vila|parada|cortejo|evento)\b[^.!?\n]{0,40}\bnatal(?:in[oa]s?)?\b|\b(?:missa do galo|presepio|papai noel|natal iluminado|natal das luzes|luzes de natal|iluminacao (?:de natal|natalina)|arvore de natal)\b/;

// Venda de ceia, encomenda ou promoção não vira evento de Natal.
const NATAL_COMMERCE_RE =
  /\b(?:encomenda\w*|delivery|cardapio|menu|ceia para viagem|promocao|promocoes)\b/;

function isNatalEvent(normalizedText = '') {
  return NATAL_STRONG_RE.test(normalizedText) && !NATAL_COMMERCE_RE.test(normalizedText);
}

// Música cristã (evangélica ou católica) e grandes encontros religiosos. Citar
// "Deus", um santo ou uma igreja de passagem não basta.
const GOSPEL_STRONG_RE =
  /\b(?:gospel|worship|louvorzao|louvor e adoracao|adoracao e louvor|(?:noite|tarde|manha|vigilia|encontro|festival) de (?:louvor|adoracao)|musica (?:crista|catolica|evangelica)|marcha (?:para|pra|p\/) ?jesus|luau com cristo)\b|\b(?:congresso|conferencia|festival|show|encontro|retiro|musical)\b[^.!?\n]{0,40}\b(?:crista|cristao|cristas|cristaos|evangelic[oa]s?|catolic[oa]s?|carismatic[oa]s?)\b/;

// "Blues, soul e gospel" descreve repertório de bar, não um evento cristão.
const GOSPEL_REPERTOIRE_RE =
  /\b(?:blues|soul|jazz)\b[^.!?\n]{0,25}\bgospel\b|\bgospel\b[^.!?\n]{0,25}\b(?:blues|soul|jazz)\b/;

function isGospelEvent(normalizedText = '') {
  return GOSPEL_STRONG_RE.test(normalizedText) && !GOSPEL_REPERTOIRE_RE.test(normalizedText);
}

// Programação de rotina das igrejas: fica fora da agenda.
const ROUTINE_WORSHIP_RE =
  /\b(?:cultos?|missas?|novenas?|tercos?|escola (?:biblica )?dominical|ebd|celulas?|grupo de oracao|adoracao ao santissimo|santa ceia)\b/;

// Show ou grande encontro anunciado junto do culto/missa continua valendo.
// "Louvor e adoração" e "gospel" ficam de fora: também descrevem o culto comum.
const RELIGIOUS_GATHERING_RE =
  /\b(?:shows?|festival|congresso|conferencia|marcha|luau|turne|concerto|cantata|musical|retiro|acampamento|louvorzao|ingressos?|noite de (?:louvor|adoracao)|encontro de (?:jovens|mulheres|homens|casais|coros|corais))\b/;

function isRoutineWorship(normalizedText = '') {
  return (
    ROUTINE_WORSHIP_RE.test(normalizedText) &&
    !RELIGIOUS_GATHERING_RE.test(normalizedText) &&
    !isNatalEvent(normalizedText)
  );
}

// "Toda quinta", "todos os domingos" ou o nome no plural ("Quintas Proféticas").
const WEEKLY_RE =
  /\btod[ao]s?\s+(?:[ao]s?\s+)?(?:segunda|terca|quarta|quinta|sexta|sabado|domingo)s?\b|\b(?:segundas|tercas|quartas|quintas|sextas)\b|\b(?:aos|nos)\s+(?:sabados|domingos)\b/;

/**
 * Encontro que se repete toda semana dentro da igreja é rotina, mesmo com nome
 * próprio. `repeats` indica que o calendário mostrou a repetição.
 */
export function isWeeklyChurchMeeting(text, location, { repeats = false } = {}) {
  if (!isChurchLocation(location)) return false;

  const normalized = stripAccents(String(text || '').toLowerCase());
  return (
    (repeats || WEEKLY_RE.test(normalized)) &&
    !RELIGIOUS_GATHERING_RE.test(normalized) &&
    !isNatalEvent(normalized)
  );
}

/** Congresso ou show de perfil gospel não é venda por citar "pedido de oração". */
function isGathering(normalizedText, profile) {
  return profile?.category === 'GOSPEL' && RELIGIOUS_GATHERING_RE.test(normalizedText);
}

/**
 * Legenda que só vende/pede algo, sem atração cultural anunciada.
 */
function isCommerceCaption(normalizedText = '') {
  return (
    COMMERCE_RE.test(normalizedText) &&
    !ATTRACTION_RE.test(normalizedText) &&
    !isNatalEvent(normalizedText) &&
    !isGospelEvent(normalizedText)
  );
}

const TITLE_SKIP_RE =
  /^(r\$|gratuito|gratis|entrada|ingressos?|informacoes|informacao|link na bio|siga|compartilhe|programacao|confira|cardapio|menu)\b/i;

const PURE_GREETING_RE =
  /^(sextou|domingou|e hoje|é hoje|hoje|amanha|amanhã|bom dia|boa tarde|boa noite)[\s!.,]*$/i;

const DATE_OR_TIME_RE =
  /\b(\d{1,2}\/\d{1,2}|\d{1,2}\s*(?:h|horas?|:)\s*\d{0,2}|dia\s+\d{1,2}|hoje|amanha|amanhã|sexta|sabado|sábado|domingo)\b/i;

export function stripAccents(value = '') {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/**
 * Colapsa letras repetidas ("Domingooo" -> "Domingo", "Tooomaaa" -> "Toma")
 * apenas para casar palavras-chave.
 */
function collapseRepeatedLetters(value = '') {
  return value.replace(/([a-z])\1{2,}/g, '$1');
}

function cleanText(value = '') {
  return value
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\r/g, '')
    .trim();
}

function pad2(value) {
  return String(value).padStart(2, '0');
}

function isValidDate(year, month, day) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function diffDays(a, b) {
  const first = Date.parse(`${a}T00:00:00Z`);
  const second = Date.parse(`${b}T00:00:00Z`);
  return Math.round((second - first) / 86_400_000);
}

function weekdayIndex(dateString) {
  return new Date(`${dateString}T12:00:00${MACEIO_OFFSET}`).getUTCDay();
}

function nextWeekday(postDate, targetIndex, includeSameDay = true) {
  const current = weekdayIndex(postDate);
  let delta = (targetIndex - current + 7) % 7;
  if (delta === 0 && !includeSameDay) delta = 7;
  return addDays(postDate, delta);
}

function localDateFromTimestamp(timestamp) {
  const date = timestamp ? new Date(timestamp) : new Date();

  if (Number.isNaN(date.getTime())) {
    const now = new Date();
    const iso = now.toISOString();
    return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MACEIO_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type) => parts.find((part) => part.type === type)?.value || '00';
  const hour = get('hour') === '24' ? '00' : get('hour');

  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    time: `${hour}:${get('minute')}`,
  };
}

// Datas mais antigas que isso em relação ao post indicam ano errado.
const MAX_DAYS_BEFORE_POST = 30;

/**
 * Resolve o ano de um dia/mês: o do post ou, se a data ficar muito no passado
 * (ou não existir, como 29/02 fora de ano bissexto), o seguinte.
 */
function resolveYear(month, day, postDate) {
  const postYear = Number(postDate.slice(0, 4));

  for (const year of [postYear, postYear + 1]) {
    if (!isValidDate(year, month, day)) continue;

    const candidate = `${year}-${pad2(month)}-${pad2(day)}`;
    if (diffDays(candidate, postDate) <= MAX_DAYS_BEFORE_POST) return candidate;
  }

  return null;
}

/**
 * Corrige o ano de uma data completa (YYYY-MM-DD, com ou sem horário) muito
 * anterior ao post. Sem ano provável (29/02 sem bissexto próximo) ou sem data
 * de referência, devolve o valor original.
 */
export function correctPastYear(value, postDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?=T|$)/.exec(value || '');
  if (!match || !postDate) return value;

  const [date, , month, day] = match;
  if (!(diffDays(date, postDate) > MAX_DAYS_BEFORE_POST)) return value;

  const resolved = resolveYear(Number(month), Number(day), postDate);
  return resolved ? `${resolved}${value.slice(date.length)}` : value;
}

function resolveDayOnly(day, postDate) {
  const postYear = Number(postDate.slice(0, 4));
  const postMonth = Number(postDate.slice(5, 7));
  const postDay = Number(postDate.slice(8, 10));

  let year = postYear;
  let month = postMonth;

  if (day < postDay) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  if (!isValidDate(year, month, day)) return null;
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * Extrai a data do evento a partir do texto normalizado.
 * Retorna { date, source } ou null.
 */
export function extractDate(normalizedText, postDate) {
  const text = normalizedText;

  // 1) Datas explícitas DD/MM ou DD/MM/YYYY
  const slashMatches = [...text.matchAll(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/g)];
  for (const match of slashMatches) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const explicitYear = match[3] ? Number(match[3].length === 2 ? `20${match[3]}` : match[3]) : null;

    if (explicitYear && isValidDate(explicitYear, month, day)) {
      return { date: `${explicitYear}-${pad2(month)}-${pad2(day)}`, source: 'explicit' };
    }

    const resolved = resolveYear(month, day, postDate);
    if (resolved) return { date: resolved, source: 'explicit' };
  }

  // 2) DD de <mês>
  const monthNameMatches = [
    ...text.matchAll(
      /\b(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/g,
    ),
  ];
  for (const match of monthNameMatches) {
    const day = Number(match[1]);
    const month = MONTHS[match[2]];
    const resolved = resolveYear(month, day, postDate);
    if (resolved) return { date: resolved, source: 'explicit' };
  }

  // 3) DD <abreviação de mês>
  const monthAbbrMatches = [
    ...text.matchAll(/\b(\d{1,2})\s+(jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\b/g),
  ];
  for (const match of monthAbbrMatches) {
    const day = Number(match[1]);
    const month = MONTH_ABBR[match[2]];
    const resolved = resolveYear(month, day, postDate);
    if (resolved) return { date: resolved, source: 'explicit' };
  }

  // 4) "dia 28" -> próxima ocorrência do dia 28
  const dayOnlyMatches = [...text.matchAll(/\bdia\s+(\d{1,2})\b/g)];
  for (const match of dayOnlyMatches) {
    const day = Number(match[1]);
    if (day >= 1 && day <= 31) {
      const resolved = resolveDayOnly(day, postDate);
      if (resolved) return { date: resolved, source: 'day-only' };
    }
  }

  // 5) Datas relativas
  if (/\bdepois de amanha\b/.test(text)) {
    return { date: addDays(postDate, 2), source: 'relative' };
  }
  if (/\bamanha\b/.test(text)) {
    return { date: addDays(postDate, 1), source: 'relative' };
  }
  if (/\bhoje\b/.test(text)) {
    return { date: postDate, source: 'relative' };
  }

  // 6) Fim de semana -> próximo sábado
  if (/\bfim de semana\b/.test(text)) {
    return { date: nextWeekday(postDate, 6), source: 'weekday' };
  }

  // 7) Dias da semana
  for (const [name, index] of WEEKDAYS) {
    if (new RegExp(`\\b${name}(?:-feira)?\\b`).test(text)) {
      return { date: nextWeekday(postDate, index), source: 'weekday' };
    }
  }

  return null;
}

/**
 * Extrai horário no formato HH:MM. Retorna null se não encontrar.
 */
export function extractTime(normalizedText) {
  if (/\bmeia[- ]noite\b/.test(normalizedText)) return '00:00';
  if (/\bmeio[- ]dia\b/.test(normalizedText)) return '12:00';

  const matches = [
    ...normalizedText.matchAll(
      /\b(?:as|a partir das|apartir das)?\s*(\d{1,2})\s*(?:h|:|horas?)\s*(\d{2})?\b/g,
    ),
  ];

  for (const match of matches) {
    const hour = Number(match[1]);
    const minute = match[2] ? Number(match[2]) : 0;

    if (hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59) {
      return `${pad2(hour)}:${pad2(minute)}`;
    }
  }

  return null;
}

function isMostlyDateOrTime(value) {
  const remaining = String(value || '')
    .replace(
      /\b(segunda|terca|terça|quarta|quinta|sexta|sabado|sábado|domingo|hoje|amanha|amanhã)(?:-feira)?\b/gi,
      ' ',
    )
    .replace(
      /\b(janeiro|fevereiro|marco|março|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\b/gi,
      ' ',
    )
    .replace(/\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/g, ' ')
    .replace(/\bdia\s+\d{1,2}\b/gi, ' ')
    .replace(/\b\d{1,2}\s*(?:h|horas?|:\s*\d{2})\b/gi, ' ')
    .replace(/\b(de|do|da|dos|das|às|as|e|a|o|no|na|em)\b/gi, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

  return remaining.split(/\s+/).filter(Boolean).length === 0;
}

function isNoiseSegment(segment) {
  if (!segment) return true;
  if (TITLE_SKIP_RE.test(segment)) return true;
  if (PURE_GREETING_RE.test(segment)) return true;
  if (DATE_OR_TIME_RE.test(segment) && isMostlyDateOrTime(segment)) return true;
  return false;
}

/**
 * Extrai um título curto da legenda. Retorna null se não houver candidato.
 */
export function extractTitle(caption) {
  const lines = cleanText(caption)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  for (const line of lines) {
    let candidate = line
      .replace(EMOJI_RE, ' ')
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/#[\p{L}\p{N}_]+/gu, ' ')
      .replace(/@[\w.]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    candidate = candidate.split('|')[0].trim();

    if (!candidate || candidate.length < 3) continue;

    // "Sexta, 28/11, às 20h30, show com Banda X" ou
    // "Entrada franca, dia 05/12, exposição no Centro Cultural" -> pega o
    // trecho mais útil em vez de descartar a linha inteira.
    if (candidate.includes(',')) {
      const segments = candidate
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean);
      const firstIsNoise = segments.length > 0 && isNoiseSegment(segments[0]);

      if (firstIsNoise || DATE_OR_TIME_RE.test(candidate)) {
        const meaningful = segments.filter((part) => !isNoiseSegment(part));

        if (meaningful.length > 0) {
          candidate = meaningful.sort((a, b) => b.length - a.length)[0];
        }
      }
    }

    if (!candidate || candidate.length < 3) continue;
    if (TITLE_SKIP_RE.test(candidate)) continue;
    if (PURE_GREETING_RE.test(candidate)) continue;
    // "Domingo, 13 de dezembro" e "às 22h" são ruído; "DOMINGO TEM CHORO NA
    // PRAÇA" é título, mesmo citando o dia da semana.
    if (DATE_OR_TIME_RE.test(candidate) && isMostlyDateOrTime(candidate)) continue;

    // Corta a primeira frase quando a legenda vem toda em uma linha.
    if (candidate.length > 40) {
      candidate = candidate.split(/[!?.]\s+/)[0].trim();
    }

    if (!candidate || candidate.length < 3) continue;

    if (candidate.length > 90) {
      const truncated = candidate.slice(0, 90);
      const lastSpace = truncated.lastIndexOf(' ');
      candidate = (lastSpace > 40 ? truncated.slice(0, lastSpace) : truncated).trim();
    }

    return candidate.replace(/[\s,;:.-]+$/, '').trim();
  }

  return null;
}

function formatBRL(value) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
}

/**
 * Extrai preço. Retorna { price, priceNote }.
 */
export function extractPrice(normalizedText) {
  const prices = [];

  for (const match of normalizedText.matchAll(/r\$\s*(\d{1,3}(?:[.,]\d{2})?)/g)) {
    const value = Number(match[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) prices.push(value);
  }

  for (const match of normalizedText.matchAll(/\b(\d{1,3}(?:[.,]\d{2})?)\s*reais\b/g)) {
    const value = Number(match[1].replace(',', '.'));
    if (Number.isFinite(value) && value > 0) prices.push(value);
  }

  const unique = [...new Set(prices)].sort((a, b) => a - b);

  if (unique.length > 0) {
    const min = unique[0];
    return {
      price: min,
      priceNote: unique.length > 1 ? `A partir de ${formatBRL(min)}` : null,
    };
  }

  if (/\b(gratuito|gratis|entrada franca|free)\b/.test(normalizedText)) {
    return { price: null, priceNote: null };
  }

  return { price: null, priceNote: 'Consulte' };
}

/**
 * Detecta o ritmo musical explícito no texto normalizado. É avaliado depois da
 * dança e das artes com sinal forte (teatro, stand-up) e antes dos formatos
 * genéricos (festival, mostra, sessão), para que "Samba do Mercado" vire
 * Samba em vez de Show e "Festival de Forró" vire Forró em vez de Festival.
 */
function detectMusicGenre(normalizedText) {
  if (/\bpagod\w*\b/.test(normalizedText)) return 'PAGODE';
  if (/\bsamba\w*\b/.test(normalizedText)) return 'SAMBA';
  if (/\bforro\w*\b/.test(normalizedText)) return 'FORRO';
  return null;
}

/**
 * Detecta a categoria a partir de palavras-chave. Mantém a categoria do
 * perfil quando não há um sinal forte de outra categoria.
 *
 * Natal vem antes de tudo, mas só com tema forte (cantata, missa do galo,
 * Papai Noel…): um coral de Natal não é Show nem Teatro.
 *
 * Gospel vem em seguida e vence ritmo e formato ("samba gospel", "festival
 * gospel"). Perfil gospel mantém a categoria, salvo Natal. Evento dentro de
 * igreja é tratado em `parseCaption`, que conhece o local.
 *
 * Entre as demais, a dança é avaliada primeiro: "espetáculo de dança" e "mostra de dança" são
 * Dança, não Teatro nem Exposição. Nomes de dança isolados não bastam — é
 * preciso contexto (aula, baile, dançar, mostra, espetáculo) para não
 * transformar show de forró em Dança.
 *
 * Teatro exige sinal real: formato/linguagem teatral explícita
 * (THEATER_STRONG_RE) ou, no máximo, uma palavra ambígua ("teatro",
 * "espetáculo") sem nenhum sinal de música ou show. Isso evita transformar
 * "apresentar esse espetáculo" (show musical) e "no Teatro Gustavo Leite"
 * (nome do espaço) em Teatro, e também o falso positivo de "peça" (verbo
 * pedir) depois da remoção de acentos.
 *
 * Depois entram os ritmos musicais, que também são categorias de topo (Samba,
 * Pagode e Forró).
 */
export function detectCategory(normalizedText, defaultCategory = 'SHOW') {
  if (isNatalEvent(normalizedText)) return 'NATAL';
  if (defaultCategory === 'GOSPEL' || isGospelEvent(normalizedText)) return 'GOSPEL';
  if (hasDanceEvidence(normalizedText)) return 'DANCA';
  if (/\bstand[- ]?up\b|\bcomedia\b/.test(normalizedText)) return 'STANDUP';
  if (THEATER_STRONG_RE.test(normalizedText)) return 'TEATRO';
  // "Exposição" vence o nome do espaço: "Exposição UNA, na Galeria do Teatro
  // Deodoro" é uma exposição, não uma peça.
  if (/\bexposicao\b/.test(normalizedText)) return 'EXPOSICAO';
  const genre = detectMusicGenre(normalizedText);
  if (genre) return genre;
  if (THEATER_AMBIGUOUS_RE.test(normalizedText) && !MUSIC_SIGNAL_RE.test(normalizedText)) {
    return 'TEATRO';
  }
  if (/\bfestival\b/.test(normalizedText)) return 'FESTIVAL';
  if (/\bmostra\b/.test(normalizedText)) return 'EXPOSICAO';
  if (/\bcinema\b|\bfilme\b|\bsessao\b/.test(normalizedText)) return 'CINEMA';
  return defaultCategory || 'SHOW';
}

function extractTicketUrl(caption) {
  const urls = caption.match(/https?:\/\/[^\s)]+/gi) || [];
  return urls.find((url) => !/instagram\.com/i.test(url)) || null;
}

function buildDescription(caption) {
  return cleanText(caption)
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/#[\p{L}\p{N}_]+/gu, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 900);
}

const GENERIC_CAPTION_LOCATION_RE =
  /^(maceio|maceió|alagoas|al|brasil)(?:\s*[-–,]\s*(?:al|alagoas|brasil|maceio|maceió))*$/i;

/**
 * Extrai o local da linha marcada com 📍 quando ela identifica um espaço.
 * "Maceió"/"Alagoas" sozinhos não substituem o local padrão do perfil.
 */
function extractCaptionLocation(caption) {
  const lines = cleanText(caption).split(/\n+/);

  for (const line of lines) {
    const match = line.match(/^\s*📍\s*(.+)$/u);
    if (!match) continue;

    const value = match[1]
      .replace(/#[\p{L}\p{N}_]+/gu, ' ')
      .replace(/@[\w.]+/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[.,;]+$/g, '')
      .trim();

    if (value.length < 3) continue;
    if (GENERIC_CAPTION_LOCATION_RE.test(value)) continue;

    return value;
  }

  return null;
}

function extractLocation(caption, normalizedText, profile, item) {
  if (item?.locationName && String(item.locationName).trim()) {
    return String(item.locationName).trim();
  }

  const captionLocation = extractCaptionLocation(caption);
  if (captionLocation) return captionLocation;

  const known = [profile?.defaultLocation].filter(Boolean);
  for (const venue of known) {
    if (normalizedText.includes(stripAccents(venue.toLowerCase()))) {
      return venue;
    }
  }

  return profile?.defaultLocation || '';
}

/**
 * Parseia um item do Apify e retorna eventos prontos ou a indicação de que
 * o Gemini deve ser usado.
 */
export function parseCaption(item, profile = {}) {
  const caption = cleanText(item?.caption || '');
  const normalizedText = stripAccents(caption.toLowerCase());
  const matchText = collapseRepeatedLetters(normalizedText);
  const post = localDateFromTimestamp(item?.timestamp);

  // Post de venda/atendimento não é evento cultural, mesmo citando data
  // ("dia 24", "sexta-feira"). Fica antes de qualquer extração para não gerar
  // evento nem consumir Gemini.
  if (isCommerceCaption(matchText) && !isGathering(matchText, profile)) {
    return {
      events: [],
      needsGemini: false,
      reason: 'commerce-post',
      post,
    };
  }

  // Só em perfil gospel: em outros perfis "missa" ou "culto" pode ser contexto.
  if (profile?.category === 'GOSPEL' && isRoutineWorship(matchText)) {
    return {
      events: [],
      needsGemini: false,
      reason: 'routine-worship',
      post,
    };
  }

  const hasEventSignal = EVENT_SIGNAL_RE.test(matchText);
  const dateInfo = extractDate(matchText, post.date);
  const time = extractTime(matchText);
  const title = extractTitle(caption);

  if (!hasEventSignal && !dateInfo && !title) {
    return {
      events: [],
      needsGemini: false,
      reason: 'no-event-signal',
      post,
    };
  }

  if (!dateInfo || !title) {
    return {
      events: [],
      needsGemini: true,
      reason: !dateInfo ? 'missing-date' : 'missing-title',
      post,
      partial: {
        title,
        date: dateInfo?.date || null,
        time,
        category: detectCategory(matchText, profile.category),
      },
    };
  }

  let date = dateInfo.date;
  let timeForEvent = time;

  // Se a data veio de um dia da semana e o horário já passou no mesmo dia,
  // assume a próxima semana.
  if (dateInfo.source === 'weekday' && time && date === post.date && time < post.time) {
    date = addDays(date, 7);
  }

  const priceInfo = extractPrice(matchText);
  const location = extractLocation(caption, matchText, profile, item);
  if (profile?.category === 'GOSPEL' && isWeeklyChurchMeeting(matchText, location)) {
    return {
      events: [],
      needsGemini: false,
      reason: 'routine-worship',
      post,
    };
  }

  const address = profile?.defaultAddress || '';
  const category = isChurchLocation(location)
    ? 'GOSPEL'
    : detectCategory(matchText, profile.category);

  // Estilo/formato só existem quando o evento é de dança: a categoria do
  // perfil não transfere estilo para o evento.
  const danceStyles = category === 'DANCA' ? detectDanceStyles(matchText) : [];

  const event = {
    title,
    category,
    danceStyles,
    danceFormat: category === 'DANCA' ? detectDanceFormat(matchText) : null,
    date: timeForEvent ? `${date}T${timeForEvent}:00` : date,
    time: timeForEvent,
    description: buildDescription(caption) || caption,
    location,
    address,
    price: priceInfo.price,
    priceNote: priceInfo.priceNote,
    ticketUrl: extractTicketUrl(caption),
  };

  return {
    events: [event],
    needsGemini: false,
    reason: null,
    post,
    confidence: timeForEvent && location ? 'high' : 'medium',
  };
}
