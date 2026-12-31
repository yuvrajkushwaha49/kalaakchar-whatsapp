import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../widgets/common.dart';
import '../auth/auth_parts.dart';

/// Adds a contact, or edits [contact]. Closes with `true` once saved.
class ContactForm extends StatefulWidget {
  const ContactForm({super.key, this.contact});

  final Json? contact;

  @override
  State<ContactForm> createState() => _ContactFormState();
}

class _ContactFormState extends State<ContactForm> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.contact?.str('name'));
  late final _phone = TextEditingController(text: widget.contact?.str('phone'));
  late final _email = TextEditingController(text: widget.contact?.str('email'));
  late final _savedTags = widget.contact?.list('tags').map((t) => t.str('name')).join(', ') ?? '';
  late final _tags = TextEditingController(text: _savedTags);
  final _consent = TextEditingController();

  @override
  void dispose() {
    for (final c in [_name, _phone, _email, _tags, _consent]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final contact = widget.contact;
    final body = {
      'name': _name.text.trim(),
      'email': _email.text.trim(),
      // The backend clears a contact's tags when they are left out, but keeps them for null.
      'tags': contact != null && _tags.text == _savedTags
          ? null
          : [
              for (final t in _tags.text.split(','))
                if (t.trim().isNotEmpty) t.trim(),
            ],
    };
    final ok = await runAction(
      context,
      () => contact == null
          ? context.api.post('/contacts', {
              ...body,
              'phone': normalizePhone(_phone.text),
              if (_consent.text.trim().isNotEmpty) 'consentProof': _consent.text.trim(),
            })
          : context.api.put('/contacts/${contact.integer('id')}', body),
      done: contact == null ? 'Contact added.' : 'Contact saved.',
    );
    if (ok && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final isNew = widget.contact == null;
    return Form(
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
          if (isNew)
            AppTextField(
              label: 'WhatsApp number',
              help: 'Add the country code for numbers outside India.',
              controller: _phone,
              keyboardType: TextInputType.phone,
              validator: (text) => normalizePhone(text) == null ? 'Enter a valid phone number.' : null,
            ),
          AppTextField(
            label: 'Email (optional)',
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            validator: (text) => text.isEmpty ? null : validateEmail(text),
          ),
          AppTextField(label: 'Tags (optional)', help: 'Separate tags with commas.', controller: _tags),
          if (isNew)
            AppTextField(
              label: 'How did they agree to get messages? (optional)',
              help: 'New contacts are subscribed to campaigns. Only add people who agreed.',
              controller: _consent,
              capitalization: TextCapitalization.sentences,
            ),
          SubmitButton(label: isNew ? 'Add contact' : 'Save contact', onPressed: _save),
        ],
      ),
    );
  }
}
