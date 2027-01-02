import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api.dart';
import '../../core/config.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/push.dart';
import '../../core/realtime.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/header_media.dart';
import '../contacts/contact_detail_screen.dart';
import 'chat_sheets.dart';
import 'template_picker.dart';

class ChatScreen extends StatefulWidget {
  const ChatScreen({super.key, required this.id});

  final int id;

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> with DataLoader<ChatScreen, Json> {
  static const _page = 30;

  final _text = TextEditingController();
  final _messages = <int, Json>{};
  late final Push _push;
  Timer? _windowTimer;
  bool _sending = false;
  bool _loadingOlder = false;
  bool _hasOlder = false;

  String get _path => '/whatsapp/conversations/${widget.id}';

  @override
  Future<Json> load() async {
    final api = context.api;
    final chat = (await api.get(_path)).obj('data');
    // Fetching messages also marks the chat as read on the server.
    final latest = (await api.get('$_path/messages', {'limit': _page})).list('data');
    if (_messages.isEmpty) _hasOlder = latest.length == _page;
    _merge(latest);
    _watchWindow(chat);
    return chat;
  }

  @override
  void initState() {
    super.initState();
    _push = context.read<Push>()..chatOpened(widget.id);
  }

  /// Loading also marks the chat as read, so it waits while the app is in the background.
  @override
  bool reloadsOn(RealtimeEvent event) =>
      event.name == RealtimeEvent.refresh ||
      (event.isInbox &&
          event.conversationId == widget.id &&
          WidgetsBinding.instance.lifecycleState != AppLifecycleState.paused);

  @override
  void dispose() {
    _push.chatClosed(widget.id);
    _windowTimer?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _merge(List<Json> items) {
    for (final m in items) {
      _messages[m.integer('id')] = m;
    }
  }

  /// Switches the message box off when WhatsApp's 24 hours run out.
  void _watchWindow(Json chat) {
    _windowTimer?.cancel();
    final left = chat.integer('window_remaining_ms');
    if (left > 0) _windowTimer = Timer(Duration(milliseconds: left + 1000), () => reload(quiet: true));
  }

  Future<void> _loadOlder() async {
    if (_loadingOlder || !_hasOlder || _messages.isEmpty) return;
    _loadingOlder = true;
    try {
      final oldest = _sorted().last.str('created_at');
      final older = (await context.api.get('$_path/messages', {'limit': _page, 'before': oldest})).list('data');
      if (!mounted) return;
      setState(() {
        _hasOlder = older.length == _page;
        _merge(older);
      });
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    } finally {
      _loadingOlder = false;
    }
  }

  /// Newest first, because the list is drawn from the bottom.
  List<Json> _sorted() => _messages.values.toList()
    ..sort((a, b) {
      final byTime = b.str('created_at').compareTo(a.str('created_at'));
      return byTime != 0 ? byTime : b.integer('id').compareTo(a.integer('id'));
    });

  Future<void> _send() async {
    final text = _text.text.trim();
    if (text.isEmpty || _sending) return;
    setState(() => _sending = true);
    try {
      await context.api.post('$_path/messages', {'message': text});
      if (!mounted) return;
      // Keep anything typed while the message was on its way.
      if (_text.text.trim() == text) _text.clear();
    } catch (e) {
      if (mounted) showMessage(context, errorText(e));
    } finally {
      if (mounted) {
        setState(() => _sending = false);
        reload(quiet: true);
      }
    }
  }

  Future<void> _sendTemplate(Json chat) async {
    final sent = await context.open<bool>(
      TemplatePicker(
        accountId: chat.integer('whatsapp_account_id'),
        customerName: chat.obj('contact').str('name'),
        send: (payload) => context.api.post('$_path/template', payload),
      ),
    );
    if (sent == true && mounted) reload(quiet: true);
  }

  Future<void> _act(Future<void> Function(Api api) action, String done) async {
    final api = context.api;
    if (await runAction(context, () => action(api), done: done) && mounted) reload(quiet: true);
  }

  Future<void> _delete(String name) async {
    final sure = await confirm(
      context,
      title: 'Delete this chat?',
      text: 'The whole chat with $name is removed for your team. This can\'t be undone.',
      action: 'Delete chat',
      danger: true,
    );
    if (!sure || !mounted) return;
    if (await runAction(context, () => context.api.delete(_path)) && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final chat = data ?? {};
    final contact = chat.obj('contact');
    final name = contact.str('name', chat.str('customer_phone'));
    final closed = chat.str('status') == 'closed';
    final owner = chat.obj('assigned_user');
    final phone = chat.str('customer_phone');
    final contactId = contact.integer('id');

    return Scaffold(
      backgroundColor: AppColors.chat,
      appBar: AppBar(
        titleSpacing: 0,
        title: Row(
          children: [
            if (data != null) ...[InitialAvatar(name, radius: 19), const SizedBox(width: 10)],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: const TextStyle(fontSize: 17), maxLines: 1, overflow: TextOverflow.ellipsis),
                  if (data != null)
                    Text(
                      [if (name != phone) phone, owner.str('name', 'No owner')].join(', '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: AppColors.onDark),
                    ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          if (data != null)
            PopupMenuButton<VoidCallback>(
              tooltip: 'Chat options',
              onSelected: (run) => run(),
              itemBuilder: (_) => [
                if (contactId != 0)
                  PopupMenuItem(
                    value: () => context.open<void>(ContactDetailScreen(id: contactId, fromChat: true)),
                    child: const Text('View contact'),
                  ),
                PopupMenuItem(
                  value: () => launchUrl(Uri(scheme: 'tel', path: phone)),
                  child: const Text('Call'),
                ),
                PopupMenuItem(
                  value: () => showFormSheet<void>(context, 'Notes', (_) => ChatNotes(id: widget.id)),
                  child: const Text('Notes'),
                ),
                if (session.isAdmin)
                  PopupMenuItem(
                    value: () async {
                      final id = await showFormSheet<int>(
                        context,
                        'Choose an owner',
                        (_) => TeamPicker(selected: owner.integer('id')),
                      );
                      if (id == null || !mounted) return;
                      _act(
                        (api) => api.post('$_path/assign', {'userId': id == 0 ? null : id}),
                        id == 0 ? 'Owner removed.' : 'Owner changed.',
                      );
                    },
                    child: const Text('Change owner'),
                  ),
                PopupMenuItem(
                  value: () async {
                    final api = context.api;
                    if (await runAction(context, () => api.post('$_path/unread')) && context.mounted) {
                      Navigator.pop(context);
                    }
                  },
                  child: const Text('Mark as unread'),
                ),
                PopupMenuItem(
                  value: () => _act(
                    (api) => api.post('$_path/${closed ? 'reopen' : 'close'}'),
                    closed ? 'Chat reopened.' : 'Chat closed.',
                  ),
                  child: Text(closed ? 'Reopen chat' : 'Close chat'),
                ),
                if (session.isAdmin) PopupMenuItem(value: () => _delete(name), child: const Text('Delete chat')),
              ],
            ),
        ],
      ),
      body: whenLoaded(
        (chat) => SafeArea(
          child: Column(
            children: [
              Expanded(child: _history()),
              if (chat.flag('is_window_open')) _composer() else _windowClosed(chat),
            ],
          ),
        ),
      ),
    );
  }

  Widget _history() {
    final items = _sorted();
    if (items.isEmpty) {
      return const EmptyView(icon: Icons.chat_outlined, text: 'No messages yet.');
    }
    return NotificationListener<ScrollUpdateNotification>(
      onNotification: (n) {
        if (n.metrics.extentAfter < 300) _loadOlder();
        return false;
      },
      child: ListView.builder(
        reverse: true,
        padding: const EdgeInsets.all(12),
        itemCount: items.length,
        itemBuilder: (context, i) {
          final message = items[i];
          final date = message.date('created_at');
          final before = i + 1 < items.length ? items[i + 1].date('created_at') : null;
          final newDay = date != null && (before == null || !DateUtils.isSameDay(date, before));
          return Column(
            key: ValueKey(message.integer('id')),
            children: [
              if (newDay)
                Container(
                  margin: const EdgeInsets.symmetric(vertical: 10),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8)),
                  child: Text(formatDay(date), style: const TextStyle(fontSize: 13, color: AppColors.muted)),
                ),
              MessageBubble(message),
            ],
          );
        },
      ),
    );
  }

  static OutlineInputBorder _pill(Color color) => OutlineInputBorder(
    borderRadius: BorderRadius.circular(24),
    borderSide: BorderSide(color: color),
  );

  Widget _composer() => Container(
    color: Colors.white,
    padding: const EdgeInsets.fromLTRB(4, 8, 8, 8),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: [
        IconButton(
          tooltip: 'Send a template',
          icon: const Icon(Icons.description_outlined),
          onPressed: () => _sendTemplate(data!),
        ),
        Expanded(
          child: TextField(
            controller: _text,
            minLines: 1,
            maxLines: 5,
            keyboardType: TextInputType.multiline,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              isDense: true,
              hintText: 'Message',
              fillColor: AppColors.page,
              contentPadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
              enabledBorder: _pill(const Color(0xFFCBD3DE)),
              focusedBorder: _pill(AppColors.brand),
            ),
          ),
        ),
        const SizedBox(width: 8),
        IconButton.filled(
          tooltip: 'Send message',
          onPressed: _sending ? null : _send,
          icon: _sending
              ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.send),
        ),
      ],
    ),
  );

  Widget _windowClosed(Json chat) => Container(
    color: Colors.white,
    padding: const EdgeInsets.all(16),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'It\'s been over 24 hours since this customer\'s last message. WhatsApp only allows an approved template now.',
          style: TextStyle(color: AppColors.muted, height: 1.4),
        ),
        const SizedBox(height: 12),
        FilledButton(onPressed: () => _sendTemplate(chat), child: const Text('Choose a template')),
      ],
    ),
  );
}

