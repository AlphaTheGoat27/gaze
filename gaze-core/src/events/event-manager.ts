import type { GazeEventPayloadMap } from "../types";
import { TypedEmitter } from "./emitter";

export class GazeEventManager extends TypedEmitter<GazeEventPayloadMap> {}
