import AsyncStorage from "@react-native-async-storage/async-storage";
import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AuthRepository } from "@/features/auth/repositories/auth.repository";
import { ProfileRepository } from "@/features/auth/repositories/profile.repository";
import type { ProfileUpdateInput, SignInInput, SignUpInput, UserProfile } from "@/features/auth/types";
import { createSupabaseClient } from "@/lib/supabase/client";
import type { Database } from "@/lib/supabase/database.types";
import { registerAnimalPushToken, unregisterAnimalPushToken } from "@/features/animals/push-registration";

type AuthContextValue = {
  available: boolean;
  demoMode: boolean;
  isAuthenticated: boolean;
  loading: boolean;
  profileLoading: boolean;
  session: Session | null;
  profile: UserProfile | null;
  error: string | null;
  notificationError: string | null;
  signInDemo(): Promise<void>;
  signIn(input: SignInInput): Promise<void>;
  signUp(input: SignUpInput): Promise<boolean>;
  signOut(): Promise<void>;
  exchangeCodeForSession(code: string): Promise<void>;
  verifyEmailToken(tokenHash: string, type: "signup" | "email"): Promise<void>;
  updateProfile(input: ProfileUpdateInput): Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);
const dataSource = process.env.EXPO_PUBLIC_DATA_SOURCE;
// DEMONSTRAÇÃO LOCAL: esta sessão fictícia não participa da autenticação Supabase.
const demoSessionKey = "petconnect:local-demo-session";
const demoProfile: UserProfile = {
  id: "demo-doador",
  name: "Doador de demonstração",
  profileType: "doador_ong",
  phone: null,
  city: "São Paulo",
  state: "SP",
  bio: "Perfil fictício para demonstração local.",
  createdAt: new Date(0).toISOString(),
};

