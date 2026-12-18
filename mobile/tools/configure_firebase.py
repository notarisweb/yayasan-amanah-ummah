"""Generate native Android Firebase resources and their matching Dart configuration."""
import json
import re
import sys
from pathlib import Path

PACKAGE = "id.yayasanamanahummah.amanah_smart"
PROJECT = "amanah-smart"
APP_ID = "1:44891122471:android:a36d728bdf311928ba5702"
SENDER = "44891122471"
GOOGLE_SERVICES_VERSION = "4.6.0"
PLUGIN_ID = "com.google.gms.google-services"

def add_plugin(path, *, versioned):
    text = path.read_text()
    if PLUGIN_ID in text:
        raise ValueError("Google services plugin already present; inspect the generated Gradle template.")
    # Insert directly after the Android plugin declaration; preserve ordering of Flutter's loader.
    pattern = r'^([ \t]*)id(?:\s*\(\s*["\']com\.android\.application["\']\s*\)|\s+["\']com\.android\.application["\'])[^\n]*$'
    matches = list(re.finditer(pattern, text, re.M))
    if len(matches) != 1:
        raise ValueError("Android application plugin not found uniquely in " + path.name)
    match = matches[0]
    if path.suffix == ".kts":
        declaration = f'id("{PLUGIN_ID}")'
        if versioned:
            declaration += f' version "{GOOGLE_SERVICES_VERSION}" apply false'
    else:
        declaration = f"id '{PLUGIN_ID}'"
        if versioned:
            declaration += f" version '{GOOGLE_SERVICES_VERSION}' apply false"
    updated = text[:match.end()] + "\n" + match[1] + declaration + text[match.end():]
    path.write_text(updated)

def gradle_file(directory, stem):
    for suffix in (".gradle.kts", ".gradle"):
        candidate = directory / (stem + suffix)
        if candidate.is_file():
            return candidate
    raise ValueError("Missing Gradle file: " + stem)

def configure(root):
    source = Path(__file__).resolve().parents[1] / "firebase-client.json"
    config = json.loads(source.read_text())
    if set(config) != {"project_info", "client", "configuration_version"}:
        raise ValueError("Unexpected Firebase client config structure.")
    project = config["project_info"]
    clients = [c for c in config["client"] if c["client_info"]["android_client_info"]["package_name"] == PACKAGE]
    if len(clients) != 1:
        raise ValueError("Firebase config must contain precisely one matching Android app.")
    client = clients[0]
    info = client["client_info"]
    keys = client["api_key"]
    if project["project_id"] != PROJECT or str(project["project_number"]) != SENDER or info["mobilesdk_app_id"] != APP_ID:
        raise ValueError("Firebase project or app does not match Amanah Smart.")
    if len(keys) != 1 or not isinstance(keys[0].get("current_key"), str) or not keys[0]["current_key"].strip():
        raise ValueError("Missing Firebase client API key.")
    android = root / "android"
    add_plugin(gradle_file(android, "settings"), versioned=True)
    add_plugin(gradle_file(android / "app", "build"), versioned=False)
    (android / "app" / "google-services.json").write_text(json.dumps(config, indent=2) + "\n")
    defines = {
        "FIREBASE_PROJECT_ID": PROJECT,
        "FIREBASE_APP_ID": APP_ID,
        "FIREBASE_SENDER_ID": SENDER,
        "FIREBASE_API_KEY": keys[0]["current_key"],
    }
    (root / "firebase-defines.json").write_text(json.dumps(defines, indent=2) + "\n")
    print("Verified Firebase project, sender and Android package; prepared native and Dart configuration.")

if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: configure_firebase.py GENERATED_FLUTTER_PROJECT")
    configure(Path(sys.argv[1]))
