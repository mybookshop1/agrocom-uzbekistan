// =============================================================================
// useIrrigationQueue — хук для расчёта AI-очереди полива
// =============================================================================
// Логика:
//   1. При монтировании проверяет кэш (4ч TTL + fingerprint).
//   2. Если кэш валиден — отдаёт без сетевого вызова.
//   3. Если устарел — показывает stale с пометкой.
//   4. generate() форсирует новый запрос.
// =============================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  requestIrrigationQueue,
  calcIrrigationFingerprint,
  type IrrigationQueue,
} from '../services/geminiIrrigationQueue';
import { GeminiAgroError } from '../services/geminiAgronomist';
import {
  getCachedQueue, getStaleQueue, setCachedQueue, getQueueHistory,
  type CachedIrrigationQueue,
} from '../utils/irrigationQueueCache';
import { isGeminiConfigured } from '../config/gemini';
import { useLanguage } from '../i18n/LanguageContext';
import { useDerivedVersion } from './useDerivedVersion';
import type { Plot } from '../types';

interface UseIrrigationQueueOptions {
  scope: 'district' | 'farmer';
  scopeId: string;
  plots: Plot[];
}

export interface UseIrrigationQueueError {
  message: string;
  cause?: GeminiAgroError['cause'];
  retryAfterSec?: number;
  hint?: string;
}

export interface UseIrrigationQueueResult {
  queue: IrrigationQueue | null;
  isStale: boolean;
  loading: boolean;
  error: UseIrrigationQueueError | null;
  configured: boolean;
  cachedAt: number | null;
  generate: () => Promise<void>;
  history: CachedIrrigationQueue[];
  /** Прогресс пре-загрузки Sentinel Hub: { done, total } или null если не идёт. */
  satProgress: { done: number; total: number } | null;
}

export function useIrrigationQueue(opts: UseIrrigationQueueOptions): UseIrrigationQueueResult {
  const { language } = useLanguage();
  const { scope, scopeId, plots } = opts;
  // Реактивная подписка на изменения Sentinel Hub cache.
  // Без этого свежие NDMI не попадают в fingerprint → кэш очереди не инвалидируется.
  const derivedVersion = useDerivedVersion();

  const fingerprint = useMemo(
    () => calcIrrigationFingerprint(plots),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plots, derivedVersion],
  );
  const configured = isGeminiConfigured();

  const [queue, setQueue] = useState<IrrigationQueue | null>(null);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<UseIrrigationQueueError | null>(null);
  const [history, setHistory] = useState<CachedIrrigationQueue[]>([]);
  const [satProgress, setSatProgress] = useState<{ done: number; total: number } | null>(null);

  // При монтировании и при изменении scope/lang/fingerprint → читаем кэш
  useEffect(() => {
    if (!scopeId) return;
    const fresh = getCachedQueue(scopeId, language, fingerprint);
    if (fresh) {
      setQueue(fresh.queue);
      setCachedAt(fresh.cachedAt);
      setIsStale(false);
      setError(null);
    } else {
      const stale = getStaleQueue(scopeId, language);
      if (stale) {
        setQueue(stale.queue);
        setCachedAt(stale.cachedAt);
        setIsStale(true);
      } else {
        setQueue(null);
        setCachedAt(null);
        setIsStale(false);
      }
    }
    setHistory(getQueueHistory(scopeId, language));
  }, [scopeId, language, fingerprint]);

  const generate = useCallback(async () => {
    if (!configured) {
      setError({
        message: language === 'uz'
          ? 'Gemini API kaliti sozlanmagan'
          : 'API-ключ Gemini не настроен',
        cause: 'auth',
        hint: language === 'uz'
          ? 'aistudio.google.com/apikey saytidan bepul kalit oling va .env faylga qoʻshing'
          : 'Получите бесплатный ключ на aistudio.google.com/apikey и добавьте в .env',
      });
      return;
    }
    if (plots.length === 0) {
      setError({
        message: language === 'uz'
          ? 'Hisoblash uchun yer uchastkasi yoʻq'
          : 'Нет участков для расчёта',
      });
      return;
    }

    setLoading(true);
    setError(null);
    setSatProgress({ done: 0, total: plots.length });

    try {
      const result = await requestIrrigationQueue({
        plots, scope, scopeId, language,
        onSatelliteProgress: (done, total) => setSatProgress({ done, total }),
      });
      const entry: CachedIrrigationQueue = {
        scopeType: scope,
        scopeId,
        language,
        fingerprint,
        queue: result,
        cachedAt: Date.now(),
      };
      setCachedQueue(entry);
      setQueue(result);
      setCachedAt(entry.cachedAt);
      setIsStale(false);
      setHistory(getQueueHistory(scopeId, language));
    } catch (e: unknown) {
      setError(buildUserError(e, language));
    } finally {
      setLoading(false);
      setSatProgress(null);
    }
  }, [configured, plots, scope, scopeId, language, fingerprint]);

  return { queue, isStale, loading, error, configured, cachedAt, generate, history, satProgress };
}

