import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../widgets/charts.dart';
import '../widgets/common.dart';
import 'campaigns/campaign_detail_screen.dart';

class AnalyticsScreen extends StatefulWidget {
  const AnalyticsScreen({super.key});

  @override
  State<AnalyticsScreen> createState() => _AnalyticsScreenState();
}

class _AnalyticsScreenState extends State<AnalyticsScreen> with DataLoader<AnalyticsScreen, Json> {
  String _range = 'Last 30 Days';

  @override
  Future<Json> load() async => (await context.api.get('/analytics/report', {'timeRange': _range})).obj('data');

  /// Days without messages are missing from the reply, and a line drawn across them would be wrong.
  static List<Json> _everyDay(List<Json> days) {
    if (days.isEmpty) return days;
    final byDate = {for (final d in days) d.str('isoDate'): d};
    final result = <Json>[];
    final last = DateTime.parse('${days.last.str('isoDate')}T00:00:00Z');
    var day = DateTime.parse('${days.first.str('isoDate')}T00:00:00Z');
    while (!day.isAfter(last)) {
      final key = day.toIso8601String().substring(0, 10);
      result.add(byDate[key] ?? {'isoDate': key});
      day = day.add(const Duration(days: 1));
    }
    return result;
  }

  static Map<String, num> _counts(Json from, String key) => {
    for (final row in from.list(key)) row.str('label', 'Not set'): row.number('count'),
  };

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Analytics')),
    body: Column(
      children: [
        const SizedBox(height: 8),
        const SizedBox(height: 8),
        FilterRow(
          selected: _range,
          options: const {
            'Today': 'Today',
            'Last 7 Days': '7 days',
            'Last 30 Days': '30 days',
            'This Month': 'This month',
            'Last 90 Days': '90 days',
          },
          onSelected: (value) {
            setState(() {
              _range = value;
              data = null;
            });
            reload();
          },
        ),
        Expanded(
          child: whenLoaded((d) => RefreshIndicator(onRefresh: reload, child: _report(context, d))),
        ),
      ],
    ),
  );

  Widget _report(BuildContext context, Json d) {
    final session = context.watch<Session>();
    final campaigns = d.obj('campaignSummary');
    final inbox = d.obj('inboxSummary');
    final contacts = d.obj('contactsSummary');
    final leads = d.obj('leadsSummary');
    final days = _everyDay(d.list('dailyTrend'));

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
      children: [
        SummaryHero(
          card: true,
          title: 'Campaign messages',
          value: campaigns.number('sent'),
          caption: 'Sent',
          delivered: shareOf(campaigns.number('deliveryRate'), 100),
          figures: {
            'Read': formatPercent(campaigns.number('readRate')),
            'Failed': formatNumber(campaigns.number('failed')),
          },
        ),
        const SizedBox(height: 20),
        Text('Inbox and contacts', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        StatGrid({
          'Received': formatNumber(inbox.number('inboundMessages')),
          'Replies sent': formatNumber(inbox.number('outboundReplies')),
          'New contacts': formatNumber(contacts.number('newInPeriod')),
          'All contacts': formatNumber(contacts.number('total')),
        }),
        const SizedBox(height: 20),
        Section(
          title: 'Messages by day',
          child: TrendChart(
            labels: [for (final day in days) _short(day.str('isoDate'))],
            series: [
              (name: 'Campaigns', color: AppColors.sent, values: [for (final x in days) x.number('sent')]),
              (name: 'Replies', color: AppColors.delivered, values: [for (final x in days) x.number('inboxOutbound')]),
              (name: 'Received', color: AppColors.received, values: [for (final x in days) x.number('inbound')]),
            ],
          ),
        ),
        Section(
          title: 'Campaigns',
          padded: false,
          child: RowList(
            empty: 'No campaigns in this period.',
            children: [
              for (final c in d.list('campaigns').take(10))
                ListTile(
                  title: Text(c.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(
                    '${formatNumber(c.number('sent_count'))} sent, ${formatPercent(c.number('deliveryRate'))} delivered, '
                    '${formatPercent(c.number('readRate'))} read',
                  ),
                  trailing: const Icon(Icons.chevron_right),
                  onTap: () => context.open<void>(CampaignDetailScreen(id: c.integer('id'))),
                ),
            ],
          ),
        ),
        if (session.hasModule('leads')) ...[
          Section(
            title: 'Leads by status (${formatNumber(leads.number('total'))})',
            child: BarList(_counts(leads, 'byStatus'), empty: 'No new leads in this period.'),
          ),
          Section(
            title: 'Leads by source',
            child: BarList(_counts(leads, 'bySource'), empty: 'No new leads in this period.'),
          ),
        ],
        Section(
          title: 'Automations, all time',
          padded: false,
          child: RowList(
            empty: 'No automations yet.',
            children: [
              for (final a in d.list('automations'))
                ListTile(
                  title: Text(a.str('name')),
                  subtitle: Text(
                    '${formatNumber(a.number('total_conversations'))} chats, '
                    '${formatNumber(a.number('total_callbacks'))} callbacks',
                  ),
                  trailing: StatusLabel.of(a.str('status')),
                ),
            ],
          ),
        ),
      ],
    );
  }

  static String _short(String isoDate) {
    final date = DateTime.tryParse(isoDate);
    return date == null ? '' : formatDayMonth(date);
  }
}
