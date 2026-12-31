import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../auth/auth_parts.dart';
import '../inbox/chat_screen.dart';
import '../inbox/chat_sheets.dart';
import 'lead_form.dart';
import 'leads_screen.dart';

class LeadDetailScreen extends StatefulWidget {
  const LeadDetailScreen({super.key, required this.id, required this.config});

  final int id;
  final Json config;

  @override
  State<LeadDetailScreen> createState() => _LeadDetailScreenState();
}

class _LeadDetailScreenState extends State<LeadDetailScreen> with DataLoader<LeadDetailScreen, Json> {
  String get _path => '/leads/${widget.id}';

  @override
  Future<Json> load() async => (await context.api.get(_path)).obj('data');

  Future<void> _update(Json change, String done) async {
    if (await runAction(context, () => context.api.put(_path, change), done: done) && mounted) reload(quiet: true);
  }

  Future<void> _changeStatus(String current) async {
    final status = await showFormSheet<String>(
      context,
      'Change status',
      (context) => RadioGroup<String>(
        groupValue: current,
        onChanged: (value) => Navigator.pop(context, value),
        child: Column(
          children: [
            for (final name in leadOptions(widget.config, 'statuses', current).keys)
              RadioListTile(value: name, title: Text(name)),
          ],
        ),
      ),
    );
    if (status != null && status != current && mounted) _update({'status': status}, 'Status changed.');
  }

  Future<void> _changeOwner(int current) async {
    final id = await showFormSheet<int>(context, 'Choose an owner', (_) => TeamPicker(selected: current));
    if (id != null && mounted) {
      _update({'assigned_to': id == 0 ? null : id}, id == 0 ? 'Owner removed.' : 'Owner changed.');
    }
  }

  Future<void> _chat(Json lead) async {
    int? id;
    await runAction(context, () async {
      final res = await context.api.post('/whatsapp/conversations/initiate', {
        'phone': normalizePhone(lead.str('phone')) ?? lead.str('phone'),
        'name': lead.str('name'),
      });
      id = res.obj('data').integer('id');
    });
    if (id != null && mounted) context.open<void>(ChatScreen(id: id!));
  }

  Future<void> _delete() async {
    final sure = await confirm(
      context,
      title: 'Delete this lead?',
      text: 'The lead and its history are removed for your whole team. This can\'t be undone.',
      action: 'Delete lead',
      danger: true,
    );
    if (!sure || !mounted) return;
    if (await runAction(context, () => context.api.delete(_path), done: 'Lead deleted.') && mounted) {
      Navigator.pop(context);
    }
  }

