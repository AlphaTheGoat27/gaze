import type { CameraStatus } from "../types";

export type GetUserMedia = (constraints: MediaStreamConstraints) => Promise<MediaStream>;
export type CameraStatusListener = (status: CameraStatus) => void;

export interface CameraManagerOptions {
  getUserMedia?: GetUserMedia;
  constraints?: MediaStreamConstraints;
}

/** Owns the webcam stream lifecycle. Frames are never exposed outside this module's stream handle. */
export class CameraManager {
  private current: CameraStatus = "idle";
  private mediaStream: MediaStream | null = null;
  private readonly listeners = new Set<CameraStatusListener>();
  private cleanupTracks: Array<() => void> = [];
  private readonly getUserMedia: GetUserMedia | undefined;
  private readonly constraints: MediaStreamConstraints;

  constructor(options: CameraManagerOptions = {}) {
    this.getUserMedia = options.getUserMedia;
    this.constraints = options.constraints ?? { video: true };
  }

  get status(): CameraStatus {
    return this.current;
  }

  get stream(): MediaStream | null {
    return this.mediaStream;
  }

  onStatusChange(listener: CameraStatusListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async start(): Promise<void> {
    if (this.current === "active" || this.current === "requesting") return;
    const request = this.getUserMedia ?? this.defaultGetUserMedia();
    if (!request) {
      this.setStatus("error");
      return;
    }
    this.setStatus("requesting");
    try {
      const stream = await request(this.constraints);
      this.mediaStream = stream;
      this.watchTracks(stream);
      this.setStatus("active");
    } catch (err: unknown) {
      const name = err instanceof Error ? err.name : "";
      this.setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
    }
  }

  stop(): void {
    this.release();
    this.setStatus("idle");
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
