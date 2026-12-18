# Team Vacha Kiosk 1.0

Separater Android-Launcher für das Paket de.teamvacha.tablet.legacy.v6, Mindestversion Android 5.0 (API 21).

Nach Installation öffnen, einen Admin-PIN festlegen und Home drücken. Team Vacha Kiosk als Start-App und „Immer“ auswählen. Die Oberfläche öffnet Team Vacha nach fünf Sekunden erneut, wenn der Launcher im Vordergrund ist. Im Launcher kann über den Admin-PIN der Administratorbereich geöffnet werden. Der Bereich schließt sich beim Verlassen des Launchers. Die Android-Einstellungen können dort geöffnet werden. Zum Rückbau als Admin die Standard-Start-App ändern.

Dies ist ein einfacher Launcher. Ohne verwalteten Android-Lock-Task-Modus kann er den Zugriff über Systemleisten, externe Apps oder andere Systemwege nicht zuverlässig verhindern. Er ist keine vollständige Gerätesperre. Vor dem Einsatz Kamera, Dateiauswahl, Druck und Synchronisierung testen. Ein verwalteter Kiosk erfordert zusätzliche Provisionierung und kann externe Kamera-Apps sperren.

Das Projekt benötigt Android SDK 35, Gradle 8.9 und JDK 17. Build mit gradle -p kiosk-android5 :app:assembleDebug. Debug-APK ist mit einem Entwicklungsschlüssel signiert. Bei Updates denselben Signaturschlüssel verwenden.
