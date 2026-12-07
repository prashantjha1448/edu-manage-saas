import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:geolocator/geolocator.dart';

class PermissionService {
  static const MethodChannel _channel =
      MethodChannel('com.chhschool.mobile/security');

  /// Requests foreground-only location ONLY after showing a prominent disclosure
  /// explaining why the Driver role needs it during an active bus trip.
  static Future<bool> requestDriverTripLocationWithDisclosure(
    BuildContext context,
  ) async {
    var current = await Geolocator.checkPermission();
    if (current == LocationPermission.whileInUse ||
        current == LocationPermission.always) {
      return true;
    }

    if (!context.mounted) return false;
    final agreed = await showDialog<bool>(
      context: context,
      barrierDismissible: false,
      builder: (ctx) => AlertDialog(
        title: const Text('Location Access for Active Bus Trip'),
        content: const Text(
          'CHH School Connect collects your device location ONLY while the app is open '
          'and your bus trip is actively running.\n\n'
          '• Used to record trip progress for authorized school transport coordinators.\n'
          '• Stops immediately when you end the trip or log out.\n'
          '• Never collected in the background or shared for advertising.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Not Now'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Continue'),
          ),
        ],
      ),
    );

    if (agreed != true) return false;

    current = await Geolocator.requestPermission();
    if (current == LocationPermission.deniedForever && context.mounted) {
      await _showOpenSettingsDialog(
        context,
        title: 'Location Permission Disabled',
        body: 'You can still start and log student boarding manually without GPS, '
            'or enable "While using the app" location in Android Settings.',
        onOpenSettings: Geolocator.openAppSettings,
      );
      return false;
    }
    return current == LocationPermission.whileInUse ||
        current == LocationPermission.always;
  }

  /// Requests Android 13+ notification permission with clear benefit explanation.
  static Future<bool> requestNotificationsWithRationale(
    BuildContext context,
  ) async {
    final currentStatus = await _invokeString('checkNotificationPermission');
    if (currentStatus == 'granted') return true;

    if (!context.mounted) return false;
    final proceed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('School Alerts & Notifications'),
        content: const Text(
          'Allow notifications to receive attendance alerts, fee payment receipts, '
          'homework reminders, and urgent school announcements.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Maybe Later'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(true),
            child: const Text('Allow'),
          ),
        ],
      ),
    );

    if (proceed != true) return false;
    final result = await _invokeString('requestNotificationPermission');
    if (result == 'permanentlyDenied' && context.mounted) {
      await _showOpenSettingsDialog(
        context,
        title: 'Notifications Disabled',
        body: 'All alerts remain available in your in-app Notification Center. '
            'To receive system alerts, enable notifications in Android Settings.',
        onOpenSettings: () => _channel.invokeMethod<bool>('openAppSettings'),
      );
      return false;
    }
    return result == 'granted';
  }

  static Future<String> _invokeString(String method) async {
    try {
      return await _channel.invokeMethod<String>(method) ?? 'denied';
    } catch (_) {
      return 'denied';
    }
  }

  static Future<void> _showOpenSettingsDialog(
    BuildContext context, {
    required String title,
    required String body,
    required Future<void> Function() onOpenSettings,
  }) async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(title),
        content: Text(body),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
          FilledButton(
            onPressed: () {
              Navigator.of(ctx).pop();
              onOpenSettings();
            },
            child: const Text('Open Settings'),
          ),
        ],
      ),
    );
  }
}
