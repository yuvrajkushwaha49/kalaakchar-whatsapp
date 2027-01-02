import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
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
        backgroundColor: AppColors.brandDark,
        foregroundColor: Colors.white,
        scrolledUnderElevation: 0,
        shape: const Border(),
        systemOverlayStyle: SystemUiOverlayStyle.light,
        toolbarHeight: 68,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              name.isEmpty ? _greeting : '$_greeting, $name',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: _onHero),
            ),
            const SizedBox(height: 2),
            Text(session.business.str('name', 'Pragati AI'), style: const TextStyle(color: Colors.white)),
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
    final actions = [
      if (session.canManage) ...[
        if (session.hasModule('campaigns')) (icon: Icons.campaign_outlined, label: 'New campaign', onTap: _newCampaign),
        if (session.hasModule('inbox')) (icon: Icons.add_comment_outlined, label: 'New chat', onTap: _newChat),
        if (session.hasModule('contacts')) (icon: Icons.person_add_outlined, label: 'Add contact', onTap: _addContact),
      ],
      if (session.hasModule('analytics'))
        (icon: Icons.insights_outlined, label: 'Analytics', onTap: () => context.open<void>(const AnalyticsScreen())),
    ];

    return ListView(
      padding: EdgeInsets.zero,
      children: [
        _WeekSummary(trend),
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 20, 16, 4),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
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
                    (
                      name: 'Received',
                      color: AppColors.received,
                      values: [for (final day in trend) day.number('received')],
                    ),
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
        leading: _IconTile(waiting > 0 ? Icons.mark_chat_unread_outlined : Icons.done_all),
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
              value: _share(delivered, sent),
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

const _onHero = Color(0xFFB9DCC8);

double _share(num part, num whole) => whole == 0 ? 0 : (part / whole).clamp(0, 1).toDouble();

/// The week's messages at a glance, drawn as one piece with the bar above it.
class _WeekSummary extends StatelessWidget {
  const _WeekSummary(this.trend);

  final List<Json> trend;

  num _total(String key) => trend.fold<num>(0, (sum, day) => sum + day.number(key));

  @override
  Widget build(BuildContext context) {
    final sent = _total('sent');
    final delivered = _total('delivered');
    final rate = _share(delivered, sent);
    return Container(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
      decoration: const BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [AppColors.brandDark, Color(0xFF00632B)],
        ),
        borderRadius: BorderRadius.vertical(bottom: Radius.circular(24)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: MergeSemantics(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text('Messages sent', style: TextStyle(fontSize: 15, color: Colors.white)),
                      FittedBox(
                        child: Text(
                          formatNumber(sent),
                          style: const TextStyle(
                            fontSize: 46,
                            height: 1.25,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -1,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const Text('Last 7 days', style: TextStyle(fontSize: 13, color: _onHero)),
                    ],
                  ),
                ),
              ),
              if (sent > 0) ...[const SizedBox(width: 16), _ring(rate)],
            ],
          ),
          const SizedBox(height: 20),
          Container(
            padding: const EdgeInsets.symmetric(vertical: 14),
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.09),
              borderRadius: BorderRadius.circular(14),
            ),
            child: Row(
              children: [
                _figure('Delivered', delivered),
                const SizedBox(height: 36, child: VerticalDivider(width: 1, color: Color(0x33FFFFFF))),
                _figure('Received', _total('received')),
                const SizedBox(height: 36, child: VerticalDivider(width: 1, color: Color(0x33FFFFFF))),
                _figure('Failed', _total('failed')),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _ring(double rate) => Semantics(
    label: '${formatPercent((rate * 100).round())} delivered',
    excludeSemantics: true,
    child: SizedBox.square(
      dimension: 92,
      child: Stack(
        fit: StackFit.expand,
        children: [
          CircularProgressIndicator(
            value: rate,
            strokeWidth: 8,
            strokeCap: StrokeCap.round,
            color: const Color(0xFF4ADE80),
            backgroundColor: Colors.white.withValues(alpha: 0.14),
          ),
          Padding(
            padding: const EdgeInsets.all(16),
            child: FittedBox(
              child: Column(
                children: [
                  Text(
                    formatPercent((rate * 100).round()),
                    style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: Colors.white),
                  ),
                  const Text('delivered', style: TextStyle(fontSize: 12, color: _onHero)),
                ],
              ),
            ),
          ),
        ],
      ),
    ),
  );

  Widget _figure(String label, num value) => Expanded(
    child: MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: Column(
          children: [
            FittedBox(
              child: Text(
                formatNumber(value),
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: Colors.white),
              ),
            ),
            const SizedBox(height: 2),
            FittedBox(
              child: Text(label, style: const TextStyle(fontSize: 13, color: _onHero)),
            ),
          ],
        ),
      ),
    ),
  );
}

class _IconTile extends StatelessWidget {
  const _IconTile(this.icon);

  final IconData icon;

  @override
  Widget build(BuildContext context) => Container(
    width: 48,
    height: 48,
    decoration: BoxDecoration(
      color: AppColors.brandTint,
      border: Border.all(color: const Color(0xFFCDEBDA)),
      borderRadius: BorderRadius.circular(14),
    ),
    child: Icon(icon, color: AppColors.brand),
  );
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
            _IconTile(icon),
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
