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

const staffSchema = new mongoose.Schema(
  {
    username: {
      type: String,
      required: [true, 'Staff username is required'],
      unique: true,
      trim: true,
      lowercase: true,
    },
    name: {
      type: String,
      required: [true, 'Staff full name is required'],
      trim: true,
    },
    role: {
      type: String,
      required: [true, 'Staff role is required'],
      enum: {
        values: ['reception', 'doctor'],
        message: 'Role must be either reception or doctor',
      },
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
    passwordChangedAt: {
      type: Date,
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    lastLogin: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

staffSchema.pre('save', async function (next) {
  if (!this.isModified('passwordHash')) {
    return next();
  }
  if (!/^\$2[aby]\$\d{2}\$/.test(this.passwordHash)) {
    this.passwordHash = await bcrypt.hash(String(this.passwordHash), 12);
  }
  next();
});

staffSchema.methods.comparePassword = async function (candidatePassword) {
  return bcrypt.compare(String(candidatePassword), this.passwordHash);
};

module.exports = mongoose.model('Staff', staffSchema);
