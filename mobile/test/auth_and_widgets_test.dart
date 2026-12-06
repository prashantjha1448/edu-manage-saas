import 'package:chh_school_mobile/core/config/app_config.dart';
import 'package:chh_school_mobile/core/models/user_models.dart';
import 'package:chh_school_mobile/core/state/auth_controller.dart';
import 'package:chh_school_mobile/features/auth/context_picker_screen.dart';
import 'package:chh_school_mobile/features/auth/login_screen.dart';
import 'package:chh_school_mobile/features/shared/salary_slips_screen.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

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
}
