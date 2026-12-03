import { toByteArray } from "base64-js";

export type TalkState = "connecting" | "talking" | "idle";
export interface Microphone {
  start(): Promise<void>;
  stop(): Promise<void>;
  addListener(
    name: "onChunk",
    listener: (event: { data: string }) => void,
  ): { remove(): void };
  addListener(
    name: "onStopped",
    listener: (event: { failed: boolean }) => void,
  ): { remove(): void };
}
export interface TalkOptions {
  microphone: Microphone;
  prepare: (signal: AbortSignal) => Promise<void>;
  socket: () => WebSocket;
  change: (state: TalkState, error?: string, renew?: boolean) => void;
}

/** A single explicitly started microphone session; never reconnects/restarts itself. */
export class LiveTalkSession {
  private active = false;
  private socket?: WebSocket;
  private abort = new AbortController();
  private listeners: { remove(): void }[] = [];
  private recording = false;
  private captureStart?: Promise<void>;
  private stopPromise?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;

  constructor(private options: TalkOptions) {}

  async start() {
    if (this.active || this.stopPromise) return;
    this.active = true;
    this.options.change("connecting");
    this.timer = setTimeout(
      () => void this.stop("Không kết nối được loa. Vui lòng thử lại."),
      25000,
    );
    try {
      await this.options.prepare(this.abort.signal);
      if (!this.active) return;
      this.listeners.push(
        this.options.microphone.addListener("onChunk", ({ data }) => {
          if (!this.active || !this.recording) return;
          const bytes = toByteArray(data);
          if (
            bytes.length > 32768 ||
            (this.socket?.bufferedAmount || 0) > 64000
          ) {
            void this.stop("Mạng chậm, đàm thoại đã dừng. Vui lòng thử lại.");
            return;
          }
          if (this.socket?.readyState !== 1) {
            void this.stop("Mất kết nối với loa.");
            return;
          }
          try {
            this.socket.send(bytes.buffer as ArrayBuffer);
          } catch {
            void this.stop("Mất kết nối với loa. Vui lòng thử lại.");
          }
        }),
        this.options.microphone.addListener("onStopped", ({ failed }) => {
          if (this.active)
            void this.stop(
              failed ? "Microphone đã ngắt. Vui lòng thử lại." : undefined,
            );
        }),
      );
      const socket = this.options.socket();
      this.socket = socket;
      socket.onopen = () => {
        console.info("[AnNhaLiveTalk] socket open");
        if (this.active) socket.send(JSON.stringify({ mime: "audio/ogg" }));
      };
      socket.onmessage = (event) => {
        if (!this.active || typeof event.data !== "string") return;
        try {
          const message = JSON.parse(event.data);
          if (message.type === "ready" && !this.captureStart) {
            console.info("[AnNhaLiveTalk] speaker session ready");
            // Native events may reach JS before start() resolves. Forward the
            // initial Ogg headers too; losing them makes the stream undecodable.
            this.recording = true;
            this.captureStart = this.options.microphone.start();
            void this.captureStart
              .then(() => {
                if (!this.active) return;
                this.recording = true;
                if (this.timer) clearTimeout(this.timer);
                this.timer = setTimeout(
                  () => void this.stop(undefined, true),
                  50000,
                );
                this.options.change("talking");
              })
              .catch(
                () =>
                  void this.stop(
                    "Không mở được microphone. Kiểm tra quyền micro rồi thử lại.",
                  ),
              );
          }
        } catch {
          void this.stop("Kết nối đàm thoại không hợp lệ. Vui lòng thử lại.");
        }
      };
      socket.onerror = () =>
        void this.stop("Mất kết nối với loa. Vui lòng thử lại.");
      socket.onclose = (event) => {
        console.info("[AnNhaLiveTalk] socket closed", event.code);
        void this.stop(
          event.code === 1008
            ? "Bạn không còn quyền nói qua loa của camera này."
            : event.code === 1000
              ? undefined
              : "Loa trên thiết bị chưa sẵn sàng hoặc đang được sử dụng.",
        );
      };
    } catch (error) {
      if (this.active)
        await this.stop(
          error instanceof Error ? error.message : "Không mở được đàm thoại.",
        );
    }
  }

  stop(error?: string, renew = false): Promise<void> {
    if (this.stopPromise) return this.stopPromise;
    this.active = false;
    this.abort.abort();
    if (this.timer) clearTimeout(this.timer);
    this.listeners.splice(0).forEach((listener) => listener.remove());
    const socket = this.socket;
    if (socket) {
      socket.onopen = socket.onmessage = socket.onerror = socket.onclose = null;
      try {
        if (socket.readyState === 1)
          socket.send(JSON.stringify({ type: "stop" }));
        socket.close();
      } catch {
        /* Transport may already be gone; microphone cleanup must run. */
      }
    }
    this.stopPromise = (async () => {
      try {
        if (this.captureStart) {
          await this.captureStart.catch(() => {});
          await this.options.microphone.stop().catch(() => {});
        }
      } finally {
        this.recording = false;
        if (renew) this.options.change("idle", undefined, true);
        else this.options.change("idle", error);
      }
    })();
    return this.stopPromise;
  }
}
