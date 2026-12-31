import 'package:flutter/material.dart';

import '../../core/format.dart';
import '../../core/json.dart';
import '../../core/theme.dart';
import '../../widgets/common.dart';

/// Closes with the chosen person's id, or 0 for no owner.
class TeamPicker extends StatefulWidget {
  const TeamPicker({super.key, required this.selected});

  final int selected;

  @override
  State<TeamPicker> createState() => _TeamPickerState();
}

class _TeamPickerState extends State<TeamPicker> with DataLoader<TeamPicker, List<Json>> {
  @override
  Future<List<Json>> load() async =>
      (await context.api.get('/users')).list('data').where((u) => u.str('status') != 'suspended').toList();

  @override
  Widget build(BuildContext context) => whenLoaded(
    (people) => RadioGroup<int>(
      groupValue: widget.selected,
      onChanged: (id) => Navigator.pop(context, id),
      child: Column(
        children: [
          const RadioListTile(value: 0, title: Text('No owner')),
          for (final p in people)
            RadioListTile(
              value: p.integer('id'),
              title: Text(p.str('name')),
              subtitle: Text(sentenceCase(p.str('role'))),
            ),
        ],
      ),
    ),
  );
}

/// Notes about a chat. Only the team sees them.
class ChatNotes extends StatefulWidget {
  const ChatNotes({super.key, required this.id});

  final int id;

  @override
  State<ChatNotes> createState() => _ChatNotesState();
}

class _ChatNotesState extends State<ChatNotes> with DataLoader<ChatNotes, List<Json>> {
  final _note = TextEditingController();

  String get _path => '/whatsapp/conversations/${widget.id}/notes';

  @override
  Future<List<Json>> load() async => (await context.api.get(_path)).list('data');

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _add() async {
    final note = _note.text.trim();
    if (note.isEmpty) return;
    if (await runAction(context, () => context.api.post(_path, {'note': note})) && mounted) {
      _note.clear();
      await reload(quiet: true);
    }
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      AppTextField(
        label: 'Add a note',
        help: 'Only your team can see notes.',
        controller: _note,
        maxLines: 3,
        capitalization: TextCapitalization.sentences,
      ),
      SubmitButton(label: 'Save note', onPressed: _add),
      const SizedBox(height: 16),
      whenLoaded(
        (notes) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final n in notes) ...[
              const Divider(),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(n.str('note')),
                    const SizedBox(height: 4),
                    Text(
                      '${n.str('user_name', 'Team')}, ${formatDateTime(n.date('created_at'))}',
                      style: const TextStyle(fontSize: 13, color: AppColors.muted),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      ),
    ],
  );
}
