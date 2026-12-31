import axios, { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { env } from '@/shared/config/env';
import { getStoreRef } from '@/shared/store';
import { showInfoModal } from '@/shared/store/slices/uiSlice';
import { logout, tokensRefreshed } from '@/shared/store/slices/authSlice';
import { isCacheable, responseCache } from '@/shared/offline/responseCache';
import { markStale } from '@/shared/offline/staleRead';
import { mockAdapter } from './mock';

const UPLOAD_TIMEOUT_MS = 180_000;

export const httpClient: AxiosInstance = axios.create({
  baseURL: `${env.apiUrl}${env.apiVersion}`,
  timeout: env.timeoutMs,
  headers: { 'Content-Type': 'application/json' },
  ...(env.useMocks ? { adapter: mockAdapter } : {}),
});

httpClient.interceptors.request.use((config) => {
  const state = getStoreRef()?.getState();
  const token = state?.auth.token;
  const lang = state?.lang.current === 'en' ? 'en-US' : 'es-ES';

  // Una foto original pesa varios megas: con mala señal no cabe en el plazo de una consulta.
  if (config.data instanceof FormData) config.timeout = Math.max(config.timeout ?? 0, UPLOAD_TIMEOUT_MS);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  config.headers['Accept-Language'] = lang;
  // Se fija al pedir: si la cuenta cambia en vuelo, la respuesta sigue siendo de quien la pidió.
  if (config.method === 'get' && isCacheable(config.url ?? '')) {
    (config as TrackedConfig)._owner = state?.auth.user?.id;
  }
  return config;
});

/** Rutas de sesión: un 401 aquí es "credenciales inválidas", no "sesión vencida". */
const SESSION_PATHS = ['/auth/login/', '/auth/refresh/'];

type TrackedConfig = InternalAxiosRequestConfig & { _retried?: boolean; _owner?: string };

/** `offline`: no se pudo preguntar. No es lo mismo que una sesión vencida. */
type RefreshOutcome = 'renewed' | 'rejected' | 'offline';

let refreshing: Promise<RefreshOutcome> | null = null;

/**
 * Cambia el refresh token por un par nuevo. Una sola petición a la vez: varias
 * llamadas que vencen juntas comparten el mismo intento (el servidor rota el par).
 */
function refreshSession(): Promise<RefreshOutcome> {
  if (refreshing) return refreshing;
  const store = getStoreRef();
  const refreshToken = store?.getState().auth.refreshToken;
  if (!store || !refreshToken) return Promise.resolve('rejected');
  refreshing = axios
    .post<{ token: string; refresh_token?: string }>(
      `${env.apiUrl}${env.apiVersion}/auth/refresh/`,
      { refresh_token: refreshToken },
      { timeout: env.timeoutMs },
    )
    .then((res): RefreshOutcome => {
      store.dispatch(
        tokensRefreshed({ token: res.data.token, refreshToken: res.data.refresh_token }),
      );
      return 'renewed';
    })
    .catch((error: AxiosError): RefreshOutcome => (error.response ? 'rejected' : 'offline'))
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

/** Sin respuesta del servidor se muestra lo último que se guardó de esa misma consulta. */
async function savedAnswer(
  error: AxiosError<unknown>,
  config: TrackedConfig | undefined,
): Promise<AxiosResponse | null> {
  if (error.response || axios.isCancel(error) || !config?._owner) return null;
  const saved = await responseCache.read(config._owner, config.url ?? '').catch(() => undefined);
  if (!saved) return null;
  markStale(saved.savedAt);
  return { data: saved.body, status: 200, statusText: 'saved', headers: {}, config };
}

httpClient.interceptors.response.use(
  (response) => {
    const { _owner: owner, url = '' } = response.config as TrackedConfig;
    // Sin espacio o sin IndexedDB se pierde solo el respaldo: la respuesta sigue su curso.
    if (owner) void responseCache.save(owner, url, response.data).catch(() => undefined);
    return response;
  },
  async (error: AxiosError<unknown>) => {
    const status = error.response?.status ?? 0;
    const store = getStoreRef();
    const config = error.config as TrackedConfig | undefined;
    const isSessionCall = SESSION_PATHS.some((p) => config?.url?.startsWith(p));

    if (status === 401 && isSessionCall) return Promise.reject(error);

    const saved = await savedAnswer(error, config);
    if (saved) return saved;

    if (status === 401 && store) {
      // El access token dura poco: antes de echar al usuario se intenta renovarlo una vez.
      if (!env.useMocks && config && !config._retried) {
        const outcome = await refreshSession();
        if (outcome === 'renewed') {
          config._retried = true;
          return httpClient.request(config);
        }
        // Se cayó la señal a mitad de la renovación: sin red no podría volver a entrar.
        if (outcome === 'offline') {
          const lost = new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
          return (await savedAnswer(lost, config)) ?? Promise.reject(lost);
        }
      }
      store.dispatch(logout());
      await responseCache.clear().catch(() => undefined);
      window.location.replace('/login');
      return Promise.reject(error);
    }

    if (status >= 500 && store) {
      store.dispatch(
        showInfoModal({
          type: 'error',
          code: status,
          description: 'errors.serverDetail',
        }),
      );
    }

    return Promise.reject(error);
  },
);
