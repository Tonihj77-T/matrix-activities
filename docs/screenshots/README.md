# Matrix Activities im Browser

[Zurück zur Projektübersicht](../../README.md)

Die Aufnahmen zeigen das Widget in Chromium mit den Testkonten Alice und Bob. Das lokale Gateway verwaltet die Tische und führt die Spielzüge aus. Die Matrix-Anmeldung und die Raummitgliedschaften sind simuliert. Der Katalog zeigt die Grundinstallation ohne externe Spielserver.

## Vom Katalog an den Tisch

| 1. Alice wählt ein Spiel aus. | 2. Bob ist beigetreten. Alice kann starten. |
| --- | --- |
| ![Spielauswahl mit Suche und Kategorien](katalog.png) | ![Beide Plätze sind belegt, der Startknopf ist aktiv](tisch.png) |

| 3. Nach zwölf Zügen ist Alice wieder dran. | 4. In der Lobby kann sie zwischen zwei Partien wechseln. |
| --- | --- |
| ![Vier in einer Reihe mit zwölf Spielsteinen](connect4.png) | ![Laufende Tische für Vier in einer Reihe und Wilde Acht](lobby.png) |

## Karten und Schach

| Wilde Acht | Schach |
| --- | --- |
| ![Alice sieht ihre Karten und die Anzahl von Bobs Karten](eights.png) | ![Schachbrett in der Ausgangsstellung aus Sicht von Weiß](chess.png) |
| Alice sieht ihre eigene Hand. Von Bobs Karten kennt sie nur die Anzahl. | Alice spielt Weiß und eröffnet die Partie. |

## Mobil

Die folgenden Aufnahmen zeigen die Oberfläche bei einer Fenstergröße von 390 × 844 Pixeln. Ein Klick öffnet das jeweilige Bild in voller Größe.

| Suche im Raum | Vier in einer Reihe |
| --- | --- |
| [![Suche nach Schach mit zwei laufenden Tischen](suche-mobil.png)](suche-mobil.png) | [![Mobiles Spielfeld mit sieben Spalten](connect4-mobil.png)](connect4-mobil.png) |

| Wilde Acht | Schach |
| --- | --- |
| [![Kartenhand auf einem schmalen Bildschirm](eights-mobil.png)](eights-mobil.png) | [![Schachbrett auf einem schmalen Bildschirm](chess-mobil.png)](chess-mobil.png) |

## Aufnahmen aktualisieren

Mit Node.js 24 und Chromium im Projektverzeichnis ausführen. Bei einem anderen Browserpfad die Variable `CHROMIUM` anpassen.

```sh
npm ci
npm run build
CHROMIUM=/usr/bin/chromium node scripts/screenshots.cjs
```

Der [Aufnahmeprozess](../../scripts/screenshots.cjs) überschreibt die zehn PNG-Dateien. Die Karten werden bei jeder Partie neu gemischt.
