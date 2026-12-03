import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";
import { useSocket } from "../src/services/realtime/socket";
import { setSession } from "../src/services/api/client";
class Socket {
  static sockets: Socket[] = [];
  onopen: (() => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  close = jest.fn();
  binaryType = "";
  constructor(
    public url: string,
    public protocols: undefined,
    public options: { headers: Record<string, string> },
  ) {
    Socket.sockets.push(this);
  }
}
beforeEach(() => {
  jest.useFakeTimers();
  Socket.sockets = [];
  global.WebSocket = Socket as unknown as typeof WebSocket;
  Object.defineProperty(AppState, "currentState", {
    value: "active",
    configurable: true,
  });
  setSession("private-session", "csrf");
});
afterEach(() => jest.useRealTimers());
test("native socket authenticates with headers and releases connection on unmount", () => {
  const message = jest.fn();
  const { unmount } = renderHook(() => useSocket("/ws/cameras/a", message));
  const socket = Socket.sockets[0]!;
  expect(socket.options.headers.Authorization).toBe("Session private-session");
  expect(socket.url).not.toContain("private-session");
  act(() => socket.onmessage?.({ data: "frame" }));
  expect(message).toHaveBeenCalledWith("frame");
  unmount();
  expect(socket.close).toHaveBeenCalledTimes(1);
  expect(socket.onmessage).toBeNull();
});
test("network closure reconnects with backoff but policy denial stops retries", () => {
  const { result, unmount } = renderHook(() =>
    useSocket("/ws/alerts?home_id=a", () => {}),
  );
  act(() => Socket.sockets[0]!.onclose?.({ code: 1006 }));
  act(() => jest.advanceTimersByTime(1500));
  expect(Socket.sockets.length).toBe(2);
  act(() => Socket.sockets[1]!.onclose?.({ code: 1008 }));
  act(() => jest.advanceTimersByTime(60000));
  expect(Socket.sockets.length).toBe(2);
  expect(result.current).toBe("denied");
  unmount();
});
test("changing cameras closes the old connection before opening another", () => {
  const { rerender, unmount } = renderHook<
    ReturnType<typeof useSocket>,
    { path: string }
  >(({ path }) => useSocket(path, () => {}), {
    initialProps: { path: "/ws/cameras/a" },
  });
  rerender({ path: "/ws/cameras/b" });
  expect(Socket.sockets[0]!.close).toHaveBeenCalledTimes(1);
  expect(Socket.sockets[1]!.url).toContain("/ws/cameras/b");
  unmount();
});
