import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:pragati_ai/core/api.dart';
import 'package:pragati_ai/core/config.dart';
import 'package:pragati_ai/core/format.dart';
import 'package:pragati_ai/core/json.dart';
import 'package:pragati_ai/core/password_policy.dart';
import 'package:pragati_ai/core/realtime.dart';
import 'package:pragati_ai/screens/inbox/chat_screen.dart';
import 'package:pragati_ai/screens/inbox/template_picker.dart';

void main() {
  test('password rules match the backend', () {
    expect(passwordError('short1'), contains('8 characters'));
    expect(passwordError('onlyletters'), contains('number or symbol'));
    expect(passwordError('asha-2026-x', name: 'Asha Rao'), contains('name or email'));
    expect(passwordError('xx-shopkeeper-9', email: 'shopkeeper@x.in'), contains('name or email'));
    expect(passwordError('blue-River-42', name: 'Al Bo', email: 'al@x.in'), isEmpty);
  });

  test('phone numbers become international', () {
    expect(normalizePhone('98765 43210'), '+919876543210');
    expect(normalizePhone('09876543210'), '+919876543210');
    expect(normalizePhone('+1 (555) 199-9056'), '+15551999056');
    expect(normalizePhone('0044 20 7946 0958'), '+442079460958');
    expect(normalizePhone('12345'), isNull);
    expect(normalizePhone('98765abcde'), isNull);
  });

  test('times go to the backend in UTC', () {
    expect(toSqlUtc(DateTime.utc(2026, 12, 30, 4, 30).toLocal()), '2026-12-30 04:30:00');
  });

  test('template variables are found once each and filled in', () {
    const body = 'Hi {{name}}, order {{2}} is ready, {{name}}.';
    expect(templateVariables(body), ['name', '2']);
    expect(fillTemplate(body, {'name': 'Asha', '2': ''}), 'Hi Asha, order {{2}} is ready, Asha.');
  });

  test('JSON reading copes with MySQL types', () {
    final Json row = {'sum': '12', 'yes': 1, 'no': 0, 'blank': ' ', 'nothing': null};
    expect(row.integer('sum'), 12);
    expect(row.flag('yes'), isTrue);
    expect(row.flag('no'), isFalse);
    expect(row.str('blank', 'x'), 'x');
    expect(row.obj('nothing'), isEmpty);
    expect(row.list('nothing'), isEmpty);
  });

  test('files in messages are found however the backend stores them', () {
    String? media(Json m) => switch (messageMedia(m)) {
      null => null,
      final f => '${f.kind} ${f.url}',
    };
    expect(
      media({'message_type': 'image', 'media_url': '/api/media/file/a.jpg'}),
      'image $serverUrl/api/media/file/a.jpg',
    );
    expect(media({'message_type': 'audio', 'media_url': 'https://x.in/a.ogg'}), 'audio https://x.in/a.ogg');
    expect(media({'message_type': 'template', 'media_url': 'https://x.in/a.png'}), 'image https://x.in/a.png');
    final Object parts = [
      {
        'type': 'header',
        'parameters': [
          {
            'type': 'image',
            'image': {'link': 'https://x.in/b.jpg'},
          },
        ],
      },
      {'type': 'body', 'parameters': <Object>[]},
    ];
    for (final stored in [parts, jsonEncode(parts)]) {
      expect(media({'message_type': 'template', 'template_components_json': stored}), 'image https://x.in/b.jpg');
    }
    expect(media({'message_type': 'image', 'media_url': null}), isNull);
    expect(media({'message_type': 'text', 'message_body': 'Hi'}), isNull);
  });

  test('live events find the conversation wherever the backend puts it', () {
    for (final Json data in [
      {'conversationId': 7},
      {
        'message': {'conversation_id': 7},
      },
      {
        'message': {},
        'conversation': {'id': 7},
      },
    ]) {
      expect(RealtimeEvent('inbox:new_message', data).conversationId, 7);
    }
  });

  group('API', () {
    Api api(int status, Object body) => Api(
      baseUrl: 'http://test',
      client: MockClient(
        (_) async =>
            http.Response(jsonEncode(body), status, headers: {'content-type': 'application/json; charset=utf-8'}),
      ),
    );

    Future<ApiException> failure(Api api) async {
      try {
        await api.get('/x');
      } on ApiException catch (e) {
        return e;
      }
      fail('expected an error');
    }

    test('reads every error shape the backend uses', () async {
      expect(
        (await failure(
          api(400, {
            'error': {
              'message': 'Validation failed',
              'details': [
                {'message': 'Bad email'},
              ],
            },
          }),
        )).message,
        'Bad email',
      );
      expect(
        (await failure(
          api(409, {
            'error': {'message': 'Already exists', 'code': 'CONTACT_EXISTS'},
          }),
        )).code,
        'CONTACT_EXISTS',
      );
      expect(
        (await failure(api(403, {'success': false, 'message': 'Window closed', 'code': 'SERVICE_WINDOW_EXPIRED'})))
            .message,
        'Window closed',
      );
    });

    test('signs out on 401 only when a sign-in was sent', () async {
      var signedOut = 0;
      final client = api(401, {
        'error': {'message': 'Invalid email or password'},
      })..onSignedOut = () => signedOut++;
      await failure(client);
      expect(signedOut, 0);
      client.token = 'old';
      await failure(client);
      expect(signedOut, 1);
    });

    test('a proxy error page gives a readable message', () async {
      final client = Api(
        baseUrl: 'http://test',
        client: MockClient((_) async => http.Response('<html>502</html>', 502)),
      );
      expect((await failure(client)).message, 'Something went wrong. Try again.');
    });
  });
}
