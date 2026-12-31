# Pragati AI mobile app

Flutter app for Android and iOS. It uses the same backend, accounts and data as the website.

## Run while developing

Start the backend on port 5000, then:

```
flutter pub get
flutter run
```

- **Android emulator / iOS simulator:** finds the backend on this computer by itself.
- **Real phone on the same Wi-Fi:** give it the computer's address, for example
  `flutter run --dart-define=SERVER_URL=http://192.168.1.10:5000`

## Build for release

Release builds need the live server's `https://` address. Plain `http://` is blocked.

```
flutter build apk --release --target-platform android-arm64 --dart-define=SERVER_URL=https://app.pragatiai.kalaakchar.in
flutter build appbundle --release --dart-define=SERVER_URL=https://app.pragatiai.kalaakchar.in
```

The APK is for installing directly; the app bundle is for Play Store. iOS builds need a Mac with Xcode:
`flutter build ipa --dart-define=SERVER_URL=https://app.pragatiai.kalaakchar.in`.

Raise `version` in `pubspec.yaml` before each store upload.

## Android signing

Without a key, release builds are signed with the debug key and Play Store rejects them. Create a key once:

```
keytool -genkey -v -keystore upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
```

Put `upload.jks` in `android/` and create `android/key.properties`:

```
storeFile=upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Both files are ignored by git. Keep a backup: the same key signs every update.

## Phone notifications (Android)

New customer messages and campaign updates arrive even when the app is closed. No Firebase project is needed: the app
subscribes to the backend's Web Push (`/api/notifications/push-subscribe`) through Google Play services, the same way a
browser does.

- `PushReceiver.kt` receives messages, `Notifications.kt` shows them, `lib/core/push.dart` is the Flutter side.
- The backend sends every message to the whole business, so the phone asks the server before it shows a chat to an agent.
- **More > Phone notifications** in the app shows whether they work.
- Some phones (Xiaomi, Oppo, Vivo, Realme) block closed apps. There, allow **Autostart** for Pragati AI and set its
  battery use to **No restrictions**.
- Phones without Google Play services, and iPhones, get no notifications.

## Checks

```
flutter analyze
flutter test
```

## Code

- `lib/core`: server calls, session, live updates, theme, formatting
- `lib/widgets`: shared fields, lists, charts
- `lib/screens`: one folder or file per screen

To change the app icon, replace `assets/icon.png` and `assets/icon_foreground.png`, then run
`dart run flutter_launcher_icons`.
