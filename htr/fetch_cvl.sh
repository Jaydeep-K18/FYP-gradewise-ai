#!/usr/bin/env bash
# Resumable download of the CVL database (CC BY-NC 4.0, Zenodo record 1492267), verified by MD5.
cd "$(dirname "$0")/data/public/cvl"
URL="https://zenodo.org/records/1492267/files/cvl-database-1-1.zip?download=1"
MD5=9cf3cdcd177f1ff26ac5c085382e5b4f
for i in $(seq 1 200); do
  curl -sS -L -C - --retry 3 --speed-time 60 --speed-limit 10000 -o cvl-database-1-1.zip "$URL"
  if [ "$(md5sum cvl-database-1-1.zip | cut -d' ' -f1)" = "$MD5" ]; then echo "CVL_OK $(date +%T)"; exit 0; fi
  echo "attempt $i: $(stat -c %s cvl-database-1-1.zip) bytes $(date +%T)"; sleep 3
done
echo CVL_FAILED
