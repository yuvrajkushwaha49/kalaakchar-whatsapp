import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/format.dart';
import '../core/json.dart';
import '../core/password_policy.dart';
import '../core/session.dart';
import '../widgets/common.dart';
import 'auth/auth_parts.dart';

const _roles = {'admin': 'Admin', 'marketer': 'Marketer', 'agent': 'Agent'};

class TeamScreen extends StatefulWidget {
  const TeamScreen({super.key});

  @override
  State<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends State<TeamScreen> with DataLoader<TeamScreen, List<Json>> {
  @override
  Future<List<Json>> load() async => (await context.api.get('/users')).list('data');

  Future<void> _changeRole(Json person) async {
    final role = await showFormSheet<String>(
      context,
      'Role for ${person.str('name')}',
      (context) => RadioGroup<String>(
        groupValue: person.str('role'),
        onChanged: (value) => Navigator.pop(context, value),
        child: Column(
          children: [for (final e in _roles.entries) RadioListTile(value: e.key, title: Text(e.value))],
        ),
      ),
    );
    if (role == null || role == person.str('role') || !mounted) return;
    final ok = await runAction(
      context,
      () => context.api.patch('/users/${person.integer('id')}/role', {'role': role}),
      done: 'Role changed.',
    );
    if (ok && mounted) reload(quiet: true);
  }

  Future<void> _remove(Json person) async {
    final sure = await confirm(
      context,
      title: 'Remove ${person.str('name')}?',
      text: 'Their account is deleted and they can\'t sign in any more.',
      action: 'Remove',
      danger: true,
    );
    if (!sure || !mounted) return;
    final ok = await runAction(
      context,
      () => context.api.delete('/users/${person.integer('id')}'),
      done: 'Team member removed.',
    );
    if (ok && mounted) reload(quiet: true);
  }

  @override
  Widget build(BuildContext context) {
    final isOwner = context.watch<Session>().hasRole(['owner']);
    return Scaffold(
      appBar: AppBar(title: const Text('Team')),
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'new-member',
        icon: const Icon(Icons.person_add_outlined),
        label: const Text('Add member'),
        onPressed: () async {
          final added = await showFormSheet<bool>(context, 'Add a team member', (_) => const _MemberForm());
          if (added == true && mounted) reload();
        },
      ),
      body: whenLoaded(
        (people) => RefreshList(
          cards: true,
          onRefresh: reload,
          itemCount: people.length,
          empty: const EmptyView(icon: Icons.group_outlined, text: 'No team members yet.'),
          itemBuilder: (context, i) {
            final p = people[i];
            return ListTile(
              leading: InitialAvatar(p.str('name')),
              title: Text(p.str('name'), style: const TextStyle(fontWeight: FontWeight.w600)),
              subtitle: Text('${p.str('email')}\n${sentenceCase(p.str('role'))}'),
              isThreeLine: true,
              // Only the owner may change people, and nobody may change the owner.
              trailing: isOwner && p.str('role') != 'owner'
                  ? PopupMenuButton<VoidCallback>(
                      tooltip: 'Options for ${p.str('name')}',
                      onSelected: (run) => run(),
                      itemBuilder: (_) => [
                        PopupMenuItem(value: () => _changeRole(p), child: const Text('Change role')),
                        PopupMenuItem(value: () => _remove(p), child: const Text('Remove')),
                      ],
                    )
                  : null,
            );
          },
        ),
      ),
    );
  }
}

class _MemberForm extends StatefulWidget {
  const _MemberForm();

  @override
  State<_MemberForm> createState() => _MemberFormState();
}

class _MemberFormState extends State<_MemberForm> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  String _role = 'agent';

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_form.currentState!.validate()) return;
    final ok = await runAction(
      context,
      // The password is always sent: without one the backend uses the same default for everyone.
      () => context.api.post('/users/invite', {
        'name': _name.text.trim(),
        'email': _email.text.trim(),
        'role': _role,
        'password': _password.text,
      }),
      done: 'Team member added.',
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
          label: 'Email',
          controller: _email,
          keyboardType: TextInputType.emailAddress,
          validator: validateEmail,
        ),
        AppDropdown<String>(
          label: 'Role',
          value: _role,
          options: _roles,
          onChanged: (value) => setState(() => _role = value!),
        ),
        PasswordField(
          label: 'First password',
          controller: _password,
          isNew: true,
          validator: (text) {
            final problem = passwordError(text, name: _name.text, email: _email.text);
            return problem.isEmpty ? null : problem;
          },
        ),
        const Padding(
          padding: EdgeInsets.only(bottom: 16),
          child: Text('No email is sent. Give them this password yourself.'),
        ),
        SubmitButton(label: 'Add member', onPressed: _save),
      ],
    ),
  );
}
