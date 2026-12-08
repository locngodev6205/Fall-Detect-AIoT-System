"""Best-effort ThingsBoard telemetry and bounded two-way PTZ RPC."""
from __future__ import annotations

import json
import logging
import math
import queue
import threading
import time
from collections import OrderedDict
from pathlib import Path
from typing import Any

try:
    import paho.mqtt.client as mqtt
except ImportError:  # pragma: no cover
    mqtt = None

logger = logging.getLogger("annha.edge.client")
REQUEST_PREFIX = "v1/devices/me/rpc/request/"
RESPONSE_PREFIX = "v1/devices/me/rpc/response/"
SENSORS = {"temperature": "C", "humidity": "%", "gas": "ADC"}


def ptz_command(body: Any) -> dict[str, Any]:
    if not isinstance(body, dict) or body.get("method") != "annha_ptz":
        raise ValueError("Phương thức RPC không được hỗ trợ.")
    params = body.get("params")
    if not isinstance(params, dict):
        raise ValueError("Thiếu tham số PTZ.")
    direction = params.get("direction")
    if direction == "CENTER" and set(params) == {"direction"}:
        return {"kind": "ptz_center"}
    step = params.get("degrees")
    if (set(params) != {"direction", "degrees"} or direction not in ("LEFT", "RIGHT", "UP", "DOWN")
            or type(step) is not int or step not in (5, 10, 15)):
        raise ValueError("Chỉ hỗ trợ bốn hướng và bước 5°, 10° hoặc 15°.")
    return {"kind": "ptz_move", "payload": params}


