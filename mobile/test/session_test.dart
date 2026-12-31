import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pragati_ai/core/api.dart';
import 'package:pragati_ai/core/realtime.dart';
import 'package:pragati_ai/core/session.dart';
import 'package:pragati_ai/main.dart';

class _OfflineRealtime extends Realtime {
  @override
  void connect(String token) {}
}

void main() {
  late String role;
  Object? modules;
  var expired = false;

  /// Calls the app made to the Android side, and the notification that was tapped.
  const push = MethodChannel('pragati/push');
  late List<MethodCall> pushCalls;
  String? tapped;

  Future<Session> start(WidgetTester tester, {Map<String, String> saved = const {}}) async {
    FlutterSecureStorage.setMockInitialValues({...saved});
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(push, (call) async {
      pushCalls.add(call);
      if (call.method == 'status') return 'on';
      if (call.method != 'takeTarget') return null;
      final target = tapped;
      tapped = null;
      return target;
    });
    final api = Api(
      baseUrl: 'http://test',
      client: MockClient((r) async {
        final path = r.url.path.replaceFirst('/api', '');
        if (expired) return http.Response('{"success":false,"error":{"message":"Expired"}}', 401);
        final user = {'id': 1, 'name': 'Asha', 'email': 'asha@x.in', 'role': role};
        final data = switch (path) {
          '/auth/login' => {'token': 'abc', 'user': user},
          '/auth/me' => {
            'user': user,
            'business': {'name': 'Asha Stores', 'allowed_modules': modules},
          },
          '/notifications/vapid-public-key' => {'publicKey': 'key'},
          '/whatsapp/conversations/7' => {
            'id': 7,
            'contact': {'name': 'Kabir'},
          },
          '/whatsapp/conversations/7/messages' => <Object>[],
          _ => <String, Object>{},
        };
        return http.Response(jsonEncode({'success': true, 'data': data}), 200);
      }),
    );
    final session = Session(api, _OfflineRealtime());
    await tester.pumpWidget(PragatiApp(session: session));
    await session.restore();
    await tester.pumpAndSettle();
    return session;
  }

  Future<void> signIn(WidgetTester tester) async {
    await tester.enterText(find.byType(TextFormField).first, 'asha@x.in');
    await tester.enterText(find.byType(TextFormField).last, 'secret');
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
  }

  setUp(() {
    role = 'owner';
    modules = null;
    expired = false;
    pushCalls = [];
    tapped = null;
  });

  testWidgets('sign in, stay signed in, sign out', (tester) async {
    final session = await start(tester);
    await signIn(tester);
    expect(find.text('Asha Stores'), findsOneWidget);
    expect(await session.storage.read(key: 'token'), 'abc');

    await tester.tap(find.text('More').last);
    await tester.pumpAndSettle();
    await tester.ensureVisible(find.text('Sign out'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Sign out'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Sign out'));
    await tester.pumpAndSettle();
    expect(find.widgetWithText(FilledButton, 'Sign in'), findsOneWidget);
    expect(await session.storage.read(key: 'token'), isNull);
  });

  testWidgets('an expired sign-in returns to the sign-in screen and says why', (tester) async {
    expired = true;
    final session = await start(tester, saved: {'token': 'old'});
    expect(find.text('Your sign-in has expired. Sign in again.'), findsOneWidget);
    expect(await session.storage.read(key: 'token'), isNull);
  });

  testWidgets('agents only see what the website shows them', (tester) async {
    role = 'agent';
    await start(tester);
    await signIn(tester);
    expect(find.text('Contacts'), findsOneWidget);
    expect(find.text('Campaigns'), findsNothing);
    expect(find.text('Leads'), findsNothing);
  });

  testWidgets('modules that are switched off are hidden', (tester) async {
    modules = ['inbox'];
    await start(tester);
    await signIn(tester);
    expect(find.text('Inbox'), findsOneWidget);
    expect(find.text('Campaigns'), findsNothing);
  });

  testWidgets('super admins are sent to the website', (tester) async {
    role = 'superadmin';
    await start(tester);
    await signIn(tester);
    expect(find.text('Super admin accounts work on the website only.'), findsOneWidget);
  });

  testWidgets('phone notifications start on sign-in and stop on sign-out', (tester) async {
    role = 'agent';
    final session = await start(tester);
    expect(pushCalls.where((c) => c.method == 'start'), isEmpty);
    await signIn(tester);
    final started = pushCalls.singleWhere((c) => c.method == 'start').arguments as Map;
    expect((started['token'], started['agent'], started['vapid']), ('abc', true, 'key'));

    pushCalls.clear();
    await session.logout();
    await tester.pumpAndSettle();
    expect(pushCalls.map((c) => c.method), contains('stop'));
  });

  testWidgets('tapping a notification opens its chat, and that chat stops notifying', (tester) async {
    tapped = 'chat/7';
    await start(tester, saved: {'token': 'abc'});
    expect(find.text('Kabir'), findsOneWidget);
    expect(pushCalls.lastWhere((c) => c.method == 'showChat').arguments, 7);

    await tester.pageBack();
    await tester.pumpAndSettle();
    expect(pushCalls.lastWhere((c) => c.method == 'showChat').arguments, isNull);

    // The same thing while the app is already running.
    tapped = 'chat/7';
    await tester.binding.defaultBinaryMessenger.handlePlatformMessage(
      push.name,
      push.codec.encodeMethodCall(const MethodCall('opened')),
      (_) {},
    );
    await tester.pumpAndSettle();
    expect(find.text('Kabir'), findsOneWidget);
  });
}
