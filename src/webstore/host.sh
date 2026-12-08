#!/usr/bin/env bash
# Lockbox web store host for Linux and macOS. Same options as host.bat:
#   ./host.sh             menu: pick a mode with the keyboard
#   ./host.sh --detached  start in the background, wait for health, show the links
#   ./host.sh --logs      start if needed, then watch live status and logs
#   ./host.sh --status    show whether it is running and answering
#   ./host.sh --stop      stop the store (the container is kept)
#   ./host.sh --setup     ask again for the settings in .env (arrow-key form with live checks;
#                         set LOCKBOX_PLAIN_SETUP=1 for plain line-by-line questions)
#   ./host.sh --validate NAME VALUE  check one setting the way setup does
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
REPO_RE='^[a-z0-9]+([._-][a-z0-9]+)*(/[a-z0-9]+([._-][a-z0-9]+)*)+$'
HOST_RE='^[A-Za-z0-9]([A-Za-z0-9.-]*[A-Za-z0-9])?(:[0-9]{1,5})?$'
# Checks one setting against the others (in V). Prints nothing when it is fine, or what is wrong with it.
check_setting() {
  local k=$1 v=$2
  case "$k" in
    REGISTRY) if [ -z "$v" ]; then echo "Enter the registry host, for example registry-1.docker.io."
              elif ! [[ $v =~ $HOST_RE ]]; then echo "Use a host name with an optional :port, without https:// or a path."; fi ;;
    REPOSITORY) if [ -z "$v" ]; then echo "Enter the catalog repository, for example yourname/catalog."
                elif ! [[ $v =~ $REPO_RE ]]; then echo "Use lowercase owner/name, for example yourname/catalog."; fi ;;
    PULL_USER) case "$v" in *[[:space:]]*) echo "A user name has no spaces." ;; esac ;;
    PULL_TOKEN) [ -n "${V[PULL_USER]:-}" ] && [ -z "$v" ] && echo "A private repository needs an access token." ;;
    CATALOG_PASSWORD) [ -z "$v" ] && echo "Enter the catalog password." ;;
    STORE_PASSCODE) [ "${#v}" -lt 8 ] && echo "Use at least 8 characters, or choose Make a new passcode." ;;
  esac
  return 0
}
setting_problems() {
  local k e
  for k in REGISTRY REPOSITORY PULL_USER PULL_TOKEN CATALOG_PASSWORD STORE_PASSCODE; do
    e=$(check_setting "$k" "${V[$k]:-}"); [ -n "$e" ] && printf '%s: %s\n' "$k" "$e"
  done
  return 0
}
# The arrow-key form needs a terminal that understands cursor movement; anything else gets plain questions.
use_tui() { [ -z "${LOCKBOX_PLAIN_SETUP:-}" ] && [ "${TERM:-dumb}" != dumb ] && [ "$(tput cols 2>/dev/null || echo 0)" -ge 50 ]; }
read_key() {
  local k k2; IFS= read -rsn1 k
  if [ "$k" = $'\e' ]; then IFS= read -rsn2 -t 0.05 k2; k="$k${k2:-}"; fi
  printf '%s' "$k"
}
# Edits one row in place. Every key re-checks the value and shows the result under it.
# Sets FIELD to the new value and returns 0, or returns 1 to leave the row as it was.
read_field() {
  local key=$1 label=$2 hidden=$3 text="" k keep err shown l1 l2 saved fresh=1
  [ "$hidden" = 1 ] || text=${V[$key]:-}
  saved=${V[$key]:-}
  printf '\n\n\033[2A'
  while true; do
    keep=0; [ "$hidden" = 1 ] && [ -z "$text" ] && [ -n "$saved" ] && keep=1
    if [ $keep = 1 ]; then err=""; else err=$(check_setting "$key" "$text"); fi
    if [ "$hidden" = 1 ]; then shown=$(printf '%*s' "${#text}" '' | tr ' ' '*'); else shown=$text; fi
    l1="  $label: $shown"
    if [ $keep = 1 ]; then l2=$'\033[32m  Enter keeps the saved one.\033[0m'
    elif [ -n "$err" ]; then l2=$'\033[33m  ! '"$err"$'\033[0m'
    else l2=$'\033[32m  ok\033[0m'; fi
    printf '\r\033[K%s\n\033[K%s\033[1A\r\033[%dC' "$l1" "$l2" "${#l1}"
    k=$(read_key)
    case "$k" in
      "") printf '\n\n'; [ $keep = 1 ] && return 1; FIELD=$(printf '%s' "$text" | sed 's/^[[:space:]]*//;s/[[:space:]]*$//'); return 0 ;;
      $'\e') printf '\n\n'; return 1 ;;
      $'\x7f'|$'\b') fresh=0; text=${text%?} ;;
      $'\e'*) ;;
      *) if [[ $k == [[:print:]] ]]; then [ $fresh = 1 ] && text=""; fresh=0; text="$text$k"; fi ;;
    esac
  done
}
setup_form() {
  local sel=0 note="" gen=0 n i k r label v shown err bad keys labels
  while true; do
    keys=(REGISTRY REPOSITORY PULL_USER); labels=("Registry" "Catalog repository" "Registry user (empty if public)")
    if [ -n "${V[PULL_USER]}" ]; then keys+=(PULL_TOKEN); labels+=("Access token"); fi
    keys+=(CATALOG_PASSWORD STORE_PASSCODE :new :save :quit)
    labels+=("Catalog password" "Visitor passcode" "Make a new passcode" "Save" "Quit without saving")
    n=${#keys[@]}; [ $sel -ge $n ] && sel=$((n - 1))
    bad=""
    printf '\033[H\033[2J\033[36mSet up %s\033[0m\n' "$TITLE"
    printf '\033[90mUp and Down (or j and k, Tab) choose a row, Enter changes it, Esc quits without saving.\033[0m\n\n'
    for i in $(seq 0 $((n - 1))); do
      r=${keys[$i]}; label=${labels[$i]}
      local mark=" "; [ $i = $sel ] && mark=">"
      if [ "${r:0:1}" = ":" ]; then
        [ "$r" = ":new" ] && echo
        if [ $i = $sel ]; then printf '\033[1m %s [%s]\033[0m\n' "$mark" "$label"; else printf ' %s [%s]\n' "$mark" "$label"; fi
        continue
      fi
      v=${V[$r]:-}
      case "$r" in PULL_TOKEN|CATALOG_PASSWORD) if [ -n "$v" ]; then shown=saved; else shown="not set"; fi ;; *) shown=${v:-(empty)} ;; esac
      [ "$r" = STORE_PASSCODE ] && [ $gen = 1 ] && shown="$shown  (new: write it down)"
      err=$(check_setting "$r" "$v")
      [ -n "$err" ] && bad="$bad, $label"
      if [ $i = $sel ]; then printf '\033[1m %s %-33s %s\033[0m' "$mark" "$label" "$shown"; else printf ' %s %-33s %s' "$mark" "$label" "$shown"; fi
      if [ -n "$err" ]; then printf '   \033[33m! %s\033[0m\n' "$err"; else printf '   \033[32mok\033[0m\n'; fi
    done
    echo
    [ -n "$note" ] && printf '\033[33m%s\033[0m\n' "$note"
    note=""
    k=$(read_key)
    case "$k" in
      $'\e[A'|k|$'\e[Z') sel=$(( (sel - 1 + n) % n )); continue ;;
      $'\e[B'|j|$'\t') sel=$(( (sel + 1) % n )); continue ;;
      $'\e') printf '\033[H\033[2J'; fail "Setup cancelled. Nothing was written." ;;
      "") ;;
      *) continue ;;
    esac
    r=${keys[$sel]}; label=${labels[$sel]}
    case "$r" in
      :new) V[STORE_PASSCODE]=$(new_passcode); gen=1; note="Made a new visitor passcode. Write it down: after saving it is only in .env." ;;
      :quit) printf '\033[H\033[2J'; fail "Setup cancelled. Nothing was written." ;;
      :save)
        if [ -n "$bad" ]; then note="Fix the rows marked ! first: ${bad#, }."; continue; fi
        write_env; printf '\033[H\033[2J'; say "Saved .env."
        [ $gen = 1 ] && say "Visitor passcode: ${V[STORE_PASSCODE]}  (write it down)"
        return ;;
      *)
        printf '\033[90mChange %s. Typing replaces it, Backspace edits it, Enter keeps it, Esc leaves the row as it was.\033[0m\n' "$label"
        local hid=0; case "$r" in PULL_TOKEN|CATALOG_PASSWORD) hid=1 ;; esac
        if read_field "$r" "$label" "$hid"; then V[$r]=$FIELD; [ "$r" = STORE_PASSCODE ] && gen=0; fi
        [ "$r" = PULL_USER ] && [ -z "${V[PULL_USER]}" ] && V[PULL_TOKEN]=""
        ;;
    esac
  done
}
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
    setting_problems | while IFS= read -r e; do printf '\033[33m! %s\033[0m\n' "$e"; done
    write_env; return
  fi
  [ -n "${V[REGISTRY]}" ] || V[REGISTRY]=registry-1.docker.io
  if use_tui; then setup_form; return; fi
  say ""; say "Set up $TITLE"; say "Press Enter to keep the value in brackets. Nothing is shown while you type a password or token."
  while true; do
    read -r -p "Registry [${V[REGISTRY]}]: " a; V[REGISTRY]=${a:-${V[REGISTRY]}}
    read -r -p "Catalog repository [${V[REPOSITORY]}]: " a; V[REPOSITORY]=${a:-${V[REPOSITORY]}}
    read -r -p "Registry user for a private repository (empty if public) [${V[PULL_USER]}]: " a; V[PULL_USER]=${a:-${V[PULL_USER]}}
    if [ -n "${V[PULL_USER]}" ]; then read -r -s -p "Access token (Enter keeps the saved one): " a; echo; [ -n "$a" ] && V[PULL_TOKEN]=$a; else V[PULL_TOKEN]=""; fi
    read -r -s -p "Catalog password (Enter keeps the saved one): " a; echo; [ -n "$a" ] && V[CATALOG_PASSWORD]=$a
    read -r -p "Passcode for visitors (Enter keeps or makes one) [${V[STORE_PASSCODE]}]: " a
    local gen=""; V[STORE_PASSCODE]=${a:-${V[STORE_PASSCODE]}}; [ -n "${V[STORE_PASSCODE]}" ] || { V[STORE_PASSCODE]=$(new_passcode); gen="  (new: write it down, it is shown once)"; }
    say ""; say "Review"
    say "  Registry     ${V[REGISTRY]}"; say "  Repository   ${V[REPOSITORY]}"
    say "  Pull user    ${V[PULL_USER]:-(public)}"; say "  Token        $([ -n "${V[PULL_TOKEN]}" ] && echo saved || echo none)"
    say "  Password     $([ -n "${V[CATALOG_PASSWORD]}" ] && echo saved || echo MISSING)"; say "  Passcode     ${V[STORE_PASSCODE]}$gen"
    local problems; problems=$(setting_problems)
    if [ -n "$problems" ]; then printf '%s\n' "$problems" | sed 's/^/  ! /'; say "Answer again to fix them."; continue; fi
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
  local sel=0 k pick i items=("1|Start in the background and show the links" "2|Start and watch live status and logs" "3|Status" "4|Stop" "5|Change the settings" "Q|Quit")
  while true; do
    say ""; say "$TITLE (port $PORT)"; say "Up and Down choose, Enter runs it, or press the number."
    for i in "${!items[@]}"; do
      if [ "$i" = "$sel" ]; then printf '\033[1m> [%s] %s\033[0m\n' "${items[$i]%%|*}" "${items[$i]#*|}"; else printf '  [%s] %s\n' "${items[$i]%%|*}" "${items[$i]#*|}"; fi
    done
    k=$(read_key); pick=$k
    case "$k" in
      $'\e[A'|k) sel=$(( (sel + 5) % 6 )); printf '\033[9A'; continue ;;
      $'\e[B'|j|$'\t') sel=$(( (sel + 1) % 6 )); printf '\033[9A'; continue ;;
      "") pick=${items[$sel]%%|*} ;;
    esac
    case "$pick" in 1) start_store ;; 2) healthy || start_store; watch_logs ;; 3) status ;; 4) stop_store ;; 5) setup 1 ;; q|Q) return ;; *) printf '\033[9A' ;; esac
  done
}
case "${1:-}" in
  --detached) start_store ;;
  --logs) [ -t 0 ] || fail "The log view needs a terminal. Use --detached instead."; need_docker; healthy || start_store; watch_logs ;;
  --status) status ;;
  --stop) stop_store ;;
  --setup) setup 1 ;;
  --validate) [ $# -ge 2 ] || fail "Use --validate NAME VALUE, for example --validate REPOSITORY yourname/catalog."
    for k in $KEYS; do V[$k]=$(get "$k"); done; V[$2]=${3:-}
    e=$(check_setting "$2" "${3:-}"); if [ -n "$e" ]; then printf '\033[33m%s\033[0m\n' "$e"; exit 1; fi; say ok ;;
  "") if [ -t 0 ]; then menu; else start_store; fi ;;
  *) fail "Unknown option $1. Use --detached, --logs, --status, --stop, --setup or --validate." ;;
esac
