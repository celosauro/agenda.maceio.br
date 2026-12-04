/**
 * Query string com vírgulas legíveis. URLSearchParams codifica `,` como `%2C`
 * por padrão; em `?categories=FESTIVAL,TEATRO` a vírgula é válida e deixa a URL
 * compartilhável bem mais legível.
 */
export function serializeSearchParams(params: URLSearchParams): string {
  const value = params.toString().replace(/%2C/gi, ',');
  return value ? `?${value}` : '';
}
