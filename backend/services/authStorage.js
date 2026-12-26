const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const Staff = require('../models/Staff');
const PatientUser = require('../models/PatientUser');
const { getDatabaseStatus } = require('../config/db');
const { memory, applyFailedAttempt } = require('./storeState');

const createAccountHelpers = ({ Model, getList, trackLastLogin = false }) => {
  const findById = async (id) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return null;
      return Model.findOne({ _id: id, isActive: true });
    }
    return getList().find((u) => String(u._id) === String(id) && u.isActive) || null;
  };

  const recordFailedLogin = async (id) => {
    if (getDatabaseStatus().isConnected) {
      const record = await Model.findById(id);
      if (!record) return { attempts: 0, locked: false };
      const result = applyFailedAttempt(record);
      await record.save();
      return result;
    }
    const record = getList().find((u) => String(u._id) === String(id));
    return record ? applyFailedAttempt(record) : { attempts: 0, locked: false };
  };

  const resetFailedLogins = async (id) => {
    if (getDatabaseStatus().isConnected) {
      const update = { failedLoginAttempts: 0, lockUntil: null };
      if (trackLastLogin) update.lastLogin = new Date();
      await Model.findByIdAndUpdate(id, update);
      return;
    }
    const record = getList().find((u) => String(u._id) === String(id));
    if (record) {
      record.failedLoginAttempts = 0;
      record.lockUntil = null;
      if (trackLastLogin) record.lastLogin = new Date().toISOString();
    }
  };

  const saveRefreshToken = async (id, tokenHash, expiresAt) => {
    const nowTime = Date.now();
    if (getDatabaseStatus().isConnected) {
      const record = await Model.findById(id);
      if (!record) return false;
      const nowDate = new Date();
      const valid = (record.refreshTokens || []).filter((t) => new Date(t.expiresAt) > nowDate);
      valid.push({ tokenHash, expiresAt, createdAt: nowDate });
      record.refreshTokens = valid.slice(-5);
      if (trackLastLogin) record.lastLogin = nowDate;
      await record.save();
      return true;
    }
    const record = getList().find((u) => String(u._id) === String(id));
    if (!record) return false;
    record.refreshTokens = (record.refreshTokens || []).filter((t) => new Date(t.expiresAt).getTime() > nowTime);
    record.refreshTokens.push({ tokenHash, expiresAt, createdAt: new Date().toISOString() });
    record.refreshTokens = record.refreshTokens.slice(-5);
    return true;
  };

  const hasRefreshToken = async (id, tokenHash) => {
    const nowTime = Date.now();
    const record = await findById(id);
    if (!record || !Array.isArray(record.refreshTokens)) return false;
    return record.refreshTokens.some((t) => t.tokenHash === tokenHash && new Date(t.expiresAt).getTime() > nowTime);
  };

  const rotateRefreshToken = async (id, oldTokenHash, newTokenHash, newExpiresAt) => {
    const nowTime = Date.now();
    if (getDatabaseStatus().isConnected) {
      const record = await Model.findById(id);
      if (!record) return false;
      const nowDate = new Date();
      const filtered = (record.refreshTokens || []).filter(
        (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt) > nowDate
      );
      filtered.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: nowDate });
      record.refreshTokens = filtered.slice(-5);
      await record.save();
      return true;
    }
    const record = getList().find((u) => String(u._id) === String(id));
    if (!record) return false;
    record.refreshTokens = (record.refreshTokens || []).filter(
      (t) => t.tokenHash !== oldTokenHash && new Date(t.expiresAt).getTime() > nowTime
    );
    record.refreshTokens.push({ tokenHash: newTokenHash, expiresAt: newExpiresAt, createdAt: new Date().toISOString() });
    record.refreshTokens = record.refreshTokens.slice(-5);
    return true;
  };

  const revokeRefreshToken = async (id, tokenHash = null) => {
    if (getDatabaseStatus().isConnected) {
      if (!mongoose.Types.ObjectId.isValid(id)) return false;
      const record = await Model.findById(id);
      if (!record) return false;
      record.refreshTokens = tokenHash
        ? (record.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash)
        : [];
      await record.save();
      return true;
    }
    const record = getList().find((u) => String(u._id) === String(id));
    if (!record) return false;
    record.refreshTokens = tokenHash
      ? (record.refreshTokens || []).filter((t) => t.tokenHash !== tokenHash)
      : [];
    return true;
  };

  return {
    findById,
    recordFailedLogin,
    resetFailedLogins,
    saveRefreshToken,
    hasRefreshToken,
    rotateRefreshToken,
    revokeRefreshToken,
  };
};

