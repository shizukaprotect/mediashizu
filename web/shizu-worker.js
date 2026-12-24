/* Copyright (C) 2026 shizukaprotect
 * SPDX-License-Identifier: GPL-3.0-only */
"use strict";
// Shizu'yu arayüzden ayrı bir iş parçacığında çizer; çizim ne kadar sürerse sürsün dokunmatik donmaz.
importScripts("/shizu3d.js");

let scene = null;
let film = null;
let queue = Promise.resolve();
let round = 0; // vazgeçilince artar, bekleyen kareler çizilmez

async function work({ id, start, plate, top, tall, close, shoot, width, height, options, strips }, turn) {
  if (start) {
    const canvas = new OffscreenCanvas(8, 8);
    canvas.addEventListener("webglcontextlost", () => postMessage({ lost: true }));
    scene = new ShizuScene(canvas);
    await scene.prepare(true);
    return postMessage({ id, ok: true });
  }
  if (plate) {
    film = new ShizuFilm(scene, plate, top, tall);
    plate.close();
    return postMessage({ id, ok: true });
  }
  if (close) {
    film?.close();
    film = null;
    return postMessage({ id, ok: true });
  }
  if (shoot) {
    const shot = film && await film.shoot(options, { ...shoot, halt: () => turn !== round });
    if (!shot) return postMessage({ id, ok: false });
    if (shoot.check && film.blank) throw new Error("Kare boş çıktı");
    const image = shot.image?.transferToImageBitmap();
    // Sıkıştırma sürerken sıradaki kare çizilmeye başlar.
    shot.blob.then((blob) => postMessage({ id, ok: Boolean(blob), blob, spent: shot.spent, image }, image ? [image] : []))
      .catch((error) => postMessage({ id, ok: false, error: String(error) }));
    return;
  }
  const { head, spent } = await scene.render(width, height, options, strips, true);
  const image = scene.canvas.transferToImageBitmap();
  postMessage({ id, ok: true, image, head, spent }, [image]);
}

onmessage = ({ data }) => {
  if (data.close) round++;
  const turn = round;
  queue = queue.then(() => work(data, turn)).catch((error) => postMessage({ id: data.id, ok: false, error: String(error) }));
};
