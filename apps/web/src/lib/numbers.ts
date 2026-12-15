/**
 * Sanitiza la entrada de un campo numérico decimal permitiendo tanto punto (.) como coma (,)
 * para compatibilidad con teclados de iOS/Android en español e inglés.
 * Solo conserva dígitos y un único separador decimal (`.` o `,`).
 */
export function sanitizeDecimalInput(raw: string, allowNegative = false): string {
  const cleaned = raw.replace(allowNegative ? /[^0-9.,-]/g : /[^0-9.,]/g, '');
  let seenSeparator = false;
  let result = '';

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (ch === '-') {
      if (allowNegative && result.length === 0) {
        result += ch;
      }
      continue;
    }
    if (ch === '.' || ch === ',') {
      if (seenSeparator) continue;
      seenSeparator = true;
    }
    result += ch;
  }

  return result;
}

/**
 * Parsea un string decimal que puede usar coma (,) o punto (.) a número JS.
 * Retorna NaN si está vacío o no es un número válido.
 */
export function parseDecimalInput(value: string): number {
  const normalized = value.trim().replace(',', '.');
  if (!normalized || normalized === '.' || normalized === '-' || normalized === '-.') {
    return Number.NaN;
  }
  return Number(normalized);
}
