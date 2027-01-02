import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/push.dart';
import '../core/session.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'analytics_screen.dart';
import 'contacts/contacts_screen.dart';
import 'team_screen.dart';
import 'whatsapp_screens.dart';

class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final links = <(IconData, String, Widget)>[
      if (session.canManage) ...[
        if (session.hasModule('contacts')) (Icons.contacts_outlined, 'Contacts', const ContactsScreen()),
        if (session.hasModule('analytics')) (Icons.bar_chart, 'Analytics', const AnalyticsScreen()),
        if (session.hasModule('templates')) (Icons.description_outlined, 'Templates', const TemplatesScreen()),
        if (session.hasModule('whatsapp')) (Icons.phone_outlined, 'WhatsApp numbers', const AccountsScreen()),
      ],
      if (session.isAdmin && session.hasModule('team')) (Icons.group_outlined, 'Team', const TeamScreen()),
    ];

    return Scaffold(
      appBar: AppBar(title: const Text('More')),
      body: HeroPage(
        hero: ProfileHero(
          name: session.user.str('name'),
          lines: [session.user.str('email'), '${sentenceCase(session.role)}, ${session.business.str('name')}'],
        ),
        children: [
          if (links.isNotEmpty) ...[
            Card(
              child: RowList(
                children: [
                  for (final (icon, label, screen) in links)
                    LinkRow(icon: icon, title: label, onTap: () => context.open<void>(screen)),
                ],
              ),
            ),
            const SizedBox(height: 20),
          ],
          if (context.read<Push>().supported) ...[const _PushTile(), const SizedBox(height: 20)],
          Card(
            child: ListTile(
              leading: const Icon(Icons.logout, color: AppColors.danger),
              title: const Text(
                'Sign out',
                style: TextStyle(color: AppColors.danger, fontWeight: FontWeight.w500),
              ),
              onTap: () async {
                final sure = await confirm(
                  context,
                  title: 'Sign out?',
                  text: 'You need your email and password to sign in again.',
                  action: 'Sign out',
                );
                if (sure) await session.logout();
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// Shows whether phone notifications work, and opens the phone's settings for them.
class _PushTile extends StatefulWidget {
  const _PushTile();

  @override
  State<_PushTile> createState() => _PushTileState();
}

class _PushTileState extends State<_PushTile> {
  late final _push = context.read<Push>();
  late final AppLifecycleListener _lifecycle;
  PushStatus? _status;
  Timer? _again;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _check);
    _check();
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    _again?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    final status = await _push.status();
    if (!mounted) return;
    setState(() => _status = status);
    // Connecting takes a few seconds after signing in.
    _again?.cancel();
    if (status == PushStatus.waiting) _again = Timer(const Duration(seconds: 3), _check);
  }

  @override
  Widget build(BuildContext context) => Card(
    child: LinkRow(
      icon: Icons.notifications_outlined,
      title: 'Phone notifications',
      subtitle: Text(switch (_status) {
        null => 'Checking',
        PushStatus.on => 'On',
        PushStatus.waiting => 'Not connected yet. Check your internet, then close and reopen the app.',
        PushStatus.blocked => 'Turned off in phone settings. Tap to turn on.',
        PushStatus.unavailable => 'Not available. This phone needs Google Play services.',
      }),
      onTap: _push.openSettings,
    ),
  );
}
