// =============================================================================
// Gemini AI configuration
// =============================================================================
// Сейчас ключ берётся из VITE_GEMINI_API_KEY (фронтенд → .env).
// КОГДА ПЕРЕЕДЕМ НА БЭКЕНД:
//   1. Удалить VITE_ префикс (ключ не должен попадать в bundle).
//   2. Перенести вызовы из geminiAgronomist.ts на серверный route типа
//      POST /api/ai/agro-summary с теми же контрактами входа/выхода.
//   3. Хук useAgroSummary продолжит работать без изменений в UI.
// =============================================================================

export const GEMINI_API_KEY: string = (import.meta.env.VITE_GEMINI_API_KEY || '').trim();

/**
 * Модель по умолчанию. Для бесплатного тарифа оптимально gemini-2.5-flash:
 *  - до 10 RPM / 250 RPD
 *  - 1M-токеновое контекстное окно
 *  - structured output (responseJsonSchema)
 *  - быстрые ответы (~2-5 сек)
 */
export const GEMINI_MODEL: string =
  (import.meta.env.VITE_GEMINI_MODEL || 'gemini-2.5-flash').trim();

/** Сколько токенов максимум в одном ответе (структурированный JSON редко > 4k). */
// 8192: на farmer-scope (несколько полей) ответ в 4096 иногда ОБРЕЗАЛСЯ на
// середине JSON → «Gemini returned invalid JSON» → «AI не работает».
export const GEMINI_MAX_OUTPUT_TOKENS = 8192;

/** Низкая температура → детерминированные агрономические рекомендации. */
export const GEMINI_TEMPERATURE = 0.4;

export function isGeminiConfigured(): boolean {
  return GEMINI_API_KEY.length >= 20;
}
