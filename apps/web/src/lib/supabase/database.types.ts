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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          mode: string
          model_key: string | null
          owner_id: string
          project_id: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mode?: string
          model_key?: string | null
          owner_id: string
          project_id?: string | null
          title?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          mode?: string
          model_key?: string | null
          owner_id?: string
          project_id?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_conversations_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_messages: {
        Row: {
          attachments: NonNullable<Json>
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          role: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role: string
        }
        Update: {
          attachments?: NonNullable<Json>
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "ai_messages_conversation_id_fkey"
            columns: ["conversation_id"]
            isOneToOne: false
            referencedRelation: "ai_conversations"
            referencedColumns: ["id"]
          },
        ]
      }
      builder_components: {
        Row: {
          component_key: string
          created_at: string
          id: string
          name: string
          project_id: string
          props: NonNullable<Json>
          source_code: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          component_key: string
          created_at?: string
          id?: string
          name: string
          project_id: string
          props?: NonNullable<Json>
          source_code?: string | null
          updated_at?: string
        }
        Update: {
          component_key?: string
          created_at?: string
          id?: string
          name?: string
          project_id?: string
          props?: NonNullable<Json>
          source_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "builder_components_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      builder_pages: {
        Row: {
          created_at: string
          id: string
          name: string
          page_schema: NonNullable<Json>
          project_id: string
          route: string
          sort_order: number
          updated_at: string
          viewport: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name?: string
          page_schema?: NonNullable<Json>
          project_id: string
          route?: string
          sort_order?: number
          updated_at?: string
          viewport?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          page_schema?: NonNullable<Json>
          project_id?: string
          route?: string
          sort_order?: number
          updated_at?: string
          viewport?: string
        }
        Relationships: [
          {
            foreignKeyName: "builder_pages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      deployments: {
        Row: {
          build_logs: string | null
          commit_ref: string | null
          completed_at: string | null
          created_at: string
          deployment_url: string | null
          environment: string
          id: string
          project_id: string
          provider: string
          status: string
        }
        ComputedFields: never
        Insert: {
          build_logs?: string | null
          commit_ref?: string | null
          completed_at?: string | null
          created_at?: string
          deployment_url?: string | null
          environment?: string
          id?: string
          project_id: string
          provider?: string
          status?: string
        }
        Update: {
          build_logs?: string | null
          commit_ref?: string | null
          completed_at?: string | null
          created_at?: string
          deployment_url?: string | null
          environment?: string
          id?: string
          project_id?: string
          provider?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "deployments_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          display_name: string | null
          id: string
          plan_key: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id: string
          plan_key?: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          display_name?: string | null
          id?: string
          plan_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      project_files: {
        Row: {
          content: string
          created_at: string
          id: string
          is_directory: boolean
          language: string
          path: string
          project_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          created_at?: string
          id?: string
          is_directory?: boolean
          language?: string
          path: string
          project_id: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          is_directory?: boolean
          language?: string
          path?: string
          project_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          created_at: string
          description: string
          framework: string
          id: string
          name: string
          owner_id: string
          project_type: string
          settings: NonNullable<Json>
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          framework?: string
          id?: string
          name: string
          owner_id: string
          project_type?: string
          settings?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          framework?: string
          id?: string
          name?: string
          owner_id?: string
          project_type?: string
          settings?: NonNullable<Json>
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      sabi_agent_approvals: {
        Row: {
          action_input: NonNullable<Json>
          action_name: string
          created_at: string
          decided_at: string | null
          id: string
          risk_level: string
          run_id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action_input?: NonNullable<Json>
          action_name: string
          created_at?: string
          decided_at?: string | null
          id?: string
          risk_level: string
          run_id: string
          status?: string
          user_id: string
        }
        Update: {
          action_input?: NonNullable<Json>
          action_name?: string
          created_at?: string
          decided_at?: string | null
          id?: string
          risk_level?: string
          run_id?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sabi_agent_approvals_run_id_user_id_fkey"
            columns: ["run_id", "user_id"]
            isOneToOne: false
            referencedRelation: "sabi_agent_runs"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      sabi_agent_runs: {
        Row: {
          created_at: string
          id: string
          plan: NonNullable<Json>
          result: NonNullable<Json>
          status: string
          task: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          plan?: NonNullable<Json>
          result?: NonNullable<Json>
          status?: string
          task: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          plan?: NonNullable<Json>
          result?: NonNullable<Json>
          status?: string
          task?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_capability_requests: {
        Row: {
          capability_key: string
          created_at: string
          description: string
          example_request: string
          id: string
          notification_read_at: string | null
          result_summary: string | null
          sandbox_feature_id: string | null
          status: string
          title: string
          updated_at: string
          user_feedback: string
          user_id: string
          worker_job_id: string | null
          worker_status: string
        }
        ComputedFields: never
        Insert: {
          capability_key: string
          created_at?: string
          description?: string
          example_request?: string
          id?: string
          notification_read_at?: string | null
          result_summary?: string | null
          sandbox_feature_id?: string | null
          status?: string
          title: string
          updated_at?: string
          user_feedback?: string
          user_id: string
          worker_job_id?: string | null
          worker_status?: string
        }
        Update: {
          capability_key?: string
          created_at?: string
          description?: string
          example_request?: string
          id?: string
          notification_read_at?: string | null
          result_summary?: string | null
          sandbox_feature_id?: string | null
          status?: string
          title?: string
          updated_at?: string
          user_feedback?: string
          user_id?: string
          worker_job_id?: string | null
          worker_status?: string
        }
        Relationships: []
      }
      sabi_conversations: {
        Row: {
          created_at: string
          execution_mode: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          execution_mode?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          execution_mode?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_device_action_requests: {
        Row: {
          capability: string
          completed_at: string | null
          decided_at: string | null
          details: NonNullable<Json>
          expires_at: string
          id: string
          requested_at: string
          result_summary: string | null
          risk_level: string
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          capability: string
          completed_at?: string | null
          decided_at?: string | null
          details?: NonNullable<Json>
          expires_at?: string
          id?: string
          requested_at?: string
          result_summary?: string | null
          risk_level: string
          status?: string
          title: string
          user_id: string
        }
        Update: {
          capability?: string
          completed_at?: string | null
          decided_at?: string | null
          details?: NonNullable<Json>
          expires_at?: string
          id?: string
          requested_at?: string
          result_summary?: string | null
          risk_level?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_memory_entries: {
        Row: {
          category: string
          content: string
          created_at: string
          id: string
          is_pinned: boolean
          metadata: NonNullable<Json>
          source: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          category?: string
          content: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          metadata?: NonNullable<Json>
          source?: string
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          category?: string
          content?: string
          created_at?: string
          id?: string
          is_pinned?: boolean
          metadata?: NonNullable<Json>
          source?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_messages: {
        Row: {
          content: string
          conversation_id: string
          created_at: string
          id: string
          metadata: NonNullable<Json>
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          conversation_id: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role: string
          user_id: string
        }
        Update: {
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          metadata?: NonNullable<Json>
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sabi_messages_conversation_id_user_id_fkey"
            columns: ["conversation_id", "user_id"]
            isOneToOne: false
            referencedRelation: "sabi_conversations"
            referencedColumns: ["id", "user_id"]
          },
        ]
      }
      sabi_notifications: {
        Row: {
          body: string
          created_at: string
          data: NonNullable<Json>
          id: string
          kind: string
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          kind: string
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          data?: NonNullable<Json>
          id?: string
          kind?: string
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_privacy_preferences: {
        Row: {
          allow_model_improvement: boolean
          consents: NonNullable<Json>
          redact_personal_data_before_cloud: boolean
          save_conversation_history: boolean
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          allow_model_improvement?: boolean
          consents?: NonNullable<Json>
          redact_personal_data_before_cloud?: boolean
          save_conversation_history?: boolean
          updated_at?: string
          user_id: string
        }
        Update: {
          allow_model_improvement?: boolean
          consents?: NonNullable<Json>
          redact_personal_data_before_cloud?: boolean
          save_conversation_history?: boolean
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      sabi_promotion_requests: {
        Row: {
          artifact_id: string | null
          capability_request_id: string
          created_at: string
          id: string
          reviewer_note: string
          status: string
          updated_at: string
          user_approved_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artifact_id?: string | null
          capability_request_id: string
          created_at?: string
          id?: string
          reviewer_note?: string
          status?: string
          updated_at?: string
          user_approved_at?: string | null
          user_id: string
        }
        Update: {
          artifact_id?: string | null
          capability_request_id?: string
          created_at?: string
          id?: string
          reviewer_note?: string
          status?: string
          updated_at?: string
          user_approved_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sabi_promotion_requests_artifact_id_fkey"
            columns: ["artifact_id"]
            isOneToOne: false
            referencedRelation: "sabi_sandbox_artifacts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sabi_promotion_requests_capability_request_id_fkey"
            columns: ["capability_request_id"]
            isOneToOne: false
            referencedRelation: "sabi_capability_requests"
            referencedColumns: ["id"]
          },
        ]
      }
      sabi_sandbox_artifacts: {
        Row: {
          artifact_type: string
          checksum_sha256: string | null
          content_type: string
          created_at: string
          id: string
          job_id: string | null
          metadata: NonNullable<Json>
          storage_path: string
          user_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          artifact_type: string
          checksum_sha256?: string | null
          content_type?: string
          created_at?: string
          id?: string
          job_id?: string | null
          metadata?: NonNullable<Json>
          storage_path: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          artifact_type?: string
          checksum_sha256?: string | null
          content_type?: string
          created_at?: string
          id?: string
          job_id?: string | null
          metadata?: NonNullable<Json>
          storage_path?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sabi_sandbox_artifacts_job_id_fkey"
            columns: ["job_id"]
            isOneToOne: false
            referencedRelation: "sabi_sandbox_jobs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sabi_sandbox_artifacts_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "sabi_sandbox_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sabi_sandbox_jobs: {
        Row: {
          attempt_count: number
          capability_request_id: string | null
          completed_at: string | null
          created_at: string
          id: string
          instructions: NonNullable<Json>
          job_type: string
          lease_expires_at: string | null
          logs: string
          result: NonNullable<Json>
          runner_id: string | null
          status: string
          updated_at: string
          user_id: string
          workspace_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          capability_request_id?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          instructions?: NonNullable<Json>
          job_type?: string
          lease_expires_at?: string | null
          logs?: string
          result?: NonNullable<Json>
          runner_id?: string | null
          status?: string
          updated_at?: string
          user_id: string
          workspace_id?: string | null
        }
        Update: {
          attempt_count?: number
          capability_request_id?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          instructions?: NonNullable<Json>
          job_type?: string
          lease_expires_at?: string | null
          logs?: string
          result?: NonNullable<Json>
          runner_id?: string | null
          status?: string
          updated_at?: string
          user_id?: string
          workspace_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sabi_sandbox_jobs_capability_request_id_fkey"
            columns: ["capability_request_id"]
            isOneToOne: false
            referencedRelation: "sabi_capability_requests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sabi_sandbox_jobs_workspace_id_fkey"
            columns: ["workspace_id"]
            isOneToOne: false
            referencedRelation: "sabi_sandbox_workspaces"
            referencedColumns: ["id"]
          },
        ]
      }
      sabi_sandbox_workspaces: {
        Row: {
          created_at: string
          device_label: string | null
          id: string
          label: string
          metadata: NonNullable<Json>
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_label?: string | null
          id?: string
          label: string
          metadata?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_label?: string | null
          id?: string
          label?: string
          metadata?: NonNullable<Json>
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      traceguard_audit_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          details: NonNullable<Json>
          device_id: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          details?: NonNullable<Json>
          device_id?: string | null
          id?: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          details?: NonNullable<Json>
          device_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "traceguard_audit_events_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "traceguard_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      traceguard_device_shares: {
        Row: {
          accepted_at: string | null
          created_at: string
          device_id: string
          expires_at: string
          id: string
          owner_id: string
          recipient_email: string
          recipient_user_id: string | null
          revoked_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          created_at?: string
          device_id: string
          expires_at: string
          id?: string
          owner_id: string
          recipient_email: string
          recipient_user_id?: string | null
          revoked_at?: string | null
          status?: string
        }
        Update: {
          accepted_at?: string | null
          created_at?: string
          device_id?: string
          expires_at?: string
          id?: string
          owner_id?: string
          recipient_email?: string
          recipient_user_id?: string | null
          revoked_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "traceguard_device_shares_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "traceguard_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      traceguard_devices: {
        Row: {
          created_at: string
          device_name: string
          id: string
          last_seen_at: string | null
          model: string | null
          owner_id: string
          platform: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_name: string
          id?: string
          last_seen_at?: string | null
          model?: string | null
          owner_id: string
          platform: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          device_name?: string
          id?: string
          last_seen_at?: string | null
          model?: string | null
          owner_id?: string
          platform?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      traceguard_locations: {
        Row: {
          accuracy_m: number | null
          captured_at: string
          created_at: string
          device_id: string
          id: string
          latitude: number
          longitude: number
          owner_id: string
          source: string
        }
        ComputedFields: never
        Insert: {
          accuracy_m?: number | null
          captured_at?: string
          created_at?: string
          device_id: string
          id?: string
          latitude: number
          longitude: number
          owner_id: string
          source?: string
        }
        Update: {
          accuracy_m?: number | null
          captured_at?: string
          created_at?: string
          device_id?: string
          id?: string
          latitude?: number
          longitude?: number
          owner_id?: string
          source?: string
        }
        Relationships: [
          {
            foreignKeyName: "traceguard_locations_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "traceguard_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      traceguard_recovery_cases: {
        Row: {
          created_at: string
          description: string
          device_id: string
          id: string
          incident_reference: string | null
          owner_id: string
          status: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string
          device_id: string
          id?: string
          incident_reference?: string | null
          owner_id: string
          status?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string
          device_id?: string
          id?: string
          incident_reference?: string | null
          owner_id?: string
          status?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "traceguard_recovery_cases_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "traceguard_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_events: {
        Row: {
          created_at: string
          feature: string
          id: string
          metadata: NonNullable<Json>
          project_id: string | null
          quantity: number
          unit: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          feature: string
          id?: string
          metadata?: NonNullable<Json>
          project_id?: string | null
          quantity?: number
          unit?: string
          user_id: string
        }
        Update: {
          created_at?: string
          feature?: string
          id?: string
          metadata?: NonNullable<Json>
          project_id?: string | null
          quantity?: number
          unit?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_events_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      [_ in never]: never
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
