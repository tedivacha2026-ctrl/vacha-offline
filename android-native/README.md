# Team Vacha Android camera build

This Android shell loads the existing Team Vacha web app and adds a native CameraX capture screen. In the native camera screen, staff can take up to five still photos in one open session, tap to focus, pinch to zoom, then return the whole set to the article form.

The APK has its own Android WebView storage profile. It does not automatically share the Chrome PWA's locally saved IndexedDB data, login, or app configuration. A first launch may therefore require the existing sync URL/team configuration to be entered again; server-synced articles remain available after setup and synchronization.

## Build

Open this directory in Android Studio or build it with Gradle 8.13, JDK 17, and Android SDK 36:

    gradle :app:assembleDebug

The debug APK is written to app/build/outputs/apk/debug/app-debug.apk. GitHub Actions also builds and uploads this APK for each Android source update.
