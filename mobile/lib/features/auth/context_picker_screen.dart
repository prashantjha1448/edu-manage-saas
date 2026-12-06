import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/models/user_models.dart';
import '../../core/state/auth_controller.dart';

class ContextPickerScreen extends ConsumerWidget {
  const ContextPickerScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider).value;
    final contexts = auth?.contexts ?? const <AppContext>[];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Select Active Profile'),
        actions: [
          IconButton(
            tooltip: 'Sign out',
            icon: const Icon(Icons.logout),
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
          ),
        ],
      ),
      body: ListView.separated(
        padding: const EdgeInsets.all(16),
        itemCount: contexts.length + 1,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (ctx, index) {
          if (index == 0) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                'Signed in as ${auth?.user?.name ?? 'User'}. Choose which verified school role or child profile to open:',
                style: Theme.of(ctx).textTheme.bodyMedium,
              ),
            );
          }

          final item = contexts[index - 1];
          return Card(
            child: ListTile(
              contentPadding: const EdgeInsets.symmetric(
                horizontal: 16,
                vertical: 8,
              ),
              leading: CircleAvatar(
                child: Icon(_iconFor(item.type)),
              ),
              title: Text(
                '${item.type.displayLabel} • ${item.primaryTitle}',
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text(item.subtitle),
              trailing: const Icon(Icons.chevron_right),
              onTap: () => ref
                  .read(authControllerProvider.notifier)
                  .selectContext(item),
            ),
          );
        },
      ),
    );
  }

  IconData _iconFor(ContextType type) {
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
