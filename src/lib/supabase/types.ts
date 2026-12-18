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
      acknowledgement_texts: {
        Row: { code: string; version: number; position: number; required: boolean; title_en: string; title_ar: string; body_en: string; body_ar: string; approved_on: string | null };
        Insert: { code: string; version: number; position: number; required: boolean; title_en: string; title_ar: string; body_en: string; body_ar: string; approved_on?: string | null };
        Update: { code?: string; version?: number; position?: number; required?: boolean; title_en?: string; title_ar?: string; body_en?: string; body_ar?: string; approved_on?: string | null };
        Relationships: [];
      };
      acknowledgements: {
        Row: { id: string; staff_id: string; code: string; version: number; academic_year_id: string | null; ref_entity: string | null; ref_id: string | null; language: string; accepted_at: string };
        Insert: { id?: string; staff_id: string; code: string; version: number; academic_year_id?: string | null; ref_entity?: string | null; ref_id?: string | null; language: string; accepted_at?: string };
        Update: { id?: string; staff_id?: string; code?: string; version?: number; academic_year_id?: string | null; ref_entity?: string | null; ref_id?: string | null; language?: string; accepted_at?: string };
        Relationships: [
          { foreignKeyName: "acknowledgements_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      audit_seals: {
        Row: { id: number; sealed_at: string; first_id: number; last_id: number; entries: number; hash: string; previous_hash: string };
        Insert: { id?: number; sealed_at?: string; first_id: number; last_id: number; entries: number; hash: string; previous_hash: string };
        Update: { id?: number; sealed_at?: string; first_id?: number; last_id?: number; entries?: number; hash?: string; previous_hash?: string };
        Relationships: [];
      };
      busy_times: {
        Row: { id: string; staff_id: string; starts_at: string; ends_at: string; note: string | null; created_at: string };
        Insert: { id?: string; staff_id: string; starts_at: string; ends_at: string; note?: string | null; created_at?: string };
        Update: { id?: string; staff_id?: string; starts_at?: string; ends_at?: string; note?: string | null; created_at?: string };
        Relationships: [
          { foreignKeyName: "busy_times_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      meetings: {
        Row: { id: string; academic_year_id: string; kind: string; warning_id: string | null; organiser_id: string; subject: string; notes: string | null; place: string; starts_at: string; ends_at: string; round: number; status: string; sent_at: string; reply_due_at: string | null; confirmed_at: string | null; final_at: string | null; closed_at: string | null; close_reason: string | null; created_at: string };
        Insert: { id?: string; academic_year_id: string; kind: string; warning_id?: string | null; organiser_id: string; subject: string; notes?: string | null; place: string; starts_at: string; ends_at: string; round?: number; status?: string; sent_at?: string; reply_due_at?: string | null; confirmed_at?: string | null; final_at?: string | null; closed_at?: string | null; close_reason?: string | null; created_at?: string };
        Update: { id?: string; academic_year_id?: string; kind?: string; warning_id?: string | null; organiser_id?: string; subject?: string; notes?: string | null; place?: string; starts_at?: string; ends_at?: string; round?: number; status?: string; sent_at?: string; reply_due_at?: string | null; confirmed_at?: string | null; final_at?: string | null; closed_at?: string | null; close_reason?: string | null; created_at?: string };
        Relationships: [
          { foreignKeyName: "meetings_organiser_id_fkey"; columns: ["organiser_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "meetings_warning_id_fkey"; columns: ["warning_id"]; isOneToOne: false; referencedRelation: "duty_warnings"; referencedColumns: ["id"] },
        ];
      };
      meeting_people: {
        Row: { id: string; meeting_id: string; staff_id: string; required: boolean; answer: string; reason: string | null; added_at: string; seen_at: string | null; answered_at: string | null };
        Insert: { id?: string; meeting_id: string; staff_id: string; required: boolean; answer?: string; reason?: string | null; added_at?: string; seen_at?: string | null; answered_at?: string | null };
        Update: { id?: string; meeting_id?: string; staff_id?: string; required?: boolean; answer?: string; reason?: string | null; added_at?: string; seen_at?: string | null; answered_at?: string | null };
        Relationships: [
          { foreignKeyName: "meeting_people_meeting_id_fkey"; columns: ["meeting_id"]; isOneToOne: false; referencedRelation: "meetings"; referencedColumns: ["id"] },
          { foreignKeyName: "meeting_people_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      meeting_earlier_answers: {
        Row: { meeting_id: string; round: number; staff_id: string; starts_at: string; sent_at: string; answer: string; reason: string | null; seen_at: string | null; answered_at: string | null };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      meeting_suggestions: {
        Row: { id: string; meeting_id: string; staff_id: string; round: number; starts_at: string };
        Insert: { id?: string; meeting_id: string; staff_id: string; round: number; starts_at: string };
        Update: { id?: string; meeting_id?: string; staff_id?: string; round?: number; starts_at?: string };
        Relationships: [
          { foreignKeyName: "meeting_suggestions_meeting_id_fkey"; columns: ["meeting_id"]; isOneToOne: false; referencedRelation: "meetings"; referencedColumns: ["id"] },
          { foreignKeyName: "meeting_suggestions_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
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
        Row: { signature_id: string | null; row_hash: string; action: string; actor_staff_id: string | null; after: Json | null; at: string; before: Json | null; entity: string; entity_id: string | null; id: number; reason: string | null };
        Insert: { signature_id?: string | null; row_hash?: string; action: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity: string; entity_id?: string | null; id?: never; reason?: string | null };
        Update: { signature_id?: string | null; row_hash?: string; action?: string; actor_staff_id?: string | null; after?: Json | null; at?: string; before?: Json | null; entity?: string; entity_id?: string | null; id?: never; reason?: string | null };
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
      mark_deductions: {
        Row: { academic_year_id: string; head_at: string | null; head_by: string | null; head_ok: boolean | null; id: string; marks: number; number: number; proposed_at: string; reject_reason: string | null; senior_at: string | null; senior_by: string | null; senior_ok: boolean | null; student_id: string; subject_code: string; term: number; withdrawn_at: string | null };
        Insert: { academic_year_id: string; head_at?: string | null; head_by?: string | null; head_ok?: boolean | null; id?: string; marks: number; number: number; proposed_at?: string; reject_reason?: string | null; senior_at?: string | null; senior_by?: string | null; senior_ok?: boolean | null; student_id: string; subject_code: string; term: number; withdrawn_at?: string | null };
        Update: { academic_year_id?: string; head_at?: string | null; head_by?: string | null; head_ok?: boolean | null; id?: string; marks?: number; number?: number; proposed_at?: string; reject_reason?: string | null; senior_at?: string | null; senior_by?: string | null; senior_ok?: boolean | null; student_id?: string; subject_code?: string; term?: number; withdrawn_at?: string | null };
        Relationships: [
          { foreignKeyName: "mark_deductions_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "mark_deductions_head_by_fkey"; columns: ["head_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "mark_deductions_senior_by_fkey"; columns: ["senior_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "mark_deductions_student_id_fkey"; columns: ["student_id"]; isOneToOne: false; referencedRelation: "students"; referencedColumns: ["id"] },
        ];
      };
      missed_lesson_staff: {
        Row: { excused: boolean; missed_id: string; staff_id: string; warning_id: string | null };
        Insert: { excused?: boolean; missed_id: string; staff_id: string; warning_id?: string | null };
        Update: { excused?: boolean; missed_id?: string; staff_id?: string; warning_id?: string | null };
        Relationships: [
          { foreignKeyName: "missed_lesson_staff_missed_id_fkey"; columns: ["missed_id"]; isOneToOne: false; referencedRelation: "missed_lessons"; referencedColumns: ["id"] },
          { foreignKeyName: "missed_lesson_staff_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "missed_lesson_staff_warning_id_fkey"; columns: ["warning_id"]; isOneToOne: false; referencedRelation: "duty_warnings"; referencedColumns: ["id"] },
        ];
      };
      missed_lessons: {
        Row: { academic_year_id: string; building_code: string; class_code: string; created_at: string; department_code: string; grade: number; group_code: string; id: string; kind: string; on_date: string; period: number; subject_code: string };
        Insert: { academic_year_id: string; building_code: string; class_code: string; created_at?: string; department_code: string; grade: number; group_code?: string; id?: string; kind: string; on_date: string; period: number; subject_code: string };
        Update: { academic_year_id?: string; building_code?: string; class_code?: string; created_at?: string; department_code?: string; grade?: number; group_code?: string; id?: string; kind?: string; on_date?: string; period?: number; subject_code?: string };
        Relationships: [
          { foreignKeyName: "missed_lessons_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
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
      duty_warnings: {
        Row: { academic_year_id: string; cancel_reason: string | null; cancelled_at: string | null; cancelled_by: string | null; department_code: string; grade: number | null; hr_at: string | null; hr_by: string | null; hr_text: string | null; id: string; issued_at: string; issuer_id: string | null; issuer_role: string; lessons: number; level: number; outcome: string | null; outcome_at: string | null; outcome_by: string | null; outcome_text: string | null; reply: string | null; reply_at: string | null; staff_id: string; week_start: string };
        Insert: { academic_year_id: string; cancel_reason?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; department_code: string; grade?: number | null; hr_at?: string | null; hr_by?: string | null; hr_text?: string | null; id?: string; issued_at?: string; issuer_id?: string | null; issuer_role: string; lessons: number; level: number; outcome?: string | null; outcome_at?: string | null; outcome_by?: string | null; outcome_text?: string | null; reply?: string | null; reply_at?: string | null; staff_id: string; week_start: string };
        Update: { academic_year_id?: string; cancel_reason?: string | null; cancelled_at?: string | null; cancelled_by?: string | null; department_code?: string; grade?: number | null; hr_at?: string | null; hr_by?: string | null; hr_text?: string | null; id?: string; issued_at?: string; issuer_id?: string | null; issuer_role?: string; lessons?: number; level?: number; outcome?: string | null; outcome_at?: string | null; outcome_by?: string | null; outcome_text?: string | null; reply?: string | null; reply_at?: string | null; staff_id?: string; week_start?: string };
        Relationships: [
          { foreignKeyName: "duty_warnings_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "duty_warnings_cancelled_by_fkey"; columns: ["cancelled_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "duty_warnings_hr_by_fkey"; columns: ["hr_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "duty_warnings_issuer_id_fkey"; columns: ["issuer_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "duty_warnings_outcome_by_fkey"; columns: ["outcome_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "duty_warnings_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      late_duties: {
        Row: { academic_year_id: string; building_code: string; covering: boolean; created_at: string; done_at: string | null; due_at: string; id: string; level: number; on_date: string; slot: string; staff_id: string; task_no: number };
        Insert: { academic_year_id: string; building_code: string; covering?: boolean; created_at?: string; done_at?: string | null; due_at: string; id?: string; level: number; on_date: string; slot?: string; staff_id: string; task_no: number };
        Update: { academic_year_id?: string; building_code?: string; covering?: boolean; created_at?: string; done_at?: string | null; due_at?: string; id?: string; level?: number; on_date?: string; slot?: string; staff_id?: string; task_no?: number };
        Relationships: [
          { foreignKeyName: "late_duties_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
        ];
      };
      hr_cases: {
        Row: { academic_year_id: string; decision: string | null; id: string; kind: string; known_on: string; opened_at: string; staff_id: string; warning_id: string; withdrawn_at: string | null };
        Insert: { academic_year_id: string; decision?: string | null; id?: string; kind: string; known_on: string; opened_at?: string; staff_id: string; warning_id: string; withdrawn_at?: string | null };
        Update: { academic_year_id?: string; decision?: string | null; id?: string; kind?: string; known_on?: string; opened_at?: string; staff_id?: string; warning_id?: string; withdrawn_at?: string | null };
        Relationships: [
          { foreignKeyName: "hr_cases_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "hr_cases_warning_id_fkey"; columns: ["warning_id"]; isOneToOne: true; referencedRelation: "duty_warnings"; referencedColumns: ["id"] },
        ];
      };
      hr_case_steps: {
        Row: { at: string; body: string; by_id: string | null; case_id: string; detail: Json; id: string; on_date: string; step: string };
        Insert: { at?: string; body?: string; by_id?: string | null; case_id: string; detail?: Json; id?: string; on_date: string; step: string };
        Update: { at?: string; body?: string; by_id?: string | null; case_id?: string; detail?: Json; id?: string; on_date?: string; step?: string };
        Relationships: [
          { foreignKeyName: "hr_case_steps_case_id_fkey"; columns: ["case_id"]; isOneToOne: false; referencedRelation: "hr_cases"; referencedColumns: ["id"] },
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
      staff_notices: {
        Row: { acknowledged_at: string | null; created_at: string; data: NonNullable<Json>; id: string; kind: string; ref: string; seen_at: string | null; staff_id: string };
        Insert: { acknowledged_at?: string | null; created_at?: string; data?: NonNullable<Json>; id?: string; kind: string; ref: string; seen_at?: string | null; staff_id: string };
        Update: { acknowledged_at?: string | null; created_at?: string; data?: NonNullable<Json>; id?: string; kind?: string; ref?: string; seen_at?: string | null; staff_id?: string };
        Relationships: [
          { foreignKeyName: "staff_notices_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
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
      lesson_days_closed: {
        Row: { academic_year_id: string; closed_at: string; on_date: string; week_closed_at: string | null };
        Insert: { academic_year_id: string; closed_at?: string; on_date: string; week_closed_at?: string | null };
        Update: { academic_year_id?: string; closed_at?: string; on_date?: string; week_closed_at?: string | null };
        Relationships: [
          { foreignKeyName: "lesson_days_closed_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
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
      teacher_absences: {
        Row: { academic_year_id: string; id: string; on_date: string; reason: string; recorded_at: string; recorded_by: string | null; staff_id: string };
        Insert: { academic_year_id: string; id?: string; on_date: string; reason: string; recorded_at?: string; recorded_by?: string | null; staff_id: string };
        Update: { academic_year_id?: string; id?: string; on_date?: string; reason?: string; recorded_at?: string; recorded_by?: string | null; staff_id?: string };
        Relationships: [
          { foreignKeyName: "teacher_absences_academic_year_id_fkey"; columns: ["academic_year_id"]; isOneToOne: false; referencedRelation: "academic_years"; referencedColumns: ["id"] },
          { foreignKeyName: "teacher_absences_recorded_by_fkey"; columns: ["recorded_by"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
          { foreignKeyName: "teacher_absences_staff_id_fkey"; columns: ["staff_id"]; isOneToOne: false; referencedRelation: "staff"; referencedColumns: ["id"] },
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
      signature_state: { Args: never; Returns: { has_signature: boolean; added_at: string | null; due: string[] }[] };
      sign_up: { Args: { p_image: string | null; p_method: string | null; p_texts: string[]; p_language: string }; Returns: undefined };
      my_signature: { Args: never; Returns: { image: string; method: string; added_at: string; earlier: number }[] };
      acknowledge_warning: { Args: { p_id: string; p_language: string }; Returns: undefined };
      record_signatures: {
        Args: { p_entity: string; p_ids: string[] };
        Returns: { entity_id: string; staff_id: string; name_en: string; name_ar: string; posts_en: string | null; posts_ar: string | null; signed_at: string; fields: string[]; code: string; signature_id: string; image: string | null }[];
      };
      check_seals: { Args: { p_last?: number | null }; Returns: { checked: number; entries: number; sealed_at: string | null; code: string | null; broken_at: string | null }[] };
      check_code: { Args: { p_code: string }; Returns: { name_en: string; name_ar: string; signed_at: string; entity: string; entity_id: string; unchanged: boolean }[] };
      signature_overview: { Args: never; Returns: { staff_id: string; name_en: string; name_ar: string; posts_en: string | null; posts_ar: string | null; added_at: string | null; due: string[] }[] };
      busy_times_of: { Args: { p_staff: string[]; p_from: string; p_to: string; p_except?: string }; Returns: { staff_id: string; starts_at: string; ends_at: string; soft: boolean }[] };
      my_calendar: {
        Args: { p_from: string; p_to: string };
        Returns: {
          starts_at: string; ends_at: string; kind: string; title_en: string; title_ar: string; place: string | null; ref: string | null;
          state: string | null; escalation: boolean; round: number | null;
        }[];
      };
      staff_directory: { Args: never; Returns: { staff_id: string; name_en: string; name_ar: string; posts_en: string | null; posts_ar: string | null; roles: string[]; departments: string[] }[] };
      save_busy_time: { Args: { p_date: string; p_start: string; p_end: string; p_note?: string }; Returns: undefined };
      remove_busy_time: { Args: { p_id: string }; Returns: undefined };
      propose_meeting: {
        Args: { p_subject: string; p_notes: string; p_place: string; p_date: string; p_start: string; p_minutes: number; p_required: string[]; p_optional?: string[]; p_warning?: string };
        Returns: string;
      };
      answer_meeting: { Args: { p_id: string; p_answer: string; p_reason?: string; p_times?: string[] }; Returns: undefined };
      see_meeting: { Args: { p_id: string }; Returns: undefined };
      change_meeting: { Args: { p_id: string; p_subject: string; p_notes: string; p_place: string; p_date: string; p_start: string; p_minutes: number }; Returns: undefined };
      add_to_meeting: { Args: { p_id: string; p_staff: string; p_required: boolean }; Returns: undefined };
      set_meeting_required: { Args: { p_id: string; p_staff: string; p_required: boolean }; Returns: undefined };
      cancel_meeting: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      set_final_time: { Args: { p_id: string; p_place: string; p_date: string; p_start: string; p_minutes: number }; Returns: undefined };
      meeting_list: {
        Args: { p_id?: string };
        Returns: {
          id: string; kind: string; warning_id: string | null; subject: string; notes: string | null; place: string; starts_at: string; ends_at: string; round: number; status: string;
          sent_at: string; reply_due_at: string | null; confirmed_at: string | null; final_at: string | null; closed_at: string | null; close_reason: string | null;
          organiser_id: string; organiser_en: string; organiser_ar: string; runs: boolean; my_answer: string | null; my_reason: string | null; my_required: boolean | null; about_me: boolean;
          waiting: number; approved: number; may_final: boolean;
        }[];
      };
      meeting_people_list: {
        Args: { p_id: string };
        Returns: {
          id: string; staff_id: string; name_en: string; name_ar: string; posts_en: string | null; posts_ar: string | null; required: boolean; answer: string; reason: string | null;
          seen_at: string | null; answered_at: string | null; unavailable: boolean; about: boolean;
        }[];
      };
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
      record_teacher_absence: { Args: { p_staff: string; p_from: string; p_to: string; p_reason: string }; Returns: number };
      remove_teacher_absence: { Args: { p_id: string }; Returns: undefined };
      teacher_list: { Args: Record<string, never>; Returns: { staff_id: string; name_en: string; name_ar: string; departments: string[] }[] };
      lessons_to_cover: {
        Args: { p_date: string };
        Returns: {
          class_code: string; building_code: string; period: number; group_code: string; subject_en: string; subject_ar: string; room: string | null;
          teachers_en: string[]; teachers_ar: string[]; covers_en: string[]; covers_ar: string[]; recorded: boolean;
        }[];
      };
      missed_list: {
        Args: { p_from: string; p_to: string };
        Returns: {
          id: string; on_date: string; class_code: string; grade: number; building_code: string; period: number; group_code: string;
          subject_en: string; subject_ar: string; department_code: string; kind: string; filled_at: string | null; late_reason: string | null;
          staff_ids: string[]; staff_en: string[]; staff_ar: string[]; excused: boolean[]; mine: boolean;
        }[];
      };
      warning_list: {
        Args: { p_id?: string; p_staff?: string; p_archive?: boolean };
        Returns: {
          id: string; staff_id: string; staff_en: string; staff_ar: string; mine: boolean; department_code: string; department_en: string; department_ar: string;
          level: number; week_start: string; lessons: number; issued_at: string; issuer_role: string; issuer_en: string | null; issuer_ar: string | null;
          acts: boolean; acts_hr: boolean; cancels: boolean; reply: string | null; reply_at: string | null;
          outcome: string | null; outcome_text: string | null; outcome_at: string | null; outcome_en: string | null; outcome_ar: string | null;
          hr_text: string | null; hr_at: string | null;
          cancelled_at: string | null; cancel_reason: string | null; cancelled_en: string | null; cancelled_ar: string | null; earlier: number; now_excused: number;
          is_current: boolean; case_id: string | null;
        }[];
      };
      warning_lessons: {
        Args: { p_id: string };
        Returns: {
          on_date: string; class_code: string; period: number; group_code: string; subject_en: string; subject_ar: string;
          filled_at: string | null; late_reason: string | null; excused: boolean;
        }[];
      };
      hr_case_list: {
        Args: { p_id?: string; p_staff?: string; p_archive?: boolean };
        Returns: {
          id: string; staff_id: string; staff_en: string; staff_ar: string; mine: boolean; acts: boolean; warning_id: string; level: number; week_start: string;
          issued_at: string; kind: string; known_on: string; opened_at: string; decision: string | null; withdrawn_at: string | null; archived: boolean;
          start_by: string | null; decide_by: string | null; complaint_by: string | null; lift_from: string | null; next: string[]; steps: Json;
        }[];
      };
      hr_step: { Args: { p_case: string; p_step: string; p_body?: string; p_detail?: Json; p_on?: string }; Returns: undefined };
      acknowledge_hr_case: { Args: { p_case: string; p_language: string }; Returns: undefined };
      hr_staff: {
        Args: Record<string, never>;
        Returns: {
          staff_id: string; name_en: string; name_ar: string; active: boolean; posts_en: string | null; posts_ar: string | null; escalations: number;
          top_level: number | null; late_duties: number; open_cases: number; archived: number;
        }[];
      };
      open_staff_record: { Args: { p_staff: string; p_archive?: boolean }; Returns: undefined };
      duty_levels: {
        Args: { p_date: string; p_building: string };
        Returns: { task_no: number; slot: string; due_minutes: number; done_minutes: number | null; level: number }[];
      };
      hr_complaint_due: { Args: { p_told: string }; Returns: string | null };
      reply_warning: { Args: { p_id: string; p_text: string }; Returns: undefined };
      record_warning_outcome: { Args: { p_id: string; p_outcome: string; p_text: string }; Returns: undefined };
      record_hr_action: { Args: { p_id: string; p_text: string }; Returns: undefined };
      cancel_warning: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      see_notices: { Args: Record<string, never>; Returns: undefined };
      acknowledge_notice: { Args: { p_id: string }; Returns: undefined };
      subject_attendance: {
        Args: { p_building: string; p_class?: string; p_student?: string };
        Returns: {
          student_no: string; name_en: string; name_ar: string; class_code: string; subject_code: string; subject_en: string; subject_ar: string;
          weekly: number; unexcused: number; excused: number; late: number; late_unexcused_1: number; late_unexcused_2: number;
        }[];
      };
      deduction_list: {
        Args: Record<string, never>;
        Returns: {
          id: string; student_no: string; name_en: string; name_ar: string; class_code: string; subject_en: string; subject_ar: string;
          department_code: string; term: number; number: number; marks: number; late_on: string | null; minutes: number | null; proposed_at: string;
          head_ok: boolean | null; head_en: string | null; head_ar: string | null; head_at: string | null;
          senior_ok: boolean | null; senior_en: string | null; senior_ar: string | null; senior_at: string | null;
          reject_reason: string | null; as_head: boolean; as_senior: boolean;
        }[];
      };
      decide_deductions: { Args: { p_ids: string[]; p_approve: boolean; p_reason?: string }; Returns: number };
      subject_absence: { Args: { p_morning: string | null; p_lesson: string | null; p_result: string | null; p_left: boolean }; Returns: string | null };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
