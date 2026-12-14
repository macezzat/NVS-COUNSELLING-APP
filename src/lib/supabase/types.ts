// Database types for supabase-js. Regenerate from the development project after every
// migration (Supabase "generate TypeScript types"); keep this file in step with supabase/migrations.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13.0.5" };
  public: {
    Tables: {
      academic_years: {
        Row: { created_at: string; first_day: string; id: string; is_current: boolean; last_day: string; name: string; staff_return: string };
        Insert: { created_at?: string; first_day: string; id?: string; is_current?: boolean; last_day: string; name: string; staff_return: string };
        Update: { created_at?: string; first_day?: string; id?: string; is_current?: boolean; last_day?: string; name?: string; staff_return?: string };
        Relationships: [];
      };
      audit_log: {
        Row: { action: string; actor_staff_id: string | null; after: Json | null; at: string; before: Json | null; entity: string; entity_id: string | null; id: number; reason: string | null };
        Insert: { action: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity: string; entity_id?: string | null; id?: never; reason?: string | null };
        Update: { action?: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity?: string; entity_id?: string | null; id?: never; reason?: string | null };
        Relationships: [
          { foreignKeyName: "audit_log_actor_staff_id_fkey"; columns: ["actor_staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      role_actions: {
        Row: { action: string; role_code: string };
        Insert: { action: string; role_code: string };
        Update: { action?: string; role_code?: string };
        Relationships: [
          { foreignKeyName: "role_actions_role_code_fkey"; columns: ["role_code"]; isOneToOne: false; referencedRelation: "roles"; referencedColumns: ["code"] },
        ];
      };
      role_assignments: {
        Row: { academic_year_id: string; building_code: string | null; created_at: string; ends_on: string | null; id: string; role_code: string; staff_id: string; starts_on: string };
        Insert: { academic_year_id: string; building_code?: string | null; created_at?: string; ends_on?: string | null; id?: string; role_code: string; staff_id: string; starts_on: string };
        Update: { academic_year_id?: string; building_code?: string | null; created_at?: string; ends_on?: string | null; id?: string; role_code?: string; staff_id?: string; starts_on?: string };
        Relationships: [
          { foreignKeyName: "role_assignments_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "role_assignments_role_code_fkey"; columns: ["role_code"]; isOneToOne: false; referencedRelation: "roles"; referencedColumns: ["code"] },
          { foreignKeyName: "role_assignments_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      roles: {
        Row: { code: string; name_ar: string; name_en: string };
        Insert: { code: string; name_ar: string; name_en: string };
        Update: { code?: string; name_ar?: string; name_en?: string };
        Relationships: [];
      };
      staff: {
        Row: { active: boolean; auth_user_id: string | null; created_at: string; email: string; id: string; name_ar: string; name_en: string; updated_at: string };
        Insert: { active?: boolean; auth_user_id?: string | null; created_at?: string; email: string; id?: string; name_ar?: string; name_en: string; updated_at?: string };
        Update: { active?: boolean; auth_user_id?: string | null; created_at?: string; email?: string; id?: string; name_ar?: string; name_en?: string; updated_at?: string };
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Functions: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
