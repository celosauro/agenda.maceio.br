/**
 * Extração multimodal de eventos com Gemini.
 *
 * Recebe a legenda + todos os slides utilizáveis do post + metadados do perfil
 * e devolve uma lista de eventos estruturados. É obrigatório para carrosséis e
 * programações de espaços culturais; nos demais posts continua sendo o fallback
 * do parser heurístico.
 */
import { GoogleGenAI, Type } from '@google/genai';

import { correctPastYear, isWeeklyChurchMeeting } from './caption-parser.js';
import { isChurchLocation } from './church-location.js';
import { isCulturalVenue } from './classification.js';
import {
  DANCE_FORMATS,
  DANCE_STYLES,
  detectDanceFormat,
  detectDanceStyles,
  normalizeDanceFormat,
  normalizeDanceStyles,
} from './dance-styles.js';

export const VALID_CATEGORIES = [
  'SHOW',
  'SAMBA',
  'PAGODE',
  'FORRO',
  'TEATRO',
  'FESTIVAL',
  'STANDUP',
  'EXPOSICAO',
  'CINEMA',
  'DANCA',
  'BARZINHO',
  'NATAL',
  'GOSPEL',
];

export const MAX_EVENTS_PER_POST = 20;

export const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isCulturalEvent: {
      type: Type.BOOLEAN,
      description:
        'true se a mídia divulga pelo menos um evento cultural/entretenimento futuro.',
    },
    events: {
      type: Type.ARRAY,
      description:
        'Eventos extraídos. Retorne um objeto por data/sessão quando a mídia divulga uma programação.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Título curto e claro do evento.' },
          category: {
            type: Type.STRING,
            enum: VALID_CATEGORIES,
          },
          danceStyles: {
            type: Type.ARRAY,
            items: { type: Type.STRING, enum: DANCE_STYLES.map((style) => style.key) },
            description:
              'Estilos de dança citados no flyer/legenda. Use [] fora de eventos de dança.',
          },
          danceFormat: {
            type: Type.STRING,
            enum: DANCE_FORMATS,
            nullable: true,
            description:
              'Formato do evento de dança (baile, aula, mostra, espetáculo ou festival); null quando não for dança.',
          },
          date: {
            type: Type.STRING,
            description: 'Data no formato YYYY-MM-DD ou YYYY-MM-DDTHH:MM:00.',
          },
          time: {
            type: Type.STRING,
            nullable: true,
            description: 'Horário HH:MM ou null.',
          },
          description: { type: Type.STRING },
          location: { type: Type.STRING },
          address: { type: Type.STRING },
          price: {
            type: Type.NUMBER,
            nullable: true,
            description: 'Menor valor numérico do ingresso ou null.',
          },
          priceNote: {
            type: Type.STRING,
            nullable: true,
            description:
              '"Gratuito" se for grátis, "Consulte" se não informado, ou texto de lote.',
          },
          ticketUrl: {
            type: Type.STRING,
            nullable: true,
          },
          slideIndex: {
            type: Type.INTEGER,
            nullable: true,
            description:
              'Índice (1-based) do slide de onde o evento foi extraído; null se não souber.',
          },
        },
        required: ['title', 'category', 'date', 'description', 'location', 'address'],
      },
    },
  },
  required: ['isCulturalEvent', 'events'],
};

function formatPostDate(timestamp) {
  if (!timestamp) return 'desconhecida';

  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return 'desconhecida';

  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Maceio',
    dateStyle: 'full',
    timeStyle: 'short',
  }).format(date);
}

