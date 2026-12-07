import 'package:chh_school_mobile/core/config/app_config.dart';
import 'package:chh_school_mobile/core/models/user_models.dart';
import 'package:chh_school_mobile/core/network/api_client.dart';
import 'package:chh_school_mobile/core/security/secure_storage.dart';
import 'package:chh_school_mobile/core/state/auth_controller.dart';
import 'package:chh_school_mobile/data/school_repository.dart';
import 'package:chh_school_mobile/features/auth/context_picker_screen.dart';
import 'package:chh_school_mobile/features/auth/login_screen.dart';
import 'package:chh_school_mobile/features/parent/parent_dashboard.dart';
import 'package:chh_school_mobile/features/shared/salary_slips_screen.dart';
import 'package:chh_school_mobile/features/student/student_dashboard.dart';
import 'package:chh_school_mobile/features/teacher/teacher_dashboard.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

class _FakeSchoolRepository extends SchoolRepository {
  _FakeSchoolRepository()
      : super(
          ApiClient(
            config: const AppConfig(
              environment: AppEnvironment.development,
              apiBaseUrl: 'http://127.0.0.1:8000/api/v1',
              privacyPolicyUrl: 'https://chhschool.edu.in/legal/privacy-policy.html',
              termsUrl: 'https://chhschool.edu.in/legal/terms.html',
              accountDeletionUrl:
                  'https://chhschool.edu.in/legal/account-deletion.html',
              razorpayKeyId: '',
            ),
            storage: SecureStorageService(),
          ),
        );

  @override
  Future<Map<String, dynamic>> fetchStudentAttendanceHistory({
    required int schoolId,
    required int studentId,
    required String fromDate,
    required String toDate,
  }) async =>
      {
        'summary': {'total': 20, 'present': 18, 'absent': 2, 'late': 0},
        'records': [],
      };

  @override
  Future<Map<String, dynamic>> fetchStudentFeeLedger({
    required int schoolId,
    required int studentId,
  }) async =>
      {'totalDuePaise': 250000, 'invoices': []};

