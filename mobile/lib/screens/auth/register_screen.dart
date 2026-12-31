import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/json.dart';
import '../../core/password_policy.dart';
import '../../core/session.dart';
import '../../widgets/common.dart';
import 'auth_parts.dart';

class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _business = TextEditingController();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _otp = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();

  bool _codeSent = false;
  String _emailToken = '';
  String _error = '';
  String _notice = '';

  bool get _verified => _emailToken.isNotEmpty;

  @override
  void dispose() {
    for (final c in [_business, _name, _phone, _email, _otp, _password, _confirm]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _attempt(Future<void> Function() action) async {
    setState(() => _error = _notice = '');
    try {
      await action();
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  Future<void> _sendCode() => _attempt(() async {
    final email = _email.text.trim();
    final problem = validateEmail(email);
    if (problem != null) {
      setState(() => _error = problem);
      return;
    }
    await context.api.post('/auth/send-register-otp', {'email': email, 'name': _name.text.trim()});
    if (!mounted) return;
    setState(() {
      _codeSent = true;
      _notice = 'We sent a code to $email.';
    });
  });

  Future<void> _verifyCode() => _attempt(() async {
    if (_otp.text.trim().isEmpty) {
      setState(() => _error = 'Enter the code from the email.');
      return;
    }
    final res = await context.api.post('/auth/verify-register-otp', {
      'email': _email.text.trim(),
      'otp': _otp.text.trim(),
    });
    if (!mounted) return;
    setState(() {
      _emailToken = res.obj('data').str('verificationToken');
      _notice = 'Email verified.';
    });
  });

  Future<void> _submit() => _attempt(() async {
    if (!_form.currentState!.validate()) return;
    if (!_verified) {
      setState(() => _error = 'Verify your email address before you create the account.');
      return;
    }
    await context.read<Session>().register({
      'businessName': _business.text.trim(),
      'name': _name.text.trim(),
      'phone': _phone.text.trim(),
      'email': _email.text.trim(),
      'emailVerificationToken': _emailToken,
      'password': _password.text,
      'timezone': 'Asia/Kolkata',
    });
  });

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: AuthPage(
      title: 'Create an account',
      error: _error,
      notice: _notice,
      children: [
        AppTextField(
          label: 'Business name',
          controller: _business,
          capitalization: TextCapitalization.words,
          validator: (t) => t.length < 2 ? 'Enter your business name.' : null,
        ),
        AppTextField(
          label: 'Your name',
          controller: _name,
          capitalization: TextCapitalization.words,
          autofillHints: const [AutofillHints.name],
          validator: (t) => t.length < 2 ? 'Enter your name.' : null,
        ),
        AppTextField(
          label: 'Phone number',
          controller: _phone,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumber],
          validator: (t) => t.length < 7 || t.length > 25 ? 'Enter a valid phone number.' : null,
        ),
        AppTextField(
          label: 'Email',
          controller: _email,
          enabled: !_verified,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
          validator: validateEmail,
          onChanged: (_) {
            if (_codeSent) setState(() => _codeSent = false);
          },
        ),
        if (!_verified) ...[
          if (_codeSent) ...[
            AppTextField(
              label: 'Code from the email',
              controller: _otp,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
            ),
            SubmitButton(label: 'Verify email', onPressed: _verifyCode),
            const SizedBox(height: 8),
          ],
          SubmitButton(label: _codeSent ? 'Send a new code' : 'Send code', outlined: true, onPressed: _sendCode),
          const SizedBox(height: 16),
        ],
        PasswordField(
          label: 'Password',
          controller: _password,
          isNew: true,
          validator: (text) {
            final problem = passwordError(text, name: _name.text, email: _email.text);
            return problem.isEmpty ? null : problem;
          },
        ),
        PasswordField(
          label: 'Confirm password',
          controller: _confirm,
          isNew: true,
          validator: (text) => text == _password.text ? null : 'Passwords do not match.',
        ),
        SubmitButton(label: 'Create account', onPressed: _submit),
        const SizedBox(height: 8),
        TextButton(onPressed: () => Navigator.pop(context), child: const Text('Have an account? Sign in')),
      ],
    ),
  );
}