export function buildPrompt({ caption, timestamp, profile, postDate, slideCount = 1 }) {
  const culturalVenue = isCulturalVenue(profile) ? 'sim' : 'não';

  return `Você extrai eventos culturais de posts públicos do Instagram de Maceió, Alagoas.

Data/hora de publicação do post (America/Maceio): ${formatPostDate(timestamp)}
Data de referência para resolver "hoje", "amanhã", "sexta", etc.: ${postDate}
Quantidade de slides/imagens recebidos: ${slideCount}

Perfil monitorado:
- Nome: ${profile?.name || profile?.username || 'desconhecido'}
- Categoria padrão: ${profile?.category || 'SHOW'}
- É espaço/instituição cultural (teatro, museu, festival etc.): ${culturalVenue}
- Local padrão: ${profile?.defaultLocation || 'não informado'}
- Endereço padrão: ${profile?.defaultAddress || 'não informado'}

Legenda do post:
"""
${caption || '(sem legenda)'}
"""

Regras:
1. Analise a legenda e TODOS os slides recebidos, na ordem (Slide 1, Slide 2...). Um carrossel pode divulgar vários eventos, um por slide.
2. Identifique eventos culturais/entretenimento FUTUROS em Maceió ou região.
3. Se o perfil é um teatro/instituição cultural, trate a programação divulgada como evento cultural, mesmo que a legenda pareça institucional.
4. Ignore apenas slides/posts sem nenhum evento: memes, cardápios, bastidores, agradecimentos, TBT, avisos institucionais e fotos sem programação. Ignore também a rotina das igrejas (culto ou missa semanal, novena, terço, escola dominical, célula, grupo de oração) e o encontro que ela repete toda semana, mesmo com nome próprio ("Quintas Proféticas").
5. Se um mesmo flyer divulgar vários dias/atrações, retorne vários objetos em "events".
6. Resolva datas relativas usando a data de publicação e o fuso America/Maceio.
7. "date" deve ser YYYY-MM-DD ou YYYY-MM-DDTHH:MM:00 quando houver horário.
8. "time" deve ser HH:MM ou null.
9. "category" deve ser exatamente uma de: ${VALID_CATEGORIES.join(', ')}. Use SAMBA, PAGODE ou FORRO para shows, rodas e noites desses ritmos; se houver contexto explícito de dança (baile, aula, dançar, mostra, espetáculo), use DANCA. Use NATAL quando o tema central for natalino (coral ou cantata de Natal, missa do galo, auto de Natal, chegada do Papai Noel, vila ou iluminação natalina, encontro natalino); show, bar ou baile com "especial de Natal" mantém a categoria do ritmo/local, e venda de ceia ou encomenda não é Natal. Use GOSPEL para música cristã evangélica ou católica e grandes encontros religiosos abertos ao público (show, festival, noite de louvor, congresso, conferência, Marcha para Jesus, luau), mesmo que o ritmo seja samba ou forró. Evento realizado DENTRO de uma igreja é sempre GOSPEL, inclusive o de Natal; praça ou rua perto da igreja não conta.
10. Use o local/endereço do flyer/legenda; se omitido, use os padrões do perfil.
11. "price": menor valor numérico se houver preço explícito; null se gratuito ou não informado.
12. "priceNote": "Gratuito" se entrada franca; "Consulte" se o valor não foi informado; caso contrário, detalhes de lote.
13. "ticketUrl": link de ingressos citado na legenda, se houver.
14. UMA ENTRADA POR DATA: quando a programação listar "11 a 14 de dezembro", "11, 12, 13 e 14/12" ou "sexta a domingo", retorne um objeto para CADA data. Se o mesmo dia tiver sessões distintas (ex.: 9h e 14h), retorne um objeto por sessão.
15. Exposições/temporadas longas (ex.: "17/12 a 29/01"): use a data de abertura e registre o período na descrição; não crie uma entrada por dia.
16. "slideIndex" deve ser o número do slide (1-based) de onde o evento veio. Use null se não conseguir identificar.
17. "danceStyles": preencha APENAS quando "category" for DANCA e o flyer/legenda citar o estilo de dança. Use as chaves: ${DANCE_STYLES.map((style) => style.key).join(', ')}. Nomes de ritmo em contexto de show musical NÃO são dança. Se não houver evidência, retorne [].
18. "danceFormat": quando "category" for DANCA, use um de ${DANCE_FORMATS.join(', ')}; caso contrário, null. "Aula" vence "baile" somente quando a aula é o evento principal.
19. Se não houver nenhum evento, retorne "isCulturalEvent": false e "events": [].
20. Retorne no máximo ${MAX_EVENTS_PER_POST} eventos. Responda apenas com o JSON do schema.`;
}

