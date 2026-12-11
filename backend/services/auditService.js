const AuditLog = require('../models/AuditLog');
const { getDatabaseStatus } = require('../config/db');

const inMemoryAuditLogs = [];
const MAX_IN_MEMORY_LOGS = 500;

const sanitizeAuditValue = (val, maxLen = 120) => {
  if (val === undefined || val === null) return null;
  return String(val).replace(/[\r\n]/g, ' ').trim().slice(0, maxLen);
};

const getClientIp = (req) => {
  if (!req) return 'system';
  return sanitizeAuditValue(req.ip || req.socket?.remoteAddress || 'unknown', 64);
};

const recordAudit = async ({
  event,
  actorId = 'anonymous',
  actorRole = 'public',
  targetType = 'system',
  targetId = null,
  ip = 'unknown',
  outcome = 'SUCCESS',
}) => {
  const entry = {
    event: sanitizeAuditValue(event, 80),
    actorId: sanitizeAuditValue(actorId, 80),
    actorRole: sanitizeAuditValue(actorRole, 40),
    targetType: sanitizeAuditValue(targetType, 40),
    targetId: targetId ? sanitizeAuditValue(targetId, 80) : null,
    ip: sanitizeAuditValue(ip, 64),
    outcome: ['SUCCESS', 'FAILURE', 'DENIED'].includes(outcome) ? outcome : 'SUCCESS',
  };

  try {
    if (getDatabaseStatus().isConnected) {
      await AuditLog.create(entry);
      return;
    }
    inMemoryAuditLogs.unshift({
      ...entry,
      createdAt: new Date().toISOString(),
    });
    if (inMemoryAuditLogs.length > MAX_IN_MEMORY_LOGS) {
      inMemoryAuditLogs.length = MAX_IN_MEMORY_LOGS;
    }
  } catch (err) {
    console.warn('Audit log write skipped:', err.message);
  }
};

const getRecentAuditLogs = async (limit = 50) => {
  const safeLimit = Math.min(Math.max(1, Number(limit) || 50), 200);
  if (getDatabaseStatus().isConnected) {
    return AuditLog.find().sort({ createdAt: -1 }).limit(safeLimit).lean();
  }
  return inMemoryAuditLogs.slice(0, safeLimit);
};

module.exports = {
  recordAudit,
  getRecentAuditLogs,
  getClientIp,
};
