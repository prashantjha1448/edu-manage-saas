import 'dart:convert';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureStorageService {
  SecureStorageService({FlutterSecureStorage? storage})
      : _storage = storage ??
            const FlutterSecureStorage(
              aOptions: AndroidOptions(resetOnError: true),
            );

  final FlutterSecureStorage _storage;

  static const _keyAccessToken = 'chh_access_token';
  static const _keyRefreshToken = 'chh_refresh_token';
  static const _keyActiveContext = 'chh_active_context';

  Future<void> saveAccessToken(String token) =>
      _storage.write(key: _keyAccessToken, value: token);

  Future<String?> readAccessToken() => _storage.read(key: _keyAccessToken);

  Future<void> saveRefreshToken(String token) =>
      _storage.write(key: _keyRefreshToken, value: token);

  Future<String?> readRefreshToken() => _storage.read(key: _keyRefreshToken);

  Future<void> saveActiveContext(Map<String, dynamic> contextJson) =>
      _storage.write(key: _keyActiveContext, value: jsonEncode(contextJson));

  Future<Map<String, dynamic>?> readActiveContext() async {
    final raw = await _storage.read(key: _keyActiveContext);
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      return decoded is Map<String, dynamic> ? decoded : null;
    } catch (_) {
      return null;
    }
  }

  Future<void> clearActiveContext() => _storage.delete(key: _keyActiveContext);

  Future<void> clearAll() => _storage.deleteAll();
}
