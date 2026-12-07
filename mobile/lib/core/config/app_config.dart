import 'package:flutter/foundation.dart';

enum AppEnvironment {
  development,
  staging,
  production;

  static AppEnvironment fromString(String raw) {
    switch (raw.trim().toLowerCase()) {
      case 'development':
      case 'dev':
        return AppEnvironment.development;
      case 'staging':
        return AppEnvironment.staging;
      case 'production':
      case 'prod':
      default:
        return AppEnvironment.production;
    }
  }
}

class AppConfig {
  const AppConfig({
    required this.environment,
    required this.apiBaseUrl,
    required this.privacyPolicyUrl,
    required this.termsUrl,
    required this.accountDeletionUrl,
    required this.razorpayKeyId,
  });

  final AppEnvironment environment;
  final String apiBaseUrl;
  final String privacyPolicyUrl;
  final String termsUrl;
  final String accountDeletionUrl;
  final String razorpayKeyId;

  bool get isProduction => environment == AppEnvironment.production;

  static AppConfig fromEnvironment() {
    const rawEnv = String.fromEnvironment('ENV', defaultValue: kReleaseMode ? 'production' : 'development');
    final env = AppEnvironment.fromString(rawEnv);

    const rawBaseUrl = String.fromEnvironment(
      'API_BASE_URL',
      defaultValue: kReleaseMode
          ? 'https://api.chhschool.edu.in/api/v1'
          : (kIsWeb
              ? 'http://localhost:8000/api/v1'
              : 'http://10.0.2.2:8000/api/v1'),
    );
    const rawPrivacyUrl = String.fromEnvironment(
      'PRIVACY_POLICY_URL',
      defaultValue: 'https://chhschool.edu.in/legal/privacy-policy.html',
    );
    const rawTermsUrl = String.fromEnvironment(
      'TERMS_URL',
      defaultValue: 'https://chhschool.edu.in/legal/terms.html',
    );
    const rawDeletionUrl = String.fromEnvironment(
      'ACCOUNT_DELETION_URL',
      defaultValue: 'https://chhschool.edu.in/legal/account-deletion.html',
    );
    const rawRazorpayKey = String.fromEnvironment('RAZORPAY_KEY_ID', defaultValue: '');

    final config = AppConfig(
      environment: env,
      apiBaseUrl: _normalizeBaseUrl(rawBaseUrl, requireHttps: env == AppEnvironment.production),
      privacyPolicyUrl: rawPrivacyUrl,
      termsUrl: rawTermsUrl,
      accountDeletionUrl: rawDeletionUrl,
      razorpayKeyId: rawRazorpayKey,
    );
    return config;
  }

  static String _normalizeBaseUrl(String raw, {required bool requireHttps}) {
    final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
    final uri = Uri.tryParse(trimmed);
    if (uri == null || !uri.hasScheme || uri.host.isEmpty) {
      throw StateError('Invalid API_BASE_URL configured.');
    }
    if (requireHttps && uri.scheme.toLowerCase() != 'https') {
      throw StateError('Production builds require an HTTPS API_BASE_URL.');
    }
    return trimmed;
  }
}
