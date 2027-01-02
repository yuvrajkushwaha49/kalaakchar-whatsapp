import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../core/api.dart';
import '../core/format.dart';
import '../core/realtime.dart';
import '../core/theme.dart';

extension AppContext on BuildContext {
  Api get api => read<Api>();

  Future<T?> open<T>(Widget screen) => Navigator.of(this).push<T>(MaterialPageRoute(builder: (_) => screen));
}

void showMessage(BuildContext context, String text) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text)));
}

String errorText(Object error) => error is ApiException ? error.message : 'Something went wrong. Try again.';

/// Loads data for a screen, keeps it fresh from live events, and ignores replies that arrive out of order.
mixin DataLoader<W extends StatefulWidget, T> on State<W> {
  T? data;
  String? loadError;
  bool refreshing = false;
  int _run = 0;
  Timer? _debounce;
  StreamSubscription<RealtimeEvent>? _live;

  Future<T> load();

  /// Which live events should reload this screen.
  bool reloadsOn(RealtimeEvent event) => false;

  @override
  void initState() {
    super.initState();
    _live = context.read<Realtime>().events.where(reloadsOn).listen((_) {
      _debounce?.cancel();
      _debounce = Timer(const Duration(milliseconds: 500), () => reload(quiet: true));
    });
    reload();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _live?.cancel();
    super.dispose();
  }

  Future<void> reload({bool quiet = false}) async {
    final run = ++_run;
    setState(() {
      refreshing = !quiet;
      loadError = null;
    });
    try {
      final result = await load();
      if (!mounted || run != _run) return;
      setState(() {
        data = result;
        refreshing = false;
      });
    } catch (e) {
      if (!mounted || run != _run) return;
      setState(() {
        refreshing = false;
        loadError = errorText(e);
      });
      if (data != null && !quiet) showMessage(context, errorText(e));
    }
  }

  /// Shows a spinner, an error with a retry button, or [builder].
  Widget whenLoaded(Widget Function(T data) builder) {
    final value = data;
    if (value != null) return builder(value);
    if (loadError != null) {
      return EmptyView(icon: Icons.cloud_off_outlined, text: loadError!, actionLabel: 'Try again', onAction: reload);
    }
    return const Center(child: CircularProgressIndicator());
  }
}

/// Runs a server action and shows what went wrong. Returns whether it worked.
Future<bool> runAction(BuildContext context, Future<void> Function() action, {String? done}) async {
  try {
    await action();
    if (context.mounted && done != null) showMessage(context, done);
    return true;
  } catch (e) {
    if (context.mounted) showMessage(context, errorText(e));
    return false;
  }
}

Future<bool> confirm(
  BuildContext context, {
  required String title,
  required String text,
  required String action,
  bool danger = false,
}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(text),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Go back')),
          FilledButton(
            style: danger ? FilledButton.styleFrom(backgroundColor: AppColors.danger) : null,
            onPressed: () => Navigator.pop(context, true),
            child: Text(action),
          ),
        ],
      ),
    ) ??
    false;

/// A form in a bottom sheet that stays above the keyboard.
Future<T?> showFormSheet<T>(BuildContext context, String title, WidgetBuilder builder) => showModalBottomSheet<T>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (context) => SingleChildScrollView(
    padding: EdgeInsets.fromLTRB(20, 0, 20, 20 + MediaQuery.viewInsetsOf(context).bottom),
    child: Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(title, style: Theme.of(context).textTheme.titleLarge),
        const SizedBox(height: 16),
        builder(context),
      ],
    ),
  ),
);

class EmptyView extends StatelessWidget {
  const EmptyView({super.key, required this.icon, required this.text, this.actionLabel, this.onAction});

  final IconData icon;
  final String text;
  final String? actionLabel;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Center(
    child: SingleChildScrollView(
      padding: const EdgeInsets.all(32),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          CircleAvatar(
            radius: 36,
            backgroundColor: AppColors.brandTint,
            child: Icon(icon, size: 32, color: AppColors.brand),
          ),
          const SizedBox(height: 16),
          Text(
            text,
            textAlign: TextAlign.center,
            style: const TextStyle(color: AppColors.muted, height: 1.4),
          ),
          if (actionLabel != null) ...[
            const SizedBox(height: 16),
            OutlinedButton(onPressed: onAction, child: Text(actionLabel!)),
          ],
        ],
      ),
    ),
  );
}

