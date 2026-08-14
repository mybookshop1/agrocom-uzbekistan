// =============================================================
// timeFormat.ts — ЕДИНОЕ форматирование времени показаний.
//
// Сервер (Германия) хранит и отдаёт время в UTC с явной зоной
// («…+00:00»). ЛЮБОЙ показ пользователю — только через new Date()
// + toLocale*() : браузер сам переводит в местный пояс (Ташкент,
// UTC+5). Строковая нарезка ISO (`ts.slice(...)`) ЗАПРЕЩЕНА — она
// показывает «немецкое» время и всё съезжает на −5 часов.
// =============================================================

const num2: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit' };

/** «09.07.2026, 13:04» — карточки станций, last_seen, баннеры. */
export function fmtDateTimeLocal(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', { ...num2, year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/** «09.07 13:04» — подписи оси X на графиках истории. */
export function fmtChartLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('ru-RU', { ...num2, hour: '2-digit', minute: '2-digit' });
}

/** «13:04:26» — живой режим (часы:минуты:секунды). */
export function fmtClock(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** «2026-07-09 13:04» в МЕСТНОМ поясе (sv-SE = сортируемый ISO-вид) — для
 *  пейлоадов Gemini: иначе ИИ получает UTC-время без пометки и рассуждает
 *  о «ночных/дневных» событиях со сдвигом −5 ч от Ташкента. */
export function fmtIsoLocalMinutes(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('sv-SE', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
}
