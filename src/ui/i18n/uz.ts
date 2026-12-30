import type { EndReason, MoveEvent, PieceSymbol } from '../../core/events';

const piece: Record<PieceSymbol, string> = { k: 'Shoh', q: 'Farzin', r: 'Rux', b: 'Fil', n: 'Ot', p: 'Piyoda' };
const at = (s: string) => s.toUpperCase();

export const uz = {
  tagline: 'Toshlar uyg‘ondi. Yurish sizdan.',
  loading: 'Haykallar uyg‘onmoqda',
  loadFailed: 'O‘yin yuklanmadi. Internetni tekshirib, sahifani yangilang.',
  noWebgl: 'Brauzeringiz 3D grafikani ko‘rsata olmayapti. Boshqa brauzerda ochib ko‘ring.',
  resume: 'Davom etish',
  versus: 'Kompyuterga qarshi',
  two: 'Ikki o‘yinchi',
  settings: 'Sozlamalar',
  chooseRival: 'Raqibingizni tanlang',
  playAs: 'Qaysi tomonda o‘ynaysiz',
  white: 'Oq',
  black: 'Qora',
  random: 'Tasodifiy',
  back: 'Orqaga',
  begin: 'Boshlash',
  level: { apprentice: 'Shogird', knight: 'Ritsar', master: 'Ustoz' },
  levelNote: {
    apprentice: 'Endi o‘rganyapti va tez-tez adashadi.',
    knight: 'Xatoni kechirmaydi, lekin yengsa bo‘ladi.',
    master: 'Har bir yurishi oldindan o‘ylangan.',
  },
  record: (w: number, l: number, d: number) => `${w} g‘alaba · ${l} mag‘lubiyat · ${d} durang`,
  you: 'Siz',
  whiteSide: 'Oqlar',
  blackSide: 'Qoralar',
  toMove: 'Yurish navbati',
  thinking: 'O‘ylayapti',
  waiting: 'Kutmoqda',
  inCheck: 'Shohga hujum',
  piece,
  moves: (n: number) => (n ? `${n} ta yurish` : 'Yurishi yo‘q'),
  pause: 'Pauza',
  symbols: 'Figura belgilari',
  hint: 'Maslahat',
  undo: 'Qaytarish',
  history: 'Yurishlar',
  noMoves: 'Hali yurish qilinmadi',
  view: { classic: 'Klassik', battle: 'Jang maydoni', top: 'Yuqoridan' },
  skip: 'O‘tkazish uchun bosing',
  promote: 'Piyoda kimga aylansin?',
  continue: 'O‘yinga qaytish',
  resign: 'Taslim bo‘lish',
  toMenu: 'Bosh menyu',
  again: 'Yana o‘ynash',
  review: 'Taxtani ko‘rish',
  engineFailed: 'Kompyuter raqib ishga tushmadi. Ikki o‘yinchi rejimi ishlayveradi.',
  retry: 'Qayta urinish',
  setting: {
    lang: 'Til', sound: 'Tovush', fastBattles: 'Tez jang', turnCamera: 'Navbatda kamera aylansin', symbols: 'Figura belgilari',
  },
  settingNote: { fastBattles: 'Qisqa sahna, kamera joyida qoladi', turnCamera: 'Ikki o‘yinchi rejimida' },
  on: 'Yoniq',
  off: 'O‘chiq',
  close: 'Yopish',
  won: { w: 'Oqlar yutdi', b: 'Qoralar yutdi' },
  youWon: 'G‘alaba',
  youLost: 'Mag‘lubiyat',
  draw: 'Durang',
  reason: {
    checkmate: 'Shoh qilichini tashladi. Mot.',
    stalemate: 'Pat: yurish qolmadi, lekin shohga hujum yo‘q.',
    repetition: 'Bir xil holat uch marta takrorlandi.',
    fifty: 'Ellik yurish davomida hech kim olinmadi.',
    material: 'Mot qilish uchun figuralar yetarli emas.',
    resign: 'Raqib taslim bo‘ldi.',
  } satisfies Record<EndReason, string>,
  youResigned: 'Siz taslim bo‘ldingiz.',
  announce(e: MoveEvent): string {
    if (e.castleRook) return e.castleRook.from[0] === 'h' ? 'Qisqa rokirovka' : 'Uzun rokirovka';
    const base = e.captured
      ? `${piece[e.piece]} ${at(e.captured.square)} dagi ${piece[e.captured.type].toLowerCase()}ni oldi`
      : `${piece[e.piece]} ${at(e.to)} ga yurdi`;
    return e.promotion ? `Piyoda ${piece[e.promotion].toLowerCase()}ga aylandi` : base;
  },
  check: 'Shoh!',
  mate: 'Mot!',
};

export type Dictionary = typeof uz;
