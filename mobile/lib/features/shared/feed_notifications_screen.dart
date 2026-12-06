import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/security/permission_service.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../data/school_repository.dart';

class FeedNotificationsScreen extends ConsumerStatefulWidget {
  const FeedNotificationsScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<FeedNotificationsScreen> createState() =>
      _FeedNotificationsScreenState();
}

class _FeedNotificationsScreenState
    extends ConsumerState<FeedNotificationsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _notifications = const [];
  List<Map<String, dynamic>> _feed = const [];
  List<Map<String, dynamic>> _announcements = const [];

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 2, vsync: this);
    _loadData();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    final repo = ref.read(schoolRepositoryProvider);
    try {
      final ann = await repo.fetchSchoolAnnouncements(active.schoolId);
      List<Map<String, dynamic>> notifs = const [];
      List<Map<String, dynamic>> feed = const [];
      try {
        notifs = await repo.fetchNotifications(schoolId: active.schoolId);
        feed = await repo.fetchSocialFeed(schoolId: active.schoolId);
      } on ApiException catch (e) {
        // Gracefully fall back to PostgreSQL announcements if Mongo feed is offline (503)
        if (e.statusCode != 503) rethrow;
      }
      if (!mounted) return;
      setState(() {
        _announcements = ann;
        _notifications = notifs;
        _feed = feed;
      });
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _markRead(String id) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    try {
      await ref
          .read(schoolRepositoryProvider)
          .markNotificationRead(schoolId: active.schoolId, notificationId: id);
      await _loadData();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _toggleLike(String postId) async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    try {
      await ref
          .read(schoolRepositoryProvider)
          .toggleFeedPostLike(schoolId: active.schoolId, postId: postId);
      await _loadData();
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  Future<void> _showBroadcastDialog() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null || active.type != ContextType.teacher) return;
    final titleCtrl = TextEditingController();
    final bodyCtrl = TextEditingController();

    final sent = await showAppBottomSheet<bool>(
      context: context,
      title: 'Send School Announcement',
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          TextField(
            controller: titleCtrl,
            decoration: const InputDecoration(labelText: 'Title *'),
          ),
          const SizedBox(height: 10),
          TextField(
            controller: bodyCtrl,
            maxLines: 3,
            decoration: const InputDecoration(labelText: 'Message *'),
          ),
          const SizedBox(height: 14),
          FilledButton(
            onPressed: () async {
              try {
                await ref.read(schoolRepositoryProvider).broadcastNotification(
                      schoolId: active.schoolId,
                      title: titleCtrl.text.trim(),
                      body: bodyCtrl.text.trim(),
                      category: 'announcement',
                      targetRoles: const ['student', 'parent'],
                    );
                if (mounted) Navigator.of(context).pop(true);
              } on ApiException catch (e) {
                if (mounted) {
                  ScaffoldMessenger.of(context)
                      .showSnackBar(SnackBar(content: Text(e.message)));
                }
              }
            },
            child: const Text('Broadcast'),
          ),
        ],
      ),
    );
    if (sent == true) await _loadData();
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;

    final body = Column(
      children: [
        Container(
          color: AppColors.surface,
          child: Row(
            children: [
              Expanded(
                child: TabBar(
                  controller: _tabCtrl,
                  tabs: const [
                    Tab(text: 'Notifications'),
                    Tab(text: 'Announcements'),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Enable Push Alerts',
                icon: const Icon(Icons.notifications_active_outlined),
                onPressed: () async {
                  final granted = await PermissionService
                      .requestNotificationsWithRationale(context);
                  if (!context.mounted) return;
                  ScaffoldMessenger.of(context).showSnackBar(
                    SnackBar(
                      content: Text(
                        granted
                            ? 'Notification alerts enabled.'
                            : 'Alerts remain accessible in this inbox.',
                      ),
                    ),
                  );
                },
              ),
              if (isTeacher)
                IconButton(
                  tooltip: 'Broadcast Announcement',
                  icon: const Icon(Icons.campaign_outlined),
                  onPressed: _showBroadcastDialog,
                ),
            ],
          ),
        ),
        Expanded(
          child: _loading
              ? const SkeletonListView(itemCount: 4)
              : _error != null
                  ? ErrorRetryView(message: _error!, onRetry: _loadData)
                  : TabBarView(
                      controller: _tabCtrl,
                      children: [
                        RefreshIndicator(
                          onRefresh: _loadData,
                          child: _notifications.isEmpty && _announcements.isEmpty
                              ? const EmptyStateView(
                                  icon: Icons.notifications_none_outlined,
                                  title: 'All Caught Up',
                                  message:
                                      'School notifications and reminders will appear here.',
                                )
                              : ListView(
                                  padding: const EdgeInsets.all(16),
                                  children: [
                                    for (final n in _notifications) ...[
                                      Card(
                                        child: ListTile(
                                          leading: Icon(
                                            n['isRead'] == true
                                                ? Icons.mark_email_read_outlined
                                                : Icons.notifications_active_outlined,
                                            color: n['isRead'] == true
                                                ? AppColors.muted
                                                : AppColors.primary,
                                          ),
                                          title: Text(
                                            (n['title'] as String?) ??
                                                'Notification',
                                            style: TextStyle(
                                              fontWeight: n['isRead'] == true
                                                  ? FontWeight.w500
                                                  : FontWeight.w700,
                                            ),
                                          ),
                                          subtitle:
                                              Text((n['body'] as String?) ?? ''),
                                          trailing: n['isRead'] == true
                                              ? null
                                              : TextButton(
                                                  onPressed: () => _markRead(
                                                    n['_id'].toString(),
                                                  ),
                                                  child: const Text('Read'),
                                                ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                    ],
                                    for (final a in _announcements) ...[
                                      Card(
                                        child: ListTile(
                                          leading: const Icon(
                                            Icons.campaign_outlined,
                                            color: AppColors.primary,
                                          ),
                                          title: Text(
                                            (a['title'] as String?) ?? 'Notice',
                                            style: const TextStyle(
                                                fontWeight: FontWeight.w600),
                                          ),
                                          subtitle:
                                              Text((a['body'] as String?) ?? ''),
                                          trailing: StatusBadge(
                                            status: (a['category'] ?? 'notice')
                                                .toString(),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                    ],
                                  ],
                                ),
                        ),
                        RefreshIndicator(
                          onRefresh: _loadData,
                          child: _feed.isEmpty && _announcements.isEmpty
                              ? const EmptyStateView(
                                  icon: Icons.campaign_outlined,
                                  title: 'No Announcements Yet',
                                  message:
                                      'Published school notices and circulars will appear here.',
                                )
                              : ListView(
                                  padding: const EdgeInsets.all(16),
                                  children: [
                                    for (final post in _feed) ...[
                                      Card(
                                        child: Padding(
                                          padding: const EdgeInsets.all(14),
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Text(
                                                (post['title'] as String?) ?? '',
                                                style: const TextStyle(
                                                  fontWeight: FontWeight.w700,
                                                  fontSize: 15,
                                                ),
                                              ),
                                              const SizedBox(height: 4),
                                              Text(
                                                'By ${(post['authorName'] as String?) ?? 'School'}',
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                  color: AppColors.muted,
                                                ),
                                              ),
                                              const SizedBox(height: 8),
                                              Text((post['content'] as String?) ??
                                                  ''),
                                              const SizedBox(height: 6),
                                              Align(
                                                alignment: Alignment.centerRight,
                                                child: TextButton.icon(
                                                  onPressed: () => _toggleLike(
                                                    post['_id'].toString(),
                                                  ),
                                                  icon: const Icon(
                                                    Icons.thumb_up_outlined,
                                                    size: 16,
                                                  ),
                                                  label: Text(
                                                    '${(post['likedByUserIds'] as List?)?.length ?? 0}',
                                                  ),
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                    ],
                                    for (final a in _announcements) ...[
                                      Card(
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
                                                      (a['title'] as String?) ??
                                                          '',
                                                      style: const TextStyle(
                                                        fontWeight:
                                                            FontWeight.w700,
                                                        fontSize: 15,
                                                      ),
                                                    ),
                                                  ),
                                                  StatusBadge(
                                                    status:
                                                        (a['category'] ?? 'event')
                                                            .toString(),
                                                  ),
                                                ],
                                              ),
                                              const SizedBox(height: 6),
                                              Text(
                                                (a['body'] as String?) ?? '',
                                                style: const TextStyle(
                                                    color: AppColors.muted),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ),
                                      const SizedBox(height: 8),
                                    ],
                                  ],
                                ),
                        ),
                      ],
                    ),
        ),
      ],
    );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Alerts & School Feed')),
      body: body,
    );
  }
}