class LabeledField extends StatelessWidget {
  const LabeledField({super.key, required this.label, required this.child, this.help, this.group = false});

  final String label;
  final String? help;
  final Widget child;

  /// Set when [child] holds several controls, so screen readers can reach each one.
  final bool group;

  @override
  Widget build(BuildContext context) {
    final field = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(label, style: const TextStyle(fontWeight: FontWeight.w500)),
        const SizedBox(height: 6),
        child,
        if (help != null) ...[
          const SizedBox(height: 4),
          Text(help!, style: const TextStyle(fontSize: 13, color: AppColors.muted)),
        ],
      ],
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: 16),
      child: group ? field : MergeSemantics(child: field),
    );
  }
}

/// A label above a text box.
class AppTextField extends StatelessWidget {
  const AppTextField({
    super.key,
    required this.label,
    required this.controller,
    this.help,
    this.keyboardType,
    this.validator,
    this.maxLines = 1,
    this.enabled = true,
    this.autofillHints,
    this.capitalization = TextCapitalization.none,
    this.onChanged,
  });

  final String label;
  final String? help;
  final TextEditingController controller;
  final TextInputType? keyboardType;
  final String? Function(String text)? validator;
  final int maxLines;
  final bool enabled;
  final Iterable<String>? autofillHints;
  final TextCapitalization capitalization;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) => LabeledField(
    label: label,
    help: help,
    child: TextFormField(
      controller: controller,
      keyboardType: keyboardType,
      maxLines: maxLines,
      enabled: enabled,
      autofillHints: autofillHints,
      textCapitalization: capitalization,
      textInputAction: maxLines == 1 ? TextInputAction.next : null,
      validator: validator == null ? null : (value) => validator!((value ?? '').trim()),
      onChanged: onChanged,
    ),
  );
}

class AppDropdown<T> extends StatelessWidget {
  const AppDropdown({
    super.key,
    required this.label,
    required this.value,
    required this.options,
    required this.onChanged,
  });

  final String label;
  final T? value;
  final Map<T, String> options;
  final ValueChanged<T?> onChanged;

  @override
  Widget build(BuildContext context) => LabeledField(
    label: label,
    child: DropdownButtonFormField<T>(
      initialValue: options.containsKey(value) ? value : null,
      isExpanded: true,
      items: [
        for (final e in options.entries)
          DropdownMenuItem(
            value: e.key,
            child: Text(e.value, overflow: TextOverflow.ellipsis),
          ),
      ],
      onChanged: onChanged,
    ),
  );
}

/// A button that runs [onPressed] once at a time and shows progress meanwhile.
class SubmitButton extends StatefulWidget {
  const SubmitButton({super.key, required this.label, required this.onPressed, this.outlined = false});

  final String label;
  final Future<void> Function()? onPressed;
  final bool outlined;

  @override
  State<SubmitButton> createState() => _SubmitButtonState();
}

class _SubmitButtonState extends State<SubmitButton> {
  bool _busy = false;

  Future<void> _run() async {
    setState(() => _busy = true);
    try {
      await widget.onPressed!();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final onPressed = _busy || widget.onPressed == null ? null : _run;
    final child = _busy
        ? SizedBox.square(
            dimension: 20,
            child: CircularProgressIndicator(strokeWidth: 2, semanticsLabel: '${widget.label}, in progress'),
          )
        : Text(widget.label);
    return widget.outlined
        ? OutlinedButton(onPressed: onPressed, child: child)
        : FilledButton(onPressed: onPressed, child: child);
  }
}

/// A search box that waits for a pause in typing.
class SearchField extends StatefulWidget {
  const SearchField({super.key, required this.label, required this.onSearch});

  final String label;
  final ValueChanged<String> onSearch;

  @override
  State<SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<SearchField> {
  final _text = TextEditingController();
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _text.dispose();
    super.dispose();
  }

  void _changed(String value) {
    _timer?.cancel();
    _timer = Timer(const Duration(milliseconds: 400), () => widget.onSearch(value.trim()));
    setState(() {});
  }

