import { notFound } from "next/navigation";
import { E2EFlight } from "../../../components/E2EFlight";

/** Test fixture for Playwright. Only available when NEXT_PUBLIC_E2E=1. */
export default function Page({ searchParams }: { searchParams: { scenario?: string } }) {
  if (process.env.NEXT_PUBLIC_E2E !== "1") notFound();
  return <E2EFlight scenario={searchParams.scenario ?? "left"} />;
}