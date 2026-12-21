# Matrix Activities

Gemeinsam im Matrix-Raum spielen. Der Tisch läuft als Widget oder im Browser. Audio, Kamera und Bildschirmfreigabe bleiben beim Matrix-Client. Der Gateway fordert keine Medienrechte an.

**Testversion für kontrollierte Räume.** Die öffentliche Freigabe steht aus. Pro Raum gibt es einen Tisch. Jede Person braucht ein eigenes Matrix-Konto und muss Mitglied sein. Es gibt keine zusätzlichen Spielekonten.

| Spiel | Personen | Regelmodul |
| --- | ---: | --- |
| Wilde Acht | 2–8 | Crazy Eights, private Hand, Farbwahl, automatische Ansage der letzten Karte |
| Jokerjagd | 2–6 | GameNest Old Maid, verdecktes Ziehen |
| Schach | 2 | GameNest mit chess.js, einschließlich Umwandlung |
| Reversi | 2 | GameNest, 8 × 8 |
| Vier in einer Reihe | 2 | GameNest, 7 × 6 |

Wilde Acht nutzt ein gewöhnliches 52er-Blatt. Auf eine Karte passt dieselbe Farbe oder derselbe Wert. Eine Acht erlaubt eine neue Farbe. Ziehen beendet den Zug. Die erste leere Hand gewinnt.

## Installation mit Docker Compose

1. Eine eigene HTTPS-Domain und einen dedizierten normalen Matrix-Benutzer vorbereiten. Bot in den Test­raum einladen und die Einladung mit diesem Konto annehmen. Den Bot ohne Adminrechte betreiben. Ein eigenes Gerät für sein Access-Token verwenden. Keine persönlichen Tokens verwenden.
2. Repository auschecken, `.env.example` nach `.env` kopieren, Dateirechte auf 600 setzen und alle Werte ersetzen. Bot-Token als Secret behandeln.
3. `docker compose up -d --build --wait` starten. Hinter einem TLS-Reverse-Proxy auf `127.0.0.1:13000` betreiben. Der Proxy muss Origin und Authorization weitergeben. Querystrings und Autorisierungsheader aus Logs entfernen. HTTPS erzwingen. Kein zusätzliches X-Frame-Options setzen.
4. `curl -fsS https://activities.example.org/health` muss `ok` liefern. Diese Prüfung misst die Erreichbarkeit des Prozesses. Die Anmeldung separat testen.

Für Coolify das Git-Repository als Dockerfile-Anwendung mit internem Port 3000 einrichten, Domain mit TLS verbinden und die Variablen aus der Vorlage im Dashboard setzen. Dort JSON ohne äußere Shell-Anführungszeichen eintragen. Persistentes Volume für /data mit Schreibrecht für UID 1000 mounten. Genau eine Replik verwenden. Healthcheck-Pfad /health. Coolify selbst wurde noch nicht getestet.

| Variable | Bedeutung |
| --- | --- |
| ORIGIN | Externe HTTPS-Origin des Launchers, ohne Pfad oder abschließenden Schrägstrich |
| HOMESERVER | Client-API-Origin des Bots |
| BOT_ID, BOT_TOKEN | Vollständige Matrix-ID und Secret desselben Bot-Geräts |
| ROOMS | Erlaubte interne Raum-IDs, durch Leerzeichen getrennt. Keine Aliasse |
| ROOM_NOTICES | Optional. Mit `true` kann der Gastgeber den offenen Tisch einmal per Bot ankündigen. Standardwert `false`. |
| FRAMES | Vertrauenswürdige HTTPS-Origins der einbettenden Clients, durch Leerzeichen getrennt. Für Element Desktop optional vector://vector hinzufügen |
| ISSUERS | JSON-Zuordnung von MXID-Servernamen zu geprüften HTTPS-Föderationsendpunkten für OpenID |

Keine vom Nutzer vorgegebenen Server auflösen. Bei Delegation das Ziel vorab anhand der Serverkonfiguration prüfen. Ausgehenden Verkehr auf die konfigurierten Ziele beschränken. Die Domain für Activities sollte ausschließlich diese Anwendung ausliefern.

## Spielen

Im Client mit Berechtigung für Widgets die folgende URL als benutzerdefiniertes Widget eintragen. Die Platzhalter stehen wörtlich in der Vorlage.

```text
https://activities.example.org/widget?widgetId=$matrix_widget_id&roomId=$matrix_room_id&userId=$matrix_user_id
```

