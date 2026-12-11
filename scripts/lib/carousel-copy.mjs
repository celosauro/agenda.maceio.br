/**
 * Textos do carrossel de Instagram.
 *
 * O layout e a legenda são compartilhados entre o post do fim de semana e o do
 * dia corrente; este módulo concentra o que muda: títulos, selos, hashtags,
 * URL de destino e textos alternativos. `WEEKEND_COPY` continua sendo o padrão
 * das funções de layout, para manter a saída do carrossel semanal intacta.
 */

function plural(count, singular, pluralForm) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export const WEEKEND_COPY = {
  key: 'weekend',
  agendaPath: '/eventos/fim-de-semana/',
  cover: {
    pill: 'Destaques do fim de semana',
    title: ['Fim de semana', 'em Maceió'],
    badge: (count) => `${plural(count, 'evento', 'eventos')} no fim de semana`,
    altName: 'Fim de semana em Maceió',
  },
  grid: {
    kicker: 'E TEM MAIS',
    title: 'No fim de semana',
    altSuffix: 'do fim de semana',
  },
  caption: {
    header: 'FIM DE SEMANA EM MACEIÓ',
    hashtags: '#Maceio #AgendaMaceio #FimDeSemana #Cultura #Eventos',
  },
  cta: {
    kicker: 'AGENDA COMPLETA',
    title: ['Programe seu', 'fim de semana'],
    altFallback: 'Contracapa com QR code para a agenda completa do fim de semana.',
  },
};

export const TODAY_COPY = {
  key: 'today',
  agendaPath: '/eventos-hoje/',
  cover: {
    pill: 'Eventos de hoje',
    title: ['Rola hoje', 'em Maceió'],
    badge: (count) => `${plural(count, 'evento', 'eventos')} hoje`,
    altName: 'Rola hoje em Maceió',
  },
  grid: {
    kicker: 'E TEM MAIS',
    title: 'Rola hoje',
    altSuffix: 'de hoje',
  },
  caption: {
    header: 'ROLA HOJE EM MACEIÓ',
    hashtags: '#Maceio #AgendaMaceio #Hoje #Cultura #Eventos',
  },
  cta: {
    kicker: 'AGENDA COMPLETA',
    title: ['O que rola', 'hoje'],
    altFallback: 'Contracapa com QR code para a agenda de hoje.',
  },
};
