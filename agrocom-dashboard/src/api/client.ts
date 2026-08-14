// === Ядро API-клиента ===
// Единая точка выхода в бэкенд. Access-токен хранится ТОLЬКO в памяти (не в
// localStorage — гигиена против XSS); долговременный креденшл — httpOnly refresh
// cookie (__Host-agrocom_rt), который браузер шлёт сам при credentials:'include'.
// На 401 — одноразовый single-flight refresh + повтор запроса.

export const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '/api/v1';

let accessToken: string | null = null;
export function setAccessToken(t: string | null): void { accessToken = t; }
export function getAccessToken(): string | null { return accessToken; }

export interface ProblemDetails {
  type?: string;
  title?: string;
  status: number;
  detail?: string;
  code?: string;
}

export class ApiError extends Error {
  problem: ProblemDetails;
  status: number;
  constructor(problem: ProblemDetails) {
    super(problem.detail || problem.title || `HTTP ${problem.status}`);
    this.name = 'ApiError';
    this.problem = problem;
    this.status = problem.status;
  }
}

export interface RefreshResult {
  access_token: string;
  expires_in: number;
  account: import('./authApi').Account;
}

interface FetchOpts {
  method?: string;
  body?: unknown;
  /** false → не слать Authorization (для /auth/login, /auth/refresh). */
  auth?: boolean;
  signal?: AbortSignal;
}

async function rawFetch(path: string, opts: FetchOpts): Promise<Response> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.auth !== false && accessToken) headers['Authorization'] = `Bearer ${accessToken}`;
  return fetch(`${API_BASE}${path}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    credentials: 'include',  // critically: отправляет __Host- refresh cookie
    signal: opts.signal,
  });
}

// single-flight: параллельные 401 не должны порождать пачку refresh-ов
let refreshing: Promise<RefreshResult | null> | null = null;

export function refreshSession(): Promise<RefreshResult | null> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    try {
      const res = await rawFetch('/auth/refresh', { method: 'POST', auth: false });
      if (!res.ok) return null;
      const data = (await res.json()) as RefreshResult;
      setAccessToken(data.access_token);
      return data;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/**
 * SPA-хостинг с history-fallback (Firebase Hosting, Netlify, Caddy try_files) отдаёт
 * index.html на ЛЮБОЙ неизвестный путь — включая /api/*, если бэкенд не на том же
 * домене. Тогда fetch формально успешен (200), но в теле HTML: JSON.parse падал
 * SyntaxError, а UI списывал это на «ошибку сети». Ловим явно и сообщаем, что
 * сломан деплой, а не сеть.
 */
function looksLikeHtml(res: Response, text: string): boolean {
  const ct = res.headers.get('content-type') ?? '';
  return ct.includes('text/html') || /^\s*<(?:!doctype|html)\b/i.test(text);
}

function misconfiguredError(): ApiError {
  return new ApiError({
    status: 502,
    code: 'api_base_misconfigured',
    title: 'API unreachable',
    detail:
      `Бэкенд не отвечает по адресу «${API_BASE}»: вернулся HTML вместо JSON — ` +
      `запрос попал на хостинг SPA, а не на API. Проверьте VITE_API_BASE_URL при ` +
      `сборке или проксирование /api на хостинге.`,
  });
}

function problemFrom(res: Response, text: string): ProblemDetails {
  if (looksLikeHtml(res, text)) return misconfiguredError().problem;
  try {
    const body = JSON.parse(text);
    return {
      status: res.status,
      title: body?.title,
      detail: body?.detail,
      type: body?.type,
      code: body?.code,
    };
  } catch {
    return { status: res.status, title: res.statusText };
  }
}

async function parseProblem(res: Response): Promise<ProblemDetails> {
  return problemFrom(res, await res.text().catch(() => ''));
}

/**
 * Аутентифицированный fetch, возвращающий сырой Response (для бинарных ответов,
 * напр. PNG со спутникового прокси). Добавляет Bearer + cookie, один refresh-ретрай на 401.
 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const build = (): RequestInit => ({
    ...init,
    headers: {
      ...((init.headers as Record<string, string>) || {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    credentials: 'include',
  });
  let res = await fetch(`${API_BASE}${path}`, build());
  if (res.status === 401 && !path.startsWith('/auth/')) {
    const r = await refreshSession();
    if (r) res = await fetch(`${API_BASE}${path}`, build());
    if (res.status === 401) window.dispatchEvent(new CustomEvent('auth:expired'));
  }
  return res;
}

export async function apiFetch<T>(path: string, opts: FetchOpts = {}): Promise<T> {
  let res = await rawFetch(path, opts);

  // авто-refresh на 401 (кроме самих auth-эндпоинтов)
  if (res.status === 401 && opts.auth !== false && !path.startsWith('/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed) {
      res = await rawFetch(path, opts);
    }
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('auth:expired'));
      throw new ApiError(await parseProblem(res));
    }
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text().catch(() => '');
  if (!res.ok) throw new ApiError(problemFrom(res, text));
  if (looksLikeHtml(res, text)) throw misconfiguredError();
  if (!text) return undefined as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new ApiError({
      status: 502,
      code: 'invalid_json',
      title: 'Invalid response',
      detail: 'Сервер вернул не-JSON ответ.',
    });
  }
}
