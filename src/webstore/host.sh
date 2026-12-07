#!/usr/bin/env bash
# Lockbox web store host for Linux and macOS. Same options as host.bat:
#   ./host.sh             menu: pick a mode with the keyboard
#   ./host.sh --detached  start in the background, wait for health, show the links
#   ./host.sh --logs      start if needed, then watch live status and logs
#   ./host.sh --status    show whether it is running and answering
#   ./host.sh --stop      stop the store (the container is kept)
#   ./host.sh --setup     ask again for the settings in .env
set -u
cd "$(dirname "$0")"
PORT=$(sed -n 's/.*"port": *\([0-9]*\).*/\1/p' config.json | head -n1)
TITLE=$(sed -n 's/.*"title": *"\([^"]*\)".*/\1/p' site.json | head -n1)
TITLE=${TITLE:-Lockbox web store}
ENV_FILE=.env
KEYS="REGISTRY REPOSITORY PULL_USER PULL_TOKEN CATALOG_PASSWORD STORE_PASSCODE SESSION_SECRET"
REQUIRED="REGISTRY REPOSITORY CATALOG_PASSWORD STORE_PASSCODE"

fail() { printf '\033[31mX %s\033[0m\n' "$1"; exit 1; }
say() { printf '%s\n' "$1"; }

