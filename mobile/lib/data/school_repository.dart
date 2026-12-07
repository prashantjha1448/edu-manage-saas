import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../core/models/user_models.dart';
import '../core/network/api_client.dart';
import '../core/state/auth_controller.dart';

final schoolRepositoryProvider = Provider<SchoolRepository>((ref) {
  return SchoolRepository(ref.watch(apiClientProvider));
});

class SchoolRepository {
  SchoolRepository(this._api);

  final ApiClient _api;

  Future<List<Map<String, dynamic>>> fetchAcademicYears(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/academic-years');
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchClasses(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/classes');
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchSections(int schoolId, int classId) async {
    final res = await _api.get('/schools/$schoolId/classes/$classId/sections');
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchSubjects(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/subjects');
    return _asMapList(res['data']);
  }

  // Attendance
  Future<Map<String, dynamic>> fetchClassAttendanceSheet({
    required int schoolId,
    required String date,
    required int classId,
    int? sectionId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/attendance/students',
      queryParameters: {
        'date': date,
        'classId': classId,
        'sectionId': ?sectionId,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> saveBulkStudentAttendance({
    required int schoolId,
    required String attendanceDate,
    required int classId,
    int? sectionId,
    required List<Map<String, dynamic>> records,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/attendance/students/bulk',
      data: {
        'attendanceDate': attendanceDate,
        'classId': classId,
        'sectionId': ?sectionId,
        'records': records,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> fetchStudentAttendanceHistory({
    required int schoolId,
    required int studentId,
    required String fromDate,
    required String toDate,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/attendance/students/$studentId',
      queryParameters: {'from': fromDate, 'to': toDate},
    );
    return _asMap(res['data']);
  }

  // Academics
  Future<List<Map<String, dynamic>>> fetchTimetable({
    required int schoolId,
    required int academicYearId,
    required int sectionId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/timetables',
      queryParameters: {
        'academicYearId': academicYearId,
        'sectionId': sectionId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchHomework({
    required int schoolId,
    required int classId,
    int? sectionId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/homework',
      queryParameters: {
        'classId': classId,
        'sectionId': ?sectionId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> createHomework({
    required int schoolId,
    required int academicYearId,
    required int classId,
    int? sectionId,
    required int subjectId,
    required String title,
    required String description,
    required String dueDate,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/homework',
      data: {
        'academicYearId': academicYearId,
        'classId': classId,
        'sectionId': ?sectionId,
        'subjectId': subjectId,
        'title': title,
        'description': description,
        'dueDate': dueDate,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> submitBulkMarks({
    required int schoolId,
    required int examId,
    required int classId,
    required int subjectId,
    required num maxMarks,
    required List<Map<String, dynamic>> entries,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/exams/$examId/marks/bulk',
      data: {
        'classId': classId,
        'subjectId': subjectId,
        'maxMarks': maxMarks,
        'entries': entries,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> fetchExamResult({
    required int schoolId,
    required int examId,
    required int studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/exams/$examId/results/$studentId',
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchSchoolExams(
    int schoolId, {
    int? academicYearId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/exams',
      queryParameters: {
        'academicYearId': ?academicYearId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchClassSubjects(
    int schoolId, {
    int? academicYearId,
    int? classId,
    bool mine = false,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/class-subjects',
      queryParameters: {
        'academicYearId': ?academicYearId,
        'classId': ?classId,
        if (mine) 'mine': 'true',
      },
    );
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchTeacherTimetable(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/academics/timetables/me');
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchHomeworkSubmissions({
    required int schoolId,
    required int homeworkId,
    int? studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/homework/$homeworkId/submissions',
      queryParameters: {
        'studentId': ?studentId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> submitHomework({
    required int schoolId,
    required int homeworkId,
    required int studentId,
    String? submissionText,
    String? attachmentUrl,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/homework/$homeworkId/submissions',
      data: {
        'studentId': studentId,
        if (submissionText != null && submissionText.trim().isNotEmpty)
          'submissionText': submissionText.trim(),
        if (attachmentUrl != null && attachmentUrl.trim().isNotEmpty)
          'attachmentUrl': attachmentUrl.trim(),
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> gradeHomeworkSubmission({
    required int schoolId,
    required int homeworkId,
    required int submissionId,
    double? marksObtained,
    String? teacherFeedback,
    String status = 'graded',
  }) async {
    final res = await _api.patch(
      '/schools/$schoolId/academics/homework/$homeworkId/submissions/$submissionId/grade',
      data: {
        'marksObtained': ?marksObtained,
        if (teacherFeedback != null && teacherFeedback.trim().isNotEmpty)
          'teacherFeedback': teacherFeedback.trim(),
        'status': status,
      },
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchCalendarEvents({
    required int schoolId,
    String? fromDate,
    String? toDate,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/events',
      queryParameters: {
        'from': ?fromDate,
        'to': ?toDate,
      },
    );
    return _asMapList(res['data']);
  }

  // Fees & Payments
  Future<Map<String, dynamic>> fetchStudentFeeLedger({
    required int schoolId,
    required int studentId,
  }) async {
    final res = await _api.get('/schools/$schoolId/fees/students/$studentId');
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> createRazorpayOrder({
    required int schoolId,
    required int studentFeeId,
    int? amountPaise,
    required String paymentMode,
    required String idempotencyKey,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/fees/payments/razorpay/order',
      headers: {'Idempotency-Key': idempotencyKey},
      data: {
        'studentFeeId': studentFeeId,
        'amountPaise': ?amountPaise,
        'paymentMode': paymentMode,
        'idempotencyKey': idempotencyKey,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> verifyRazorpayPayment({
    required int schoolId,
    required String razorpayOrderId,
    required String razorpayPaymentId,
    required String razorpaySignature,
    String paymentMode = 'razorpay',
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/fees/payments/razorpay/verify',
      data: {
        'razorpayOrderId': razorpayOrderId,
        'razorpayPaymentId': razorpayPaymentId,
        'razorpaySignature': razorpaySignature,
        'paymentMode': paymentMode,
      },
    );
    return _asMap(res['data']);
  }

  // Transport
  Future<List<Map<String, dynamic>>> fetchBusRoutes(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/transport/routes');
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>?> fetchStudentBusAssignment({
    required int schoolId,
    required int studentId,
  }) async {
    final res = await _api.get('/schools/$schoolId/transport/students/$studentId');
    final data = res['data'];
    return data is Map<String, dynamic> ? data : null;
  }

  // Notifications & Feed
  Future<List<Map<String, dynamic>>> fetchNotifications({
    required int schoolId,
    bool unreadOnly = false,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/notifications',
      queryParameters: {'unreadOnly': unreadOnly.toString()},
    );
    return _asMapList(res['data']);
  }

  Future<void> markNotificationRead({
    required int schoolId,
    required String notificationId,
  }) async {
    await _api.patch('/schools/$schoolId/notifications/$notificationId/read');
  }

  Future<Map<String, dynamic>> broadcastNotification({
    required int schoolId,
    required String title,
    required String body,
    required String category,
    required List<String> targetRoles,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/notifications/broadcast',
      data: {
        'title': title,
        'body': body,
        'category': category,
        'channel': 'in_app',
        'targetRoles': targetRoles,
      },
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchSocialFeed({
    required int schoolId,
    String? postType,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/notifications/feed',
      queryParameters: {
        'postType': ?postType,
      },
    );
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchSchoolAnnouncements(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/notifications/announcements');
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> toggleFeedPostLike({
    required int schoolId,
    required String postId,
  }) async {
    final res = await _api.post('/schools/$schoolId/notifications/feed/$postId/like');
    return _asMap(res['data']);
  }

  // Profiles & Cloudinary Signed Media Upload
  Future<Map<String, dynamic>> fetchMyProfile() async {
    final res = await _api.get('/profiles/me');
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> updateMyProfile({
    String? name,
    String? bio,
    String? avatarUrl,
  }) async {
    final res = await _api.patch(
      '/profiles/me',
      data: {
        'name': ?name,
        'bio': ?bio,
        'avatarUrl': ?avatarUrl,
      },
    );
    return _asMap(res['data']);
  }

  Future<String> uploadSignedImageToCloudinary({
    required int schoolId,
    required String folder,
    required File imageFile,
  }) async {
    final signRes = await _api.post(
      '/schools/$schoolId/profiles/media/sign-upload',
      data: {'folder': folder},
    );
    final params = _asMap(signRes['data']);
    final cloudName = params['cloudName'] as String;
    final apiKey = params['apiKey'].toString();
    final timestamp = params['timestamp'].toString();
    final signature = params['signature'] as String;
    final uploadFolder = params['folder'] as String;

    final formData = FormData.fromMap({
      'file': await MultipartFile.fromFile(imageFile.path),
      'api_key': apiKey,
      'timestamp': timestamp,
      'signature': signature,
      'folder': uploadFolder,
    });

    final uploadDio = Dio();
    final uploadRes = await uploadDio.post<Map<String, dynamic>>(
      'https://api.cloudinary.com/v1_1/$cloudName/image/upload',
      data: formData,
    );
    final secureUrl = uploadRes.data?['secure_url'] as String?;
    if (secureUrl == null || secureUrl.isEmpty) {
      throw Exception('Cloudinary did not return secure_url');
    }
    return secureUrl;
  }

  // Student Activation Eligibility
  Future<Map<String, dynamic>> fetchStudentLoginEligibility({
    required int schoolId,
    required int studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/students/$studentId/login-eligibility',
    );
    return _asMap(res['data']);
  }

  Future<void> requestStudentActivationOtp({
    required int schoolId,
    required int studentId,
    required String phone,
  }) async {
    await _api.post(
      '/schools/$schoolId/students/$studentId/activation/request-otp',
      data: {'phone': phone},
    );
  }

  Future<List<Map<String, dynamic>>> fetchLeaves(
    int schoolId, {
    int? studentId,
    String? scope,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/leaves',
      queryParameters: {
        'studentId': ?studentId,
        'scope': ?scope,
      },
    );
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> applyLeave({
    required int schoolId,
    required String leaveType,
    required String startDate,
    required String endDate,
    required String reason,
    int? studentId,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/leaves',
      data: {
        'leaveType': leaveType,
        'startDate': startDate,
        'endDate': endDate,
        'reason': reason,
        'studentId': ?studentId,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> updateLeaveStatus({
    required int schoolId,
    required int leaveId,
    required String status,
    String? reviewNote,
  }) async {
    final res = await _api.patch(
      '/schools/$schoolId/leaves/$leaveId',
      data: {
        'status': status,
        if (reviewNote != null && reviewNote.trim().isNotEmpty)
          'reviewNote': reviewNote.trim(),
      },
    );
    return _asMap(res['data']);
  }

  /// Salary slips are strictly blocked for student and parent roles.
  Future<List<Map<String, dynamic>>> fetchMySalarySlips({
    required int schoolId,
    required ContextType activeRole,
  }) async {
    if (!activeRole.isStaffWithSalary) {
      throw StateError('Unauthorized: salary slips are staff-only.');
    }
    final res = await _api.get('/schools/$schoolId/salary-slips/me');
    return _asMapList(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchClassTests({
    required int schoolId,
    int? classId,
    int? sectionId,
    int? studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/class-tests',
      queryParameters: {
        'classId': ?classId,
        'sectionId': ?sectionId,
        'studentId': ?studentId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> createClassTest({
    required int schoolId,
    required int academicYearId,
    required int classId,
    int? sectionId,
    required int subjectId,
    required String title,
    String? topic,
    required String testDate,
    required double maxMarks,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/class-tests',
      data: {
        'academicYearId': academicYearId,
        'classId': classId,
        'sectionId': ?sectionId,
        'subjectId': subjectId,
        'title': title,
        if (topic != null && topic.trim().isNotEmpty) 'topic': topic.trim(),
        'testDate': testDate,
        'maxMarks': maxMarks,
      },
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchProjects({
    required int schoolId,
    int? classId,
    int? sectionId,
    int? studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/projects',
      queryParameters: {
        'classId': ?classId,
        'sectionId': ?sectionId,
        'studentId': ?studentId,
      },
    );
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> createProject({
    required int schoolId,
    required int academicYearId,
    required int classId,
    int? sectionId,
    int? subjectId,
    required String title,
    required String description,
    required String dueDate,
    double? maxMarks,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/projects',
      data: {
        'academicYearId': academicYearId,
        'classId': classId,
        'sectionId': ?sectionId,
        'subjectId': ?subjectId,
        'title': title,
        'description': description,
        'dueDate': dueDate,
        'maxMarks': ?maxMarks,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> submitProject({
    required int schoolId,
    required int projectId,
    required int studentId,
    String? submissionText,
    String? externalUrl,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/academics/projects/$projectId/submit',
      data: {
        'studentId': studentId,
        if (submissionText != null && submissionText.trim().isNotEmpty)
          'submissionText': submissionText.trim(),
        if (externalUrl != null && externalUrl.trim().isNotEmpty)
          'externalUrl': externalUrl.trim(),
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> fetchStudentPerformance({
    required int schoolId,
    required int studentId,
  }) async {
    final res = await _api.get(
      '/schools/$schoolId/academics/students/$studentId/performance',
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchDriverTrips(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/transport/trips');
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> startDriverTrip({
    required int schoolId,
    required int routeId,
    required String tripType,
    double? latitude,
    double? longitude,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/transport/trips/start',
      data: {
        'routeId': routeId,
        'tripType': tripType,
        'latitude': ?latitude,
        'longitude': ?longitude,
      },
    );
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> endDriverTrip({
    required int schoolId,
    required int tripId,
    double? latitude,
    double? longitude,
  }) async {
    final res = await _api.post(
      '/schools/$schoolId/transport/trips/$tripId/end',
      data: {
        'latitude': ?latitude,
        'longitude': ?longitude,
      },
    );
    return _asMap(res['data']);
  }

  Future<List<Map<String, dynamic>>> fetchGateLogs(int schoolId) async {
    final res = await _api.get('/schools/$schoolId/gate-logs');
    return _asMapList(res['data']);
  }

  Future<Map<String, dynamic>> createGateLog({
    required int schoolId,
    required Map<String, dynamic> payload,
  }) async {
    final res = await _api.post('/schools/$schoolId/gate-logs', data: payload);
    return _asMap(res['data']);
  }

  Future<Map<String, dynamic>> submitAccountDeletionRequest({
    required String reason,
    required String confirmationText,
  }) async {
    final res = await _api.post(
      '/me/deletion-request',
      data: {
        'reason': reason,
        'confirmationText': confirmationText,
      },
    );
    return _asMap(res['data']);
  }

  static Map<String, dynamic> _asMap(dynamic data) {
    if (data is Map<String, dynamic>) return data;
    return const <String, dynamic>{};
  }

  static List<Map<String, dynamic>> _asMapList(dynamic data) {
    if (data is List) {
      return data.whereType<Map<String, dynamic>>().toList(growable: false);
    }
    return const <Map<String, dynamic>>[];
  }
}
