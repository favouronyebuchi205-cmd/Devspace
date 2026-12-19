import type { SupabaseClient } from "@supabase/supabase-js";
import type { AgentPolicy, AgentToolRequest } from "@devspace/agent";
import type { Database } from "@/lib/supabase/database.types";

export function createSupabaseAgentPolicy(client: SupabaseClient<Database>): AgentPolicy {
  return {
    async canRun(request: AgentToolRequest, userId: string, approvalId?: string) {
      if (request.risk === "low") return "allow";
      if (!approvalId) return "approval-required";

      const { data, error } = await client
        .from("sabi_agent_approvals")
        .select("id")
        .eq("id", approvalId)
        .eq("user_id", userId)
        .eq("action_name", request.name)
        .eq("risk_level", request.risk)
        .eq("status", "approved")
        .maybeSingle();

      if (error) return "deny";
      return data ? "allow" : "approval-required";
    },
  };
}
