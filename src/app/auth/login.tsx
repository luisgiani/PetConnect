import { zodResolver } from "@hookform/resolvers/zod";
import { Link, router, Stack, useLocalSearchParams } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { AuthField } from "@/components/AuthField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { signInSchema, type SignInFormInput } from "@/features/auth/schemas/auth.schema";
import { useAuth } from "@/features/auth/AuthProvider";
import { getAuthErrorMessage } from "@/features/auth/auth-error";
import { colors } from "@/theme/colors";
import { BrandLockup } from "@/components/BrandLockup";

export default function LoginScreen() {
  const auth = useAuth();
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const [submitError, setSubmitError] = useState<string | null>(null);
  const { control, handleSubmit, formState: { errors, isSubmitting } } = useForm<SignInFormInput>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit(async (input) => {
    setSubmitError(null);
    try {
      await auth.signIn(input);
      if (returnTo === "/animals/new") {
        router.replace("/animals/new");
      } else if (returnTo === "/animals") {
        router.replace("/animals");
      } else if (returnTo?.startsWith("/animals/")) {
        const animalId = returnTo.slice("/animals/".length);
        router.replace(/^[A-Za-z0-9-]+$/.test(animalId)
          ? { pathname: "/animals/[id]", params: { id: animalId } }
          : "/animals");
      } else {
        router.replace("/animals");
      }
    } catch (error) {
      setSubmitError(getAuthErrorMessage(error, "Não foi possível entrar."));
    }
  });

  async function enterDemo() {
    setSubmitError(null);
    try {
      await auth.signInDemo();
      router.replace("/animals/manage");
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Não foi possível iniciar a demonstração local.");
    }
  }

  return (
    <>
      <Stack.Screen options={{ title: "Entrar" }} />
      <View style={styles.container}>
        <BrandLockup />
        <Text style={styles.title}>Bem-vindo de volta</Text>
        {auth.demoMode ? (
          <Text style={styles.notice}>
            MODO DEMONSTRAÇÃO LOCAL: dados fictícios em memória; não usa autenticação, cron ou push do Supabase.
          </Text>
        ) : !auth.available ? (
          <Text accessibilityRole="alert" style={styles.notice}>
            Para usar contas, defina EXPO_PUBLIC_DATA_SOURCE=supabase e configure as credenciais no .env.
          </Text>
        ) : null}
        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value } }) => (
            <AuthField autoComplete="email" keyboardType="email-address" label="E-mail" onBlur={onBlur} onChangeText={onChange} value={value} error={errors.email?.message} />
          )}
        />
        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value } }) => (
            <AuthField autoComplete="current-password" label="Senha" onBlur={onBlur} onChangeText={onChange} value={value} error={errors.password?.message} secureTextEntry />
          )}
        />
        {submitError ? <Text accessibilityRole="alert" style={styles.error}>{submitError}</Text> : null}
        {auth.error ? <Text accessibilityRole="alert" style={styles.error}>{auth.error}</Text> : null}
        {auth.notificationError ? <Text style={styles.notice}>{auth.notificationError}</Text> : null}
        <PrimaryButton title={isSubmitting ? "Entrando..." : "Entrar"} onPress={() => void onSubmit()} disabled={!auth.available || isSubmitting} />
        {auth.demoMode ? (
          <PrimaryButton title="DEMONSTRAÇÃO LOCAL: entrar como doador" variant="secondary" onPress={() => void enterDemo()} />
        ) : null}
        <Text style={styles.footer}>Ainda não tem uma conta?</Text>
        <Link href="/auth/signup" style={styles.link}>Criar conta</Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, gap: 18, justifyContent: "center", padding: 24, width: "100%", maxWidth: 560, alignSelf: "center" },
  title: { color: colors.navy, fontSize: 27, fontWeight: "900" },
  notice: { color: colors.warningText, backgroundColor: colors.warningSurface, borderRadius: 10, lineHeight: 21, padding: 12 },
  error: { color: colors.danger, lineHeight: 21 },
  footer: { color: colors.textSecondary, textAlign: "center" },
  link: { color: colors.violetDark, fontWeight: "700", textAlign: "center" },
});
