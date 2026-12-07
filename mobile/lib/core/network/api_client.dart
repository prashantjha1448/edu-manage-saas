import 'dart:async';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import '../config/app_config.dart';
import '../models/user_models.dart';
import '../security/secure_storage.dart';
import 'api_exception.dart';

typedef SessionExpiredCallback = Future<void> Function(String reason);

class ApiClient {
  ApiClient({
    required this.config,
    required this.storage,
    this.onSessionExpired,
    Dio? dio,
  }) : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: config.apiBaseUrl,
                connectTimeout: const Duration(seconds: 15),
                receiveTimeout: const Duration(seconds: 20),
                sendTimeout: kIsWeb ? null : const Duration(seconds: 20),
                headers: const {
                  'Accept': 'application/json',
                  'Content-Type': 'application/json',
                },
                extra: kIsWeb ? const {'withCredentials': true} : null,
              ),
            ) {
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: _onRequest,
        onResponse: _onResponse,
        onError: _onError,
      ),
    );
  }

  final AppConfig config;
  final SecureStorageService storage;
  final SessionExpiredCallback? onSessionExpired;
  final Dio _dio;

  AppContext? _activeContext;
  Completer<bool>? _refreshCompleter;

  void setActiveContext(AppContext? context) {
    _activeContext = context;
  }

  AppContext? get activeContext => _activeContext;

  Future<void> _onRequest(
    RequestOptions options,
    RequestInterceptorHandler handler,
  ) async {
    final isAuthPublic = options.path.endsWith('/auth/mobile/login') ||
        options.path.endsWith('/auth/mobile/verify-2fa') ||
        options.path.endsWith('/auth/refresh');

    if (!isAuthPublic) {
      final token = await storage.readAccessToken();
      if (token != null && token.isNotEmpty) {
        options.headers['Authorization'] = 'Bearer $token';
      }
      final ctx = _activeContext;
      if (ctx != null) {
        options.headers['X-Context-Type'] = ctx.type.apiValue;
        options.headers['X-Context-Id'] = ctx.contextId.toString();
      }
    }
    handler.next(options);
  }

  Future<void> _onResponse(
    Response<dynamic> response,
    ResponseInterceptorHandler handler,
  ) async {
    await _persistRefreshCookieIfPresent(response.headers);
    handler.next(response);
  }

  Future<void> _onError(
    DioException err,
    ErrorInterceptorHandler handler,
  ) async {
    final req = err.requestOptions;
    final status = err.response?.statusCode;
    final isRefreshOrLogin = req.path.endsWith('/auth/refresh') ||
        req.path.endsWith('/auth/mobile/login') ||
        req.path.endsWith('/auth/mobile/verify-2fa');

    if (status == 401 && !isRefreshOrLogin && req.extra['retried'] != true) {
      final refreshed = await _refreshAccessTokenSingleFlight();
      if (refreshed) {
        final newToken = await storage.readAccessToken();
        req.extra['retried'] = true;
        if (newToken != null) {
          req.headers['Authorization'] = 'Bearer $newToken';
        }
        try {
          final retried = await _dio.fetch<dynamic>(req);
          return handler.resolve(retried);
        } on DioException catch (retryErr) {
          return handler.next(retryErr);
        }
      } else {
        await storage.clearAll();
        _activeContext = null;
        await onSessionExpired?.call('Your session expired. Please sign in again.');
      }
    }

    handler.next(err);
  }

  Future<bool> _refreshAccessTokenSingleFlight() async {
    if (_refreshCompleter != null) {
      return _refreshCompleter!.future;
    }

    final completer = Completer<bool>();
    _refreshCompleter = completer;

    try {
      final refreshToken = kIsWeb ? null : await storage.readRefreshToken();
      if (!kIsWeb && (refreshToken == null || refreshToken.isEmpty)) {
        completer.complete(false);
        return false;
      }

      // Separate Dio instance avoids interceptor recursion
      final refreshDio = Dio(
        BaseOptions(
          baseUrl: config.apiBaseUrl,
          connectTimeout: const Duration(seconds: 12),
          receiveTimeout: const Duration(seconds: 15),
          headers: {
            'Accept': 'application/json',
            if (!kIsWeb && refreshToken != null && refreshToken.isNotEmpty)
              'Cookie': 'refreshToken=$refreshToken',
          },
          extra: kIsWeb ? const {'withCredentials': true} : null,
        ),
      );

      final res = await refreshDio.post<Map<String, dynamic>>('/auth/refresh');
      await _persistRefreshCookieIfPresent(res.headers);
      final data = res.data?['data'];
      final newAccess =
          data is Map<String, dynamic> ? data['accessToken'] as String? : null;

      if (newAccess == null || newAccess.isEmpty) {
        completer.complete(false);
        return false;
      }

      await storage.saveAccessToken(newAccess);
      completer.complete(true);
      return true;
    } catch (_) {
      completer.complete(false);
      return false;
    } finally {
      _refreshCompleter = null;
    }
  }

  Future<void> _persistRefreshCookieIfPresent(Headers headers) async {
    final setCookies = headers['set-cookie'];
    if (setCookies == null) return;
    for (final raw in setCookies) {
      final match = RegExp(r'(?:^|,\s*)refreshToken=([^;]+)').firstMatch(raw);
      if (match != null) {
        final value = match.group(1)?.trim() ?? '';
        if (value.isNotEmpty) {
          await storage.saveRefreshToken(value);
        }
      }
    }
  }

  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, dynamic>? queryParameters,
  }) async {
    try {
      final res = await _dio.get<Map<String, dynamic>>(
        path,
        queryParameters: queryParameters,
      );
      return res.data ?? const <String, dynamic>{};
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }

  Future<Map<String, dynamic>> post(
    String path, {
    Object? data,
    Map<String, String>? headers,
  }) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>(
        path,
        data: data,
        options: headers != null ? Options(headers: headers) : null,
      );
      return res.data ?? const <String, dynamic>{};
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }

  Future<Map<String, dynamic>> patch(
    String path, {
    Object? data,
  }) async {
    try {
      final res = await _dio.patch<Map<String, dynamic>>(path, data: data);
      return res.data ?? const <String, dynamic>{};
    } on DioException catch (e) {
      throw mapDioException(e);
    }
  }

  Future<void> logoutRemote() async {
    try {
      final refreshToken = kIsWeb ? null : await storage.readRefreshToken();
      await _dio.post<void>(
        '/auth/logout',
        options: (!kIsWeb && refreshToken != null)
            ? Options(headers: {'Cookie': 'refreshToken=$refreshToken'})
            : null,
      );
    } catch (_) {
      // Local credentials are still wiped on logout even if offline
    }
  }

  static ApiException mapDioException(DioException e) {
    if (e.type == DioExceptionType.connectionTimeout ||
        e.type == DioExceptionType.sendTimeout ||
        e.type == DioExceptionType.receiveTimeout ||
        e.type == DioExceptionType.connectionError) {
      return const ApiException(
        message: 'Unable to reach school server. Check your internet connection.',
        isNetworkError: true,
      );
    }

    final status = e.response?.statusCode;
    final body = e.response?.data;
    String message = 'Request failed';
    final fieldErrors = <String>[];

    if (body is Map<String, dynamic>) {
      if (body['message'] is String && (body['message'] as String).isNotEmpty) {
        message = body['message'] as String;
      }
      if (body['errors'] is List) {
        for (final item in body['errors'] as List) {
          if (item is Map && item['message'] is String) {
            fieldErrors.add(item['message'] as String);
          }
        }
      }
    }

    return ApiException(
      message: message,
      statusCode: status,
      isEndpointPending: status == 404 || status == 501,
      fieldErrors: fieldErrors,
    );
  }
}
