export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      competition_entries: {
        Row: {
          competition_id: string
          created_at: string
          id: string
          requested_by: string
          status: string
          team_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          competition_id: string
          created_at?: string
          id?: string
          requested_by: string
          status: string
          team_id: string
          updated_at?: string
        }
        Update: {
          competition_id?: string
          created_at?: string
          id?: string
          requested_by?: string
          status?: string
          team_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_entries_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competition_entries_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      competition_secrets: {
        Row: {
          access_code: string
          competition_id: string
        }
        ComputedFields: never
        Insert: {
          access_code: string
          competition_id: string
        }
        Update: {
          access_code?: string
          competition_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competition_secrets_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: true
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      competitions: {
        Row: {
          access: string
          allow_draws: boolean
          banner_url: string | null
          blackout_ranges: NonNullable<Json>
          booking_mode: string
          center_id: string | null
          created_at: string
          description: string
          double_round: boolean
          end_date: string | null
          flags: NonNullable<Json>
          gender: string
          id: string
          level: number
          level_tolerance: number
          max_teams: number
          min_teams: number
          name: string
          organizer_email: string
          organizer_id: string
          organizer_name: string
          organizer_phone: string
          points_draw: number
          points_loss: number
          points_win: number
          promote_count: number
          relegate_count: number
          requires_approval: boolean
          rules: string
          season: number
          sport: string
          start_date: string
          status: string
          type: string
          updated_at: string
          upper_competition_id: string | null
          zone: string
        }
        ComputedFields: never
        Insert: {
          access: string
          allow_draws?: boolean
          banner_url?: string | null
          blackout_ranges?: NonNullable<Json>
          booking_mode?: string
          center_id?: string | null
          created_at?: string
          description?: string
          double_round?: boolean
          end_date?: string | null
          flags?: NonNullable<Json>
          gender: string
          id?: string
          level: number
          level_tolerance?: number
          max_teams: number
          min_teams: number
          name: string
          organizer_email?: string
          organizer_id: string
          organizer_name: string
          organizer_phone?: string
          points_draw?: number
          points_loss?: number
          points_win?: number
          promote_count?: number
          relegate_count?: number
          requires_approval?: boolean
          rules?: string
          season?: number
          sport: string
          start_date: string
          status?: string
          type: string
          updated_at?: string
          upper_competition_id?: string | null
          zone: string
        }
        Update: {
          access?: string
          allow_draws?: boolean
          banner_url?: string | null
          blackout_ranges?: NonNullable<Json>
          booking_mode?: string
          center_id?: string | null
          created_at?: string
          description?: string
          double_round?: boolean
          end_date?: string | null
          flags?: NonNullable<Json>
          gender?: string
          id?: string
          level?: number
          level_tolerance?: number
          max_teams?: number
          min_teams?: number
          name?: string
          organizer_email?: string
          organizer_id?: string
          organizer_name?: string
          organizer_phone?: string
          points_draw?: number
          points_loss?: number
          points_win?: number
          promote_count?: number
          relegate_count?: number
          requires_approval?: boolean
          rules?: string
          season?: number
          sport?: string
          start_date?: string
          status?: string
          type?: string
          updated_at?: string
          upper_competition_id?: string | null
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitions_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "sport_centers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "competitions_upper_competition_id_fkey"
            columns: ["upper_competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
        ]
      }
      games: {
        Row: {
          away_team_id: string
          booking: Json | null
          competition_id: string
          created_at: string
          flags: NonNullable<Json>
          home_team_id: string
          id: string
          leg: number
          no_show: Json | null
          original_week_start: string
          postponed_by_team_id: string | null
          postponements: NonNullable<Json>
          result: Json | null
          round: number
          slot: number
          status: string
          updated_at: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          away_team_id: string
          booking?: Json | null
          competition_id: string
          created_at?: string
          flags?: NonNullable<Json>
          home_team_id: string
          id?: string
          leg?: number
          no_show?: Json | null
          original_week_start: string
          postponed_by_team_id?: string | null
          postponements?: NonNullable<Json>
          result?: Json | null
          round: number
          slot?: number
          status?: string
          updated_at?: string
          week_start: string
        }
        Update: {
          away_team_id?: string
          booking?: Json | null
          competition_id?: string
          created_at?: string
          flags?: NonNullable<Json>
          home_team_id?: string
          id?: string
          leg?: number
          no_show?: Json | null
          original_week_start?: string
          postponed_by_team_id?: string | null
          postponements?: NonNullable<Json>
          result?: Json | null
          round?: number
          slot?: number
          status?: string
          updated_at?: string
          week_start?: string
        }
        Relationships: [
          {
            foreignKeyName: "games_away_team_id_fkey"
            columns: ["away_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_competition_id_fkey"
            columns: ["competition_id"]
            isOneToOne: false
            referencedRelation: "competitions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_home_team_id_fkey"
            columns: ["home_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "games_postponed_by_team_id_fkey"
            columns: ["postponed_by_team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          link: string | null
          push: boolean
          read: boolean
          title: string
          type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body: string
          created_at?: string
          id?: string
          link?: string | null
          push?: boolean
          read?: boolean
          title: string
          type: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          link?: string | null
          push?: boolean
          read?: boolean
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_details: {
        Row: {
          birthdate: string | null
          city: string | null
          email: string
          gender: string | null
          language: string
          phone: string | null
          position: string | null
          profile_id: string
          push_enabled: boolean
          updated_at: string
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          birthdate?: string | null
          city?: string | null
          email?: string
          gender?: string | null
          language?: string
          phone?: string | null
          position?: string | null
          profile_id: string
          push_enabled?: boolean
          updated_at?: string
          zone?: string | null
        }
        Update: {
          birthdate?: string | null
          city?: string | null
          email?: string
          gender?: string | null
          language?: string
          phone?: string | null
          position?: string | null
          profile_id?: string
          push_enabled?: boolean
          updated_at?: string
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profile_details_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profile_sports: {
        Row: {
          level: number | null
          profile_id: string
          sport: string
        }
        ComputedFields: never
        Insert: {
          level?: number | null
          profile_id: string
          sport: string
        }
        Update: {
          level?: number | null
          profile_id?: string
          sport?: string
        }
        Relationships: [
          {
            foreignKeyName: "profile_sports_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          auth_user_id: string | null
          avatar_url: string | null
          created_at: string
          deleted_at: string | null
          id: string
          is_guest: boolean
          managed_by: string | null
          name: string
        }
        ComputedFields: never
        Insert: {
          auth_user_id?: string | null
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_guest?: boolean
          managed_by?: string | null
          name?: string
        }
        Update: {
          auth_user_id?: string | null
          avatar_url?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          is_guest?: boolean
          managed_by?: string | null
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_managed_by_fkey"
            columns: ["managed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      push_delivery_queue: {
        Row: {
          attempts: number
          available_at: string
          created_at: string
          device_id: string
          id: string
          last_error: string | null
          notification_id: string
          sent_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          available_at?: string
          created_at?: string
          device_id: string
          id?: string
          last_error?: string | null
          notification_id: string
          sent_at?: string | null
        }
        Update: {
          attempts?: number
          available_at?: string
          created_at?: string
          device_id?: string
          id?: string
          last_error?: string | null
          notification_id?: string
          sent_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "push_delivery_queue_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "push_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_delivery_queue_notification_id_fkey"
            columns: ["notification_id"]
            isOneToOne: false
            referencedRelation: "notifications"
            referencedColumns: ["id"]
          },
        ]
      }
      push_devices: {
        Row: {
          created_at: string
          enabled: boolean
          fcm_token: string
          id: string
          last_seen_at: string
          platform: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          fcm_token: string
          id?: string
          last_seen_at?: string
          platform?: string
          profile_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          fcm_token?: string
          id?: string
          last_seen_at?: string
          platform?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_devices_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      scheduled_tasks_lock: {
        Row: {
          id: boolean
          lease_until: string
        }
        ComputedFields: never
        Insert: {
          id?: boolean
          lease_until?: string
        }
        Update: {
          id?: boolean
          lease_until?: string
        }
        Relationships: []
      }
      sport_centers: {
        Row: {
          address: string
          city: string
          created_at: string
          created_by: string | null
          google_maps_url: string
          id: string
          name: string
          phone: string
          website: string
          zone: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          city: string
          created_at?: string
          created_by?: string | null
          google_maps_url?: string
          id?: string
          name: string
          phone?: string
          website?: string
          zone: string
        }
        Update: {
          address?: string
          city?: string
          created_at?: string
          created_by?: string | null
          google_maps_url?: string
          id?: string
          name?: string
          phone?: string
          website?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "sport_centers_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      team_availability: {
        Row: {
          afternoon_end: string | null
          afternoon_start: string | null
          day_key: string
          enabled: boolean
          morning_end: string | null
          morning_start: string | null
          team_id: string
        }
        ComputedFields: never
        Insert: {
          afternoon_end?: string | null
          afternoon_start?: string | null
          day_key: string
          enabled?: boolean
          morning_end?: string | null
          morning_start?: string | null
          team_id: string
        }
        Update: {
          afternoon_end?: string | null
          afternoon_start?: string | null
          day_key?: string
          enabled?: boolean
          morning_end?: string | null
          morning_start?: string | null
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_availability_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_members: {
        Row: {
          created_at: string
          player_id: string
          role: string
          status: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          player_id: string
          role?: string
          status: string
          team_id: string
        }
        Update: {
          created_at?: string
          player_id?: string
          role?: string
          status?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_members_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "team_members_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: false
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      team_secrets: {
        Row: {
          invite_code: string
          team_id: string
        }
        ComputedFields: never
        Insert: {
          invite_code: string
          team_id: string
        }
        Update: {
          invite_code?: string
          team_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "team_secrets_team_id_fkey"
            columns: ["team_id"]
            isOneToOne: true
            referencedRelation: "teams"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          active: boolean
          captain_id: string
          center_id: string
          created_at: string
          gender: string
          id: string
          image: string | null
          level: number
          name: string
          sport: string
          updated_at: string
          zone: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          captain_id: string
          center_id: string
          created_at?: string
          gender: string
          id?: string
          image?: string | null
          level: number
          name: string
          sport: string
          updated_at?: string
          zone?: string | null
        }
        Update: {
          active?: boolean
          captain_id?: string
          center_id?: string
          created_at?: string
          gender?: string
          id?: string
          image?: string | null
          level?: number
          name?: string
          sport?: string
          updated_at?: string
          zone?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teams_captain_id_fkey"
            columns: ["captain_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teams_center_id_fkey"
            columns: ["center_id"]
            isOneToOne: false
            referencedRelation: "sport_centers"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      claim_scheduled_tasks: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      register_push_device: { Args: { p_fcm_token: string; p_platform?: string }; Returns: string }
      unregister_push_device: { Args: { p_fcm_token: string }; Returns: undefined }
      create_competition: { Args: { p_competition: Json }; Returns: string }
      create_games: { Args: { p_games: Json }; Returns: Json }
      create_team: { Args: { p_team: Json }; Returns: string }
      expel_competition_entry: {
        Args: { p_entry_id: string }
        Returns: undefined
      }
      game_sets_valid: { Args: { p_sets: Json }; Returns: boolean }
      get_competition_by_code: { Args: { p_code: string }; Returns: Json }
      get_profile: { Args: { p_profile_id: string }; Returns: Json }
      get_profiles: {
        Args: { p_profile_ids: string[] }
        Returns: {
          profile: Json
        }[]
      }
      join_competition: {
        Args: { p_code?: string; p_competition_id: string; p_team_id: string }
        Returns: string
      }
      join_team_by_invite: { Args: { p_code: string }; Returns: string }
      prepare_account_deletion: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      preview_team_invite: { Args: { p_code: string }; Returns: Json }
      release_scheduled_tasks: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      request_team_join: { Args: { p_team_id: string }; Returns: undefined }
      resolve_competition_entry: {
        Args: { p_accept: boolean; p_entry_id: string }
        Returns: undefined
      }
      save_profile: { Args: { p_profile: Json }; Returns: Json }
      search_team_cards: { Args: { p_filter?: Json }; Returns: Json[] }
      start_next_season: {
        Args: { p_ladder_ids: string[]; p_plan: Json; p_start_date: string }
        Returns: Json
      }
      team_public_card: { Args: { p_team_id: string }; Returns: Json }
      update_competition: {
        Args: { p_competition_id: string; p_patch: Json }
        Returns: string
      }
      update_game: { Args: { p_game: Json }; Returns: string }
      update_game_unchecked: { Args: { p_game: Json }; Returns: string }
      update_team: {
        Args: { p_patch: Json; p_team_id: string }
        Returns: string
      }
      upsert_team_member: {
        Args: {
          p_created_at?: string
          p_player_id: string
          p_role: string
          p_status: string
          p_team_id: string
        }
        Returns: undefined
      }
      user_can_access_game: { Args: { p_game_id: string }; Returns: boolean }
      user_can_access_team: { Args: { p_team_id: string }; Returns: boolean }
      user_can_view_profile: {
        Args: { p_profile_id: string }
        Returns: boolean
      }
      user_is_active_team_member: {
        Args: { p_team_id: string }
        Returns: boolean
      }
      user_is_competition_member: {
        Args: { p_competition_id: string }
        Returns: boolean
      }
      user_is_competition_organizer: {
        Args: { p_competition_id: string }
        Returns: boolean
      }
      user_is_team_captain: { Args: { p_team_id: string }; Returns: boolean }
      withdraw_competition_entry: {
        Args: { p_competition_id: string; p_team_id: string }
        Returns: undefined
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
