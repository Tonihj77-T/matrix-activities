# Matrix Activities

Gemeinsam im Matrix-Raum spielen. Der Launcher läuft als Widget (Element, Sable), im Browser oder in der integrierten Anruf-Ansicht (`/call`) direkt neben einem MatrixRTC-/Sable-/Element-Call. Jede Person nutzt ihr eigenes Matrix-Konto ohne zusätzliche Spielekonten.

Pro Raum können mehrere Tische gleichzeitig laufen (`MAX_TABLES_PER_ROOM`, Standard 8). Verlässt ein Teilnehmer eine laufende Partie, endet sie nicht mehr abrupt für alle: Bei 2-Personen-Spielen gewinnt die verbleibende Seite durch Aufgabe, bei 3+-Personen-Spielen und externen Plattformen läuft die Sitzung weiter und die Gastgeberrolle wandert automatisch weiter.

## Screenshots

| Zwei laufende Tische im selben Raum | Vier in einer Reihe nach zwölf Zügen |
| --- | --- |
| [![Lobby mit zwei laufenden Partien und Spielauswahl](docs/screenshots/lobby.png)](docs/screenshots/lobby.png) | [![Vier in einer Reihe aus Sicht von Alice](docs/screenshots/connect4.png)](docs/screenshots/connect4.png) |

