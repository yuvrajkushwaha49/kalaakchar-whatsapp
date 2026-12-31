import 'package:flutter/material.dart';

import '../../core/json.dart';
import '../../core/password_policy.dart';
import '../../widgets/common.dart';
import 'auth_parts.dart';

enum _Step { email, code, password }

/// Resets a password by email code. Closes with `true` when it is done.
class ForgotPasswordScreen extends StatefulWidget {
  const ForgotPasswordScreen({super.key, this.email = ''});

  final String email;

  @override
  State<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends State<ForgotPasswordScreen> {
  final _form = GlobalKey<FormState>();
  late final _email = TextEditingController(text: widget.email);
  final _otp = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();

  _Step _step = _Step.email;
  String _resetToken = '';
  String _error = '';
  String _notice = '';

  @override
  void dispose() {
    for (final c in [_email, _otp, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = _notice = '');
    if (!_form.currentState!.validate()) return;
    final api = context.api;
    final email = _email.text.trim();
    try {
      switch (_step) {
        case _Step.email:
          await api.post('/auth/forgot-password', {'email': email});
          _notice = 'We sent a code to $email.';
          _step = _Step.code;
        case _Step.code:
          final res = await api.post('/auth/verify-otp', {'email': email, 'otp': _otp.text.trim()});
          _resetToken = res.obj('data').str('resetToken');
          _step = _Step.password;
        case _Step.password:
          await api.post('/auth/reset-password', {
            'email': email,
            'resetToken': _resetToken,
            'newPassword': _password.text,
          });
          if (mounted) Navigator.pop(context, true);
          return;
      }
      if (mounted) setState(() {});
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: AuthPage(
      title: 'Reset your password',
      error: _error,
      notice: _notice,
      children: [
        ...switch (_step) {
          _Step.email => [
            AppTextField(
              label: 'Email',
              controller: _email,
              keyboardType: TextInputType.emailAddress,
              validator: validateEmail,
            ),
          ],
          _Step.code => [
            AppTextField(
              label: 'Code from the email',
              controller: _otp,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              validator: requiredText('Enter the code from the email.'),
            ),
          ],
          _Step.password => [
            PasswordField(
              label: 'New password',
              controller: _password,
              isNew: true,
              validator: (text) {
                final problem = passwordError(text, email: _email.text);
                return problem.isEmpty ? null : problem;
              },
            ),
            PasswordField(
              label: 'Confirm new password',
              controller: _confirm,
              isNew: true,
              validator: (text) => text == _password.text ? null : 'Passwords do not match.',
            ),
          ],
        },
        SubmitButton(
          label: switch (_step) {
            _Step.email => 'Send code',
            _Step.code => 'Verify code',
            _Step.password => 'Change password',
          },
          onPressed: _submit,
        ),
        const SizedBox(height: 8),
        if (_step == _Step.code)
          TextButton(
            onPressed: () => setState(() => _step = _Step.email),
            child: const Text('Use a different email or send a new code'),
          ),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Back to sign in')),
      ],
    ),
  );
}