/// The file in a message and its kind (image, video, audio or document), or null.
({Uri url, String kind})? messageMedia(Json message) {
  var kind = message.str('message_type');
  var address = message.str('media_url');
  if (address.isEmpty) {
    // A template sent from a chat keeps its file only in the parts that went to WhatsApp.
    for (final part in asList(decoded(message, 'template_components_json'))) {
      final file = part.str('type').toLowerCase() == 'header' ? part.list('parameters').firstOrNull : null;
      if (file != null) address = file.obj(file.str('type')).str('link');
    }
  }
  final parsed = Uri.tryParse(address);
  if (address.isEmpty || parsed == null) return null;
  // Files that customers send come without the server's address.
  final url = parsed.hasScheme ? parsed : Uri.parse('$serverUrl/').resolveUri(parsed);
  if (!url.isScheme('https') && !url.isScheme('http')) return null;

  if (kind == 'sticker') kind = 'image';
  if (!['image', 'video', 'audio', 'document'].contains(kind)) {
    kind = HeaderFormat.values.where((f) => f.accepts(url.path)).firstOrNull?.name ?? 'document';
    if (url.path.toLowerCase().endsWith('.webp')) kind = 'image';
  }
  return (url: url, kind: kind);
}

class MessageBubble extends StatelessWidget {
  const MessageBubble(this.message, {super.key});

