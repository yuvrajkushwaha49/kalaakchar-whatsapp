/// Returns the first unmet rule, or '' when the password is fine.
/// Keep in step with backend/src/utils/passwordPolicy.js.
String passwordError(String password, {String name = '', String email = ''}) {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (!RegExp(r'[^\p{L}\s]', unicode: true).hasMatch(password)) return 'Password must contain a number or symbol.';

  final lower = password.toLowerCase();
  final personal = [...name.toLowerCase().split(RegExp(r'\s+')), email.toLowerCase().split('@').first];
  if (personal.any((part) => part.length >= 3 && lower.contains(part))) {
    return 'Password cannot contain your name or email address.';
  }
  return '';
}
