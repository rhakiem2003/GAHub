import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../infrastructure/supabase/client";
import { authLinkError, isNeutralAuthError } from "../features/auth/authErrors";
import { AuthContext } from "./AuthContext";

function authRedirectUrl() {
  return window.location.origin + window.location.pathname;
}

function clearAuthHash() {
  const url = new URL(window.location.href);
  if (!url.hash) return;
  url.hash = "";
  window.history.replaceState(window.history.state, "", url.pathname + url.search);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(supabase));
  const [error, setError] = useState<string | null>(null);
  const [isRecovery, setIsRecovery] = useState(false);
  const [recoveryLinkError, setRecoveryLinkError] = useState<string | null>(() => authLinkError(window.location.hash));

  useEffect(() => {
    if (!supabase) return;

    let isMounted = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!isMounted) return;
      if (event === "PASSWORD_RECOVERY") setIsRecovery(true);
      if (event === "SIGNED_OUT") setIsRecovery(false);
      setSession(nextSession);
      setError(null);
      setIsLoading(false);
    });

    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!isMounted) return;
      if (sessionError) setError(sessionError.message);
      setSession(data.session);
      setIsLoading(false);
    }).catch((cause: unknown) => {
      if (!isMounted) return;
      setError(cause instanceof Error ? cause.message : "Sesi tidak dapat diperiksa.");
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    if (signInError) throw signInError;
  }, []);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    const { error: signOutError } = await supabase.auth.signOut();
    if (signOutError) throw signOutError;
    setIsRecovery(false);
    setRecoveryLinkError(null);
    setSession(null);
  }, []);

  const sendMagicLink = useCallback(async (email: string) => {
    if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
    const { error: magicLinkError } = await supabase.auth.signInWithOtp({
      email: email.trim().toLowerCase(),
      options: {
        shouldCreateUser: false,
        emailRedirectTo: authRedirectUrl(),
      },
    });
    if (magicLinkError && !isNeutralAuthError(magicLinkError)) throw magicLinkError;
  }, []);

  const requestPasswordReset = useCallback(async (email: string) => {
    if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: authRedirectUrl(),
    });
    if (resetError && !isNeutralAuthError(resetError)) throw resetError;
  }, []);

  const updatePassword = useCallback(async (password: string) => {
    if (!supabase) throw new Error("Supabase belum dikonfigurasi.");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) throw updateError;
    setIsRecovery(false);
    setRecoveryLinkError(null);
    clearAuthHash();
  }, []);

  const dismissRecoveryLinkError = useCallback(() => {
    setRecoveryLinkError(null);
    clearAuthHash();
  }, []);

  const value = useMemo(() => ({
    session,
    isLoading,
    error,
    isRecovery,
    recoveryLinkError,
    signIn,
    signOut,
    sendMagicLink,
    requestPasswordReset,
    updatePassword,
    dismissRecoveryLinkError,
  }), [session, isLoading, error, isRecovery, recoveryLinkError, signIn, signOut, sendMagicLink, requestPasswordReset, updatePassword, dismissRecoveryLinkError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}