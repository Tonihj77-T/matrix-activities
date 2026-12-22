# Kompatibilität und Testgrenzen

Stand 21. Dezember 2026, Debian 13 (amd64), Node 24.22.3. Für Browserläufe wurde Chromium 156.0.8078.79 verwendet. Der jeweilige Commit bezeichnet den getesteten Funktionsstand. Die Version der aufgelisteten GameNest-Module ist `8f3fa73cf803fcaeedd24434c89c3929f0040be5`. Wilde Acht nutzt miaoda-game-crazy-eights-rules 0.3.2. Die genauen Startbefehle stehen in der [Installations- und Testanleitung](README.md).

## Geprüfte Kombinationen

| Client und Plattform | Homeserver | Modus | Geprüfte Funktion | Ergebnis | Stand |
| --- | --- | --- | --- | --- | --- |
| Element Web 1.12.38 mit Element Call, Chromium | Synapse 1.167.1, LiveKit Server 1.14.1 | MatrixRTC, Browser-Spiel parallel | In beiden Richtungen dekodiertes Video und Audio mit Signal während der Partie und nach dem Schließen des Tisches | Bestanden | 21.12.2026, rtc-test.sh |
| Element Desktop 1.12.38, Linux unter Xvfb | Synapse 1.167.1 | Widget, ohne Call | Rechtefreigabe, OpenID, Vier in einer Reihe gegen Chromium, Neuladen der Gegenseite, Sieg, Lobby | Bestanden | 04af94c |
| Sable Web 26.12.3, Chromium | Synapse 1.167.1 | Widget, ohne Call | Passwortanmeldung, Widget öffnen, OpenID, Vier in einer Reihe gegen Chromium bis zum Sieg, Lobby | Bestanden | fb78887 |
| Element Web 1.12.38, Chromium | Synapse 1.167.1 | Widget, ohne Call | Rechtefreigabe, OpenID, Vier in einer Reihe gegen Chromium bis zum Sieg, Lobby | Bestanden | 2b33a41 |
| Zwei Chromium-Kontexte, 390 und 980 Pixel breit | Synapse 1.167.1 | Browser, ohne Call | Bot-Bestätigung im unverschlüsselten Raum, getrennte Sitze, Neuladen und Spielende | Bestanden | 555e873 |
| Zwei getrennte API-Sitzungen, Node | Tuwunel 2.1.1 und matrix.org (Version unbekannt) | Föderiert, ohne Call | Einladung, Beitritt, OpenID beider Server, getrennte Hände bei Wilde Acht, sieben Züge und identischer Sieger bei Vier in einer Reihe | Bestanden | 09fce10 |
| Gateway-API, Node | Tuwunel 2.1.1 | Ein Konto, ohne Call | OpenID, privater Raum, Tisch anlegen, Übergabe, Tisch schließen | Bestanden | 603ce99 |
| LiveKit JS 2.26.3, Chromium | Tuwunel 2.1.1 | LiveKit über MSC4143-Discovery | OpenID, Token und WebSocket-Signalisierung erfolgreich. ICE erreichte keine stabile Verbindung. Kein laufendes Spiel während einer Medienübertragung nachgewiesen | Eingeschränkt | 603ce99, separater Verbindungstest |

## Einordnung

- Für Element Web und Desktop wurde die Sitzung eines temporären lokalen Benutzers im isolierten Profil bereitgestellt. Beide Clients führten die Widget-Interaktion und die OpenID-Freigabe selbst aus. Die Tests haben die Matrix- und Widget-Endpunkte über Playwright an lokale Dienste geleitet. Der Desktop-Test benötigt die explizite Frame-Freigabe für `vector://vector`.
- Die föderierte Partie wurde über die API gesteuert. Eine Kombination aus föderierten Konten, echtem Widget und aktivem MatrixRTC-Call bleibt ungeprüft. Der ICE-Fehler allein erlaubt keine Zuordnung zum Server oder zur Netzwerkumgebung.
- Bei fehlendem Platz im Client kann ein angemeldetes Widget den Tisch im Browser öffnen. Die Rückkehr erfolgt über dasselbe Matrix-Konto. Ohne Widget funktioniert die Bot-Bestätigung nur in unverschlüsselten Räumen. Der Launcher steuert weder Kamera noch Mikrofon.
- Nicht getestet sind insbesondere physische iOS- und Android-Geräte, Firefox, Safari, Element Desktop unter macOS oder Windows, Sable als native App und gleichzeitiges Screen-Sharing. Eine schmale Chromium-Ansicht belegt keine Kompatibilität mit einem mobilen Betriebssystem.

## Lokale MatrixRTC-Prüfung

