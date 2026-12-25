#!/bin/sh
# Donne un nouveau numéro de version : année, mois, jour, puis rang dans la journée.
cd "$(dirname "$0")/.." || exit 1
d=$(date +%Y.%m.%d); old=$(sed -n "s/.*'\(.*\)'.*/\1/p" js/version.js); n=1
case "$old" in "$d".*) n=$((${old##*.} + 1));; esac
sed -i "s/'.*'/'$d.$n'/" js/version.js; printf '{"v":"%s"}\n' "$d.$n" > version.json; echo "$d.$n"
