import axios, { AxiosError, InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "../store/auth";
import { Usuario } from "../types";

const raw = import.meta.env.VITE_API_URL != null ? String(import.meta.env.VITE_API_URL).trim() : "";
const baseURL = raw === "" || raw === "/api" ? "/api" : raw;

export const api = axios.create({ baseURL });

type Session = { token: string; refreshToken: string; user: Usuario };

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  const clinicId = useAuthStore.getState().user?.clinicId;
  if (token && config.headers) config.headers.Authorization = `Bearer ${token}`;
  if (clinicId && config.headers) config.headers["x-clinic-id"] = clinicId;
  return config;
});

/** Uma renovação por vez: pedidos que falham juntos esperam a mesma promessa. */
let refreshing: Promise<string | null> | null = null;

function refreshSession(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return Promise.resolve(null);
  refreshing ??= axios
    // Mantém a clínica escolhida no seletor (sem isso a sessão voltaria para a padrão).
    .post<Session>(`${baseURL}/auth/refresh`, {
      refreshToken,
      clinicId: useAuthStore.getState().user?.clinicId || undefined,
    })
    .then(({ data }) => {
      useAuthStore.getState().setCredentials(data);
      return data.token;
    })
    .catch(() => null)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

function goToLogin() {
  useAuthStore.getState().logout();
  const path = window.location.pathname;
  if (path !== "/login") window.location.replace("/login");
}

/** Encerra a sessão no servidor (invalida o refresh token) e no navegador. */
export async function signOut() {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (refreshToken) {
    await axios.post(`${baseURL}/auth/logout`, { refreshToken }).catch(() => undefined);
  }
  useAuthStore.getState().logout();
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message?: string | string[] }>) => {
    const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined;
    const url = String(config?.url ?? "");
    const isAuth = /\/auth\/(login|register|refresh|forgot|reset|verify|resend)/.test(url);

    // Token de acesso vencido: renova e repete o pedido uma vez.
    if (error.response?.status === 401 && !isAuth && config && !config._retried) {
      config._retried = true;
      const token = await refreshSession();
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
        return api.request(config);
      }
      goToLogin();
    }

    // Teste vencido / assinatura em atraso: leva para a tela certa.
    const data = error.response?.data as { code?: string } | undefined;
    if (error.response?.status === 402 && data?.code === "BILLING_REQUIRED") {
      const user = useAuthStore.getState().user;
      const target = user?.roles?.includes("CLINIC_ADMIN") ? "/assinatura" : "/acesso-pausado";
      if (user?.billing) useAuthStore.getState().setUser({ ...user, billing: { ...user.billing, blocked: true } });
      if (window.location.pathname !== target) window.location.assign(target);
    }

    const message = error.response?.data?.message ?? error.message ?? "Erro inesperado";
    error.message = Array.isArray(message) ? message.join(" ") : message;
    return Promise.reject(error);
  },
);