  @override
  Widget build(BuildContext context) => TextField(
    controller: _text,
    onChanged: _changed,
    textInputAction: TextInputAction.search,
    decoration: InputDecoration(
      isDense: true,
      hintText: widget.label,
      prefixIcon: const Icon(Icons.search),
      suffixIcon: _text.text.isEmpty
          ? null
          : IconButton(
              tooltip: 'Clear search',
              icon: const Icon(Icons.close),
              onPressed: () {
                _text.clear();
                _changed('');
              },
            ),
    ),
  );
}

/// Search and filters above a list. The search box sits in the bar's colour, as one piece with it.
class ListHeader extends StatelessWidget {
  const ListHeader({
    super.key,
    required this.searchLabel,
    required this.onSearch,
    required this.options,
    required this.selected,
    required this.onSelected,
  });

  final String searchLabel;
  final ValueChanged<String> onSearch;
  final Map<String, String> options;
  final String selected;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      Container(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 18),
        decoration: const BoxDecoration(color: AppColors.brandDark, borderRadius: _heroCorners),
        child: SearchField(label: searchLabel, onSearch: onSearch),
      ),
      const SizedBox(height: 6),
      FilterRow(options: options, selected: selected, onSelected: onSelected),
    ],
  );
}

const _heroCorners = BorderRadius.vertical(bottom: Radius.circular(24));

/// The green area at the top of a screen, drawn as one piece with the bar above it.
class HeroPanel extends StatelessWidget {
  const HeroPanel({super.key, required this.child, this.card = false});

  final Widget child;

  /// Stands on its own instead of joining the bar.
  final bool card;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.fromLTRB(20, card ? 20 : 12, 20, 20),
    decoration: BoxDecoration(
      gradient: const LinearGradient(
        begin: Alignment.topCenter,
        end: Alignment.bottomCenter,
        colors: [AppColors.brandDark, Color(0xFF00632B)],
      ),
      borderRadius: card ? BorderRadius.circular(20) : _heroCorners,
    ),
    child: child,
  );
}

/// A scrolling page that starts with a [HeroPanel].
class HeroPage extends StatelessWidget {
  const HeroPage({super.key, required this.hero, required this.children});

  final Widget hero;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => ListView(
    padding: EdgeInsets.zero,
    children: [
      hero,
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 20, 16, 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: children),
      ),
    ],
  );
}

/// Who a screen is about.
class ProfileHero extends StatelessWidget {
  const ProfileHero({super.key, required this.name, required this.lines});

  final String name;
  final List<String> lines;

  @override
  Widget build(BuildContext context) => HeroPanel(
    child: Row(
      children: [
        InitialAvatar(name, radius: 32),
        const SizedBox(width: 16),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: Colors.white),
              ),
              for (final line in lines)
                if (line.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 3),
                    child: Text(line, style: const TextStyle(color: AppColors.onDark)),
                  ),
            ],
          ),
        ),
      ],
    ),
  );
}

/// [part] of [whole], from 0 to 1.
double shareOf(num part, num whole) => whole == 0 ? 0 : (part / whole).clamp(0, 1).toDouble();

/// One big number with a ring for how much was delivered, and smaller figures below.
class SummaryHero extends StatelessWidget {
  const SummaryHero({
    super.key,
    required this.title,
    required this.value,
    required this.caption,
    required this.delivered,
    required this.figures,
    this.card = false,
  });

  final String title;
  final num value;
  final String caption;

  /// From 0 to 1. Hidden while nothing was sent.
  final double delivered;
  final Map<String, String> figures;
  final bool card;

