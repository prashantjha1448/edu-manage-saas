import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class AttendanceHistoryScreen extends ConsumerStatefulWidget {
  const AttendanceHistoryScreen({super.key});

  @override
  ConsumerState<AttendanceHistoryScreen> createState() =>
      _AttendanceHistoryScreenState();
}

class _AttendanceHistoryScreenState
    extends ConsumerState<AttendanceHistoryScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _data = const {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    final studentId = active?.targetStudentId;
    if (active == null || studentId == null) {
      setState(() {
        _loading = false;
        _error = 'No student profile selected.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    final fmt = DateFormat('yyyy-MM-dd');
    final now = DateTime.now();
    final from = now.subtract(const Duration(days: 30));

    try {
      final res =
          await ref.read(schoolRepositoryProvider).fetchStudentAttendanceHistory(
                schoolId: active.schoolId,
                studentId: studentId,
                fromDate: fmt.format(from),
                toDate: fmt.format(now),
              );
      if (!mounted) return;
      setState(() => _data = res);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final summary = (_data['summary'] as Map<String, dynamic>?) ?? const {};
    final records = (_data['records'] as List?)
            ?.whereType<Map<String, dynamic>>()
            .toList() ??
        const [];

    final total = (summary['total'] as num?)?.toInt() ?? 0;
    final present = (summary['present'] as num?)?.toInt() ?? 0;
    final absent = (summary['absent'] as num?)?.toInt() ?? 0;
    final late = (summary['late'] as num?)?.toInt() ?? 0;
    final percentage = total > 0 ? (present / total) * 100.0 : 0.0;

    return Scaffold(
      appBar: AppBar(title: const Text('Attendance Record (Last 30 Days)')),
      body: _loading
          ? const SkeletonListView(itemCount: 4)
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.all(16),
                    children: [
                      AttendanceProgressCard(
                        title: '30-Day Attendance Summary',
                        percentage: percentage,
                        presentCount: present,
                        totalCount: total,
                      ),
                      const SizedBox(height: 10),
                      Card(
                        child: Padding(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.spaceAround,
                            children: [
                              _StatChip(
                                label: 'Total',
                                value: '$total',
                                color: AppColors.primary,
                              ),
                              _StatChip(
                                label: 'Present',
                                value: '$present',
                                color: AppColors.success,
                              ),
                              _StatChip(
                                label: 'Absent',
                                value: '$absent',
                                color: AppColors.error,
                              ),
                              _StatChip(
                                label: 'Late',
                                value: '$late',
                                color: AppColors.warning,
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 14),
                      const AppSectionHeader(title: 'Daily Log'),
                      const SizedBox(height: 8),
                      if (records.isEmpty)
                        const EmptyStateView(
                          icon: Icons.how_to_reg_outlined,
                          title: 'No Attendance Records',
                          message: 'No attendance entries in the last 30 days.',
                        )
                      else
                        for (final r in records) ...[
                          Card(
                            child: ListTile(
                              title: Text(
                                '${r['attendance_date'] ?? ''}',
                                style: const TextStyle(fontWeight: FontWeight.w600),
                              ),
                              subtitle: Text((r['remarks'] as String?) ?? ''),
                              trailing: StatusBadge(
                                status: (r['status'] as String?) ?? 'present',
                              ),
                            ),
                          ),
                          const SizedBox(height: 8),
                        ],
                    ],
                  ),
                ),
    );
  }
}

class _StatChip extends StatelessWidget {
  const _StatChip({
    required this.label,
    required this.value,
    required this.color,
  });

  final String label;
  final String value;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: TextStyle(
            fontSize: 20,
            fontWeight: FontWeight.bold,
            color: color,
          ),
        ),
        Text(label, style: const TextStyle(fontSize: 12)),
      ],
    );
  }
}