  @override
  Widget build(BuildContext context) {
    final lead = data?.obj('lead');
    return Scaffold(
      appBar: AppBar(
        title: Text(lead?.str('name') ?? 'Lead'),
        actions: [
          if (lead != null) ...[
            IconButton(
              tooltip: 'Edit lead',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () async {
                final saved = await showFormSheet<bool>(
                  context,
                  'Edit lead',
                  (_) => LeadForm(config: widget.config, lead: lead),
                );
                if (saved == true && mounted) reload(quiet: true);
              },
            ),
            IconButton(tooltip: 'Delete lead', icon: const Icon(Icons.delete_outline), onPressed: _delete),
          ],
        ],
      ),
      body: whenLoaded((d) {
        final l = d.obj('lead');
        final showChat = context.watch<Session>().hasModule('inbox');
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              Row(
                children: [
                  if (showChat) ...[
                    Expanded(
                      child: SubmitButton(label: 'Open chat', onPressed: () => _chat(l)),
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () => launchUrl(Uri(scheme: 'tel', path: l.str('phone'))),
                      child: const Text('Call'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              Card(
                child: Column(
                  children: [
                    ListTile(
                      title: const Text('Status'),
                      subtitle: LeadStatusLabel(l.str('status'), widget.config),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _changeStatus(l.str('status')),
                    ),
                    const Divider(),
                    ListTile(
                      title: const Text('Owner'),
                      subtitle: Text(l.str('assigned_to_name', 'No owner')),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => _changeOwner(l.integer('assigned_to')),
                    ),
                    const Divider(),
                    ListTile(
                      title: const Text('Next follow-up'),
                      subtitle: Text(formatDateTime(l.date('next_followup_at'))),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () async {
                        final added = await showFormSheet<bool>(
                          context,
                          'Add a follow-up',
                          (_) => _FollowUpForm(leadId: widget.id),
                        );
                        if (added == true && mounted) reload(quiet: true);
                      },
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 20),
              Section(
                title: 'Details',
                child: Column(
                  children: [
                    for (final (label, key) in const [
                      ('Phone', 'phone'),
                      ('Email', 'email'),
                      ('Source', 'source'),
                      ('Campaign', 'campaign_name'),
                      ('Company', 'company'),
                      ('State', 'state'),
                      ('District', 'district'),
                      ('GST number', 'gst_number'),
                      ('DL number', 'dl_number'),
                      ('Notes', 'notes'),
                    ])
                      if (l.str(key).isNotEmpty) DetailRow(label, l.str(key)),
                    DetailRow('Added', formatDateTime(l.date('created_at'))),
                  ],
                ),
              ),
              Section(
                title: 'History',
                padded: false,
                child: RowList(
                  children: [
                    for (final a in d.list('activities'))
                      ListTile(
                        title: Text(a.str('title')),
                        subtitle: Text(
                          [
                            if (a.str('description').isNotEmpty) a.str('description'),
                            '${a.str('created_by_name', 'System')}, ${formatDateTime(a.date('created_at'))}',
                          ].join('\n'),
                        ),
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
}

class _FollowUpForm extends StatefulWidget {
  const _FollowUpForm({required this.leadId});

  final int leadId;

  @override
  State<_FollowUpForm> createState() => _FollowUpFormState();
}

class _FollowUpFormState extends State<_FollowUpForm> {
  final _form = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _details = TextEditingController();
  DateTime? _next;

  @override
  void dispose() {
    _title.dispose();
    _details.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final ok = await runAction(
      context,
      () => context.api.post('/leads/${widget.leadId}/followups', {
        'title': _title.text.trim(),
        'description': _details.text.trim(),
        if (_next != null) 'next_followup_at': toSqlUtc(_next!),
      }),
      done: 'Follow-up saved.',
    );
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppTextField(
          label: 'What happened?',
          controller: _title,
          capitalization: TextCapitalization.sentences,
          validator: requiredText('Write what happened.'),
        ),
        AppTextField(
          label: 'Details (optional)',
          controller: _details,
          maxLines: 3,
          capitalization: TextCapitalization.sentences,
        ),
        DateTimeField(
          label: 'Next follow-up (optional)',
          value: _next,
          onChanged: (value) => setState(() => _next = value),
        ),
        SubmitButton(label: 'Save follow-up', onPressed: _save),
      ],
    ),
  );
}

/// Picks a date, then a time. Only allows the future.
class DateTimeField extends StatelessWidget {
  const DateTimeField({super.key, required this.label, required this.value, required this.onChanged});

  final String label;
  final DateTime? value;
  final ValueChanged<DateTime> onChanged;

  Future<void> _pick(BuildContext context) async {
    final now = DateTime.now();
    final start = value ?? now.add(const Duration(hours: 1));
    final day = await showDatePicker(
      context: context,
      initialDate: start,
      firstDate: now,
      lastDate: DateTime(now.year + 2),
    );
    if (day == null || !context.mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(start));
    if (time == null || !context.mounted) return;
    final picked = DateTime(day.year, day.month, day.day, time.hour, time.minute);
    if (picked.isBefore(DateTime.now())) {
      await showDialog<void>(
        context: context,
        builder: (context) => AlertDialog(
          title: const Text('That time has passed'),
          content: const Text('Choose a time in the future.'),
          actions: [TextButton(onPressed: () => Navigator.pop(context), child: const Text('OK'))],
        ),
      );
      return;
    }
    onChanged(picked);
  }

  @override
  Widget build(BuildContext context) => LabeledField(
    label: label,
    child: OutlinedButton.icon(
      style: OutlinedButton.styleFrom(alignment: Alignment.centerLeft, foregroundColor: AppColors.text),
      icon: const Icon(Icons.event_outlined),
      label: Text(value == null ? 'Choose date and time' : formatDateTime(value)),
      onPressed: () => _pick(context),
    ),
  );
}
