import 'package:chh_school_mobile/core/config/app_config.dart';
import 'package:chh_school_mobile/core/models/user_models.dart';
import 'package:chh_school_mobile/core/network/api_client.dart';
import 'package:chh_school_mobile/core/routing/app_router.dart';
import 'package:chh_school_mobile/core/security/secure_storage.dart';
import 'package:chh_school_mobile/data/school_repository.dart';
import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('AppContext & Role Isolation', () {
    test('parses all five authorized mobile roles and rejects admin', () {
      final contexts = [
        {
          'type': 'teacher',
          'contextId': 11,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
          'employeeCode': 'TCH-DEMO-01',
        },
        {
          'type': 'student',
          'contextId': 21,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
          'scholarNumber': 'SCH-DEMO-01',
          'fullName': 'Aarav Demo Student',
        },
        {
          'type': 'parent',
          'contextId': 22,
          'parentId': 5,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
          'student': {
            'id': 22,
            'scholarNumber': 'SCH-DEMO-02',
            'fullName': 'Ananya Demo Child',
            'relationship': 'mother',
            'isPrimaryContact': true,
            'canPickup': true,
          },
        },
        {
          'type': 'guard',
          'contextId': 31,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
          'employeeCode': 'GRD-DEMO-01',
          'fullName': 'Ramesh Demo Guard',
        },
        {
          'type': 'driver',
          'contextId': 41,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
          'employeeCode': 'DRV-DEMO-01',
          'fullName': 'Suresh Demo Driver',
        },
      ].map(AppContext.fromJson).toList();

      expect(contexts.length, 5);
      expect(contexts[2].targetStudentId, 22);
      expect(homePathForContext(ContextType.teacher), '/teacher');
      expect(homePathForContext(ContextType.student), '/student');
      expect(homePathForContext(ContextType.parent), '/parent');
      expect(homePathForContext(ContextType.guard), '/guard');
      expect(homePathForContext(ContextType.driver), '/driver');

      expect(
        () => AppContext.fromJson({
          'type': 'admin',
          'contextId': 1,
          'schoolId': 1,
          'schoolCode': 'CHH-DEMO',
          'schoolName': 'CHH Public School',
        }),
        throwsFormatException,
      );
    });

    test('blocks salary access for student and parent roles', () async {
      expect(ContextType.teacher.isStaffWithSalary, isTrue);
      expect(ContextType.guard.isStaffWithSalary, isTrue);
      expect(ContextType.driver.isStaffWithSalary, isTrue);
      expect(ContextType.student.isStaffWithSalary, isFalse);
      expect(ContextType.parent.isStaffWithSalary, isFalse);

      final api = ApiClient(
        config: const AppConfig(
          environment: AppEnvironment.development,
          apiBaseUrl: 'http://10.0.2.2:8000/api/v1',
          privacyPolicyUrl: 'https://chhschool.edu.in/legal/privacy-policy.html',
          termsUrl: 'https://chhschool.edu.in/legal/terms.html',
          accountDeletionUrl:
              'https://chhschool.edu.in/legal/account-deletion.html',
          razorpayKeyId: '',
        ),
        storage: SecureStorageService(),
      );
      final repo = SchoolRepository(api);

      await expectLater(
        () => repo.fetchMySalarySlips(
          schoolId: 1,
          activeRole: ContextType.student,
        ),
        throwsStateError,
      );
      await expectLater(
        () => repo.fetchMySalarySlips(
          schoolId: 1,
          activeRole: ContextType.parent,
        ),
        throwsStateError,
      );
    });

    test('maps Dio exceptions including 404 pending endpoints and 429 lockouts', () {
      final req = RequestOptions(path: '/test');
      final pending = ApiClient.mapDioException(
        DioException(
          requestOptions: req,
          type: DioExceptionType.badResponse,
          response: Response(
            requestOptions: req,
            statusCode: 404,
            data: {'message': 'Route not found'},
          ),
        ),
      );
      expect(pending.isEndpointPending, isTrue);
      expect(pending.statusCode, 404);

      final locked = ApiClient.mapDioException(
        DioException(
          requestOptions: req,
          type: DioExceptionType.badResponse,
          response: Response(
            requestOptions: req,
            statusCode: 429,
            data: {'message': 'Account locked'},
          ),
        ),
      );
      expect(locked.isRateLimited, isTrue);
      expect(locked.message, 'Account locked');
    });
  });
}
