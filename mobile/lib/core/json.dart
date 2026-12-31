typedef Json = Map<String, dynamic>;

/// Reads API values safely. MySQL sums arrive as strings and booleans as 0/1.
extension JsonRead on Json {
  String str(String key, [String fallback = '']) {
    final value = this[key];
    if (value == null) return fallback;
    final text = '$value'.trim();
    return text.isEmpty ? fallback : text;
  }

  num number(String key) => switch (this[key]) {
    final num n => n,
    final String s => num.tryParse(s) ?? 0,
    _ => 0,
  };

  int integer(String key) => number(key).toInt();

  bool flag(String key) => switch (this[key]) {
    final bool b => b,
    final num n => n != 0,
    final String s => s == '1' || s.toLowerCase() == 'true',
    _ => false,
  };

  DateTime? date(String key) => DateTime.tryParse(str(key))?.toLocal();

  Json obj(String key) => switch (this[key]) {
    final Map m => Json.from(m),
    _ => {},
  };

  List<Json> list(String key) => asList(this[key]);
}

List<Json> asList(Object? value) => value is List
    ? [
        for (final item in value)
          if (item is Map) Json.from(item),
      ]
    : [];
