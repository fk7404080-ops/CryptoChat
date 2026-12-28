import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const rulesPath = path.join(rootDir, 'firestore.rules');
const blueprintPath = path.join(rootDir, 'firebase-blueprint.json');

test('Firestore rules and blueprint enforce Eight Pillars & Dirty Dozen security invariants', () => {
  const rules = fs.readFileSync(rulesPath, 'utf8');
  const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8'));

  // 1. Master default-deny gate
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);

  // 2. Verified email & owner checks
  assert.match(rules, /function isVerifiedUser\(\)\s*\{[^}]*request\.auth\.token\.email_verified == true/);
  assert.match(rules, /function isOwner\(userId\)\s*\{[^}]*request\.auth\.uid == userId/);
  assert.match(rules, /request\.auth\.token\.email == 'fk7404080@gmail\.com'/);

  // 3. Path variable regex hardening synced with blueprint
  const uidPattern = blueprint.entities.UserPreferenceProfile.properties.uid.pattern;
  assert.ok(uidPattern);
  assert.match(rules, /function isValidId\(id\)/);
  assert.ok(rules.includes(uidPattern), 'Rules must mirror uid regex pattern from blueprint verbatim');

  // 4. Schema synchronicity (hasAll + hasOnly + affectedKeys + immutable createdAt)
  const requiredUserFields: string[] = blueprint.entities.UserPreferenceProfile.required;
  for (const field of requiredUserFields) {
    assert.ok(rules.includes(`'${field}'`), `Rules missing UserPreferenceProfile field ${field}`);
  }
  assert.match(
    rules,
    /affectedKeys\(\)\.hasOnly\(\['displayName', 'theme', 'compactDensity', 'updatedAt'\]\)/
  );
  assert.match(rules, /incoming\(\)\.createdAt == existing\(\)\.createdAt/);

  // 5. Feedback immutability & bounded rating (1..5)
  const requiredFeedbackFields: string[] = blueprint.entities.ExperienceFeedback.required;
  for (const field of requiredFeedbackFields) {
    assert.ok(rules.includes(`'${field}'`), `Rules missing ExperienceFeedback field ${field}`);
  }
  assert.match(rules, /data\.rating is int[\s\S]*data\.rating >= 1[\s\S]*data\.rating <= 5/);
  assert.match(rules, /allow update: if false;/);

  // 6. Admins registry locked from client writes
  assert.match(rules, /match \/admins\/\{userId\}[\s\S]*allow list: if false;[\s\S]*allow write: if false;/);
});