  final Json message;

  @override
  Widget build(BuildContext context) {
    final incoming = message.str('direction').toUpperCase() == 'INBOUND';
    final type = message.str('message_type', 'text');
    final media = messageMedia(message);
    final body = message.str('message_body', '[$type]');
    final failed = message.str('message_status') == 'failed';
    final sender = message.str('sender_name');

    return Align(
      alignment: incoming ? Alignment.centerLeft : Alignment.centerRight,
      child: Container(
        margin: const EdgeInsets.symmetric(vertical: 3),
        padding: const EdgeInsets.fromLTRB(12, 8, 12, 6),
        constraints: BoxConstraints(maxWidth: (MediaQuery.sizeOf(context).width * 0.8).clamp(0, 480)),
        decoration: BoxDecoration(
          color: incoming ? Colors.white : AppColors.outgoing,
          borderRadius: BorderRadius.circular(16).copyWith(
            bottomLeft: incoming ? const Radius.circular(4) : null,
            bottomRight: incoming ? null : const Radius.circular(4),
          ),
          boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 2, offset: Offset(0, 1))],
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            if (!incoming && (sender.isNotEmpty || type == 'template'))
              Text(
                [if (sender.isNotEmpty) sender, if (type == 'template') 'Template'].join(', '),
                style: const TextStyle(fontSize: 12, color: AppColors.muted),
              ),
            if (media != null && media.kind == 'image')
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 4),
                child: GestureDetector(
                  onTap: () => launchUrl(media.url, mode: LaunchMode.externalApplication),
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.network(
                      '${media.url}',
                      // Space is kept while it loads, so the chat doesn't jump.
                      loadingBuilder: (_, child, progress) => progress == null
                          ? child
                          : const SizedBox(height: 180, child: Center(child: CircularProgressIndicator())),
                      semanticLabel: 'Photo. Tap to open.',
                      errorBuilder: (_, _, _) => const Text('This photo can\'t be shown.'),
                    ),
                  ),
                ),
              )
            else if (media != null)
              TextButton.icon(
                icon: const Icon(Icons.attach_file),
                label: Text('Open ${media.kind}'),
                onPressed: () => launchUrl(media.url, mode: LaunchMode.externalApplication),
              ),
            // The server's stand-in for a photo without a caption.
            if (media?.kind != 'image' || body != '📷 Photo') SelectableText(body),
            if (failed)
              Text(
                'Not sent. ${message.str('failure_reason')}',
                style: const TextStyle(fontSize: 13, color: AppColors.danger),
              ),
            const SizedBox(height: 2),
            Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  formatTime(message.date('created_at')),
                  style: const TextStyle(fontSize: 12, color: AppColors.muted),
                ),
                if (!incoming) ...[const SizedBox(width: 4), _tick(message.str('message_status'))],
              ],
            ),
          ],
        ),
      ),
    );
  }

  Widget _tick(String status) {
    final (icon, color, label) = switch (status) {
      'read' => (Icons.done_all, AppColors.info, 'Read'),
      'delivered' => (Icons.done_all, AppColors.muted, 'Delivered'),
      'failed' => (Icons.error_outline, AppColors.danger, 'Not sent'),
      'pending' || 'queued' => (Icons.schedule, AppColors.muted, 'Sending'),
      _ => (Icons.done, AppColors.muted, 'Sent'),
    };
    return Icon(icon, size: 16, color: color, semanticLabel: label);
  }
}
