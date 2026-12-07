import 'package:flutter/services.dart';

/// Controls Android FLAG_SECURE on sensitive financial/student screens
/// (salary slips, fee checkout, exam marksheets) to prevent unauthorized screenshots.
class ScreenProtector {
  static const MethodChannel _channel = MethodChannel('com.chhschool.mobile/security');

  static Future<void> setProtected(bool enabled) async {
    try {
      await _channel.invokeMethod<bool>(
        'setScreenCaptureProtected',
        {'protected': enabled},
      );
    } catch (_) {
      // Safe no-op on platforms/tests without Android MethodChannel handler
    }
  }
}
