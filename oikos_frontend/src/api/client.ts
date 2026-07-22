import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

import { tokenStorage } from "../auth/tokenStorage";

const apiBaseUrl = import.meta.env.VITE_API_URL || "/api";

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 10_000,
});

export const tokenRefreshClient = axios.create({
  baseURL: apiBaseUrl,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: 10_000,
});

interface RetriableRequestConfig extends InternalAxiosRequestConfig {
  _oikosAuthRetry?: boolean;
}

type AuthenticationFailureHandler = () => void;

const authenticationFailureHandlers = new Set<AuthenticationFailureHandler>();
let refreshPromise: Promise<string> | null = null;

export function onAuthenticationFailure(handler: AuthenticationFailureHandler) {
  authenticationFailureHandlers.add(handler);
  return () => {
    authenticationFailureHandlers.delete(handler);
  };
}

function notifyAuthenticationFailure() {
  authenticationFailureHandlers.forEach((handler) => handler());
}

function isTokenEndpoint(url?: string) {
  return Boolean(url?.includes("/auth/login/") || url?.includes("/auth/refresh/"));
}

async function refreshAccessToken() {
  const refreshToken = tokenStorage.getRefreshToken();
  if (!refreshToken) {
    throw new Error("No refresh token is available.");
  }

  const response = await tokenRefreshClient.post<{ access: string }>("/auth/refresh/", {
    refresh: refreshToken,
  });
  tokenStorage.setAccessToken(response.data.access);
  return response.data.access;
}

function getRefreshPromise() {
  if (!refreshPromise) {
    refreshPromise = refreshAccessToken()
      .catch((error: unknown) => {
        tokenStorage.clear();
        notifyAuthenticationFailure();
        throw error;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

apiClient.interceptors.request.use((config) => {
  const accessToken = tokenStorage.getAccessToken();
  if (accessToken && !config.headers.has("Authorization")) {
    config.headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const request = error.config as RetriableRequestConfig | undefined;
    const isRefreshableAuthenticationFailure =
      error.response?.status === 401 &&
      request !== undefined &&
      !request._oikosAuthRetry &&
      !isTokenEndpoint(request.url);

    if (!isRefreshableAuthenticationFailure || !request) {
      return Promise.reject(error);
    }

    if (!tokenStorage.getRefreshToken()) {
      tokenStorage.clear();
      notifyAuthenticationFailure();
      return Promise.reject(error);
    }

    request._oikosAuthRetry = true;
    const accessToken = await getRefreshPromise();
    request.headers.set("Authorization", `Bearer ${accessToken}`);
    return apiClient(request);
  },
);
