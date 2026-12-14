// Ponto único para eventos de uso. Hoje é um no-op de propósito.
// NUNCA enviar dados que identifiquem crianças (LGPD).
export function track(event: string, props?: Record<string, string | number | boolean>): void {
  if (import.meta.env.DEV) console.debug('[track]', event, props ?? '')
}