„Mit Matrix anmelden“ anklicken und OpenID bestätigen. Für den Wechsel aus dem Widget „Im Browser fortsetzen“ und innerhalb einer Minute „Jetzt öffnen“ wählen. Bei blockiertem Drittanbieter-Speicher muss man sich nach einem Neuladen des Widgets neu anmelden. Der bisherige Sitz bleibt an die Matrix-ID gebunden.

Ohne Widget die Domain im Browser öffnen, Raum-ID und Matrix-ID eingeben und den selbst angeforderten Befehl innerhalb von zwei Minuten im selben unverschlüsselten Raum senden. Danach „Gesendet, anmelden“ wählen. **Niemals Befehle anderer Personen zur Anmeldung kopieren.** Die Nachricht bleibt im Raum sichtbar. Der Browser behält einen zweiten, geheimen Nachweis. In verschlüsselten Räumen ist dieser Weg gesperrt.

Bei aktivierten Raumankündigungen kann der Gastgeber vor Spielbeginn „Im Raum ankündigen“ wählen und den Versand bestätigen. Der Bot veröffentlicht Spielname und Raumlink als Nachricht ohne Erwähnungen. Nur in unverschlüsselten Räumen mit Schreibrecht für Gastgeber und Bot. Höchstens eine Nachricht pro Tisch und eine pro Minute im selben Raum. Die Nachricht bleibt nach Spielende im Verlauf. Der Link öffnet die aktuelle Lobby und erteilt keine Zugriffsrechte.

Eine Person wählt ein Spiel. Die anderen öffnen dieselbe Lobby und treten bei. Der Gastgeber startet. Abmelden oder Tab schließen gibt den Sitz nicht frei. Wer eine laufende Partie verlässt, beendet sie für alle. Ein Moderator mit Kick-Recht kann einen verwaisten Tisch schließen.

## Entwicklung und Überprüfung

Node 24, npm, Docker und Chromium verwenden.

```sh
npm ci --ignore-scripts
npm test
CHROMIUM=/usr/bin/chromium ./integration.sh
node --env-file=.env server.js
```

Der letzte Befehl startet den HTTP-Dienst an Port 3000. Für die Bedienung den konfigurierten HTTPS-Proxy verwenden. Falls Docker die npm-Registry nicht erreicht, vor dem Build auf derselben Plattform mit `npm ci --ignore-scripts --cache .npm-cache` den Cache anlegen. Keine TLS-Prüfungen abschalten.

Der Integrationstest erzeugt einen temporären Synapse mit lokaler Registrierung auf einem zufälligen Loopback-Port. Er verwendet normale Konten, eine simulierte Widget-Gegenstelle und zwei Chromium-Kontexte. Playwright leitet HTTPS-Testadressen an lokale HTTP-Dienste weiter. Damit wird kein öffentliches TLS-Deployment geprüft.

## Abnahmestand

Die [Kompatibilitätsmatrix](COMPATIBILITY.md) enthält die getesteten Versionen, Kombinationen und offenen Medienprüfungen.

- Lokal geprüft wurden fünf Regelmodule, private Ansichten, Synapse-OpenID, Browser-Bestätigung, Widget-Handshake mit Testhost, zwei getrennte Browser mit 390 und 980 Pixel Breite, Neuladen, Sieg und Rückkehr zur Lobby bei Vier in einer Reihe.
- Im lokalen MatrixRTC-Test empfingen beide Element-Web-Clients Audio und Video während einer vollständigen Partie in separaten Tabs.
- Noch offen sind der Medientest auf dem externen Tuwunel-System, physische Mobilgeräte, Lasttests und Wiederherstellung im Zielsystem sowie unabhängige Sicherheits- und Rechteprüfung.
- VTT, weitere Party-Provider, native Call-Schaltflächen, Zuschauer und automatische Bot-Ankündigungen ohne Nutzeraktion sind nicht enthalten. Die Spiele laufen serverseitig im gleichen Prozess. Es gibt keine eigenständigen Provider-Ports oder Launch-Tickets.

Siehe [Betrieb und Sicherheit](SECURITY.md), [Herkunft](NOTICE) und [Lizenz](LICENSE).

### Lokaler Lasttest

Nach `npm run build` startet `node load.cjs` einen temporären Gateway auf Loopback. 40 gleichzeitige Clients in zehn Räumen rufen insgesamt 2.000 private Spielansichten ab. Der Test prüft Raumzuordnung, Benutzer und Ausschluss des Kartenstapels. Er meldet Gesamtdauer, 95. Perzentil der Antwortzeit und Anzahl der Mitgliedschaftsabfragen. Die Matrix-Antworten sind simuliert, SQLite läuft im Speicher. Für eine Kapazitätsplanung zusätzlich im Zielnetz mit realem Homeserver und persistentem Volume messen.

