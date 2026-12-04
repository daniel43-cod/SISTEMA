// "DANY JAVIER" → "Dany Javier". Para nombres que se muestran como dato secundario en tablas.
export function titleCase(text: string): string {
  return text.toLocaleLowerCase('es').replace(/(^|\s)(\p{L})/gu, (_match, space: string, letter: string) => space + letter.toLocaleUpperCase('es'))
}
