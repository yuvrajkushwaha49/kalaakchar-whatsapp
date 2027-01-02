import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../../widgets/header_media.dart';

/// The text of a template's body.
String templateBody(Json template) {
  for (final part in template.list('components')) {
    if (part.str('type').toUpperCase() == 'BODY') return part.str('text');
  }
  return '';
}

/// The body with each {{name}} replaced by its value, where there is one.
String fillTemplate(String body, Map<String, String> values) => body.replaceAllMapped(
  RegExp(r'\{\{([a-zA-Z0-9_]+)\}\}'),
  (m) => (values[m[1]] ?? '').isEmpty ? m[0]! : values[m[1]]!,
);

/// Approved templates that can be sent from one number.
Future<List<Json>> loadApprovedTemplates(BuildContext context, int accountId) async => (await context.api.get(
  '/whatsapp/templates',
  {'status': 'APPROVED', 'limit': 100, if (accountId != 0) 'accountId': accountId},
)).list('data');

/// Choose a template, fill it in and send it. Closes with `true` once sent.
class TemplatePicker extends StatefulWidget {
  const TemplatePicker({super.key, required this.accountId, required this.customerName, required this.send});

  final int accountId;
  final String customerName;
  final Future<void> Function(Json payload) send;

  @override
  State<TemplatePicker> createState() => _TemplatePickerState();
}

class _TemplatePickerState extends State<TemplatePicker> with DataLoader<TemplatePicker, List<Json>> {
  @override
  Future<List<Json>> load() => loadApprovedTemplates(context, widget.accountId);

  Future<void> _choose(Json template) async {
    final sent = await context.open<bool>(
      _TemplateForm(template: template, customerName: widget.customerName, send: widget.send),
    );
    if (sent == true && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Choose a template')),
    body: whenLoaded(
      (templates) => RefreshList(
        cards: true,
        onRefresh: reload,
        itemCount: templates.length,
        empty: const EmptyView(
          icon: Icons.description_outlined,
          text: 'This number has no approved templates. Create one on the website and wait for Meta to approve it.',
        ),
        itemBuilder: (context, i) => ListTile(
          contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          title: Text(templates[i].str('name'), style: const TextStyle(fontWeight: FontWeight.w600)),
          subtitle: Text(templateBody(templates[i]), maxLines: 2, overflow: TextOverflow.ellipsis),
          onTap: () => _choose(templates[i]),
        ),
      ),
    ),
  );
}

class _TemplateForm extends StatefulWidget {
  const _TemplateForm({required this.template, required this.customerName, required this.send});

  final Json template;
  final String customerName;
  final Future<void> Function(Json payload) send;

  @override
  State<_TemplateForm> createState() => _TemplateFormState();
}

class _TemplateFormState extends State<_TemplateForm> {
  final _form = GlobalKey<FormState>();
  late final _body = templateBody(widget.template);
  late final _headerFormat = HeaderFormat.of(widget.template);
  HeaderMedia? _header;
  late final _fields = {
    for (final (i, name) in templateVariables(_body).indexed)
      name: TextEditingController(text: i == 0 ? widget.customerName : ''),
  };

  Map<String, String> get _values => {for (final e in _fields.entries) e.key: e.value.text.trim()};

  @override
  void dispose() {
    for (final c in _fields.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _send() async {
    if (!_form.currentState!.validate()) return;
    if (_headerFormat case final format? when _header == null) {
      showMessage(context, 'Choose ${format.article} ${format.label} for this template.');
      return;
    }
    final ok = await runAction(
      context,
      () => widget.send({
        'templateId': widget.template.integer('id'),
        'variableMappings': {..._values, ...?_header?.variables(_headerFormat!)},
      }),
      done: 'Template sent.',
    );
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: Text(widget.template.str('name'))),
    body: Form(
      key: _form,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_headerFormat case final format?)
            HeaderMediaField(format: format, value: _header, onChanged: (file) => setState(() => _header = file)),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: AppColors.outgoing, borderRadius: BorderRadius.circular(12)),
            child: Text(fillTemplate(_body, _values)),
          ),
          const SizedBox(height: 16),
          for (final e in _fields.entries)
            AppTextField(
              label: int.tryParse(e.key) == null ? sentenceCase(e.key) : 'Value ${e.key}',
              controller: e.value,
              validator: (text) => text.isEmpty ? 'Fill this in.' : null,
              onChanged: (_) => setState(() {}),
            ),
          SubmitButton(label: 'Send template', onPressed: _send),
        ],
      ),
    ),
  );
}
