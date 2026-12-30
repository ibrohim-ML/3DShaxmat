import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Mesh, ShaderMaterial, Vector3, type Object3D, type Scene } from 'three';

const STEPS = 34;

/** Glowing ribbon that follows the edge of a weapon. */
export class Trail {
  private mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private data = new Float32Array(STEPS * 6);
  private source: { node: Object3D; from: Vector3; to: Vector3 } | null = null;
  private filled = 0;
  private a = new Vector3();
  private b = new Vector3();

  constructor(scene: Scene) {
    const g = new BufferGeometry(), along = new Float32Array(STEPS * 4), index: number[] = [];
    for (let i = 0; i < STEPS; i++) {
      along.set([i / (STEPS - 1), 0, i / (STEPS - 1), 1], i * 4);
      if (i) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    }
    g.setAttribute('position', new BufferAttribute(this.data, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('uv', new BufferAttribute(along, 2));
    g.setIndex(index);
    this.mesh = new Mesh(g, new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uPower: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 vUv; uniform vec3 uColor; uniform float uPower; void main() { float a = pow(max(0., 1. - vUv.x), 1.6) * smoothstep(0., .75, vUv.y) * uPower; gl_FragColor = vec4(uColor * a * 2.4 + vec3(1.) * a * smoothstep(.88, 1., vUv.y), a); }',
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    scene.add(this.mesh);
  }

  start(node: Object3D, from: Vector3, to: Vector3, color: number): void {
    this.source = { node, from, to };
    this.filled = 0;
    this.mesh.material.uniforms.uColor.value.set(color);
    this.mesh.material.uniforms.uPower.value = 0.6;
  }

  stop(): void {
    this.source = null;
  }

  clear(): void {
    this.source = null;
    this.mesh.material.uniforms.uPower.value = 0;
  }

  update(dt: number): void {
    const power = this.mesh.material.uniforms.uPower;
    this.mesh.visible = power.value > 0.01;
    if (!this.source) {
      power.value *= Math.exp(-dt * 6);
      return;
    }
    const { node, from, to } = this.source;
    node.updateWorldMatrix(true, false);
    this.a.copy(from).applyMatrix4(node.matrixWorld);
    this.b.copy(to).applyMatrix4(node.matrixWorld);
    this.data.copyWithin(6, 0, (STEPS - 1) * 6);
    this.data.set([this.a.x, this.a.y, this.a.z, this.b.x, this.b.y, this.b.z], 0);
    if (this.filled === 0) for (let i = 1; i < STEPS; i++) this.data.copyWithin(i * 6, 0, 6);
    this.filled++;
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
