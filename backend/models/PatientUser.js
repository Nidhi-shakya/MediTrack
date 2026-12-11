const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const refreshTokenSchema = new mongoose.Schema(
  {
    tokenHash: {
      type: String,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const patientUserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [100, 'Name cannot exceed 100 characters'],
    },
    identifier: {
      type: String,
      required: [true, 'Email or mobile number is required'],
      unique: true,
      trim: true,
      lowercase: true,
    },
    passwordHash: {
      type: String,
      required: [true, 'Password hash is required'],
    },
    refreshTokens: {
      type: [refreshTokenSchema],
      default: [],
    },
    failedLoginAttempts: {
      type: Number,
      default: 0,
    },
    lockUntil: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

patientUserSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash')) {
    return next();
  }
  if (!/^\$2[aby]\$\d{2}\$/.test(this.passwordHash)) {
    this.passwordHash = await bcrypt.hash(String(this.passwordHash), 12);
  }
  next();
});

patientUserSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(String(candidatePassword), this.passwordHash);
};

module.exports = mongoose.model('PatientUser', patientUserSchema);
