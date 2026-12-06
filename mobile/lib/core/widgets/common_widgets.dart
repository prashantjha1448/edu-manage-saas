import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import '../models/user_models.dart';
import '../security/screen_protector.dart';
import '../state/auth_controller.dart';

String formatInrPaise(num paise) {
  final rupees = paise / 100.0;
  return NumberFormat.currency(locale: 'en_IN', symbol: '₹').format(rupees);
}

class ContextSwitcherBar extends ConsumerWidget {
  const ContextSwitcherBar({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider).value;
    final active = auth?.activeContext;
    if (auth == null || active == null) return const SizedBox.shrink();

    final hasMultiple = auth.contexts.length > 1;
    return Card(
      margin: const EdgeInsets.fromLTRB(16, 12, 16, 4),
      child: ListTile(
        leading: CircleAvatar(
          child: Icon(_iconForContext(active.type)),
        ),
        title: Text(
          active.primaryTitle,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(active.subtitle),
        trailing: hasMultiple
            ? TextButton.icon(
                onPressed: () => showContextSwitcherSheet(context, ref),
                icon: const Icon(Icons.swap_horiz),
                label: const Text('Switch'),
              )
            : Chip(
                label: Text(active.type.displayLabel),
                visualDensity: VisualDensity.compact,
              ),
      ),
    );
  }

  static IconData _iconForContext(ContextType type) {
    switch (type) {
      case ContextType.teacher:
        return Icons.co_present;
      case ContextType.student:
        return Icons.school;
      case ContextType.parent:
        return Icons.family_restroom;
      case ContextType.guard:
        return Icons.shield_outlined;
      case ContextType.driver:
        return Icons.directions_bus;
    }
  }
}

Future<void> showContextSwitcherSheet(BuildContext context, WidgetRef ref) async {
  final auth = ref.read(authControllerProvider).value;
  if (auth == null || auth.contexts.isEmpty) return;

  await showModalBottomSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
        children: [
          Text(
            'Switch Active Profile / Child',
            style: Theme.of(ctx).textTheme.titleMedium,
          ),
          const SizedBox(height: 8),
          for (final item in auth.contexts)
            ListTile(
              leading: Icon(ContextSwitcherBar._iconForContext(item.type)),
              title: Text('${item.type.displayLabel}: ${item.primaryTitle}'),
              subtitle: Text(item.subtitle),
              trailing: auth.activeContext?.identityKey == item.identityKey
                  ? const Icon(Icons.check_circle, color: Colors.green)
                  : null,
              onTap: () async {
                Navigator.of(ctx).pop();
                await ref
                    .read(authControllerProvider.notifier)
                    .selectContext(item);
              },
            ),
        ],
      ),
    ),
  );
}

class EndpointPendingNotice extends StatelessWidget {
  const EndpointPendingNotice({
    super.key,
    required this.featureName,
    required this.endpointPath,
  });

  final String featureName;
  final String endpointPath;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: Colors.amber.shade50,
        border: Border.all(color: Colors.amber.shade300),
        borderRadius: BorderRadius.circular(12),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.info_outline, color: Colors.amber.shade900),
          const SizedBox(width: 12),
          Expanded(
            child: Text(
              '$featureName backend API ($endpointPath) returned 404 on this server. '
              'Database schema is ready; deploy the matching Stage-2 route to enable live sync.',
              style: TextStyle(color: Colors.amber.shade900, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}

class SecureScreenGuard extends StatefulWidget {
  const SecureScreenGuard({super.key, required this.child});

  final Widget child;

  @override
  State<SecureScreenGuard> createState() => _SecureScreenGuardState();
}

class _SecureScreenGuardState extends State<SecureScreenGuard> {
  @override
  void initState() {
    super.initState();
    ScreenProtector.setProtected(true);
  }

  @override
  void dispose() {
    ScreenProtector.setProtected(false);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => widget.child;
}
