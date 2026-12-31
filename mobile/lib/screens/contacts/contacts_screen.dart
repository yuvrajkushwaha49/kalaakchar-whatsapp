import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'contact_detail_screen.dart';
import 'contact_form.dart';

class ContactsScreen extends StatefulWidget {
  const ContactsScreen({super.key});

  @override
  State<ContactsScreen> createState() => _ContactsScreenState();
}

class _ContactsScreenState extends State<ContactsScreen> with DataLoader<ContactsScreen, Json> {
  static const _page = 50;

  String _filter = '';
  String _search = '';
  int _limit = _page;

  @override
  Future<Json> load() => context.api.get('/contacts', {'search': _search, 'optedIn': _filter, 'limit': _limit});

  void _change({String? filter, String? search}) {
    setState(() {
      _filter = filter ?? _filter;
      _search = search ?? _search;
      _limit = _page;
      data = null;
    });
    reload();
  }

  Future<void> _open(int id) async {
    await context.open<void>(ContactDetailScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    final total = data?.obj('pagination').integer('total');
    return Scaffold(
      appBar: AppBar(title: Text(total == null ? 'Contacts' : 'Contacts (${formatNumber(total)})')),
      floatingActionButton: context.watch<Session>().canManage
          ? FloatingActionButton.extended(
              heroTag: 'new-contact',
              icon: const Icon(Icons.person_add_outlined),
              label: const Text('Add contact'),
              onPressed: () async {
                final added = await showFormSheet<bool>(context, 'Add contact', (_) => const ContactForm());
                if (added == true && mounted) reload();
              },
            )
          : null,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
            child: SearchField(
              label: 'Search name, number or email',
              onSearch: (text) => _change(search: text),
            ),
          ),
          FilterRow(
            selected: _filter,
            options: const {'': 'All', 'true': 'Subscribed', 'false': 'Unsubscribed'},
            onSelected: (value) => _change(filter: value),
          ),
          const Divider(),
          Expanded(
            child: whenLoaded((d) {
              final items = d.list('contacts');
              return RefreshList(
                onRefresh: reload,
                onEnd: () {
                  if (refreshing || items.length < _limit) return;
                  _limit += _page;
                  reload();
                },
                itemCount: items.length,
                empty: EmptyView(
                  icon: Icons.contacts_outlined,
                  text: _search.isNotEmpty ? 'No contacts match "$_search".' : 'No contacts here yet.',
                ),
                itemBuilder: (context, i) {
                  final c = items[i];
                  final tags = c.list('tags').map((t) => t.str('name')).join(', ');
                  return ListTile(
                    tileColor: Colors.white,
                    leading: InitialAvatar(c.str('name')),
                    title: Text(c.str('name', c.str('phone')), maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(
                      [c.str('phone'), if (tags.isNotEmpty) tags].join('\n'),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: c.flag('is_opted_in') ? null : const StatusLabel('Unsubscribed', color: AppColors.danger),
                    onTap: () => _open(c.integer('id')),
                  );
                },
              );
            }),
          ),
        ],
      ),
    );
  }
}
