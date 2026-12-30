<h1 align="center">3D Shaxmat · 3D Chess</h1>

<p align="center">
<a href="https://ibrohim-ml.github.io/3DShaxmat/"><img src="docs/card.svg" width="100%" alt="3D shaxmat: tirik tosh haykallar jangi. Bosing va brauzerda o‘ynang. Click to play in your browser." /></a>
</p>

<p align="center">
<a href="https://ibrohim-ml.github.io/3DShaxmat/"><img src="https://img.shields.io/badge/%E2%96%B6%20%20O%E2%80%98ynash%20%C2%B7%20Play%20now-2EA043?style=for-the-badge" alt="O‘ynash · Play now" /></a>
<br>
<sub>Bir bosishda ochiladi: kompyuterda ham, telefonda ham. &nbsp;·&nbsp; One click, on a computer or a phone.</sub>
</p>

Tirik tosh haykallar jang qiladigan 3D shaxmat. Brauzerda ochiladi, hech narsa o‘rnatish shart emas.

*A 3D chess game where living stone statues fight for every square. It runs in the browser, with nothing to install. [English below](#english).*

<table>
<tr>
<td width="50%" align="center"><img src="docs/queen.jpg" alt="Oq farzin qora otni havoga ko‘targan"><br><b>Farzin raqibini havoga ko‘taradi</b><br><sub>The queen lifts her enemy into the air</sub></td>
<td width="50%" align="center"><img src="docs/rook.jpg" alt="Oq rux qora ot ustiga ag‘darilmoqda"><br><b>Rux raqib ustiga ag‘dariladi</b><br><sub>The rook topples onto its enemy</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/moves.jpg" alt="Tanlangan ot va u yura oladigan kataklar"><br><b>Ko‘k katakka yurasiz, qizil raqibni olasiz</b><br><sub>Move to a blue square, capture a red enemy</sub></td>
<td width="50%" align="center"><img src="docs/king.jpg" alt="O‘yin oq shohning yelkasi ortidan ko‘rinmoqda"><br><b>Jangni shohning yonidan kuzating</b><br><sub>Watch the battle from behind your king</sub></td>
</tr>
<tr>
<td width="50%" align="center"><img src="docs/victory.jpg" alt="Oq haykallar qurollarini ko‘tarib turibdi"><br><b>Motdan keyin g‘oliblar qurolini ko‘taradi</b><br><sub>After checkmate the winners raise their weapons</sub></td>
<td width="50%" align="center"><img src="docs/phone.jpg" alt="O‘yinning uchta telefon ekrani"><br><b>Telefonda ham, ovoz bilan ham</b><br><sub>On your phone, and by voice</sub></td>
</tr>
</table>

## Nimalar bor

- **12 xil jang.** Har bir figuraning ikkita hujumi bor: rux raqib ustiga ag‘dariladi, farzin uni havoga ko‘taradi, ot tuyog‘i bilan parchalaydi.
- **Jonli maydon.** O‘yin boshida haykallar uyg‘onadi, jangga boshini burib qaraydi, singanlari taxta yonida uyilib qoladi.
- **Ovoz bilan yurish.** «Ot f3» yoki «piyoda e4» deng, haykal o‘zi yuradi. O‘zbekcha va inglizcha.
- **Ikki rejim.** Kompyuterga qarshi (3 daraja) yoki bitta qurilmada ikki kishi.
- **To‘rtta kamera**, maslahat, yurishni qaytarish, o‘yinni davom ettirish. Kompyuterda ham, telefonda ham.

## Boshqaruv

| Tugma | Vazifasi |
|---|---|
| Bosish | Haykalni, keyin katakni tanlash. Jang paytida: sahnani o‘tkazib yuborish |
| Sichqoncha bilan surish, g‘ildirak | Kamerani aylantirish, yaqinlashtirish |
| Strelkalar, Enter | Klaviatura bilan o‘ynash |
| `V` | Ovoz bilan yurish |
| `H` · `U` · `Esc` | Maslahat · qaytarish · pauza |

Ovozni tanish brauzerning o‘z xizmatida ishlaydi. Chrome’da ovoz Google’ga yuboriladi. O‘yin uni saqlamaydi.

## Kompyuterda ishga tushirish

Node.js 22 yoki undan yangisi kerak.

```bash
npm install
npm run dev
```

---

## English

- **12 battles.** Every piece has two attacks: the rook topples onto its enemy, the queen lifts hers into the air, the knight's horse kicks the stone to pieces.
- **A living field.** Statues wake up when the game starts, turn their heads to watch the fighting, and lie in heaps beside the board once broken.
- **Moves by voice.** Say “knight to f3” or “pawn e4”, in English or Uzbek. Speech recognition is the browser's own service, which in Chrome sends the audio to Google. The game does not store it.
- **Two modes.** Against the computer on three levels, or two players on one device.
- **Four cameras**, hints, undo and saved games, on desktop and phone.

### How it is built

TypeScript, three.js, Rapier physics, GSAP and Stockfish. The statues are not downloaded models: [`scripts/statues.mjs`](scripts/statues.mjs) describes them as mathematical shapes, and [`scripts/sculpt.mjs`](scripts/sculpt.mjs) turns those into jointed, pre-broken GLB files. Every sound is synthesised in [`src/fx/audio.ts`](src/fx/audio.ts).

`src/core` holds the rules and is the only source of truth. The 3D scene just shows it and can be rebuilt from it at any moment, which is why a battle can be skipped at any time.

| Command | What it does |
|---|---|
| `npm run dev` | Development server on port 5178 |
| `npm test` | Unit tests |
| `npm run test:e2e` | Browser tests, needs Google Chrome |
| `npm run build` | Production build in `dist/` |
| `npm run assets:build` | Sculpts the statues again |

## Litsenziya · Licence

Code: [MIT](LICENSE). Stockfish (GPL-3.0) and other third-party parts: [CREDITS.md](CREDITS.md).
