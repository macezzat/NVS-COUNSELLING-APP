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
      absence_documents: {
        Row: { academic_year_id: string; content_type: string; covers_from: string; covers_to: string; doc_type: string; file_name: string; id: string; storage_path: string; student_id: string; uploaded_at: string; uploaded_by: string | null };
        Insert: { academic_year_id: string; content_type: string; covers_from: string; covers_to: string; doc_type: string; file_name: string; id?: string; storage_path: string; student_id: string; uploaded_at?: string; uploaded_by?: string | null };
        Update: { academic_year_id?: string; content_type?: string; covers_from?: string; covers_to?: string; doc_type?: string; file_name?: string; id?: string; storage_path?: string; student_id?: string; uploaded_at?: string; uploaded_by?: string | null };
        Relationships: [
          { foreignKeyName: "absence_documents_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "absence_documents_uploaded_by_fkey"; columns: ["uploaded_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      attendance_entries: {
        Row: { status_at: string; change_reason: string | null; document_id: string | null; excuse_reason: string | null; id: string; late_arrival_id: string | null; register_id: string; status: string; student_id: string; updated_at: string; updated_by: string | null };
        Insert: { status_at?: string; change_reason?: string | null; document_id?: string | null; excuse_reason?: string | null; id?: string; late_arrival_id?: string | null; register_id: string; status: string; student_id: string; updated_at?: string; updated_by?: string | null };
        Update: { status_at?: string; change_reason?: string | null; document_id?: string | null; excuse_reason?: string | null; id?: string; late_arrival_id?: string | null; register_id?: string; status?: string; student_id?: string; updated_at?: string; updated_by?: string | null };
        Relationships: [
          { foreignKeyName: "attendance_entries_register_id_fkey"; columns: ["register_id"]; isOneToOne: false; referencedRelation: "attendance_registers"; referencedColumns: ["id"] },
          { foreignKeyName: "attendance_entries_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "attendance_entries_document_id_fkey"; columns: ["document_id"]; isOneToOne: false; referencedRelation: "absence_documents"; referencedColumns: ["id"] },
          { foreignKeyName: "attendance_entries_late_arrival_id_fkey"; columns: ["late_arrival_id"]; isOneToOne: false; referencedRelation: "late_arrivals"; referencedColumns: ["id"] },
          { foreignKeyName: "attendance_entries_updated_by_fkey"; columns: ["updated_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      attendance_registers: {
        Row: { academic_year_id: string; class_code: string; completed_at: string | null; completed_by: string | null; created_at: string; id: string; on_date: string };
        Insert: { academic_year_id: string; class_code: string; completed_at?: string | null; completed_by?: string | null; created_at?: string; id?: string; on_date: string };
        Update: { academic_year_id?: string; class_code?: string; completed_at?: string | null; completed_by?: string | null; created_at?: string; id?: string; on_date?: string };
        Relationships: [
          { foreignKeyName: "attendance_registers_completed_by_fkey"; columns: ["completed_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      attendance_reports: {
        Row: { academic_year_id: string; id: string; on_date: string; reported_at: string; reported_by: string | null };
        Insert: { academic_year_id: string; id?: string; on_date: string; reported_at?: string; reported_by?: string | null };
        Update: { academic_year_id?: string; id?: string; on_date?: string; reported_at?: string; reported_by?: string | null };
        Relationships: [
          { foreignKeyName: "attendance_reports_reported_by_fkey"; columns: ["reported_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      bus_checks: {
        Row: { academic_year_id: string; building_code: string; completed_at: string | null; completed_by: string | null; confirmed_at: string | null; confirmed_by: string | null; id: string; on_date: string };
        Insert: { academic_year_id: string; building_code: string; completed_at?: string | null; completed_by?: string | null; confirmed_at?: string | null; confirmed_by?: string | null; id?: string; on_date: string };
        Update: { academic_year_id?: string; building_code?: string; completed_at?: string | null; completed_by?: string | null; confirmed_at?: string | null; confirmed_by?: string | null; id?: string; on_date?: string };
        Relationships: [
          { foreignKeyName: "bus_checks_completed_by_fkey"; columns: ["completed_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "bus_checks_confirmed_by_fkey"; columns: ["confirmed_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      duty_assignments: {
        Row: { academic_year_id: string; duty: string; id: string; staff_id: string; weekday: number };
        Insert: { academic_year_id: string; duty: string; id?: string; staff_id: string; weekday: number };
        Update: { academic_year_id?: string; duty?: string; id?: string; staff_id?: string; weekday?: number };
        Relationships: [
          { foreignKeyName: "duty_assignments_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      parent_contacts: {
        Row: { id: string; academic_year_id: string; student_id: string; on_date: string; at_time: string; direction: string; guardian_id: string | null; person: string; channel: string; reason: string; outcome: string; given_reason: string | null; summary: string | null; action_needed: boolean; action_taken: string | null; counsellor_informed: string; followup_on: string | null; followup_result: string | null; status: string; by_counsellor: boolean; recorded_at: string; recorded_by: string | null; updated_at: string | null; updated_by: string | null; cancelled_at: string | null; cancelled_by: string | null; cancel_reason: string | null };
        Insert: { id?: string; academic_year_id: string; student_id: string; on_date: string; at_time: string; direction: string; guardian_id?: string | null; person: string; channel: string; reason: string; outcome: string; given_reason?: string | null; summary?: string | null; action_needed?: boolean; action_taken?: string | null; counsellor_informed?: string; followup_on?: string | null; followup_result?: string | null; status?: string; by_counsellor: boolean; recorded_at?: string; recorded_by?: string | null; updated_at?: string | null; updated_by?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; cancel_reason?: string | null };
        Update: { id?: string; academic_year_id?: string; student_id?: string; on_date?: string; at_time?: string; direction?: string; guardian_id?: string | null; person?: string; channel?: string; reason?: string; outcome?: string; given_reason?: string | null; summary?: string | null; action_needed?: boolean; action_taken?: string | null; counsellor_informed?: string; followup_on?: string | null; followup_result?: string | null; status?: string; by_counsellor?: boolean; recorded_at?: string; recorded_by?: string | null; updated_at?: string | null; updated_by?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; cancel_reason?: string | null };
        Relationships: [
          { foreignKeyName: "parent_contacts_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "parent_contacts_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "parent_contacts_guardian_id_fkey"; columns: ["guardian_id"]; isOneToOne: false; referencedRelation: "guardians"; referencedColumns: ["id"] },
          { foreignKeyName: "parent_contacts_recorded_by_fkey"; columns: ["recorded_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      followup_cases: {
        Row: { id: string; academic_year_id: string; student_id: string; kind: string; reached: number; term: number; reached_on: string; opened_at: string; holds: boolean; status: string; supervisor_contact_at: string | null; counsellor_contact_at: string | null; done_at: string | null; outcome: string | null; closed_at: string | null; closed_by: string | null };
        Insert: { id?: string; academic_year_id: string; student_id: string; kind: string; reached: number; term?: number; reached_on: string; opened_at?: string; holds?: boolean; status?: string; supervisor_contact_at?: string | null; counsellor_contact_at?: string | null; done_at?: string | null; outcome?: string | null; closed_at?: string | null; closed_by?: string | null };
        Update: { id?: string; academic_year_id?: string; student_id?: string; kind?: string; reached?: number; term?: number; reached_on?: string; opened_at?: string; holds?: boolean; status?: string; supervisor_contact_at?: string | null; counsellor_contact_at?: string | null; done_at?: string | null; outcome?: string | null; closed_at?: string | null; closed_by?: string | null };
        Relationships: [
          { foreignKeyName: "followup_cases_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "followup_cases_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "followup_cases_closed_by_fkey"; columns: ["closed_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      followup_actions: {
        Row: { id: string; case_id: string; kind: string; note: string | null; added_at: string; added_by: string | null };
        Insert: { id?: string; case_id: string; kind: string; note?: string | null; added_at?: string; added_by?: string | null };
        Update: { id?: string; case_id?: string; kind?: string; note?: string | null; added_at?: string; added_by?: string | null };
        Relationships: [
          { foreignKeyName: "followup_actions_case_id_fkey"; columns: ["case_id"]; isOneToOne: false; referencedRelation: "followup_cases"; referencedColumns: ["id"] },
          { foreignKeyName: "followup_actions_added_by_fkey"; columns: ["added_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      late_arrivals: {
        Row: { academic_year_id: string; arrived_at: string; brought_by: string; cancel_reason: string | null; cancelled_at: string | null; cancelled_by: string | null; id: string; on_date: string; parent_informed: boolean; previous_status: string | null; reason_code: string; reason_text: string | null; recorded_at: string; recorded_by: string | null; student_id: string };
        Insert: { academic_year_id: string; arrived_at: string; brought_by: string; cancel_reason?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; id?: string; on_date: string; parent_informed: boolean; previous_status?: string | null; reason_code: string; reason_text?: string | null; recorded_at?: string; recorded_by?: string | null; student_id: string };
        Update: { academic_year_id?: string; arrived_at?: string; brought_by?: string; cancel_reason?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; id?: string; on_date?: string; parent_informed?: boolean; previous_status?: string | null; reason_code?: string; reason_text?: string | null; recorded_at?: string; recorded_by?: string | null; student_id?: string };
        Relationships: [
          { foreignKeyName: "late_arrivals_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "late_arrivals_recorded_by_fkey"; columns: ["recorded_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "late_arrivals_cancelled_by_fkey"; columns: ["cancelled_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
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
      department_heads: {
        Row: { academic_year_id: string; department_code: string; grades: number[]; staff_id: string };
        Insert: { academic_year_id: string; department_code: string; grades?: number[]; staff_id: string };
        Update: { academic_year_id?: string; department_code?: string; grades?: number[]; staff_id?: string };
        Relationships: [
          { foreignKeyName: "department_heads_academic_year_id_department_code_fkey"; columns: ["academic_year_id", "department_code"]; isOneToOne: false; referencedRelation: "departments"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "department_heads_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      departments: {
        Row: { academic_year_id: string; code: string; name_ar: string; name_en: string; senior_staff_id: string | null };
        Insert: { academic_year_id: string; code: string; name_ar?: string; name_en: string; senior_staff_id?: string | null };
        Update: { academic_year_id?: string; code?: string; name_ar?: string; name_en?: string; senior_staff_id?: string | null };
        Relationships: [
          { foreignKeyName: "departments_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "departments_senior_staff_id_fkey"; columns: ["senior_staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      lesson_checks: {
        Row: { id: string; kind: string; opened_at: string; register_id: string; result: string | null; result_at: string | null; result_by: string | null; result_note: string | null; student_id: string; withdrawn_at: string | null };
        Insert: { id?: string; kind: string; opened_at?: string; register_id: string; result?: string | null; result_at?: string | null; result_by?: string | null; result_note?: string | null; student_id: string; withdrawn_at?: string | null };
        Update: { id?: string; kind?: string; opened_at?: string; register_id?: string; result?: string | null; result_at?: string | null; result_by?: string | null; result_note?: string | null; student_id?: string; withdrawn_at?: string | null };
        Relationships: [
          { foreignKeyName: "lesson_checks_register_id_fkey"; columns: ["register_id"]; isOneToOne: false; referencedRelation: "lesson_registers"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_checks_result_by_fkey"; columns: ["result_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_checks_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
        ];
      };
      lesson_covers: {
        Row: { academic_year_id: string; class_code: string; group_code: string; id: string; on_date: string; period: number; staff_id: string; started_at: string };
        Insert: { academic_year_id: string; class_code: string; group_code?: string; id?: string; on_date: string; period: number; staff_id: string; started_at?: string };
        Update: { academic_year_id?: string; class_code?: string; group_code?: string; id?: string; on_date?: string; period?: number; staff_id?: string; started_at?: string };
        Relationships: [
          { foreignKeyName: "lesson_covers_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_covers_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      lesson_entries: {
        Row: { id: string; minutes_late: number | null; reason: string | null; register_id: string; status: string; student_id: string; updated_at: string; updated_by: string | null };
        Insert: { id?: string; minutes_late?: number | null; reason?: string | null; register_id: string; status: string; student_id: string; updated_at?: string; updated_by?: string | null };
        Update: { id?: string; minutes_late?: number | null; reason?: string | null; register_id?: string; status?: string; student_id?: string; updated_at?: string; updated_by?: string | null };
        Relationships: [
          { foreignKeyName: "lesson_entries_register_id_fkey"; columns: ["register_id"]; isOneToOne: false; referencedRelation: "lesson_registers"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_entries_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_entries_updated_by_fkey"; columns: ["updated_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      lesson_group_members: {
        Row: { academic_year_id: string; class_code: string; group_code: string; id: string; student_id: string; subject_code: string };
        Insert: { academic_year_id: string; class_code: string; group_code: string; id?: string; student_id: string; subject_code: string };
        Update: { academic_year_id?: string; class_code?: string; group_code?: string; id?: string; student_id?: string; subject_code?: string };
        Relationships: [
          { foreignKeyName: "lesson_group_members_academic_year_id_class_code_fkey"; columns: ["academic_year_id", "class_code"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "lesson_group_members_academic_year_id_subject_code_fkey"; columns: ["academic_year_id", "subject_code"]; isOneToOne: false; referencedRelation: "subjects"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "lesson_group_members_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
        ];
      };
      lesson_registers: {
        Row: { academic_year_id: string; change_reason: string | null; class_code: string; group_code: string; id: string; is_cover: boolean; late_reason: string | null; on_date: string; period: number; saved_at: string; subject_code: string; taken_by: string | null; updated_at: string; updated_by: string | null };
        Insert: { academic_year_id: string; change_reason?: string | null; class_code: string; group_code?: string; id?: string; is_cover: boolean; late_reason?: string | null; on_date: string; period: number; saved_at?: string; subject_code: string; taken_by?: string | null; updated_at?: string; updated_by?: string | null };
        Update: { academic_year_id?: string; change_reason?: string | null; class_code?: string; group_code?: string; id?: string; is_cover?: boolean; late_reason?: string | null; on_date?: string; period?: number; saved_at?: string; subject_code?: string; taken_by?: string | null; updated_at?: string; updated_by?: string | null };
        Relationships: [
          { foreignKeyName: "lesson_registers_academic_year_id_class_code_fkey"; columns: ["academic_year_id", "class_code"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "lesson_registers_academic_year_id_subject_code_fkey"; columns: ["academic_year_id", "subject_code"]; isOneToOne: false; referencedRelation: "subjects"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "lesson_registers_taken_by_fkey"; columns: ["taken_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "lesson_registers_updated_by_fkey"; columns: ["updated_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      subjects: {
        Row: { academic_year_id: string; code: string; department_code: string; name_ar: string; name_en: string; timetable_names: string[] };
        Insert: { academic_year_id: string; code: string; department_code: string; name_ar?: string; name_en: string; timetable_names?: string[] };
        Update: { academic_year_id?: string; code?: string; department_code?: string; name_ar?: string; name_en?: string; timetable_names?: string[] };
        Relationships: [
          { foreignKeyName: "subjects_academic_year_id_department_code_fkey"; columns: ["academic_year_id", "department_code"]; isOneToOne: false; referencedRelation: "departments"; referencedColumns: ["academic_year_id", "code"] },
        ];
      };
      teachers: {
        Row: { academic_year_id: string; departments: string[]; staff_id: string; timetable_name: string };
        Insert: { academic_year_id: string; departments?: string[]; staff_id: string; timetable_name?: string };
        Update: { academic_year_id?: string; departments?: string[]; staff_id?: string; timetable_name?: string };
        Relationships: [
          { foreignKeyName: "teachers_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "teachers_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      timetable_import_batches: {
        Row: { academic_year_id: string; applied_at: string | null; applied_by: string | null; created_at: string; created_by: string | null; data: Json | null; file_name: string; file_sha256: string; has_errors: boolean; id: string; issues: NonNullable<Json>; source: string; status: string; summary: Json | null; valid_from: string };
        Insert: { academic_year_id: string; applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; data?: Json | null; file_name: string; file_sha256: string; has_errors: boolean; id?: string; issues?: NonNullable<Json>; source: string; status?: string; summary?: Json | null; valid_from: string };
        Update: { academic_year_id?: string; applied_at?: string | null; applied_by?: string | null; created_at?: string; created_by?: string | null; data?: Json | null; file_name?: string; file_sha256?: string; has_errors?: boolean; id?: string; issues?: NonNullable<Json>; source?: string; status?: string; summary?: Json | null; valid_from?: string };
        Relationships: [
          { foreignKeyName: "timetable_import_batches_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "timetable_import_batches_applied_by_fkey"; columns: ["applied_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "timetable_import_batches_created_by_fkey"; columns: ["created_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      timetable_lesson_teachers: {
        Row: { lesson_id: string; staff_id: string };
        Insert: { lesson_id: string; staff_id: string };
        Update: { lesson_id?: string; staff_id?: string };
        Relationships: [
          { foreignKeyName: "timetable_lesson_teachers_lesson_id_fkey"; columns: ["lesson_id"]; isOneToOne: false; referencedRelation: "timetable_lessons"; referencedColumns: ["id"] },
          { foreignKeyName: "timetable_lesson_teachers_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      timetable_lessons: {
        Row: { academic_year_id: string; class_code: string; group_code: string; id: string; period: number; room: string | null; subject_code: string; timetable_id: string; weekday: number };
        Insert: { academic_year_id: string; class_code: string; group_code?: string; id?: string; period: number; room?: string | null; subject_code: string; timetable_id: string; weekday: number };
        Update: { academic_year_id?: string; class_code?: string; group_code?: string; id?: string; period?: number; room?: string | null; subject_code?: string; timetable_id?: string; weekday?: number };
        Relationships: [
          { foreignKeyName: "timetable_lessons_academic_year_id_class_code_fkey"; columns: ["academic_year_id", "class_code"]; isOneToOne: false; referencedRelation: "classes"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "timetable_lessons_academic_year_id_subject_code_fkey"; columns: ["academic_year_id", "subject_code"]; isOneToOne: false; referencedRelation: "subjects"; referencedColumns: ["academic_year_id", "code"] },
          { foreignKeyName: "timetable_lessons_timetable_id_fkey"; columns: ["timetable_id"]; isOneToOne: false; referencedRelation: "timetables"; referencedColumns: ["id"] },
        ];
      };
      timetables: {
        Row: { academic_year_id: string; applied_at: string; applied_by: string | null; file_name: string; id: string; source: string; valid_from: string };
        Insert: { academic_year_id: string; applied_at?: string; applied_by?: string | null; file_name: string; id?: string; source: string; valid_from: string };
        Update: { academic_year_id?: string; applied_at?: string; applied_by?: string | null; file_name?: string; id?: string; source?: string; valid_from?: string };
        Relationships: [
          { foreignKeyName: "timetables_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "timetables_applied_by_fkey"; columns: ["applied_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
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
      save_register: { Args: { p_class: string; p_date: string; p_entries: Json; p_complete: boolean; p_change_reason: string | null }; Returns: string | null };
      save_bus_check: { Args: { p_building: string; p_entries: Json; p_complete: boolean }; Returns: string | null };
      confirm_bus_roster: { Args: { p_building: string }; Returns: string };
      record_late_arrival: {
        Args: { p_student: string; p_arrived: string; p_reason: string; p_reason_text: string | null; p_brought_by: string; p_parent_informed: boolean };
        Returns: string;
      };
      cancel_late_arrival: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      late_guardians: { Args: { p_student: string }; Returns: { guardian_no: number; name: string; relation: string }[] };
      add_absence_document: {
        Args: { p_student: string; p_from: string; p_to: string; p_type: string; p_path: string; p_file_name: string; p_content_type: string };
        Returns: string;
      };
      log_document_view: { Args: { p_document: string }; Returns: string };
      attendance_progress: {
        Args: { p_date: string };
        Returns: {
          building_code: string;
          classes: number;
          completed: number;
          last_completed_at: string | null;
          bus_students: number;
          bus_completed_at: string | null;
          bus_confirmed_at: string | null;
        }[];
      };
      log_contact: { Args: { p_student: string; p_data: Json }; Returns: string };
      update_contact: { Args: { p_id: string; p_result: string; p_next: string | null; p_close: boolean }; Returns: undefined };
      cancel_contact: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      add_case_action: { Args: { p_case: string; p_kind: string; p_note: string | null }; Returns: string };
      close_case: { Args: { p_case: string; p_outcome: string }; Returns: undefined };
      call_progress: { Args: { p_date: string }; Returns: { building_code: string; absent: number; called: number; last_at: string | null }[] };
      report_attendance: { Args: Record<PropertyKey, never>; Returns: string };
      bus_absentees: {
        Args: Record<PropertyKey, never>;
        Returns: { building_code: string; student_no: string; name_en: string; name_ar: string; class_code: string; route_code: string | null }[];
      };
      teacher_directory: { Args: Record<PropertyKey, never>; Returns: { staff_id: string; email: string; name_en: string; name_ar: string; timetable_name: string }[] };
      apply_timetable: { Args: { p_batch: string }; Returns: Json };
      lessons_on: {
        Args: { p_date: string };
        Returns: {
          class_code: string; building_code: string; schedule: string; period: number; group_code: string;
          subject_code: string; subject_en: string; subject_ar: string; room: string | null;
          teacher_ids: string[]; teachers_en: string[]; teachers_ar: string[]; covers_en: string[]; covers_ar: string[];
          mine: boolean; covering: boolean; visible: boolean;
          register_id: string | null; saved_at: string | null; late_reason: string | null; absent: number; late: number;
        }[];
      };
      lesson_roster: {
        Args: { p_date: string; p_class: string; p_period: number; p_group: string };
        Returns: {
          student_id: string; student_no: string; name_en: string; name_ar: string; in_group: boolean; other_group: string | null;
          morning: string | null; arrived_at: string | null; left_earlier: boolean; status: string | null; minutes_late: number | null; reason: string | null;
        }[];
      };
      start_cover: { Args: { p_class: string; p_period: number; p_group: string }; Returns: undefined };
      cancel_cover: { Args: { p_class: string; p_period: number; p_group: string }; Returns: undefined };
      save_lesson_group: { Args: { p_class: string; p_period: number; p_group: string; p_students: string[] }; Returns: number };
      save_lesson: { Args: { p_class: string; p_period: number; p_group: string; p_entries: Json; p_reason: string | null }; Returns: string };
      record_lesson_check: { Args: { p_check: string; p_result: string; p_note: string | null }; Returns: undefined };
      lesson_check_kind: {
        Args: { p_complete: boolean; p_morning: string | null; p_arrived: string | null; p_lesson: string; p_start: string; p_left: boolean };
        Returns: string | null;
      };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
