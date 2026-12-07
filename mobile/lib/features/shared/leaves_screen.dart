import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class LeavesScreen extends ConsumerStatefulWidget {
  const LeavesScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<LeavesScreen> createState() => _LeavesScreenState();
}

class _LeavesScreenState extends ConsumerState<LeavesScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _leaves = const [];
  String _scope = 'mine';

  @override
  void initState() {
    super.initState();
    _loadLeaves();
  }

  Future<void> _loadLeaves() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await ref.read(schoolRepositoryProvider).fetchLeaves(
            active.schoolId,
            studentId: active.type == ContextType.parent
                ? active.targetStudentId
                : null,
            scope: _scope == 'students' ? 'students' : null,
          );
      if (!mounted) return;
      setState(() => _leaves = rows);
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _openApplyLeaveSheet() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;

    final reasonCtrl = TextEditingController();
    String leaveType = 'casual';
    DateTime startDate = DateTime.now();
    DateTime endDate = DateTime.now();
    final fmt = DateFormat('yyyy-MM-dd');

    final applied = await showAppBottomSheet<bool>(
      context: context,
      title: active.type == ContextType.parent
          ? 'Apply Student Leave (${active.student?.fullName ?? 'Child'})'
          : 'Apply for Leave',
      child: StatefulBuilder(
        builder: (ctx, setSheetState) => Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DropdownButtonFormField<String>(
              initialValue: leaveType,
              decoration: const InputDecoration(labelText: 'Leave Type'),
              items: const [
                DropdownMenuItem(value: 'casual', child: Text('Casual')),
                DropdownMenuItem(value: 'sick', child: Text('Sick')),
                DropdownMenuItem(value: 'earned', child: Text('Earned')),
                DropdownMenuItem(value: 'emergency', child: Text('Emergency')),
                DropdownMenuItem(value: 'other', child: Text('Other')),
              ],
              onChanged: (v) {
                if (v != null) setSheetState(() => leaveType = v);
              },
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: startDate,
                        firstDate: DateTime(2025),
                        lastDate: DateTime(2028),
                      );
                      if (picked != null) {
                        setSheetState(() {
                          startDate = picked;
                          if (endDate.isBefore(startDate)) endDate = startDate;
                        });
                      }
                    },
                    child: Text('From: ${fmt.format(startDate)}'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton(
                    onPressed: () async {
                      final picked = await showDatePicker(
                        context: ctx,
                        initialDate: endDate,
                        firstDate: startDate,
                        lastDate: DateTime(2028),
                      );
                      if (picked != null) {
                        setSheetState(() => endDate = picked);
                      }
                    },
                    child: Text('To: ${fmt.format(endDate)}'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: reasonCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Reason *'),
            ),
            const SizedBox(height: 14),
            FilledButton(
              onPressed: () async {
                if (reasonCtrl.text.trim().length < 3) return;
                try {
                  await ref.read(schoolRepositoryProvider).applyLeave(
                        schoolId: active.schoolId,
                        leaveType: leaveType,
                        startDate: fmt.format(startDate),
                        endDate: fmt.format(endDate),
                        reason: reasonCtrl.text.trim(),
                        studentId: active.type == ContextType.parent
                            ? active.targetStudentId
                            : null,
                      );
                  if (ctx.mounted) Navigator.of(ctx).pop(true);
                } on ApiException catch (e) {
                  if (ctx.mounted) {
                    ScaffoldMessenger.of(ctx)
                        .showSnackBar(SnackBar(content: Text(e.message)));
                  }
                }
              },
              child: const Text('Submit Request'),
            ),
          ],
        ),
      ),
    );
    if (applied == true) await _loadLeaves();
  }

  Future<void> _updateStatus(int leaveId, String status) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    final ok = await showAppConfirmDialog(
      context,
      title: '${status == 'approved' ? 'Approve' : status == 'rejected' ? 'Reject' : 'Cancel'} Leave Request',
      message: 'Confirm updating leave request #$leaveId to "$status"?',
      confirmLabel: status.toUpperCase(),
      destructive: status == 'rejected' || status == 'cancelled',
    );
    if (!ok) return;

    try {
      await ref.read(schoolRepositoryProvider).updateLeaveStatus(
            schoolId: active.schoolId,
            leaveId: leaveId,
            status: status,
          );
      await _loadLeaves();
    } on ApiException catch (e) {
      if (mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text(e.message)));
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;

    final body = Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 6),
          child: Row(
            children: [
              if (isTeacher) ...[
                ChoiceChip(
                  label: const Text('My Leaves'),
                  selected: _scope == 'mine',
                  onSelected: (_) {
                    setState(() => _scope = 'mine');
                    _loadLeaves();
                  },
                ),
                const SizedBox(width: 8),
                ChoiceChip(
                  label: const Text('Student Requests'),
                  selected: _scope == 'students',
                  onSelected: (_) {
                    setState(() => _scope = 'students');
                    _loadLeaves();
                  },
                ),
              ] else
                const Expanded(
                  child: Text(
                    'Leave Applications',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                ),
              const Spacer(),
              FilledButton.icon(
                onPressed: _openApplyLeaveSheet,
                icon: const Icon(Icons.add, size: 18),
                label: const Text('Apply'),
              ),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const SkeletonListView(itemCount: 4)
              : _error != null
                  ? ErrorRetryView(message: _error!, onRetry: _loadLeaves)
                  : _leaves.isEmpty
                      ? const EmptyStateView(
                          icon: Icons.event_available_outlined,
                          title: 'No Leave Requests',
                          message:
                              'Tap Apply to submit a leave application with date range.',
                        )
                      : RefreshIndicator(
                          onRefresh: _loadLeaves,
                          child: ListView.separated(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
                            itemCount: _leaves.length,
                            separatorBuilder: (_, _) =>
                                const SizedBox(height: 10),
                            itemBuilder: (_, i) {
                              final l = _leaves[i];
                              final status = (l['status'] ?? 'pending')
                                  .toString()
                                  .toLowerCase();
                              final leaveId = (l['id'] as num).toInt();
                              final canTeacherReview = isTeacher &&
                                  l['student_id'] != null &&
                                  status == 'pending';

                              return Card(
                                child: Padding(
                                  padding: const EdgeInsets.all(14),
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Row(
                                        children: [
                                          Expanded(
                                            child: Text(
                                              '${(l['leave_type'] ?? 'leave').toString().toUpperCase()}${l['applicant_name'] != null ? ' • ${l['applicant_name']}' : ''}',
                                              style: const TextStyle(
                                                fontWeight: FontWeight.w700,
                                                fontSize: 14,
                                              ),
                                            ),
                                          ),
                                          StatusBadge(status: status),
                                        ],
                                      ),
                                      const SizedBox(height: 4),
                                      Text(
                                        '${l['start_date'] ?? ''} → ${l['end_date'] ?? ''}',
                                        style: const TextStyle(
                                            fontSize: 12,
                                            color: AppColors.muted),
                                      ),
                                      const SizedBox(height: 6),
                                      Text(
                                        (l['reason'] ?? '').toString(),
                                        style: const TextStyle(fontSize: 13),
                                      ),
                                      if (canTeacherReview) ...[
                                        const SizedBox(height: 10),
                                        Row(
                                          children: [
                                            FilledButton(
                                              onPressed: () => _updateStatus(
                                                  leaveId, 'approved'),
                                              child: const Text('Approve'),
                                            ),
                                            const SizedBox(width: 8),
                                            OutlinedButton(
                                              onPressed: () => _updateStatus(
                                                  leaveId, 'rejected'),
                                              child: const Text('Reject'),
                                            ),
                                          ],
                                        ),
                                      ] else if (status == 'pending' &&
                                          !isTeacher) ...[
                                        const SizedBox(height: 8),
                                        TextButton(
                                          onPressed: () => _updateStatus(
                                              leaveId, 'cancelled'),
                                          child: const Text('Cancel Request'),
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                              );
                            },
                          ),
                        ),
        ),
      ],
    );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Leave Requests')),
      body: body,
    );
  }
}
