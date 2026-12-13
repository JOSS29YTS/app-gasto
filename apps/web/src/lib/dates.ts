/**
 * Devuelve YYYY-MM-DD en la zona horaria LOCAL del usuario (evita el salto al día siguiente
 * que ocurre con toISOString() después de las 8:00 PM en Venezuela UTC-4).
 */
export function toLocalDateInputValue(date: Date | string = new Date()): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Convierte un YYYY-MM-DD elegido en el formulario a ISO:
 * - Si coincide con HOY local, usa la hora exacta actual para mantener el orden de registro.
 * - Si estamos editando y la fecha local no cambió, conserva el timestamp original.
 * - Si el usuario eligió otro día (pasado o futuro), usa mediodía local para evitar saltos de día.
 */
export function buildTransactionDateIso(dateStr: string, existingIso?: string): string {
  if (existingIso && toLocalDateInputValue(existingIso) === dateStr) {
    return existingIso;
  }
  if (dateStr === toLocalDateInputValue()) {
    return new Date().toISOString();
  }
  return new Date(`${dateStr}T12:00:00`).toISOString();
}
