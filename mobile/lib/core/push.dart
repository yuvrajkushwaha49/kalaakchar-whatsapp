import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

import 'config.dart';

enum PushStatus { on, waiting, blocked, unavailable }

/// Phone notifications, which arrive even when the app is closed. Android only.
///
/// The Android side (PushReceiver.kt) receives and shows them. This class tells it who is signed in.
class Push {
  Push() {
    if (supported) {
      _channel.setMethodCallHandler((call) async {
        if (call.method == 'opened') _opened.add(null);
      });
    }
  }

  static const _channel = MethodChannel('pragati/push');

  final _opened = StreamController<void>.broadcast();
  final _chats = <int>[];

  bool get supported => !kIsWeb && defaultTargetPlatform == TargetPlatform.android;

  /// A notification was tapped while the app was running. Read it with [takeTarget].
  Stream<void> get opened => _opened.stream;

  /// [vapidKey] is the backend's public Web Push key.
  Future<void> start({required String token, required bool isAgent, required String vapidKey}) =>
      _call('start', {'server': serverUrl, 'token': token, 'agent': isAgent, 'vapid': vapidKey});

  Future<void> stop() => _call('stop');

  /// Messages of the chat on screen don't show a notification.
  void chatOpened(int id) {
    _chats.add(id);
    _call('showChat', id);
  }

  void chatClosed(int id) {
    _chats.remove(id);
    _call('showChat', _chats.lastOrNull);
  }

  /// What the tapped notification is about, such as `chat/12` or `/campaigns/3`. Null when none was tapped.
  Future<String?> takeTarget() => _call('takeTarget');

  Future<PushStatus> status() async => PushStatus.values.asNameMap()[await _call('status')] ?? PushStatus.unavailable;

  Future<void> openSettings() => _call('openSettings');

  Future<String?> _call(String method, [Object? arguments]) async {
    if (!supported) return null;
    try {
      return await _channel.invokeMethod<String>(method, arguments);
    } on MissingPluginException {
      return null; // Widget tests have no Android side.
    } on PlatformException catch (e) {
      // Notifications must never stop the rest of the app from working.
      debugPrint('Push $method failed: ${e.message}');
      return null;
    }
  }
}
