/**
 * Phase 8 Follow-up Verification & Regression Test Suite:
 * Clear Activity History Semantics, Reset Inferred Interests,
 * Phase 4 Behaviour Analysis Cutoff, and Phase 8 Privacy/Feedback Regressions.
 *
 * Run: node scripts/verify_phase8_clear_activity_semantics.js
 */

const assert = require('assert');
const pool = require('../src/config/db');
const {
  computeInferredInterestsFromActivities,
  recalculateUserInterests,
  getUserInferredInterests,
} = require('../src/services/behaviourAnalysisService');
const { createInterestRefreshScheduler } = require('../src/jobs/interestRefreshScheduler');
const feedbackPrivacyController = require('../src/controllers/recommendationFeedbackPrivacyController');
const {
  getOrComputeRecommendationCache,
  getRecommendationCacheStats,
} = require('../src/utils/recommendationCache');

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

async function runUnitTests() {
  console.log('\n--- 1. Unit Tests: computeInferredInterestsFromActivities cutoff & Phase 4 rules ---');

  const now = new Date('2026-12-19T12:00:00Z');
  const cutoff = new Date('2026-12-19T10:00:00Z');
  const beforeCutoff = new Date('2026-12-19T09:00:00Z');
  const exactCutoff = new Date('2026-12-19T10:00:00Z');
  const afterCutoff = new Date('2026-12-19T11:00:00Z');

  const propertiesById = new Map([
    [
      101,
      {
        id: 101,
        emirate: 'dubai',
        community: 'Downtown Dubai',
        property_type_name: 'apartment',
        property_category: 'residential',
        listing_type: 'sale',
        currency_code: 'AED',
        price: 2500000,
        bedrooms: 2,
        built_up_area_sqft: 1200,
        features: [{ feature_name: 'pool', feature_value: 'true' }],
        scenic_views: ['burj_khalifa'],
      },
    ],
    [
      102,
      {
        id: 102,
        emirate: 'abu_dhabi',
        community: 'Saadiyat Island',
        property_type_name: 'villa',
        property_category: 'residential',
        listing_type: 'sale',
        currency_code: 'AED',
        price: 6000000,
        bedrooms: 4,
        built_up_area_sqft: 4200,
        features: [{ feature_name: 'private_garden', feature_value: 'true' }],
        scenic_views: ['sea_view'],
      },
    ],
    [
      103,
      {
        id: 103,
        emirate: 'sharjah',
        community: 'Aljada',
        property_type_name: 'plot',
        property_category: 'land',
        listing_type: 'sale',
        currency_code: 'INR',
        price: 15000000,
        bedrooms: 3, // must be ignored for plot
        plot_area_sqft: 5000,
        features: [],
        scenic_views: [],
      },
    ],
  ]);

  // 1a. Baseline without cutoff processes all signals
  const baseline = computeInferredInterestsFromActivities({
    favorites: [{ property_id: 101, created_at: beforeCutoff }],
    inquiries: [{ property_id: 101, created_at: exactCutoff }],
    views: [{ property_id: 101, viewed_at: beforeCutoff }],
    searches: [{ id: 1, emirate: 'dubai', listing_type: 'sale', created_at: beforeCutoff }],
    propertiesById,
    now,
    activityClearedAt: null,
  });
  assert.strictEqual(baseline.activitySignalCount, 4, 'Baseline should include all 4 signals');
  assert(
    baseline.interests.some((i) => i.dimension === 'emirate' && i.interest_value === 'dubai'),
    'Baseline should infer dubai'
  );

  // 1b. With cutoff, signals before, equal to, or with null timestamps are excluded
  const afterClearOnlyOld = computeInferredInterestsFromActivities({
    favorites: [
      { property_id: 101, created_at: beforeCutoff },
      { property_id: 102, created_at: null },
    ],
    inquiries: [{ property_id: 101, created_at: exactCutoff }],
    views: [{ property_id: 101, viewed_at: beforeCutoff }],
    searches: [{ id: 1, emirate: 'dubai', listing_type: 'sale', created_at: exactCutoff }],
    propertiesById,
    now,
    activityClearedAt: cutoff,
  });
  assert.strictEqual(
    afterClearOnlyOld.activitySignalCount,
    0,
    'Pre-cutoff, exact-cutoff, and null-timestamp signals must all be excluded'
  );
  assert.strictEqual(afterClearOnlyOld.interests.length, 0, 'No interests should be inferred');
  assert.strictEqual(afterClearOnlyOld.latestActivityAt, null, 'latestActivityAt should be null');

  // 1c. With cutoff + new post-cutoff signals, ONLY post-cutoff signals contribute
  const mixed = computeInferredInterestsFromActivities({
    favorites: [
      { property_id: 101, created_at: beforeCutoff },
      { property_id: 102, created_at: afterCutoff },
    ],
    inquiries: [
      { property_id: 101, created_at: exactCutoff },
      { property_id: 102, created_at: afterCutoff },
    ],
    views: [{ property_id: 101, viewed_at: beforeCutoff }],
    searches: [{ id: 2, emirate: 'abu_dhabi', listing_type: 'sale', created_at: afterCutoff }],
    propertiesById,
    now,
    activityClearedAt: cutoff,
  });
  assert.strictEqual(mixed.activitySignalCount, 3, 'Only the 3 post-cutoff signals should count');
  assert(
    mixed.interests.some((i) => i.dimension === 'emirate' && i.interest_value === 'abu_dhabi'),
    'Post-cutoff abu_dhabi interest should be inferred'
  );
  assert(
    !mixed.interests.some((i) => i.dimension === 'emirate' && i.interest_value === 'dubai'),
    'Pre-cutoff dubai interest must NOT be inferred'
  );
  assert(
    !mixed.interests.some((i) => i.dimension === 'community' && i.interest_value === 'Downtown Dubai'),
    'Pre-cutoff Downtown Dubai community must NOT be inferred'
  );

  // 1d. Phase 4 regression: plot bedrooms omitted and INR/AED currencies separated
  const plotAndMixedCurrency = computeInferredInterestsFromActivities({
    favorites: [
      { property_id: 102, created_at: afterCutoff },
      { property_id: 103, created_at: afterCutoff },
    ],
    inquiries: [
      { property_id: 102, created_at: afterCutoff },
      { property_id: 103, created_at: afterCutoff },
    ],
    propertiesById,
    now,
    activityClearedAt: cutoff,
  });
  const bedroomVals = plotAndMixedCurrency.interests
    .filter((i) => i.dimension === 'bedrooms')
    .map((i) => i.interest_value);
  assert.deepStrictEqual(bedroomVals, ['4'], 'Plot bedrooms (3) must be omitted');
  assert(
    plotAndMixedCurrency.interests.some((i) => i.dimension === 'budget_aed'),
    'AED budget should be inferred separately'
  );
  assert(
    plotAndMixedCurrency.interests.some((i) => i.dimension === 'budget_inr'),
    'INR budget should be inferred separately'
  );

  console.log('PASS: All unit tests passed.');
}

