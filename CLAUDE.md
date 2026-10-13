# DRONA-SIM – counter-drone training simulator (SIH 2026, Ministry of Defence PS)

## Goal
Browser-based 3D simulator that trains soldiers to detect, track, identify and respond
to drone and swarm threats. Must run fully offline on a normal laptop.

## Stack
- TypeScript + Vite + Three.js
- No backend; store session data in IndexedDB
- Charts for the dashboard: Chart.js
- Keep it simple: no heavy frameworks unless needed

## Features (build in this order, one at a time)
1. 3D scene: terrain, sky, defence post, one drone approaching
2. Drone types: FPV kamikaze (dive), loitering munition (orbit then strike),
   quadcopter (hover + payload drop), swarm (boids), birds (decoys)
3. Operator console: camera view, radar scope (2D), RF detector panel;
   trainee clicks target -> classifies type -> picks response (monitor / jam / shoot)
4. Scenario generator: seeded random, time of day, fog, sensor noise, JSON scenario files
5. Decision-tree scoring: detection time, classification accuracy, correct engagement
6. AAR dashboard: session history, trends per trainee, replay timeline
7. Adaptive difficulty based on past scores

## Rules for working with me
- I am a beginner. Explain what you did in simple words after each step.
- Make small changes and tell me exactly how to run and test them.
- After a feature works, remind me to commit with git.
- Ask before adding new libraries.