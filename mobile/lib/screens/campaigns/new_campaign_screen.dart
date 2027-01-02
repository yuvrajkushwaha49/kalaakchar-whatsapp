import 'package:flutter/material.dart';

import '../../core/api.dart';
import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../auth/auth_parts.dart';
import '../inbox/template_picker.dart';
import '../leads/lead_detail_screen.dart' show DateTimeField;
import 'audience_picker.dart';
import 'header_media.dart';

/// Creates a campaign and sends or schedules it. Closes with the campaign id.
class NewCampaignScreen extends StatefulWidget {
  const NewCampaignScreen({super.key});

  @override
  State<NewCampaignScreen> createState() => _NewCampaignScreenState();
}

typedef _Choices = ({List<Json> accounts, List<Json> templates, List<Json> groups, List<Json> tags});

/// What goes in one {{variable}}: a contact field, or the same text for everyone.
class _Variable {
  _Variable(this.source);

  String source;
  final text = TextEditingController();

  String get value => source == 'text' ? text.text.trim() : source;
  String get preview => switch (source) {
    'contact.name' => 'Asha',
    'contact.phone' => '+91 90000 00000',
    _ => text.text.trim(),
  };
}

class _NewCampaignScreenState extends State<NewCampaignScreen> with DataLoader<NewCampaignScreen, _Choices> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  int? _account;
  Json? _template;
  HeaderFormat? _headerFormat;
  HeaderMedia? _header;
  Map<String, _Variable> _variables = {};
  Audience _audience = Audience.groups;
  final _chosen = {for (final a in Audience.values) a: <int>{}};
  bool _later = false;
  DateTime? _when;

  @override
  Future<_Choices> load() async {
    final api = context.api;
    final templates = loadApprovedTemplates(context, 0);
    final results = await Future.wait([
      api.get('/whatsapp/accounts').then((r) => r.list('data')),
      templates,
      api.get('/contact-groups').then((r) => r.list('data')),
      api.get('/contacts/tags').then((r) => r.list('data')),
    ]);
    final accounts = results[0].where((a) => a.str('connection_status').toUpperCase() == 'CONNECTED').toList();
    _account ??= accounts.firstOrNull?.integer('id');
    return (accounts: accounts, templates: results[1], groups: results[2], tags: results[3]);
  }

  @override
  void dispose() {
    _name.dispose();
    _clearVariables();
    super.dispose();
  }

  void _clearVariables() {
    for (final v in _variables.values) {
      v.text.dispose();
    }
    _variables = {};
  }

  void _setTemplate(Json? template) => setState(() {
    _clearVariables();
    _template = template;
    _headerFormat = template == null ? null : HeaderFormat.of(template);
    _header = null;
    if (template == null) return;
    _variables = {
      for (final (i, name) in templateVariables(templateBody(template)).indexed)
        name: _Variable(i == 0 ? 'contact.name' : 'text'),
    };
  });

  /// The first thing that still needs filling in, or null.
  String? get _missing {
    if (_account == null) return 'Choose the number to send from.';
    if (_template == null) return 'Choose a template.';
    if (_headerFormat case final format? when _header == null) {
      return 'Choose ${format.article} ${format.label} for this template.';
    }
    if (_variables.values.any((v) => v.value.isEmpty)) return 'Fill in every value in the template.';
    // An empty choice would go to every contact on the server, so it must never be sent.
    if (_chosen[_audience]!.isEmpty) return 'Choose who gets this campaign.';
    if (_later && (_when == null || _when!.isBefore(DateTime.now().add(const Duration(minutes: 2))))) {
      return 'Choose a time at least 2 minutes from now.';
    }
    return null;
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) {
      showMessage(context, 'Enter a campaign name.');
      return;
    }
    final missing = _missing;
    if (missing != null) {
      showMessage(context, missing);
      return;
    }

    final api = context.api;
    final body = {
      'name': _name.text.trim(),
      'whatsappAccountId': _account,
      'whatsappAccountIds': [_account],
      'templateId': _template!.integer('id'),
      _audience.field: _chosen[_audience]!.toList(),
      'variableMappings': {
        for (final (i, e) in _variables.entries.indexed) ...{e.key: e.value.value, 'var_${i + 1}': e.value.value},
        if (_header case final file?) ...{
          '__header_media_type': _headerFormat!.name.toUpperCase(),
          '__header_media_url': file.url,
          '__header_media_filename': file.name,
        },
      },
      'scheduledAt': _later ? _when!.toUtc().toIso8601String() : null,
    };

    Json check = {};
    if (!await runAction(context, () async => check = (await api.post('/campaigns/preflight', body)).obj('data'))) {
      return;
    }
    if (!mounted) return;
    if (!check.flag('canProceed')) {
      showMessage(context, (check['issues'] as List? ?? ['This campaign can\'t be sent yet.']).join('\n'));
      return;
    }

    final count = check.integer('audienceCount');
    final people = count == 1 ? '1 contact' : '${formatNumber(count)} contacts';
    final sure = await confirm(
      context,
      title: _later ? 'Schedule this campaign?' : 'Send this campaign?',
      text: _later
          ? 'It goes to $people on ${formatDateTime(_when)}. Anyone who unsubscribed is skipped.'
          : 'WhatsApp messages go to $people straight away. Anyone who unsubscribed is skipped.',
      action: _later ? 'Schedule' : 'Send now',
    );
    if (sure && mounted) await _create(api, body);
  }

  Future<void> _create(Api api, Json body) async {
    int id = 0;
    if (!await runAction(context, () async {
      id = (await api.post('/campaigns', body)).obj('data').integer('id');
    })) {
      return;
    }
    if (!mounted) return;
    if (!_later) {
      // If this fails the campaign is still saved as a draft, and its page has a Send button.
      await runAction(context, () => api.post('/campaigns/$id/start'), done: 'Campaign is being sent.');
    } else {
      showMessage(context, 'Campaign scheduled.');
    }
    if (mounted) Navigator.pop(context, id);
  }

  Future<void> _choosePeople(_Choices d) async {
    final picked = await context.open<Set<int>>(
      AudiencePicker(
        audience: _audience,
        selected: _chosen[_audience]!,
        options: switch (_audience) {
          Audience.groups => d.groups,
          Audience.tags => d.tags,
          Audience.contacts => null,
        },
      ),
    );
    if (picked != null && mounted) setState(() => _chosen[_audience] = picked);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('New campaign')),
    body: whenLoaded((d) {
      if (d.accounts.isEmpty) {
        return const EmptyView(
          icon: Icons.phone_disabled_outlined,
          text: 'No WhatsApp number is connected. Connect one on the website first.',
        );
      }
      final templates = d.templates.where((t) => t.integer('whatsapp_account_id') == _account).toList();
      final count = _chosen[_audience]!.length;
      return Form(
        key: _form,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            AppTextField(
              label: 'Campaign name',
              help: 'Only your team sees this.',
              controller: _name,
              capitalization: TextCapitalization.sentences,
              validator: requiredText('Enter a campaign name.'),
            ),
            AppDropdown<int>(
              label: 'Send from',
              value: _account,
              options: {
                for (final a in d.accounts)
                  a.integer('id'): '${a.str('verified_name', a.str('display_name'))} ${a.str('phone_number')}'.trim(),
              },
              onChanged: (value) {
                _account = value;
                _setTemplate(null);
              },
            ),
            if (templates.isEmpty)
              const Padding(
                padding: EdgeInsets.only(bottom: 16),
                child: Text(
                  'This number has no approved templates. Create one on the website first.',
                  style: TextStyle(color: AppColors.danger),
                ),
              )
            else
              AppDropdown<int>(
                key: ValueKey(_account),
                label: 'Template',
                value: _template?.integer('id'),
                options: {for (final t in templates) t.integer('id'): t.str('name')},
                onChanged: (id) => _setTemplate(templates.firstWhere((t) => t.integer('id') == id)),
              ),
            if (_template != null) ..._message(),
            LabeledField(
              label: 'Who gets it',
              group: true,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SegmentedButton<Audience>(
                    showSelectedIcon: false,
                    segments: [for (final a in Audience.values) ButtonSegment(value: a, label: Text(a.label))],
                    selected: {_audience},
                    onSelectionChanged: (value) => setState(() => _audience = value.first),
                  ),
                  const SizedBox(height: 8),
                  OutlinedButton(
                    onPressed: () => _choosePeople(d),
                    child: Text(
                      count == 0 ? 'Choose ${_audience.label.toLowerCase()}' : '${formatNumber(count)} chosen. Change',
                    ),
                  ),
                ],
              ),
            ),
            LabeledField(
              label: 'When',
              group: true,
              child: SegmentedButton<bool>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: false, label: Text('Now')),
                  ButtonSegment(value: true, label: Text('Later')),
                ],
                selected: {_later},
                onSelectionChanged: (value) => setState(() => _later = value.first),
              ),
            ),
            if (_later)
              DateTimeField(label: 'Send at', value: _when, onChanged: (value) => setState(() => _when = value)),
            SubmitButton(label: 'Check and continue', onPressed: _submit),
            const SizedBox(height: 24),
          ],
        ),
      );
    }),
  );

  List<Widget> _message() => [
    if (_headerFormat case final format?)
      HeaderMediaField(
        key: ValueKey(_template!.integer('id')),
        format: format,
        value: _header,
        onChanged: (file) => setState(() => _header = file),
      ),
    Container(
      padding: const EdgeInsets.all(12),
      margin: const EdgeInsets.only(bottom: 16),
      decoration: BoxDecoration(color: AppColors.outgoing, borderRadius: BorderRadius.circular(12)),
      child: Text(fillTemplate(templateBody(_template!), {for (final e in _variables.entries) e.key: e.value.preview})),
    ),
    for (final e in _variables.entries) ...[
      AppDropdown<String>(
        label: int.tryParse(e.key) == null ? sentenceCase(e.key) : 'Value ${e.key}',
        value: e.value.source,
        options: const {
          'contact.name': 'Contact\'s name',
          'contact.phone': 'Contact\'s phone number',
          'text': 'Same text for everyone',
        },
        onChanged: (value) => setState(() => e.value.source = value!),
      ),
      if (e.value.source == 'text')
        AppTextField(
          label: 'Text',
          controller: e.value.text,
          capitalization: TextCapitalization.sentences,
          onChanged: (_) => setState(() {}),
        ),
    ],
  ];
}