need_docker() {
  docker version >/dev/null 2>&1 || fail "Docker is not running or not installed. Start Docker and try again."
  docker compose version >/dev/null 2>&1 || fail "Docker Compose is missing. Install the compose plugin and try again."
}
get() { sed -n "s/^$1=//p" "$ENV_FILE" 2>/dev/null | head -n1; }
new_secret() { head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'; }
new_passcode() {
  local w=(amber birch cedar delta ember fjord grove harbor iris juniper kite lumen maple nova orbit pebble quartz river sage tide umber vale willow zephyr)
  echo "${w[RANDOM % 24]}-${w[RANDOM % 24]}-${w[RANDOM % 24]}-$((RANDOM % 900 + 100))"
}
write_env() {
  umask 077
  { echo "# Settings for the web store. Keep this file private."
    for k in $KEYS; do printf '%s=%s\n' "$k" "${V[$k]//$'\n'/}"; done; } > "$ENV_FILE"
}
declare -A V
setup() {
  local all=${1:-0} k missing=""
  for k in $KEYS; do V[$k]=$(get "$k"); done
  [ -n "${V[SESSION_SECRET]}" ] || V[SESSION_SECRET]=$(new_secret)
  for k in $REQUIRED; do [ -n "${V[$k]}" ] || missing="$missing $k"; done
  if [ "$all" = 0 ] && [ -z "$missing" ]; then write_env; return; fi
  if [ ! -t 0 ]; then
    for k in $KEYS; do [ -n "${!k:-}" ] && { [ -z "${V[$k]}" ] || [ "$all" = 1 ]; } && V[$k]=${!k}; done
    [ -n "${V[STORE_PASSCODE]}" ] || V[STORE_PASSCODE]=$(new_passcode)
    missing=""; for k in $REQUIRED; do [ -n "${V[$k]}" ] || missing="$missing $k"; done
    [ -z "$missing" ] || fail "Missing settings:$missing. Set them as environment variables or run ./host.sh in a terminal."
    write_env; return
  fi
  say ""; say "Set up $TITLE"; say "Press Enter to keep the value in brackets. Nothing is shown while you type a password or token."
  while true; do
    read -r -p "Registry [${V[REGISTRY]:-registry-1.docker.io}]: " a; V[REGISTRY]=${a:-${V[REGISTRY]:-registry-1.docker.io}}
    read -r -p "Catalog repository [${V[REPOSITORY]}]: " a; V[REPOSITORY]=${a:-${V[REPOSITORY]}}
    read -r -p "Registry user for a private repository (empty if public) [${V[PULL_USER]}]: " a; V[PULL_USER]=${a:-${V[PULL_USER]}}
    if [ -n "${V[PULL_USER]}" ]; then read -r -s -p "Access token (Enter keeps the saved one): " a; echo; [ -n "$a" ] && V[PULL_TOKEN]=$a; fi
    read -r -s -p "Catalog password (Enter keeps the saved one): " a; echo; [ -n "$a" ] && V[CATALOG_PASSWORD]=$a
    read -r -p "Passcode for visitors (Enter keeps or makes one) [${V[STORE_PASSCODE]}]: " a
    local gen=""; V[STORE_PASSCODE]=${a:-${V[STORE_PASSCODE]}}; [ -n "${V[STORE_PASSCODE]}" ] || { V[STORE_PASSCODE]=$(new_passcode); gen="  (new: write it down, it is shown once)"; }
    say ""; say "Review"
    say "  Registry     ${V[REGISTRY]}"; say "  Repository   ${V[REPOSITORY]}"
    say "  Pull user    ${V[PULL_USER]:-(public)}"; say "  Token        $([ -n "${V[PULL_TOKEN]}" ] && echo saved || echo none)"
    say "  Password     $([ -n "${V[CATALOG_PASSWORD]}" ] && echo saved || echo MISSING)"; say "  Passcode     ${V[STORE_PASSCODE]}$gen"
    missing=""; for k in $REQUIRED; do [ -n "${V[$k]}" ] || missing="$missing $k"; done
    if [ -n "$missing" ]; then say "Still missing:$missing"; continue; fi
    read -r -p "Save these settings? [Y]es, [B]ack to change them, [Q]uit without saving: " a
    case "$a" in [Qq]*) fail "Setup cancelled. Nothing was written." ;; [Bb]*) continue ;; esac
    write_env; say "Saved .env."; return
  done
}
healthy() { curl -fsS -m 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1 || wget -qO- -T 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; }
state() { local id; id=$(docker compose ps -q store 2>/dev/null | head -n1); [ -n "$id" ] && docker inspect -f '{{.State.Status}}' "$id" 2>/dev/null || echo "not created"; }
links() {
  say ""; say "$TITLE is running."; say "  On this computer:  http://127.0.0.1:$PORT/"
  local ips; ips=$( (hostname -I 2>/dev/null || ipconfig getifaddr en0 2>/dev/null) | tr ' ' '\n' | grep -E '^[0-9]+\.' | grep -vE '^(127\.|169\.254\.|172\.1[7-9]\.)')
  if [ -n "$ips" ]; then for ip in $ips; do say "  On your network:   http://$ip:$PORT/"; done; else say "  No network address found."; fi
  say "  Keep it on your local network. Do not forward this port to the internet."
}
start_store() {
  need_docker; setup 0
  say "Starting $TITLE on port $PORT..."
  docker compose up -d --build || fail "docker compose up failed."
  say "Waiting for the store to answer (up to 3 minutes)..."
  for _ in $(seq 1 90); do healthy && { links; return; }; sleep 2; done
  say "The store did not answer in time. Last lines of its log:"; docker compose logs --tail 20 store; exit 1
}
status() { need_docker; local h="not answering"; healthy && h="answering"; say "$TITLE  container: $(state)  health: $h  port: $PORT"; [ "$h" = answering ] && links; return 0; }
stop_store() { need_docker; docker compose stop || fail "docker compose stop failed."; say "$TITLE stopped. Its container and cache are kept."; }
watch_logs() {
  local follow=1 note="" k h rows
  while true; do
    h="not answering"; healthy && h="answering"; rows=$(( $(tput lines 2>/dev/null || echo 30) - 6 ))
    clear
    printf '\033[36m%s  |  container: %s  |  health: %s  |  http://127.0.0.1:%s/\033[0m\n' "$TITLE" "$(state)" "$h" "$PORT"
    printf '[F] %s   [R] restart   [S] stop the store   [Q] leave (keeps running)   service: store\n' "$([ $follow = 1 ] && echo pause || echo follow)"
    [ -n "$note" ] && say "$note"; note=""
    [ $follow = 1 ] && LOG=$(docker compose logs --no-color --tail "$rows" store 2>&1)
    say "------------------------------------------------------------"; printf '%s\n' "${LOG:-}" | tail -n "$rows"
    if read -r -s -n 1 -t 2 k; then
      case "$k" in
        q|Q) clear; say "Left the log view. $TITLE is still $(state)."; return ;;
        f|F) follow=$((1 - follow)) ;;
        r|R) docker compose restart store >/dev/null 2>&1; note="Restarted." ;;
        s|S) docker compose stop >/dev/null 2>&1; note="Stopped. Press Q to leave or R to start again." ;;
      esac
    fi
  done
}
menu() {
  while true; do
    say ""; say "$TITLE (port $PORT)"
    say "  [1] Start in the background and show the links"; say "  [2] Start and watch live status and logs"
    say "  [3] Status"; say "  [4] Stop"; say "  [5] Change the settings"; say "  [Q] Quit"
    read -r -s -n 1 k
    case "$k" in 1) start_store ;; 2) healthy || start_store; watch_logs ;; 3) status ;; 4) stop_store ;; 5) setup 1 ;; q|Q) return ;; esac
  done
}
case "${1:-}" in
  --detached) start_store ;;
  --logs) [ -t 0 ] || fail "The log view needs a terminal. Use --detached instead."; need_docker; healthy || start_store; watch_logs ;;
  --status) status ;;
  --stop) stop_store ;;
  --setup) setup 1 ;;
  "") if [ -t 0 ]; then menu; else start_store; fi ;;
  *) fail "Unknown option $1. Use --detached, --logs, --status, --stop or --setup." ;;
esac
