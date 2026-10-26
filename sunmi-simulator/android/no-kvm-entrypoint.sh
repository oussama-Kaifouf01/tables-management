#!/bin/bash
set -euo pipefail

python3 - <<'PY'
import os
import re
from pathlib import Path

app_path = Path(os.environ.get("APP_PATH", "/home/androidusr/docker-android"))
source_path = app_path / "cli/src/device/emulator.py"
source = source_path.read_text()

change_permission = '''    def change_permission(self) -> None:
        kvm_path = "/dev/kvm"
        if os.path.exists(kvm_path):
            subprocess.check_call(f"sudo chown 1300:1301 {kvm_path}", shell=True)
            self.logger.info("KVM permission is granted!")
        else:
            os.environ["ANDROID_I_WANT_MY_TCG"] = "yes"
            self.logger.warning("/dev/kvm is absent; using Android software emulation")

'''
source, changed = re.subn(
    r"^    def change_permission\(self\) -> None:.*?(?=^    def deploy\(self\):)",
    change_permission,
    source,
    count=1,
    flags=re.MULTILINE | re.DOTALL,
)
if changed != 1:
    raise SystemExit("Could not patch the upstream KVM startup check")

old_args = 'basic_args = "-gpu swiftshader_indirect -accel on -writable-system -verbose"'
new_args = 'basic_args = "-gpu swiftshader_indirect -accel off -writable-system -verbose"'
if old_args in source:
    source = source.replace(old_args, new_args, 1)
elif new_args not in source:
    raise SystemExit("Could not patch the upstream emulator acceleration mode")

source_path.write_text(source)
PY

exec /home/androidusr/docker-android/mixins/scripts/run.sh
