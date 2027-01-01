// This file was auto-generated. Do not edit.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  public: {
    Tables: {
      active_days: {
        Row: {
          app: string
          day: string
          language: string
          owner_id: string
          version: string
        }
        Insert: {
          app: string
          day: string
          language: string
          owner_id: string
          version: string
        }
        Update: {
          app?: string
          day?: string
          language?: string
          owner_id?: string
          version?: string
        }
        Relationships: []
      }
      admin_log: {
        Row: {
          about: string
          action: string
          admin_id: string | null
          created_at: string
          id: number
        }
        Insert: {
          about: string
          action: string
          admin_id?: string | null
          created_at?: string
          id?: never
        }
        Update: {
          about?: string
          action?: string
          admin_id?: string | null
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      admins: {
        Row: {
          added_at: string
          user_id: string
        }
        Insert: {
          added_at?: string
          user_id: string
        }
        Update: {
          added_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_keys: {
        Row: {
          created_at: string
          last4: string
          owner_id: string
          provider: string
          sealed: string
        }
        Insert: {
          created_at?: string
          last4: string
          owner_id?: string
          provider: string
          sealed: string
        }
        Update: {
          created_at?: string
          last4?: string
          owner_id?: string
          provider?: string
          sealed?: string
        }
        Relationships: []
      }
      alert_days: {
        Row: {
          day: string
          owner_id: string
        }
        Insert: {
          day: string
          owner_id: string
        }
        Update: {
          day?: string
          owner_id?: string
        }
        Relationships: []
      }
      assistant_answers: {
        Row: {
          answer: string
          chat_id: string
          checked: boolean
          created_at: string
          id: number
          owner_id: string
          question: string
          steps: Json
        }
        Insert: {
          answer: string
          chat_id: string
          checked: boolean
          created_at?: string
          id?: never
          owner_id?: string
          question: string
          steps?: Json
        }
        Update: {
          answer?: string
          chat_id?: string
          checked?: boolean
          created_at?: string
          id?: never
          owner_id?: string
          question?: string
          steps?: Json
        }
        Relationships: [
          {
            foreignKeyName: "assistant_answers_chat_id_owner_id_fkey"
            columns: ["chat_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "assistant_chats"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      assistant_chats: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          title: string
        }
        Insert: {
          created_at?: string
          id?: string
          owner_id?: string
          title: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
        }
        Relationships: []
      }
      assistant_usage: {
        Row: {
          day: string
          kind: string
          n: number
          owner_id: string
          tokens: number | null
        }
        Insert: {
          day?: string
          kind: string
          n: number
          owner_id?: string
          tokens?: number | null
        }
        Update: {
          day?: string
          kind?: string
          n?: number
          owner_id?: string
          tokens?: number | null
        }
        Relationships: []
      }
      bank_loans: {
        Row: {
          annual_bps: number
          bank_name: string
          created_at: string
          deleted_at: string | null
          emi_months: number | null
          emi_paise: number | null
          ends_on: string | null
          first_due_on: string | null
          id: string
          kind: string
          notes: string | null
          owner_id: string
          principal_paise: number
          repayment: string
          start_date: string
        }
        Insert: {
          annual_bps: number
          bank_name: string
          created_at?: string
          deleted_at?: string | null
          emi_months?: number | null
          emi_paise?: number | null
          ends_on?: string | null
          first_due_on?: string | null
          id?: string
          kind?: string
          notes?: string | null
          owner_id?: string
          principal_paise: number
          repayment?: string
          start_date: string
        }
        Update: {
          annual_bps?: number
          bank_name?: string
          created_at?: string
          deleted_at?: string | null
          emi_months?: number | null
          emi_paise?: number | null
          ends_on?: string | null
          first_due_on?: string | null
          id?: string
          kind?: string
          notes?: string | null
          owner_id?: string
          principal_paise?: number
          repayment?: string
          start_date?: string
        }
        Relationships: []
      }
      borrowers: {
        Row: {
          created_at: string
          id: string
          language: string | null
          name: string
          notes: string | null
          owner_id: string
          phone: string | null
          place: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          language?: string | null
          name: string
          notes?: string | null
          owner_id?: string
          phone?: string | null
          place?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          language?: string | null
          name?: string
          notes?: string | null
          owner_id?: string
          phone?: string | null
          place?: string | null
        }
        Relationships: []
      }
      closings: {
        Row: {
          bank_loan_id: string | null
          closed_on: string
          created_at: string
          id: string
          loan_id: string | null
          note: string | null
          owner_id: string
          reason: string
        }
        Insert: {
          bank_loan_id?: string | null
          closed_on: string
          created_at?: string
          id?: string
          loan_id?: string | null
          note?: string | null
          owner_id?: string
          reason: string
        }
        Update: {
          bank_loan_id?: string | null
          closed_on?: string
          created_at?: string
          id?: string
          loan_id?: string | null
          note?: string | null
          owner_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "closings_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "closings_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      connections: {
        Row: {
          app: string
          challenge: string
          client_id: string
          created_at: string
          expires_at: string
          id: string
          last_used_at: string | null
          owner_id: string
          redeemed: boolean
          redirect_uri: string
          secret_hash: string
        }
        Insert: {
          app: string
          challenge: string
          client_id: string
          created_at?: string
          expires_at: string
          id?: string
          last_used_at?: string | null
          owner_id: string
          redeemed?: boolean
          redirect_uri: string
          secret_hash: string
        }
        Update: {
          app?: string
          challenge?: string
          client_id?: string
          created_at?: string
          expires_at?: string
          id?: string
          last_used_at?: string | null
          owner_id?: string
          redeemed?: boolean
          redirect_uri?: string
          secret_hash?: string
        }
        Relationships: []
      }
      consents: {
        Row: {
          created_at: string
          given: boolean
          id: number
          owner_id: string
          topic: string
          version: string
        }
        Insert: {
          created_at?: string
          given: boolean
          id?: never
          owner_id?: string
          topic: string
          version: string
        }
        Update: {
          created_at?: string
          given?: boolean
          id?: never
          owner_id?: string
          topic?: string
          version?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          bank_loan_id: string | null
          content: string
          created_at: string
          file_name: string
          id: string
          kind: string
          loan_id: string | null
          mime_type: string
          owner_id: string
          size_bytes: number | null
        }
        Insert: {
          bank_loan_id?: string | null
          content: string
          created_at?: string
          file_name: string
          id?: string
          kind: string
          loan_id?: string | null
          mime_type: string
          owner_id?: string
          size_bytes?: number | null
        }
        Update: {
          bank_loan_id?: string | null
          content?: string
          created_at?: string
          file_name?: string
          id?: string
          kind?: string
          loan_id?: string | null
          mime_type?: string
          owner_id?: string
          size_bytes?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "documents_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      feedback: {
        Row: {
          created_at: string
          handled_at: string | null
          id: string
          kind: string
          message: string
          owner_id: string
        }
        Insert: {
          created_at?: string
          handled_at?: string | null
          id?: string
          kind: string
          message: string
          owner_id?: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          id?: string
          kind?: string
          message?: string
          owner_id?: string
        }
        Relationships: []
      }
      follow_ups: {
        Row: {
          created_at: string
          id: string
          kind: string
          loan_id: string
          note: string | null
          owner_id: string
          promised_on: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          kind: string
          loan_id: string
          note?: string | null
          owner_id?: string
          promised_on?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          loan_id?: string
          note?: string | null
          owner_id?: string
          promised_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "follow_ups_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      funding_links: {
        Row: {
          amount_paise: number
          bank_loan_id: string
          loan_id: string
          owner_id: string
        }
        Insert: {
          amount_paise: number
          bank_loan_id: string
          loan_id: string
          owner_id?: string
        }
        Update: {
          amount_paise?: number
          bank_loan_id?: string
          loan_id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "funding_links_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "funding_links_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      ledger_entries: {
        Row: {
          amount_paise: number
          bank_loan_id: string | null
          corrects_id: string | null
          created_at: string
          id: string
          is_emi: boolean
          kind: string
          loan_id: string | null
          mode: string | null
          note: string | null
          owner_id: string
          paid_on: string
          payment_id: string
        }
        Insert: {
          amount_paise: number
          bank_loan_id?: string | null
          corrects_id?: string | null
          created_at?: string
          id?: string
          is_emi?: boolean
          kind: string
          loan_id?: string | null
          mode?: string | null
          note?: string | null
          owner_id?: string
          paid_on: string
          payment_id?: string
        }
        Update: {
          amount_paise?: number
          bank_loan_id?: string | null
          corrects_id?: string | null
          created_at?: string
          id?: string
          is_emi?: boolean
          kind?: string
          loan_id?: string | null
          mode?: string | null
          note?: string | null
          owner_id?: string
          paid_on?: string
          payment_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      ledger_reversals: {
        Row: {
          created_at: string
          entry_id: string
          owner_id: string
          reason: string
        }
        Insert: {
          created_at?: string
          entry_id: string
          owner_id?: string
          reason: string
        }
        Update: {
          created_at?: string
          entry_id?: string
          owner_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "ledger_reversals_entry_id_owner_id_fkey"
            columns: ["entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "active_ledger_entries"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_reversals_entry_id_owner_id_fkey"
            columns: ["entry_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "ledger_entries"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      lender_profiles: {
        Row: {
          address: string | null
          broken_month: string
          business: string | null
          country: string
          licence_no: string | null
          licence_until: string | null
          most_vaddi: number | null
          owner_id: string
          phone: string | null
          time_zone: string
          updated_at: string
        }
        Insert: {
          address?: string | null
          broken_month?: string
          business?: string | null
          country?: string
          licence_no?: string | null
          licence_until?: string | null
          most_vaddi?: number | null
          owner_id?: string
          phone?: string | null
          time_zone?: string
          updated_at?: string
        }
        Update: {
          address?: string | null
          broken_month?: string
          business?: string | null
          country?: string
          licence_no?: string | null
          licence_until?: string | null
          most_vaddi?: number | null
          owner_id?: string
          phone?: string | null
          time_zone?: string
          updated_at?: string
        }
        Relationships: []
      }
      loans: {
        Row: {
          annual_bps: number
          borrower_id: string
          compounding: string
          created_at: string
          deleted_at: string | null
          ends_on: string | null
          guarantor: string | null
          id: string
          note_until: string | null
          notes: string | null
          number: number
          owner_id: string
          pledged: string | null
          principal_paise: number
          start_date: string
        }
        Insert: {
          annual_bps: number
          borrower_id: string
          compounding?: string
          created_at?: string
          deleted_at?: string | null
          ends_on?: string | null
          guarantor?: string | null
          id?: string
          note_until?: string | null
          notes?: string | null
          number?: number
          owner_id?: string
          pledged?: string | null
          principal_paise: number
          start_date: string
        }
        Update: {
          annual_bps?: number
          borrower_id?: string
          compounding?: string
          created_at?: string
          deleted_at?: string | null
          ends_on?: string | null
          guarantor?: string | null
          id?: string
          note_until?: string | null
          notes?: string | null
          number?: number
          owner_id?: string
          pledged?: string | null
          principal_paise?: number
          start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "loans_borrower_id_owner_id_fkey"
            columns: ["borrower_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "borrowers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      photos: {
        Row: {
          borrower_id: string | null
          content: string
          created_at: string
          id: string
          owner_id: string
        }
        Insert: {
          borrower_id?: string | null
          content: string
          created_at?: string
          id?: string
          owner_id?: string
        }
        Update: {
          borrower_id?: string | null
          content?: string
          created_at?: string
          id?: string
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "photos_borrower_id_owner_id_fkey"
            columns: ["borrower_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "borrowers"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      pro_requests: {
        Row: {
          approved_at: string | null
          owner_id: string
          refused_at: string | null
          requested_at: string
        }
        Insert: {
          approved_at?: string | null
          owner_id?: string
          refused_at?: string | null
          requested_at?: string
        }
        Update: {
          approved_at?: string | null
          owner_id?: string
          refused_at?: string | null
          requested_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          language: string
          owner_id: string
          p256dh: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          language: string
          owner_id: string
          p256dh: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          language?: string
          owner_id?: string
          p256dh?: string
        }
        Relationships: []
      }
      rate_changes: {
        Row: {
          annual_bps: number
          bank_loan_id: string | null
          changed_on: string
          created_at: string
          id: string
          loan_id: string | null
          owner_id: string
        }
        Insert: {
          annual_bps: number
          bank_loan_id?: string | null
          changed_on: string
          created_at?: string
          id?: string
          loan_id?: string | null
          owner_id?: string
        }
        Update: {
          annual_bps?: number
          bank_loan_id?: string | null
          changed_on?: string
          created_at?: string
          id?: string
          loan_id?: string | null
          owner_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bank_rate_changes_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "rate_changes_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
      sign_in_phones: {
        Row: {
          created_at: string
          owner_id: string
          phone: string
        }
        Insert: {
          created_at?: string
          owner_id?: string
          phone: string
        }
        Update: {
          created_at?: string
          owner_id?: string
          phone?: string
        }
        Relationships: []
      }
      sign_in_tries: {
        Row: {
          id: number
          tried_at: string
          who: string
        }
        Insert: {
          id?: never
          tried_at?: string
          who: string
        }
        Update: {
          id?: never
          tried_at?: string
          who?: string
        }
        Relationships: []
      }
    }
    Views: {
      active_ledger_entries: {
        Row: {
          amount_paise: number | null
          bank_loan_id: string | null
          corrects_id: string | null
          created_at: string | null
          id: string | null
          is_emi: boolean | null
          kind: string | null
          loan_id: string | null
          mode: string | null
          note: string | null
          owner_id: string | null
          paid_on: string | null
          payment_id: string | null
        }
        Insert: {
          amount_paise?: number | null
          bank_loan_id?: string | null
          corrects_id?: string | null
          created_at?: string | null
          id?: string | null
          is_emi?: boolean | null
          kind?: string | null
          loan_id?: string | null
          mode?: string | null
          note?: string | null
          owner_id?: string | null
          paid_on?: string | null
          payment_id?: string | null
        }
        Update: {
          amount_paise?: number | null
          bank_loan_id?: string | null
          corrects_id?: string | null
          created_at?: string | null
          id?: string | null
          is_emi?: boolean | null
          kind?: string | null
          loan_id?: string | null
          mode?: string | null
          note?: string | null
          owner_id?: string | null
          paid_on?: string | null
          payment_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ledger_entries_bank_loan_id_owner_id_fkey"
            columns: ["bank_loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "bank_loans"
            referencedColumns: ["id", "owner_id"]
          },
          {
            foreignKeyName: "ledger_entries_loan_id_owner_id_fkey"
            columns: ["loan_id", "owner_id"]
            isOneToOne: false
            referencedRelation: "loans"
            referencedColumns: ["id", "owner_id"]
          },
        ]
      }
    }
    Functions: {
      admin_act: { Args: { about: string; action: string }; Returns: undefined }
      admin_ai: { Args: never; Returns: Json }
      admin_history: { Args: never; Returns: Json }
      admin_messages: { Args: { handled: boolean }; Returns: Json }
      admin_overview: { Args: { zone: string }; Returns: Json }
      admin_users: {
        Args: { find: string; page: number; state: string }
        Returns: Json
      }
      admins_only: { Args: never; Returns: undefined }
      agreed_by: { Args: { who: string }; Returns: Json }
      allow_connection: {
        Args: {
          app: string
          challenge: string
          client_id: string
          redirect_uri: string
        }
        Returns: string
      }
      book_of: { Args: { who: string }; Returns: Json }
      count_rows: { Args: never; Returns: undefined }
      delete_loan: { Args: { which: string }; Returns: undefined }
      deleted_of: { Args: { who: string }; Returns: Json }
      erase_loan: { Args: { which: string }; Returns: undefined }
      erase_loans: { Args: { which: string[] }; Returns: undefined }
      erase_old_loans: { Args: never; Returns: undefined }
      erase_person: {
        Args: { shown_as: string; who: string }
        Returns: undefined
      }
      in_use: { Args: { bank: string }; Returns: number }
      is_admin: { Args: never; Returns: boolean }
      latest_day: { Args: never; Returns: string }
      make_admin: { Args: { email: string }; Returns: string }
      may_manage: { Args: { about: string }; Returns: boolean }
      may_try: { Args: { most: number; who: string }; Returns: boolean }
      mentions: { Args: { person: string; said: string }; Returns: boolean }
      my_book: { Args: never; Returns: Json }
      redeem_code: {
        Args: {
          client_id: string
          code: string
          redirect_uri: string
          verifier: string
        }
        Returns: string
      }
      request_pro: { Args: never; Returns: undefined }
      restore_loan: { Args: { which: string }; Returns: undefined }
      save_push: {
        Args: {
          auth: string
          endpoint: string
          language: string
          p256dh: string
        }
        Returns: undefined
      }
      shared_book: { Args: { token: string }; Returns: Json }
      tidy_up: { Args: never; Returns: undefined }
      was_here: {
        Args: { app: string; language: string; version: string }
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

type DatabaseWithoutInternals = Omit<Database, "__InternalAmplify">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
