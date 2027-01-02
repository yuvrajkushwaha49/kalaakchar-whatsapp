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
import 'analytics_screen.dart';
import 'campaigns/campaign_detail_screen.dart';
import 'campaigns/new_campaign_screen.dart';
import 'contacts/contact_form.dart';
import 'inbox/chat_screen.dart';
import 'inbox/new_chat_sheet.dart';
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

  static String get _greeting => switch (DateTime.now().hour) {
    < 12 => 'Good morning',
    < 17 => 'Good afternoon',
    _ => 'Good evening',
  };

  Future<void> _newChat() async {
    final id = await showFormSheet<int>(context, 'New chat', (_) => const NewChatForm());
    if (id == null || !mounted) return;
    await context.open<void>(ChatScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  Future<void> _newCampaign() async {
    final id = await context.open<int>(const NewCampaignScreen());
    if (id == null || !mounted) return;
    await context.open<void>(CampaignDetailScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  Future<void> _addContact() async {
    final added = await showFormSheet<bool>(context, 'Add contact', (_) => const ContactForm());
    if (added == true && mounted) showMessage(context, 'Contact added.');
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final alerts = data?.alerts ?? 0;
    final name = session.user.str('name').split(' ').first;
    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 68,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              name.isEmpty ? _greeting : '$_greeting, $name',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: AppColors.onDark),
            ),
            const SizedBox(height: 2),
            Text(session.business.str('name', 'Pragati AI')),
          ],
        ),
        actions: [
          IconButton(
            tooltip: alerts == 0 ? 'Notifications' : 'Notifications, $alerts unread',
            style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: 0.12)),
            icon: Badge(
              isLabelVisible: alerts > 0,
              label: Text(alerts > 99 ? '99+' : '$alerts'),
              child: const Icon(Icons.notifications_outlined),
            ),
            onPressed: () async {
              await context.open<void>(const NotificationsScreen());
              if (mounted) reload(quiet: true);
            },
          ),
          const SizedBox(width: 12),
        ],
      ),
      body: whenLoaded((d) => RefreshIndicator(onRefresh: reload, child: _content(session, d))),
    );
  }

  Widget _content(Session session, _Dashboard d) {
    final trend = d.stats.list('allMessagesTrend');
    num total(String key) => trend.fold<num>(0, (sum, day) => sum + day.number(key));
    final actions = [
      if (session.canManage) ...[
        if (session.hasModule('campaigns')) (icon: Icons.campaign_outlined, label: 'New campaign', onTap: _newCampaign),
        if (session.hasModule('inbox')) (icon: Icons.add_comment_outlined, label: 'New chat', onTap: _newChat),
        if (session.hasModule('contacts')) (icon: Icons.person_add_outlined, label: 'Add contact', onTap: _addContact),
      ],
      if (session.hasModule('analytics'))
        (icon: Icons.insights_outlined, label: 'Analytics', onTap: () => context.open<void>(const AnalyticsScreen())),
    ];

    return HeroPage(
      hero: SummaryHero(
        title: 'Messages sent',
        value: total('sent'),
        caption: 'Last 7 days',
        delivered: shareOf(total('delivered'), total('sent')),
        figures: {
          'Delivered': formatNumber(total('delivered')),
          'Received': formatNumber(total('received')),
          'Failed': formatNumber(total('failed')),
        },
      ),
      children: [
        if (actions.length > 1) ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              for (final a in actions)
                Expanded(
                  child: _Shortcut(icon: a.icon, label: a.label, onTap: a.onTap),
                ),
            ],
          ),
          const SizedBox(height: 20),
        ],
        if (session.hasModule('inbox')) ...[_inbox(session, d.inbox), const SizedBox(height: 24)],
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
              children: [for (final c in d.stats.list('recentCampaigns')) _campaign(c)],
            ),
          ),
      ],
    );
  }

  Widget _inbox(Session session, Json inbox) {
    final waiting = inbox.integer('unread');
    final open = formatNumber(inbox.integer('open'));
    return Card(
      child: ListTile(
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
        leading: IconTile(waiting > 0 ? Icons.mark_chat_unread_outlined : Icons.done_all),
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
              ? '$open open, ${formatNumber(inbox.integer('unassigned'))} without an owner'
              : '$open open chats assigned to you',
        ),
        trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
        onTap: widget.onOpenInbox,
      ),
    );
  }

  Widget _campaign(Json c) {
    final sent = c.number('sent');
    final delivered = c.number('delivered');
    return ListTile(
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      title: Text(
        c.str('name'),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontWeight: FontWeight.w500),
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SizedBox(height: 8),
          ExcludeSemantics(
            child: LinearProgressIndicator(
              value: shareOf(delivered, sent),
              minHeight: 5,
              borderRadius: BorderRadius.circular(3),
              backgroundColor: AppColors.border,
            ),
          ),
          const SizedBox(height: 6),
          Text('${formatNumber(delivered)} of ${formatNumber(sent)} delivered'),
        ],
      ),
      trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
      onTap: () => context.open<void>(CampaignDetailScreen(id: c.integer('id'))),
    );
  }
}

class _Shortcut extends StatelessWidget {
  const _Shortcut({required this.icon, required this.label, required this.onTap});

  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6, horizontal: 2),
        child: Column(
          children: [
            IconTile(icon),
            const SizedBox(height: 8),
            // Four share a row, so very large text would split the words.
            MediaQuery.withClampedTextScaling(
              maxScaleFactor: 1.1,
              child: Text(
                label,
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13, height: 1.2, letterSpacing: 0, fontWeight: FontWeight.w500),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
