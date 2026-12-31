import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../widgets/common.dart';

enum Audience {
  groups('Groups', 'groupIds'),
  tags('Tags', 'tagIds'),
  contacts('Contacts', 'contactIds');

  const Audience(this.label, this.field);

  final String label;

  /// The name the campaigns API uses.
  final String field;
}

/// Tick groups, tags or contacts. Closes with the chosen ids.
class AudiencePicker extends StatefulWidget {
  const AudiencePicker({super.key, required this.audience, required this.selected, this.options});

  final Audience audience;
  final Set<int> selected;

  /// Null for contacts, which are searched on the server because there can be many.
  final List<Json>? options;

  @override
  State<AudiencePicker> createState() => _AudiencePickerState();
}

class _AudiencePickerState extends State<AudiencePicker> with DataLoader<AudiencePicker, List<Json>> {
  static const _page = 50;

  late final _selected = {...widget.selected};
  String _search = '';
  int _limit = _page;

  @override
  Future<List<Json>> load() async =>
      widget.options ??
      (await context.api.get('/contacts', {
        'search': _search,
        'optedIn': true,
        'status': 'active',
        'limit': _limit,
      })).list('contacts');

  @override
  Widget build(BuildContext context) {
    final isContacts = widget.options == null;
    return Scaffold(
      appBar: AppBar(title: Text('Choose ${widget.audience.label.toLowerCase()}')),
      bottomNavigationBar: SafeArea(
        minimum: const EdgeInsets.all(16),
        child: FilledButton(
          onPressed: _selected.isEmpty ? null : () => Navigator.pop(context, _selected),
          child: Text(_selected.isEmpty ? 'Choose at least one' : 'Use ${formatNumber(_selected.length)} chosen'),
        ),
      ),
      body: Column(
        children: [
          if (isContacts)
            Padding(
              padding: const EdgeInsets.all(16),
              child: SearchField(
                label: 'Search name or number',
                onSearch: (text) {
                  setState(() {
                    _search = text;
                    _limit = _page;
                    data = null;
                  });
                  reload();
                },
              ),
            ),
          Expanded(
            child: whenLoaded(
              (items) => RefreshList(
                onRefresh: reload,
                onEnd: () {
                  if (!isContacts || refreshing || items.length < _limit) return;
                  _limit += _page;
                  reload();
                },
                itemCount: items.length,
                empty: EmptyView(
                  icon: Icons.people_outline,
                  text: isContacts
                      ? 'No subscribed contacts found.'
                      : 'You have no ${widget.audience.label.toLowerCase()} yet.',
                ),
                itemBuilder: (context, i) {
                  final id = items[i].integer('id');
                  return CheckboxListTile(
                    tileColor: Colors.white,
                    value: _selected.contains(id),
                    onChanged: (on) => setState(() => on! ? _selected.add(id) : _selected.remove(id)),
                    title: Text(items[i].str('name', items[i].str('phone'))),
                    subtitle: switch (widget.audience) {
                      Audience.groups => Text('${formatNumber(items[i].integer('member_count'))} contacts'),
                      Audience.contacts => Text(items[i].str('phone')),
                      Audience.tags => null,
                    },
                  );
                },
              ),
            ),
          ),
        ],
      ),
    );
  }
}
