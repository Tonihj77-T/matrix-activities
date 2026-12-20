# Kompatibilität und Testgrenzen

Stand 20. Dezember 2026, Debian 13 (amd64), Node 24.22.3. Für Browserläufe wurde Chromium 156.0.8078.79 verwendet. Der jeweilige Commit bezeichnet den getesteten Funktionsstand. Die Version der aufgelisteten GameNest-Module ist `8f3fa73cf803fcaeedd24434c89c3929f0040be5`. Wilde Acht nutzt miaoda-game-crazy-eights-rules 0.3.2. Die genauen Startbefehle stehen in der [Installations- und Testanleitung](README.md).

## Geprüfte Kombinationen

| Client und Plattform | Homeserver | Modus | Geprüfte Funktion | Ergebnis | Stand |
| --- | --- | --- | --- | --- | --- |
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

## Noch erforderlicher Nachweis für MatrixRTC

In einem privaten Test­raum mit zwei voneinander getrennten Geräten den RTC-Anruf starten. Beide Teilnehmer prüfen jeweils das empfangene Bild und die empfangene Stimme der Gegenseite. Währenddessen einen Tisch öffnen, beiden Sitzen mehrere Züge ermöglichen, das Widget neu öffnen und die Partie beenden. Nach jedem Wechsel erneut beide Medienrichtungen prüfen. Bei Problemen die getesteten Versionen, RTC-Betriebsart, betroffene Richtung, Zeitpunkt und den letzten erfolgreichen Schritt festhalten. Keine Tokens, Raum-IDs, privaten Hände oder Medienaufzeichnungen ins Repository übernehmen.
