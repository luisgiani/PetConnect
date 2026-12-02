import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

const installationIdKey = "petconnect:push-installation-id";

async function getInstallationId(): Promise<string> {
  const storedId = await AsyncStorage.getItem(installationIdKey);
  if (storedId) return storedId;

  const id = "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
  await AsyncStorage.setItem(installationIdKey, id);
  return id;
}

export async function registerAnimalPushToken(
  client: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  if (Platform.OS === "web") return;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("animal-availability", {
      name: "Disponibilidade dos animais",
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  }

  const existingPermission = await Notifications.getPermissionsAsync();
  const permission = existingPermission.granted
    ? existingPermission
    : await Notifications.requestPermissionsAsync();
  if (!permission.granted) return;

  const projectId = Constants.expoConfig?.extra?.eas?.projectId
    ?? process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (!projectId) {
    throw new Error("Configure o ID do projeto EAS para habilitar notificações push.");
  }

  const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
  const installationId = await getInstallationId();
  const { error } = await client.from("animal_push_tokens").upsert({
    user_id: userId,
    installation_id: installationId,
    expo_push_token: token,
    platform: Platform.OS === "ios" ? "ios" : "android",
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,installation_id" });
  if (error) throw error;
}

export async function unregisterAnimalPushToken(
  client: SupabaseClient<Database>,
  userId: string,
): Promise<void> {
  const installationId = await AsyncStorage.getItem(installationIdKey);
  if (!installationId) return;

  const { error } = await client
    .from("animal_push_tokens")
    .delete()
    .eq("user_id", userId)
    .eq("installation_id", installationId);
  if (error) throw error;
}