  @override
  Widget build(BuildContext context) => HeroPanel(
    card: card,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: MergeSemantics(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: const TextStyle(fontSize: 15, color: Colors.white)),
                    FittedBox(
                      child: Text(
                        formatNumber(value),
                        style: const TextStyle(
                          fontSize: 46,
                          height: 1.25,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -1,
                          color: Colors.white,
                        ),
                      ),
                    ),
                    Text(caption, style: const TextStyle(fontSize: 13, color: AppColors.onDark)),
                  ],
                ),
              ),
            ),
            if (value > 0) ...[const SizedBox(width: 16), _ring()],
          ],
        ),
        const SizedBox(height: 20),
        Container(
          padding: const EdgeInsets.symmetric(vertical: 14),
          decoration: BoxDecoration(
            color: Colors.white.withValues(alpha: 0.09),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            children: [
              for (final (i, e) in figures.entries.indexed) ...[
                if (i > 0) const SizedBox(height: 36, child: VerticalDivider(width: 1, color: Color(0x33FFFFFF))),
                _figure(e.key, e.value),
              ],
            ],
          ),
        ),
      ],
    ),
  );

  Widget _ring() {
    final percent = formatPercent((delivered * 100).round());
    return Semantics(
      label: '$percent delivered',
      excludeSemantics: true,
      child: SizedBox.square(
        dimension: 92,
        child: Stack(
          fit: StackFit.expand,
          children: [
            CircularProgressIndicator(
              value: delivered,
              strokeWidth: 8,
              strokeCap: StrokeCap.round,
              color: const Color(0xFF4ADE80),
              backgroundColor: Colors.white.withValues(alpha: 0.14),
            ),
            Padding(
              padding: const EdgeInsets.all(16),
              child: FittedBox(
                child: Column(
                  children: [
                    Text(
                      percent,
                      style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700, color: Colors.white),
                    ),
                    const Text('delivered', style: TextStyle(fontSize: 12, color: AppColors.onDark)),
                  ],
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _figure(String label, String value) => Expanded(
    child: MergeSemantics(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: Column(
          children: [
            FittedBox(
              child: Text(
                value,
                style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w600, color: Colors.white),
              ),
            ),
            const SizedBox(height: 2),
            FittedBox(
              child: Text(label, style: const TextStyle(fontSize: 13, color: AppColors.onDark)),
            ),
          ],
        ),
      ),
    ),
  );
}

/// An icon on a light green square.
class IconTile extends StatelessWidget {
  const IconTile(this.icon, {super.key, this.size = 48});

  final IconData icon;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      color: AppColors.brandTint,
      border: Border.all(color: const Color(0xFFCDEBDA)),
      borderRadius: BorderRadius.circular(size * 0.3),
    ),
    child: Icon(icon, size: size * 0.5, color: AppColors.brand),
  );
}

/// A row that opens another screen.
class LinkRow extends StatelessWidget {
  const LinkRow({super.key, required this.icon, required this.title, this.subtitle, required this.onTap});

  final IconData icon;
  final String title;
  final Widget? subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
    leading: IconTile(icon, size: 42),
    title: Text(title, style: const TextStyle(fontWeight: FontWeight.w500)),
    subtitle: subtitle,
    trailing: const Icon(Icons.chevron_right, color: AppColors.muted),
    onTap: onTap,
  );
}

/// A row of filters where one is always chosen.
class FilterRow extends StatelessWidget {
  const FilterRow({super.key, required this.options, required this.selected, required this.onSelected});

  final Map<String, String> options;
  final String selected;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 52,
    child: ListView(
      scrollDirection: Axis.horizontal,
      padding: const EdgeInsets.symmetric(horizontal: 16),
      children: [
        for (final e in options.entries)
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(e.value, style: TextStyle(color: e.key == selected ? Colors.white : AppColors.text)),
              side: e.key == selected ? const BorderSide(color: AppColors.brand) : null,
              selected: e.key == selected,
              onSelected: (_) => onSelected(e.key),
            ),
          ),
      ],
    ),
  );
}

class Section extends StatelessWidget {
  const Section({super.key, required this.title, required this.child, this.trailing, this.padded = true});

  final String title;
  final Widget child;
  final Widget? trailing;
  final bool padded;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(bottom: 20),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(child: Text(title, style: Theme.of(context).textTheme.titleMedium)),
            ?trailing,
          ],
        ),
        const SizedBox(height: 8),
        Card(
          child: padded ? Padding(padding: const EdgeInsets.all(16), child: child) : child,
        ),
      ],
    ),
  );
}

/// List rows with a line between them.
class RowList extends StatelessWidget {
  const RowList({super.key, required this.children, this.empty = 'Nothing here yet.'});

  final List<Widget> children;
  final String empty;

  @override
  Widget build(BuildContext context) => children.isEmpty
      ? Padding(
          padding: const EdgeInsets.all(16),
          child: Text(empty, style: const TextStyle(color: AppColors.muted)),
        )
      : Column(
          children: ListTile.divideTiles(context: context, tiles: children).toList(),
        );
}

class DetailRow extends StatelessWidget {
  const DetailRow(this.label, this.value, {super.key});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 6),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 116,
          child: Text(label, style: const TextStyle(color: AppColors.muted)),
        ),
        Expanded(child: SelectableText(value)),
      ],
    ),
  );
}

/// Two numbers per row, or four on a tablet.
class StatGrid extends StatelessWidget {
  const StatGrid(this.stats, {super.key});

