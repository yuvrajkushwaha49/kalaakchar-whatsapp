import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:image_picker_platform_interface/image_picker_platform_interface.dart';
import 'package:plugin_platform_interface/plugin_platform_interface.dart';
import 'package:pragati_ai/core/api.dart';
import 'package:pragati_ai/core/json.dart';
import 'package:pragati_ai/core/realtime.dart';
import 'package:pragati_ai/core/session.dart';
import 'package:pragati_ai/core/theme.dart';
import 'package:pragati_ai/screens/auth/login_screen.dart';
import 'package:pragati_ai/screens/auth/register_screen.dart';
import 'package:pragati_ai/screens/campaigns/campaign_detail_screen.dart';
import 'package:pragati_ai/screens/campaigns/new_campaign_screen.dart';
import 'package:pragati_ai/screens/dashboard_screen.dart';
import 'package:pragati_ai/screens/inbox/chat_screen.dart';
import 'package:pragati_ai/screens/inbox/template_picker.dart';
import 'package:provider/provider.dart';

/// A gallery where the person always picks [file].
class _Gallery extends ImagePickerPlatform with MockPlatformInterfaceMixin {
  _Gallery(this.file);

  final XFile file;

  @override
  Future<XFile?> getImageFromSource({
    required ImageSource source,
    ImagePickerOptions options = const ImagePickerOptions(),
  }) async => file;
}

