#!/usr/bin/env python3
"""Provision the AnNhà ThingsBoard resources without replacing existing device configuration."""

import argparse
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

TB_URL = os.getenv("TB_URL", "http://127.0.0.1:8080")
TB_USERNAME = os.getenv("TB_USERNAME", "tenant@thingsboard.org")
TB_PASSWORD = os.getenv("TB_PASSWORD", "tenant")
DEVICE_NAME = os.getenv("DEVICE_ID", "RASPI_ROOM_101")
PROFILE_NAME = "SmartFall_Profile"
RULE_CHAIN_NAME = "SmartFall Rule Chain"
DASHBOARD_TITLE = "AnNhà — AIoT Monitor"
LEGACY_TITLE = "SmartFall AIoT Monitor"
OUT_DIR = Path(__file__).resolve().parent


class TBClient:
    def __init__(self, base_url, username, password):
        self.base_url = base_url.rstrip("/")
        self.token = None
        self.token = self.post("/api/auth/login", {"username": username, "password": password})["token"]

    def request(self, path, data=None):
        headers = {"Content-Type": "application/json"}
        if self.token:
            headers["X-Authorization"] = f"Bearer {self.token}"
        body = json.dumps(data).encode("utf-8") if data is not None else None
        with urllib.request.urlopen(urllib.request.Request(self.base_url + path, data=body, headers=headers),
                                    timeout=15) as response:
            raw = response.read()
            return json.loads(raw) if raw else {}

    def get(self, path):
        return self.request(path)

    def post(self, path, payload):
        return self.request(path, payload)

    def list(self, path):
        page = 0
        while True:
            result = self.get(f"{path}?pageSize=100&page={page}")
            yield from result.get("data", [])
            if not result.get("hasNext"):
                break
            page += 1


def read_template(name):
    return json.loads((OUT_DIR / name).read_text(encoding="utf-8"))


def ensure_device(tb):
    devices = tb.list("/api/tenant/devices")
    device = next((d for d in devices if d["name"] == DEVICE_NAME), None)
    if device:
        return device
    profiles = tb.list("/api/deviceProfiles")
    profile = next((p for p in profiles if p["name"] == PROFILE_NAME), None)
    if not profile:
        chains = tb.list("/api/ruleChains")
        chain = next((r for r in chains if r["name"] == RULE_CHAIN_NAME), None)
        if not chain:
            template = read_template("smartfall_rule_chain.json")
            chain = tb.post("/api/ruleChain", template["ruleChain"])
            tb.post("/api/ruleChain/metadata", {"ruleChainId": chain["id"], **template["metadata"]})
        profile = tb.post("/api/deviceProfile", {
            "name": PROFILE_NAME, "type": "DEFAULT", "transportType": "DEFAULT",
            "provisionType": "DISABLED", "defaultRuleChainId": chain["id"],
            "profileData": {"configuration": {"type": "DEFAULT"},
                            "transportConfiguration": {"type": "DEFAULT"},
                            "provisionConfiguration": {"type": "DISABLED"}},
        })
    device = tb.post("/api/device", {"name": DEVICE_NAME, "type": PROFILE_NAME, "deviceProfileId": profile["id"]})
    token = os.getenv("TB_TOKEN")
    if token:
        credentials = tb.get(f"/api/device/{device['id']['id']}/credentials")
        tb.post("/api/device/credentials", {**credentials, "credentialsType": "ACCESS_TOKEN",
                                           "credentialsId": token, "credentialsValue": None})
    return device


def save_widgets(tb):
    for filename, title, typ, fqn in (
        ("monitor", "AnNhà Camera Monitor", "latest", "annha_camera_monitor"),
        ("ptz", "AnNhà Pan/Tilt", "rpc", "annha_ptz_control"),
    ):
        widget_dir = OUT_DIR / "widgets"
        descriptor = {
            "type": typ, "sizeX": 8, "sizeY": 5, "resources": [],
            "templateHtml": (widget_dir / (filename + ".html")).read_text(encoding="utf-8"),
            "templateCss": (widget_dir / (filename + ".css")).read_text(encoding="utf-8"),
            "controllerScript": (widget_dir / (filename + ".js")).read_text(encoding="utf-8"),
            "defaultConfig": json.dumps({"title": title, "settings": {}, "datasources": []}),
        }
        try:
            widget = tb.get("/api/widgetType?fqn=" + urllib.parse.quote("tenant." + fqn))
        except urllib.error.HTTPError as exc:
            if exc.code != 404:
                raise
            widget = {}
        tb.post("/api/widgetType", {**widget, "fqn": fqn, "name": title, "descriptor": descriptor})


def ensure_dashboard(tb, device_id, *, update=False):
    dashboards = list(tb.list("/api/tenant/dashboards"))
    existing = next((d for d in dashboards if d["title"] == DASHBOARD_TITLE), None)
    legacy = next((d for d in dashboards if d["title"] == LEGACY_TITLE), None)
    if existing and not update:
        return existing
    save_widgets(tb)
    dashboard = read_template("smartfall_dashboard.json")
    for alias in dashboard["configuration"]["entityAliases"].values():
        alias.update(alias=DEVICE_NAME, filter={"type": "singleEntity", "singleEntity":
                                              {"entityType": "DEVICE", "id": device_id}})
    for widget in dashboard["configuration"]["widgets"].values():
        if widget["type"] == "rpc":
            widget["config"]["targetDeviceId"] = device_id
    current = existing or legacy
    if current:
        current = tb.get(f"/api/dashboard/{current['id']['id']}")
    source = current or {}
    return tb.post("/api/dashboard", {**source, **dashboard, "name": DASHBOARD_TITLE})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--update-dashboard", action="store_true", help="Replace widgets of the AnNhà dashboard.")
    args = parser.parse_args()
    tb = TBClient(TB_URL, TB_USERNAME, TB_PASSWORD)
    device = ensure_device(tb)
    dashboard = ensure_dashboard(tb, device["id"]["id"], update=args.update_dashboard)
    print(f"{dashboard['title']} ({dashboard['id']['id']}) for {DEVICE_NAME}")


if __name__ == "__main__":
    main()
