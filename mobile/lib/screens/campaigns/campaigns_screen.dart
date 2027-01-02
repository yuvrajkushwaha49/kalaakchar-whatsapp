import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/realtime.dart';
import '../../core/theme.dart';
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
        cards: true,
        onRefresh: reload,
        itemCount: items.length,
        empty: const EmptyView(
          icon: Icons.campaign_outlined,
          text: 'No campaigns yet. Send an approved template to many contacts at once.',
        ),
        itemBuilder: (context, i) {
          final c = items[i];
          final scheduled = c.str('status') == 'scheduled';
          final sent = c.number('sent_count');
          final total = c.number('total_recipients');
          return InkWell(
            onTap: () => _open(c.integer('id')),
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          c.str('name'),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600),
                        ),
                      ),
                      const SizedBox(width: 8),
                      StatusLabel.of(c.str('status')),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                    scheduled ? 'Sends ${formatDateTime(c.date('scheduled_at'))}' : formatDate(c.date('created_at')),
                    style: const TextStyle(color: AppColors.muted),
                  ),
                  const SizedBox(height: 12),
                  if (!scheduled) ...[
                    ExcludeSemantics(
                      child: LinearProgressIndicator(
                        value: shareOf(sent, total),
                        minHeight: 6,
                        borderRadius: BorderRadius.circular(3),
                        backgroundColor: AppColors.border,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  Text(
                    scheduled
                        ? '${formatNumber(total)} contacts'
                        : '${formatNumber(sent)} of ${formatNumber(total)} sent, '
                              '${formatNumber(c.number('read_count'))} read',
                  ),
                ],
              ),
            ),
          );
        },
      ),
    ),
  );
}
