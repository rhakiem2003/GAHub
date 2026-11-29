import { createContext } from "react";
import type { Session } from "@supabase/supabase-js";

export interface AuthContextValue {
  session: Session | null;
  isLoading: boolean;
  error: string | null;
  isRecovery: boolean;
  recoveryLinkError: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  sendMagicLink: (email: string) => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  updatePassword: (password: string) => Promise<void>;
  dismissRecoveryLinkError: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);