function parseJson(text) {
  if (!text) return null;

  const cleaned = text
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '');

  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start === -1 || end === -1 || end <= start) return null;

    try {
      return JSON.parse(cleaned.slice(start, end + 1));
    } catch {
      return null;
    }
  }
}

function normalizeDate(value, time) {
  if (!value) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return time ? `${value}T${time}:00` : value;
  }

  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(value)) {
    return value.slice(0, 19);
  }

  return value;
}

function normalizeSlideIndex(value, slideCount) {
  const number = Number(value);

  if (!Number.isInteger(number) || number < 1) return null;
  if (Number.isInteger(slideCount) && slideCount > 0 && number > slideCount) return null;

  return number;
}

function normalizeEvent(raw, profile, { slideCount = null, postDate = null } = {}) {
  const location = (raw.location || profile?.defaultLocation || '').trim();
  let category = VALID_CATEGORIES.includes(raw.category)
    ? raw.category
    : profile?.category || 'SHOW';

  // Espelha o parser: dentro de igreja é sempre Gospel; perfil gospel mantém a
  // categoria, salvo Natal.
  if (
    isChurchLocation(location) ||
    (profile?.category === 'GOSPEL' && category !== 'NATAL')
  ) {
    category = 'GOSPEL';
  }

  const time = raw.time && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : null;
  // O modelo às vezes erra o ano (post de dez/2026 com data de dez/2025).
  const date = correctPastYear(normalizeDate(raw.date, time), postDate);

  let price = typeof raw.price === 'number' && Number.isFinite(raw.price) ? raw.price : null;
  let priceNote = raw.priceNote || null;

  if (priceNote && /^gratuit/i.test(priceNote)) {
    price = null;
    priceNote = null;
  }

  if (price === null && !priceNote) {
    priceNote = 'Consulte';
  }

  const text = `${raw.title || ''} ${raw.description || ''}`;
  const isDance = category === 'DANCA';
  let danceStyles = isDance ? normalizeDanceStyles(raw.danceStyles) : [];
  if (isDance && danceStyles.length === 0) {
    danceStyles = detectDanceStyles(text);
  }

  return {
    title: (raw.title || '').trim(),
    category,
    danceStyles,
    danceFormat: isDance
      ? normalizeDanceFormat(raw.danceFormat) || detectDanceFormat(text)
      : null,
    date,
    time,
    description: (raw.description || '').trim(),
    location,
    address: (raw.address || profile?.defaultAddress || '').trim(),
    price,
    priceNote,
    ticketUrl: raw.ticketUrl || null,
    slideIndex: normalizeSlideIndex(raw.slideIndex, slideCount),
  };
}

/**
 * Chave estável para descartar repetições exatas que o modelo às vezes
 * devolve ao ler o mesmo slide mais de uma vez.
 */
