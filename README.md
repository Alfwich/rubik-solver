# Cube Lab

[Open the live Rubik’s Cube solver](https://alfwich.github.io/rubik-solver/)

Cube Lab is a React app that renders a 3 × 3 Rubik’s Cube with WebGPU. Choose **Scramble** to mix the cube, then **Solve** to watch every move. Use **Pause**, **Previous**, and **Next** to inspect a step. Drag or swipe to rotate the view at any point.

The live app requires a browser and device with WebGPU support.

## Run locally

Clone [Alfwich/rubik-solver](https://github.com/Alfwich/rubik-solver), then run these commands with Node.js 24.

```sh
npm ci
npm run dev
```

Run `npm run build` to create the production build.
