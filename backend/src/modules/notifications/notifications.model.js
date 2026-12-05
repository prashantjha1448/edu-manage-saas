import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    schoolId: { type: Number, required: true, index: true },
    recipientUserId: { type: Number, required: true, index: true },
    channel: {
      type: String,
      enum: ['in_app', 'whatsapp', 'email'],
      default: 'in_app',
    },
    category: {
      type: String,
      enum: ['fee_receipt', 'attendance', 'exam', 'announcement', 'transfer', 'general'],
      default: 'general',
    },
    title: { type: String, required: true, trim: true, maxlength: 150 },
    body: { type: String, required: true, trim: true, maxlength: 1000 },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
  },
  { timestamps: true }
);

notificationSchema.index({ recipientUserId: 1, schoolId: 1, createdAt: -1 });

const socialPostSchema = new mongoose.Schema(
  {
    schoolId: { type: Number, required: true, index: true },
    authorUserId: { type: Number, required: true },
    authorName: { type: String, required: true, trim: true },
    postType: {
      type: String,
      enum: ['announcement', 'social_activity'],
      default: 'social_activity',
    },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    content: { type: String, required: true, trim: true, maxlength: 3000 },
    mediaUrls: { type: [String], default: [] },
    targetRoles: { type: [String], default: [] },
    likedByUserIds: { type: [Number], default: [] },
  },
  { timestamps: true }
);

socialPostSchema.index({ schoolId: 1, postType: 1, createdAt: -1 });

export const NotificationModel =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

export const SocialPostModel =
  mongoose.models.SocialPost || mongoose.model('SocialPost', socialPostSchema);
