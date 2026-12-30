import { Color, Data3DTexture, LinearFilter, MeshStandardMaterial, RedFormat, RepeatWrapping, type IUniform } from 'three';

const NOISE_SIZE = 32;

const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
float sHash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
// One texture read per octave. The eased coordinate hides the linear filter.
float sNoise(vec3 p) {
  vec3 i = floor(p), f = p - i;
  return texture(uNoise, (i + f * f * (3. - 2. * f) + .5) / ${NOISE_SIZE}.).r;
}
float sFbm(vec3 p) { return sNoise(p) * .55 + sNoise(p * 2.13 + 7.1) * .29 + sNoise(p * 4.31 + 3.7) * .16; }
`;

/** Repeating block of random values shared by every stone. */
const noise = (() => {
  const data = new Uint8Array(NOISE_SIZE ** 3);
  let seed = 1337;
  for (let i = 0; i < data.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    data[i] = seed >>> 24;
  }
  const t = new Data3DTexture(data, NOISE_SIZE, NOISE_SIZE, NOISE_SIZE);
  t.format = RedFormat;
  t.minFilter = t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
})();

export interface StoneLook {
  base: number;
  vein: number;
  dust: number;
  broken: number;
  roughness: number;
  grain: number;
  bump: number;
  veinWidth: number;
  scale: number;
}

export const STONE: Record<'marble' | 'basalt' | 'tileLight' | 'tileDark' | 'frame' | 'column' | 'floor', StoneLook> = {
  marble: { base: 0xd6cfc0, vein: 0x968a76, dust: 0x584c3c, broken: 0xefe9dd, roughness: 0.5, grain: 0.16, bump: 0.17, veinWidth: 0.05, scale: 1 },
  basalt: { base: 0x50545f, vein: 0x7a8190, dust: 0x1a1c22, broken: 0x7d828d, roughness: 0.42, grain: 0.26, bump: 0.2, veinWidth: 0.035, scale: 1 },
  tileLight: { base: 0xb9ae99, vein: 0x8d7c62, dust: 0x6b5d49, broken: 0xffffff, roughness: 0.3, grain: 0.16, bump: 0.12, veinWidth: 0.045, scale: 0.7 },
  tileDark: { base: 0x14161b, vein: 0x4c5260, dust: 0x07080a, broken: 0xffffff, roughness: 0.24, grain: 0.35, bump: 0.12, veinWidth: 0.03, scale: 0.7 },
  frame: { base: 0x22211f, vein: 0x3d3932, dust: 0x0d0c0b, broken: 0xffffff, roughness: 0.55, grain: 0.5, bump: 0.5, veinWidth: 0.02, scale: 0.8 },
  floor: { base: 0x4b4640, vein: 0x322e29, dust: 0x14120f, broken: 0xffffff, roughness: 0.72, grain: 0.7, bump: 0.9, veinWidth: 0.02, scale: 0.55 },
  column: { base: 0x5a5043, vein: 0x3b342b, dust: 0x1c1814, broken: 0xffffff, roughness: 0.85, grain: 0.6, bump: 1.1, veinWidth: 0.02, scale: 0.7 },
};

export interface StoneUniforms {
  uGlow: IUniform<Color>;
  uGlowPower: IUniform<number>;
  uFade: IUniform<number>;
  uCrack: IUniform<number>;
}

export type StoneMaterial = MeshStandardMaterial & { userData: { stone: StoneUniforms } };

/**
 * Procedural stone. Vertex colours carry baked data, not colour:
 * r = ambient occlusion, g = edge wear (0.5 is flat), b = freshly broken face.
 */
export function createStone(look: StoneLook, { baked = false, world = false, slabs = false } = {}): StoneMaterial {
  const material = new MeshStandardMaterial({ color: 0xffffff, roughness: look.roughness, metalness: 0, vertexColors: baked }) as StoneMaterial;
  const stone: StoneUniforms = {
    uGlow: { value: new Color(0) },
    uGlowPower: { value: 0 },
    uFade: { value: 1 },
    uCrack: { value: 0 },
  };
  material.userData.stone = stone;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, stone, {
      uNoise: { value: noise },
      uBase: { value: new Color(look.base) },
      uVein: { value: new Color(look.vein) },
      uDust: { value: new Color(look.dust) },
      uBroken: { value: new Color(look.broken) },
      uLook: { value: [look.grain, look.bump, look.veinWidth, look.scale] },
    });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vStone;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vStone = position;
        ${world ? `
        #ifdef USE_INSTANCING
          vStone = (instanceMatrix * vec4(position, 1.)).xyz;
        #else
          vStone = (modelMatrix * vec4(position, 1.)).xyz;
        #endif` : ''}`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vStone;
        uniform vec3 uBase, uVein, uDust, uBroken, uGlow;
        uniform float uGlowPower, uFade, uCrack;
        uniform vec4 uLook;
        float stoneHeight = 0., stoneFresh = 0., stoneCrack = 0.;
        ${NOISE}`,
      )
      .replace(
        '#include <color_fragment>',
        `if (uFade < .995) {
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
          if (dither > uFade) discard;
        }
        vec3 sp = vStone * uLook.w;
        float cloudy = sFbm(sp * 1.7 + 11.);
        float warp = sFbm(sp * 3.1);
        float vein = 1. - smoothstep(0., uLook.z, abs(sNoise(sp * 1.35 + warp * 1.6) - .5));
        float fine = sFbm(sp * 17.);
        vec3 stoneColor = mix(uBase, uVein, vein * .55 + (cloudy - .5) * .5);
        stoneColor *= 1. + (fine - .5) * uLook.x;
        stoneHeight = (fine * .7 + sNoise(sp * 42.) * .3) * uLook.y - vein * .12 * uLook.y;
        ${slabs ? `
        {
          vec2 cell = vStone.xz / vec2(3.1, 2.2);
          float row = floor(cell.y);
          cell.x += .5 * mod(row, 2.) + sHash(vec3(row, 3., 7.)) * .4;
          vec2 id = floor(cell), f = fract(cell);
          vec2 e = min(f, 1. - f) * vec2(3.1, 2.2) + (sNoise(vStone * 2.3) - .5) * .05;
          float joint = smoothstep(.015, .07, min(e.x, e.y));
          float tone = sHash(vec3(id, 1.));
          stoneColor *= mix(.62, 1.18, tone) * mix(.18, 1., joint);
          stoneHeight = stoneHeight * .8 + joint * 1.1 + tone * .2;
        }` : ''}
        ${baked ? `
        float ao = vColor.r, wear = vColor.g;
        stoneFresh = vColor.b;
        stoneColor = mix(uDust, stoneColor, smoothstep(.05, .85, ao));
        stoneColor = mix(stoneColor, uBase * 1.18, smoothstep(.56, .95, wear) * .55 * (1. - stoneFresh));
        stoneColor = mix(stoneColor, uDust, smoothstep(.44, .1, wear) * .45);
        stoneColor = mix(stoneColor, uBroken * (.75 + fine * .5), stoneFresh * .8);
        stoneColor *= mix(.32, 1., ao);
        if (uCrack > 0.) {
          float c = abs(sNoise(vStone * 3.2 + warp * .8) - .5);
          stoneCrack = smoothstep(.045 * uCrack, 0., c) * uCrack;
          stoneColor *= 1. - stoneCrack * .8;
        }` : ''}
        diffuseColor.rgb = stoneColor;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (fine - .5) * .35 + stoneFresh * .35, .08, 1.);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
          float reach = smoothstep(.045, .004, length(px) + length(py));
          vec2 dh = vec2(dFdx(stoneHeight), dFdy(stoneHeight)) * .035 * reach;
          vec3 r1 = cross(py, normal), r2 = cross(normal, px);
          float det = dot(px, r1) * faceDirection;
          vec3 grad = sign(det) * (dh.x * r1 + dh.y * r2);
          vec3 bumped = abs(det) * normal - grad;
          // Slivers have no screen-space area, and normalizing zero would spread NaN through the bloom.
          if (dot(bumped, bumped) > 1e-24) normal = normalize(bumped);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float rim = pow(1. - saturate(dot(normalize(vViewPosition), normal)), 2.6);
        totalEmissiveRadiance += uGlow * uGlowPower * (rim * 1.25 + .035) + uGlow * stoneCrack * 5.;`,
      );
  };
  material.customProgramCacheKey = () => `stone-${baked}-${world}-${slabs}`;
  return material;
}
