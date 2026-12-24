/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";
// Shizu'yu arayüzden ayrı bir iş parçacığında çizer; çizim ne kadar sürerse sürsün dokunmatik donmaz.
importScripts("/shizu3d.js");

let scene = null;
let queue = Promise.resolve();

async function work({ id, start, width, height, options, strips }) {
  if (start) {
    const canvas = new OffscreenCanvas(8, 8);
    canvas.addEventListener("webglcontextlost", () => postMessage({ lost: true }));
    scene = new ShizuScene(canvas);
    await scene.prepare(true);
    return postMessage({ id, ok: true });
  }
  const { head, spent } = await scene.render(width, height, options, strips, true);
  const image = scene.canvas.transferToImageBitmap();
  postMessage({ id, ok: true, image, head, spent }, [image]);
}

onmessage = ({ data }) => {
  queue = queue.then(() => work(data)).catch((error) => postMessage({ id: data.id, ok: false, error: String(error) }));
};
