import { AdditiveBlending, Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3, type Scene } from 'three';

/** Ring of light that races across the floor. */
export class Wave {
  private mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  private age = 1;
  private duration = 1;
  private reach = 1;

  constructor(scene: Scene) {
    this.mesh = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({
      uniforms: { uColor: { value: new Color() }, uT: { value: 1 } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 vP; uniform vec3 uColor; uniform float uT;
        void main() { float d = length(vP), a = smoothstep(uT - .28, uT, d) * smoothstep(uT + .03, uT, d) * (1. - uT) * 1.8; gl_FragColor = vec4(uColor * a * 2.2, a); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }));
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  fire(at: Vector3, reach: number, duration: number, color: number): void {
    this.mesh.position.set(at.x, 0.03, at.z);
    this.mesh.material.uniforms.uColor.value.set(color);
    Object.assign(this, { age: 0, duration, reach });
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.age += dt;
    const t = this.age / this.duration;
    this.mesh.visible = t < 1;
    this.mesh.scale.setScalar(this.reach);
    this.mesh.material.uniforms.uT.value = 1 - (1 - Math.min(1, t)) ** 2;
  }
}
