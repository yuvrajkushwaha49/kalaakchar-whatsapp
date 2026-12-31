import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import 'lead_detail_screen.dart';
import 'lead_form.dart';

/// Lead statuses keep the colour the business picked for them.
class LeadStatusLabel extends StatelessWidget {
  const LeadStatusLabel(this.status, this.config, {super.key});

  final String status;
  final Json config;

  @override
  Widget build(BuildContext context) {
    final match = config.list('statuses').where((s) => s.str('name') == status).firstOrNull;
    final hex = int.tryParse((match?.str('color') ?? '').replaceFirst('#', ''), radix: 16);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(Icons.circle, size: 10, color: hex == null ? AppColors.muted : Color(0xFF000000 | hex)),
        const SizedBox(width: 6),
        Flexible(child: Text(status, overflow: TextOverflow.ellipsis)),
      ],
    );
  }
}

class LeadsScreen extends StatefulWidget {
  const LeadsScreen({super.key});

  @override
  State<LeadsScreen> createState() => _LeadsScreenState();
}

typedef _Leads = ({List<Json> leads, Json stats, Json config});

class _LeadsScreenState extends State<LeadsScreen> with DataLoader<LeadsScreen, _Leads> {
  String _status = '';
  String _search = '';

  /// Kept while a new list loads, so the filters don't disappear.
  Json _config = {};

  @override
  Future<_Leads> load() async {
    final api = context.api;
    _config = (await api.get('/leads/config')).obj('data');
    final found = (await api.get('/leads', {'status': _status, 'search': _search})).obj('data');
    return (leads: found.list('leads'), stats: found.obj('stats'), config: _config);
  }

  void _change({String? status, String? search}) {
    setState(() {
      _status = status ?? _status;
      _search = search ?? _search;
      data = null;
    });
    reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(data == null ? 'Leads' : 'Leads (${formatNumber(data!.stats.integer('total'))})')),
    floatingActionButton: FloatingActionButton.extended(
      heroTag: 'new-lead',
      icon: const Icon(Icons.person_add_outlined),
      label: const Text('Add lead'),
      onPressed: () async {
        final added = await showFormSheet<bool>(context, 'Add lead', (_) => LeadForm(config: _config));
        if (added == true && mounted) reload();
      },
    ),
    body: Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: SearchField(
            label: 'Search name, number or company',
            onSearch: (text) => _change(search: text),
          ),
        ),
        FilterRow(
          selected: _status,
          options: {'': 'All', for (final s in _config.list('statuses')) s.str('name'): s.str('name')},
          onSelected: (value) => _change(status: value),
        ),
        const Divider(),
        Expanded(
          child: whenLoaded(
            (d) => RefreshList(
              onRefresh: reload,
              itemCount: d.leads.length,
              empty: EmptyView(
                icon: Icons.person_search_outlined,
                text: _search.isEmpty && _status.isEmpty
                    ? 'No leads yet. They appear when a customer uses one of your keywords, or you can add one.'
                    : 'No leads match.',
              ),
              itemBuilder: (context, i) => _row(d.leads[i], d.config),
            ),
          ),
        ),
      ],
    ),
  );

  /// Nobody needs to chase these, so an old follow-up time isn't overdue.
  static const _finished = {'Converted', 'Not Interested', 'Dead Lead'};

  Widget _row(Json lead, Json config) {
    final followup = lead.date('next_followup_at');
    final overdue = followup != null && followup.isBefore(DateTime.now()) && !_finished.contains(lead.str('status'));
    return ListTile(
      tileColor: Colors.white,
      title: Row(
        children: [
          Expanded(
            child: Text(
              lead.str('name'),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontWeight: FontWeight.w500),
            ),
          ),
          const SizedBox(width: 8),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 160),
            child: DefaultTextStyle.merge(
              style: const TextStyle(fontSize: 14),
              child: LeadStatusLabel(lead.str('status'), config),
            ),
          ),
        ],
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text([lead.str('phone'), lead.str('source')].where((t) => t.isNotEmpty).join(', ')),
          if (followup != null)
            Text(
              '${overdue ? 'Follow-up overdue' : 'Follow up'}: ${formatDateTime(followup)}',
              style: TextStyle(color: overdue ? AppColors.danger : null),
            ),
        ],
      ),
      onTap: () async {
        await context.open<void>(LeadDetailScreen(id: lead.integer('id'), config: config));
        if (mounted) reload(quiet: true);
      },
    );
  }
}
