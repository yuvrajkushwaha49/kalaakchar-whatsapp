import 'package:intl/intl.dart';

String formatNumber(num value) => NumberFormat.decimalPattern('en_IN').format(value);

String formatPercent(num value) => '${NumberFormat('0.#').format(value)}%';

String formatTime(DateTime? date) => date == null ? '' : DateFormat('h:mm a').format(date);

String formatDate(DateTime? date) => date == null ? 'Not set' : DateFormat('d MMM yyyy').format(date);

String formatDateTime(DateTime? date) => date == null ? 'Not set' : DateFormat('d MMM yyyy, h:mm a').format(date);

int _daysAgo(DateTime date) {
  final now = DateTime.now();
  return (DateTime.utc(now.year, now.month, now.day).difference(DateTime.utc(date.year, date.month, date.day)).inHours /
          24)
      .round();
}

/// "Today", "Yesterday" or the date.
String formatDay(DateTime date) => switch (_daysAgo(date)) {
  0 => 'Today',
  1 => 'Yesterday',
  _ => DateFormat('d MMM yyyy').format(date),
};

/// Compact time for list rows.
String formatListTime(DateTime? date) {
  if (date == null) return '';
  return switch (_daysAgo(date)) {
    0 => formatTime(date),
    1 => 'Yesterday',
    _ => DateFormat(date.year == DateTime.now().year ? 'd MMM' : 'd MMM yyyy').format(date),
  };
}

/// "new_lead" or "NEW LEAD" as "New lead".
String sentenceCase(String text) {
  final words = text.replaceAll('_', ' ').toLowerCase();
  return words.isEmpty ? '' : words[0].toUpperCase() + words.substring(1);
}

/// MySQL DATETIME text in UTC, the way the backend stores times.
String toSqlUtc(DateTime date) => DateFormat('yyyy-MM-dd HH:mm:ss', 'en_US').format(date.toUtc());

/// The names inside {{ }} in a template, in order and without repeats.
List<String> templateVariables(String body) =>
    {for (final m in RegExp(r'\{\{([a-zA-Z0-9_]+)\}\}').allMatches(body)) m[1]!}.toList();

/// Full international number, or null if it can't be one.
/// Ten digits means an Indian number, as in backend/src/utils/phone.js.
String? normalizePhone(String input) {
  var text = input.replaceAll(RegExp(r'[\s\-().]'), '');
  if (text.startsWith('+')) {
    text = text.substring(1);
  } else if (text.startsWith('00')) {
    text = text.substring(2);
  } else if (text.startsWith('0')) {
    text = '91${text.substring(1)}';
  } else if (text.length == 10) {
    text = '91$text';
  }
  return RegExp(r'^\d{8,15}$').hasMatch(text) ? '+$text' : null;
}

String formatDayMonth(DateTime date) => DateFormat('d MMM').format(date);
