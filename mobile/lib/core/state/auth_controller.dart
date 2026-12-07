import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/app_config.dart';
import '../models/user_models.dart';
import '../network/api_client.dart';
import '../network/api_exception.dart';
import '../security/secure_storage.dart';

class MobileMfaChallenge {
  const MobileMfaChallenge({
    required this.mfaToken,
    required this.channel,
    required this.expiresInSeconds,
    this.devOtp,
  });

  final String mfaToken;
  final String channel;
  final int expiresInSeconds;
  final String? devOtp;
}

class AuthState {
  const AuthState({
    this.isInitialized = false,
    this.isAuthenticated = false,
    this.user,
    this.contexts = const [],
    this.activeContext,
    this.sessionBanner,
    this.mfaChallenge,
    this.isSubmitting = false,
    this.errorMessage,
  });

  final bool isInitialized;
  final bool isAuthenticated;
  final UserSummary? user;
  final List<AppContext> contexts;
  final AppContext? activeContext;
  final String? sessionBanner;
  final MobileMfaChallenge? mfaChallenge;
  final bool isSubmitting;
  final String? errorMessage;

  bool get needsContextSelection => isAuthenticated && activeContext == null;

  AuthState copyWith({
    bool? isInitialized,
    bool? isAuthenticated,
    UserSummary? user,
    List<AppContext>? contexts,
    AppContext? activeContext,
    bool clearActiveContext = false,
    String? sessionBanner,
    bool clearBanner = false,
    MobileMfaChallenge? mfaChallenge,
    bool clearMfaChallenge = false,
    bool? isSubmitting,
    String? errorMessage,
    bool clearError = false,
  }) {
    return AuthState(
      isInitialized: isInitialized ?? this.isInitialized,
      isAuthenticated: isAuthenticated ?? this.isAuthenticated,
      user: user ?? this.user,
      contexts: contexts ?? this.contexts,
      activeContext:
          clearActiveContext ? null : (activeContext ?? this.activeContext),
      sessionBanner:
          clearBanner ? null : (sessionBanner ?? this.sessionBanner),
      mfaChallenge:
          clearMfaChallenge ? null : (mfaChallenge ?? this.mfaChallenge),
      isSubmitting: isSubmitting ?? this.isSubmitting,
      errorMessage: clearError ? null : (errorMessage ?? this.errorMessage),
    );
  }
}

final appConfigProvider = Provider<AppConfig>((ref) => AppConfig.fromEnvironment());

final secureStorageProvider = Provider<SecureStorageService>(
  (ref) => SecureStorageService(),
);

final apiClientProvider = Provider<ApiClient>((ref) {
  final config = ref.watch(appConfigProvider);
  final storage = ref.watch(secureStorageProvider);
  return ApiClient(
    config: config,
    storage: storage,
    onSessionExpired: (reason) async {
      await ref.read(authControllerProvider.notifier).handleSessionExpired(reason);
    },
  );
});

final authControllerProvider =
    AsyncNotifierProvider<AuthController, AuthState>(AuthController.new);

class AuthController extends AsyncNotifier<AuthState> {
  @override
  Future<AuthState> build() async {
    final storage = ref.read(secureStorageProvider);
    final api = ref.read(apiClientProvider);

    final token = await storage.readAccessToken();
    if (token == null || token.isEmpty) {
      return const AuthState(isInitialized: true, isAuthenticated: false);
    }

    try {
      return await _loadContextsAndRestoreSelection(api: api, storage: storage);
    } on ApiException catch (e) {
      if (e.isUnauthorized) {
        await storage.clearAll();
        api.setActiveContext(null);
        return AuthState(
          isInitialized: true,
          isAuthenticated: false,
          sessionBanner: e.message,
        );
      }
      rethrow;
    }
  }

  Future<void> _runAuthTransition(Future<AuthState> Function() action) async {
    final previous = state.value ??
        const AuthState(isInitialized: true, isAuthenticated: false);
    state = AsyncData<AuthState>(
      previous.copyWith(isSubmitting: true, clearError: true),
    );
    try {
      final next = await action();
      state = AsyncData<AuthState>(next);
    } catch (err) {
      final message =
          err is ApiException ? err.message : err.toString();
      state = AsyncData<AuthState>(
        previous.copyWith(isSubmitting: false, errorMessage: message),
      );
    }
  }

  Future<void> login({
    required String identifier,
    required String password,
    String? schoolCode,
  }) async {
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);
    final config = ref.read(appConfigProvider);

