import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/models/user_models.dart';
import '../../core/network/api_exception.dart';
import '../../core/security/permission_service.dart';
import '../../core/state/auth_controller.dart';
import '../../data/school_repository.dart';

class FeedNotificationsScreen extends ConsumerStatefulWidget {
  const FeedNotificationsScreen({super.key});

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
    try {
      final repo = ref.read(schoolRepositoryProvider);
      final results = await Future.wait([
        repo.fetchNotifications(schoolId: active.schoolId),
        repo.fetchSocialFeed(schoolId: active.schoolId),
      ]);
      if (!mounted) return;
      setState(() {
        _notifications = results[0];
        _feed = results[1];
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

    final sent = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Send School Announcement'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: titleCtrl,
              decoration: const InputDecoration(labelText: 'Title'),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: bodyCtrl,
              maxLines: 3,
              decoration: const InputDecoration(labelText: 'Message'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(false),
            child: const Text('Cancel'),
          ),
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
                if (ctx.mounted) Navigator.of(ctx).pop(true);
              } on ApiException catch (e) {
                if (ctx.mounted) {
                  ScaffoldMessenger.of(ctx)
                      .showSnackBar(SnackBar(content: Text(e.message)));
                }
              }
            },
            child: const Text('Broadcast'),
          ),
        ],
      ),
    );
    titleCtrl.dispose();
    bodyCtrl.dispose();
    if (sent == true) await _loadData();
  }

  @override
  Widget build(BuildContext context) {
    final active = ref.watch(authControllerProvider).value?.activeContext;
    final isTeacher = active?.type == ContextType.teacher;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Alerts & School Feed'),
        actions: [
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
        bottom: TabBar(
          controller: _tabCtrl,
          tabs: const [
            Tab(text: 'Notifications'),
            Tab(text: 'Announcements Feed'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(_error!, textAlign: TextAlign.center),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: _loadData,
                          child: const Text('Retry'),
                        ),
                      ],
                    ),
                  ),
                )
              : TabBarView(
                  controller: _tabCtrl,
                  children: [
                    RefreshIndicator(
                      onRefresh: _loadData,
                      child: _notifications.isEmpty
                          ? ListView(
                              children: const [
                                SizedBox(height: 120),
                                Center(child: Text('No notifications yet.')),
                              ],
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(12),
                              itemCount: _notifications.length,
                              itemBuilder: (ctx, i) {
                                final n = _notifications[i];
                                final isRead = n['isRead'] == true;
                                return Card(
                                  child: ListTile(
                                    leading: Icon(
                                      isRead
                                          ? Icons.mark_email_read_outlined
                                          : Icons.notifications_outlined,
                                      color: isRead
                                          ? Colors.grey
                                          : Theme.of(ctx).colorScheme.primary,
                                    ),
                                    title: Text(
                                      (n['title'] as String?) ?? 'Notification',
                                      style: TextStyle(
                                        fontWeight: isRead
                                            ? FontWeight.normal
                                            : FontWeight.w600,
                                      ),
                                    ),
                                    subtitle: Text((n['body'] as String?) ?? ''),
                                    trailing: isRead
                                        ? null
                                        : TextButton(
                                            onPressed: () => _markRead(
                                              n['_id'].toString(),
                                            ),
                                            child: const Text('Mark Read'),
                                          ),
                                  ),
                                );
                              },
                            ),
                    ),
                    RefreshIndicator(
                      onRefresh: _loadData,
                      child: _feed.isEmpty
                          ? ListView(
                              children: const [
                                SizedBox(height: 120),
                                Center(child: Text('No school announcements yet.')),
                              ],
                            )
                          : ListView.builder(
                              padding: const EdgeInsets.all(12),
                              itemCount: _feed.length,
                              itemBuilder: (ctx, i) {
                                final post = _feed[i];
                                final likes =
                                    (post['likedByUserIds'] as List?)?.length ??
                                        0;
                                return Card(
                                  margin: const EdgeInsets.only(bottom: 10),
                                  child: Padding(
                                    padding: const EdgeInsets.all(14),
                                    child: Column(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Text(
                                          (post['title'] as String?) ?? '',
                                          style: const TextStyle(
                                            fontWeight: FontWeight.w600,
                                            fontSize: 16,
                                          ),
                                        ),
                                        const SizedBox(height: 4),
                                        Text(
                                          'By ${(post['authorName'] as String?) ?? 'School'}',
                                          style: TextStyle(
                                            fontSize: 12,
                                            color: Colors.grey.shade600,
                                          ),
                                        ),
                                        const SizedBox(height: 8),
                                        Text((post['content'] as String?) ?? ''),
                                        const SizedBox(height: 8),
                                        Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.end,
                                          children: [
                                            TextButton.icon(
                                              onPressed: () => _toggleLike(
                                                post['_id'].toString(),
                                              ),
                                              icon: const Icon(
                                                Icons.thumb_up_outlined,
                                                size: 18,
                                              ),
                                              label: Text('$likes'),
                                            ),
                                          ],
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
                  ],
                ),
    );
  }
}
