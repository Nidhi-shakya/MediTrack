const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const { connectDB } = require('../config/db');
const Patient = require('../models/Patient');

const runMigration = async () => {
  const connected = await connectDB();
  if (!connected) {
    console.error('Migration skipped: MongoDB connection not available.');
    process.exit(1);
  }

  const updateResult = await Patient.collection.updateMany(
    { $or: [{ priority: { $exists: true } }, { riskScore: { $exists: true } }] },
    { $unset: { priority: '', riskScore: '' } }
  );

  await Patient.syncIndexes();

  console.log(
    `Migration complete. Matched: ${updateResult.matchedCount}, Modified: ${updateResult.modifiedCount}. All patient records preserved.`
  );
  await mongoose.disconnect();
};

runMigration().catch((err) => {
  console.error('Migration error:', err.message);
  process.exit(1);
});
