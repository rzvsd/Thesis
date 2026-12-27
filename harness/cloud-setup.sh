#!/usr/bin/env bash
# Cloud setup for Thesis (written by harness; edit only the project part). Safe to run again: finished steps are skipped.
# It never changes code, commits, deletes project files, starts live services or prints key values. On a PC it does nothing.
# Sites to allow in the cloud environment (Network access): none beyond the common list
set -u
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 0
if [ "$(uname -s)" != Linux ] || { [ "${CLAUDE_CODE_REMOTE:-}" != true ] && [ "${HARNESS_CLOUD:-}" != 1 ]; }; then
  echo "cloud-setup: not a cloud session, nothing done"; exit 0
fi
export STATE="$HOME/.cache/harness-cloud/$(basename "$PWD")"; mkdir -p "$STATE"; rm -f "$STATE"/*.missing
export PIP_BREAK_SYSTEM_PACKAGES=1 PIP_DISABLE_PIP_VERSION_CHECK=1 PATH="$HOME/.cargo/bin:$PATH"

# pip_toml <pyproject.toml> [extra...]: installs the packages the file lists, without installing the project itself
pip_toml() {
  python3 -c '
import sys, tomllib
p = tomllib.load(open(sys.argv[1], "rb"))["project"]
print("\n".join(p.get("dependencies", []) + [d for e in sys.argv[2:] for d in p["optional-dependencies"][e]]))' "$@" \
    >"$STATE/requirements.txt" && python3 -m pip install -q -r "$STATE/requirements.txt"
}
# rustup_get: Rust's own installer, checked against its published checksum before it runs
rustup_get() {
  local u=https://static.rust-lang.org/rustup/dist/x86_64-unknown-linux-gnu/rustup-init
  command -v rustup || { cd "$STATE" && curl -sSfO "$u" && curl -sSfO "$u.sha256" &&
    [ "$(sha256sum <rustup-init | cut -d' ' -f1)" = "$(cut -d' ' -f1 rustup-init.sha256)" ] &&
    chmod +x rustup-init && ./rustup-init -y --default-toolchain none &&
    ln -sf "$HOME"/.cargo/bin/{rustup,cargo,rustc} /usr/local/bin/; }
}
export -f pip_toml rustup_get

# step <name> <files that decide it, or -> <check command> <install command>
# Skipped when the check passes and neither the files nor the command changed. Add & to run steps side by side.
step() {
  local id sum
  id=$(echo "$1" | tr -c 'A-Za-z0-9\n' '-')
  # shellcheck disable=SC2086
  sum=$({ echo "$4"; [ "$2" = - ] || cat $2; } 2>/dev/null | sha256sum | cut -d' ' -f1)
  if [ "$(cat "$STATE/$id.done" 2>/dev/null)" = "$sum" ] && bash -c "$3" >/dev/null 2>&1; then echo "  ok: $1 (already there)"; return; fi
  if timeout "${STEP_LIMIT:-900}" bash -c "$4" >"$STATE/$id.log" 2>&1 && bash -c "$3" >>"$STATE/$id.log" 2>&1; then
    echo "$sum" >"$STATE/$id.done"; echo "  ok: $1"
  else echo "$1 (log: $STATE/$id.log)" >"$STATE/$id.missing"; fi
}
# service_up <name> <check command> <start command>: needed in every session, because running programs are not saved
service_up() {
  bash -c "$2" >/dev/null 2>&1 && return
  bash -c "$3" >"$STATE/$1.log" 2>&1
  for _ in 1 2 3 4 5; do bash -c "$2" >/dev/null 2>&1 && return; sleep 2; done
  echo "service $1 (log: $STATE/$1.log)" >"$STATE/$1.missing"
}
# key <NAME> <what does not work without it>: checks only that it is set, never shows it
key() { [ -n "${!1:-}" ] || echo "key $1: $2" >"$STATE/key-$1.missing"; }

# ---- project part ----
step "Deno" - "deno --version" "npm install -g deno@2.1.10" &
step "Node packages" "pnpm-lock.yaml" "test -d node_modules" "corepack enable; corepack pnpm install --frozen-lockfile" &
step "Gradle for the app preview" - "/opt/gradle/bin/gradle --version" "true" &
# Maven Central refuses cloud machines at times (429). Google's copy of it is asked first.
step "Maven mirror" - "test -s $HOME/.gradle/init.d/thesis-mirror.gradle" 'mkdir -p "$HOME/.gradle/init.d" && cat > "$HOME/.gradle/init.d/thesis-mirror.gradle" <<"MIRROR"
def mirror = "https://maven-central.storage-download.googleapis.com/maven2"
beforeSettings { s -> s.pluginManagement.repositories { maven { url mirror }; gradlePluginPortal(); mavenCentral(); google() } }
allprojects { buildscript.repositories { maven { url mirror } }; repositories { maven { url mirror } } }
MIRROR' &
step "Memory for the app preview" - "grep -q Xmx3g $HOME/.gradle/gradle.properties" \
  "mkdir -p $HOME/.gradle && echo 'org.gradle.jvmargs=-Xmx3g -Dfile.encoding=UTF-8' >> $HOME/.gradle/gradle.properties" &
# ---- end of project part ----
wait
if ls "$STATE"/*.missing >/dev/null 2>&1; then echo "cloud-setup: MISSING"; cat "$STATE"/*.missing | sed 's/^/  - /'
else echo "cloud-setup: READY"; fi
exit 0
