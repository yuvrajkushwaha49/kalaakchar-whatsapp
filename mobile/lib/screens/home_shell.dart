import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/json.dart';
import '../core/push.dart';
import '../core/realtime.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'campaigns/campaign_detail_screen.dart';
import 'campaigns/campaigns_screen.dart';
import 'contacts/contacts_screen.dart';
import 'dashboard_screen.dart';
import 'inbox/chat_screen.dart';
import 'inbox/inbox_screen.dart';
import 'leads/leads_screen.dart';
import 'more_screen.dart';
import 'notifications_screen.dart';

typedef _Tab = ({String label, IconData icon, IconData selected, Widget screen});

class HomeShell extends StatefulWidget {
  const HomeShell({super.key});

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> with DataLoader<HomeShell, Json> {
  int _index = 0;

  /// Tabs are built when first opened, then kept.
  final _opened = {0};
  late final StreamSubscription<void> _taps;

  @override
  void initState() {
    super.initState();
    _taps = context.read<Push>().opened.listen((_) => _openTapped());
    _openTapped(); // The tap may be what started the app.
  }

  @override
  void dispose() {
    _taps.cancel();
    super.dispose();
  }

  /// Opens what a tapped phone notification is about.
  Future<void> _openTapped() async {
    final target = await context.read<Push>().takeTarget();
    if (target == null || !mounted) return;
    final session = context.read<Session>();
    final chat = RegExp(r'^chat/(\d+)').firstMatch(target)?[1];
    final campaign = RegExp(r'^/campaigns/(\d+)').firstMatch(target)?[1];
    // Start from the main screen, so taps don't pile up screens or open the same chat twice.
    Navigator.of(context).popUntil((route) => route.isFirst);
    if (chat != null) {
      context.open<void>(ChatScreen(id: int.parse(chat)));
    } else if (campaign != null && session.canManage) {
      context.open<void>(CampaignDetailScreen(id: int.parse(campaign)));
    } else if (target != 'inbox') {
      context.open<void>(const NotificationsScreen());
    }
  }

  @override
  Future<Json> load() async => (await context.api.get('/whatsapp/inbox/stats')).obj('data');

  @override
  bool reloadsOn(RealtimeEvent event) => event.isInbox;

  void _show(String label, List<_Tab> tabs) {
    final index = tabs.indexWhere((t) => t.label == label);
    if (index < 0) return;
    setState(() {
      _index = index;
      _opened.add(index);
    });
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    late final List<_Tab> tabs;
    tabs = [
      (
        label: 'Home',
        icon: Icons.home_outlined,
        selected: Icons.home,
        screen: DashboardScreen(onOpenInbox: () => _show('Inbox', tabs)),
      ),
      if (session.hasModule('inbox'))
        (label: 'Inbox', icon: Icons.chat_outlined, selected: Icons.chat, screen: const InboxScreen()),
      if (session.canManage && session.hasModule('leads'))
        (
          label: 'Leads',
          icon: Icons.person_search_outlined,
          selected: Icons.person_search,
          screen: const LeadsScreen(),
        ),
      if (session.canManage && session.hasModule('campaigns'))
        (label: 'Campaigns', icon: Icons.campaign_outlined, selected: Icons.campaign, screen: const CampaignsScreen()),
      if (!session.canManage && session.hasModule('contacts'))
        (label: 'Contacts', icon: Icons.contacts_outlined, selected: Icons.contacts, screen: const ContactsScreen()),
      (label: 'More', icon: Icons.menu, selected: Icons.menu, screen: const MoreScreen()),
    ];
    final unread = data?.integer('unread') ?? 0;

    return PopScope(
      canPop: _index == 0,
      onPopInvokedWithResult: (popped, _) {
        if (!popped) setState(() => _index = 0);
      },
      child: Scaffold(
        body: IndexedStack(
          index: _index,
          children: [for (final (i, tab) in tabs.indexed) _opened.contains(i) ? tab.screen : const SizedBox.shrink()],
        ),
        bottomNavigationBar: DecoratedBox(
          position: DecorationPosition.foreground,
          decoration: const BoxDecoration(
            border: Border(top: BorderSide(color: AppColors.border)),
          ),
          child: NavigationBar(
            selectedIndex: _index,
            onDestinationSelected: (i) => setState(() {
              _index = i;
              _opened.add(i);
            }),
            destinations: [
              for (final tab in tabs)
                NavigationDestination(
                  label: tab.label,
                  selectedIcon: _badge(Icon(tab.selected), tab.label == 'Inbox' ? unread : 0),
                  icon: _badge(Icon(tab.icon), tab.label == 'Inbox' ? unread : 0),
                ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _badge(Widget icon, int count) =>
      count == 0 ? icon : Badge(label: Text(count > 99 ? '99+' : '$count'), child: icon);
}
