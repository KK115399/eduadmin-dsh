#!/bin/sh
# 教育管理文献库 MCP 服务的启动包装器：按优先级寻找可用的 Node 运行时。
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)

if [ -n "${EDUADMIN_NODE:-}" ] && [ -x "$EDUADMIN_NODE" ]; then
  NODE_BIN="$EDUADMIN_NODE"
elif [ -n "${DSH_NODE_EXECUTABLE:-}" ] && [ -x "$DSH_NODE_EXECUTABLE" ]; then
  NODE_BIN="$DSH_NODE_EXECUTABLE"
  export ELECTRON_RUN_AS_NODE=1
else
  NODE_BIN=$(command -v node || true)
fi

if [ -z "${NODE_BIN:-}" ]; then
  echo "edu-library: 找不到 Node 运行时；请设置 EDUADMIN_NODE 环境变量" >&2
  exit 1
fi

exec "$NODE_BIN" "$HERE/server.mjs" "$@"
