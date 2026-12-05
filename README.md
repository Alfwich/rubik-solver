# Rubik Solver

[Open the live Rubik’s Cube solver](https://alfwich.github.io/rubik-solver/)

Rubik Solver is a React app that renders a 3 × 3 Rubik’s Cube with WebGPU. Choose **Scramble** to mix the cube, then **Solve** to watch the layers turn. Use **Pause** to stop mid-turn or **Previous** and **Next** to animate one move at a time. Drag the timeline to pause and jump to any completed move, then press **Play** to continue. Click and drag the cube with the mouse to rotate it at any point.

To enter your own cube, click a sticker to cycle through white, red, orange, yellow, green, and blue. The six center stickers define the solved face colors. The solver flags any color count above or below nine and keeps invalid arrangements visible while you correct them. **Solve** becomes available when the entered configuration is solvable.

The live app requires a browser and device with WebGPU support.

## Run locally

Clone [Alfwich/rubik-solver](https://github.com/Alfwich/rubik-solver), then run these commands with Node.js 24.

```sh
npm ci
npm run dev
```

Run `npm run build` to create the production build.