[Alle zehn Screenshots ansehen](docs/screenshots/README.md) · [Mobile Ansicht](docs/screenshots/README.md#mobil)

## Spiele und Provider-Schnittstelle

Matrix Activities nutzt eine versionierte Provider-Schnittstelle (`providers/registry.js`, `apiVersion: 1`) für lokale Regelmodule und externe Spieleplattformen (`kind: "local" | "remote"`).

### Eingebaute lokale Spiele (sofort ohne Zusatzserver nutzbar)

| Spiel | Personen | Kategorie | Modul |
| --- | ---: | --- | --- |
| UNO | 2–10 | Karten (privat) | Built-in, 108 Karten, Farbwahl, +4-Bluff-Challenge, UNO-Ansage |
| Wilde Acht | 2–8 | Karten (privat) | Crazy Eights, Farbwahl, automatische Ansage der letzten Karte |
| Jokerjagd | 2–6 | Karten (privat) | GameNest Old Maid, verdecktes Ziehen |
| Schach | 2 | Brettspiel | GameNest mit chess.js, einschließlich Umwandlung |
| Xiangqi | 2 | Brettspiel | GameNest Chinese Chess, 9 × 10 |
| Dame | 2 | Brettspiel | Built-in Draughts mit Schlagzwang, Mehrfachsprung und Dame |
| Reversi | 2 | Brettspiel | GameNest, 8 x 8 |
| Vier in einer Reihe | 2 | Brettspiel | GameNest, 7 x 6 |
| Fünf in einer Reihe (Gomoku) | 2 | Brettspiel | Built-in, 11 x 11 |
| Tic-Tac-Toe | 2 | Brettspiel | Built-in, 3 x 3 |

Für lokale GameNest-Module legt `providers/approved.json` die Git-Revision und die freigegebenen Spiele fest. `npm run import:gamenest -- /pfad/zu/GameNest` übernimmt Regeln und Katalogdaten aus dieser Revision. Mit `--check` prüft derselbe Befehl die Dateien ohne Änderungen. Die angepassten Regeln für Jokerjagd bleiben beim Import und beim Vergleich ausgenommen.

### Externe Spiele-Provider (ohne Codeänderungen einbindbar)

Über Umgebungsvariablen oder `PROVIDERS` (JSON-Array) lassen sich vollständige externe Plattformen anbinden. Ihre HTTPS-Origins werden automatisch in `Content-Security-Policy: frame-src` eingetragen, während Spiel-Iframes in einer Sandbox ohne Kamera-/Mikrofonrechte laufen.

| Typ | Konfiguration | Funktion |
| --- | --- | --- |
| **GameNest mit HTTP-Adapter** | `GAMENEST_URL` und `GAMENEST_TOKEN` | Erfordert `GET /api/games`, `POST /api/rooms` mit bestätigter Raum-ID und Beitritt über `?game=…&room=…`. [Installation und Test des mitgelieferten GameNest-Patches](GAMENEST.md). |
| **VirtualTabletop (VTT)** | `VTT_URL` und `VTT_UPSTREAM` | Erzeugt nicht erratbare 128-Bit-Private-Rooms für beliebige Brett- und Kartenspiele auf einer VirtualTabletop-Instanz, inklusive Late-Join. |
| **Scribble.rs** | `SCRIBBL_URL` und `SCRIBBL_UPSTREAM` | Erzeugt private Zeichen- und Ratelobbys (`public=false`) für Deutsch und Englisch (2–24 Personen) mit Late-Join. |
| **Offenes HTTP-Protokoll** | `PROVIDERS='[{"type":"http","id":"...","url":"https://...","token":"..."}]'` | Bindet beliebige eigene Spieleplattformen über JSON-REST (`/v1/health`, `/v1/games`, `/v1/sessions`, `/launch`, `/revoke`, `/reconcile`) an. |

**Umstellung von VTT und Scribble.rs**. Pro Plattform eine eigene HTTPS-Domain an den Activities-Container routen. Für VTT ist das Port 3001, für Scribble.rs Port 3002. Der Reverse Proxy muss WebSockets, Cookies und den Header `X-Seat` durchlassen. Die Domain ohne abschließenden Schrägstrich in `VTT_URL` oder `SCRIBBL_URL` eintragen. Das private HTTP-Ziel im isolierten Containernetz steht in `VTT_UPSTREAM` oder `SCRIBBL_UPSTREAM`, zum Beispiel `http://scribble:8080`. Bei JSON-Konfiguration entsprechen diese Felder `url`, `upstream` und `port`.

Den Spielserver ausschließlich über diesen Zugang bereitstellen. Alte Direktzugänge schließen und bestehende Partien vor der Umstellung beenden. Ohne privates Ziel verweigert der Adapter den Start. Jede Instanz ist für einen aktiven Tisch reserviert. Weitere gleichzeitige Tische erhalten automatisch die nächste freie Instanz. Nach einem Neustart von Activities den Tisch erneut öffnen. Bei blockierten Drittanbieter-Cookies das Spiel in einem eigenen Tab starten.

**Vor dem Update bestehender VTT-Instanzen** schreibt das aktuelle Docker-Image seine Spielstände unter `/app/save` in ein möglicherweise anonymes Volume. Ältere Compose-Dateien haben das benannte Volume unter `/var/www/virtualtabletop/save` eingebunden. Prüfe mit `docker inspect --format '{{json .Mounts}}' CONTAINER` die Zuordnung für jeden VTT-Container. Stoppe vor dem Austausch die jeweilige Instanz und sichere mit `docker cp -a CONTAINER:/app/save/. ./vtt-backup` den Inhalt in ein eigenes, leeres Verzeichnis. Übertrage ihn mit unveränderten Dateirechten in das leere benannte Volume (`vtt-data` bzw. `vtt2-data`) des passenden Compose-Projekts. Bei bestehenden Daten zuerst beide Bestände sichern und vergleichen. Behalte das alte Volume bis zur erfolgreichen Prüfung der Tische. Das neue Compose-Setup bindet das benannte Volume direkt unter `/app/save` ein.

Für zwei parallele Tische pro Plattform ergänzt [compose.tables.yaml](compose.tables.yaml) den Coolify-Stack um zwei interne Spielserver, ein separates VTT-Volume und zwei Traefik-Routen. Die zusätzlichen DNS-Namen `vtt2.tonihj77.de` und `scribbl2.tonihj77.de` müssen auf den Proxy zeigen. Die zusammengeführte Konfiguration lässt sich mit `docker compose -f compose.coolify.yaml -f compose.tables.yaml config -q` prüfen.

Alternativ zusätzliche Instanzen per `VTT_INSTANCES` und `SCRIBBL_INSTANCES` konfigurieren (JSON-Arrays in `.env.example`). Jede benötigt einen eindeutigen Namen `slot`, eine HTTPS-Domain, einen eigenen privaten Spielserver und einen freien Gateway-Port. Namen und Zuordnung bei laufenden Tischen beibehalten. Die Reihenfolge darf sich ändern. Der Gateway reserviert belegte Instanzen beim Neustart aus SQLite. Zugangstickets und Cookies werden neu ausgestellt. Ein Neustart des Spielservers selbst kann flüchtige Partien weiterhin beenden.


## Installation mit Docker Compose

1. Eine eigene HTTPS-Domain und einen dedizierten normalen Matrix-Benutzer vorbereiten. Bot in den Raum einladen und die Einladung mit diesem Konto annehmen. Den Bot ohne Adminrechte und mit eigenem Geräte-Token betreiben.
2. Repository auschecken, `.env.example` nach `.env` kopieren, Dateirechte auf 600 setzen und Werte ersetzen.
3. `docker compose up -d --build --wait` starten. Hinter einem TLS-Reverse-Proxy auf `127.0.0.1:13000` betreiben. Der Proxy muss `Origin` und `Authorization` weitergeben, Querystrings und Autorisierungsheader aus Logs entfernen und HTTPS erzwingen. Kein zusätzliches `X-Frame-Options` setzen.
4. `curl -fsS https://activities.example.org/health` muss `ok` liefern.

| Variable | Bedeutung |
| --- | --- |
| `ORIGIN` | Externe HTTPS-Origin des Launchers, ohne Pfad oder abschließenden Schrägstrich |
| `HOMESERVER` | Client-API-Origin des Bots |
| `BOT_ID`, `BOT_TOKEN` | Vollständige Matrix-ID und Secret desselben Bot-Geräts |
| `ROOMS` | Erlaubte interne Raum-IDs, durch Leerzeichen getrennt. `*` erlaubt jeden Raum, in dem der Bot Mitglied ist (Zugriff wird weiterhin pro Anfrage über die Raummitgliedschaft geprüft) |
| `AUTO_WIDGET` | Optional. Mit `true` installiert der Bot nach einem automatischen Beitritt das Activities-Widget, sofern er `im.vector.modular.widgets` setzen darf. Beim Start prüft er zusätzlich explizit in `ROOMS` genannte Räume. Bei `ROOMS=*` bleiben bestehende Räume unberührt. Vorhandene oder ausdrücklich entfernte Einträge mit Schlüssel `activities` bleiben erhalten. Standard `false`. |
| `AUTO_ACCEPT_INVITES` | Optional. Mit `true` nimmt der Bot Einladungen automatisch an, sodass neue Räume ohne manuellen Schritt eingerichtet werden (Standard `false`) |
| `INVITE_SERVERS` | Optional. Homeserver, deren Benutzer den Bot einladen dürfen (Komma oder Leerzeichen, `*.domain.tld`, `*`). Standard ist der Server des Bots. Andere Einladungen werden abgelehnt |
| `FRAMES` | Vertrauenswürdige HTTPS-Origins der einbettenden Clients (`vector://vector` optional für Element Desktop) |
| `DISCOVERY` | Optional. `auto` (Standard) aktiviert sichere Matrix-Homeserver-Discovery (`.well-known/matrix/server`, DNS SRV, `:8448`) mit SSRF-Schutz. `static` beschränkt OpenID strikt auf `ISSUERS`. |
| `ISSUERS` | Optional. JSON-Zuordnung von Servernamen zu festen HTTPS-Föderationsendpunkten (Vorrang vor Auto-Discovery) |
| `ALLOWED_SERVERS`, `DENIED_SERVERS` | Optional. Leerzeichengetrennte Positiv-/Negativlisten (unterstützt `*.domain.tld`) für Auto-Discovery |
| `MAX_TABLES_PER_ROOM` | Optional. Maximale gleichzeitige Tische pro Raum (`1..32`, Standard `8`) |
| `ROOM_NOTICES` | Optional. Mit `true` kann der Gastgeber einen offenen Tisch einmalig per Bot ankündigen (Standard `false`) |
| `GAMENEST_URL`, `GAMENEST_TOKEN`, `VTT_URL`, `SCRIBBL_URL`, `PROVIDERS` | Optional. Öffentliche Provider-Adressen über HTTPS, interne Ziele siehe oben |
| `CALL_URL`, `CALL_ORIGINS` | Optional. Vertrauenswürdige HTTPS-URL/Origins für die integrierte Call-Ansicht (`/call`) neben dem Spiel |

## Spielen und Call-Integration

### Als Widget in Element oder Sable

```text
https://activities.example.org/widget?widgetId=$matrix_widget_id&roomId=$matrix_room_id&userId=$matrix_user_id
```

Im Widget erkennt der Launcher die kompakte Einbettung automatisch (`widget-mode`). Über „Im Browser fortsetzen“ lässt sich die Sitzung per Einmalcode (60 s) nahtlos in den Browser übergeben.

### Bestehender Sable-Anruf

Der [optionale Sable-Client-Patch](SABLE.md) ergänzt die Anrufsteuerung um einen Spielcontroller für das Activities-Widget des aktiven Raums. Er verwendet die laufende MatrixRTC-Sitzung.

### Integrierte Anruf-Ansicht (`/call`)

Mit gesetztem `CALL_URL` und `CALL_ORIGINS` (z. B. Element Call oder Sable Call) öffnet `/call?roomId=...` eine gemeinsame Oberfläche mit dauerhaft eingebettetem Anruf und paralleler Aktivitäten-Bühne. Zwischen Split-Ansicht, Fokus Spiel und Fokus Anruf lässt sich umschalten, und beim Wechseln zwischen Lobby, mehreren Tischen oder externen Plattformen bleibt der laufende Anruf ohne Neuladen bestehen. Kamera-, Mikrofon- und Bildschirmfreigabe-Rechte werden per `Permissions-Policy` ausschließlich der konfigurierten `CALL_ORIGINS`-Origin gewährt, niemals Spiel-Iframes.

## Entwicklung und Überprüfung

Node 24 (oder 22.13+ mit `node:sqlite`), npm, Docker und Chromium verwenden:

```sh
npm ci --ignore-scripts
npm test
node load.cjs
CHROMIUM="$(command -v google-chrome || command -v chromium)" ./integration.sh
```

Siehe [Betrieb und Sicherheit](SECURITY.md), [Kompatibilitätsmatrix](COMPATIBILITY.md), [Herkunft](NOTICE) und [Lizenz](LICENSE).
