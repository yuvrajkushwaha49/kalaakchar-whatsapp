import 'package:flutter/foundation.dart';

/// Server address, set at build time:
///   flutter build apk --release --dart-define=SERVER_URL=https://your-domain.com
const _serverUrl = String.fromEnvironment('SERVER_URL');

/// Empty when a release build was made without SERVER_URL.
final String serverUrl = () {
  if (_serverUrl.isNotEmpty) return _serverUrl.replaceAll(RegExp(r'/+$'), '');
  if (kReleaseMode) return '';
  // An Android emulator reaches the computer it runs on at 10.0.2.2.
  final host = !kIsWeb && defaultTargetPlatform == TargetPlatform.android ? '10.0.2.2' : 'localhost';
  return 'http://$host:5000';
}();
