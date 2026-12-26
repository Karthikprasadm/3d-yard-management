#!/bin/sh
# Renders the review frames and tiles them.
# Requires POSIX sh + ffmpeg (on Windows, run from Git Bash or WSL).
node tools/shots.mjs .taste-skill/s "$@"
cd .taste-skill/s
ffmpeg -v error -y -i p00.png -i p20.png -i p35.png -i p60.png -i p90.png -i p100.png -filter_complex "xstack=inputs=6:layout=0_0|w0_0|0_h0|w0_h0|0_h0+h1|w0_h0+h1,scale=2000:-1" w.jpg
ffmpeg -v error -y -i m00.png -i m35.png -i m60.png -i m90.png -filter_complex hstack=4 m.jpg
