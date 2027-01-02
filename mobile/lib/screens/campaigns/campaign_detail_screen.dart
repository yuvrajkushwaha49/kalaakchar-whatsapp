import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/realtime.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/header_media.dart';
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

  Future<void> _resendFailed(Json campaign, int failed) async {
    const title = 'Send again to failed contacts?';
    final text = 'A new campaign goes out to ${formatNumber(failed)} contacts straight away.';
    final format = HeaderFormat.of(_template(campaign));
    HeaderMedia? header;
    if (format == null) {
      if (!await confirm(context, title: title, text: text, action: 'Send now')) return;
    } else {
      // A full screen, because messages from the upload would be hidden behind a sheet.
      header = await context.open<HeaderMedia>(
        _ResendScreen(text: text, format: format, saved: HeaderMedia.of(campaign)),
      );
      if (header == null) return;
    }
    if (!mounted) return;
    int? id;
    await runAction(context, () async {
      final res = await context.api.post('$_path/resend', {
        'target': 'failed',
        'mode': 'new',
        if (header != null)
          'headerMedia': {'url': header.url, 'filename': header.name, 'type': format!.name.toUpperCase()},
      });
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
        final read = c.integer('read_count');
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
              SubmitButton(label: 'Send again to failed contacts', onPressed: () => _resendFailed(c, failed)),
          ],
          if (session.isAdmin && (active || status == 'paused' || status == 'scheduled'))
            SubmitButton(label: 'Cancel campaign', outlined: true, onPressed: _cancel),
        ];

        return RefreshIndicator(
          onRefresh: reload,
          child: HeroPage(
            hero: SummaryHero(
              title: 'Messages sent',
              value: sent,
              caption: 'To ${formatNumber(total)} contacts',
              delivered: shareOf(delivered, sent),
              figures: {
                'Delivered': formatNumber(delivered),
                'Read${share(read, delivered)}': formatNumber(read),
                'Failed': formatNumber(failed),
              },
            ),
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
              if (templateBody(_template(c)) case final body when body.isNotEmpty)
                Section(title: 'Message', child: Text(body)),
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

  static Json _template(Json campaign) => {'components': decoded(campaign, 'template_components')};
}

/// Asks for the template's file before sending again. Closes with the file to use.
class _ResendScreen extends StatefulWidget {
  const _ResendScreen({required this.text, required this.format, required this.saved});

  final String text;
  final HeaderFormat format;
  final HeaderMedia? saved;

  @override
  State<_ResendScreen> createState() => _ResendScreenState();
}

class _ResendScreenState extends State<_ResendScreen> {
  late HeaderMedia? _file = widget.saved;

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Send again')),
    body: ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Text(widget.text),
        const SizedBox(height: 16),
        HeaderMediaField(format: widget.format, value: _file, onChanged: (file) => setState(() => _file = file)),
        FilledButton(
          onPressed: _file == null ? null : () => Navigator.pop(context, _file),
          child: const Text('Send now'),
        ),
      ],
    ),
  );
}
