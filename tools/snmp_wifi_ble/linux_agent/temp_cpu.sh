#!/usr/bin/env bash
# Leitura da temperatura da CPU em graus Celsius (thermal_zone0/temp vem em milesimos de grau)
set -euo pipefail
FILE="/sys/class/thermal/thermal_zone0/temp"
if [ -r "$FILE" ]; then
  awk '{printf "%.1f\n", $1/1000}' "$FILE"
else
  echo "UNAVAILABLE"
fi
