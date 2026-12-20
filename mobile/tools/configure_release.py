"""Configure a Flutter-generated Kotlin Android project for explicit release signing.
Never writes keystore passwords into the repository or Gradle files.
"""
from pathlib import Path
import sys

def configure(path: Path) -> None:
    original = path.read_text()
    marker = 'signingConfig = signingConfigs.getByName("debug")'
    anchor = 'android {'
    if original.count(marker) != 1 or original.count(anchor) != 1:
        raise SystemExit("Unexpected Flutter Gradle template; refusing automatic signing configuration.")
    if 'create("release")' in original:
        raise SystemExit("Existing release signing configuration; refusing overwrite.")
    setup = '''android {
    signingConfigs {
        create("release") {
            storeFile = file(requireNotNull(System.getenv("AMANAH_ANDROID_KEYSTORE_PATH")) { "Release keystore path missing" })
            storePassword = requireNotNull(System.getenv("AMANAH_ANDROID_KEY_PASSWORD")) { "Release keystore password missing" }
            keyAlias = requireNotNull(System.getenv("AMANAH_ANDROID_KEY_ALIAS")) { "Release key alias missing" }
            keyPassword = requireNotNull(System.getenv("AMANAH_ANDROID_KEY_PASSWORD")) { "Release key password missing" }
        }
    }
'''
    result = original.replace(anchor,setup,1).replace(marker,'signingConfig = signingConfigs.getByName("release")',1)
    path.write_text(result)

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: configure_release.py FLUTTER_PROJECT_DIR")
    configure(Path(sys.argv[1]) / "android/app/build.gradle.kts")
