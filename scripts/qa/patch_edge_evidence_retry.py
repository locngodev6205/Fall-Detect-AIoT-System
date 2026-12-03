"""Run on the Pi: sudo python3 patch_edge_evidence_retry.py /opt/annha/current."""
import re
import shutil
import sys
from pathlib import Path

root = Path(sys.argv[1] if len(sys.argv) > 1 else '/opt/annha/current')
candidates = [root/'edge/client/device_client.py', root/'fall_detect/edge/client/device_client.py']
path = next((p for p in candidates if p.is_file()), None)
if path is None:
    raise SystemExit('No edge/client/device_client.py found; no changes made.')
source = path.read_text()
if '_telemetry_evidence' not in source:
    raise SystemExit('Installed Pi code lacks telemetry image association. Update the edge release first; no changes made.')
pattern = r'(self\._outbox_images\.append\(\(jpeg, event_id, filename, time\.monotonic\(\) \+ )300(\)\))'
changed, count = re.subn(pattern, r'\g<1>1800\2', source)
if count != 1:
    if 'time.monotonic() + 1800' in source:
        print('Evidence retry already retains original images for 30 minutes.')
        raise SystemExit(0)
    raise SystemExit('Unrecognized source version; no changes made.')
compile(changed, str(path), 'exec')
backup = path.with_name(path.name + '.before-evidence-retry.bak')
if not backup.exists():
    shutil.copy2(path, backup)
path.write_text(changed)
print('Updated:', path)
print('Backup:', backup)
print('Original event images retained for retry up to 30 minutes. Restart annha-edge to apply.')
