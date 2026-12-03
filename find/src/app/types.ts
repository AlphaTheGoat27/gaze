/** A rectangle in scene space, each value normalized 0 to 1 against the scene image. */
export interface FindRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FindObject {
  id: string;
  /** Shown in the target list, e.g. "Red beach umbrella". */
  label: string;
  /** True when the player must find it. Distractors are false. */
  isTarget: boolean;
  region: FindRegion;
  hint?: string;
}

export type FindDifficulty = "easy" | "medium" | "hard";

export interface FindScene {
  id: string;
  name: string;
  description: string;
  /** Seconds. */
  timeLimit: number;
  difficulty: FindDifficulty;
  /** Public path of the PNG, e.g. "/scenes/beach.png". */
  backgroundImage: string;
  /** Pixel size of the PNG. Used for fitting the image and for region math. */
  backgroundSize: { width: number; height: number };
  objects: FindObject[];
}
