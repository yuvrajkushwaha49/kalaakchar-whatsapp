import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import 'core/api.dart';
import 'core/config.dart';
import 'core/realtime.dart';
import 'core/session.dart';
import 'core/theme.dart';
import 'screens/auth/login_screen.dart';
import 'screens/home_shell.dart';
import 'widgets/common.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final api = Api();
  final session = Session(api, Realtime())..restore();
  runApp(PragatiApp(session: session));
}

class PragatiApp extends StatelessWidget {
  const PragatiApp({super.key, required this.session});

  final Session session;

  @override
  Widget build(BuildContext context) => MultiProvider(
    providers: [
      ChangeNotifierProvider.value(value: session),
      Provider.value(value: session.api),
      Provider.value(value: session.realtime),
      Provider.value(value: session.push),
    ],
    child: Consumer<Session>(
      builder: (context, session, _) => MaterialApp(
        // A new key drops every open screen when someone signs in or out.
        key: ValueKey('${session.status}-${session.user['id']}'),
        title: 'Pragati AI',
        debugShowCheckedModeBanner: false,
        theme: buildTheme(),
        home: _home(session),
      ),
    ),
  );

  Widget _home(Session session) {
    if (serverUrl.isEmpty) {
      return const Scaffold(
        body: EmptyView(
          icon: Icons.settings_outlined,
          text:
              'This build has no server address. Build it again with --dart-define=SERVER_URL=https://your-domain.com',
        ),
      );
    }
    return switch (session.status) {
      SessionStatus.loading => const Scaffold(body: Center(child: CircularProgressIndicator())),
      SessionStatus.signedOut => const LoginScreen(),
      SessionStatus.signedIn => const HomeShell(),
      SessionStatus.unreachable => Scaffold(
        body: EmptyView(
          icon: Icons.cloud_off_outlined,
          text: 'Can\'t reach the server. Check your internet connection and try again.',
          actionLabel: 'Try again',
          onAction: session.restore,
        ),
      ),
    };
  }
}