const staffOps = createAccountHelpers({ Model: Staff, getList: () => memory.staff, trackLastLogin: true });
const patientOps = createAccountHelpers({ Model: PatientUser, getList: () => memory.patientUsers });

const findStaffByUsername = async (username) => {
  const cleanUser = String(username).toLowerCase().trim();
  if (getDatabaseStatus().isConnected) {
    return Staff.findOne({ username: cleanUser, isActive: true });
  }
  return memory.staff.find((s) => s.username === cleanUser && s.isActive) || null;
};

const findStaffByRole = async (role) => {
  const cleanRole = String(role).toLowerCase().trim();
  if (getDatabaseStatus().isConnected) {
    return Staff.findOne({ role: cleanRole, isActive: true });
  }
  return memory.staff.find((s) => s.role === cleanRole && s.isActive) || null;
};

const updateStaffPassword = async (staffId, newPassword) => {
  const newHash = await bcrypt.hash(String(newPassword).trim(), 12);
  const nowDate = new Date();
  if (getDatabaseStatus().isConnected) {
    if (!mongoose.Types.ObjectId.isValid(staffId)) return false;
    const staff = await Staff.findById(staffId);
    if (!staff) return false;
    staff.passwordHash = newHash;
    staff.passwordChangedAt = nowDate;
    staff.refreshTokens = [];
    await staff.save();
    return true;
  }
  const staff = memory.staff.find((s) => String(s._id) === String(staffId));
  if (!staff) return false;
  staff.passwordHash = newHash;
  staff.passwordChangedAt = nowDate.toISOString();
  staff.refreshTokens = [];
  return true;
};

const createPatientUser = async ({ name, identifier, password }) => {
  const cleanId = String(identifier).toLowerCase().trim();
  const passwordHash = await bcrypt.hash(String(password).trim(), 12);

  if (getDatabaseStatus().isConnected) {
    const existing = await PatientUser.findOne({ identifier: cleanId });
    if (existing) {
      const err = new Error('An account with this email or mobile number already exists.');
      err.statusCode = 409;
      throw err;
    }
    return PatientUser.create({ name: name.trim(), identifier: cleanId, passwordHash });
  }

  if (memory.patientUsers.some((u) => u.identifier === cleanId)) {
    const err = new Error('An account with this email or mobile number already exists.');
    err.statusCode = 409;
    throw err;
  }

  const user = {
    _id: 'puser_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    name: name.trim(),
    identifier: cleanId,
    passwordHash,
    refreshTokens: [],
    failedLoginAttempts: 0,
    lockUntil: null,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  memory.patientUsers.push(user);
  return user;
};

const findPatientUserByIdentifier = async (identifier) => {
  const cleanId = String(identifier).toLowerCase().trim();
  if (getDatabaseStatus().isConnected) {
    return PatientUser.findOne({ identifier: cleanId, isActive: true });
  }
  return memory.patientUsers.find((u) => u.identifier === cleanId && u.isActive) || null;
};

module.exports = {
  findStaffByUsername,
  findStaffByRole,
  findStaffById: staffOps.findById,
  recordStaffFailedLogin: staffOps.recordFailedLogin,
  resetStaffFailedLogins: staffOps.resetFailedLogins,
  saveRefreshToken: staffOps.saveRefreshToken,
  hasRefreshToken: staffOps.hasRefreshToken,
  rotateRefreshToken: staffOps.rotateRefreshToken,
  revokeRefreshToken: staffOps.revokeRefreshToken,
  updateStaffPassword,
  createPatientUser,
  findPatientUserByIdentifier,
  findPatientUserById: patientOps.findById,
  recordPatientFailedLogin: patientOps.recordFailedLogin,
  resetPatientFailedLogins: patientOps.resetFailedLogins,
  savePatientRefreshToken: patientOps.saveRefreshToken,
  hasPatientRefreshToken: patientOps.hasRefreshToken,
  rotatePatientRefreshToken: patientOps.rotateRefreshToken,
  revokePatientRefreshToken: patientOps.revokeRefreshToken,
};
