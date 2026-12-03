import { notFound } from "next/navigation";
import { E2EJudge } from "../../../components/E2EJudge";

/** Test fixture for Playwright. Only available when NEXT_PUBLIC_E2E=1. */
export default function Page({ searchParams }: { searchParams: { script?: string; scenario?: string; time?: string } }) {
  if (process.env.NEXT_PUBLIC_E2E !== "1") notFound();
  return <E2EJudge script={searchParams.script ?? "all"} scenarioId={searchParams.scenario ?? "airport"} timeLimit={Number(searchParams.time ?? 0) || undefined} />;
}