function eventIdentity(event) {
  return [event.title, event.date, event.time, event.location]
    .map((value) =>
      String(value || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, ''),
    )
    .join('|');
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Mesmo título e local em três semanas seguidas do calendário do post. */
function repeatsWeekly(event, events) {
  const key = ({ title, location }) => eventIdentity({ title, location });
  const days = new Set(
    events
      .filter((other) => key(other) === key(event))
      .map((other) => Date.parse(other.date.slice(0, 10))),
  );
  return [...days].some((day) => days.has(day + WEEK_MS) && days.has(day + 2 * WEEK_MS));
}

/** Tira do calendário de um perfil gospel os encontros semanais da igreja. */
function withoutWeeklyMeetings(events, profile) {
  if (profile?.category !== 'GOSPEL') return events;

  return events.filter(
    (event) =>
      !isWeeklyChurchMeeting(`${event.title}\n${event.description}`, event.location, {
        repeats: repeatsWeekly(event, events),
      }),
  );
}

/**
 * Normaliza a resposta do Gemini sem descartar eventos quando o modelo marca
 * `isCulturalEvent: false` mas devolve eventos válidos. Com `postDate`, corrige
 * o ano de datas muito anteriores ao post.
 */
export function normalizeExtractedEvents(
  parsed,
  profile,
  { slideCount = null, postDate = null } = {},
) {
  if (!parsed || !Array.isArray(parsed.events)) {
    return { events: [], isCulturalEvent: false, reason: 'invalid-response' };
  }

  const seen = new Set();
  const events = [];

  for (const raw of parsed.events) {
    const event = normalizeEvent(raw || {}, profile, { slideCount, postDate });
    if (!event.title || !event.date) continue;

    const identity = eventIdentity(event);
    if (seen.has(identity)) continue;

    seen.add(identity);
    events.push(event);
    if (events.length >= MAX_EVENTS_PER_POST) break;
  }

  if (events.length === 0) {
    return {
      events: [],
      isCulturalEvent: parsed.isCulturalEvent === true,
      reason: parsed.isCulturalEvent === true ? 'no-events' : 'not-a-cultural-event',
    };
  }

  const kept = withoutWeeklyMeetings(events, profile);
  return {
    events: kept,
    isCulturalEvent: parsed.isCulturalEvent === true,
    reason: kept.length === 0 ? 'routine-worship' : null,
  };
}

const RETRY_DELAYS_MS = [2_000, 5_000, 10_000];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isRetryableGeminiError(error) {
  if (!error) return false;

  const text = `${error.status || ''} ${error.statusCode || ''} ${error.message || ''}`;
  return /429|503|UNAVAILABLE|high demand|overloaded|rate limit|temporar/i.test(text);
}

async function generateWithRetry(ai, request) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await ai.models.generateContent(request);
    } catch (error) {
      if (!isRetryableGeminiError(error) || attempt >= RETRY_DELAYS_MS.length) throw error;

      const delay = RETRY_DELAYS_MS[attempt];
      console.warn(
        `  ⏳ Gemini indisponível (${error.message || error.status}). ` +
          `Nova tentativa em ${Math.round(delay / 1000)}s...`,
      );
      await sleep(delay);
    }
  }
}

function normalizeImageInputs({ images, image }) {  const list = [];

  if (Array.isArray(images)) {
    for (const entry of images) {
      if (!entry?.data) continue;
      list.push({
        mimeType: entry.mimeType || 'image/jpeg',
        data: entry.data,
        index: Number.isInteger(entry.slideIndex) ? entry.slideIndex : list.length + 1,
      });
    }
  }

  if (list.length === 0 && image?.data) {
    list.push({
      mimeType: image.mimeType || 'image/jpeg',
      data: image.data,
      index: 1,
    });
  }

  return list;
}

/**
 * Chama o Gemini e retorna { events, usage } ou { events: [], error }.
 */
export async function extractEventsWithGemini({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  caption,
  timestamp,
  profile,
  postDate,
  image,
  images,
}) {
  if (!apiKey) {
    return { events: [], skipped: true, reason: 'no-api-key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const slideImages = normalizeImageInputs({ images, image });
  const parts = [
    {
      text: buildPrompt({
        caption,
        timestamp,
        profile,
        postDate,
        slideCount: slideImages.length,
      }),
    },
  ];

  for (const entry of slideImages) {
    parts.push({ text: `Slide ${entry.index}:` });
    parts.push({
      inlineData: {
        mimeType: entry.mimeType,
        data: entry.data,
      },
    });
  }

  try {
    const response = await generateWithRetry(ai, {
      model,
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const parsed = parseJson(response.text);
    const normalized = normalizeExtractedEvents(parsed, profile, {
      slideCount: slideImages.length,
      postDate,
    });

    if (normalized.events.length === 0) {
      return {
        events: [],
        skipped: true,
        reason: normalized.reason,
        usage: response.usageMetadata,
      };
    }

    return {
      events: normalized.events,
      isCulturalEvent: normalized.isCulturalEvent,
      usage: response.usageMetadata,
    };
  } catch (error) {
    return {
      events: [],
      error: error.message || String(error),
    };
  }
}
