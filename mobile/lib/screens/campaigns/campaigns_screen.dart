import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/realtime.dart';
import '../../widgets/common.dart';
import 'campaign_detail_screen.dart';
import 'new_campaign_screen.dart';

class CampaignsScreen extends StatefulWidget {
  const CampaignsScreen({super.key});

  @override
  State<CampaignsScreen> createState() => _CampaignsScreenState();
}

class _CampaignsScreenState extends State<CampaignsScreen> with DataLoader<CampaignsScreen, List<Json>> {
  @override
  Future<List<Json>> load() async => (await context.api.get('/campaigns')).list('data');

  @override
  bool reloadsOn(RealtimeEvent event) => event.isCampaign;

  Future<void> _open(int id) async {
    await context.open<void>(CampaignDetailScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Campaigns')),
    floatingActionButton: FloatingActionButton.extended(
      heroTag: 'new-campaign',
      icon: const Icon(Icons.add),
      label: const Text('New campaign'),
      onPressed: () async {
        final id = await context.open<int>(const NewCampaignScreen());
        if (id != null && mounted) _open(id);
      },
    ),
    body: whenLoaded(
      (items) => RefreshList(
        onRefresh: reload,
        itemCount: items.length,
        empty: const EmptyView(
          icon: Icons.campaign_outlined,
          text: 'No campaigns yet. Send an approved template to many contacts at once.',
        ),
        itemBuilder: (context, i) {
          final c = items[i];
          final scheduled = c.str('status') == 'scheduled';
          return ListTile(
            tileColor: Colors.white,
            title: Text(c.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
            subtitle: Text(
              scheduled
                  ? 'Sends ${formatDateTime(c.date('scheduled_at'))}\n${formatNumber(c.number('total_recipients'))} contacts'
                  : '${formatDate(c.date('created_at'))}\n'
                        '${formatNumber(c.number('sent_count'))} of ${formatNumber(c.number('total_recipients'))} sent, '
                        '${formatNumber(c.number('read_count'))} read',
            ),
            isThreeLine: true,
            trailing: StatusLabel.of(c.str('status')),
            onTap: () => _open(c.integer('id')),
          );
        },
      ),
    ),
  );
}
