"use client";

import { useParams } from "next/navigation";
import { AgentForm } from "../../AgentForm";
import { ErrorState } from "@/components/feedback/ErrorState";

/** Edit an agent's information / password. Same component as /agents/create. */
export default function EditAgentPage() {
  const params = useParams<{ id: string }>();
  const id = params?.id ?? "";
  // A non-numeric id is a bad URL, not a missing agent.
  if (!/^\d+$/.test(id)) return <ErrorState code={404} />;
  return <AgentForm agentId={id} />;
}
