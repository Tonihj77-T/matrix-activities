# Activities im laufenden Sable-Anruf

Der optionale Client-Patch für Sable Web 26.12.3 ergänzt die native Anrufsteuerung. Bei einem aktiven Anruf sucht Sable automatisch das Activities-Widget des aktuellen Raums. Der Spielcontroller öffnet es im vorhandenen CallView. Auf schmalen Bildschirmen erscheint es unter dem Video. Ein Klick zum Öffnen bleibt erforderlich, damit Sable keine externen Inhalte ungefragt lädt.

Die MatrixRTC-Sitzung, die Geräte und die Mediensteuerung bleiben in Sable. Der Patch nutzt Sables WidgetView mit dessen OpenID- und Berechtigungsdialogen. Er übernimmt nur den konfigurierten HTTPS-Ursprung und den Pfad `/widget`. Konto und Raum stammen aus der aktiven Sitzung. Eine im Widget hinterlegte Call-URL wird verworfen.

## Einrichtung für Betreiber

Im Matrix-Activities-Verzeichnis die geprüfte Sable-Version auschecken und den Patch anwenden.

```sh
git clone --branch v26.12.3 --depth 1 https://github.com/SableClient/sable-next.git ../sable-next
git -C ../sable-next apply "$PWD/scripts/sable-call.patch"
```

Die [Build-Voraussetzungen von Sable](https://github.com/SableClient/sable-next/tree/v26.12.3) installieren und die eigene Activities-Domain ohne abschließenden Schrägstrich beim Build setzen.

```sh
cd ../sable-next
pnpm install --frozen-lockfile
VITE_ACTIVITIES_ORIGIN=https://activities.example.org pnpm build
```

Die angepasste Version unter der eigenen Sable-Domain ausliefern, diese Domain in `FRAMES` eintragen und im Raum das [Activities-Widget](README.md#als-widget-in-element-oder-sable) hinzufügen. Ist die Build-Variable leer, bleibt die Erweiterung deaktiviert. Die Option `CALL_URL` wird für diesen Weg nicht benötigt.

## Testumfang

Für den Test aus Matrix Activities mit installierten npm-Abhängigkeiten, gebautem Sable-WASM und Playwright Chromium `./scripts/check-sable.sh ../sable-next` ausführen. Das Skript legt das Widget vorübergehend als Testdatei im Sable-Verzeichnis ab.

Der Chromium-Test verwendet Sables CallView mit einer simulierten CallSession und dem echten Activities-Frontend bis zur OpenID-Anmeldung. Er prüft Raum, Benutzer, Widget-ID, Erhalt von Videokachel und Steuerung sowie das schmale Layout. Die beiden Live-Medienströme und die föderierte Anmeldung müssen zusätzlich in einer realen Installation geprüft werden.

## Lizenz

`scripts/sable-call.patch` enthält Änderungen an Sable, Revision `f707103f1fa9357d946a8e1463277c4b37948dab`, unter [AGPL-3.0-or-later](https://github.com/SableClient/sable-next/blob/v26.12.3/LICENSE). Beim Betrieb der angepassten Version den zugehörigen Quellcode für Nutzer zugänglich machen und die Markenrichtlinien von Sable beachten.