### Live-Test mit einem dedizierten Matrix-Konto

Nach dem Build in Bash die tatsächlichen HTTPS-Origins verwenden. Der optionale Wert MATRIX_TEST_RTC bezeichnet den vertrauenswürdigen LiveKit-Autorisierungsdienst. Bei abweichendem Föderationsziel MATRIX_TEST_ISSUER explizit setzen. Die Origins vorab prüfen, da sie Anmeldedaten bzw. kurzlebige OpenID-Nachweise erhalten.

```bash
export MATRIX_TEST_USER='@test:example.org'
export MATRIX_TEST_HS=https://matrix.example.org
export MATRIX_TEST_RTC=https://rtc.example.org
read -rs -p 'Testpasswort: ' pw
printf '%s\n' "$pw" | node live.cjs
unset pw
```

Der Test erzeugt ein temporäres Gerät und einen privaten, nicht föderierten Raum. Das Testkonto übernimmt für diesen Durchlauf auch die Bot-Rolle. Geprüft werden die OpenID-Verifikation, Mitgliedschaft, Erstellung eines Wilde-Acht-Tisches, Übergabe an eine zweite Sitzung, Tischauflösung und optional die LiveKit-Tokenausgabe. Der Test verlässt und vergisst den Raum und meldet das Gerät ab. Er sendet keine Raumnachrichten. Ein Einzelkonto kann keine Mehrspielerpartie starten. Die Tokenausgabe allein belegt noch keine Medienübertragung.

### Föderationstest

Mit Tuwunel 2.1.1 und einem zweiten Konto auf matrix.org erfolgreich über die Gateway-API getestet. Beide Konten traten einem privaten föderierten Raum bei, authentifizierten sich mit getrennten OpenID-Nachweisen und erhielten eigene, disjunkte Kartenhände bei Wilde Acht. Bei Vier in einer Reihe spielten beide Sitze abwechselnd sieben Züge und bestätigten denselben Sieger. Der Gateway lief lokal. Dieser Test prüft weder die Oberfläche noch einen parallelen Call.

Für die Wiederholung zusätzlich zu den Einstellungen des Einzeltests ein dediziertes matrix.org-Testkonto angeben. Der zweite Zugang wird ausschließlich beim offiziellen Client-Endpunkt von matrix.org verwendet. Das Skript verlässt und vergisst auf beiden Seiten den neu erstellten Raum. Das Gerät des zweiten Kontos bleibt angemeldet. Den zugehörigen Testtoken danach widerrufen.

```bash
export MATRIX_TEST_PEER='@test:matrix.org'
read -rs -p 'Testpasswort: ' pw
read -rs -p 'matrix.org Testtoken: ' peer
printf '%s\n%s\n' "$pw" "$peer" | node live.cjs
unset pw peer MATRIX_TEST_PEER
```

### Element Web

Getestet mit der unveränderten Web-Auslieferung von Element Web 1.12.38 in Chromium. Das Testskript lädt die Sitzung eines temporären lokalen Synapse-Nutzers, öffnet den Raum und die Erweiterung über die Element-Oberfläche und bestätigt die Widget- und OpenID-Dialoge. Das Widget spielt gegen eine zweite Browser-Sitzung bis zum Sieg und kehrt in die Lobby zurück. Der zweite Browser lädt während der Partie neu. Die lokale Testumgebung ersetzt die HTTPS-Adressen über Playwright und sperrt externe Anfragen. Die Anmeldung am Element-Konto selbst und Videoanrufe sind hier nicht Gegenstand des Tests.

```bash
set -e
web=$(mktemp -d)
curl -fLsS https://github.com/element-hq/element-web/releases/download/v1.12.38/element-v1.12.38.tar.gz -o "$web.tar.gz"
echo "ecd24924da6c39a4d2bd73ec8855f710306435bb578705976fb8e8c8071e133c  $web.tar.gz" | sha256sum -c
tar -xzf "$web.tar.gz" --strip-components=1 -C "$web"
npm run build
ELEMENT_DIR="$web" ./integration.sh
```

### Sable Web

Der Web-Build v26.12.3 wurde mit Chromium und lokalem Synapse getestet. Der Test meldet ein neu erzeugtes Konto per Passwort in Sable an, öffnet das Raumwidget und authentifiziert sich über OpenID. Eine Partie Vier in einer Reihe gegen eine zweite Browser-Sitzung lief bis zum Sieg und zurück zur Lobby. Für die Worker von Sable stellt der Test einen temporären HTTPS-Server auf Loopback bereit. Chromium vertraut dem kurzlebigen Testschlüssel nur für diesen Durchlauf. OpenSSL wird benötigt.

