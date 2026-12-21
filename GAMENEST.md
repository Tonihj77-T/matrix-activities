# GameNest als externer Provider

Der Patch für GameNest ergänzt die HTTP-Schnittstelle für Matrix Activities. Der GameNest-Server lädt die Regeln und liefert seinen Katalog dynamisch. Seine Oberfläche und WebSockets übernehmen die Partie. Die getestete Revision bietet 48 Spiele. Die maximale Platzanzahl wird im Katalog auf 64 begrenzt.

## Installation

Aus dem Matrix-Activities-Verzeichnis mit Node.js 24 und Git ausführen. Für die GameNest-Instanz ein eigenes Verzeichnis verwenden.

```sh
git clone https://github.com/absswds/gamenest.git ../gamenest
git -C ../gamenest checkout --detach 8f3fa73cf803fcaeedd24434c89c3929f0040be5
git -C ../gamenest apply "$PWD/scripts/gamenest.patch"
cd ../gamenest
npm ci --omit=dev --ignore-scripts
PORT=39818 node server.js
```

Vor dem Start auf beiden Servern dasselbe zufällige Geheimnis als `GAMENEST_TOKEN` setzen, etwa mit `openssl rand -hex 32` erzeugt. Den Wert nur serverseitig speichern. Der Patch erfordert mindestens 32 Zeichen.

GameNest auf einer separaten HTTPS-Domain am Wurzelpfad betreiben. Der Reverse Proxy muss WebSocket-Upgrades weiterleiten und die Einbettung durch Matrix Activities und die verwendeten Matrix-Clients erlauben. Die ursprüngliche GameNest-Lobby bleibt erreichbar. Debug-Endpunkte deaktiviert lassen. In Matrix Activities `GAMENEST_URL` auf diese HTTPS-Origin setzen und den Dienst neu starten.

Die erste beitretende Person übernimmt die Spielleitung in GameNest. Jeder Matrix-Nutzer erhält beim Start einen eigenen Zugangslink. Das einmalige Startticket im URL-Fragment ist 30 Sekunden gültig. Ein neuer Link ersetzt das bisherige Startticket. Matrix Activities prüft alle 10 Sekunden die Mitgliedschaft. Ohne erfolgreiche Erneuerung trennt GameNest die Verbindung nach 45 Sekunden zuzüglich höchstens einer Sekunde Prüfintervall. Alte Patch-Versionen müssen vor der Umstellung ersetzt werden. Links nicht weitergeben. Bei Verlassen des Tisches widerruft der Gateway den Zugang über die GameNest-API. GameNest kann den getrennten Platz für seine Wiederverbindungsfrist reservieren. Die eigentliche Partie liegt im Arbeitsspeicher von GameNest und geht bei einem Neustart verloren.

## Lokaler Integrationstest

Bei laufendem gepatchtem Server im Matrix-Activities-Verzeichnis nach `npm ci` mit demselben Token in der Umgebung ausführen.

```sh
PORT=39818 node scripts/check-catalog.cjs
PORT=39818 CHROMIUM=/usr/bin/chromium node scripts/check-gamenest.cjs
```

Der Katalogtest startet jedes Spiel und prüft die initialen Spieleransichten. Der Browsertest nutzt HTTP auf Loopback. Er liest den Katalog, erstellt einen privaten Tisch, öffnet zwei getrennte Chromium-Profile, startet die Partie, vergleicht den ersten Zug auf beiden Seiten, prüft den Widerruf eines Zugangs und schließt den Raum. HTTPS und Reverse Proxy sind separat zu prüfen.
