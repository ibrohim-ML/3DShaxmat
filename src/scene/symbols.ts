import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from 'three';
import type { PieceSymbol } from '../core/events';
import type { Pieces } from './pieces';

const GLYPH: Record<PieceSymbol, string> = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' };

/** Optional chess symbols floating above the statues. */
export class Symbols {
  private materials = new Map<string, SpriteMaterial>();

  apply(pieces: Pieces, on: boolean): void {
    for (const s of pieces.standing) {
      let mark = s.root.getObjectByName('symbol') as Sprite | undefined;
      if (!on) {
        mark?.removeFromParent();
        continue;
      }
      if (!mark) {
        mark = new Sprite(this.material(s.type, s.color));
        mark.name = 'symbol';
        mark.scale.setScalar(0.85);
        mark.position.y = s.height + 0.55;
        mark.renderOrder = 9;
        s.root.add(mark);
      }
    }
  }

  private material(type: PieceSymbol, color: string): SpriteMaterial {
    const key = color + type;
    let m = this.materials.get(key);
    if (m) return m;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = color === 'w' ? '#ece2cd' : '#15161a';
    g.strokeStyle = '#c79a55';
    g.lineWidth = 5;
    g.beginPath();
    g.arc(64, 64, 56, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = color === 'w' ? '#1b1712' : '#ece2cd';
    g.font = '82px "Apple Symbols", "Segoe UI Symbol", "Noto Sans Symbols 2", serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(GLYPH[type] + '\uFE0E', 64, 68);
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    m = new SpriteMaterial({ map, depthTest: false, toneMapped: false, color: 0xe6e6e6 });
    this.materials.set(key, m);
    return m;
  }
}
