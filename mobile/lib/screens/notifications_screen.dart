import 'package:flutter/material.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/realtime.dart';
import '../core/theme.dart';
import '../widgets/common.dart';
import 'campaigns/campaign_detail_screen.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> with DataLoader<NotificationsScreen, List<Json>> {
  @override
  Future<List<Json>> load() async => (await context.api.get('/notifications')).obj('data').list('notifications');

  @override
  bool reloadsOn(RealtimeEvent event) => event.isNotification;

  Future<void> _open(Json item) async {
    final api = context.api;
    if (!item.flag('is_read')) {
      setState(() => item['is_read'] = true);
      api.patch('/notifications/${item.integer('id')}/read').ignore();
    }
    final campaign = RegExp(r'^/campaigns/(\d+)').firstMatch(item.str('link'))?[1];
    if (campaign != null) await context.open<void>(CampaignDetailScreen(id: int.parse(campaign)));
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Notifications'),
      actions: [
        if (data?.any((n) => !n.flag('is_read')) ?? false)
          TextButton(
            style: TextButton.styleFrom(foregroundColor: Colors.white),
            onPressed: () async {
              if (await runAction(context, () => context.api.post('/notifications/read-all'))) reload(quiet: true);
            },
            child: const Text('Mark all read'),
          ),
      ],
    ),
    body: whenLoaded(
      (items) => RefreshList(
        cards: true,
        onRefresh: reload,
        itemCount: items.length,
        empty: const EmptyView(icon: Icons.notifications_none, text: 'No notifications.'),
        itemBuilder: (context, i) {
          final n = items[i];
          final unread = !n.flag('is_read');
          return ListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
            leading: IconTile(
              n.str('link').startsWith('/campaigns') ? Icons.campaign_outlined : Icons.notifications_outlined,
              size: 42,
            ),
            tileColor: unread ? AppColors.brandTint : Colors.white,
            title: Text(n.str('title'), style: TextStyle(fontWeight: unread ? FontWeight.w600 : FontWeight.w400)),
            subtitle: Text('${n.str('message')}\n${formatDateTime(n.date('created_at'))}'),
            isThreeLine: true,
            onTap: () => _open(n),
          );
        },
      ),
    ),
  );
}
