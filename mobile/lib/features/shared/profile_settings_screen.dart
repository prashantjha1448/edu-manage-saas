import 'dart:io';
import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter_image_compress/flutter_image_compress.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import '../../core/network/api_exception.dart';
import '../../core/state/auth_controller.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/app_ui_kit.dart';
import '../../core/widgets/common_widgets.dart';
import '../../data/school_repository.dart';

class ProfileSettingsScreen extends ConsumerStatefulWidget {
  const ProfileSettingsScreen({super.key, this.embedded = false});
  final bool embedded;

  @override
  ConsumerState<ProfileSettingsScreen> createState() =>
      _ProfileSettingsScreenState();
}

class _ProfileSettingsScreenState extends ConsumerState<ProfileSettingsScreen> {
  final _nameCtrl = TextEditingController();
  final _bioCtrl = TextEditingController();
  String? _avatarUrl;
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _loadProfile();
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _bioCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadProfile() async {
    setState(() => _loading = true);
    try {
      final profile = await ref.read(schoolRepositoryProvider).fetchMyProfile();
      if (!mounted) return;
      _nameCtrl.text = (profile['name'] as String?) ?? '';
      _bioCtrl.text = (profile['bio'] as String?) ?? '';
      _avatarUrl = profile['avatar_url'] as String?;
    } catch (_) {
      final user = ref.read(authControllerProvider).value?.user;
      if (user != null) {
        _nameCtrl.text = user.name;
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _pickAndUploadAvatar() async {
    final active = ref.read(authControllerProvider).value?.activeContext;
    if (active == null) return;

    final picker = ImagePicker();
    final picked = await picker.pickImage(source: ImageSource.gallery);
    if (picked == null) return;

    setState(() => _saving = true);
    try {
      final compressedPath = '${picked.path}_compressed.jpg';
      final compressed = await FlutterImageCompress.compressAndGetFile(
        picked.path,
        compressedPath,
        minWidth: 720,
        minHeight: 720,
        quality: 75,
      );
      final fileToUpload = File(compressed?.path ?? picked.path);

      final repo = ref.read(schoolRepositoryProvider);
      final url = await repo.uploadSignedImageToCloudinary(
        schoolId: active.schoolId,
        folder: 'avatars',
        imageFile: fileToUpload,
      );
      await repo.updateMyProfile(avatarUrl: url);
      if (!mounted) return;
      setState(() => _avatarUrl = url);
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile photo updated.')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('Upload failed: $e')));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _saveProfile() async {
    setState(() => _saving = true);
    try {
      await ref.read(schoolRepositoryProvider).updateMyProfile(
            name: _nameCtrl.text.trim(),
            bio: _bioCtrl.text.trim(),
          );
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Profile saved.')),
      );
    } on ApiException catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider).value;
    final active = auth?.activeContext;
    final hasMultipleContexts = (auth?.contexts.length ?? 0) > 1;
    final isStaff = active?.type.isStaffWithSalary ?? false;

    final body = _loading
        ? const SkeletonListView(itemCount: 3)
        : ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
            children: [
              Center(
                child: Stack(
                  alignment: Alignment.bottomRight,
                  children: [
                    CircleAvatar(
                      radius: 44,
                      backgroundColor: AppColors.primarySoft,
                      foregroundColor: AppColors.primaryDark,
                      backgroundImage:
                          _avatarUrl != null && _avatarUrl!.isNotEmpty
                              ? CachedNetworkImageProvider(
                                  _avatarUrl!,
                                  maxWidth: 256,
                                  maxHeight: 256,
                                )
                              : null,
                      child: _avatarUrl == null || _avatarUrl!.isEmpty
                          ? const Icon(Icons.person, size: 42)
                          : null,
                    ),
                    IconButton.filled(
                      tooltip: 'Change photo via Android Photo Picker',
                      icon: const Icon(Icons.photo_camera_outlined, size: 18),
                      onPressed: _saving ? null : _pickAndUploadAvatar,
                    ),
                  ],
                ),
              ),
              if (active != null) ...[
                const SizedBox(height: 10),
                Center(
                  child: StatusBadge(status: active.type.displayLabel),
                ),
              ],
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      TextField(
                        controller: _nameCtrl,
                        decoration:
                            const InputDecoration(labelText: 'Full Name'),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _bioCtrl,
                        maxLines: 2,
                        decoration:
                            const InputDecoration(labelText: 'Bio / Note'),
                      ),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _saving ? null : _saveProfile,
                        child: const Text('Save Profile'),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              if (hasMultipleContexts) ...[
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.swap_horiz,
                        color: AppColors.primary),
                    title: const Text(
                      'Switch Active Role / Child',
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: Text(auth?.activeContext?.primaryTitle ?? ''),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => showContextSwitcherSheet(context, ref),
                  ),
                ),
                const SizedBox(height: 10),
              ],
              if (isStaff) ...[
                Card(
                  child: ListTile(
                    leading: const Icon(Icons.receipt_long_outlined,
                        color: AppColors.primary),
                    title: const Text(
                      'Salary Slips',
                      style: TextStyle(fontWeight: FontWeight.w600),
                    ),
                    subtitle: const Text('Protected monthly payroll slips'),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: () => context.push('/staff/salary'),
                  ),
                ),
                const SizedBox(height: 10),
              ],
              Card(
                child: Column(
                  children: [
                    ListTile(
                      leading: const Icon(Icons.privacy_tip_outlined),
                      title: const Text('Privacy Policy'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/legal/privacy'),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: const Icon(Icons.description_outlined),
                      title: const Text('Terms & Conditions'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/legal/terms'),
                    ),
                    const Divider(height: 1),
                    ListTile(
                      leading: const Icon(
                        Icons.delete_forever_outlined,
                        color: AppColors.error,
                      ),
                      title: const Text('Account Deletion & Data Retention'),
                      trailing: const Icon(Icons.chevron_right),
                      onTap: () => context.push('/legal/deletion'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              OutlinedButton.icon(
                onPressed: () async {
                  final ok = await showAppConfirmDialog(
                    context,
                    title: 'Sign Out',
                    message: 'Are you sure you want to sign out of this device?',
                    confirmLabel: 'Sign Out',
                    destructive: true,
                  );
                  if (ok && context.mounted) {
                    await ref.read(authControllerProvider.notifier).logout();
                  }
                },
                icon: const Icon(Icons.logout, color: AppColors.error),
                label: const Text(
                  'Secure Sign Out',
                  style: TextStyle(color: AppColors.error),
                ),
              ),
            ],
          );

    if (widget.embedded) return body;
    return Scaffold(
      appBar: AppBar(title: const Text('Account & Privacy Settings')),
      body: body,
    );
  }
}
