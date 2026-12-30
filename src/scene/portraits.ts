import { Box3, Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderTarget, type WebGLRenderer } from 'three';
import type { Color as Side, PieceSymbol } from '../core/events';
import { Statue, type StatueSet } from './statue';

export type Portraits = Record<string, string>;

/** Renders every statue once to a small picture for the interface. Key: colour + type, for example "wk". */
export function paintPortraits(renderer: WebGLRenderer, assets: StatueSet, environment: Scene['environment']): Portraits {
  const W = 192, H = 256, scene = new Scene(), camera = new PerspectiveCamera(20, W / H, 0.1, 50);
  scene.environment = environment;
  scene.environmentIntensity = 0.5;
  const key = new DirectionalLight(0xffe6c0, 5.5), rim = new DirectionalLight(0x9fc0ff, 4);
  key.position.set(-3, 5, 6);
  rim.position.set(5, 4, -5);
  scene.add(key, rim, new HemisphereLight(0xaab6cc, 0x54432f, 1.7));
  const target = new WebGLRenderTarget(W, H, { samples: 4 });
  const pixels = new Uint8Array(W * H * 4), canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d')!, out: Portraits = {};
  const shadows = renderer.shadowMap.enabled, clear = renderer.getClearColor(new Color()), alpha = renderer.getClearAlpha();
  renderer.shadowMap.enabled = false;
  renderer.setClearColor(0, 0);
  for (const side of ['w', 'b'] as Side[]) for (const type of Object.keys(assets) as PieceSymbol[]) {
    const s = new Statue(assets[type], side);
    s.reset('e4');
    s.root.position.set(0, 0, 0);
    s.root.rotation.y = 0.5;
    scene.add(s.root);
    const size = new Box3().setFromObject(s.root).getSize(new Vector3());
    const d = (Math.max(size.y, size.x * (H / W)) * 0.51) / Math.tan((10 * Math.PI) / 180);
    camera.position.set(0, size.y * 0.5 + 0.7, d + 0.8);
    camera.lookAt(0, size.y * 0.48, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, W, H, pixels);
    const image = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const from = ((H - 1 - y) * W + x) * 4, to = (y * W + x) * 4, a = pixels[from + 3] / 255;
      for (let c = 0; c < 3; c++) image.data[to + c] = a ? 255 * Math.min(1, pixels[from + c] / 255 / a) ** (1 / 2.2) : 0;
      image.data[to + 3] = pixels[from + 3];
    }
    g.putImageData(image, 0, 0);
    out[side + type] = canvas.toDataURL('image/webp', 0.9);
    s.root.removeFromParent();
    s.material.dispose();
  }
  renderer.setRenderTarget(null);
  renderer.shadowMap.enabled = shadows;
  renderer.setClearColor(clear, alpha);
  target.dispose();
  return out;
}
