import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/realtime.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../inbox/template_picker.dart';

class CampaignDetailScreen extends StatefulWidget {
  const CampaignDetailScreen({super.key, required this.id});

  final int id;

  @override
  State<CampaignDetailScreen> createState() => _CampaignDetailScreenState();
}

class _CampaignDetailScreenState extends State<CampaignDetailScreen> with DataLoader<CampaignDetailScreen, Json> {
  String get _path => '/campaigns/${widget.id}';

  @override
  Future<Json> load() async => (await context.api.get(_path)).obj('data');

  @override
  bool reloadsOn(RealtimeEvent event) =>
      event.name == RealtimeEvent.refresh || (event.isCampaign && event.data.integer('campaignId') == widget.id);

  Future<void> _act(Future<void> Function(Api api) action, String done) async {
    final api = context.api;
    await runAction(context, () => action(api), done: done);
    if (mounted) await reload(quiet: true);
  }

  Future<void> _start(Json c) async {
    final api = context.api;
    Json check = {};
    if (!await runAction(context, () async {
      check = (await api.post('/campaigns/preflight', {'campaignId': widget.id})).obj('data');
    })) {
      return;
    }
    if (!mounted) return;
    // The server starts a campaign even when its own check fails, so stop here.
    if (!check.flag('canProceed')) {
      showMessage(context, (check['issues'] as List? ?? ['This campaign can\'t be sent yet.']).join('\n'));
      return;
    }
    final left = c.integer('total_recipients') - c.integer('sent_count') - c.integer('failed_count');
    final sure = await confirm(
      context,
      title: 'Send this campaign?',
      text: 'WhatsApp messages go out to ${formatNumber(left)} contacts straight away.',
      action: 'Send now',
    );
    if (sure) await _act((api) => api.post('$_path/start'), 'Campaign is being sent.');
  }

  Future<void> _cancel() async {
    final sure = await confirm(
      context,
      title: 'Cancel this campaign?',
      text: 'Messages that haven\'t gone out yet won\'t be sent.',
      action: 'Cancel campaign',
      danger: true,
    );
    if (sure) await _act((api) => api.post('$_path/cancel'), 'Campaign cancelled.');
  }

  Future<void> _resendFailed(int failed) async {
    final sure = await confirm(
      context,
      title: 'Send again to failed contacts?',
      text: 'A new campaign goes out to ${formatNumber(failed)} contacts straight away.',
      action: 'Send now',
    );
    if (!sure || !mounted) return;
    int? id;
    await runAction(context, () async {
      final res = await context.api.post('$_path/resend', {'target': 'failed', 'mode': 'new'});
      id = res.obj('data').integer('campaignId');
    });
    if (id != null && mounted) {
      Navigator.pushReplacement(context, MaterialPageRoute<void>(builder: (_) => CampaignDetailScreen(id: id!)));
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    return Scaffold(
      appBar: AppBar(title: Text(data?.obj('campaign').str('name') ?? 'Campaign')),
      body: whenLoaded((d) {
        final c = d.obj('campaign');
        final status = c.str('status');
        final total = c.integer('total_recipients');
        final sent = c.integer('sent_count');
        final delivered = c.integer('delivered_count');
        final failed = c.integer('failed_count');
        final active = ['running', 'queued', 'in_progress'].contains(status);
        final recipients = d.list('recipients');
        String share(int part, int whole) => whole == 0 ? '' : ' (${formatPercent(part / whole * 100)})';

        final buttons = <Widget>[
          if (session.canManage) ...[
            if (status == 'draft') SubmitButton(label: 'Send now', onPressed: () => _start(c)),
            if (status == 'paused') SubmitButton(label: 'Continue sending', onPressed: () => _start(c)),
            if (active)
              SubmitButton(
                label: 'Pause',
                onPressed: () => _act((api) => api.post('$_path/pause'), 'Campaign paused.'),
              ),
            if (status == 'completed' && failed > 0)
              SubmitButton(label: 'Send again to failed contacts', onPressed: () => _resendFailed(failed)),
          ],
          if (session.isAdmin && (active || status == 'paused' || status == 'scheduled'))
            SubmitButton(label: 'Cancel campaign', outlined: true, onPressed: _cancel),
        ];

        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Align(alignment: Alignment.centerLeft, child: StatusLabel.of(status)),
              if (active && total > 0) ...[
                const SizedBox(height: 12),
                LinearProgressIndicator(
                  value: ((sent + failed) / total).clamp(0, 1).toDouble(),
                  minHeight: 8,
                  borderRadius: BorderRadius.circular(4),
                  semanticsLabel: 'Campaign progress',
                ),
                const SizedBox(height: 6),
                Text('${formatNumber(sent + failed)} of ${formatNumber(total)} done'),
              ],
              const SizedBox(height: 16),
              StatGrid({
                'Contacts': formatNumber(total),
                'Sent': formatNumber(sent),
                'Delivered': '${formatNumber(delivered)}${share(delivered, sent)}',
                'Read': '${formatNumber(c.integer('read_count'))}${share(c.integer('read_count'), delivered)}',
                'Failed': formatNumber(failed),
              }),
              const SizedBox(height: 16),
              for (final b in buttons) ...[b, const SizedBox(height: 8)],
              const SizedBox(height: 12),
              Section(
                title: 'Details',
                child: Column(
                  children: [
                    DetailRow('Template', c.str('template_name', 'Deleted')),
                    DetailRow('Sent from', c.str('account_name', c.str('account_phone', 'Not set'))),
                    DetailRow('Created', formatDateTime(c.date('created_at'))),
                    if (c.date('scheduled_at') != null) DetailRow('Scheduled', formatDateTime(c.date('scheduled_at'))),
                    if (c.date('completed_at') != null) DetailRow('Finished', formatDateTime(c.date('completed_at'))),
                  ],
                ),
              ),
              if (_body(c).isNotEmpty) Section(title: 'Message', child: Text(_body(c))),
              Section(
                title: total > recipients.length ? 'Contacts (first ${recipients.length})' : 'Contacts',
                padded: false,
                child: RowList(
                  children: [
                    for (final r in recipients)
                      ListTile(
                        title: Text(r.str('contact_name', r.str('phone'))),
                        subtitle: Text(
                          [
                            if (r.str('contact_name').isNotEmpty) r.str('phone'),
                            r.str('error_message', r.str('skip_reason')),
                          ].where((t) => t.isNotEmpty).join('\n'),
                          style: const TextStyle(color: AppColors.muted),
                        ),
                        trailing: StatusLabel.of(r.str('status')),
                      ),
                  ],
                ),
              ),
            ],
          ),
        );
      }),
    );
  }

  /// MySQL can return the template parts as JSON text.
  static String _body(Json campaign) {
    var parts = campaign['template_components'];
    if (parts is String) {
      try {
        parts = jsonDecode(parts);
      } on FormatException {
        return '';
      }
    }
    return templateBody({'components': parts});
  }
}
