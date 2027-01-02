import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/session.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';
import '../inbox/chat_screen.dart';
import 'contact_form.dart';

class ContactDetailScreen extends StatefulWidget {
  const ContactDetailScreen({super.key, required this.id, this.fromChat = false});

  final int id;

  /// Opened from the contact's chat, so there is no need to link back to it.
  final bool fromChat;

  @override
  State<ContactDetailScreen> createState() => _ContactDetailScreenState();
}

class _ContactDetailScreenState extends State<ContactDetailScreen> with DataLoader<ContactDetailScreen, Json> {
  @override
  Future<Json> load() async => (await context.api.get('/contacts/${widget.id}')).obj('data');

  Future<void> _chat(Json contact) async {
    var id = data!.integer('conversationId');
    if (id == 0) {
      final ok = await runAction(context, () async {
        // The phone is needed too: without it the backend saves the chat with no number.
        final res = await context.api.post('/whatsapp/conversations/initiate', {
          'contactId': widget.id,
          'phone': contact.str('phone'),
        });
        id = res.obj('data').integer('id');
      });
      if (!ok) return;
    }
    if (!mounted) return;
    await context.open<void>(ChatScreen(id: id));
    if (mounted) reload(quiet: true);
  }

  Future<void> _setConsent(bool subscribe) async {
    if (!subscribe) {
      final sure = await confirm(
        context,
        title: 'Unsubscribe this contact?',
        text: 'They won\'t get campaign messages any more.',
        action: 'Unsubscribe',
      );
      if (!sure || !mounted) return;
    }
    final ok = await runAction(
      context,
      () => context.api.patch('/contacts/${widget.id}/consent', {
        'optedIn': subscribe,
        'reason': 'Changed in the mobile app',
      }),
      done: subscribe ? 'Contact subscribed.' : 'Contact unsubscribed.',
    );
    if (ok && mounted) reload(quiet: true);
  }

  Future<void> _delete() async {
    final sure = await confirm(
      context,
      title: 'Delete this contact?',
      text: 'The contact is removed for your whole team. This can\'t be undone.',
      action: 'Delete contact',
      danger: true,
    );
    if (!sure || !mounted) return;
    final ok = await runAction(context, () => context.api.delete('/contacts/${widget.id}'), done: 'Contact deleted.');
    if (ok && mounted) Navigator.pop(context);
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<Session>();
    final contact = data?.obj('contact');
    return Scaffold(
      appBar: AppBar(
        title: const Text('Contact'),
        actions: [
          if (contact != null && session.canManage) ...[
            IconButton(
              tooltip: 'Edit contact',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () async {
                final saved = await showFormSheet<bool>(context, 'Edit contact', (_) => ContactForm(contact: contact));
                if (saved == true && mounted) reload(quiet: true);
              },
            ),
            if (session.isAdmin)
              IconButton(tooltip: 'Delete contact', icon: const Icon(Icons.delete_outline), onPressed: _delete),
          ],
        ],
      ),
      body: whenLoaded((d) {
        final c = d.obj('contact');
        final subscribed = c.flag('is_opted_in');
        final history = d.list('campaignHistory');
        return RefreshIndicator(
          onRefresh: reload,
          child: HeroPage(
            hero: ProfileHero(
              name: c.str('name', c.str('phone')),
              lines: [if (c.str('name').isNotEmpty) c.str('phone'), if (!subscribed) 'Unsubscribed'],
            ),
            children: [
              if (!widget.fromChat && session.hasModule('inbox')) ...[
                SubmitButton(label: 'Open chat', onPressed: () => _chat(c)),
                const SizedBox(height: 20),
              ],
              Section(
                title: 'Details',
                child: Column(
                  children: [
                    DetailRow('Phone', c.str('phone')),
                    DetailRow('Email', c.str('email', 'Not set')),
                    DetailRow('Tags', c.list('tags').map((t) => t.str('name')).join(', ').ifEmpty('None')),
                    DetailRow('Added', formatDate(c.date('created_at'))),
                  ],
                ),
              ),
              Card(
                child: SwitchListTile(
                  title: const Text('Gets campaign messages'),
                  value: subscribed,
                  onChanged: session.canManage ? _setConsent : null,
                ),
              ),
              const SizedBox(height: 20),
              Section(
                title: 'Campaigns',
                padded: false,
                child: RowList(
                  empty: 'This contact hasn\'t been in a campaign.',
                  children: [
                    for (final h in history)
                      ListTile(
                        title: Text(h.str('campaign_name', 'Campaign')),
                        subtitle: Text(
                          [
                            if (h.date('sent_at') != null) formatDateTime(h.date('sent_at')),
                            if (h.str('status') == 'failed') h.str('error_message'),
                          ].join('\n'),
                          style: const TextStyle(color: AppColors.muted),
                        ),
                        trailing: StatusLabel.of(h.str('status')),
                      ),
                  ],
                ),
              ),
            ],
          ),
        );
      }),
    );
  }
}

extension on String {
  String ifEmpty(String other) => isEmpty ? other : this;
}
