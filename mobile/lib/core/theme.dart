import 'package:flutter/material.dart';

/// Same colours as the website (frontend/src/styles/dashboard.css).
abstract final class AppColors {
  static const brand = Color(0xFF008A36);
  static const brandTint = Color(0xFFECFDF5);
  static const brandDark = Color(0xFF03301B);
  static const page = Color(0xFFF7F9FC);
  static const border = Color(0xFFE5EAF2);
  static const text = Color(0xFF172033);
  static const muted = Color(0xFF5B677A);
  static const danger = Color(0xFFC62828);
  static const warning = Color(0xFFA15C00);
  static const info = Color(0xFF1D5FBF);
  static const chat = Color(0xFFEFEAE2);
  static const outgoing = Color(0xFFD9FDD3);

  // Chart series, checked for colour-blind readers.
  static const sent = Color(0xFF257DE0);
  static const delivered = Color(0xFF00B894);
  static const received = Color(0xFFF47230);
}

ThemeData buildTheme() {
  final scheme = ColorScheme.fromSeed(
    seedColor: AppColors.brand,
    primary: AppColors.brand,
    surface: Colors.white,
    onSurface: AppColors.text,
    onSurfaceVariant: AppColors.muted,
    outlineVariant: AppColors.border,
    error: AppColors.danger,
  );
  final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(10));
  OutlineInputBorder border(Color color, [double width = 1]) => OutlineInputBorder(
    borderRadius: BorderRadius.circular(10),
    borderSide: BorderSide(color: color, width: width),
  );

  return ThemeData(
    colorScheme: scheme,
    scaffoldBackgroundColor: AppColors.page,
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.white,
      foregroundColor: AppColors.text,
      surfaceTintColor: Colors.transparent,
      shape: Border(bottom: BorderSide(color: AppColors.border)),
      titleTextStyle: TextStyle(fontSize: 19, fontWeight: FontWeight.w600, color: AppColors.text),
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      margin: EdgeInsets.zero,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: AppColors.border),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
      enabledBorder: border(const Color(0xFFB9C3D1)),
      disabledBorder: border(AppColors.border),
      focusedBorder: border(AppColors.brand, 2),
      errorBorder: border(AppColors.danger),
      focusedErrorBorder: border(AppColors.danger, 2),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(64, 48), shape: shape),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(64, 48),
        shape: shape,
        side: const BorderSide(color: Color(0xFFB9C3D1)),
      ),
    ),
    floatingActionButtonTheme: const FloatingActionButtonThemeData(
      backgroundColor: AppColors.brand,
      foregroundColor: Colors.white,
    ),
    navigationBarTheme: const NavigationBarThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      indicatorColor: AppColors.brandTint,
      // Keeps "Campaigns" on one line on narrow phones.
      labelTextStyle: WidgetStatePropertyAll(
        TextStyle(fontSize: 11.5, letterSpacing: 0, fontWeight: FontWeight.w500, color: AppColors.text),
      ),
    ),
    bottomSheetTheme: const BottomSheetThemeData(backgroundColor: Colors.white, showDragHandle: true),
    chipTheme: const ChipThemeData(showCheckmark: false, side: BorderSide(color: Color(0xFFB9C3D1))),
    dividerTheme: const DividerThemeData(color: AppColors.border, space: 1),
    snackBarTheme: const SnackBarThemeData(behavior: SnackBarBehavior.floating),
  );
}
