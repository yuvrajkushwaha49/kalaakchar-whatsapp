import 'package:flutter/material.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'inbox/template_picker.dart';

class TemplatesScreen extends StatefulWidget {
  const TemplatesScreen({super.key});

  @override
  State<TemplatesScreen> createState() => _TemplatesScreenState();
}

class _TemplatesScreenState extends State<TemplatesScreen> with DataLoader<TemplatesScreen, List<Json>> {
  String _status = '';
  String _search = '';

  @override
  Future<List<Json>> load() async =>
      (await context.api.get('/whatsapp/templates', {'status': _status, 'search': _search, 'limit': 100})).list('data');

  void _change({String? status, String? search}) {
    setState(() {
      _status = status ?? _status;
      _search = search ?? _search;
      data = null;
    });
    reload();
  }

  Future<void> _sync() async {
    if (await runAction(context, () => context.api.post('/whatsapp/templates/sync'), done: 'Templates updated.') &&
        mounted) {
      reload();
    }
  }

  void _show(Json t) => showFormSheet<void>(
    context,
    t.str('name'),
    (_) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Align(alignment: Alignment.centerLeft, child: StatusLabel.of(t.str('status'))),
        const SizedBox(height: 12),
        for (final part in t.list('components')) ...[
          if (part.str('text').isNotEmpty)
            Padding(padding: const EdgeInsets.only(bottom: 12), child: Text(part.str('text'))),
          for (final b in part.list('buttons'))
            Padding(padding: const EdgeInsets.only(bottom: 8), child: Text('Button: ${b.str('text')}')),
        ],
        const Divider(),
        const SizedBox(height: 8),
        DetailRow('Category', sentenceCase(t.str('category'))),
        DetailRow('Language', t.str('language')),
        if (t.str('rejection_reason').isNotEmpty) DetailRow('Meta\'s reason', t.str('rejection_reason')),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Templates'),
      actions: [IconButton(tooltip: 'Get the latest from Meta', icon: const Icon(Icons.sync), onPressed: _sync)],
    ),
    body: Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: SearchField(
            label: 'Search templates',
            onSearch: (text) => _change(search: text),
          ),
        ),
        FilterRow(
          selected: _status,
          options: const {'': 'All', 'APPROVED': 'Approved', 'PENDING': 'Pending', 'REJECTED': 'Rejected'},
          onSelected: (value) => _change(status: value),
        ),
        const Divider(),
        Expanded(
          child: whenLoaded(
            (items) => RefreshList(
              onRefresh: reload,
              itemCount: items.length,
              empty: const EmptyView(
                icon: Icons.description_outlined,
                text: 'No templates here. You can create templates on the website.',
              ),
              itemBuilder: (context, i) => ListTile(
                tileColor: Colors.white,
                title: Text(items[i].str('name')),
                subtitle: Text(templateBody(items[i]), maxLines: 2, overflow: TextOverflow.ellipsis),
                trailing: StatusLabel.of(items[i].str('status')),
                onTap: () => _show(items[i]),
              ),
            ),
          ),
        ),
      ],
    ),
  );
}

class AccountsScreen extends StatefulWidget {
  const AccountsScreen({super.key});

  @override
  State<AccountsScreen> createState() => _AccountsScreenState();
}

class _AccountsScreenState extends State<AccountsScreen> with DataLoader<AccountsScreen, List<Json>> {
  @override
  Future<List<Json>> load() async => (await context.api.get('/whatsapp/accounts')).list('data');

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('WhatsApp numbers')),
    body: whenLoaded(
      (accounts) => RefreshIndicator(
        onRefresh: reload,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (accounts.isEmpty) const Text('No numbers yet.'),
            for (final a in accounts)
              Section(
                title: a.str('verified_name', a.str('display_name', 'WhatsApp number')),
                trailing: StatusLabel.of(a.str('connection_status')),
                child: Column(
                  children: [
                    DetailRow('Number', a.str('phone_number', 'Not set')),
                    DetailRow('Quality', sentenceCase(a.str('quality_rating', 'unknown'))),
                    if (a.str('messaging_limit_tier').isNotEmpty)
                      DetailRow('Meta limit', a.str('messaging_limit_tier').replaceAll('_', ' ')),
                    if (a.flag('is_primary')) const DetailRow('Main number', 'Yes'),
                  ],
                ),
              ),
            const Text('You can connect or remove numbers on the website.', style: TextStyle(color: AppColors.muted)),
          ],
        ),
      ),
    ),
  );
}
