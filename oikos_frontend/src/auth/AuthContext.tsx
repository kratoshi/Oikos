import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";

import {
  getCurrentUser,
  login as requestLogin,
  type CurrentUser,
  type LoginCredentials,
} from "../api/auth";
import { onAuthenticationFailure } from "../api/client";
import { tokenStorage } from "./tokenStorage";

type AuthenticationStatus = "loading" | "authenticated" | "unauthenticated";

export type LoginResult =
  | { ok: true; user: CurrentUser }
  | { ok: false; error: unknown };

interface AuthContextValue {
  user: CurrentUser | null;
  status: AuthenticationStatus;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<LoginResult>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: PropsWithChildren) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [status, setStatus] = useState<AuthenticationStatus>("loading");

  const endSession = useCallback(() => {
    tokenStorage.clear();
    queryClient.clear();
    setUser(null);
    setStatus("unauthenticated");
  }, [queryClient]);

  useEffect(() => onAuthenticationFailure(endSession), [endSession]);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      if (!tokenStorage.hasSession()) {
        if (active) setStatus("unauthenticated");
        return;
      }

      try {
        const currentUser = await getCurrentUser();
        if (!active) return;
        setUser(currentUser);
        setStatus("authenticated");
      } catch {
        if (active) endSession();
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, [endSession]);

  const login = useCallback(async (credentials: LoginCredentials) => {
    try {
      const tokens = await requestLogin(credentials);
      tokenStorage.setTokens(tokens);
      const currentUser = await getCurrentUser();
      setUser(currentUser);
      setStatus("authenticated");
      return { ok: true, user: currentUser } as const;
    } catch (error) {
      endSession();
      return { ok: false, error } as const;
    }
  }, [endSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === "authenticated",
      login,
      logout: endSession,
    }),
    [endSession, login, status, user],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