    await _runAuthTransition(() async {
      final res = await api.post(
        '/auth/mobile/login',
        data: {
          'identifier': identifier.trim(),
          'password': password,
          if (schoolCode != null && schoolCode.trim().isNotEmpty)
            'schoolCode': schoolCode.trim(),
        },
      );

      final data = res['data'] as Map<String, dynamic>?;
      final requires2fa = data?['requires2fa'] == true;
      final mfaToken = data?['mfaToken'] as String?;

      if (requires2fa && mfaToken != null && mfaToken.isNotEmpty) {
        final rawDevOtp = data?['devOtp'] as String?;
        return AuthState(
          isInitialized: true,
          isAuthenticated: false,
          mfaChallenge: MobileMfaChallenge(
            mfaToken: mfaToken,
            channel: (data?['channel'] as String?) ?? 'email',
            expiresInSeconds: (data?['expiresInSeconds'] as num?)?.toInt() ?? 600,
            devOtp: (!config.isProduction && kDebugMode) ? rawDevOtp : null,
          ),
        );
      }

      final accessToken = data?['accessToken'] as String?;
      if (accessToken == null || accessToken.isEmpty) {
        throw const ApiException(message: 'Authentication token missing from response');
      }

      await storage.saveAccessToken(accessToken);
      return _loadContextsAndRestoreSelection(api: api, storage: storage);
    });
  }

  Future<void> verifyMobile2fa(String otp) async {
    final challenge = state.value?.mfaChallenge;
    if (challenge == null) return;
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);

    await _runAuthTransition(() async {
      final res = await api.post(
        '/auth/mobile/verify-2fa',
        data: {
          'mfaToken': challenge.mfaToken,
          'otp': otp.trim(),
        },
      );
      final data = res['data'] as Map<String, dynamic>?;
      final accessToken = data?['accessToken'] as String?;
      if (accessToken == null || accessToken.isEmpty) {
        throw const ApiException(message: 'Verification failed: missing access token');
      }
      await storage.saveAccessToken(accessToken);
      return _loadContextsAndRestoreSelection(api: api, storage: storage);
    });
  }

  void cancelMfaChallenge() {
    state = const AsyncData(
      AuthState(isInitialized: true, isAuthenticated: false),
    );
  }

  Future<AuthState> _loadContextsAndRestoreSelection({
    required ApiClient api,
    required SecureStorageService storage,
  }) async {
    final ctxRes = await api.get('/me/contexts');
    final data = ctxRes['data'] as Map<String, dynamic>? ?? const {};
    final userJson = data['user'] as Map<String, dynamic>?;
    if (userJson == null) {
      throw const ApiException(message: 'Unable to load user profile');
    }

    final rawContexts = (data['contexts'] as List<dynamic>?) ?? const [];
    final contexts = rawContexts
        .whereType<Map<String, dynamic>>()
        .map(AppContext.fromJson)
        .toList(growable: false);

    if (contexts.isEmpty) {
      await storage.clearAll();
      api.setActiveContext(null);
      throw const ApiException(
        statusCode: 403,
        message: 'No active mobile roles found for this account.',
      );
    }

    final savedJson = await storage.readActiveContext();
    AppContext? matched;
    if (savedJson != null) {
      try {
        final saved = AppContext.fromJson(savedJson);
        for (final item in contexts) {
          if (item.identityKey == saved.identityKey) {
            matched = item;
            break;
          }
        }
      } catch (_) {
        matched = null;
      }
    }

    // Automatically select when user has exactly one verified context
    matched ??= contexts.length == 1 ? contexts.first : null;
    api.setActiveContext(matched);
    if (matched != null) {
      await storage.saveActiveContext(matched.toJson());
    }

    return AuthState(
      isInitialized: true,
      isAuthenticated: true,
      user: UserSummary.fromJson(userJson),
      contexts: contexts,
      activeContext: matched,
    );
  }

  Future<void> selectContext(AppContext context) async {
    final current = state.value;
    if (current == null || !current.isAuthenticated) return;

    // Verify requested context exists in server-provided verified list
    final verified = current.contexts.where(
      (c) => c.identityKey == context.identityKey,
    );
    if (verified.isEmpty) {
      throw const ApiException(
        statusCode: 403,
        message: 'Unauthorized profile context.',
      );
    }

    final target = verified.first;
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);
    api.setActiveContext(target);
    await storage.saveActiveContext(target.toJson());
    state = AsyncData(current.copyWith(activeContext: target, clearBanner: true));
  }

  Future<void> clearActiveContext() async {
    final current = state.value;
    if (current == null) return;
    ref.read(apiClientProvider).setActiveContext(null);
    await ref.read(secureStorageProvider).clearActiveContext();
    state = AsyncData(current.copyWith(clearActiveContext: true));
  }

  Future<void> refreshContexts() async {
    final current = state.value;
    if (current == null || !current.isAuthenticated) return;
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);
    final updated = await _loadContextsAndRestoreSelection(
      api: api,
      storage: storage,
    );
    state = AsyncData(updated);
  }

  Future<void> logout() async {
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);
    await api.logoutRemote();
    api.setActiveContext(null);
    await storage.clearAll();
    state = const AsyncData(
      AuthState(isInitialized: true, isAuthenticated: false),
    );
  }

  Future<void> handleSessionExpired(String reason) async {
    final api = ref.read(apiClientProvider);
    final storage = ref.read(secureStorageProvider);
    api.setActiveContext(null);
    await storage.clearAll();
    state = AsyncData(
      AuthState(
        isInitialized: true,
        isAuthenticated: false,
        sessionBanner: reason,
      ),
    );
  }
}
