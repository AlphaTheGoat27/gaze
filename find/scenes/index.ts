import beach  from "./beach.json";
import room   from "./room.json";
import office from "./office.json";
import type { FindScene } from "../src/app/types";

export const scenes: FindScene[] = [beach, room, office] as FindScene[];
export { beach, room, office };
