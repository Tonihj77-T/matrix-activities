Vorabversion. Sicherheitsprobleme bitte vertraulich über GitHub Private Vulnerability Reporting melden, soweit aktiviert. Keine Tokens, Raumdaten oder Karten in Issues posten.

GameNest: Kein öffentlicher Betrieb des LAN-Servers. server.js exponiert /network-info, /api/rooms, /api/seat-status und Debug-Routen. Nur die Regelmodule für Schach, Reversi, Vier in einer Reihe und Old Maid werden geladen. Keine fremden Renderer, Grafiken oder Marken-Kartenspiele. Wilde Acht wird separat über die MIT-deklarierten Crazy-Eights-Regelmodule geladen. Die npm-Pakete enthalten keine eigenen Lizenzdateien. Herkunft und Rechte vor öffentlicher Distribution abschließend klären.

Referenzstände für weitere Prüfung (keine Freigabe oder eingebundene Abhängigkeit):
- tannerkrewson/rocketcrab 1ddb4f16b15ce81f150d399c9365809f101880a2
- ArnoldSmith86/virtualtabletop cdc2a5e0f9d36532fc0e66f4447355d016544ddf
- nordeck/matrix-widget-toolkit 9b66646f99b5ce4b5f251c155e4dfd3f54e24d78

## Betrieb und Datenschutz

Der Homeserver des Bots liefert die Mitgliedschaft. Für Statusabfragen wird die Antwort pro Raum vier Sekunden zwischengespeichert. Spielaktionen und die Code-Einlösung prüfen die Mitgliedschaft erneut. Abmelden sperrt auch offene Übergabecodes der Sitzung. Dazu kommen mögliche Verzögerungen der Föderation. Bei veränderter Join-Event-ID (auch nach Profiländerungen) muss sich der Benutzer neu anmelden. Der nächste berechtigte Zugriff beendet einen Tisch mit veralteter Sitzbindung. Bei Homeserver-Fehlern werden keine neuen Züge zugelassen. Bereits im Browser gesehene Informationen können nicht zurückgerufen werden.

Der Bot prüft Anmeldebefehle nur auf ausdrückliche Bestätigung. Er ruft dazu bis zu zehn Nachrichten des angegebenen Senders ab. Keine Nachrichtentexte werden protokolliert. Der Betreiber und der Homeserver sind Vertrauensstellen. Die Spielzüge sind über TLS geschützt, nicht Ende-zu-Ende verschlüsselt. Private Karten liegen im Klartext im Serverzustand. Volume und Backups verschlüsseln und nur Administratoren zugänglich machen.

SQLite speichert Raum, MXIDs, Mitgliedschaftsereignis-IDs und Spielzustand bis zwei Stunden nach der letzten Aktion. Sitzungen gelten eine Stunde, Handoff-Codes 60 Sekunden, Bestätigungen zwei Minuten. Schlüssel werden gehasht, verbrauchte OpenID-Hashes einen Tag gesperrt. Nur Issuer mit entsprechend kurzlebigen OpenID-Tokens freigeben. Bereinigung im Minutentakt ist keine sichere Löschung aus WAL oder Backups. Bei kompromittiertem Bot Token am Homeserver widerrufen, Ersatz konfigurieren, Dienst stoppen und Sitzungsdaten löschen.

Vor dem Internetbetrieb eine zusätzliche Ratenbegrenzung pro Client am Reverse-Proxy konfigurieren. Der Prozess zählt Anfragen anhand der unmittelbaren Quelladresse. Ein gemeinsamer Proxy teilt sein Budget unter allen Nutzern. Keine weiteren Seiten auf der Activities-Origin hosten. Nur kontrollierte Widget-Hosts eintragen. Das Gateway lädt geprüfte Regelmodule im selben Prozess und bietet keine Sandbox für fremden Code.

## Sicherung und Updates

Vor einem Update Image-ID und Git-Commit notieren, Dienst mit docker compose stop anhalten und das gesamte Volume einschließlich WAL und SHM sichern. Für eine Wiederherstellung in ein leeres Volume kopieren, Besitz UID 1000 prüfen, mit der passenden früheren Image-Version starten. Abgelaufene oder widerrufene Sitzungen aus Sicherungen können erneut gültig werden. Vor Wiederfreigabe die Tabellen keys und rooms im gestoppten Dienst leeren, wenn die Sicherung nicht vertrauenswürdig aktuell ist. Healthcheck, Anmeldung und Testpartie in einem getrennten Raum wiederholen. Keine parallelen Instanzen mit gemeinsamem Volume betreiben.

Upstream-Wechsel nur nach Prüfung von NOTICE, Quellvergleich, npm audit, Tests und Sichtkontrolle der privaten Spielansichten. Das Image enthält /app/sbom.json für npm-Pakete. Die kopierten GameNest-Dateien sind separat in NOTICE dokumentiert.
