import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../widgets/common.dart';
import '../auth/auth_parts.dart';

/// Names from the lead settings, plus the current value if it was since removed.
Map<String, String> leadOptions(Json config, String key, [String current = '']) => {
  for (final item in config.list(key)) item.str('name'): item.str('name'),
  if (current.isNotEmpty) current: current,
};

/// Adds a lead, or edits [lead]. Closes with `true` once saved.
class LeadForm extends StatefulWidget {
  const LeadForm({super.key, required this.config, this.lead});

  final Json config;
  final Json? lead;

  @override
  State<LeadForm> createState() => _LeadFormState();
}

class _LeadFormState extends State<LeadForm> {
  static const _optional = {
    'email': 'Email (optional)',
    'company': 'Company (optional)',
    'state': 'State (optional)',
    'district': 'District (optional)',
  };

  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.lead?.str('name'));
  late final _phone = TextEditingController(text: widget.lead?.str('phone'));
  late final _fields = {for (final key in _optional.keys) key: TextEditingController(text: widget.lead?.str(key))};
  final _notes = TextEditingController();
  late final _statuses = leadOptions(widget.config, 'statuses', widget.lead?.str('status') ?? '');
  late final _sources = leadOptions(widget.config, 'sources', widget.lead?.str('source') ?? '');
  late String? _status = widget.lead?.str('status') ?? _statuses.keys.firstOrNull;
  late String? _source = widget.lead?.str('source');

  @override
  void dispose() {
    for (final c in [_name, _phone, _notes, ..._fields.values]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final lead = widget.lead;
    // Leave a number the user didn't touch exactly as it was saved.
    final phone = _phone.text.trim() == lead?.str('phone') ? _phone.text.trim() : normalizePhone(_phone.text);
    final body = {
      'name': _name.text.trim(),
      'phone': phone,
      'status': ?_status,
      'source': ?_source,
      for (final e in _fields.entries) e.key: e.value.text.trim(),
    };
    final ok = await runAction(
      context,
      () => lead == null
          ? context.api.post('/leads', {...body, 'notes': _notes.text.trim()})
          : context.api.put('/leads/${lead.integer('id')}', body),
      done: lead == null ? 'Lead added.' : 'Lead saved.',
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
          label: 'Name',
          controller: _name,
          capitalization: TextCapitalization.words,
          validator: requiredText('Enter a name.'),
        ),
        AppTextField(
          label: 'Phone number',
          controller: _phone,
          keyboardType: TextInputType.phone,
          validator: (text) => text.isNotEmpty && (text == widget.lead?.str('phone') || normalizePhone(text) != null)
              ? null
              : 'Enter a valid phone number.',
        ),
        AppDropdown(
          label: 'Status',
          value: _status,
          options: _statuses,
          onChanged: (value) => setState(() => _status = value),
        ),
        AppDropdown(
          label: 'Source',
          value: _source,
          options: _sources,
          onChanged: (value) => setState(() => _source = value),
        ),
        for (final e in _optional.entries)
          AppTextField(
            label: e.value,
            controller: _fields[e.key]!,
            keyboardType: e.key == 'email' ? TextInputType.emailAddress : null,
            capitalization: e.key == 'email' ? TextCapitalization.none : TextCapitalization.words,
            validator: e.key == 'email' ? (text) => text.isEmpty ? null : validateEmail(text) : null,
          ),
        if (widget.lead == null)
          AppTextField(
            label: 'Notes (optional)',
            controller: _notes,
            maxLines: 3,
            capitalization: TextCapitalization.sentences,
          ),
        SubmitButton(label: widget.lead == null ? 'Add lead' : 'Save lead', onPressed: _save),
      ],
    ),
  );
}
