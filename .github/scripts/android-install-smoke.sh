#!/usr/bin/env bash
set -euo pipefail
: "${ANDROID_HOME:?Android SDK not available}"
: "${RUNNER_TEMP:?Runner temp directory not available}"
apk_dir="$(realpath "${1:?Release artifact directory required}")"
cd "$apk_dir"
sha256sum --check SHA256SUMS.txt
sdk_bin="$ANDROID_HOME/cmdline-tools/latest/bin"
if [[ ! -x "$sdk_bin/sdkmanager" || ! -x "$sdk_bin/avdmanager" ]]; then
  sdk_bin=""
  while IFS= read -r candidate; do
    if [[ -x "$candidate/sdkmanager" && -x "$candidate/avdmanager" ]]; then sdk_bin="$candidate"; break; fi
  done < <(find "$ANDROID_HOME/cmdline-tools" -mindepth 2 -maxdepth 2 -type d -name bin 2>/dev/null | sort -Vr)
fi
if [[ -z "$sdk_bin" ]]; then
  # Official Android SDK command-line tools, with the published SHA-256 checksum.
  archive="$RUNNER_TEMP/android-cli.zip"
  curl -fsSL --retry 3 https://dl.google.com/android/repository/commandlinetools-linux-15859902_latest.zip -o "$archive"
  echo "4e4c464f145a7512b57d088ac6c278c03c9eea610886b35a5e0804e74eedf583  $archive" | sha256sum --check -
  unzip -q "$archive" -d "$RUNNER_TEMP/android-cli"
  sdk_bin="$RUNNER_TEMP/android-cli/cmdline-tools/bin"
fi
export PATH="$sdk_bin:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"
echo "SDK manager: $(command -v sdkmanager)"
image="system-images;android-35;google_apis;x86_64"
sdkmanager --sdk_root="$ANDROID_HOME" --install "platform-tools" "emulator" "$image"
[[ -c /dev/kvm ]] || { echo "Runner does not supply KVM acceleration"; exit 1; }
sudo chmod 666 /dev/kvm
export ANDROID_AVD_HOME="$RUNNER_TEMP/amanah-avds"
mkdir -p "$ANDROID_AVD_HOME"
# Explicit hardware profile suppresses the interactive question; verify the AVD.
devices="$(avdmanager list device -c)"
profile="$(printf '%s\n' "$devices" | tr -d '\r' | awk '/^pixel_6$/{found=$0} END{print found}')"
if [[ -z "$profile" ]]; then profile="$(printf '%s\n' "$devices" | tr -d '\r' | awk '/^pixel/{if(!found)found=$0} END{print found}')"; fi
[[ -n "$profile" ]] || { echo 'No Pixel AVD hardware profile available'; exit 1; }
timeout 90 avdmanager create avd --force --name amanah-pilot-test --package "$image" --device "$profile" --path "$ANDROID_AVD_HOME/amanah-pilot-test.avd" </dev/null
test -f "$ANDROID_AVD_HOME/amanah-pilot-test.avd/config.ini"
emulator -list-avds | grep -Fx amanah-pilot-test
emulator_log="$RUNNER_TEMP/amanah-emulator.log"
emulator -avd amanah-pilot-test -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader -accel on > "$emulator_log" 2>&1 &
emulator_pid=$!
cleanup() {
  status=$?
  if [[ "$status" -ne 0 ]]; then
    tail -n 80 "$emulator_log" || true
    timeout 15 adb logcat -d -t 100 2>/dev/null || true
  fi
  timeout 10 adb emu kill >/dev/null 2>&1 || true
  kill "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT
timeout 360 bash -c 'until [[ "$(timeout 10 adb shell getprop sys.boot_completed 2>/dev/null | tr -d "\r" || true)" == 1 ]]; do sleep 5; done'
adb shell input keyevent 82 || true
adb install -r amanah-smart-release.apk | tee installation.txt
grep -Fx Success installation.txt
adb shell pm path id.yayasanamanahummah.amanah_smart | tee -a installation.txt
adb shell am start -W -n id.yayasanamanahummah.amanah_smart/.MainActivity | tee -a installation.txt
grep -F 'Status: ok' installation.txt
sleep 8
pid="$(adb shell pidof id.yayasanamanahummah.amanah_smart | tr -d '\r')"
[[ "$pid" =~ ^[0-9]+([[:space:]][0-9]+)*$ ]] || { echo 'Amanah Smart did not remain running'; exit 1; }
printf 'Application process: %s\n' "$pid" | tee -a installation.txt
echo "Android API 35 emulator installation and launch succeeded." | tee -a installation.txt
printf 'APK SHA-256: %s\n' "$(sha256sum amanah-smart-release.apk | cut -d ' ' -f 1)" | tee -a installation.txt
