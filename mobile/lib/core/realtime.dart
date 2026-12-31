import 'dart:async';

import 'package:flutter/widgets.dart';
import 'package:socket_io_client/socket_io_client.dart' as io;

import 'config.dart';
import 'json.dart';

class RealtimeEvent {
  const RealtimeEvent(this.name, this.data);

  /// The connection came back or the app was reopened, so anything may have changed.
  static const refresh = 'refresh';

  final String name;
  final Json data;

  bool get isInbox => name.startsWith('inbox:') || name == refresh;
  bool get isCampaign => name.startsWith('campaign:') || name == refresh;
  bool get isNotification => name.startsWith('notification:') || name == refresh;

  /// Different parts of the backend put the conversation id in different places.
  int get conversationId {
    for (final id in [
      data.integer('conversationId'),
      data.obj('message').integer('conversation_id'),
      data.obj('conversation').integer('id'),
    ]) {
      if (id != 0) return id;
    }
    return 0;
  }
}

/// Live updates from the backend's Socket.IO server.
class Realtime with WidgetsBindingObserver {
  static const _names = [
    'inbox:new_message',
    'inbox:message_status',
    'inbox:conversation_updated',
    'inbox:conversation_deleted',
    'campaign:progress',
    'campaign:status_update',
    'notification:new',
  ];

  final _events = StreamController<RealtimeEvent>.broadcast();
  io.Socket? _socket;

  Stream<RealtimeEvent> get events => _events.stream;

  void connect(String token) {
    disconnect();
    final socket = io.io(
      serverUrl,
      io.OptionBuilder()
          .setTransports(['websocket', 'polling'])
          .setAuth({'token': 'Bearer $token'})
          .enableForceNew()
          .disableAutoConnect()
          .build(),
    );
    var connectedBefore = false;
    socket.onConnect((_) {
      if (connectedBefore) _emit(RealtimeEvent.refresh, {});
      connectedBefore = true;
    });
    for (final name in _names) {
      socket.on(name, (data) => _emit(name, data is Map ? Json.from(data) : {}));
    }
    _socket = socket..connect();
    WidgetsBinding.instance.addObserver(this);
  }

  void disconnect() {
    WidgetsBinding.instance.removeObserver(this);
    _socket?.dispose();
    _socket = null;
  }

  void _emit(String name, Json data) => _events.add(RealtimeEvent(name, data));

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) _emit(RealtimeEvent.refresh, {});
  }
}