```bash
set -e
web=$(mktemp -d)
curl -fLsS https://git.sable.moe/SableClient/sable-next/releases/download/v26.12.3/sable-26.12.3-web.tar.gz -o "$web.tar.gz"
echo "990b274b176da52b08fff68ef43a7912ac4126f35e65b931f8f01244b6fc8c89  $web.tar.gz" | sha256sum -c
tar -xzf "$web.tar.gz" -C "$web"
npm run build
SABLE_DIR="$web" ./integration.sh
```

Sable sendet beim Einbetten weder Referrer noch parentUrl. Der Launcher nutzt in Chromium die vom Browser bereitgestellte direkte Eltern-Origin. Für andere Browser ohne diese Information bleibt die Unterstützung zu prüfen.

### Element Desktop

Element Desktop 1.12.38 für Linux wurde mit einem separaten Profil, lokalem Synapse und Chromium als Gegenspieler getestet. Widget-Freigabe, OpenID, Beitritt, sieben abwechselnde Züge, Neuladen des Gegenspielers und Rückkehr zur Lobby funktionierten. Der Test stellt die lokale Matrix-Sitzung vorab im Desktop-Profil bereit.

Für die Desktop-App die explizite Origin `vector://vector` zur Liste FRAMES hinzufügen und den Dienst neu starten. Auch der Reverse-Proxy muss diese Einbettung erlauben. Die übrigen Endpunkte benötigen weiterhin HTTPS.

```dotenv
FRAMES="https://app.element.io https://app.sable.moe vector://vector"
```

Zum Wiederholen einen leeren, separaten Element-Desktop-Testprozess in einer isolierten Linux-Testumgebung mit funktionierendem Schlüsselbund und englischer Oberfläche starten. Der lokale Debug-Port erlaubt vollständigen Zugriff auf das Testprofil. Nur auf Loopback in einer vertrauenswürdigen Umgebung verwenden. Keine vorhandene persönliche Sitzung verwenden.

```sh
element-desktop --user-data-dir="$(mktemp -d)" --remote-debugging-port=0
```

In einem zweiten Terminal nach `npm run build` den von Element ausgegebenen DevTools-Port als `QA_DESKTOP_PORT` setzen und `./integration.sh` ausführen. ELEMENT_DIR und SABLE_DIR dabei nicht setzen. Anschließend den Testprozess schließen und das temporäre Profil entfernen.

### MatrixRTC beim Spielen testen

Der Test verwendet zwei Element-Web-Sitzungen mit dem eingebetteten Element Call, einen lokalen Synapse, einen echten LiveKit-Server und zwei Spieltabs. Chromium liefert synthetische Kamera- und Mikrofonquellen. Die Testumgebung stellt die RTC-Diensterkennung und einen lokalen Autorisierungsendpunkt über Playwright bereit. Dieser prüft den OpenID-Nachweis bei Synapse sowie die erwartete Benutzer-, Geräte- und Raum-ID. Er ist ausschließlich im Test aktiv. Der produktive Launcher erhält keine LiveKit-Schlüssel.

Für Linux amd64 zunächst den oben beschriebenen Element-Web-Build 1.12.38 entpacken und ELEMENT_DIR auf das Verzeichnis mit index.html setzen. Benötigt werden Node 24, Chromium, Docker, curl, OpenSSL, Bash und freie Ports 17880–17882 in einer isolierten Testumgebung.

```bash
set -e
lk=$(mktemp -d)
curl -fLsS https://github.com/livekit/livekit/releases/download/v1.14.1/livekit_1.14.1_linux_amd64.tar.gz -o "$lk/server.tgz"
echo "29343c0fec9fd0ef87e68fd339eb7aae4b8c9c22217db7b5695bb0290f91eb54  $lk/server.tgz" | sha256sum -c
tar -xzf "$lk/server.tgz" -C "$lk" livekit-server
npm ci --ignore-scripts
npm run build
LIVEKIT_BIN="$lk/livekit-server" ELEMENT_DIR="$web" ./rtc-test.sh
```

Der Test öffnet die Partie in einem weiteren Tab pro Teilnehmer. Beim Verbindungsaufbau, nach dem Spielstart, beim Neuladen während der Partie, nach dem Sieg und nach dem Schließen des Tisches prüft er die WebRTC-Empfangsstatistiken beider Anrufteilnehmer. Die Anzahl dekodierter Videobilder, empfangener Audio-Samples und die Audioenergie müssen jeweils steigen. Die Ausgabe enthält Messwerte, keine Aufnahmen. Dieser Test prüft keine externen TURN-Server, physischen Geräte oder föderierten Medienrechte.
