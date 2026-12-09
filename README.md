# Games 1.2.18 (build 29)

A personal games app for iPhone and Android (Pixel), built with Flutter. The Flutter shell shows one offline web page (`assets/web/index.html`) in a WebView. There is no account, no server and no network use, and the app needs no keys.

## Games

- **Minesweeper**
- **Solitaire** (Klondike, draw 3)
- **Blackjack**
- **Sudoku** (4 levels: easy, medium, hard, extreme; draw-a-digit handwriting pad, numpad, notes, hint and check)

## Layout

- Adapts to phone portrait and landscape, and to the iPhone Duo front and inner screens.
- Re-lays out after switching screens or rotating, so the layout matches a fresh start on that view.
- Solitaire uses one fixed card size and fixed column gaps, so cards do not resize or change spacing as stacks grow.
- The status bar icons are white on the dark background.
- After rotating from landscape back to portrait, the page no longer keeps a leftover landscape-width layout (fixed in 1.2.18).

Card artwork sources and licenses are listed in `assets/web/CARD_ART_LICENSES.txt`.

## Project layout

- `lib/main.dart`: the Flutter shell (WebView, status bar style, view-size updates to the page).
- `assets/web/index.html`: all four games.
- `ios/`, `android/`: platform projects.
- `test/`, `tool/`: Dart and Node.js checks and older page snapshots used as expected-red fixtures.

## Build

You need Flutter (Dart SDK `^3.13.5`) with the iOS and/or Android toolchains. No keys, API tokens or signing files are included or needed.

```sh
flutter pub get
flutter analyze
flutter test        # some checks also need Node.js
```

- **iPhone:** open `ios/Runner.xcworkspace` in Xcode and choose your own team under Signing & Capabilities (the Apple team ID was removed from this repository), or set `DEVELOPMENT_TEAM` in `ios/Runner.xcodeproj/project.pbxproj`. Then run `flutter build ios --release`.
- **Android:** `flutter build apk --release`. The release build currently uses the debug signing key (the Flutter template default), so add your own signing config before publishing to a store.

## License

No license has been chosen yet for the app code. All rights reserved by the author. Third-party card art licenses are in `assets/web/CARD_ART_LICENSES.txt`.
