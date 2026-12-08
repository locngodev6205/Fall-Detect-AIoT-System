import json
import sys
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from edge.client import thingsboard as tb
from edge.sensors.arduino_bridge import ArduinoBridge
from edge.tracking.pan_tilt_tracker import PanTiltTracker


class ThingsBoardTests(unittest.TestCase):
    def setUp(self):
        with patch.object(tb, "mqtt", Mock()):
            self.pub = tb.ThingsBoardPublisher(True, access_token="test")
        self.pub._connected = True
        self.pub._client = Mock()
        self.pub._client.publish.return_value.rc = 0

    def test_pose_missing_is_not_zero_probability(self):
        for online, present, state in ((True, False, "NO_PERSON"), (True, True, "WARMING_UP"),
                                        (False, False, "OFFLINE")):
            self.pub.publish_vision("now", online=online, present=present)
            snapshot = self.pub._vision[1]
            self.assertEqual(snapshot["ai_state"], state)
            self.assertFalse(snapshot["fall_score_valid"])
            self.assertNotIn("fall_prob", snapshot)
        self.pub.publish_vision("now", online=True, present=True, score=0.0)
        self.assertEqual(self.pub._vision[1]["fall_prob"], 0.0)
        self.assertEqual(self.pub._vision[1]["ai_state"], "NORMAL")

    def test_mock_sensors_and_ppm_do_not_publish(self):
        data = {"temperature": {"value": 24, "quality": "valid"},
                "gas": {"value": 80, "quality": "valid", "unit": "ppm"}}
        self.pub.publish_readings(data, "now", hardware=False)
        self.assertEqual(self.pub._sensors[1]["sensor_status"], "DISCONNECTED")
        self.assertNotIn("live_temperature", self.pub._sensors[1])
        self.pub.publish_readings(data, "now", hardware=True)
        self.assertEqual(self.pub._sensors[1]["live_temperature"], 24)
        self.assertNotIn("live_gas", self.pub._sensors[1])

    def test_worker_owns_rpc_and_deduplicates(self):
        p = self.pub
        p.ptz_handler = Mock(return_value={"ok": True})
        for _ in range(2):
            p._on_connect(p._client, None, None, 0)
            p._on_disconnect()
        p._on_connect(p._client, None, None, 0)
        self.assertEqual(p._client.subscribe.call_count, 3)
        p._client.subscribe.assert_called_with(tb.REQUEST_PREFIX + "+", qos=1)
        message = SimpleNamespace(topic=tb.REQUEST_PREFIX + "7",
            payload=b'{"method":"annha_ptz","params":{"direction":"LEFT","degrees":5}}')
        p._on_message(p._client, None, message)
        p.ptz_handler.assert_not_called()
        p._serve(*p._requests.get_nowait())
        p._serve("7", time.monotonic(), message.payload)
        p.ptz_handler.assert_called_once()
        self.assertEqual(p._client.publish.call_count, 2)

    def test_invalid_or_expired_request_never_executes(self):
        self.pub.ptz_handler = Mock()
        cases = [(0, b'{"method":"annha_ptz","params":{"direction":"UP","degrees":true}}'),
                 (3, b'{"method":"annha_ptz","params":{"direction":"CENTER"}}'),
                 (0, b'{"method":"legacy","params":{"direction":"CENTER"}}')]
        for i, (age, raw) in enumerate(cases):
            self.pub._serve(str(i), time.monotonic() - age, raw)
            response = json.loads(self.pub._client.publish.call_args.args[1])
            self.assertFalse(response["ok"])
        self.pub.ptz_handler.assert_not_called()

    def test_every_ptz_command_requires_serial_ack(self):
        bridge = ArduinoBridge(timeout=0.03)
        tracker = PanTiltTracker(bridge)
        transport = Mock()

        def acknowledge(data):
            bridge._reply_queue.put("OK " + data.decode("ascii").strip())

        with patch.object(bridge, "_serial", transport), patch.object(bridge, "_connected_port", "fake"):
            for direction in ("LEFT", "RIGHT", "UP", "DOWN", "CENTER"):
                with self.subTest(direction=direction):
                    params = {"direction": direction}
                    if direction != "CENTER":
                        params["degrees"] = 5
                    command = tb.ptz_command({"method": "annha_ptz", "params": params})
                    transport.write.side_effect = acknowledge
                    result = tracker.execute_verified_ptz(command)
                    self.assertTrue(result["ok"])
                    self.assertTrue(30 <= result["pan"] <= 150)
                    self.assertTrue(45 <= result["tilt"] <= 135)
                    raw = transport.write.call_args.args[0]
                    if direction == "CENTER":
                        self.assertEqual(raw, b"CENTER\n")
                    else:
                        self.assertRegex(raw, rb"^MOVE -?\d+ -?\d+\n$")
                    transport.write.side_effect = None
                    with self.assertRaisesRegex(ValueError, "không ACK"):
                        tracker.execute_verified_ptz(command)
        self.assertFalse(tracker.execute_verified_ptz({"kind": "ptz_center"})["ok"])
