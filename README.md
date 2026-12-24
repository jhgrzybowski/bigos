# Bigos

Jedno zdjęcie z tej samej kuchni w każdą Wigilię, 2020–2026.

**Aplikacja:** https://jhgrzybowski.github.io/bigos/

- iPhone: otwórz w Safari, Udostępnij → Do ekranu początkowego.
- Android: to samo w Chrome albo `bigos.apk` z [Releases](https://github.com/jhgrzybowski/bigos/releases/tag/android).
- Natywnie na iOS: `npm i && npm run native && npx cap open ios`, wybierz swój zespół w Signing i uruchom.

## Praca nad kodem

```
npm i
npm run dev
```

`src/photos.ts` trzyma punkty kuchni zaznaczone na każdym zdjęciu. `src/align.ts` wyrównuje według nich perspektywę, a `src/renderer.ts` rysuje przejścia w WebGL2.
