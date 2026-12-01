/**
 * Extração multimodal de eventos com Gemini (fallback do parser heurístico).
 *
 * Recebe a legenda + imagem do flyer + metadados do perfil e devolve uma lista
 * de eventos estruturados. Só é chamado quando o parser heurístico não consegue
 * determinar data e/ou título.
 */
import { GoogleGenAI, Type } from '@google/genai';

export const VALID_CATEGORIES = [
  'SHOW',
  'TEATRO',
  'FESTIVAL',
  'STANDUP',
  'EXPOSICAO',
  'CINEMA',
  'DANCA',
  'BARZINHO',
];

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    isCulturalEvent: {
      type: Type.BOOLEAN,
      description: 'true somente se a mídia divulga um evento cultural/entretenimento futuro.',
    },
    events: {
      type: Type.ARRAY,
      description: 'Eventos extraídos. Pode ter mais de um quando o flyer divulga uma programação.',
      items: {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING, description: 'Título curto e claro do evento.' },
          category: {
            type: Type.STRING,
            enum: VALID_CATEGORIES,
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
            description: '"Gratuito" se for grátis, "Consulte" se não informado, ou texto de lote.',
          },
          ticketUrl: {
            type: Type.STRING,
            nullable: true,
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

function buildPrompt({ caption, timestamp, profile, postDate }) {
  return `Você extrai eventos culturais de posts públicos do Instagram de Maceió, Alagoas.

Data/hora de publicação do post (America/Maceio): ${formatPostDate(timestamp)}
Data de referência para resolver "hoje", "amanhã", "sexta", etc.: ${postDate}

Perfil monitorado:
- Nome: ${profile?.name || profile?.username || 'desconhecido'}
- Categoria padrão: ${profile?.category || 'SHOW'}
- Local padrão: ${profile?.defaultLocation || 'não informado'}
- Endereço padrão: ${profile?.defaultAddress || 'não informado'}

Legenda do post:
"""
${caption || '(sem legenda)'}
"""

Regras:
1. Identifique se a mídia divulga um evento cultural/entretenimento FUTURO em Maceió ou região.
2. Ignore memes, cardápios, fotos de bastidores, agradecimentos, TBT e posts sem programação.
3. Se um mesmo flyer divulgar vários dias/atrações, retorne vários objetos em "events".
4. Resolva datas relativas usando a data de publicação e o fuso America/Maceio.
5. "date" deve ser YYYY-MM-DD ou YYYY-MM-DDTHH:MM:00 quando houver horário.
6. "time" deve ser HH:MM ou null.
7. "category" deve ser exatamente uma de: ${VALID_CATEGORIES.join(', ')}.
8. Use o local/endereço do flyer/legenda; se omitido, use os padrões do perfil.
9. "price": menor valor numérico se houver preço explícito; null se gratuito ou não informado.
10. "priceNote": "Gratuito" se entrada franca; "Consulte" se o valor não foi informado; caso contrário, detalhes de lote.
11. "ticketUrl": link de ingressos citado na legenda, se houver.
12. Responda apenas com o JSON do schema.`;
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

function normalizeEvent(raw, profile) {
  const category = VALID_CATEGORIES.includes(raw.category)
    ? raw.category
    : profile?.category || 'SHOW';

  const time = raw.time && /^\d{2}:\d{2}$/.test(raw.time) ? raw.time : null;
  const date = normalizeDate(raw.date, time);

  let price = typeof raw.price === 'number' && Number.isFinite(raw.price) ? raw.price : null;
  let priceNote = raw.priceNote || null;

  if (priceNote && /^gratuit/i.test(priceNote)) {
    price = null;
    priceNote = null;
  }

  if (price === null && !priceNote) {
    priceNote = 'Consulte';
  }

  return {
    title: (raw.title || '').trim(),
    category,
    date,
    time,
    description: (raw.description || '').trim(),
    location: (raw.location || profile?.defaultLocation || '').trim(),
    address: (raw.address || profile?.defaultAddress || '').trim(),
    price,
    priceNote,
    ticketUrl: raw.ticketUrl || null,
  };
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
}) {
  if (!apiKey) {
    return { events: [], skipped: true, reason: 'no-api-key' };
  }

  const ai = new GoogleGenAI({ apiKey });
  const parts = [{ text: buildPrompt({ caption, timestamp, profile, postDate }) }];

  if (image?.data) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType || 'image/jpeg',
        data: image.data,
      },
    });
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: [{ role: 'user', parts }],
      config: {
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
        temperature: 0.2,
      },
    });

    const parsed = parseJson(response.text);

    if (!parsed || parsed.isCulturalEvent !== true || !Array.isArray(parsed.events)) {
      return {
        events: [],
        skipped: true,
        reason: 'not-a-cultural-event',
        usage: response.usageMetadata,
      };
    }

    const events = parsed.events
      .map((raw) => normalizeEvent(raw, profile))
      .filter((event) => event.title && event.date);

    return { events, usage: response.usageMetadata };
  } catch (error) {
    return {
      events: [],
      error: error.message || String(error),
    };
  }
}
