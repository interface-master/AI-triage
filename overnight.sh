#!/bin/bash
# Runs the next experiments one after another, most useful first. If one fails, the next still starts.
# Answers are saved as they arrive, so running this again carries on where it stopped.
# On a Mac, start it with: caffeinate -i bash overnight.sh
set -o pipefail
results=overnight.txt
[ -f "$results" ] && mv "$results" "overnight-$(date +%Y%m%d-%H%M%S).txt"

run() {
  echo | tee -a "$results"
  echo "##### $* ($(date '+%H:%M'))" | tee -a "$results"
  "$@" 2> >(tee -a overnight-errors.txt >&2) | tee -a "$results" || echo "FAILED. See overnight-errors.txt" | tee -a "$results"
}

# 1. Can a stronger model solve new problems?
run npm run -s new:test -- --seed 8000 --search varied --model gemini-3.5-flash-lite --thinking high --no-lora
# 2. Does the better search help Qwen with new problems?
run npm run -s new:test -- --seed 8000
run npm run -s new:test -- --seed 8000 --search varied
# 3. Does it help or hurt with the problems it already knew?
run npm run -s lora:test -- --model qwen-new --search varied
# 4. How do smaller models do before any training?
run ollama pull qwen3.5:4b
run npm run -s compare -- --model qwen3.5:4b --thinking off --seed 2000
run ollama pull qwen3.5:2b
run npm run -s compare -- --model qwen3.5:2b --thinking off --seed 2000
echo "ALL DONE ($(date '+%H:%M'))" | tee -a "$results"
