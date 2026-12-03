import type { CameraError, CameraErrorCode } from "../types";

const COPY: Record<CameraErrorCode, { message: string; hint: string }> = {
  "permission-denied": {
    message: "Camera permission was blocked.",
    hint: "Click the camera icon in the address bar and allow access, then press Start camera.",
  },
  "no-camera": {
    message: "No camera found.",
    hint: "Plug in or enable a webcam, then press Start camera.",
  },
  "camera-in-use": {
    message: "The camera could not be opened. Another app or tab is probably using it.",
    hint: "Close other apps and browser tabs that use the camera, then try again.",
  },
  constraints: {
    message: "This camera does not support the requested video settings.",
    hint: "Try a different camera, or reload the page and try again.",
  },
  "insecure-context": {
    message: "The browser only allows camera access on secure pages.",
    hint: "Open this page over https:// or on http://localhost, then try again.",
  },
  unsupported: {
    message: "This browser cannot access a camera.",
    hint: "Use a current version of Chrome, Edge, Firefox or Safari.",
  },
  "tracker-load-failed": {
    message: "The eye tracking code could not be loaded.",
    hint: "Check your internet connection, reload the page and try again.",
  },
  "tracker-start-failed": {
    message: "Eye tracking could not start.",
    hint: "Reload the page and try again. If it keeps failing, copy the diagnostics log.",
  },
  disconnected: {
    message: "The camera was disconnected.",
    hint: "Reconnect it (or close other apps using it), then press Start camera.",
  },
  unknown: {
    message: "The camera could not be started.",
    hint: "Reload the page and try again. If it keeps failing, copy the diagnostics log.",
  },
};

/** A CameraError with the standard message and fix for `code`. `detail` is appended to the message when given. */
export function cameraError(code: CameraErrorCode, detail?: string): CameraError {
  const { message, hint } = COPY[code];
  return { code, message: detail && (code === "unknown" || code === "tracker-start-failed") ? `${message} (${detail})` : message, hint };
}

/** The code for a getUserMedia (or WebGazer begin) rejection, by the standard DOMException name. */
export function cameraErrorCodeFromName(name: string): CameraErrorCode {
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return "permission-denied";
    case "SecurityError":
      return "insecure-context";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "no-camera";
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return "camera-in-use";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "constraints";
    default:
      return "unknown";
  }
}

/** Raised by the estimator when start-up fails, carrying a code the runtime can show. */
export class GazeStartError extends Error {
  readonly code: CameraErrorCode;
  constructor(code: CameraErrorCode, detail?: string) {
    super(detail ? `${COPY[code].message} (${detail})` : COPY[code].message);
    this.name = "GazeStartError";
    this.code = code;
  }
}

function nameOf(err: unknown): string {
  if (typeof err === "object" && err !== null && "name" in err) {
    const { name } = err as { name: unknown };
    return typeof name === "string" ? name : "";
  }
  return "";
}

/** Maps any thrown value to a CameraError. */
export function describeCameraError(err: unknown): CameraError {
  if (err instanceof GazeStartError) return cameraError(err.code);
  const code = cameraErrorCodeFromName(nameOf(err));
  const detail = err instanceof Error ? err.message : typeof err === "string" ? err : undefined;
  return cameraError(code, detail);
}

/** "denied" for permission problems, "error" for everything else. */
export function cameraStatusFor(code: CameraErrorCode): "denied" | "error" {
  return code === "permission-denied" || code === "insecure-context" ? "denied" : "error";
}
