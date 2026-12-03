#!/bin/bash
# Every 15 minutes: check that dsh-finance still has an ESTABLISHED connection
# to Tencent (api.sgroup.qq.com). Restart the service if it is inactive or the
# connection is gone. If DNS resolution fails, skip this round to avoid a
# restart storm.
set -u
SVC=dsh-finance
log() { echo "[$(date '+%F %T')] $*"; }

if ! systemctl is-active --quiet "$SVC"; then
  log "$SVC inactive -> restart"
  systemctl restart "$SVC"
  exit 0
fi

PROCS="/sys/fs/cgroup/system.slice/${SVC}.service/cgroup.procs"
PIDS=$(cat "$PROCS" 2>/dev/null | tr '\n' ' ' | sed 's/ $//')
if [ -z "$PIDS" ]; then
  log "$SVC has no PIDs -> restart"
  systemctl restart "$SVC"
  exit 0
fi

IPS=$(getent ahostsv4 api.sgroup.qq.com 2>/dev/null | awk '{print $1}' | sort -u)
if [ -z "$IPS" ]; then
  log "DNS resolve api.sgroup.qq.com failed; skip this round (no restart)"
  exit 0
fi

CONN=$(ss -tnp state established 2>/dev/null)
FOUND=0
for p in $PIDS; do
  for ip in $IPS; do
    if printf '%s\n' "$CONN" | awk -v pid="pid=$p," -v peer="${ip}:443" 'index($0,pid) && index($0,peer) {f=1} END{exit !f}'; then
      FOUND=1
      break 2
    fi
  done
done

if [ "$FOUND" -eq 1 ]; then
  log "OK: $SVC connected to Tencent (PIDs: $PIDS)"
else
  log "NO Tencent ESTABLISHED for $SVC (PIDs: $PIDS) -> restart"
  systemctl restart "$SVC"
fi
