import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class SalarySlipsScreen extends ConsumerStatefulWidget {
  const SalarySlipsScreen({super.key});

  @override
  ConsumerState<SalarySlipsScreen> createState() => _SalarySlipsScreenState();
}

class _SalarySlipsScreenState extends ConsumerState<SalarySlipsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _slips = const [];

  @override
  void initState() {
    super.initState();
    _loadSlips();
  }

  Future<void> _loadSlips() async {
    final auth = await ref.read(authControllerProvider.future);
    final active = auth.activeContext;
    if (active == null) {
      if (mounted) {
        setState(() {
          _loading = false;
          _error = 'No active profile selected.';
        });
      }
      return;
    }

    if (!active.type.isStaffWithSalary) {
      setState(() {
        _loading = false;
        _error = 'Access denied: Salary slips are restricted to school staff.';
      });
      return;
    }

    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref.read(schoolRepositoryProvider).fetchMySalarySlips(
            schoolId: active.schoolId,
            activeRole: active.type,
          );
      if (!mounted) return;
      setState(() => _slips = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return SecureScreenGuard(
      child: Scaffold(
        appBar: AppBar(title: const Text('My Salary Slips')),
        body: _loading
            ? const SkeletonListView(itemCount: 3)
            : _error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Card(
                        color: AppColors.errorSoft,
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Text(
                            _error!,
                            textAlign: TextAlign.center,
                            style: const TextStyle(
                              color: AppColors.error,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ),
                    ),
                  )
                : _slips.isEmpty
                    ? EmptyStateView(
                        icon: Icons.receipt_long_outlined,
                        title: 'No Salary Slips Issued',
                        message:
                            'Monthly payroll slips issued by your school will appear here.',
                        actionLabel: 'Refresh',
                        onAction: _loadSlips,
                      )
                    : RefreshIndicator(
                        onRefresh: _loadSlips,
                        child: ListView.separated(
                          padding: const EdgeInsets.all(16),
                          itemCount: _slips.length,
                          separatorBuilder: (_, _) =>
                              const SizedBox(height: 10),
                          itemBuilder: (_, i) {
                            final slip = _slips[i];
                            return Card(
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Row(
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.all(10),
                                      decoration: BoxDecoration(
                                        color: AppColors.primarySoft,
                                        borderRadius: BorderRadius.circular(12),
                                      ),
                                      child: const Icon(
                                        Icons.receipt_long_outlined,
                                        color: AppColors.primary,
                                      ),
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${slip['salary_month']}/${slip['salary_year']} • ${slip['slip_number'] ?? ''}',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            'Net Pay: ${formatInrPaise((slip['net_paise'] as num?) ?? 0)}',
                                            style: const TextStyle(
                                              fontSize: 13,
                                              color: AppColors.ink,
                                              fontWeight: FontWeight.w600,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    StatusBadge(
                                      status:
                                          (slip['status'] ?? 'issued')
                                              .toString(),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      ),
      ),
    );
  }
}
