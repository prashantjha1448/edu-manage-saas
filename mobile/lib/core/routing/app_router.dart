import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import '../../features/auth/context_picker_screen.dart';
import '../../features/auth/login_screen.dart';
import '../../features/compliance/account_deletion_screen.dart';
import '../../features/compliance/privacy_policy_screen.dart';
import '../../features/compliance/terms_screen.dart';
import '../../features/driver/driver_dashboard.dart';
import '../../features/guard/guard_dashboard.dart';
import '../../features/parent/parent_dashboard.dart';
import '../../features/shared/academics_hub_screen.dart';
import '../../features/shared/announcements_screen.dart';
import '../../features/shared/calendar_holidays_screen.dart';
import '../../features/shared/feed_notifications_screen.dart';
import '../../features/shared/leaves_screen.dart';
import '../../features/shared/profile_settings_screen.dart';
import '../../features/shared/salary_slips_screen.dart';
import '../../features/student/attendance_history_screen.dart';
import '../../features/student/class_tests_screen.dart';
import '../../features/student/exam_results_screen.dart';
import '../../features/student/fees_payment_screen.dart';
import '../../features/student/projects_screen.dart';
import '../../features/student/student_dashboard.dart';
import '../../features/student/subjects_screen.dart';
import '../../features/student/timetable_screen.dart';
import '../../features/student/transport_info_screen.dart';
import '../../features/teacher/attendance_mark_screen.dart';
import '../../features/teacher/homework_manage_screen.dart';
import '../../features/teacher/marks_entry_screen.dart';
import '../../features/teacher/teacher_dashboard.dart';
import '../models/user_models.dart';
import '../state/auth_controller.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  _RouterRefreshNotifier(Ref ref) {
    ref.listen<AsyncValue<AuthState>>(
      authControllerProvider,
      (_, _) => notifyListeners(),
    );
  }
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier(ref);

  return GoRouter(
    initialLocation: '/login',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final authAsync = ref.read(authControllerProvider);
      final auth = authAsync.value;
      final loc = state.matchedLocation;
      final isLegal = loc.startsWith('/legal');

      if (isLegal) return null;

      if (auth == null || !auth.isInitialized) {
        if (authAsync.hasError && !authAsync.isLoading) {
          return loc == '/login' ? null : '/login';
        }
        return loc == '/splash' ? null : '/splash';
      }

      if (!auth.isAuthenticated) {
        return loc == '/login' ? null : '/login';
      }

      final active = auth.activeContext;
      if (active == null) {
        return loc == '/contexts' ? null : '/contexts';
      }

      final home = homePathForContext(active.type);
      if (loc == '/login' || loc == '/splash' || loc == '/contexts') {
        return home;
      }

      // Role-isolated route guards (prevent client-side privilege escalation)
      if ((loc == '/teacher' ||
              loc == '/teacher/attendance' ||
              loc == '/teacher/marks') &&
          active.type != ContextType.teacher) {
        return home;
      }
      if (loc == '/staff/salary' && !active.type.isStaffWithSalary) {
        return home;
      }
      if (loc == '/guard' && active.type != ContextType.guard) {
        return home;
      }
      if (loc == '/driver' && active.type != ContextType.driver) {
        return home;
      }
      if (loc == '/student' && active.type != ContextType.student) {
        return home;
      }
      if (loc == '/parent' && active.type != ContextType.parent) {
        return home;
      }

      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, _) => const Scaffold(
          body: Center(child: CircularProgressIndicator()),
        ),
      ),
      GoRoute(
        path: '/login',
        builder: (_, _) => const LoginScreen(),
      ),
      GoRoute(
        path: '/contexts',
        builder: (_, _) => const ContextPickerScreen(),
      ),
      GoRoute(
        path: '/teacher',
        builder: (_, _) => const TeacherDashboard(),
      ),
      GoRoute(
        path: '/teacher/attendance',
        builder: (_, _) => const AttendanceMarkScreen(),
      ),
      GoRoute(
        path: '/teacher/homework',
        builder: (_, _) => const HomeworkManageScreen(),
      ),
      GoRoute(
        path: '/teacher/marks',
        builder: (_, _) => const MarksEntryScreen(),
      ),
      GoRoute(
        path: '/student',
        builder: (_, _) => const StudentDashboard(),
      ),
      GoRoute(
        path: '/parent',
        builder: (_, _) => const ParentDashboard(),
      ),
      GoRoute(
        path: '/guard',
        builder: (_, _) => const GuardDashboard(),
      ),
      GoRoute(
        path: '/driver',
        builder: (_, _) => const DriverDashboard(),
      ),
      GoRoute(
        path: '/academics/timetable',
        builder: (_, _) => const TimetableScreen(),
      ),
      GoRoute(
        path: '/academics/hub',
        builder: (_, _) => const AcademicsHubScreen(),
      ),
      GoRoute(
        path: '/academics/subjects',
        builder: (_, _) => const SubjectsScreen(),
      ),
      GoRoute(
        path: '/academics/class-tests',
        builder: (_, _) => const ClassTestsScreen(),
      ),
      GoRoute(
        path: '/academics/projects',
        builder: (_, _) => const ProjectsScreen(),
      ),
      GoRoute(
        path: '/shared/announcements',
        builder: (_, _) => const AnnouncementsScreen(),
      ),
      GoRoute(
        path: '/student/attendance',
        builder: (_, _) => const AttendanceHistoryScreen(),
      ),
      GoRoute(
        path: '/student/results',
        builder: (_, _) => const ExamResultsScreen(),
      ),
      GoRoute(
        path: '/student/fees',
        builder: (_, _) => const FeesPaymentScreen(),
      ),
      GoRoute(
        path: '/student/transport',
        builder: (_, _) => const TransportInfoScreen(),
      ),
      GoRoute(
        path: '/staff/leaves',
        builder: (_, _) => const LeavesScreen(),
      ),
      GoRoute(
        path: '/staff/salary',
        builder: (_, _) => const SalarySlipsScreen(),
      ),
      GoRoute(
        path: '/shared/calendar',
        builder: (_, _) => const CalendarHolidaysScreen(),
      ),
      GoRoute(
        path: '/shared/feed',
        builder: (_, _) => const FeedNotificationsScreen(),
      ),
      GoRoute(
        path: '/shared/settings',
        builder: (_, _) => const ProfileSettingsScreen(),
      ),
      GoRoute(
        path: '/legal/privacy',
        builder: (_, _) => const PrivacyPolicyScreen(),
      ),
      GoRoute(
        path: '/legal/terms',
        builder: (_, _) => const TermsScreen(),
      ),
      GoRoute(
        path: '/legal/deletion',
        builder: (_, _) => const AccountDeletionScreen(),
      ),
    ],
  );
});

String homePathForContext(ContextType type) {
  switch (type) {
    case ContextType.teacher:
      return '/teacher';
    case ContextType.student:
      return '/student';
    case ContextType.parent:
      return '/parent';
    case ContextType.guard:
      return '/guard';
    case ContextType.driver:
      return '/driver';
  }
}
