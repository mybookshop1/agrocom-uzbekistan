// =============================================================================
// useAgroSummary — хук для получения AI-сводки от Gemini
// =============================================================================
// Поддерживает два режима:
//   - { scope: 'plot', plot }                      → сводка по одному полю
//   - { scope: 'farmer', plots, farmerId }         → агрегат по фермеру
//
// Логика:
//   1. На монтировании читает кэш (24h TTL + fingerprint).
//   2. Если кэш валиден — отдаёт его без сетевого вызова.
//   3. Если устарел — отдаёт stale-сводку (если есть) с пометкой `isStale`.
//   4. Метод generate() форсирует новый запрос (даже если кэш свежий).
// =============================================================================

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  requestAgroSummary, calcDataFingerprint, GeminiAgroError, type AgroSummary,
} from '../services/geminiAgronomist';
import {
  getCachedSummary, getStaleSummary, setCachedSummary, getSummaryHistory,
  type CachedAgroSummary,
} from '../services/agroSummaryCache';
import { isGeminiConfigured } from '../config/gemini';
import { useLanguage } from '../i18n/LanguageContext';
import { useDerivedVersion } from './useDerivedVersion';
import type { Plot } from '../types';

interface UseAgroSummaryOptions {
  scope: 'plot' | 'farmer';
  /** ID для группировки в кэше: plotId или farmerId. */
  scopeId: string;
  plots: Plot[];
}

export interface UseAgroSummaryError {
  message: string;
  cause?: GeminiAgroError['cause'];
  retryAfterSec?: number;
  hint?: string;            // совет пользователю — что сделать
}

export interface UseAgroSummaryResult {
  summary: AgroSummary | null;
  isStale: boolean;          // true если показываем устаревший кэш
  loading: boolean;
  error: UseAgroSummaryError | null;
  configured: boolean;
  cachedAt: number | null;   // ms timestamp последней генерации
  generate: () => Promise<void>;
  history: CachedAgroSummary[];
  refreshHistory: () => void;
}

export function useAgroSummary(opts: UseAgroSummaryOptions): UseAgroSummaryResult {
  const { language } = useLanguage();
  const { scope, scopeId, plots } = opts;
  // Подписываемся на обновления Sentinel Hub cache.
  // resetDerivedSnapshot() увеличивает version → пересчитываем fingerprint.
  const derivedVersion = useDerivedVersion();
  
  const fingerprint = useMemo(
    () => calcDataFingerprint(plots),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [plots, derivedVersion],
  );
  const configured = isGeminiConfigured();
  
  const [summary, setSummary] = useState<AgroSummary | null>(null);
  const [cachedAt, setCachedAt] = useState<number | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<UseAgroSummaryError | null>(null);
  const [history, setHistory] = useState<CachedAgroSummary[]>([]);
  
  // Загрузка из кэша при изменении scope/lang/fingerprint
  useEffect(() => {
    if (!scopeId) return;
    
    const fresh = getCachedSummary(scopeId, language, fingerprint);
    if (fresh) {
      setSummary(fresh.summary);
      setCachedAt(fresh.cachedAt);
      setIsStale(false);
      setError(null);
    } else {
      const stale = getStaleSummary(scopeId, language);
      if (stale) {
        setSummary(stale.summary);
        setCachedAt(stale.cachedAt);
        setIsStale(true);
      } else {
        setSummary(null);
        setCachedAt(null);
        setIsStale(false);
      }
    }
    setHistory(getSummaryHistory(scopeId, language));
  }, [scopeId, language, fingerprint]);
  
  const refreshHistory = useCallback(() => {
    if (scopeId) setHistory(getSummaryHistory(scopeId, language));
  }, [scopeId, language]);
  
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
        message: language === 'uz' ? 'Tahlil uchun yer yoʻq' : 'Нет участков для анализа',
      });
      return;
    }
    
    setLoading(true);
    setError(null);
    
    try {
      const result = await requestAgroSummary({ plots, scope, language });
      const cached: CachedAgroSummary = {
        scope, scopeId, language,
        fingerprint,
        summary: result,
        cachedAt: Date.now(),
      };
      setCachedSummary(cached);
      setSummary(result);
      setCachedAt(cached.cachedAt);
      setIsStale(false);
      refreshHistory();
    } catch (e: unknown) {
      setError(buildUserError(e, language));
    } finally {
      setLoading(false);
    }
  }, [configured, plots, scope, scopeId, language, fingerprint, refreshHistory]);
  
  return {
    summary, isStale, loading, error, configured,
    cachedAt, generate, history, refreshHistory,
  };
}

// =============================================================================
// Перевод GeminiAgroError в человекопонятное сообщение
// =============================================================================