// =============================================================================
// Error localisation
// =============================================================================

function buildUserError(e: unknown, lang: 'uz' | 'ru'): UseIrrigationQueueError {
  if (e instanceof GeminiAgroError) {
    const isUz = lang === 'uz';
    let message: string;
    let hint: string | undefined;

    switch (e.cause) {
      case 'billing':
        message = isUz
          ? 'Loyihada toʻlov mablagʻi qolmagan (Prepayment credits are depleted).'
          : 'На проекте закончились средства (Prepayment credits are depleted).';
        hint = isUz
          ? 'Google AI Studio da (aistudio.google.com) hisobni tekshiring.'
          : 'Проверьте биллинг в Google AI Studio (aistudio.google.com).';
        break;
      case 'rpd':
        message = isUz
          ? 'Kunlik bepul limit tugadi (kuniga 250 ta soʻrov).'
          : 'Дневной бесплатный лимит исчерпан (250 запросов/день).';
        hint = isUz
          ? 'Ertaga yarim tundan keyin urinib koʻring.'
          : 'Попробуйте завтра после полуночи по Pacific Time (~12:00 UZT).';
        break;
      case 'rpm':
        message = e.retryAfterSec
          ? (isUz ? `Daqiqada juda koʻp soʻrov. ${e.retryAfterSec} soniyadan keyin urinib koʻring.`
                  : `Слишком много запросов. Повторите через ${e.retryAfterSec} сек.`)
          : (isUz ? 'Daqiqada juda koʻp soʻrov (bepul rejada 10 RPM).'
                  : 'Слишком много запросов в минуту (10 RPM на бесплатном тарифе).');
        hint = isUz ? 'Bir necha soniya kuting.' : 'Подождите несколько секунд.';
        break;
      case 'tpm':
        message = isUz
          ? 'Token limiti oshirildi. 60 soniya kuting.'
          : 'Превышен лимит токенов. Подождите 60 сек.';
        break;
      case 'region':
        message = isUz ? 'Free Tier bu hududda mavjud emas.' : 'Free Tier недоступен в вашем регионе.';
        hint = isUz
          ? 'Google Cloud-da billing ulang (to\'lovsiz).'
          : 'Подключите биллинг в Google Cloud (бесплатно).';
        break;
      case 'auth':
        message = isUz ? 'API-kalit notoʻgʻri.' : 'Неверный API-ключ.';
        hint = isUz
          ? 'aistudio.google.com/apikey saytida kalitni qayta yarating.'
          : 'Регенерируйте ключ на aistudio.google.com/apikey.';
        break;
      default:
        message = isUz ? `Xato: ${e.message}` : `Ошибка: ${e.message}`;
    }

    return { message, cause: e.cause, retryAfterSec: e.retryAfterSec, hint };
  }

  const msg = e instanceof Error ? e.message : String(e);
  return { message: lang === 'uz' ? `Xato: ${msg}` : `Ошибка: ${msg}` };
}
