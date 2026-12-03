import type { DiagnosticSink } from "../diagnostics/diagnostics-log";
import type { CameraError, CameraStatus } from "../types";
import { cameraError, cameraStatusFor, describeCameraError } from "./camera-error";

export type GetUserMedia = (constraints: MediaStreamConstraints) => Promise<MediaStream>;
export type CameraStatusListener = (status: CameraStatus) => void;

export interface CameraManagerOptions {
  getUserMedia?: GetUserMedia;
  constraints?: MediaStreamConstraints;
  /** Records lifecycle events (permission result, stream active, errors). */
  diagnostics?: DiagnosticSink;
}

/**
 * Owns the webcam stream lifecycle. Frames are never exposed outside this module's stream handle.
 * start() is idempotent: callers that arrive while a request is pending share it, so only one
 * getUserMedia call is open at a time. stop() while a request is pending cancels it and releases the
 * stream when it arrives.
 */
export class CameraManager {
  private current: CameraStatus = "idle";
  private lastError: CameraError | null = null;
  private mediaStream: MediaStream | null = null;
  private readonly listeners = new Set<CameraStatusListener>();
  private cleanupTracks: Array<() => void> = [];
  private readonly getUserMedia: GetUserMedia | undefined;
  private readonly constraints: MediaStreamConstraints;
  private sink: DiagnosticSink | undefined;
  /** Bumped by stop(); a pending request that finds a newer value is stale and discards its stream. */
  private generation = 0;
  private pending: { generation: number; promise: Promise<void> } | null = null;

  constructor(options: CameraManagerOptions = {}) {
    this.getUserMedia = options.getUserMedia;
    this.constraints = options.constraints ?? { video: true };
    this.sink = options.diagnostics;
  }

  get status(): CameraStatus {
    return this.current;
  }

  get stream(): MediaStream | null {
    return this.mediaStream;
  }

  /** Why the last start() failed or the camera was lost. null while idle, requesting or active. */
  get error(): CameraError | null {
    return this.lastError;
  }

  /** Where to send diagnostics (the runtime sets this when it is given a ready-made manager). */
  setDiagnostics(sink: DiagnosticSink | undefined): void {
    this.sink = sink;
  }

  onStatusChange(listener: CameraStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  start(): Promise<void> {
    if (this.current === "active") return Promise.resolve();
    if (this.pending && this.pending.generation === this.generation) return this.pending.promise;
    const generation = this.generation;
    const promise = this.open(generation).finally(() => {
      if (this.pending?.promise === promise) this.pending = null;
    });
    this.pending = { generation, promise };
    return promise;
  }

  stop(): void {
    this.generation++;
    this.release();
    this.lastError = null;
    this.setStatus("idle");
  }

  private async open(generation: number): Promise<void> {
    this.lastError = null;
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      this.fail("insecure-context", "window.isSecureContext is false");
      return;
    }
    const request = this.getUserMedia ?? this.defaultGetUserMedia();
    if (!request) {
      this.fail("unsupported", "navigator.mediaDevices.getUserMedia is missing");
      return;
    }
    this.setStatus("requesting");
    this.sink?.("camera", "requesting camera permission");
    try {
      const stream = await request(this.constraints);
      if (generation !== this.generation) {
        // stop() was called while the browser was asking: do not keep the camera open.
        for (const track of stream.getTracks()) track.stop();
        this.sink?.("camera", "stream discarded (stopped while starting)");
        return;
      }
      this.mediaStream = stream;
      this.watchTracks(stream);
      this.setStatus("active");
      this.sink?.("camera", "stream active", `${stream.getTracks().length} track(s)`);
    } catch (err: unknown) {
      if (generation !== this.generation) return;
      const described = describeCameraError(err);
      const name = err instanceof Error ? err.name : "unknown";
      this.fail(described.code, `getUserMedia rejected: ${name}${err instanceof Error && err.message ? `: ${err.message}` : ""}`);
    }
  }

  private fail(code: CameraError["code"], detail: string): void {
    this.lastError = cameraError(code);
    this.sink?.("camera", "camera failed", detail, code);
    this.setStatus(cameraStatusFor(code));
  }

  private defaultGetUserMedia(): GetUserMedia | null {
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
    return (c) => navigator.mediaDevices.getUserMedia(c);
  }

  private watchTracks(stream: MediaStream): void {
    for (const track of stream.getTracks()) {
      const onEnded = (): void => {
        if (this.current !== "active") return;
        this.release();
        this.lastError = cameraError("disconnected");
        this.sink?.("camera", "camera track ended", undefined, "disconnected");
        this.setStatus("disconnected");
      };
      track.addEventListener("ended", onEnded);
      this.cleanupTracks.push(() => track.removeEventListener("ended", onEnded));
    }
  }

  private release(): void {
    for (const cleanup of this.cleanupTracks) cleanup();
    this.cleanupTracks = [];
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) track.stop();
      this.mediaStream = null;
    }
  }

  private setStatus(status: CameraStatus): void {
    if (status === this.current) return;
    this.current = status;
    for (const l of [...this.listeners]) l(status);
  }
}
