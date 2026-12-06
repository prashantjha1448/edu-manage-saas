import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../state/auth_controller.dart';
import '../../data/school_repository.dart';
import 'app_ui_kit.dart';

class RoleNavTab {
  const RoleNavTab({
    required this.label,
    required this.icon,
    required this.selectedIcon,
    required this.builder,
  });

  final String label;
  final IconData icon;
  final IconData selectedIcon;
  final WidgetBuilder builder;
}

class RoleMobileShell extends ConsumerStatefulWidget {
  const RoleMobileShell({
    super.key,
    required this.tabs,
    this.notificationsTabIndex,
    this.profileTabIndex,
    this.onOpenNotificationsRoute,
  });

  final List<RoleNavTab> tabs;
  final int? notificationsTabIndex;
  final int? profileTabIndex;
  final VoidCallback? onOpenNotificationsRoute;

  @override
  ConsumerState<RoleMobileShell> createState() => RoleMobileShellState();
}

class RoleMobileShellState extends ConsumerState<RoleMobileShell> {
  int _selectedIndex = 0;
  int _unreadCount = 0;

  void switchToTab(int index) {
    if (index >= 0 && index < widget.tabs.length) {
      setState(() => _selectedIndex = index);
    }
  }

  @override
  void initState() {
    super.initState();
    _refreshUnreadCount();
  }

  Future<void> _refreshUnreadCount() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;
    final repo = ref.read(schoolRepositoryProvider);
    try {
      final rows = await repo.fetchNotifications(
        schoolId: active.schoolId,
        unreadOnly: true,
      );
      if (mounted) setState(() => _unreadCount = rows.length);
    } catch (_) {
      try {
        final notices = await repo.fetchSchoolAnnouncements(active.schoolId);
        if (mounted) setState(() => _unreadCount = notices.length.clamp(0, 9));
      } catch (_) {
        // Safe non-fatal badge fallback
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: _selectedIndex == 0,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && _selectedIndex != 0) {
          setState(() => _selectedIndex = 0);
        }
      },
      child: Scaffold(
        appBar: AppCompactHeader(
          unreadCount: _unreadCount,
          onNotificationsTap: () {
            if (widget.notificationsTabIndex != null) {
              switchToTab(widget.notificationsTabIndex!);
            } else {
              widget.onOpenNotificationsRoute?.call();
            }
          },
          onProfileTap: () {
            if (widget.profileTabIndex != null) {
              switchToTab(widget.profileTabIndex!);
            }
          },
        ),
        body: KeyedSubtree(
          key: ValueKey(_selectedIndex),
          child: widget.tabs[_selectedIndex].builder(context),
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: _selectedIndex,
          onDestinationSelected: (idx) {
            setState(() => _selectedIndex = idx);
          },
          destinations: [
            for (final tab in widget.tabs)
              NavigationDestination(
                icon: Icon(tab.icon),
                selectedIcon: Icon(tab.selectedIcon),
                label: tab.label,
              ),
          ],
        ),
      ),
    );
  }
}