class ThingsBoardPublisher:
    def __init__(self, enabled=False, host="127.0.0.1", port=1883, access_token="",
                 topic="v1/devices/me/telemetry"):
        self.enabled = bool(enabled and access_token and mqtt is not None)
        self.host, self.port, self.access_token = host, int(port), access_token
        self.topic = topic
        self.ptz_handler = None
        self._client = None
        self._connected = False
        self._worker = None
        self._stop = threading.Event()
        self._requests = queue.Queue(maxsize=8)
        self._responses = OrderedDict()
        self._vision = None
        self._sensors = None
        self._alert = ("", "")

    def start(self):
        if not self.enabled or self._client is not None:
            return
        try:
            try:
                client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
            except AttributeError:
                client = mqtt.Client()
            client.username_pw_set(self.access_token)
            client.max_queued_messages_set(16)
            client.on_connect = self._on_connect
            client.on_disconnect = self._on_disconnect
            client.on_message = self._on_message
            client.connect_async(self.host, self.port, keepalive=60)
            self._client = client
            client.loop_start()
            self._worker = threading.Thread(target=self._run, name="thingsboard", daemon=True)
            self._worker.start()
        except Exception:
            logger.exception("[ThingsBoard] Không thể khởi tạo MQTT")
            self.stop()

    def _on_connect(self, client, _u, _f, rc, *_args):
        self._connected = rc == 0 or getattr(rc, "value", None) == 0
        if self._connected:
            client.subscribe(REQUEST_PREFIX + "+", qos=1)
            logger.info("[ThingsBoard] MQTT connected %s:%d", self.host, self.port)
        else:
            logger.warning("[ThingsBoard] MQTT rejected: %s", rc)

    def _on_disconnect(self, *_args):
        self._connected = False

    def _on_message(self, _client, _ud, message):
        request_id = message.topic.removeprefix(REQUEST_PREFIX)
        if (not message.topic.startswith(REQUEST_PREFIX) or not request_id.isascii()
                or not request_id.isdecimal() or len(request_id) > 10 or len(message.payload) > 2048):
            return
        try:
            self._requests.put_nowait((request_id, time.monotonic(), message.payload))
        except queue.Full:
            # Drop overload; ThingsBoard exposes a timeout instead of an untracked execution.
            return

    def _publish(self, topic, payload, qos=0):
        if not self._connected or self._client is None:
            return False
        try:
            return self._client.publish(topic, json.dumps(payload, allow_nan=False), qos=qos).rc == 0
        except Exception as exc:
            logger.debug("[ThingsBoard] MQTT publish: %s", exc)
            return False

    def _serve(self, request_id, received, raw):
        now = time.monotonic()
        while self._responses and (next(iter(self._responses.values()))[0] <= now
                                   or len(self._responses) > 128):
            self._responses.popitem(last=False)
        saved = self._responses.get(request_id)
        if saved:
            response = saved[1]
        else:
            try:
                if now - received > 2.0 or not self._connected:
                    response = {"ok": False, "detail": "Yêu cầu PTZ đã hết hạn."}
                elif self.ptz_handler is None:
                    response = {"ok": False, "detail": "PTZ chưa sẵn sàng."}
                else:
                    response = self.ptz_handler(ptz_command(json.loads(raw)))
            except ValueError as exc:
                response = {"ok": False, "detail": str(exc)}
            except Exception:
                logger.exception("[ThingsBoard] PTZ RPC failed")
                response = {"ok": False, "detail": "Lỗi xử lý lệnh PTZ."}
            self._responses[request_id] = (now + 120, response)
            logger.info("[ThingsBoard] PTZ RPC id=%s ok=%s detail=%s",
                        request_id, response["ok"], response.get("detail"))
        self._publish(RESPONSE_PREFIX + request_id, response, qos=1)

    def publish_vision(self, observed_at, *, online, present=False, score=None, **fields):
        if not self.enabled:
            return
        valid = online and present and score is not None and math.isfinite(score) and 0 <= score <= 1
        if not online:
            state, person_status = "OFFLINE", "UNKNOWN"
        elif not present:
            state, person_status = "NO_PERSON", "NO_PERSON"
        elif not valid:
            state, person_status = "WARMING_UP", "PRESENT"
        else:
            state = "FALL" if fields.pop("is_fall", False) else "NORMAL"
            person_status = "PRESENT"
        fields.pop("is_fall", None)
        self._vision = (time.monotonic(), {
            "observed_at": observed_at, "status": "ONLINE" if online else "OFFLINE",
            "person_present": bool(present and online), "person_status": person_status,
            "ai_state": state, "fall_score_valid": valid,
            **({"fall_prob": score} if valid else {}), **fields,
        })

    def publish_readings(self, readings, observed_at, *, hardware):
        if not self.enabled:
            return
        valid = {}
        for key, item in readings.items():
            value = item.get("value")
            if (hardware and key in SENSORS and item.get("quality") == "valid"
                    and (key != "gas" or item.get("unit") == "ADC")
                    and type(value) in (int, float) and math.isfinite(value)):
                valid["live_" + key] = value
        self._sensors = (time.monotonic(), {
            "sensor_status": "VALID" if len(valid) == len(SENSORS) else
            ("PARTIAL" if valid else ("NO_DATA" if hardware else "DISCONNECTED")),
            "sensor_observed_at": observed_at,
            **{key + "_valid": "live_" + key in valid for key in SENSORS},
            **valid,
        })

    def record_alert(self, kind, observed_at):
        if self.enabled:
            self._alert = (kind, observed_at)

    def _run(self):
        sequence = None
        next_publish = 0.0
        sensor_stamp = None
        while not self._stop.is_set():
            try:
                request = self._requests.get(timeout=0.2)
            except queue.Empty:
                request = None
            if request and not self._stop.is_set():
                self._serve(*request)
            now = time.monotonic()
            if not self._connected or now < next_publish:
                continue
            next_publish = now + 1
            payload = {}
            vision = self._vision
            if vision and vision[0] != sequence and now - vision[0] < 3:
                payload.update(vision[1])
                alert, stamp = self._alert
                payload.update(last_alert_event=alert, last_alert_time=stamp)
                try:
                    raw_temp = Path("/sys/class/thermal/thermal_zone0/temp").read_text()
                    payload["cpu_temp"] = float(raw_temp) / 1000
                except (OSError, ValueError):
                    pass
            sensors = self._sensors
            if sensors and sensors[0] != sensor_stamp and now - sensors[0] < 60:
                payload.update(sensors[1])
            if payload and self._publish(self.topic, payload):
                sequence = vision[0] if vision else None
                sensor_stamp = sensors[0] if sensors else None

    def stop(self):
        self._stop.set()
        if self._worker is not None:
            self._worker.join(timeout=3)
        if self._client is not None:
            self._client.disconnect()
            self._client.loop_stop()
        self._client = None
        self._connected = False
