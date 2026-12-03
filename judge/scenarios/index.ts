import airport from "./airport.json";
import road from "./road.json";
import workplace from "./workplace.json";
import type { JudgeScenario } from "../src/app/types";

export const scenarios: JudgeScenario[] = [airport, road, workplace] as JudgeScenario[];
export { airport, road, workplace };

export function getScenario(id: string): JudgeScenario | undefined {
  return scenarios.find((s) => s.id === id);
}