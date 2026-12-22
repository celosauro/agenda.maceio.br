/**
 * Dispara as rodadas da coleta no horário, a partir da planilha.
 *
 * O cron do GitHub atrasa até horas; ele fica só como reserva. Instalação e
 * renovação do token: docs/COLETA_RODADAS.md.
 *
 * Propriedade do script obrigatória: GITHUB_TOKEN (Actions: Read and write,
 * só neste repositório). Nunca escreva o token aqui nem na planilha.
 */

// Iguais a FULL_ROUNDS em scripts/lib/collection-plan.mjs.
var RODADAS = [9, 11, 13, 15, 17, 19];
var FUSO = 'America/Maceio';
var LIMITE_MINUTOS = 20;
var URL_DISPARO =
  'https://api.github.com/repos/celosauro/agenda.maceio.br/actions/workflows/fetch-instagram.yml/dispatches';

/** Execute uma vez, pelo editor, para instalar ou reinstalar o gatilho. */
function instalarGatilho() {
  ScriptApp.getProjectTriggers().forEach(function (gatilho) {
    if (gatilho.getHandlerFunction() === 'verificarRodada') ScriptApp.deleteTrigger(gatilho);
  });
  // A cada 10 minutos: um gatilho com hora marcada varia até 15 minutos.
  ScriptApp.newTrigger('verificarRodada').timeBased().everyMinutes(10).create();
}

function verificarRodada() {
  var agora = new Date();
  var hora = Number(Utilities.formatDate(agora, FUSO, 'H'));
  var minuto = Number(Utilities.formatDate(agora, FUSO, 'm'));
  if (RODADAS.indexOf(hora) === -1 || minuto >= LIMITE_MINUTOS) return;

  var rodada = Utilities.formatDate(agora, FUSO, 'yyyy-MM-dd') + 'T' + (hora < 10 ? '0' : '') + hora;
  var propriedades = PropertiesService.getScriptProperties();
  if (propriedades.getProperty('ULTIMA_RODADA') === rodada) return;

  var token = propriedades.getProperty('GITHUB_TOKEN');
  if (!token) throw new Error('Defina GITHUB_TOKEN nas propriedades do script.');

  var resposta = UrlFetchApp.fetch(URL_DISPARO, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      Authorization: 'Bearer ' + token,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    payload: JSON.stringify({ ref: 'main', inputs: { origin: 'trigger' } }),
    muteHttpExceptions: true,
  });

  var codigo = resposta.getResponseCode();
  if (codigo < 200 || codigo >= 300) {
    throw new Error('GitHub recusou o disparo da coleta (HTTP ' + codigo + ').');
  }
  propriedades.setProperty('ULTIMA_RODADA', rodada);
}