void main() {
  late List<(String, Json)> sent;

  Future<void> show(WidgetTester tester, Widget screen, [Map<String, Object> replies = const {}, Json? user]) async {
    sent = [];
    tester.view.physicalSize = const Size(390, 1600);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final api = Api(
      baseUrl: 'http://test',
      client: MockClient((r) async {
        final key = '${r.method} ${r.url.path.replaceFirst('/api', '')}';
        if (r.headers['content-type']?.startsWith('multipart/') ?? false) {
          sent.add((key, {'multipart': latin1.decode(r.bodyBytes)}));
        } else if (r.method != 'GET') {
          sent.add((key, Json.from(jsonDecode(r.body) as Map)));
        }
        final reply = replies[key];
        return http.Response(jsonEncode({'success': reply != null, 'data': reply}), reply == null ? 500 : 200);
      }),
    );
    final session = Session(api, Realtime());
    if (user != null) session.user = user;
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

  testWidgets('a customer photo is shown instead of the word Photo', (tester) async {
    const photo = {'direction': 'INBOUND', 'message_type': 'image', 'message_body': '📷 Photo'};
    await show(tester, const Scaffold(body: MessageBubble({...photo, 'media_url': '/api/media/file/a.jpg'})));
    expect(find.byType(Image), findsOneWidget);
    expect(find.text('📷 Photo'), findsNothing);
    // The server could not fetch this one from WhatsApp.
    await show(tester, const Scaffold(body: MessageBubble({...photo, 'media_url': null})));
    expect(find.byType(Image), findsNothing);
    expect(find.text('📷 Photo'), findsOneWidget);
  });

  testWidgets('home sums up the week and only offers what the role may do', (tester) async {
    const replies = <String, Object>{
      'GET /analytics/dashboard': {
        'allMessagesTrend': [
          {'date': 'Jan 01', 'sent': 1500, 'delivered': '1100', 'received': 7, 'failed': 4},
          {'date': 'Jan 02', 'sent': 500, 'delivered': '500', 'received': 2, 'failed': 1},
        ],
        'recentCampaigns': [
          {'id': 1, 'name': 'Diwali', 'sent': 10, 'delivered': 4},
        ],
      },
      'GET /whatsapp/inbox/stats': {'unread': 2, 'open': 6, 'unassigned': 1},
      'GET /notifications': {'unreadCount': 0},
    };
    final home = DashboardScreen(onOpenInbox: () {});
    await show(tester, home, replies, {'role': 'owner', 'name': 'Asha Rao'});
    expect(find.text('2,000'), findsOneWidget);
    expect(find.text('80%'), findsOneWidget);
    expect(find.text('2 unread chats'), findsOneWidget);
    expect(find.text('4 of 10 delivered'), findsOneWidget);
    expect(find.text('New campaign'), findsOneWidget);

    await tester.pumpWidget(const SizedBox());
    await show(tester, home, replies, {'role': 'agent', 'name': 'Ravi'});
    expect(find.text('New campaign'), findsNothing);
    expect(find.text('Campaigns this week'), findsNothing);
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

  group('template with an image', () {
    const components = [
      {'type': 'HEADER', 'format': 'IMAGE'},
      {'type': 'BODY', 'text': 'Hello'},
    ];
    const uploaded = {'url': 'https://x.in/api/media/file/new.png', 'original_name': 'offer.png'};

    void gallery(String name, [int size = 10]) =>
        ImagePickerPlatform.instance = _Gallery(XFile.fromData(Uint8List(size), name: name, path: name));

    final replies = <String, Object>{
      'GET /whatsapp/accounts': [
        {'id': 1, 'display_name': 'Sales', 'connection_status': 'CONNECTED'},
      ],
      'GET /whatsapp/templates': [
        {'id': 5, 'whatsapp_account_id': 1, 'name': 'offer', 'components': components},
      ],
      'GET /contact-groups': [
        {'id': 9, 'name': 'VIP', 'member_count': 3},
      ],
      'GET /contacts/tags': <Object>[],
      'GET /media': [
        {'id': 1, 'title': 'Old', 'filename': 'b5_1.jpg', 'original_name': 'old.jpg', 'url': 'https://x.in/old.jpg'},
        {'id': 2, 'title': 'Not for WhatsApp', 'filename': 'b5_2.webp', 'url': 'https://x.in/2.webp'},
      ],
      'POST /media': uploaded,
      'POST /campaigns/preflight': {
        'canProceed': false,
        'issues': ['Stop here.'],
      },
    };

    Future<void> tap(WidgetTester tester, String text) async {
      await tester.tap(find.text(text).last);
      for (var i = 0; i < 5; i++) {
        await tester.pump(const Duration(milliseconds: 200));
      }
    }

    Future<void> openForm(WidgetTester tester) async {
      await show(tester, const NewCampaignScreen(), replies, {'role': 'owner'});
      await tester.enterText(find.byType(TextFormField).first, 'Diwali');
      await tester.tap(find.byType(DropdownButtonFormField<int>).last);
      await tester.pumpAndSettle();
      await tap(tester, 'offer');
    }

    Future<void> chooseVip(WidgetTester tester) async {
      await tap(tester, 'Choose groups');
      await tap(tester, 'VIP');
      await tap(tester, 'Use 1 chosen');
    }

    testWidgets('cannot go out without the image', (tester) async {
      await openForm(tester);
      await tap(tester, 'Check and continue');
      expect(find.text('Choose an image for this template.'), findsOneWidget);
      expect(sent, isEmpty);
    });

    testWidgets('uploads a photo and sends its address with the campaign', (tester) async {
      gallery('offer.png');
      await openForm(tester);
      await tap(tester, 'Choose image from phone');
      expect(sent.single.$1, 'POST /media');
      expect(
        sent.single.$2.str('multipart'),
        allOf(contains('name="file"'), contains('filename="offer.png"'), contains('content-type: image/png')),
      );
      await chooseVip(tester);
      await tap(tester, 'Check and continue');
      expect(sent.last.$1, 'POST /campaigns/preflight');
      expect(sent.last.$2['variableMappings'], {
        '__header_media_type': 'IMAGE',
        '__header_media_url': uploaded['url'],
        '__header_media_filename': 'offer.png',
      });
    });

    testWidgets('never uploads a file WhatsApp would refuse', (tester) async {
      await openForm(tester);
      gallery('moving.gif');
      await tap(tester, 'Choose image from phone');
      expect(find.textContaining('Use jpg, jpeg, png.'), findsOneWidget);
      gallery('huge.jpg', 5 * 1024 * 1024 + 1);
      await tap(tester, 'Choose image from phone');
      expect(find.textContaining('over 5 MB'), findsOneWidget);
      expect(sent, isEmpty);
    });

    testWidgets('can use an image uploaded before', (tester) async {
      await openForm(tester);
      await tap(tester, 'Choose from media library');
      expect(find.text('Not for WhatsApp'), findsNothing);
      await tap(tester, 'Old');
      expect(find.text('Change image from phone'), findsOneWidget);
    });

    Future<List<Json>> openInbox(WidgetTester tester, String role) async {
      final messages = <Json>[];
      final picker = TemplatePicker(accountId: 1, customerName: 'Asha', send: (m) async => messages.add(m));
      await show(tester, picker, replies, {'role': role});
      await tap(tester, 'offer');
      return messages;
    }

    testWidgets('in a chat, goes out only with the image', (tester) async {
      gallery('offer.png');
      final messages = await openInbox(tester, 'owner');
      await tap(tester, 'Send template');
      expect(find.text('Choose an image for this template.'), findsOneWidget);
      expect(messages, isEmpty);
      await tap(tester, 'Choose image from phone');
      await tap(tester, 'Send template');
      expect(messages.single, {
        'templateId': 5,
        'variableMappings': {
          '__header_media_type': 'IMAGE',
          '__header_media_url': uploaded['url'],
          '__header_media_filename': 'offer.png',
        },
      });
    });

    testWidgets('agents, who may not upload, use the media library in a chat', (tester) async {
      final messages = await openInbox(tester, 'agent');
      expect(find.text('Choose image from phone'), findsNothing);
      await tap(tester, 'Choose from media library');
      await tap(tester, 'Old');
      await tap(tester, 'Send template');
      expect(messages.single.obj('variableMappings')['__header_media_url'], 'https://x.in/old.jpg');
    });

    Map<String, Object> campaign(Object mappings) => {
      'GET /campaigns/7': {
        'campaign': {
          'id': 7,
          'name': 'Diwali',
          'status': 'completed',
          'total_recipients': 2,
          'failed_count': 2,
          'template_components': jsonEncode(components),
          'variable_mappings': mappings,
        },
        'recipients': <Object>[],
      },
      'POST /media': uploaded,
    };

    testWidgets('asks for a missing image before sending again', (tester) async {
      gallery('offer.png');
      await show(tester, const CampaignDetailScreen(id: 7), campaign('{}'), {'role': 'owner'});
      await tap(tester, 'Send again to failed contacts');
      await tap(tester, 'Send now');
      expect(sent, isEmpty);
      await tap(tester, 'Choose image from phone');
      await tap(tester, 'Send now');
      expect(sent.last.$1, 'POST /campaigns/7/resend');
      expect(sent.last.$2, {
        'target': 'failed',
        'mode': 'new',
        'headerMedia': {'url': uploaded['url'], 'filename': 'offer.png', 'type': 'IMAGE'},
      });
    });

    testWidgets('sending again starts with the earlier image', (tester) async {
      await show(
        tester,
        const CampaignDetailScreen(id: 7),
        campaign('{"__header_media_url":"https://x.in/old.jpg","__header_media_filename":"old.jpg"}'),
        {'role': 'owner'},
      );
      await tap(tester, 'Send again to failed contacts');
      await tap(tester, 'Send now');
      expect(sent.single.$2.obj('headerMedia')['url'], 'https://x.in/old.jpg');
    });
  });
}