function getConfiguredClient(): { client: SupabaseClient<Database> | null; error: string | null } {
  if (dataSource !== "supabase") return { client: null, error: null };

  try {
    return { client: createSupabaseClient(), error: null };
  } catch (error) {
    return {
      client: null,
      error: error instanceof Error ? error.message : "Não foi possível configurar a autenticação.",
    };
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [clientState] = useState(getConfiguredClient);
  const authRepository = useMemo(
    () => clientState.client ? new AuthRepository(clientState.client) : null,
    [clientState.client],
  );
  const profileRepository = useMemo(
    () => clientState.client ? new ProfileRepository(clientState.client) : null,
    [clientState.client],
  );
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [demoSignedIn, setDemoSignedIn] = useState(false);
  const [loading, setLoading] = useState(Boolean(clientState.client) || dataSource === "demo");
  const [profileLoading, setProfileLoading] = useState(false);
  const [error, setError] = useState(clientState.error);
  const [notificationError, setNotificationError] = useState<string | null>(null);
  const profileRequestId = useRef(0);
  const sessionUserId = useRef<string | null>(null);

  useEffect(() => {
    const client = clientState.client;
    if (!client) return;

    function applySession(nextSession: Session | null) {
      const nextUserId = nextSession?.user.id ?? null;
      if (sessionUserId.current !== nextUserId) {
        sessionUserId.current = nextUserId;
        setProfile(null);
      }
      setSession(nextSession);
      setError(null);
      setLoading(false);
    }

    const { data: authListener } = client.auth.onAuthStateChange((_event, nextSession) => {
      applySession(nextSession);
    });

    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) {
        setError(sessionError.message);
        setLoading(false);
        return;
      }
      applySession(data.session);
    }).catch((sessionError: unknown) => {
      setError(sessionError instanceof Error ? sessionError.message : "Não foi possível restaurar a sessão.");
      setLoading(false);
    });

    return () => authListener.subscription.unsubscribe();
  }, [clientState.client]);

  useEffect(() => {
    if (dataSource !== "demo") return;
    let active = true;
    void AsyncStorage.getItem(demoSessionKey).then((value) => {
      if (active) setDemoSignedIn(value === "signed-in");
    }).catch((storageError: unknown) => {
      if (active) setError(storageError instanceof Error ? storageError.message : "Não foi possível restaurar a demonstração.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const requestId = ++profileRequestId.current;
    const userId = session?.user.id;
    if (!profileRepository || !userId) {
      setProfile(null);
      setProfileLoading(false);
      return;
    }

    setProfile(null);
    setProfileLoading(true);
    void profileRepository.getById(userId).then((nextProfile) => {
      if (requestId !== profileRequestId.current) return;
      setProfile(nextProfile);
      setProfileLoading(false);
      if (!nextProfile) {
        setError("O perfil não foi criado. Verifique se a migration de perfis foi aplicada.");
      }
    }).catch((profileError: unknown) => {
      if (requestId !== profileRequestId.current) return;
      setError(profileError instanceof Error ? profileError.message : "Não foi possível carregar o perfil.");
      setProfileLoading(false);
    });
  }, [profileRepository, session?.user.id]);

  useEffect(() => {
    if (!clientState.client || !session?.user.id || profile?.profileType !== "doador_ong") return;
    let active = true;
    void registerAnimalPushToken(clientState.client, session.user.id).then(() => {
      if (active) setNotificationError(null);
    }).catch((pushError: unknown) => {
      if (!active) return;
      setNotificationError(pushError instanceof Error ? pushError.message : "Não foi possível registrar notificações push.");
    });
    return () => { active = false; };
  }, [clientState.client, profile?.profileType, session?.user.id]);

  const isAuthenticated = Boolean(session || demoSignedIn);
  const currentProfile = demoSignedIn ? demoProfile : profile;

  const value = useMemo<AuthContextValue>(() => ({
    available: Boolean(authRepository),
    demoMode: dataSource === "demo",
    isAuthenticated,
    loading,
    profileLoading,
    session,
    profile: currentProfile,
    error,
    notificationError,
    async signInDemo() {
      if (dataSource !== "demo") throw new Error("A demonstração local só está disponível no modo demo.");
      await AsyncStorage.setItem(demoSessionKey, "signed-in");
      setDemoSignedIn(true);
    },
    async signIn(input) {
      if (!authRepository) throw new Error("Configure o modo Supabase para entrar em uma conta.");
      setError(null);
      await authRepository.signIn(input);
    },
    async signUp(input) {
      if (!authRepository) throw new Error("Configure o modo Supabase para criar uma conta.");
      setError(null);
      const result = await authRepository.signUp(input);
      return result.session === null;
    },
    async signOut() {
      if (demoSignedIn) {
        await AsyncStorage.removeItem(demoSessionKey);
        setDemoSignedIn(false);
        return;
      }
      if (!authRepository) throw new Error("A autenticação Supabase não está configurada.");
      setError(null);
      let pushCleanupError: string | null = null;
      if (session?.user.id && clientState.client) {
        try {
          await unregisterAnimalPushToken(clientState.client, session.user.id);
        } catch (cleanupError) {
          pushCleanupError = cleanupError instanceof Error
            ? cleanupError.message
            : "Não foi possível remover o token push deste dispositivo.";
          console.error("Could not unregister the animal push token before sign-out:", cleanupError);
        }
      }
      await authRepository.signOut();
      if (pushCleanupError) setNotificationError(pushCleanupError);
    },
    async exchangeCodeForSession(code) {
      if (!authRepository) throw new Error("A autenticação Supabase não está configurada.");
      await authRepository.exchangeCodeForSession(code);
    },
    async verifyEmailToken(tokenHash, type) {
      if (!authRepository) throw new Error("A autenticação Supabase não está configurada.");
      await authRepository.verifyEmailToken(tokenHash, type);
    },
    async updateProfile(input) {
      if (!profileRepository || !session) throw new Error("Entre na sua conta para editar o perfil.");
      setError(null);
      const updatedProfile = await profileRepository.update(session.user.id, input);
      setProfile(updatedProfile);
    },
  }), [
    authRepository,
    clientState.client,
    currentProfile,
    demoSignedIn,
    error,
    isAuthenticated,
    loading,
    notificationError,
    profileLoading,
    profileRepository,
    session,
  ]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth deve ser usado dentro de AuthProvider.");
  return context;
}

