import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'api.dart';
import 'json.dart';
import 'push.dart';
import 'realtime.dart';

enum SessionStatus { loading, signedOut, signedIn, unreachable }

class Session extends ChangeNotifier {
  Session(this.api, this.realtime, {Push? push, this.storage = const FlutterSecureStorage()}) : push = push ?? Push() {
    api.onSignedOut = () => _clear(message: 'Your sign-in has expired. Sign in again.');
  }

  static const _tokenKey = 'token';

  final Api api;
  final Realtime realtime;
  final Push push;
  final FlutterSecureStorage storage;

  SessionStatus status = SessionStatus.loading;
  Json user = {};
  Json business = {};

  /// Why the user was signed out, shown once on the sign-in screen.
  String notice = '';

  String get role => user.str('role');
  bool hasRole(List<String> roles) => roles.contains(role);
  bool get canManage => hasRole(['owner', 'admin', 'marketer']);
  bool get isAdmin => hasRole(['owner', 'admin']);

  /// The platform admin can switch modules off for a business.
  bool hasModule(String key) {
    final allowed = business['allowed_modules'];
    return allowed is! List || allowed.contains(key);
  }

  Future<void> restore() async {
    status = SessionStatus.loading;
    notifyListeners();
    try {
      api.token = await storage.read(key: _tokenKey);
    } catch (_) {
      // The phone can lose its encryption key, for example after a restore. Signing in again fixes it.
      await _clear();
      return;
    }
    if (api.token == null) {
      status = SessionStatus.signedOut;
      notifyListeners();
      return;
    }
    try {
      await _loadProfile();
    } on ApiException catch (e) {
      if (status == SessionStatus.signedOut) return;
      // Keep the saved sign-in when the server just can't be reached.
      if (e.status == 403 || e.status == 404) {
        await _clear(message: e.message);
      } else {
        status = SessionStatus.unreachable;
        notifyListeners();
      }
    }
  }

  Future<void> login(String email, String password) async {
    api.token = null;
    final res = await api.post('/auth/login', {'email': email, 'password': password});
    await _start(res.obj('data'));
  }

  Future<void> register(Json form) async {
    api.token = null;
    final res = await api.post('/auth/register', form);
    await _start(res.obj('data'));
  }

  Future<void> _start(Json data) async {
    if (data.obj('user').str('role') == 'superadmin') {
      throw ApiException('Super admin accounts work on the website only.');
    }
    api.token = data.str('token');
    try {
      await _loadProfile();
    } catch (_) {
      api.token = null;
      rethrow;
    }
    await storage.write(key: _tokenKey, value: api.token);
  }

  Future<void> _loadProfile() async {
    final data = (await api.get('/auth/me')).obj('data');
    user = data.obj('user');
    business = data.obj('business');
    notice = '';
    status = SessionStatus.signedIn;
    realtime.connect(api.token!);
    unawaited(_startPush(api.token!));
    notifyListeners();
  }

  Future<void> _startPush(String token) async {
    if (!push.supported) return;
    try {
      final key = (await api.get('/notifications/vapid-public-key')).obj('data').str('publicKey');
      // The user may have signed out in the meantime.
      if (key.isEmpty || api.token != token) return;
      await push.start(token: token, isAgent: role == 'agent', vapidKey: key);
    } on ApiException {
      // Tried again the next time the app starts.
    }
  }

  Future<void> logout() async {
    final done = api.post('/auth/logout').then((_) {}, onError: (_) {});
    await _clear();
    await done;
  }

  Future<void> _clear({String message = ''}) async {
    api.token = null;
    user = {};
    business = {};
    notice = message;
    status = SessionStatus.signedOut;
    realtime.disconnect();
    unawaited(push.stop());
    notifyListeners();
    try {
      await storage.delete(key: _tokenKey);
    } catch (_) {}
  }
}
