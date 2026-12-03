/** Design tokens as Cesium CSS colour strings. Values mirror tailwind.config.ts (.kiro/steering/ui-and-design.md). */
export const PALETTE = {
  accent: "#4f6ef7",
  success: "#4ff79a",
  warning: "#f7c94f",
  white: "#f0f0ff",
} as const;

/** Compass heading 0 = north. The paper airplane model's nose points along glTF +Z, which Cesium maps to its forward axis. */
export const MODEL_HEADING_OFFSET_DEG = 0;