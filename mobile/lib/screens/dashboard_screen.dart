import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/realtime.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../widgets/charts.dart';
import '../widgets/common.dart';
import 'campaigns/campaign_detail_screen.dart';
import 'notifications_screen.dart';

class DashboardScreen extends StatefulWidget {
  const DashboardScreen({super.key, required this.onOpenInbox});

  final VoidCallback onOpenInbox;

  @override
  State<DashboardScreen> createState() => _DashboardScreenState();
}

typedef _Dashboard = ({Json stats, Json inbox, int alerts});

class _DashboardScreenState extends State<DashboardScreen> with DataLoader<DashboardScreen, _Dashboard> {
  @override
  Future<_Dashboard> load() async {
    final api = context.api;
    final (stats, inbox, alerts) = await (
      api.get('/analytics/dashboard', {'timeRange': 'Last 7 Days'}),
      api.get('/whatsapp/inbox/stats'),
      api.get('/notifications'),
    ).wait.onError<ParallelWaitError>((e, _) => throw _first(e));
    return (stats: stats.obj('data'), inbox: inbox.obj('data'), alerts: alerts.obj('data').integer('unreadCount'));
  }

  /// The first failure, so its message reaches the user.
  static Object _first(ParallelWaitError e) {
    final (AsyncError? a, AsyncError? b, AsyncError? c) = e.errors as (AsyncError?, AsyncError?, AsyncError?);
    return (a ?? b ?? c)!.error;
  }

  @override
  bool reloadsOn(RealtimeEvent event) => event.isNotification || event.name == 'inbox:new_message';

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final alerts = data?.alerts ?? 0;
    return Scaffold(
      appBar: AppBar(
        title: Text(session.business.str('name', 'Pragati AI')),
        actions: [
          IconButton(
            tooltip: alerts == 0 ? 'Notifications' : 'Notifications, $alerts unread',
            icon: Badge(
              isLabelVisible: alerts > 0,
              label: Text('$alerts'),
              child: const Icon(Icons.notifications_outlined),
            ),
            onPressed: () async {
              await context.open<void>(const NotificationsScreen());
              if (mounted) reload(quiet: true);
            },
          ),
          const SizedBox(width: 8),
        ],
      ),
      body: whenLoaded((d) => RefreshIndicator(onRefresh: reload, child: _content(context, session, d))),
    );
  }

  Widget _content(BuildContext context, Session session, _Dashboard d) {
    final trend = d.stats.list('allMessagesTrend');
    num total(String key) => trend.fold<num>(0, (sum, day) => sum + day.number(key));
    final campaigns = d.stats.list('recentCampaigns');
    final waiting = d.inbox.integer('unread');

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        if (session.hasModule('inbox')) ...[
          Card(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
              leading: Icon(waiting > 0 ? Icons.mark_chat_unread_outlined : Icons.done_all, color: AppColors.brand),
              title: Text(
                waiting == 0
                    ? 'No unread chats'
                    : waiting == 1
                    ? '1 unread chat'
                    : '${formatNumber(waiting)} unread chats',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text(
                session.canManage
                    ? '${formatNumber(d.inbox.integer('open'))} open, ${formatNumber(d.inbox.integer('unassigned'))} without an owner'
                    : '${formatNumber(d.inbox.integer('open'))} open chats assigned to you',
              ),
              trailing: const Icon(Icons.chevron_right),
              onTap: widget.onOpenInbox,
            ),
          ),
          const SizedBox(height: 20),
        ],
        Text('Last 7 days', style: Theme.of(context).textTheme.titleMedium),
        const SizedBox(height: 8),
        StatGrid({
          'Sent': formatNumber(total('sent')),
          'Received': formatNumber(total('received')),
          'Delivered': formatNumber(total('delivered')),
          'Failed': formatNumber(total('failed')),
        }),
        const SizedBox(height: 20),
        Section(
          title: 'Messages by day',
          child: TrendChart(
            labels: [for (final day in trend) day.str('date')],
            series: [
              (name: 'Sent', color: AppColors.sent, values: [for (final day in trend) day.number('sent')]),
              (name: 'Received', color: AppColors.received, values: [for (final day in trend) day.number('received')]),
            ],
          ),
        ),
        if (session.canManage && session.hasModule('campaigns'))
          Section(
            title: 'Campaigns this week',
            padded: false,
            child: RowList(
              empty: 'No campaigns in the last 7 days.',
              children: [
                for (final c in campaigns)
                  ListTile(
                    title: Text(c.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
                    subtitle: Text(
                      '${formatNumber(c.number('sent'))} sent, ${formatNumber(c.number('delivered'))} delivered',
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.open<void>(CampaignDetailScreen(id: c.integer('id'))),
                  ),
              ],
            ),
          ),
      ],
    );
  }
}
