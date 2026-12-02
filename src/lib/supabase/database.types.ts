import type { AnimalHealth, AnimalSize, AnimalSpecies, AnimalStatus } from "@/features/animals/types";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          name: string;
          profile_type: "adotante" | "doador_ong";
          phone: string | null;
          city: string | null;
          state: string | null;
          bio: string | null;
          created_at: string;
        };
        Insert: {
          id: string;
          name: string;
          profile_type: "adotante" | "doador_ong";
          phone?: string | null;
          city?: string | null;
          state?: string | null;
          bio?: string | null;
          created_at?: string;
        };
        Update: {
          name?: string;
          phone?: string | null;
          city?: string | null;
          state?: string | null;
          bio?: string | null;
        };
        Relationships: [];
      };
      animals: {
        Row: {
          id: string;
          owner_id: string;
          name: string;
          species: AnimalSpecies;
          breed: string | null;
          city: string | null;
          state: string | null;
          photo_paths: string[];
          age_months: number;
          size: AnimalSize;
          health_status: AnimalHealth;
          description: string;
          status: AnimalStatus;
          created_at: string;
          confirmation_due_at: string | null;
          confirmation_requested_at: string | null;
        };
        Insert: {
          id?: string;
          owner_id: string;
          name: string;
          species: AnimalSpecies;
          breed?: string | null;
          city?: string | null;
          state?: string | null;
          photo_paths?: string[];
          age_months: number;
          size: AnimalSize;
          health_status: AnimalHealth;
          description: string;
          status?: AnimalStatus;
          created_at?: string;
          confirmation_due_at?: string | null;
          confirmation_requested_at?: string | null;
        };
        Update: {
          name?: string;
          species?: AnimalSpecies;
          breed?: string | null;
          city?: string | null;
          state?: string | null;
          photo_paths?: string[];
          age_months?: number;
          size?: AnimalSize;
          health_status?: AnimalHealth;
          description?: string;
          status?: AnimalStatus;
          confirmation_due_at?: string | null;
          confirmation_requested_at?: string | null;
        };
        Relationships: [];
      };
      animal_push_tokens: {
        Row: {
          user_id: string;
          installation_id: string;
          expo_push_token: string;
          platform: "android" | "ios";
          updated_at: string;
        };
        Insert: {
          user_id: string;
          installation_id: string;
          expo_push_token: string;
          platform: "android" | "ios";
          updated_at?: string;
        };
        Update: {
          expo_push_token?: string;
          platform?: "android" | "ios";
          updated_at?: string;
        };
        Relationships: [];
      };
      animal_availability_notifications: {
        Row: {
          id: string;
          animal_id: string;
          owner_id: string;
          created_at: string;
          push_attempts: number;
          push_sent_at: string | null;
          push_error: string | null;
        };
        Insert: {
          id?: string;
          animal_id: string;
          owner_id: string;
          created_at?: string;
          push_attempts?: number;
          push_sent_at?: string | null;
          push_error?: string | null;
        };
        Update: {
          push_attempts?: number;
          push_sent_at?: string | null;
          push_error?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      get_animal_contacts: {
        Args: { p_animal_ids: string[] };
        Returns: {
          animal_id: string;
          donor_name: string;
          donor_phone: string | null;
          donor_city: string | null;
          donor_state: string | null;
          donor_bio: string | null;
        }[];
      };
      respond_to_animal_confirmation: {
        Args: { p_animal_id: string; p_is_available: boolean };
        Returns: Database["public"]["Tables"]["animals"]["Row"];
      };
      process_due_animal_confirmations: {
        Args: Record<PropertyKey, never>;
        Returns: {
          notification_id: string;
          animal_id: string;
          owner_id: string;
          animal_name: string;
          expo_push_token: string;
        }[];
      };
      record_animal_confirmation_push_result: {
        Args: { p_notification_id: string; p_sent: boolean; p_error?: string | null };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
