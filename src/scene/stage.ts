import {
  BackSide, BoxGeometry, Color, FogExp2, HalfFloatType, Mesh, MeshBasicMaterial, NoToneMapping,
  PCFShadowMap, PerspectiveCamera, PMREMGenerator, Scene, SRGBColorSpace, WebGLRenderer,
} from 'three';
import { BloomEffect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode, VignetteEffect } from 'postprocessing';

export type FrameHandler = (dt: number, time: number) => void;

/** Renderer, camera, post-processing and the frame loop. */
export class Stage {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(38, 1, 0.1, 160);
  readonly renderer: WebGLRenderer;
  /** World speed. Lowered for slow motion. */
  speed = 1;
  private composer: EffectComposer;
  private handlers: FrameHandler[] = [];
  private last = 0;
  private resized: (() => void)[] = [];
  private ratio = Math.min(devicePixelRatio, innerWidth < 800 ? 1.6 : 1.5);
  private pace = { time: 0, frames: 0 };

  constructor(readonly canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, powerPreference: 'high-performance', antialias: false, stencil: false, depth: false });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = NoToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scene.background = new Color(0x050506);
    this.scene.fog = new FogExp2(0x07070a, 0.021);
    this.scene.environment = this.buildEnvironment();
    this.scene.environmentIntensity = 0.42;

    this.composer = new EffectComposer(this.renderer, { frameBufferType: HalfFloatType, multisampling: devicePixelRatio > 1.4 ? 2 : 4 });
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(
      new EffectPass(
        this.camera,
        new BloomEffect({ intensity: 0.9, luminanceThreshold: 0.85, luminanceSmoothing: 0.25, mipmapBlur: true, radius: 0.72 }),
        new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }),
        new VignetteEffect({ offset: 0.22, darkness: 0.72 }),
      ),
    );
    addEventListener('resize', this.resize);
    this.resize();
  }

  get aspect(): number {
    return this.camera.aspect;
  }

  onFrame(handler: FrameHandler): void {
    this.handlers.push(handler);
  }

  onResize(handler: () => void): void {
    this.resized.push(handler);
  }

  start(): void {
    this.renderer.setAnimationLoop((now) => {
      const real = Math.min(0.05, (now - this.last) / 1000 || 0);
      this.last = now;
      const dt = real * this.speed;
      for (const h of this.handlers) h(dt, now / 1000);
      this.composer.render(real);
      this.adapt(real);
    });
  }

  /** Lowers the resolution one step whenever a second of play runs below about 48 frames. */
  private adapt(real: number): void {
    if (real >= 0.05 || document.hidden) return;
    this.pace.time += real;
    if (++this.pace.frames < 60) return;
    const slow = this.pace.time / this.pace.frames > 0.021;
    this.pace = { time: 0, frames: 0 };
    if (!slow || this.ratio <= 0.85) return;
    this.ratio = Math.max(0.85, this.ratio - 0.15);
    this.resize();
  }

  private resize = (): void => {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(this.ratio);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    for (const r of this.resized) r();
  };

  /** A dark room with a few warm and cool panels, so polished stone has something to reflect. */
  private buildEnvironment() {
    const room = new Scene();
    const box = new BoxGeometry();
    room.add(new Mesh(new BoxGeometry(20, 12, 20), new MeshBasicMaterial({ color: 0x0b0b0e, side: BackSide })));
    const panel = (color: number, power: number, p: [number, number, number], s: [number, number, number]) => {
      const m = new Mesh(box, new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }));
      m.position.set(...p);
      m.scale.set(...s);
      room.add(m);
    };
    panel(0xffe2b8, 9, [0, 5.8, 0], [5, 0.2, 5]);
    for (const x of [-9, 9]) for (const z of [-7, 7]) panel(0xff8a3c, 10, [x, 0, z], [0.6, 2.4, 0.6]);
    panel(0x7f8896, 1.0, [0, 2, -9.8], [9, 5, 0.2]);
    panel(0x7f8896, 1.0, [0, 2, 9.8], [9, 5, 0.2]);
    const pmrem = new PMREMGenerator(this.renderer);
    const { texture } = pmrem.fromScene(room, 0.03);
    pmrem.dispose();
    return texture;
  }
}