async function runIntegrationTests() {
  console.log('\n--- 2. Integration Tests: End-to-End Clear Activity, Recalc, Scheduler & Reset ---');

  const suffix = `p8test_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  let buyerId = null;
  let builderId = null;
  let propAId = null;
  let propBId = null;

  try {
    // Resolve valid property_type_id
    const [ptRows] = await pool.query(
      "SELECT id, name FROM property_types WHERE LOWER(name) IN ('apartment', 'villa') ORDER BY id ASC"
    );
    assert(ptRows.length > 0, 'Expected at least one property_type in database');
    const aptTypeId =
      ptRows.find((r) => String(r.name).toLowerCase() === 'apartment')?.id || ptRows[0].id;
    const villaTypeId =
      ptRows.find((r) => String(r.name).toLowerCase() === 'villa')?.id || ptRows[0].id;

    // Create isolated test users
    const [buyerRes] = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES (?, ?, 'test_hash', 'buyer')`,
      [`Buyer ${suffix}`, `buyer_${suffix}@example.test`]
    );
    buyerId = buyerRes.insertId;

    const [builderRes] = await pool.query(
      `INSERT INTO users (name, email, password, role)
       VALUES (?, ?, 'test_hash', 'builder')`,
      [`Builder ${suffix}`, `builder_${suffix}@example.test`]
    );
    builderId = builderRes.insertId;

    // Create two distinct active test properties
    const [propARes] = await pool.query(
      `INSERT INTO properties (
         title, description, price, currency_code, listing_type,
         address, city, state, pincode, emirate, community,
         property_type_id, bedrooms, bathrooms, area_sqft, built_up_area_sqft,
         status, uploaded_by, uploaded_by_role
       ) VALUES (
         ?, 'Historical test property', 2500000, 'AED', 'sale',
         'Downtown Blvd', 'Dubai', 'Dubai', '00000', 'dubai', 'Downtown Dubai',
         ?, 2, 2, 1250, 1250,
         'active', ?, 'builder'
       )`,
      [`Hist Prop A ${suffix}`, aptTypeId, builderId]
    );
    propAId = propARes.insertId;

    const [propBRes] = await pool.query(
      `INSERT INTO properties (
         title, description, price, currency_code, listing_type,
         address, city, state, pincode, emirate, community,
         property_type_id, bedrooms, bathrooms, area_sqft, built_up_area_sqft,
         status, uploaded_by, uploaded_by_role
       ) VALUES (
         ?, 'Post-cutoff test property', 6000000, 'AED', 'sale',
         'Saadiyat Blvd', 'Abu Dhabi', 'Abu Dhabi', '00000', 'abu_dhabi', 'Saadiyat Island',
         ?, 4, 5, 4200, 4200,
         'active', ?, 'builder'
       )`,
      [`New Prop B ${suffix}`, villaTypeId, builderId]
    );
    propBId = propBRes.insertId;

    // Create explicit My Preferences for buyer
    const [prefRes] = await pool.query(
      `INSERT INTO user_preferences (user_id, listing_type, listing_type_priority, currency_code, min_budget_aed, max_budget_aed)
       VALUES (?, 'sale', 'must_have', 'AED', 1000000, 8000000)`,
      [buyerId]
    );
    const prefId = prefRes.insertId;
    await pool.query(
      `INSERT INTO user_preference_locations (preference_id, emirate, community, priority)
       VALUES (?, 'sharjah', 'Aljada', 'preferred')`,
      [prefId]
    );

    // 2a. Insert historical activity for Property A (2 hours ago)
    await pool.query(
      `INSERT INTO favorites (user_id, property_id, created_at)
       VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 2 HOUR))`,
      [buyerId, propAId]
    );
    await pool.query(
      `INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message, created_at)
       VALUES (?, ?, ?, 'pending', 'Historical inquiry', DATE_SUB(NOW(), INTERVAL 2 HOUR))`,
      [propAId, buyerId, builderId]
    );
    await pool.query(
      `INSERT INTO property_views (user_id, property_id, viewed_at)
       VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 2 HOUR))`,
      [buyerId, propAId]
    );
    await pool.query(
      `INSERT INTO user_search_activities (user_id, emirate, community, listing_type, created_at)
       VALUES (?, 'dubai', 'Downtown Dubai', 'sale', DATE_SUB(NOW(), INTERVAL 2 HOUR))`,
      [buyerId]
    );
    await pool.query(
      `INSERT INTO user_recommendation_feedback (user_id, property_id, feedback_type, expires_at)
       VALUES (?, ?, 'more_like_this', DATE_ADD(NOW(), INTERVAL 30 DAY))`,
      [buyerId, propAId]
    );

    // 2b. Initial Phase 4 recalculation: confirm historical signals produce Dubai interests
    const initialRecalc = await recalculateUserInterests(buyerId);
    assert(
      initialRecalc.interests.some((i) => i.dimension === 'emirate' && i.value === 'dubai'),
      'Initial recalc should infer dubai from historical activity'
    );
    assert(
      initialRecalc.interests.some((i) => i.dimension === 'community' && i.value === 'Downtown Dubai'),
      'Initial recalc should infer Downtown Dubai from historical activity'
    );
    console.log('  [OK] Historical activity produced baseline inferred interests (dubai / Downtown Dubai)');

    // Prime recommendation cache for buyer to verify cache invalidation on clear
    let cacheComputeCount = 0;
    await getOrComputeRecommendationCache({
      userId: buyerId,
      currencyCode: 'AED',
      limit: 10,
      offset: 0,
      excludeIds: [],
      computeFn: async () => {
        cacheComputeCount += 1;
        return { marker: 'cached_before_clear' };
      },
    });
    assert.strictEqual(cacheComputeCount, 1);

    // 2c. Call Clear Activity History
    const clearRes = createMockRes();
    await feedbackPrivacyController.clearActivityHistory({ user: { id: buyerId } }, clearRes);
    assert.strictEqual(clearRes.statusCode, 200, 'clearActivityHistory should return 200');
    assert.strictEqual(clearRes.body.success, true);
    assert(clearRes.body.activity_cleared_at, 'clearActivityHistory should return activity_cleared_at');
    assert.strictEqual(clearRes.body.cleared.property_views, 1);
    assert.strictEqual(clearRes.body.cleared.search_activities, 1);
    assert.strictEqual(clearRes.body.cleared.recommendation_feedback, 1);

    // Verify cache was invalidated
    const cacheCheckAfterClear = await getOrComputeRecommendationCache({
      userId: buyerId,
      currencyCode: 'AED',
      limit: 10,
      offset: 0,
      excludeIds: [],
      computeFn: async () => {
        cacheComputeCount += 1;
        return { marker: 'recomputed_after_clear' };
      },
    });
    assert.strictEqual(cacheCheckAfterClear.cacheHit, false, 'Cache must be invalidated after clear');
    assert.strictEqual(cacheComputeCount, 2);

    // Verify business records & explicit preferences are preserved
    const [[favCountBefore]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM favorites WHERE user_id = ?',
      [buyerId]
    );
    const [[inqCountBefore]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM inquiries WHERE user_id = ?',
      [buyerId]
    );
    const [[prefRowBefore]] = await pool.query(
      'SELECT listing_type, min_budget_aed, max_budget_aed FROM user_preferences WHERE user_id = ?',
      [buyerId]
    );
    assert.strictEqual(Number(favCountBefore.cnt), 1, 'Historical favorite must be preserved');
    assert.strictEqual(Number(inqCountBefore.cnt), 1, 'Historical inquiry must be preserved');
    assert.strictEqual(prefRowBefore.listing_type, 'sale', 'Explicit preference must be preserved');
    assert.strictEqual(Number(prefRowBefore.max_budget_aed), 8000000);
    console.log('  [OK] Clear Activity deleted tracking rows, invalidated cache, recorded activity_cleared_at, and preserved business records + preferences');

    // 2d. Manual recalculation after clear: historical favorites/inquiries MUST NOT recreate interests
    const postClearRecalc = await recalculateUserInterests(buyerId);
    assert.strictEqual(
      postClearRecalc.interests.length,
      0,
      'Manual recalc after clear must NOT recreate interests from historical favorites/inquiries'
    );
    assert.strictEqual(postClearRecalc.profile.activity_signal_count, 0);
    assert.strictEqual(postClearRecalc.profile.last_activity_at, null);

    const [[uiiCountAfterClear]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM user_inferred_interests WHERE user_id = ?',
      [buyerId]
    );
    assert.strictEqual(Number(uiiCountAfterClear.cnt), 0, 'user_inferred_interests must be empty');
    console.log('  [OK] Manual recalculation respected activity_cleared_at cutoff (0 interests recreated)');

    // 2e. Scheduled refresh after clear: MUST also respect activity_cleared_at cutoff
    await pool.query('UPDATE user_interest_profiles SET is_stale = 1 WHERE user_id = ?', [buyerId]);
    const scheduler = createInterestRefreshScheduler({
      batchSize: 50,
      maxProfiles: 200,
      lockName: `estatehub_test_sched_${suffix}`,
      logger: { log() {}, warn() {}, error() {} },
    });
    const schedRun1 = await scheduler.runOnce({ trigger: 'test_post_clear' });
    assert.strictEqual(schedRun1.skipped, false, 'Scheduler run should not be skipped');
    const buyerSchedResult1 = schedRun1.results.find((r) => Number(r.user_id) === buyerId);
    assert(buyerSchedResult1 && buyerSchedResult1.success, 'Scheduler should process buyer');
    assert.strictEqual(
      buyerSchedResult1.total_interests,
      0,
      'Scheduled refresh must also produce 0 interests from pre-cutoff favorites/inquiries'
    );
    console.log('  [OK] Scheduled refresh respected activity_cleared_at cutoff (0 interests)');

    // 2f. Create NEW favorite and inquiry strictly AFTER activity_cleared_at for Property B
    await pool.query(
      `INSERT INTO favorites (user_id, property_id, created_at)
       SELECT ?, ?, DATE_ADD(activity_cleared_at, INTERVAL 5 SECOND)
       FROM user_recommendation_settings
       WHERE user_id = ?`,
      [buyerId, propBId, buyerId]
    );
    await pool.query(
      `INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message, created_at)
       SELECT ?, ?, ?, 'pending', 'Post-cutoff inquiry', DATE_ADD(activity_cleared_at, INTERVAL 10 SECOND)
       FROM user_recommendation_settings
       WHERE user_id = ?`,
      [propBId, buyerId, builderId, buyerId]
    );

    // Recalculate manually and verify ONLY Property B signals contribute
    const postNewActivityRecalc = await recalculateUserInterests(buyerId);
    assert.strictEqual(
      postNewActivityRecalc.profile.activity_signal_count,
      2,
      'Only the 2 new post-cutoff signals (favorite + inquiry on Prop B) should be counted'
    );
    assert(
      postNewActivityRecalc.interests.some((i) => i.dimension === 'emirate' && i.value === 'abu_dhabi'),
      'New post-cutoff favorite/inquiry should infer abu_dhabi'
    );
    assert(
      postNewActivityRecalc.interests.some(
        (i) => i.dimension === 'community' && i.value === 'Saadiyat Island'
      ),
      'New post-cutoff favorite/inquiry should infer Saadiyat Island'
    );
    assert(
      !postNewActivityRecalc.interests.some((i) => i.dimension === 'emirate' && i.value === 'dubai'),
      'Historical pre-cutoff dubai interest must STILL be excluded'
    );
    assert(
      !postNewActivityRecalc.interests.some(
        (i) => i.dimension === 'community' && i.value === 'Downtown Dubai'
      ),
      'Historical pre-cutoff Downtown Dubai interest must STILL be excluded'
    );
    console.log('  [OK] Manual recalculation after new activity inferred abu_dhabi/Saadiyat Island and excluded historical dubai/Downtown Dubai');

    // Verify scheduled refresh produces the exact same post-cutoff result
    await pool.query('UPDATE user_interest_profiles SET is_stale = 1 WHERE user_id = ?', [buyerId]);
    const schedRun2 = await scheduler.runOnce({ trigger: 'test_post_new_activity' });
    const buyerSchedResult2 = schedRun2.results.find((r) => Number(r.user_id) === buyerId);
    assert(buyerSchedResult2 && buyerSchedResult2.success);
    assert(buyerSchedResult2.total_interests > 0, 'Scheduled refresh should rebuild interests from new activity');
    const afterSchedRead = await getUserInferredInterests(buyerId);
    assert(
      afterSchedRead.interests.some((i) => i.dimension === 'emirate' && i.value === 'abu_dhabi'),
      'Scheduled refresh should keep abu_dhabi'
    );
    assert(
      !afterSchedRead.interests.some((i) => i.dimension === 'emirate' && i.value === 'dubai'),
      'Scheduled refresh must still exclude historical dubai'
    );
    console.log('  [OK] Scheduled refresh matched cutoff rules for post-cutoff activity');

    // 2g. Audit Reset Inferred Interests separately
    const [[settingsBeforeReset]] = await pool.query(
      'SELECT activity_cleared_at, personalization_enabled FROM user_recommendation_settings WHERE user_id = ?',
      [buyerId]
    );
    assert(settingsBeforeReset.activity_cleared_at, 'activity_cleared_at must exist before reset');

    const resetRes = createMockRes();
    await feedbackPrivacyController.resetInferredInterests({ user: { id: buyerId } }, resetRes);
    assert.strictEqual(resetRes.statusCode, 200);
    assert.strictEqual(resetRes.body.success, true);
    assert(resetRes.body.deleted_interests > 0, 'Reset should delete existing inferred interests');

    const [[uiiAfterReset]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM user_inferred_interests WHERE user_id = ?',
      [buyerId]
    );
    assert.strictEqual(Number(uiiAfterReset.cnt), 0, 'Inferred interests must be removed after reset');

    const [[settingsAfterReset]] = await pool.query(
      'SELECT activity_cleared_at, inferred_reset_at, personalization_enabled FROM user_recommendation_settings WHERE user_id = ?',
      [buyerId]
    );
    assert(settingsAfterReset.inferred_reset_at, 'inferred_reset_at must be set');
    assert.strictEqual(
      new Date(settingsAfterReset.activity_cleared_at).getTime(),
      new Date(settingsBeforeReset.activity_cleared_at).getTime(),
      'Resetting inferred interests MUST NOT clear or alter activity_cleared_at'
    );

    // Recalculate after reset: must still respect preserved activity_cleared_at and rebuild from eligible post-cutoff activity
    const postResetRecalc = await recalculateUserInterests(buyerId);
    assert(
      postResetRecalc.interests.some((i) => i.dimension === 'emirate' && i.value === 'abu_dhabi'),
      'Future recalculation after reset must rebuild from eligible post-cutoff activity'
    );
    assert(
      !postResetRecalc.interests.some((i) => i.dimension === 'emirate' && i.value === 'dubai'),
      'Preserved activity_cleared_at must still block historical pre-cutoff activity after reset'
    );
    console.log('  [OK] Reset Inferred Interests removed interests, preserved activity_cleared_at, and allowed future rebuild from eligible activity');

    // 2h. Confirm original business records and explicit preferences are completely intact
    const [[favCountFinal]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM favorites WHERE user_id = ?',
      [buyerId]
    );
    const [[inqCountFinal]] = await pool.query(
      'SELECT COUNT(*) AS cnt FROM inquiries WHERE user_id = ?',
      [buyerId]
    );
    const [[prefLocFinal]] = await pool.query(
      'SELECT emirate, community FROM user_preference_locations WHERE preference_id = ?',
      [prefId]
    );
    assert.strictEqual(Number(favCountFinal.cnt), 2, 'Both historical and new favorites must still exist');
    assert.strictEqual(Number(inqCountFinal.cnt), 2, 'Both historical and new inquiries must still exist');
    assert.strictEqual(prefLocFinal.emirate, 'sharjah', 'Explicit preference location must remain unchanged');
    assert.strictEqual(prefLocFinal.community, 'Aljada', 'Explicit preference community must remain unchanged');
    console.log('  [OK] All original business records (favorites, inquiries) and explicit My Preferences remain intact');

    // 2i. Phase 8 regression: feedback & privacy toggle endpoints
    const toggleOffRes = createMockRes();
    await feedbackPrivacyController.updatePrivacySettings(
      { user: { id: buyerId }, body: { personalization_enabled: false } },
      toggleOffRes
    );
    assert.strictEqual(toggleOffRes.statusCode, 200);
    assert.strictEqual(toggleOffRes.body.settings.personalization_enabled, false);
    assert(toggleOffRes.body.settings.activity_cleared_at, 'Toggle must preserve activity_cleared_at');
    assert(toggleOffRes.body.settings.inferred_reset_at, 'Toggle must preserve inferred_reset_at');

    const fbSubmitRes = createMockRes();
    await feedbackPrivacyController.submitFeedback(
      { user: { id: buyerId }, body: { property_id: propBId, feedback_type: 'not_interested' } },
      fbSubmitRes
    );
    assert.strictEqual(fbSubmitRes.statusCode, 200);
    assert.strictEqual(fbSubmitRes.body.feedback.feedback_type, 'not_interested');

    const privacyGetRes = createMockRes();
    await feedbackPrivacyController.getPrivacySettings({ user: { id: buyerId } }, privacyGetRes);
    assert.strictEqual(privacyGetRes.statusCode, 200);
    assert.strictEqual(privacyGetRes.body.settings.personalization_enabled, false);
    assert.strictEqual(privacyGetRes.body.settings.active_feedback_count, 1);

    const fbUndoRes = createMockRes();
    await feedbackPrivacyController.undoFeedback(
      { user: { id: buyerId }, params: { propertyId: String(propBId) } },
      fbUndoRes
    );
    assert.strictEqual(fbUndoRes.statusCode, 200);
    assert.strictEqual(fbUndoRes.body.removed, true);
    console.log('  [OK] Phase 8 regression checks (privacy toggle, get settings, submit/undo feedback) passed');

    console.log('PASS: All integration tests passed.');
  } finally {
    // Cleanup all test data cleanly
    if (propAId) await pool.query('DELETE FROM properties WHERE id = ?', [propAId]).catch(() => {});
    if (propBId) await pool.query('DELETE FROM properties WHERE id = ?', [propBId]).catch(() => {});
    if (buyerId) await pool.query('DELETE FROM users WHERE id = ?', [buyerId]).catch(() => {});
    if (builderId) await pool.query('DELETE FROM users WHERE id = ?', [builderId]).catch(() => {});
  }
}

(async () => {
  try {
    await runUnitTests();
    await runIntegrationTests();
    console.log('\nALL PHASE 8 CLEAR-ACTIVITY SEMANTICS & REGRESSION TESTS PASSED.');
    process.exit(0);
  } catch (err) {
    console.error('\nTEST FAILED:', err);
    process.exit(1);
  } finally {
    await pool.end().catch(() => {});
  }
})();
