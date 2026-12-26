#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
out=../../build/mind-probe
mkdir -p "$out"
npm ci --ignore-scripts --no-fund --no-audit --prefer-offline
../../node_modules/.bin/esbuild probe.js --bundle --target=safari16 --outfile="$out/app.js"
cp index.html "$out/index.html"
swiftc probe.swift -o "$out/probe"
cd "$out"
./probe
