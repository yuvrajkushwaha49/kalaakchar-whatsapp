import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/theme.dart';
import '../../widgets/common.dart';

/// Page frame shared by the sign-in, sign-up and reset screens.
class AuthPage extends StatelessWidget {
  const AuthPage({super.key, required this.title, required this.children, this.error = '', this.notice = ''});

  final String title;
  final String error;
  final String notice;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => AnnotatedRegion(
    value: SystemUiOverlayStyle.light,
    child: Scaffold(
      backgroundColor: AppColors.brandDark,
      body: SafeArea(
        bottom: false,
        child: CustomScrollView(
          slivers: [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(24, 36, 24, 32),
                child: Column(
                  children: [
                    // The logo has dark letters, so it needs a light background.
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16)),
                      child: Image.asset('assets/logo.webp', height: 32, semanticLabel: 'Pragati AI'),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'Chats, leads and campaigns in one place',
                      textAlign: TextAlign.center,
                      style: TextStyle(fontSize: 15, color: AppColors.onDark),
                    ),
                  ],
                ),
              ),
            ),
            SliverFillRemaining(
              hasScrollBody: false,
              child: Container(
                padding: EdgeInsets.fromLTRB(24, 28, 24, 24 + MediaQuery.paddingOf(context).bottom),
                alignment: Alignment.topCenter,
                decoration: const BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
                ),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(maxWidth: 420),
                  child: AutofillGroup(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          title,
                          style: Theme.of(context).textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 20),
                        if (notice.isNotEmpty) _Banner(notice, AppColors.brand),
                        if (error.isNotEmpty) _Banner(error, AppColors.danger),
                        ...children,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

class _Banner extends StatelessWidget {
  const _Banner(this.text, this.color);

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Container(
      margin: const EdgeInsets.only(bottom: 16),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: color.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(10)),
      child: Text(text, style: TextStyle(color: color)),
    ),
  );
}

class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    required this.label,
    required this.controller,
    this.validator,
    this.isNew = false,
    this.onSubmitted,
  });

  final String label;
  final TextEditingController controller;
  final String? Function(String)? validator;
  final bool isNew;
  final VoidCallback? onSubmitted;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _visible = false;

  @override
  Widget build(BuildContext context) => LabeledField(
    label: widget.label,
    group: true,
    child: Semantics(
      label: widget.label,
      child: TextFormField(
        controller: widget.controller,
        obscureText: !_visible,
        autocorrect: false,
        enableSuggestions: false,
        autofillHints: [widget.isNew ? AutofillHints.newPassword : AutofillHints.password],
        validator: (value) => widget.validator?.call(value ?? ''),
        onFieldSubmitted: (_) => widget.onSubmitted?.call(),
        decoration: InputDecoration(
          errorMaxLines: 2,
          suffixIcon: IconButton(
            tooltip: _visible ? 'Hide password' : 'Show password',
            icon: Icon(_visible ? Icons.visibility_off_outlined : Icons.visibility_outlined),
            onPressed: () => setState(() => _visible = !_visible),
          ),
        ),
      ),
    ),
  );
}

String? validateEmail(String text) =>
    RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(text) ? null : 'Enter a valid email address.';

String? Function(String) requiredText(String message) =>
    (text) => text.isEmpty ? message : null;
