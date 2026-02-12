#!/bin/bash
cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  echo "Installing dependencies..."
  npm install
fi

case "${1:-start}" in
  stop)
    if [ -f .pid ]; then
      kill "$(cat .pid)" 2>/dev/null && rm .pid
      echo "Stopped."
    else
      echo "Not running."
    fi
    ;;
  *)
    if [ -f .pid ] && kill -0 "$(cat .pid)" 2>/dev/null; then
      echo "Already running (PID $(cat .pid))"
      exit 1
    fi
    nohup node server.js "$@" > .log 2>&1 &
    echo $! > .pid
    echo "Started (PID $!) → http://localhost:3000"
    echo "Logs: tail -f $(pwd)/.log"
    ;;
esac