function buildUserError(e: unknown, language: 'uz' | 'ru'): UseAgroSummaryError {
  if (e instanceof GeminiAgroError) {
    const messages = USER_MESSAGES[language];
    let message: string;
    let hint: string | undefined;
    
    switch (e.cause) {
      case 'billing':
        message = language === 'uz'
          ? 'Sizning loyihangizda to\'lov uchun mablag\' qolmagan (Prepayment credits are depleted).'
          : 'На вашем проекте закончились средства (Prepayment credits are depleted).';
        hint = language === 'uz'
          ? 'Iltimos, Google AI Studio da (aistudio.google.com) hisobingizni tekshiring.'
          : 'Пожалуйста, проверьте биллинг в Google AI Studio (aistudio.google.com).';
        break;
      case 'rpd':
        message = messages.rpd;
        hint = messages.rpdHint;
        break;
      case 'rpm':
        message = e.retryAfterSec
          ? messages.rpmWithRetry(e.retryAfterSec)
          : messages.rpm;
        hint = messages.rpmHint;
        break;
      case 'tpm':
        message = messages.tpm;
        hint = messages.tpmHint;
        break;
      case 'region':
        message = messages.region;
        hint = messages.regionHint;
        break;
      case 'auth':
        message = messages.auth;
        hint = messages.authHint;
        break;
      case 'server':
        message = messages.server;
        hint = messages.serverHint;
        break;
      default:
        message = `${messages.generic}: ${e.message}`;
    }
    
    return { message, cause: e.cause, retryAfterSec: e.retryAfterSec, hint };
  }
  
  const msg = e instanceof Error ? e.message : String(e);
  return {
    message: language === 'uz' ? `Xato: ${msg}` : `Ошибка: ${msg}`,
  };
}

const USER_MESSAGES = {
  ru: {
    rpd: 'Дневной лимит бесплатного тарифа исчерпан (250 запросов/день).',
    rpdHint: 'Попробуйте завтра после полуночи (Pacific Time, ~12:00 UZT) или подключите биллинг в Google Cloud.',
    rpm: 'Слишком много запросов в минуту (10 RPM на бесплатном тарифе).',
    rpmWithRetry: (sec: number) => `Слишком много запросов в минуту. Попробуйте через ${sec} сек.`,
    rpmHint: 'Подождите несколько секунд и нажмите «Обновить» снова.',
    tpm: 'Превышен лимит токенов в минуту (250k TPM на бесплатном тарифе).',
    tpmHint: 'Слишком много данных для анализа. Подождите 60 сек и попробуйте снова — payload автоматически уменьшится.',
    region: 'Free Tier недоступен в вашем регионе.',
    regionHint: 'Подключите биллинг в Google Cloud Console (без минимального платежа). Не списывается пока используете бесплатные лимиты.',
    auth: 'Неверный API-ключ или нет прав доступа.',
    authHint: 'Регенерируйте ключ на aistudio.google.com/apikey и обновите .env.',
    server: 'Серверная ошибка Google.',
    serverHint: 'Проверьте статус: aistudio.google.com/status. Попробуйте через несколько минут.',
    generic: 'Ошибка AI',
  },
  uz: {
    rpd: 'Bepul rejaning kunlik limiti tugadi (kuniga 250 ta soʻrov).',
    rpdHint: 'Ertaga yarim tundan keyin (Pacific Time, ~12:00 UZT) qayta urinib koʻring yoki Google Cloud-da billing ulang.',
    rpm: 'Bir daqiqada juda koʻp soʻrov (bepul rejada 10 RPM).',
    rpmWithRetry: (sec: number) => `Daqiqada juda koʻp soʻrov. ${sec} soniyadan keyin urinib koʻring.`,
    rpmHint: 'Bir necha soniya kuting va «Yangilash»ni bosing.',
    tpm: 'Daqiqalik token limiti oshirildi (bepul rejada 250k TPM).',
    tpmHint: 'Tahlil uchun maʼlumot juda koʻp. 60 soniya kuting va qayta urinib koʻring — payload avtomatik kichikrok boʻladi.',
    region: 'Free Tier sizning hududingizda mavjud emas.',
    regionHint: 'Google Cloud Console-da billing ulang (eng kam toʻlov yoʻq). Bepul limitda yechilmaydi.',
    auth: 'API-kalit notoʻgʻri yoki kirish huquqi yoʻq.',
    authHint: 'aistudio.google.com/apikey saytida kalitni qayta yarating va .env-ni yangilang.',
    server: 'Google server xatosi.',
    serverHint: 'Statusni tekshiring: aistudio.google.com/status. Bir necha daqiqadan keyin urinib koʻring.',
    generic: 'AI xatosi',
  },
};
