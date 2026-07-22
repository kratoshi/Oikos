const ACCESS_TOKEN_KEY = "oikos.auth.accessToken";
const REFRESH_TOKEN_KEY = "oikos.auth.refreshToken";

export interface StoredTokens {
  access: string;
  refresh: string;
}

function storageAvailable() {
  return typeof window !== "undefined" && window.localStorage !== undefined;
}

export const tokenStorage = {
  getAccessToken() {
    return storageAvailable() ? window.localStorage.getItem(ACCESS_TOKEN_KEY) : null;
  },

  getRefreshToken() {
    return storageAvailable() ? window.localStorage.getItem(REFRESH_TOKEN_KEY) : null;
  },

  hasSession() {
    return Boolean(this.getAccessToken() || this.getRefreshToken());
  },

  setTokens(tokens: StoredTokens) {
    if (!storageAvailable()) return;
    window.localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access);
    window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh);
  },

  setAccessToken(accessToken: string) {
    if (!storageAvailable()) return;
    window.localStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  },

  clear() {
    if (!storageAvailable()) return;
    window.localStorage.removeItem(ACCESS_TOKEN_KEY);
    window.localStorage.removeItem(REFRESH_TOKEN_KEY);
  },
};
