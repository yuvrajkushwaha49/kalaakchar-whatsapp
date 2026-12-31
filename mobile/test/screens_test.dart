import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pragati_ai/core/api.dart';
import 'package:pragati_ai/core/json.dart';
import 'package:pragati_ai/core/realtime.dart';
import 'package:pragati_ai/core/session.dart';
import 'package:pragati_ai/core/theme.dart';
import 'package:pragati_ai/screens/auth/login_screen.dart';
import 'package:pragati_ai/screens/auth/register_screen.dart';
import 'package:pragati_ai/screens/campaigns/new_campaign_screen.dart';
import 'package:provider/provider.dart';

void main() {
  late List<(String, Json)> sent;

  Future<void> show(WidgetTester tester, Widget screen, [Map<String, Object> replies = const {}]) async {
    sent = [];
    tester.view.physicalSize = const Size(390, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = Api(
      baseUrl: 'http://test',
      client: MockClient((r) async {
        final key = '${r.method} ${r.url.path.replaceFirst('/api', '')}';
        if (r.method != 'GET') sent.add((key, Json.from(jsonDecode(r.body) as Map)));
        final reply = replies[key];
        return http.Response(jsonEncode({'success': reply != null, 'data': reply}), reply == null ? 500 : 200);
      }),
    );
    final session = Session(api, Realtime());
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          ChangeNotifierProvider.value(value: session),
          Provider.value(value: api),
          Provider.value(value: session.realtime),
        ],
        child: MaterialApp(theme: buildTheme(), home: screen),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('sign-in asks for both fields before it calls the server', (tester) async {
    await show(tester, const LoginScreen());
    await tester.tap(find.widgetWithText(FilledButton, 'Sign in'));
    await tester.pumpAndSettle();
    expect(find.text('Enter a valid email address.'), findsOneWidget);
    expect(find.text('Enter your password.'), findsOneWidget);
    expect(sent, isEmpty);
  });

  testWidgets('sign-up needs a verified email and matching, allowed passwords', (tester) async {
    await show(tester, const RegisterScreen());
    final fields = find.byType(TextFormField);
    for (final (i, text) in ['Asha Stores', 'Asha Rao', '9876543210', 'shop@x.in', 'asha12345', 'other'].indexed) {
      await tester.enterText(fields.at(i), text);
    }
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Password cannot contain your name or email address.'), findsOneWidget);
    expect(find.text('Passwords do not match.'), findsOneWidget);

    await tester.enterText(fields.at(4), 'blue-River-42');
    await tester.enterText(fields.at(5), 'blue-River-42');
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(find.text('Verify your email address before you create the account.'), findsOneWidget);
    expect(sent, isEmpty);
  });

  group('new campaign', () {
    final choices = <String, Object>{
      'GET /whatsapp/accounts': [
        {'id': 1, 'display_name': 'Sales', 'phone_number': '+911', 'connection_status': 'CONNECTED'},
      ],
      'GET /whatsapp/templates': [
        {
          'id': 5,
          'whatsapp_account_id': 1,
          'name': 'welcome',
          'components': [
            {'type': 'BODY', 'text': 'Hi {{1}}'},
          ],
        },
      ],
      'GET /contact-groups': [
        {'id': 9, 'name': 'VIP', 'member_count': 3},
      ],
      'GET /contacts/tags': <Object>[],
    };

    Future<void> fill(WidgetTester tester, {required bool audience}) async {
      await tester.enterText(find.byType(TextFormField).first, 'Diwali');
      await tester.tap(find.byType(DropdownButtonFormField<int>).last);
      await tester.pumpAndSettle();
      await tester.tap(find.text('welcome').last);
      await tester.pumpAndSettle();
      if (audience) {
        await tester.tap(find.text('Choose groups'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('VIP'));
        await tester.pump();
        await tester.tap(find.text('Use 1 chosen'));
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Check and continue'));
      // Not pumpAndSettle: the button spins for as long as the confirmation is open.
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
    }

    testWidgets('never calls the server without an audience', (tester) async {
      await show(tester, const NewCampaignScreen(), choices);
      await fill(tester, audience: false);
      expect(find.text('Choose who gets this campaign.'), findsOneWidget);
      expect(sent, isEmpty);
    });

    testWidgets('stops when the server check finds a problem', (tester) async {
      await show(tester, const NewCampaignScreen(), {
        ...choices,
        'POST /campaigns/preflight': {
          'canProceed': false,
          'issues': ['Number disconnected.'],
          'audienceCount': 3,
        },
      });
      await fill(tester, audience: true);
      expect(find.text('Number disconnected.'), findsOneWidget);
      expect(sent.map((s) => s.$1), ['POST /campaigns/preflight']);
    });

    testWidgets('sends only after the person confirms', (tester) async {
      await show(tester, const NewCampaignScreen(), {
        ...choices,
        'POST /campaigns/preflight': {'canProceed': true, 'issues': <String>[], 'audienceCount': 3},
        'POST /campaigns': {'id': 77},
        'POST /campaigns/77/start': {'ok': true},
      });
      await fill(tester, audience: true);
      expect(find.textContaining('3 contacts straight away'), findsOneWidget);
      expect(sent.length, 1);
      await tester.tap(find.text('Send now'));
      await tester.pumpAndSettle();
      expect(sent.map((s) => s.$1).skip(1), ['POST /campaigns', 'POST /campaigns/77/start']);
      final body = sent[1].$2;
      expect(body['groupIds'], [9]);
      expect(body['variableMappings'], {'1': 'contact.name', 'var_1': 'contact.name'});
      expect(body['scheduledAt'], isNull);
    });
  });
}