  final Map<String, String> stats;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      const gap = 12.0;
      final columns = box.maxWidth >= 640 ? 4 : 2;
      final width = ((box.maxWidth - gap * (columns - 1)) / columns).floorToDouble();
      return Wrap(
        spacing: gap,
        runSpacing: gap,
        children: [
          for (final e in stats.entries)
            SizedBox(
              width: width,
              child: Card(
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: MergeSemantics(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          e.key,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: AppColors.muted),
                        ),
                        const SizedBox(height: 4),
                        Text(e.value, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600)),
                      ],
                    ),
                  ),
                ),
              ),
            ),
        ],
      );
    },
  );
}

/// Status as words, with a colour that matches its meaning.
class StatusLabel extends StatelessWidget {
  const StatusLabel(this.text, {super.key, this.color = AppColors.muted});

  factory StatusLabel.of(String status, {Key? key}) {
    final color = switch (status.toLowerCase()) {
      'completed' || 'approved' || 'connected' || 'read' || 'delivered' || 'active' => AppColors.brand,
      'running' || 'in_progress' || 'scheduled' || 'queued' || 'sent' => AppColors.info,
      'paused' || 'pending' || 'skipped' => AppColors.warning,
      'failed' || 'rejected' || 'cancelled' || 'disabled' || 'disconnected' || 'unsubscribed' => AppColors.danger,
      _ => AppColors.muted,
    };
    final words = status.replaceAll('_', ' ').toLowerCase();
    return StatusLabel(words.isEmpty ? 'Unknown' : words[0].toUpperCase() + words.substring(1), key: key, color: color);
  }

  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(color: color.withValues(alpha: 0.1), borderRadius: BorderRadius.circular(20)),
    child: Text(
      text,
      style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: color),
    ),
  );
}

class InitialAvatar extends StatelessWidget {
  const InitialAvatar(this.name, {super.key, this.radius = 23});

  final String name;
  final double radius;

  /// Background and letter colours. A name always gets the same pair.
  static const _colors = [
    (Color(0xFFD9F2E3), Color(0xFF006B2A)),
    (Color(0xFFDCE8FB), Color(0xFF1A4F9C)),
    (Color(0xFFFCE6D2), Color(0xFF8A4300)),
    (Color(0xFFE9E0F8), Color(0xFF5B2FA6)),
    (Color(0xFFD5F0F2), Color(0xFF00616B)),
    (Color(0xFFFBDFE6), Color(0xFF9A1F47)),
  ];

  @override
  Widget build(BuildContext context) {
    final letter = RegExp(r'\p{L}', unicode: true).firstMatch(name)?[0];
    final (back, front) = _colors[name.runes.fold<int>(0, (a, b) => a + b) % _colors.length];
    return CircleAvatar(
      radius: radius,
      backgroundColor: back,
      foregroundColor: front,
      child: letter == null
          ? const Icon(Icons.person_outline)
          : Text(
              letter.toUpperCase(),
              style: TextStyle(fontSize: radius * 0.78, fontWeight: FontWeight.w600),
            ),
    );
  }
}

/// Pull to refresh that also works when the list is short or empty.
class RefreshList extends StatelessWidget {
  const RefreshList({
    super.key,
    required this.onRefresh,
    required this.itemCount,
    required this.itemBuilder,
    required this.empty,
    this.onEnd,
    this.cards = false,
  });

  final Future<void> Function() onRefresh;
  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final Widget empty;
  final VoidCallback? onEnd;

  /// Draws each row as its own card. Lists of people stay plain, so more of them fit.
  final bool cards;

  @override
  Widget build(BuildContext context) => RefreshIndicator(
    onRefresh: onRefresh,
    child: itemCount == 0
        ? CustomScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            slivers: [SliverFillRemaining(hasScrollBody: false, child: empty)],
          )
        : NotificationListener<ScrollUpdateNotification>(
            onNotification: (n) {
              if (n.metrics.extentAfter < 300) onEnd?.call();
              return false;
            },
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              // Leaves room for the button that floats over the list.
              padding: cards ? const EdgeInsets.fromLTRB(16, 12, 16, 88) : const EdgeInsets.only(bottom: 88),
              itemCount: itemCount,
              itemBuilder: cards ? (context, i) => Card(child: itemBuilder(context, i)) : itemBuilder,
              separatorBuilder: (_, _) => cards ? const SizedBox(height: 10) : const Divider(),
            ),
          ),
  );
}