Zwei isolierte Chromium-Kontexte öffneten denselben Synapse-Raum in Element Web und traten demselben Element-Call-Gruppenanruf bei. Die Spieloberfläche lief in je einem zweiten Tab desselben Browserkontexts. Für den Test erhielt der zweite Benutzer im temporären Raum Moderationsrechte. Chromium erzeugte die beiden Kamera- und Mikrofonquellen. Die RTC-Diensterkennung und Tokenausgabe wurden im Test bereitgestellt. LiveKit leitete die Medien weiter. Die Messwerte stammen direkt aus den eingehenden WebRTC-Streams im Element-Call-Frame.

| Messpunkt | Dekodierte Bilder A / B | Empfangene Audio-Samples A / B |
| --- | ---: | ---: |
| Anruf verbunden | 4 / 42 | 80.640 / 114.720 |
| Partie gestartet | 119 / 142 | 343.200 / 377.280 |
| Spieltab nach Zug vier neu geladen | 256 / 284 | 743.520 / 779.040 |
| Sieg nach Zug sieben | 358 / 386 | 1.042.560 / 1.076.640 |
| Tisch geschlossen | 413 / 440 | 1.177.440 / 1.211.520 |

Die kumulierte Audioenergie stieg an jedem Messpunkt auf beiden Seiten. Die Prüfung deckt den parallelen Betrieb im Browser ab. Sie bewertet weder subjektive Sprachqualität noch den Platz für Spiel und Kamerakacheln im selben Fenster. Für kleine Bildschirme kann der Nutzer das Widget über die Browser-Übergabe öffnen. Das Spiel benötigt keinen Zugriff auf die laufende Medienverbindung.

## Zusätzliche Prüfung im Zielnetz

In einem privaten Test­raum mit zwei voneinander getrennten Geräten den RTC-Anruf starten. Beide Teilnehmer prüfen jeweils das empfangene Bild und die empfangene Stimme der Gegenseite. Währenddessen einen Tisch öffnen, beiden Sitzen mehrere Züge ermöglichen, das Widget neu öffnen und die Partie beenden. Nach jedem Wechsel erneut beide Medienrichtungen prüfen. Bei Problemen die getesteten Versionen, RTC-Betriebsart, betroffene Richtung, Zeitpunkt und den letzten erfolgreichen Schritt festhalten. Keine Tokens, Raum-IDs, privaten Hände oder Medienaufzeichnungen ins Repository übernehmen.

## Föderierter Test mit laufendem Spiel

`node live.cjs` unterstützt zwei dedizierte Testkonten. `MATRIX_TEST_USER`, `MATRIX_TEST_HS`, `MATRIX_TEST_ISSUER` und `MATRIX_TEST_RTC` beziehen sich auf das erste Konto und dessen Server. `MATRIX_TEST_PEER` ist die vollständige Matrix-ID des zweiten Kontos bei matrix.org. Das Passwort und der zweite Zugangstoken kommen aus `MATRIX_TEST_PASSWORD` und `MATRIX_TEST_PEER_TOKEN` oder über zwei Zeilen Standardeingabe. Keine Zugangsdaten ins Repository oder in die Shell-Historie schreiben.

Der Test legt einen privaten Raum an, lädt das zweite Konto ein und prüft beide OpenID-Anmeldungen. Mit RTC-Dienst fordert er für beide Geräte LiveKit-Zugänge an, setzt kurzlebige MatrixRTC-Mitgliedschaften und prüft die Sichtbarkeit im Gateway. Zwei Chromium-Profile mit synthetischen Medien müssen jeweils mehr dekodierte Videoframes und empfangene Audiosamples beim Verbindungsaufbau, nach vier Spielzügen und am Spielende melden. Die Spielzüge erfolgen über die API. Dieser Test prüft keine Sable-Oberfläche. Ein optionaler Diagnoselauf über einen lokalen LiveKit-Dienst mit `QA_LIVEKIT_SECRET` lässt einen fehlgeschlagenen externen Test weiterhin fehlschlagen.

## Verschachtelte externe Spiele mit echten Servern

Der reguläre Chromium-Test prüft die erlaubten und abgewiesenen Frame-Ketten mit einem Testserver. Für die Spielprotokolle lassen sich zusätzlich lokale, unbenutzte Testinstanzen angeben.

```sh
VTT_TEST_PORT=8272 SCRIBBL_TEST_PORT=8080 node --test --test-name-pattern='every ancestor' ui.test.js
```

Geprüft mit VirtualTabletop `cdc2a5e0` und `biosmarcel/scribble.rs@sha256:eadcb7bf7a18d111a4e9dce05e5639cab375b83f7e878313746c39eb33397588`. Zwei getrennte Browserprofile öffnen das Spiel über verschachtelte HTTPS-Testseiten für Client und Widget. VTT meldet beiden dieselben aktiven Spieler. Bei Scribble startet der Gastgeber die Runde und beide erhalten den ersten Zug. Danach entzieht das Gateway dem Gast den Zugang und prüft beide WebSocket-Verbindungen. Bei gesperrtem Web Storage gelten die Spieleinstellungen nur bis zum Neuladen des Dokuments.
