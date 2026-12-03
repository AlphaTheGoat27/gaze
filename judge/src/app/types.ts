/** A rectangle in scenario space, each value normalized 0 to 1 against the scenario image. */
export interface JudgeRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface JudgeObject {
  id: string;
  /** e.g. "Unattended red bag". Shown only after detection (dangers) and never for safe objects during play. */
  label: string;
  isDanger: boolean;
  region: JudgeRegion;
  /** Why it is dangerous. Required for dangers, shown after detection and on the results screen. */
  explanation?: string;
}

export type JudgeDifficulty = "easy" | "medium" | "hard";

export interface JudgeScenario {
  id: string;
  name: string;
  /** e.g. "Airport security checkpoint". */
  setting: string;
  /** Short situation brief shown before play. */
  description: string;
  /** Seconds. */
  timeLimit: number;
  difficulty: JudgeDifficulty;
  /** Public path of the PNG, e.g. "/scenarios/airport.png". */
  backgroundImage: string;
  /** Pixel size of the PNG. Used for fitting the image and for region math. */
  backgroundSize: { width: number; height: number };
  objects: JudgeObject[];
}