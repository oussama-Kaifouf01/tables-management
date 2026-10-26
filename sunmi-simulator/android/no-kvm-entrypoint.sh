#!/bin/bash
set -euo pipefail

python3 - <<'PY'
import os
import re
import shutil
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

boot_check = 'booting_cmd, "1", 60, self.interval_waiting)'
long_boot_check = 'booting_cmd, "1", 300, self.interval_waiting)'
if boot_check in source:
    source = source.replace(boot_check, long_boot_check, 1)
elif long_boot_check not in source:
    raise SystemExit("Could not extend the upstream Android boot wait")

old_args = 'basic_args = "-gpu swiftshader_indirect -accel on -writable-system -verbose"'
new_args = 'basic_args = "-gpu swiftshader_indirect -accel off -writable-system -verbose"'
if old_args in source:
    source = source.replace(old_args, new_args, 1)
elif new_args not in source:
    raise SystemExit("Could not patch the upstream emulator acceleration mode")

source_path.write_text(source)

config_path = app_path.parent / "emulator/config.ini"
if config_path.is_file():
    config = config_path.read_text().splitlines()
    overrides = {
        "hw.lcd.width": "720",
        "hw.lcd.height": "1440",
        "hw.lcd.density": "320",
        "skin.path": "_no_skin",
    }
    for key, value in overrides.items():
        prefix = f"{key}="
        matches = [i for i, line in enumerate(config) if line.startswith(prefix)]
        if matches:
            config[matches[0]] = f"{key}={value}"
            for i in reversed(matches[1:]):
                config.pop(i)
        else:
            config.append(f"{key}={value}")
    config_path.write_text("\n".join(config) + "\n")

cleared_locks = 0
for lock_root in (app_path.parent / "emulator", app_path.parent / ".android/avd"):
    if not lock_root.exists():
        continue
    for lock in lock_root.rglob("*.lock"):
        if lock.is_dir():
            shutil.rmtree(lock)
        elif lock.is_file():
            lock.unlink()
        cleared_locks += 1
print(f"Cleared {cleared_locks} stale Android emulator lock files")
PY

exec /home/androidusr/docker-android/mixins/scripts/run.sh
