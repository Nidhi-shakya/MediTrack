const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    event: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },
    actorId: {
      type: String,
      default: 'anonymous',
    },
    actorRole: {
      type: String,
      default: 'public',
    },
    targetType: {
      type: String,
      default: 'system',
    },
    targetId: {
      type: String,
      default: null,
    },
    ip: {
      type: String,
      default: 'unknown',
    },
    outcome: {
      type: String,
      enum: ['SUCCESS', 'FAILURE', 'DENIED'],
      default: 'SUCCESS',
    },
  },
  {
    timestamps: { createdAt: true, updatedAt: false },
  }
);

auditLogSchema.index({ createdAt: -1 });

module.exports = mongoose.model('AuditLog', auditLogSchema);