  @override
  Future<List<Map<String, dynamic>>> fetchHomework({
    required int schoolId,
    required int classId,
    int? sectionId,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchClassTests({
    required int schoolId,
    int? classId,
    int? sectionId,
    int? studentId,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchSchoolAnnouncements(int schoolId) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchCalendarEvents({
    required int schoolId,
    String? fromDate,
    String? toDate,
  }) async =>
      [];

  @override
  Future<Map<String, dynamic>> fetchStudentLoginEligibility({
    required int schoolId,
    required int studentId,
  }) async =>
      {'eligible': true, 'reason': 'Class 5+'};

  @override
  Future<List<Map<String, dynamic>>> fetchNotifications({
    required int schoolId,
    bool unreadOnly = false,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchTeacherTimetable(int schoolId) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchClassSubjects(
    int schoolId, {
    int? academicYearId,
    int? classId,
    bool mine = false,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchLeaves(
    int schoolId, {
    int? studentId,
    String? scope,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchMySalarySlips({
    required int schoolId,
    required ContextType activeRole,
  }) async =>
      [];

  @override
  Future<Map<String, dynamic>> fetchStudentPerformance({
    required int schoolId,
    required int studentId,
  }) async =>
      {
        'exams': {'percentage': 88.5},
        'classTests': {'percentage': 90.0},
      };

  @override
  Future<List<Map<String, dynamic>>> fetchSchoolExams(
    int schoolId, {
    int? academicYearId,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchProjects({
    required int schoolId,
    int? classId,
    int? sectionId,
    int? studentId,
  }) async =>
      [];

  @override
  Future<List<Map<String, dynamic>>> fetchClasses(int schoolId) async => [];

  @override
  Future<List<Map<String, dynamic>>> fetchSubjects(int schoolId) async => [];

  @override
  Future<List<Map<String, dynamic>>> fetchAcademicYears(int schoolId) async =>
      [];

  @override
  Future<Map<String, dynamic>> fetchMyProfile() async => {'name': 'Demo User'};
}

class _FakeAuthController extends AuthController {
  _FakeAuthController(this._initialState);
  final AuthState _initialState;
  AppContext? selectedContext;

  @override
  Future<AuthState> build() async => _initialState;

  @override
  Future<void> selectContext(AppContext context) async {
    selectedContext = context;
    state = AsyncData(_initialState.copyWith(activeContext: context));
  }
}

void main() {
  testWidgets('LoginScreen validates empty credentials and exposes legal links',
      (tester) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          appConfigProvider.overrideWithValue(
            const AppConfig(
              environment: AppEnvironment.production,
              apiBaseUrl: 'https://api.chhschool.edu.in/api/v1',
              privacyPolicyUrl: 'https://chhschool.edu.in/legal/privacy-policy.html',
              termsUrl: 'https://chhschool.edu.in/legal/terms.html',
              accountDeletionUrl:
                  'https://chhschool.edu.in/legal/account-deletion.html',
              razorpayKeyId: '',
            ),
          ),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(isInitialized: true, isAuthenticated: false),
            ),
          ),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('CHH School Connect'), findsOneWidget);
    expect(find.text('Privacy Policy'), findsOneWidget);
    expect(find.text('Account Deletion'), findsOneWidget);

    await tester.tap(find.text('Sign In'));
    await tester.pump();
    expect(find.text('Enter your email, phone, or school ID'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
  });

  testWidgets('ContextPickerScreen lists dual Teacher + Parent multi-child roles',
      (tester) async {
    const teacherCtx = AppContext(
      type: ContextType.teacher,
      contextId: 10,
      schoolId: 1,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School',
      employeeCode: 'TCH-DEMO-02',
      fullName: 'Meera Dual',
    );
    const childCtx = AppContext(
      type: ContextType.parent,
      contextId: 22,
      parentId: 5,
      schoolId: 1,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School',
      student: LinkedChild(
        id: 22,
        scholarNumber: 'SCH-DEMO-02',
        fullName: 'Ananya Demo Child',
        relationship: 'mother',
        isPrimaryContact: true,
        canPickup: true,
      ),
    );

    final fakeAuth = _FakeAuthController(
      const AuthState(
        isInitialized: true,
        isAuthenticated: true,
        user: UserSummary(id: 5, name: 'Meera Dual'),
        contexts: [teacherCtx, childCtx],
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [authControllerProvider.overrideWith(() => fakeAuth)],
        child: const MaterialApp(home: ContextPickerScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.textContaining('Teacher • Meera Dual'), findsOneWidget);
    expect(find.textContaining('Parent • Ananya Demo Child'), findsOneWidget);

    await tester.tap(find.textContaining('Parent • Ananya Demo Child'));
    await tester.pumpAndSettle();
    expect(fakeAuth.selectedContext?.identityKey, childCtx.identityKey);
  });

  testWidgets('SalarySlipsScreen denies student context at UI boundary',
      (tester) async {
    const studentCtx = AppContext(
      type: ContextType.student,
      contextId: 21,
      schoolId: 1,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School',
      scholarNumber: 'SCH-DEMO-01',
      fullName: 'Aarav Demo Student',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: true,
                user: UserSummary(id: 3, name: 'Aarav Demo Student'),
                contexts: [studentCtx],
                activeContext: studentCtx,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: SalarySlipsScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(
      find.text('Access denied: Salary slips are restricted to school staff.'),
      findsOneWidget,
    );
  });

  testWidgets('LoginScreen shows 2FA OTP step with devOtp fill in dev and hides in prod',
      (tester) async {
    const challenge = MobileMfaChallenge(
      mfaToken: 'mfa-123',
      channel: 'email',
      expiresInSeconds: 600,
      devOtp: '654321',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          appConfigProvider.overrideWithValue(
            const AppConfig(
              environment: AppEnvironment.development,
              apiBaseUrl: 'http://127.0.0.1:8000/api/v1',
              privacyPolicyUrl: 'https://chhschool.edu.in/legal/privacy-policy.html',
              termsUrl: 'https://chhschool.edu.in/legal/terms.html',
              accountDeletionUrl:
                  'https://chhschool.edu.in/legal/account-deletion.html',
              razorpayKeyId: '',
            ),
          ),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: false,
                mfaChallenge: challenge,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Verify Login OTP'), findsOneWidget);
    expect(find.text('Dev OTP: 654321'), findsOneWidget);

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          appConfigProvider.overrideWithValue(
            const AppConfig(
              environment: AppEnvironment.production,
              apiBaseUrl: 'https://api.chhschool.edu.in/api/v1',
              privacyPolicyUrl: 'https://chhschool.edu.in/legal/privacy-policy.html',
              termsUrl: 'https://chhschool.edu.in/legal/terms.html',
              accountDeletionUrl:
                  'https://chhschool.edu.in/legal/account-deletion.html',
              razorpayKeyId: '',
            ),
          ),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: false,
                mfaChallenge: challenge,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: LoginScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.text('Dev OTP: 654321'), findsNothing);
  });

  testWidgets('Role dashboards render compact header & 5 bottom navigation destinations',
      (tester) async {
    final repo = _FakeSchoolRepository();

    const parentCtx = AppContext(
      type: ContextType.parent,
      contextId: 22,
      parentId: 5,
      schoolId: 11,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School (Demo)',
      student: LinkedChild(
        id: 22,
        scholarNumber: 'SCH-02',
        fullName: 'Ananya Demo',
        relationship: 'mother',
        isPrimaryContact: true,
        canPickup: true,
        className: 'Class 8',
        sectionName: 'A',
      ),
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          schoolRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: true,
                user: UserSummary(id: 5, name: 'Meera Parent'),
                contexts: [parentCtx],
                activeContext: parentCtx,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: ParentDashboard()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.byType(NavigationBar), findsOneWidget);
    expect(find.text('Fees'), findsOneWidget);
    expect(find.text('90.0%'), findsOneWidget);

    const teacherCtx = AppContext(
      type: ContextType.teacher,
      contextId: 10,
      schoolId: 11,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School (Demo)',
      employeeCode: 'TCH-02',
      fullName: 'Meera Teacher',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          schoolRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: true,
                user: UserSummary(id: 5, name: 'Meera Teacher'),
                contexts: [teacherCtx],
                activeContext: teacherCtx,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: TeacherDashboard()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Classes'), findsOneWidget);
    expect(find.text('Leave'), findsOneWidget);

    const studentCtx = AppContext(
      type: ContextType.student,
      contextId: 21,
      schoolId: 11,
      schoolCode: 'CHH-DEMO',
      schoolName: 'CHH Public School (Demo)',
      scholarNumber: 'SCH-01',
      fullName: 'Aarav Student',
      className: 'Class 9',
      sectionName: 'B',
    );

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          schoolRepositoryProvider.overrideWithValue(repo),
          authControllerProvider.overrideWith(
            () => _FakeAuthController(
              const AuthState(
                isInitialized: true,
                isAuthenticated: true,
                user: UserSummary(id: 3, name: 'Aarav Student'),
                contexts: [studentCtx],
                activeContext: studentCtx,
              ),
            ),
          ),
        ],
        child: const MaterialApp(home: StudentDashboard()),
      ),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 250));
    expect(find.text('Timetable'), findsOneWidget);
    expect(find.text('Results'), findsOneWidget);
  });
}
