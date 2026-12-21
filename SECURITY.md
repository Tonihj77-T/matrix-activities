Vorabversion. Sicherheitsprobleme bitte vertraulich über GitHub Private Vulnerability Reporting melden, soweit aktiviert. Keine Tokens, Raumdaten oder Karten in Issues posten.

## Provider-Sicherheit

- **Lokale Regelmodule**: Nur geprüfte Module aus `vendor/`, `eights.js` und `providers/builtin/` laufen im Gateway-Prozess. Es wird kein fremder Code dynamisch nachgeladen.
- **Externe Provider (`kind: "remote"`)**: GameNest-Remote, VirtualTabletop, Scribble.rs und das generische HTTP-Protokoll verwenden für öffentliche Spielstarts saubere `https://`-URLs ohne eingebettete Zugangsdaten. Zurückgelieferte Launch-URLs werden gegen die deklarierten Provider-Origins geprüft.
- **Iframe-Isolation**: Externe Spiele-Iframes laufen mit `sandbox="allow-scripts allow-same-origin allow-forms allow-popups"`, `referrerpolicy="no-referrer"` und erhalten **keine** Kamera-, Mikrofon- oder Bildschirmfreigabe-Rechte.
- **Call-Isolation**: `Permissions-Policy` erlaubt `camera`, `microphone` und `display-capture` ausschließlich dann und nur für die explizit konfigurierten `CALL_ORIGINS`. Ohne `CALL_ORIGINS` bleiben alle Medienrechte vollständig gesperrt (`camera=(), microphone=(), display-capture=()`).

## Automatische Homeserver-Discovery und SSRF-Schutz

Bei `DISCOVERY=auto` (Standard) löst `discovery.js` unbekannte Matrix-Servernamen nach Matrix-Föderationsspezifikation auf (`.well-known/matrix/server` -> DNS SRV `_matrix-fed._tcp` / `_matrix._tcp` -> `:8448`).

- Statische Einträge in `ISSUERS` haben stets Vorrang. Mit `DISCOVERY=static` wird jede automatische Auflösung deaktiviert.
- Vor jeder ausgehenden Discovery-Anfrage und nach jeder `.well-known`- oder SRV-Delegation wird der Hostname per DNS aufgelöst. Alle nicht-öffentlichen IPv4- und IPv6-Bereiche (Loopback, RFC 1918, CGNAT, Link-Local / Cloud-Metadaten `169.254.0.0/16`, ULA `fc00::/7`, Multicast, IPv4-mapped `::ffff:0:0/96` auf private IPs) sowie rohe IP-Literale werden strikt blockiert.
- HTTP-Weiterleitungen sind deaktiviert (`redirect: "error"`), Antworten auf `.well-known/matrix/server` sind auf 16 KB und 5 Sekunden begrenzt, und der Discovery-Cache ist größenbegrenzt (512 Einträge mit TTL).
- Über `ALLOWED_SERVERS` und `DENIED_SERVERS` lassen sich zulässige Föderationsdomains zusätzlich einschränken.

## Betrieb und Datenschutz

Der Homeserver des Bots liefert die Mitgliedschaft. Für Statusabfragen wird die Antwort pro Raum vier Sekunden zwischengespeichert. Spielaktionen und Code-Einlösung prüfen die Mitgliedschaft erneut. Abmelden sperrt auch offene Übergabecodes der Sitzung. Verlässt ein Benutzer den Matrix-Raum, wird er aus aktiven Tischen entfernt (Aufgabe bei 2-Personen-Spielen, Weiterspielen bei 3+-Personen-Spielen und externen Providern, mit automatischer Gastgeber-Migration und Widerruf beim Remote-Provider).

Der Bot prüft Anmeldebefehle nur auf ausdrückliche Bestätigung in unverschlüsselten Räumen. Keine Nachrichtentexte werden protokolliert. Spielzüge lokaler Module sind über TLS geschützt, nicht Ende-zu-Ende verschlüsselt.

SQLite speichert Schlüssel in `keys` und aktive Tische in `sessions` (inklusive automatischer Migration aus der früheren `rooms`-Tabelle) bis zwei Stunden nach der letzten Aktion. Sitzungen gelten eine Stunde, Handoff-Codes 60 Sekunden, Bestätigungen zwei Minuten. Schlüssel werden mit SHA-256 gehasht, verbrauchte OpenID-Token-Hashes 24 Stunden gesperrt.

Vor dem Internetbetrieb eine zusätzliche Ratenbegrenzung pro Client am Reverse-Proxy konfigurieren. Keine weiteren Seiten auf der Activities-Origin hosten.

## Sicherung und Updates

### Online-Sicherung für Spielstände

```sh
docker compose exec -T activities node snapshot.js /data/activities.db /data/save.db
umask 077
docker compose cp activities:/data/save.db ./save.db
```

Die Kopie enthält aktive Tische (`sessions`) und die Sperrliste benutzter OpenID-Tokens (`used`). Sitzungen, Anmeldeanfragen und Übergabecodes werden entfernt.

### Optionale Ankündigungen

`ROOM_NOTICES` ist standardmäßig deaktiviert. Der Server prüft Mitgliedschaft, Gastgeberrolle, Raumverschlüsselung, Schreibrechte und Tischrevision. Höchstens eine Nachricht pro Tisch und eine pro Minute pro Raum.


## Widerruf externer Zugänge

Der Gateway prüft laufende externe Tische alle zehn Sekunden, auch bei geschlossenen Widgets. GameNest mit Sitzprotokoll 2 und die integrierten Zugänge für VTT und Scribble.rs verwenden einmalige Starttickets mit 30 Sekunden Gültigkeit. Ein Sitz läuft bei ausbleibender Erneuerung nach 45 Sekunden ab. Der Widerruf schließt bestehende Spielverbindungen. Bei generischen HTTP-Providern muss die Gegenstelle den Widerruf selbst durchsetzen.

VTT und Scribble.rs verwenden einen eigenen HTTPS-Host pro privater Instanz. Das Sitzcookie ist Secure, HttpOnly und partitioniert. Der Zugang kontrolliert die gesamte Instanz. Sie darf keine anderen Spiele, Verwaltungsdienste oder privaten Daten enthalten. Kein öffentliches Port-Mapping für den Spielserver selbst. Das interne HTTP-Netz muss vertrauenswürdig sein. Ticket-Header, Cookies und URL-Fragmente dürfen nicht protokolliert werden.
