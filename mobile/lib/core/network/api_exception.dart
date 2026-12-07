class ApiException implements Exception {
  const ApiException({
    required this.message,
    this.statusCode,
    this.isNetworkError = false,
    this.isEndpointPending = false,
    this.fieldErrors = const [],
  });

  final String message;
  final int? statusCode;
  final bool isNetworkError;
  final bool isEndpointPending;
  final List<String> fieldErrors;

  bool get isUnauthorized => statusCode == 401;
  bool get isForbidden => statusCode == 403;
  bool get isRateLimited => statusCode == 429;

  @override
  String toString() => message;
}
