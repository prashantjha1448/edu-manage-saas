enum ContextType {
  teacher,
  student,
  parent,
  guard,
  driver;

  static ContextType? tryParse(String? raw) {
    switch (raw?.trim().toLowerCase()) {
      case 'teacher':
        return ContextType.teacher;
      case 'student':
        return ContextType.student;
      case 'parent':
        return ContextType.parent;
      case 'guard':
        return ContextType.guard;
      case 'driver':
        return ContextType.driver;
      default:
        return null;
    }
  }

  String get apiValue => name;

  String get displayLabel {
    switch (this) {
      case ContextType.teacher:
        return 'Teacher';
      case ContextType.student:
        return 'Student';
      case ContextType.parent:
        return 'Parent';
      case ContextType.guard:
        return 'Guard';
      case ContextType.driver:
        return 'Driver';
    }
  }

  bool get isStaffWithSalary =>
      this == ContextType.teacher ||
      this == ContextType.guard ||
      this == ContextType.driver;
}

class UserSummary {
  const UserSummary({
    required this.id,
    required this.name,
    this.email,
    this.phone,
    this.avatarUrl,
    this.bio,
  });

  final int id;
  final String name;
  final String? email;
  final String? phone;
  final String? avatarUrl;
  final String? bio;

  factory UserSummary.fromJson(Map<String, dynamic> json) {
    return UserSummary(
      id: (json['id'] as num).toInt(),
      name: (json['name'] as String?) ?? '',
      email: json['email'] as String?,
      phone: json['phone'] as String?,
      avatarUrl: json['avatar_url'] as String? ?? json['avatarUrl'] as String?,
      bio: json['bio'] as String?,
    );
  }
}

class LinkedChild {
  const LinkedChild({
    required this.id,
    required this.scholarNumber,
    required this.fullName,
    required this.relationship,
    required this.isPrimaryContact,
    required this.canPickup,
  });

  final int id;
  final String scholarNumber;
  final String fullName;
  final String relationship;
  final bool isPrimaryContact;
  final bool canPickup;

  factory LinkedChild.fromJson(Map<String, dynamic> json) {
    return LinkedChild(
      id: (json['id'] as num).toInt(),
      scholarNumber: (json['scholarNumber'] as String?) ?? '',
      fullName: (json['fullName'] as String?) ?? '',
      relationship: (json['relationship'] as String?) ?? 'parent',
      isPrimaryContact: (json['isPrimaryContact'] as bool?) ?? false,
      canPickup: (json['canPickup'] as bool?) ?? false,
    );
  }

  Map<String, dynamic> toJson() => {
        'id': id,
        'scholarNumber': scholarNumber,
        'fullName': fullName,
        'relationship': relationship,
        'isPrimaryContact': isPrimaryContact,
        'canPickup': canPickup,
      };
}

class AppContext {
  const AppContext({
    required this.type,
    required this.contextId,
    required this.schoolId,
    required this.schoolCode,
    required this.schoolName,
    this.employeeCode,
    this.qualification,
    this.specialization,
    this.scholarNumber,
    this.fullName,
    this.parentId,
    this.student,
  });

  final ContextType type;
  final int contextId;
  final int schoolId;
  final String schoolCode;
  final String schoolName;
  final String? employeeCode;
  final String? qualification;
  final String? specialization;
  final String? scholarNumber;
  final String? fullName;
  final int? parentId;
  final LinkedChild? student;

  String get identityKey => '${type.apiValue}:$contextId:$schoolId';

  String get primaryTitle {
    if (type == ContextType.parent && student != null) {
      return student!.fullName;
    }
    return fullName ?? type.displayLabel;
  }

  String get subtitle {
    switch (type) {
      case ContextType.teacher:
        return '$schoolName (${employeeCode ?? 'Teacher'})';
      case ContextType.student:
        return '$schoolName • ${scholarNumber ?? ''}';
      case ContextType.parent:
        final rel = student?.relationship ?? 'Child';
        final sch = student?.scholarNumber ?? '';
        return '$schoolName • $rel ($sch)';
      case ContextType.guard:
      case ContextType.driver:
        return '$schoolName • ${employeeCode ?? type.displayLabel}';
    }
  }

  /// Target studentId for Student or Parent context; null for Teacher/Guard/Driver.
  int? get targetStudentId {
    if (type == ContextType.student) return contextId;
    if (type == ContextType.parent) return student?.id ?? contextId;
    return null;
  }

  factory AppContext.fromJson(Map<String, dynamic> json) {
    final type = ContextType.tryParse(json['type'] as String?);
    if (type == null) {
      throw FormatException('Unsupported mobile context type: ${json['type']}');
    }
    final studentMap = json['student'];
    return AppContext(
      type: type,
      contextId: (json['contextId'] as num).toInt(),
      schoolId: (json['schoolId'] as num).toInt(),
      schoolCode: (json['schoolCode'] as String?) ?? '',
      schoolName: (json['schoolName'] as String?) ?? '',
      employeeCode: json['employeeCode'] as String?,
      qualification: json['qualification'] as String?,
      specialization: json['specialization'] as String?,
      scholarNumber: json['scholarNumber'] as String?,
      fullName: json['fullName'] as String?,
      parentId: (json['parentId'] as num?)?.toInt(),
      student: studentMap is Map<String, dynamic>
          ? LinkedChild.fromJson(studentMap)
          : null,
    );
  }

  Map<String, dynamic> toJson() => {
        'type': type.apiValue,
        'contextId': contextId,
        'schoolId': schoolId,
        'schoolCode': schoolCode,
        'schoolName': schoolName,
        'employeeCode': employeeCode,
        'qualification': qualification,
        'specialization': specialization,
        'scholarNumber': scholarNumber,
        'fullName': fullName,
        'parentId': parentId,
        'student': student?.toJson(),
      };
}
