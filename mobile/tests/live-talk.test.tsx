import { LiveTalkSession } from "../src/services/realtime/liveTalk";

function fixture() {
  const listeners: Record<string, (event: any) => void> = {};
  const microphone = {
    start: jest.fn().mockResolvedValue(undefined),
    stop: jest.fn().mockResolvedValue(undefined),
    addListener: jest.fn((name: string, callback: (event: any) => void) => {
      listeners[name] = callback;
      return { remove: () => delete listeners[name] };
    }),
  };
  const socket = {
    readyState: 1,
    bufferedAmount: 0,
    send: jest.fn(),
    close: jest.fn(),
    onopen: null as any,
    onmessage: null as any,
    onclose: null as any,
    onerror: null as any,
  };
  const prepare = jest.fn().mockResolvedValue(undefined);
  const connect = jest.fn(() => socket as unknown as WebSocket);
  const change = jest.fn();
  const talk = new LiveTalkSession({
    microphone,
    prepare,
    socket: connect,
    change,
  });
  return { talk, microphone, socket, change, listeners, prepare, connect };
}
const tick = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

test("microphone starts only after the Pi acknowledges speaker readiness; Ogg chunks stream immediately", async () => {
  const f = fixture();
  await f.talk.start();
  f.socket.onopen();
  expect(f.socket.send).toHaveBeenCalledWith(
    JSON.stringify({ mime: "audio/ogg" }),
  );
  expect(f.microphone.start).not.toHaveBeenCalled();
  f.socket.onmessage({ data: JSON.stringify({ type: "ready", protocol: 2 }) });
  await tick();
  expect(f.change).toHaveBeenLastCalledWith("talking");
  f.listeners.onChunk!({ data: "T2dnUw==" });
  const data = f.socket.send.mock.calls.at(-1)![0];
  expect(Array.from(new Uint8Array(data))).toEqual([79, 103, 103, 83]);
  await f.talk.stop();
  expect(f.microphone.stop).toHaveBeenCalledTimes(1);
  expect(f.listeners).toEqual({});
  expect(f.socket.send).toHaveBeenLastCalledWith(
    JSON.stringify({ type: "stop" }),
  );
});

test("stopping during permission/output setup cannot later open the socket or microphone", async () => {
  const f = fixture();
  let resolve!: () => void;
  f.prepare.mockImplementation(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  const start = f.talk.start();
  await f.talk.stop();
  resolve();
  await start;
  expect(f.connect).not.toHaveBeenCalled();
  expect(f.microphone.start).not.toHaveBeenCalled();
});

test("permission failure never opens a microphone and allows a new explicit session", async () => {
  const f = fixture();
  f.prepare.mockRejectedValue(new Error("Cần quyền micro"));
  await f.talk.start();
  expect(f.connect).not.toHaveBeenCalled();
  expect(f.change).toHaveBeenLastCalledWith("idle", "Cần quyền micro");
});

test("revoked access stops capture and does not reconnect automatically", async () => {
  const f = fixture();
  await f.talk.start();
  f.socket.onmessage({ data: '{"type":"ready"}' });
  await tick();
  f.socket.onclose({ code: 1008 });
  await f.talk.stop();
  expect(f.microphone.stop).toHaveBeenCalledTimes(1);
  expect(f.connect).toHaveBeenCalledTimes(1);
  expect(f.change).toHaveBeenLastCalledWith(
    "idle",
    expect.stringContaining("quyền"),
  );
});

test("stop waits for an in-flight native start then releases it", async () => {
  const f = fixture();
  let resolve!: () => void;
  f.microphone.start.mockImplementation(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  await f.talk.start();
  f.socket.onmessage({ data: '{"type":"ready"}' });
  const stop = f.talk.stop();
  resolve();
  await stop;
  expect(f.microphone.stop).toHaveBeenCalledTimes(1);
  expect(f.change).not.toHaveBeenCalledWith("talking");
});

test("slow network and double stop release microphone once", async () => {
  const f = fixture();
  await f.talk.start();
  f.socket.onmessage({ data: '{"type":"ready"}' });
  await tick();
  f.socket.bufferedAmount = 65000;
  f.listeners.onChunk!({ data: "T2dnUw==" });
  await f.talk.stop();
  await f.talk.stop();
  expect(f.microphone.stop).toHaveBeenCalledTimes(1);
  expect(f.change).toHaveBeenLastCalledWith(
    "idle",
    expect.stringContaining("Mạng chậm"),
  );
});

test("initial Ogg headers are forwarded even if native start promise has not resolved yet", async () => {
  const f = fixture();
  let resolve!: () => void;
  f.microphone.start.mockImplementation(
    () =>
      new Promise<void>((done) => {
        resolve = done;
      }),
  );
  await f.talk.start();
  f.socket.onmessage({ data: '{"type":"ready"}' });
  f.listeners.onChunk!({ data: "T2dnUw==" });
  const data = f.socket.send.mock.calls.at(-1)![0];
  expect(Array.from(new Uint8Array(data))).toEqual([79, 103, 103, 83]);
  resolve();
  await tick();
  await f.talk.stop();
});
