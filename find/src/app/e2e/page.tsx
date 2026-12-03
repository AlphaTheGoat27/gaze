import { notFound } from "next/navigation";
import { E2EFind } from "../../../components/E2EFind";

/** Test fixture for Playwright. Only available when NEXT_PUBLIC_E2E=1. */
export default function Page({ searchParams }: { searchParams: { scenario?: string; scene?: string; time?: string } }) {
  if (process.env.NEXT_PUBLIC_E2E !== "1") notFound();
  return <E2EFind scenario={searchParams.scenario ?? "all"} sceneId={searchParams.scene ?? "beach"} timeLimit={Number(searchParams.time ?? 0) || undefined} />;
}