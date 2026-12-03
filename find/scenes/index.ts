import beach from "./beach.json";
import room from "./room.json";
import office from "./office.json";
import type { FindScene } from "../src/app/types";

const all = [beach, room, office] as FindScene[];

/**
 * Scenes the player can pick. A scene needs at least one target, so the office is left out until
 * its image is replaced and its objects are annotated (see HANDOFF.md).
 */
export const scenes: FindScene[] = all.filter((scene) => scene.objects.some((o) => o.isTarget));
export { beach, room, office };

export function getScene(id: string): FindScene | undefined {
  return scenes.find((s) => s.id === id);
}
