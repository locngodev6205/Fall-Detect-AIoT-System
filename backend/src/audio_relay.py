"""Per-process, authenticated browser-to-device audio relay."""
import asyncio
from contextlib import suppress
import json
import time
from uuid import uuid4

from fastapi import HTTPException, WebSocketDisconnect

MAX_CHUNK = 32 * 1024
MAX_SESSION_BYTES = 1024 * 1024


class AudioRelay:
    def __init__(self, authorize, identify, close, devices, senders, media_sessions, *,
                 viewer_authorization=None, authorization_deadline=None):
        self.authorize = authorize
        self.identify = identify
        self.close = close
        self.devices = devices
        self.senders = senders
        self.media_sessions = media_sessions
        self.replies = {}
        self.viewer_authorization = viewer_authorization
        self.authorization_deadline = authorization_deadline
        self.device_deadlines = {}

    async def _verify_device(self, socket):
        started = time.monotonic()
        camera, _ = await asyncio.to_thread(self.identify, socket)
        deadline = (self.authorization_deadline(started, camera.get("credential_expires_at"))
                    if self.authorization_deadline else None)
        return camera["id"], deadline

    async def _verify_viewer(self, socket, camera_id):
        if self.viewer_authorization is None:
            return await asyncio.to_thread(self.authorize, socket, camera_id, "audio"), None
        started = time.monotonic()
        token, expires_at = await asyncio.to_thread(self.viewer_authorization, socket, camera_id, "audio")
        return token, self.authorization_deadline(started, expires_at)

    async def device(self, socket):
        try:
            camera_id, deadline = await self._verify_device(socket)
        except HTTPException:
            await self.close(socket)
            return
        if camera_id in self.devices:
            await self.close(socket, 1013)
            return
        self.devices[camera_id] = socket
        self.device_deadlines[socket] = deadline
        verifier = None

        async def renew_device():
            await asyncio.sleep(3)
            try:
                while self.devices.get(camera_id) is socket:
                    verified_camera, new_deadline = await self._verify_device(socket)
                    if verified_camera != camera_id or self.devices.get(camera_id) is not socket:
                        break
                    self.device_deadlines[socket] = new_deadline
                    await asyncio.sleep(3)
            except Exception:
                pass
            self.device_deadlines[socket] = 0
            await self.close(socket)

        try:
            await socket.accept()
            if deadline is not None:
                verifier = asyncio.create_task(renew_device())
            while self.devices.get(camera_id) is socket:
                try:
                    reply = await asyncio.wait_for(socket.receive_json(), 3)
                except asyncio.TimeoutError:
                    reply = None
                if deadline is None:
                    verified_camera, _ = await self._verify_device(socket)
                    if verified_camera != camera_id:
                        break
                elif time.monotonic() >= self.device_deadlines.get(socket, 0):
                    break
                if self.devices.get(camera_id) is not socket:
                    break
                pending = self.replies.get(camera_id)
                if pending and pending[0] is socket and isinstance(reply, dict):
                    _, session_id, future = pending
                    if not future.done() and reply.get("session") == session_id:
                        future.set_result(reply.get("type"))
        except (WebSocketDisconnect, RuntimeError, HTTPException, ValueError):
            pass
        finally:
            if verifier:
                verifier.cancel()
                await asyncio.gather(verifier, return_exceptions=True)
            self.device_deadlines.pop(socket, None)
            pending = self.replies.get(camera_id)
            if pending and pending[0] is socket and not pending[2].done():
                pending[2].set_result("unavailable")
            if self.devices.get(camera_id) is socket:
                self.devices.pop(camera_id)
                sender = self.senders.get(camera_id)
                if sender:
                    await self.close(sender, 1011)
            await self.close(socket)

    async def exchange(self, camera_id, peer, session_id, send, expected, timeout):
        if self.devices.get(camera_id) is not peer:
            return False
        reply = asyncio.get_running_loop().create_future()
        self.replies[camera_id] = (peer, session_id, reply)
        try:
            await asyncio.wait_for(send(), timeout)
            return await asyncio.wait_for(reply, timeout) == expected
        finally:
            self.replies.pop(camera_id, None)

    async def browser(self, socket, camera_id):
        try:
            token, deadline = await self._verify_viewer(socket, camera_id)
        except HTTPException:
            await self.close(socket)
            return
        peer = self.devices.get(camera_id)
        if not peer or camera_id in self.senders:
            # Accept only authenticated browsers so the close code reaches the UI.
            await socket.accept()
            await self.close(socket, 1013)
            return
        self.senders[camera_id] = socket
        self.media_sessions[socket] = (token, camera_id, "audio")
        session_id = uuid4().hex
        started = False
        total = 0
        close_code = 1000
        verifier = None

        async def renew_viewer():
            nonlocal deadline
            await asyncio.sleep(3)
            try:
                while socket in self.media_sessions:
                    _, new_deadline = await self._verify_viewer(socket, camera_id)
                    if socket not in self.media_sessions:
                        break
                    deadline = new_deadline
                    await asyncio.sleep(3)
            except Exception:
                pass
            self.media_sessions.pop(socket, None)
            await self.close(socket)

        def valid_session():
            now = time.monotonic()
            peer_deadline = self.device_deadlines.get(peer)
            return (socket in self.media_sessions and self.devices.get(camera_id) is peer
                    and (deadline is None or now < deadline)
                    and (peer_deadline is None or now < peer_deadline))

        try:
            await socket.accept()
            if deadline is not None:
                verifier = asyncio.create_task(renew_viewer())
            async with asyncio.timeout(60):
                metadata = await asyncio.wait_for(socket.receive_json(), 5)
                if not isinstance(metadata, dict) or metadata.get("mime") not in ("audio/webm", "audio/ogg"):
                    close_code = 1003
                    return
                if not valid_session():
                    close_code = 1008
                    return
                started = True
                ready = await self.exchange(camera_id, peer, session_id, lambda: peer.send_json(
                    {"type": "start", "mime": metadata["mime"], "session": session_id}), "ready", 2)
                if not ready or not valid_session():
                    close_code = 1013
                    return
                await socket.send_json({"type": "ready", "protocol": 2})
                while True:
                    data = await asyncio.wait_for(socket.receive(), 3)
                    if data["type"] == "websocket.disconnect":
                        break
                    if data.get("text"):
                        if json.loads(data["text"]) == {"type": "stop"}:
                            break
                        close_code = 1003
                        break
                    chunk = data.get("bytes") or b""
                    total += len(chunk)
                    if not chunk or len(chunk) > MAX_CHUNK or total > MAX_SESSION_BYTES:
                        close_code = 1009
                        break
                    if deadline is None:
                        await self._verify_viewer(socket, camera_id)
                    if not valid_session():
                        close_code = 1008
                        break
                    if not await self.exchange(camera_id, peer, session_id, lambda: peer.send_bytes(chunk),
                                               "received", 0.75):
                        close_code = 1013
                        break
        except HTTPException:
            close_code = 1008
        except (WebSocketDisconnect, RuntimeError, asyncio.TimeoutError, ValueError):
            close_code = 1011
        finally:
            if verifier:
                verifier.cancel()
                await asyncio.gather(verifier, return_exceptions=True)
            try:
                if started:
                    with suppress(Exception):
                        await asyncio.wait_for(peer.send_json({"type": "stop", "session": session_id}), 0.5)
            finally:
                self.senders.pop(camera_id, None)
                self.media_sessions.pop(socket, None)
                await self.close(socket, close_code)
