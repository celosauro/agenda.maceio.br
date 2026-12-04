/**
 * [LEGADO/OPCIONAL] Script para buscar eventos de uma planilha Google Sheets privada.
 *
 * O fluxo atual do site usa apenas a lista de perfis do Instagram; não há
 * planilha de eventos configurada. Mantido para uso manual eventual.
 *
 * Estrutura esperada da planilha (colunas):
 * A: id
 * B: title
 * C: category (SHOW, TEATRO, FESTIVAL, STANDUP, EXPOSICAO, CINEMA, DANCA, BARZINHO)
 * D: thumbnail (URL da imagem)
 * E: date (formato: YYYY-MM-DD)
 * F: time (formato: HH:MM) - opcional
 * G: description
 * H: location (nome do local)
 * I: address (endereço completo)
 * J: price (número ou vazio para gratuito)
 * K: ticketUrl (URL para compra de ingressos) - opcional
 */

import { google } from 'googleapis';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { loadLocalEnv } from './lib/env.js';

loadLocalEnv();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Configurações
const SPREADSHEET_ID = (process.env.GOOGLE_SPREADSHEET_ID || '').trim();
const SHEET_NAME = (process.env.GOOGLE_SHEET_NAME || 'Eventos').trim();
const CREDENTIALS = process.env.GOOGLE_CREDENTIALS;

function normalizeSheetName(value = '') {
  return String(value)
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function quoteSheetName(value = '') {
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Descobre o nome real da aba de eventos, tolerando diferenças de caixa,
 * acentos e espaços. Falha listando as abas disponíveis quando não encontra.
 */
async function resolveSheetName(sheets) {
  const meta = await sheets.spreadsheets.get({
    spreadsheetId: SPREADSHEET_ID,
    fields: 'sheets.properties.title',
  });

  const titles = (meta.data.sheets || [])
    .map((sheet) => sheet.properties?.title)
    .filter(Boolean);

  if (titles.length === 0) {
    throw new Error('A planilha configurada não possui nenhuma aba.');
  }

  const exact = titles.find((title) => title === SHEET_NAME);
  if (exact) return exact;

  const wanted = normalizeSheetName(SHEET_NAME);
  const similar = titles.find((title) => normalizeSheetName(title) === wanted);
  if (similar) return similar;

  throw new Error(
    `Aba "${SHEET_NAME}" não encontrada. Abas disponíveis: ` +
      `${titles.map((title) => `"${title}"`).join(', ')}. ` +
      'Ajuste GOOGLE_SHEET_NAME ou o GOOGLE_SPREADSHEET_ID.',
  );
}

/**
 * Garante que a coluna "thumbnail" contém uma URL de imagem.
 * A planilha às vezes recebe o link do POST (não da imagem), o que
 * quebra o <img> no app e força o placeholder. Nesses casos, descarta
 * o valor (a UI usa um placeholder local).
 */
function sanitizeThumbnail(value) {
  const url = (value || '').trim();
  if (!url) return '';
  if (/\.(jpe?g|png|webp|avif|gif)(\?|#|$)/i.test(url)) return url;
  console.warn(`⚠️ thumbnail ignorado (não é URL de imagem): ${url}`);
  return '';
}

if (!SPREADSHEET_ID) {
  console.error('❌ GOOGLE_SPREADSHEET_ID não definido');
  process.exit(1);
}

if (!CREDENTIALS) {
  console.error('❌ GOOGLE_CREDENTIALS não definido');
  process.exit(1);
}

async function fetchEventsFromSheet() {
  try {
    console.log('🔄 Iniciando busca de eventos...');

    // Parse das credenciais
    const credentials = JSON.parse(CREDENTIALS);

    // Autenticação com conta de serviço
    const auth = new google.auth.GoogleAuth({
      credentials,
      scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
    });

    const sheets = google.sheets({ version: 'v4', auth });

    const sheetName = await resolveSheetName(sheets);
    console.log(`📑 Aba: ${sheetName}`);

    // Buscar dados da planilha
    const response = await sheets.spreadsheets.values.get({
      spreadsheetId: SPREADSHEET_ID,
      range: `${quoteSheetName(sheetName)}!A2:K`, // Começa da linha 2 (pula cabeçalho)
    });

    const rows = response.data.values;

    if (!rows || rows.length === 0) {
      console.log('⚠️ Nenhum evento encontrado na planilha');
      return [];
    }

    console.log(`📋 ${rows.length} eventos encontrados`);

    // Mapear dados para o formato esperado
    const events = rows
      .filter(row => row[0] && row[1] && row[4]) // id, title e date são obrigatórios
      .map((row, index) => {
        const price = row[9] ? parseFloat(row[9]) : null;
        const thumbnail = sanitizeThumbnail(row[3]);

        return {
          id: row[0] || `event-${index + 1}`,
          title: row[1] || '',
          category: (row[2] || 'SHOW').toUpperCase(),
          thumbnail,
          date: row[4] || '',
          time: row[5] || null,
          description: row[6] || '',
          location: row[7] || '',
          address: row[8] || '',
          price: price,
          ticketUrl: row[10] || null,
        };
      })
      // Ordenar por data
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    return events;
  } catch (error) {
    console.error('❌ Erro ao buscar eventos:', error.message);
    throw error;
  }
}

async function main() {
  try {
    const events = await fetchEventsFromSheet();

    // Caminho do arquivo de saída
    const outputPath = path.join(__dirname, '..', 'src', 'data', 'events.json');

    // Garantir que o diretório existe
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // Salvar arquivo JSON
    fs.writeFileSync(outputPath, JSON.stringify(events, null, 2), 'utf-8');

    console.log(`✅ ${events.length} eventos salvos em ${outputPath}`);
  } catch (error) {
    console.error('❌ Falha ao processar eventos:', error);
    process.exit(1);
  }
}

main();
