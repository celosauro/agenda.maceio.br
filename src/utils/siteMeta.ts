/**
 * Metadados da home compartilhados entre a SPA e os componentes.
 *
 * O `index.html` repete o mesmo title/description no HTML inicial (crawlers e
 * primeiro paint). Ao mudar aqui, atualize `index.html` também — o
 * `npm run verify:seo` cobre title/description vazios, mas não compara os dois.
 */
export const HOME_TITLE = 'Eventos em Maceió: shows e agenda cultural | Agenda Maceió';

export const HOME_DESCRIPTION =
  'Agenda de eventos e shows em Maceió: programação atualizada com datas, locais e horários de teatro, festivais, stand-up, exposições e barzinhos.';

/** Título curto usado ao compartilhar a home (sem a marca repetida). */
export const HOME_SHARE_TITLE = 'Eventos em Maceió: shows e agenda cultural';
