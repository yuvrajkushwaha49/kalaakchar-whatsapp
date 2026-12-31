import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../widgets/common.dart';

/// Asks for a number and closes with the conversation id.
class NewChatForm extends StatefulWidget {
  const NewChatForm({super.key});

  @override
  State<NewChatForm> createState() => _NewChatFormState();
}

class _NewChatFormState extends State<NewChatForm> {
  final _form = GlobalKey<FormState>();
  final _phone = TextEditingController();
  final _name = TextEditingController();

  @override
  void dispose() {
    _phone.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    await runAction(context, () async {
      final res = await context.api.post('/whatsapp/conversations/initiate', {
        'phone': normalizePhone(_phone.text),
        if (_name.text.trim().isNotEmpty) 'name': _name.text.trim(),
      });
      if (mounted) Navigator.pop(context, res.obj('data').integer('id'));
    });
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppTextField(
          label: 'WhatsApp number',
          help: 'Add the country code for numbers outside India.',
          controller: _phone,
          keyboardType: TextInputType.phone,
          validator: (text) => normalizePhone(text) == null ? 'Enter a valid phone number.' : null,
        ),
        AppTextField(label: 'Name (optional)', controller: _name, capitalization: TextCapitalization.words),
        SubmitButton(label: 'Open chat', onPressed: _submit),
      ],
    ),
  );
}
