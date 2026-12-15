// Database types for supabase-js. Regenerate from the development project after every
// migration (Supabase "generate TypeScript types"); keep this file in step with supabase/migrations.

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  __InternalSupabase: { PostgrestVersion: "13.0.5" };
  public: {
    Tables: {
      academic_years: {
        Row: { admin_return: string | null; created_at: string; first_day: string; id: string; is_current: boolean; last_day: string; name: string; school_days: number | null; staff_last: string | null; staff_return: string; t1_end: string | null; t1_start: string | null; t2_end: string | null; t2_start: string | null; updated_at: string; weekend_days: number[] };
        Insert: { admin_return?: string | null; created_at?: string; first_day: string; id?: string; is_current?: boolean; last_day: string; name: string; school_days?: number | null; staff_last?: string | null; staff_return: string; t1_end?: string | null; t1_start?: string | null; t2_end?: string | null; t2_start?: string | null; updated_at?: string; weekend_days?: number[] };
        Update: { admin_return?: string | null; created_at?: string; first_day?: string; id?: string; is_current?: boolean; last_day?: string; name?: string; school_days?: number | null; staff_last?: string | null; staff_return?: string; t1_end?: string | null; t1_start?: string | null; t2_end?: string | null; t2_start?: string | null; updated_at?: string; weekend_days?: number[] };
        Relationships: [];
      };
      alert_receipts: {
        Row: { acknowledged_at: string | null; alert_key: string; id: string; staff_id: string; viewed_at: string };
        Insert: { acknowledged_at?: string | null; alert_key: string; id?: string; staff_id: string; viewed_at?: string };
        Update: { acknowledged_at?: string | null; alert_key?: string; id?: string; staff_id?: string; viewed_at?: string };
        Relationships: [
          { foreignKeyName: "alert_receipts_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      audit_log: {
        Row: { action: string; actor_staff_id: string | null; after: Json | null; at: string; before: Json | null; entity: string; entity_id: string | null; id: number; reason: string | null };
        Insert: { action: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity: string; entity_id?: string | null; id?: never; reason?: string | null };
        Update: { action?: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity?: string; entity_id?: string | null; id?: never; reason?: string | null };
        Relationships: [
          { foreignKeyName: "audit_log_actor_staff_id_fkey"; columns: ["actor_staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      bell_events: {
        Row: { academic_year_id: string; code: string; name_ar: string; name_en: string; time_a: string | null; time_b: string | null };
        Insert: { academic_year_id: string; code: string; name_ar?: string; name_en: string; time_a?: string | null; time_b?: string | null };
        Update: { academic_year_id?: string; code?: string; name_ar?: string; name_en?: string; time_a?: string | null; time_b?: string | null };
        Relationships: [
          { foreignKeyName: "bell_events_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
        ];
      };
      buildings: {
        Row: { academic_year_id: string; cleaner_name: string | null; code: string; counsellor_name: string | null; grades: string; has_bus: boolean; name: string; schedule: string; supervisor_name: string | null };
        Insert: { academic_year_id: string; cleaner_name?: string | null; code: string; counsellor_name?: string | null; grades?: string; has_bus: boolean; name: string; schedule: string; supervisor_name?: string | null };
        Update: { academic_year_id?: string; cleaner_name?: string | null; code?: string; counsellor_name?: string | null; grades?: string; has_bus?: boolean; name?: string; schedule?: string; supervisor_name?: string | null };
        Relationships: [
          { foreignKeyName: "buildings_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
        ];
      };
      bus_routes: {
        Row: { academic_year_id: string; code: string; id: string; name_ar: string; name_en: string; notes: string | null };
        Insert: { academic_year_id: string; code: string; id?: string; name_ar: string; name_en: string; notes?: string | null };
        Update: { academic_year_id?: string; code?: string; id?: string; name_ar?: string; name_en?: string; notes?: string | null };
        Relationships: [
          { foreignKeyName: "bus_routes_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
        ];
      };
      calendar_entries: {
        Row: { academic_year_id: string; ends_on: string; id: string; kind: string; name_ar: string; name_en: string; no_school: boolean; starts_on: string };
        Insert: { academic_year_id: string; ends_on: string; id?: string; kind: string; name_ar?: string; name_en: string; no_school: boolean; starts_on: string };
        Update: { academic_year_id?: string; ends_on?: string; id?: string; kind?: string; name_ar?: string; name_en?: string; no_school?: boolean; starts_on?: string };
        Relationships: [
          { foreignKeyName: "calendar_entries_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
        ];
      };
      classes: {
        Row: { academic_year_id: string; building_code: string; class_teacher: string | null; code: string; grade: number; id: string; room: string | null; schedule: string; students: number | null };
        Insert: { academic_year_id: string; building_code: string; class_teacher?: string | null; code: string; grade: number; id?: string; room?: string | null; schedule: string; students?: number | null };
        Update: { academic_year_id?: string; building_code?: string; class_teacher?: string | null; code?: string; grade?: number; id?: string; room?: string | null; schedule?: string; students?: number | null };
        Relationships: [
          { foreignKeyName: "classes_academic_year_id_building_code_fkey"; columns: ["academic_year_id", "building_code"]; isOneToOne: false; referencedRelation: "buildings"; referencedColumns: ["academic_year_id", "code"] },
        ];
      };
      guardians: {
        Row: { id: string; name: string; phone: string };
        Insert: { id?: string; name: string; phone: string };
        Update: { id?: string; name?: string; phone?: string };
        Relationships: [];
      };
      import_batches: {
        Row: { applied_at: string | null; applied_by: string | null; created_at: string; created_by: string | null; file_name: string; file_sha256: string; has_errors: boolean; id: string; issues: Json; setup: Json | null; status: string; summary: Json | null; year_name: string | null };
        Insert: { applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; file_name: string; file_sha256: string; has_errors: boolean; id?: string; issues?: Json; setup?: Json | null; status?: string; summary?: Json | null; year_name?: string | null };
        Update: { applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; file_name?: string; file_sha256?: string; has_errors?: boolean; id?: string; issues?: Json; setup?: Json | null; status?: string; summary?: Json | null; year_name?: string | null };
        Relationships: [
          { foreignKeyName: "import_batches_applied_by_fkey"; columns: ["applied_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "import_batches_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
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
      routine_items: {
        Row: { academic_year_id: string; action_ar: string; action_en: string; applies_to: string; duration_minutes: number; event_code: string; offset_minutes: number; position: number; recorded_in: string };
        Insert: { academic_year_id: string; action_ar?: string; action_en: string; applies_to: string; duration_minutes: number; event_code: string; offset_minutes: number; position: number; recorded_in?: string };
        Update: { academic_year_id?: string; action_ar?: string; action_en?: string; applies_to?: string; duration_minutes?: number; event_code?: string; offset_minutes?: number; position?: number; recorded_in?: string };
        Relationships: [
          { foreignKeyName: "routine_items_academic_year_id_event_code_fkey"; columns: ["academic_year_id", "event_code"]; isOneToOne: false; referencedRelation: "bell_events"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "routine_items_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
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
      staff_absences: {
        Row: { academic_year_id: string; building_code: string; cover_assigned_at: string | null; cover_assignment_id: string | null; cover_staff_id: string | null; id: string; on_date: string; reason: string; recorded_at: string; recorded_by: string | null; staff_id: string };
        Insert: { academic_year_id: string; building_code: string; cover_assigned_at?: string | null; cover_assignment_id?: string | null; cover_staff_id?: string | null; id?: string; on_date: string; reason: string; recorded_at?: string; recorded_by?: string | null; staff_id: string };
        Update: { academic_year_id?: string; building_code?: string; cover_assigned_at?: string | null; cover_assignment_id?: string | null; cover_staff_id?: string | null; id?: string; on_date?: string; reason?: string; recorded_at?: string; recorded_by?: string | null; staff_id?: string };
        Relationships: [
          { foreignKeyName: "staff_absences_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "staff_absences_cover_staff_id_fkey"; columns: ["cover_staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      student_enrolments: {
        Row: { academic_year_id: string; bus: boolean; class_code: string; id: string; left_on: string | null; route_code: string | null; status: string; student_id: string; updated_at: string };
        Insert: { academic_year_id: string; bus?: boolean; class_code: string; id?: string; left_on?: string | null; route_code?: string | null; status?: string; student_id: string; updated_at?: string };
        Update: { academic_year_id?: string; bus?: boolean; class_code?: string; id?: string; left_on?: string | null; route_code?: string | null; status?: string; student_id?: string; updated_at?: string };
        Relationships: [
          { foreignKeyName: "student_enrolments_academic_year_id_class_code_fkey"; columns: ["academic_year_id", "class_code"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "student_enrolments_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "student_enrolments_academic_year_id_route_code_fkey"; columns: ["academic_year_id", "route_code"]; isOneToOne: false; referencedRelation: "bus_routes"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "student_enrolments_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
        ];
      };
      student_guardians: {
        Row: { guardian_id: string; may_collect: boolean; position: number; relation: string; student_id: string };
        Insert: { guardian_id: string; may_collect?: boolean; position: number; relation: string; student_id: string };
        Update: { guardian_id?: string; may_collect?: boolean; position?: number; relation?: string; student_id?: string };
        Relationships: [
          { foreignKeyName: "student_guardians_guardian_id_fkey"; columns: ["guardian_id"]; isOneToOne: false; referencedRelation: "guardians"; referencedColumns: ["id"] },
          { foreignKeyName: "student_guardians_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
        ];
      };
      student_import_batches: {
        Row: { academic_year_id: string; applied_at: string | null; applied_by: string | null; created_at: string; created_by: string | null; data: Json | null; file_name: string; file_sha256: string; has_errors: boolean; id: string; issues: Json; stamp: number | null; status: string; summary: Json | null };
        Insert: { academic_year_id: string; applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; data?: Json | null; file_name: string; file_sha256: string; has_errors: boolean; id?: string; issues?: Json; stamp?: number | null; status?: string; summary?: Json | null };
        Update: { academic_year_id?: string; applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; data?: Json | null; file_name?: string; file_sha256?: string; has_errors?: boolean; id?: string; issues?: Json; stamp?: number | null; status?: string; summary?: Json | null };
        Relationships: [
          { foreignKeyName: "student_import_batches_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "student_import_batches_applied_by_fkey"; columns: ["applied_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "student_import_batches_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      students: {
        Row: { created_at: string; created_by: string | null; id: string; name_ar: string; name_en: string; student_no: string; updated_at: string };
        Insert: { created_at?: string; created_by?: string | null; id?: string; name_ar: string; name_en: string; student_no?: string; updated_at?: string };
        Update: { created_at?: string; created_by?: string | null; id?: string; name_ar?: string; name_en?: string; student_no?: string; updated_at?: string };
        Relationships: [
          { foreignKeyName: "students_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      targets: {
        Row: { academic_year_id: string; code: string; name_ar: string; name_en: string; value_number: number | null; value_text: string };
        Insert: { academic_year_id: string; code: string; name_ar?: string; name_en: string; value_number?: number | null; value_text: string };
        Update: { academic_year_id?: string; code?: string; name_ar?: string; name_en?: string; value_number?: number | null; value_text?: string };
        Relationships: [
          { foreignKeyName: "targets_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
        ];
      };
      task_confirmations: {
        Row: { academic_year_id: string; building_code: string; confirmed_at: string; id: string; note: string | null; on_date: string; slot: string; staff_id: string | null; task_no: number };
        Insert: { academic_year_id: string; building_code: string; confirmed_at?: string; id?: string; note?: string | null; on_date: string; slot?: string; staff_id?: string | null; task_no: number };
        Update: { academic_year_id?: string; building_code?: string; confirmed_at?: string; id?: string; note?: string | null; on_date?: string; slot?: string; staff_id?: string | null; task_no?: number };
        Relationships: [
          { foreignKeyName: "task_confirmations_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
    };
    Views: { [_ in never]: never };
    Functions: {
      apply_year_import: { Args: { p_batch: string }; Returns: Json };
      make_year_current: { Args: { p_year: string }; Returns: undefined };
      confirm_task: { Args: { p_building: string; p_task: number; p_slot: string; p_note?: string }; Returns: string };
      record_absence: { Args: { p_staff: string; p_date: string; p_building: string; p_reason: string }; Returns: string };
      assign_cover: { Args: { p_absence: string; p_cover: string }; Returns: undefined };
      log_alert_views: { Args: { p_keys: string[] }; Returns: undefined };
      acknowledge_alert: { Args: { p_key: string }; Returns: undefined };
      apply_student_import: { Args: { p_batch: string }; Returns: Json };
      save_student: { Args: { p_student_no: string | null; p_data: Json }; Returns: string };
      classes_with_students: { Args: { p_year: string }; Returns: string[] };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
