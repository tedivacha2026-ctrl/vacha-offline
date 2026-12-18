# Team Vacha Kiosk Verwaltung 2.0 – Android 5

Separate Test-App für Android 5 und neuer. Die bisherige Kiosk-App und Team Vacha bleiben installiert. Die Verwaltung muss über einen PC mit Android Platform Tools und USB-Debugging als Device Owner eingerichtet werden. Ob das ohne Zurücksetzen möglich ist, hängt vom Android-Gerät und seinen Konten ab. Die App setzt das Tablet nicht zurück.

## Vorbereitung

Team Vacha synchronisieren und eine Sicherung erstellen. Offene Aufträge prüfen. Den bestehenden Team-Vacha-Kiosk und Team Vacha vorerst nicht deinstallieren. Android Platform Tools von https://developer.android.com/tools/releases/platform-tools laden. USB-Debugging in den Entwickleroptionen aktivieren und das Tablet per USB anschließen. Den eigenen PC am Tablet für USB-Debugging bestätigen.

## Einrichtung

1. Team-Vacha-Kiosk-Verwaltung-Android5.apk installieren und öffnen. Einen eigenen Admin-PIN mit 6–8 Ziffern festlegen und sicher aufbewahren.
2. Am PC im Platform-Tools-Ordner adb devices ausführen. Das Tablet muss als device erscheinen. Unter Windows ggf. .\\adb.exe statt adb verwenden.
3. Am PC ausführen:
   adb shell dpm set-device-owner de.teamvacha.kiosk.managed/de.teamvacha.kiosk.KioskAdminReceiver
4. Bei einer Fehlermeldung stoppen und die Meldung prüfen. Android kann die Einrichtung wegen vorhandener Konten oder eines bereits verwalteten Geräts ablehnen. Es wird nichts automatisch zurückgesetzt. Konten nicht unüberlegt entfernen.
5. Die Verwaltungs-App erneut öffnen und den Admin-PIN eingeben. Erst dann „Kiosk-Sperre einschalten“ wählen. Falls gewünscht, bei der Home-Auswahl die Verwaltungs-App als Start-App wählen.
6. Prüfen, ob das Viereck, Home, Benachrichtigungsleiste und Wegwischen den Zugriff auf andere Apps verhindern. Kamera, Fotoauswahl, Sync und Druck vor dem Einsatz testen. Android kann externe Kamera- oder Dateiauswahl-Apps im Sperrmodus blockieren. Diese Version gibt sie absichtlich nicht pauschal frei.

## Verlassen

In Team Vacha Zurück drücken, bis der Verwaltungsbildschirm erscheint. Dort innerhalb von 12 Sekunden „Admin-PIN eingeben“ wählen. Im Admin-Bereich „Kiosk-Sperre ausschalten“ wählen. Die Geräteverwaltung bleibt eingerichtet. Bei vergessenem PIN kann die Wiederherstellung ein Zurücksetzen erfordern. PIN daher sicher aufbewahren.

Die Sperre verwendet Android Lock Task mit Device Owner. Dies ist ein Testbuild und wurde nicht auf einem MEDION LIFETAB P8314 geprüft. Die Android-Version ist veraltet. Vor dem Mitarbeitereinsatz alle Ausstiegs- und Wiederanlaufwege prüfen.
