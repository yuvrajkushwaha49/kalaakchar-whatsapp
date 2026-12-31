import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'config.dart';
import 'json.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.status = 0, this.code = ''});

  final String message;
  final int status;
  final String code;

  @override
  String toString() => message;
}

class Api {
  Api({http.Client? client, String? baseUrl})
    : _client = client ?? http.Client(),
      _base = '${baseUrl ?? serverUrl}/api';

  final http.Client _client;
  final String _base;

  String? token;

  /// Called when the server says the saved sign-in is no longer valid.
  void Function()? onSignedOut;

  Future<Json> get(String path, [Map<String, Object?> query = const {}]) => _send('GET', path, query: query);
  Future<Json> post(String path, [Json body = const {}]) => _send('POST', path, body: body);
  Future<Json> put(String path, Json body) => _send('PUT', path, body: body);
  Future<Json> patch(String path, [Json body = const {}]) => _send('PATCH', path, body: body);
  Future<Json> delete(String path) => _send('DELETE', path);

  Future<Json> _send(String method, String path, {Map<String, Object?> query = const {}, Json? body}) async {
    final params = {
      for (final e in query.entries)
        if (e.value != null && '${e.value}'.isNotEmpty) e.key: '${e.value}',
    };
    final uri = Uri.parse('$_base$path').replace(queryParameters: params.isEmpty ? null : params);
    final sentToken = token;
    final request = http.Request(method, uri)..headers['Accept'] = 'application/json';
    if (sentToken != null) request.headers['Authorization'] = 'Bearer $sentToken';
    if (body != null) {
      request.headers['Content-Type'] = 'application/json';
      request.body = jsonEncode(body);
    }

    final http.Response response;
    try {
      response = await http.Response.fromStream(await _client.send(request)).timeout(const Duration(seconds: 45));
    } on TimeoutException {
      // The server may still finish the work, so never say that it failed.
      throw ApiException(
        method == 'GET'
            ? 'The server is taking too long. Try again.'
            : 'The server took too long to reply. Refresh to check whether this went through before you try again.',
      );
    } catch (_) {
      throw ApiException('Can\'t reach the server. Check your internet connection and try again.');
    }

    Json data = {};
    try {
      final decoded = jsonDecode(utf8.decode(response.bodyBytes));
      if (decoded is Map) data = Json.from(decoded);
    } on FormatException {
      if (response.statusCode < 400) {
        throw ApiException('The server sent a reply the app can\'t read. Try again later.');
      }
    }

    if (response.statusCode < 400 && data['success'] != false) return data;

    if (response.statusCode == 401 && sentToken != null && sentToken == token) onSignedOut?.call();
    throw _error(response.statusCode, data);
  }

  static ApiException _error(int status, Json data) {
    final error = data.obj('error');
    final details = error.list('details');
    final message = details.isNotEmpty
        ? details.map((d) => d.str('message')).join('\n')
        : error.str('message', data.str('message', 'Something went wrong. Try again.'));
    return ApiException(message, status: status, code: error.str('code', data.str('code')));
  }
}
