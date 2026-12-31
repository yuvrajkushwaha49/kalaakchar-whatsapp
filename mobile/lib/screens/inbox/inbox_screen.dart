import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/realtime.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'chat_screen.dart';
import 'new_chat_sheet.dart';

class InboxScreen extends StatefulWidget {
  const InboxScreen({super.key});

  @override
  State<InboxScreen> createState() => _InboxScreenState();
}

class _InboxScreenState extends State<InboxScreen> with DataLoader<InboxScreen, List<Json>> {
  static const _page = 50;

  String _filter = 'all';
  String _search = '';
  int _limit = _page;

  @override
  Future<List<Json>> load() async => (await context.api.get('/whatsapp/conversations', {
    'filter': _filter,
    'search': _search,
    'limit': _limit,
  })).list('data');

  @override
  bool reloadsOn(RealtimeEvent event) => event.isInbox;

  void _change({String? filter, String? search}) {
    setState(() {
      _filter = filter ?? _filter;
      _search = search ?? _search;
      _limit = _page;
      data = null;
    });
    reload();
  }

  void _more() {
    if (refreshing || (data?.length ?? 0) < _limit) return;
    _limit += _page;
    reload();
  }

  Future<void> _open(int id) async {
    await context.open<void>(ChatScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    return Scaffold(
      appBar: AppBar(title: const Text('Inbox')),
      floatingActionButton: session.canManage
          ? FloatingActionButton.extended(
              heroTag: 'new-chat',
              icon: const Icon(Icons.add_comment_outlined),
              label: const Text('New chat'),
              onPressed: () async {
                final id = await showFormSheet<int>(context, 'New chat', (_) => const NewChatForm());
                if (id != null && mounted) _open(id);
              },
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: SearchField(
              label: 'Search name or number',
              onSearch: (text) => _change(search: text),
            ),
          ),
          FilterRow(
            selected: _filter,
            options: {
              'all': 'Open',
              'unread': 'Unread',
              if (session.canManage) ...{'assigned_to_me': 'Mine', 'unassigned': 'No owner'},
              'closed': 'Closed',
            },
            onSelected: (value) => _change(filter: value),
          ),
          const Divider(),
          Expanded(
            child: whenLoaded(
              (items) => RefreshList(
                onRefresh: reload,
                onEnd: _more,
                itemCount: items.length,
                empty: EmptyView(
                  icon: Icons.chat_outlined,
                  text: _search.isNotEmpty
                      ? 'No chats match "$_search".'
                      : _filter == 'all'
                      ? 'No open chats. New WhatsApp messages from customers appear here.'
                      : 'No chats in this list.',
                ),
                itemBuilder: (context, i) => _ChatRow(items[i], onTap: () => _open(items[i].integer('id'))),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatRow extends StatelessWidget {
  const _ChatRow(this.chat, {required this.onTap});

  final Json chat;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final name = chat.obj('contact').str('name', chat.str('customer_phone'));
    final unread = chat.integer('unread_count');
    final owner = chat.obj('assigned_user').str('name');
    return ListTile(
      tileColor: Colors.white,
      onTap: onTap,
      leading: InitialAvatar(name),
      title: Row(
        children: [
          Expanded(
            child: Text(
              name,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontWeight: unread > 0 ? FontWeight.w700 : FontWeight.w500),
            ),
          ),
          const SizedBox(width: 8),
          Text(
            formatListTime(chat.date('last_message_at')),
            style: TextStyle(fontSize: 13, color: unread > 0 ? AppColors.brand : AppColors.muted),
          ),
        ],
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(chat.str('last_message_text'), maxLines: 1, overflow: TextOverflow.ellipsis)),
              if (unread > 0) ...[
                const SizedBox(width: 8),
                Badge(backgroundColor: AppColors.brand, label: Text('$unread')),
              ],
            ],
          ),
          if (owner.isNotEmpty) Text('Owner: $owner', style: const TextStyle(fontSize: 13)),
        ],
      ),
    );
  }
}
