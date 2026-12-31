import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/session.dart';
import '../../widgets/common.dart';
import 'auth_parts.dart';
import 'forgot_password_screen.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  late String _notice = context.read<Session>().notice;
  String _error = '';

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _error = _notice = '');
    if (!_form.currentState!.validate()) return;
    try {
      await context.read<Session>().login(_email.text.trim(), _password.text);
    } catch (e) {
      if (mounted) setState(() => _error = errorText(e));
    }
  }

  Future<void> _forgot() async {
    final done = await context.open<bool>(ForgotPasswordScreen(email: _email.text.trim()));
    if (done == true && mounted) {
      setState(() {
        _error = '';
        _notice = 'Your password has been changed. Sign in with the new one.';
        _password.clear();
      });
    }
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: AuthPage(
      title: 'Sign in',
      error: _error,
      notice: _notice,
      children: [
        AppTextField(
          label: 'Email',
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          autofillHints: const [AutofillHints.email],
          validator: validateEmail,
        ),
        PasswordField(label: 'Password', controller: _password, validator: requiredText('Enter your password.')),
        SubmitButton(label: 'Sign in', onPressed: _submit),
        const SizedBox(height: 8),
        TextButton(onPressed: _forgot, child: const Text('Forgot password?')),
        TextButton(
          onPressed: () => context.open<void>(const RegisterScreen()),
          child: const Text('New here? Create an account'),
        ),
      ],
    ),
  );
}
