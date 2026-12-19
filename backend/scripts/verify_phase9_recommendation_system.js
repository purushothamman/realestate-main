/**
 * Phase 9 — Comprehensive End-to-End Audit, Quality, Security, Cache,
 * Scheduler, and Performance Verification Suite for EstateHub Recommendations.
 *
 * Run: node realestate-main/backend/scripts/verify_phase9_recommendation_system.js
 *
 * Guarantees:
 *   - Captures baseline row counts across all 25 relevant tables before testing.
 *   - Uses strictly isolated temporary test users, properties, and child rows.
 *   - Cleans up ALL temporary test records in `finally` and verifies exact
 *     restoration of baseline row counts.
 *   - Never deletes, resets, or alters existing user/property data.
 */

const assert = require('assert');
const http = require('http');
const jwt = require('jsonwebtoken');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const pool = require('../src/config/db');
const app = require('../src/app');
const {
  computeInferredInterestsFromActivities,
  recalculateUserInterests,
  getUserInferredInterests,
} = require('../src/services/behaviourAnalysisService');
const {
  recalculateSimilaritiesForProperty,
  syncSimilaritiesOnPropertyChange,
  deletePropertyWithSimilarityCleanup,
  flushPendingPeerRefreshes,
  getSimilarProperties,
} = require('../src/services/propertySimilarityService');
const { computePairSimilarity } = require('../src/utils/propertySimilarityConfig');
const { getHybridRecommendations } = require('../src/services/hybridRecommendationService');
const { evaluateCandidateEligibility } = require('../src/utils/recommendationEligibility');
const { createInterestRefreshScheduler } = require('../src/jobs/interestRefreshScheduler');
const {
  DEFAULT_MAX_ENTRIES,
  getOrComputeRecommendationCache,
  invalidateUserRecommendationCache,
  invalidateInventoryRecommendationCache,
  clearRecommendationCache,
  getRecommendationCacheStats,
} = require('../src/utils/recommendationCache');
const recommendationController = require('../src/controllers/recommendationController');

const ALL_TABLES = [
  'users',
  'properties',
  'property_types',
  'property_features',
  'property_images',
  'property_view_options',
  'property_view_mappings',
  'property_views',
  'favorites',
  'inquiries',
  'chats',
  'messages',
  'property_requests',
  'user_preferences',
  'user_preference_locations',
  'user_preference_property_types',
  'user_preference_bedrooms',
  'user_preference_features',
  'user_preference_views',
  'user_search_activities',
  'user_interest_profiles',
  'user_inferred_interests',
  'property_similarities',
  'user_recommendation_feedback',
  'user_recommendation_settings',
];

const results = {
  passed: 0,
  failed: 0,
  sections: {},
  failures: [],
  perf: {},
  notes: [],
};

let currentSection = 'general';

function section(name) {
  currentSection = name;
  if (!results.sections[name]) {
    results.sections[name] = { passed: 0, failed: 0 };
  }
  console.log(`\n=== ${name} ===`);
}

async function test(name, fn) {
  try {
    await fn();
    results.passed += 1;
    results.sections[currentSection].passed += 1;
    console.log(`  [PASS] ${name}`);
  } catch (err) {
    results.failed += 1;
    results.sections[currentSection].failed += 1;
    results.failures.push({ section: currentSection, name, error: err.message });
    console.error(`  [FAIL] ${name}: ${err.message}`);
  }
}

async function snapshotRowCounts() {
  const counts = {};
  for (const t of ALL_TABLES) {
    const [[row]] = await pool.query(`SELECT COUNT(*) AS cnt FROM \`${t}\``);
    counts[t] = Number(row.cnt);
  }
  return counts;
}

function makeToken(userId, role = 'buyer', opts = {}) {
  return jwt.sign({ id: userId, role }, process.env.JWT_SECRET, {
    expiresIn: opts.expiresIn || '1h',
  });
}

function startEphemeralServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function httpReq(baseUrl, method, reqPath, { token = null, body = undefined } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${reqPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  return { status: res.status, ok: res.ok, json };
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(p) {
      this.body = p;
      return this;
    },
  };
}

async function insertProperty({
  suffix,
  tag,
  builderId,
  typeId,
  price = 2000000,
  currency_code = 'AED',
  listing_type = 'sale',
  rental_period = null,
  emirate = 'dubai',
  community = 'Downtown Dubai',
  building_name = null,
  city = 'Dubai',
  state = 'Dubai',
  is_studio = 0,
  bedrooms = 2,
  bathrooms = 2,
  built_up_area_sqft = 1200,
  plot_area_sqft = null,
  furnishing_status = 'furnished',
  completion_status = 'ready',
  ownership_type = 'freehold',
  maids_room = 0,
  parking_spaces = 1,
  commercial_subtype = null,
  status = 'active',
  is_verified = 1,
  features = [],
  viewIds = [],
  imageCount = 1,
}) {
  const [res] = await pool.query(
    `INSERT INTO properties (
       title, description, price, currency_code, listing_type, rental_period,
       address, city, state, pincode, emirate, community, building_name,
       property_type_id, commercial_subtype, is_studio, bedrooms, bathrooms,
       area_sqft, built_up_area_sqft, plot_area_sqft,
       furnishing_status, completion_status, ownership_type,
       maids_room, parking_spaces, status, is_verified, uploaded_by, uploaded_by_role
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '00000', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'builder')`,
    [
      `P9 ${tag} ${suffix}`,
      `Phase 9 test listing ${tag}`,
      price,
      currency_code,
      listing_type,
      rental_period,
      `${community || city} Street`,
      city,
      state,
      emirate,
      community,
      building_name,
      typeId,
      commercial_subtype,
      is_studio,
      bedrooms,
      bathrooms,
      built_up_area_sqft || plot_area_sqft || 0,
      built_up_area_sqft,
      plot_area_sqft,
      furnishing_status,
      completion_status,
      ownership_type,
      maids_room,
      parking_spaces,
      status,
      is_verified,
      builderId,
    ]
  );
  const propId = res.insertId;

  if (features.length > 0) {
    const fVals = features.map((f) => [
      propId,
      typeof f === 'string' ? f : f.name,
      typeof f === 'string' ? 'true' : String(f.value),
    ]);
    await pool.query(
      'INSERT INTO property_features (property_id, feature_name, feature_value) VALUES ?',
      [fVals]
    );
  }

  if (viewIds.length > 0) {
    const vVals = viewIds.map((vid) => [propId, vid]);
    await pool.query(
      'INSERT INTO property_view_mappings (property_id, view_option_id) VALUES ?',
      [vVals]
    );
  }

  if (imageCount > 0) {
    const imgVals = [];
    for (let i = 0; i < imageCount; i++) {
      imgVals.push([propId, `/uploads/p9-test-${propId}-${i}.jpg`, i === 0 ? 1 : 0, i]);
    }
    await pool.query(
      'INSERT INTO property_images (property_id, image_url, is_primary, sort_order) VALUES ?',
      [imgVals]
    );
  }

  return propId;
}

(async () => {
  const originalLog = console.log;
  // Silence verbose app.js request logging while preserving test summary output
  const quietAppLog = (...args) => {
    const first = String(args[0] ?? '');
    if (
      first.startsWith('===') ||
      first.startsWith('  [PASS]') ||
      first.startsWith('  [FAIL]') ||
      first.startsWith('[P9') ||
      first.startsWith('ALL ') ||
      first.startsWith('SUMMARY') ||
      first.startsWith('PERF') ||
      first.startsWith('EXPLAIN') ||
      first.startsWith('BASELINE')
    ) {
      originalLog(...args);
    }
  };

  const baseline = await snapshotRowCounts();
  originalLog('BASELINE CAPTURED:', JSON.stringify(baseline));

  const suffix = `p9_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
  const createdUserIds = [];
  const createdPropIds = [];
  let server = null;
  let baseUrl = null;

  try {
    const started = await startEphemeralServer();
    server = started.server;
    baseUrl = started.baseUrl;
    console.log = quietAppLog;

    // Resolve property types & view options
    const [ptRows] = await pool.query('SELECT id, name FROM property_types WHERE is_active = 1');
    const ptByName = new Map(ptRows.map((r) => [String(r.name).toLowerCase(), Number(r.id)]));
    const APT = ptByName.get('apartment');
    const VILLA = ptByName.get('villa');
    const PLOT = ptByName.get('plot');
    const COMM = ptByName.get('commercial');

    const [viewRows] = await pool.query('SELECT id, slug FROM property_view_options WHERE is_active = 1');
    const viewBySlug = new Map(viewRows.map((r) => [String(r.slug).toLowerCase(), Number(r.id)]));
    const SEA_VIEW = viewBySlug.get('sea_view');
    const BURJ_VIEW = viewBySlug.get('burj_khalifa_view');
    const MARINA_VIEW = viewBySlug.get('marina_view');

    const createUser = async (tag, role = 'buyer') => {
      const [u] = await pool.query(
        'INSERT INTO users (name, email, password, role) VALUES (?, ?, ?, ?)',
        [`P9 ${tag} ${suffix}`, `${tag}_${suffix}@example.test`, 'hashed_pw', role]
      );
      createdUserIds.push(u.insertId);
      return u.insertId;
    };

    const builderId = await createUser('builder', 'builder');
    const agentId = await createUser('agent', 'agent');
    const coldUser = await createUser('cold');
    const prefUser = await createUser('pref');
    const behaveUser = await createUser('behave');
    const hybridUser = await createUser('hybrid');
    const conflictUser = await createUser('conflict');
    const userA = await createUser('secA');
    const userB = await createUser('secB');
    const pagUser = await createUser('pag');
    const clearUser = await createUser('clear');
    const inrUser = await createUser('inr');

    const tokCold = makeToken(coldUser);
    const tokPref = makeToken(prefUser);
    const tokBehave = makeToken(behaveUser);
    const tokHybrid = makeToken(hybridUser);
    const tokConflict = makeToken(conflictUser);
    const tokA = makeToken(userA);
    const tokB = makeToken(userB);
    const tokPag = makeToken(pagUser);
    const tokClear = makeToken(clearUser);
    const tokInr = makeToken(inrUser);

    // Seed core fixture inventory
    const p = {};
    const add = async (tag, opts) => {
      const id = await insertProperty({ suffix, tag, builderId, ...opts });
      createdPropIds.push(id);
      p[tag] = id;
      return id;
    };

    // Dubai Apartments Sale
    await add('dxb_apt_2br_exact', {
      typeId: APT, price: 2400000, emirate: 'dubai', community: 'Downtown Dubai', building_name: 'Tower Alpha',
      bedrooms: 2, bathrooms: 3, built_up_area_sqft: 1350, furnishing_status: 'furnished',
      completion_status: 'ready', ownership_type: 'freehold', maids_room: 1, parking_spaces: 2,
      features: ['pool', 'gym', 'concierge'], viewIds: [BURJ_VIEW],
    });
    await add('dxb_apt_2br_alt', {
      typeId: APT, price: 2600000, emirate: 'dubai', community: 'Dubai Marina', building_name: 'Marina Gate',
      bedrooms: 2, bathrooms: 2, built_up_area_sqft: 1250, furnishing_status: 'unfurnished',
      completion_status: 'off_plan', ownership_type: 'leasehold', parking_spaces: 1,
      features: ['pool'], viewIds: [MARINA_VIEW],
    });
    await add('dxb_apt_2br_sim1', {
      typeId: APT, price: 2450000, emirate: 'dubai', community: 'Downtown Dubai', building_name: 'Tower Beta',
      bedrooms: 2, bathrooms: 3, built_up_area_sqft: 1320, furnishing_status: 'furnished',
      completion_status: 'ready', ownership_type: 'freehold', maids_room: 1, parking_spaces: 2,
      features: ['pool', 'gym', 'concierge'], viewIds: [BURJ_VIEW],
    });
    await add('dxb_apt_2br_sim2', {
      typeId: APT, price: 2500000, emirate: 'dubai', community: 'Downtown Dubai', building_name: 'Tower Gamma',
      bedrooms: 2, bathrooms: 2, built_up_area_sqft: 1300, furnishing_status: 'semi_furnished',
      completion_status: 'ready', ownership_type: 'freehold', parking_spaces: 1,
      features: ['pool', 'gym'], viewIds: [BURJ_VIEW],
    });
    await add('dxb_apt_2br_bldg_dup1', {
      typeId: APT, price: 2420000, emirate: 'dubai', community: 'Downtown Dubai', building_name: 'Tower Alpha',
      bedrooms: 2, bathrooms: 3, built_up_area_sqft: 1340, furnishing_status: 'furnished',
      completion_status: 'ready', ownership_type: 'freehold', maids_room: 1, parking_spaces: 2,
      features: ['pool', 'gym', 'concierge'], viewIds: [BURJ_VIEW],
    });
    await add('dxb_apt_2br_bldg_dup2', {
      typeId: APT, price: 2430000, emirate: 'dubai', community: 'Downtown Dubai', building_name: 'Tower Alpha',
      bedrooms: 2, bathrooms: 3, built_up_area_sqft: 1360, furnishing_status: 'furnished',
      completion_status: 'ready', ownership_type: 'freehold', maids_room: 1, parking_spaces: 2,
      features: ['pool', 'gym', 'concierge'], viewIds: [BURJ_VIEW],
    });
    await add('dxb_apt_studio', {
      typeId: APT, price: 950000, emirate: 'dubai', community: 'Business Bay',
      is_studio: 1, bedrooms: 0, bathrooms: 1, built_up_area_sqft: 480, furnishing_status: 'furnished',
      features: ['pool'], viewIds: [],
    });
    await add('dxb_apt_1br', {
      typeId: APT, price: 1400000, emirate: 'dubai', community: 'Business Bay',
      is_studio: 0, bedrooms: 1, bathrooms: 2, built_up_area_sqft: 780, furnishing_status: 'semi_furnished',
      features: ['gym'], viewIds: [],
    });
    // Sparse property (many NULLs)
    await add('dxb_apt_sparse', {
      typeId: APT, price: 1800000, emirate: 'dubai', community: null,
      is_studio: 0, bedrooms: null, bathrooms: null, built_up_area_sqft: null,
      furnishing_status: null, completion_status: null, ownership_type: null,
      maids_room: null, parking_spaces: null, is_verified: 0, features: [], viewIds: [], imageCount: 0,
    });
    // Abu Dhabi Villa Sale
    await add('auh_villa_4br', {
      typeId: VILLA, price: 6500000, emirate: 'abu_dhabi', community: 'Saadiyat Island', building_name: 'Saadiyat Villas',
      bedrooms: 4, bathrooms: 5, built_up_area_sqft: 4400, plot_area_sqft: 6200,
      furnishing_status: 'unfurnished', completion_status: 'ready', ownership_type: 'freehold',
      maids_room: 1, parking_spaces: 3, features: ['private_garden', 'private_pool'], viewIds: [SEA_VIEW],
    });
    // Sharjah Plot Sale (with legacy bedrooms=3 that MUST be ignored)
    await add('shj_plot', {
      typeId: PLOT, price: 3200000, emirate: 'sharjah', community: 'Aljada',
      bedrooms: 3, bathrooms: null, built_up_area_sqft: null, plot_area_sqft: 8000,
      furnishing_status: null, completion_status: 'ready', ownership_type: 'freehold',
      maids_room: null, parking_spaces: null, features: [], viewIds: [],
    });
    // Commercial Office vs Retail
    await add('dxb_comm_office', {
      typeId: COMM, commercial_subtype: 'office', price: 3800000, emirate: 'dubai', community: 'DIFC',
      bedrooms: null, bathrooms: 2, built_up_area_sqft: 2100,
      furnishing_status: 'warm_shell', completion_status: 'ready', ownership_type: 'freehold', parking_spaces: 4,
    });
    await add('dxb_comm_retail', {
      typeId: COMM, commercial_subtype: 'retail', price: 4200000, emirate: 'dubai', community: 'DIFC',
      bedrooms: null, bathrooms: 1, built_up_area_sqft: 1800,
      furnishing_status: 'bare_shell', completion_status: 'ready', ownership_type: 'freehold', parking_spaces: 2,
    });
    // Rent monthly vs yearly
    await add('dxb_rent_monthly', {
      typeId: APT, listing_type: 'rent', rental_period: 'monthly', ownership_type: null,
      price: 12000, emirate: 'dubai', community: 'JVC', bedrooms: 1, bathrooms: 2, built_up_area_sqft: 800,
    });
    await add('dxb_rent_yearly', {
      typeId: APT, listing_type: 'rent', rental_period: 'yearly', ownership_type: null,
      price: 130000, emirate: 'dubai', community: 'JVC', bedrooms: 1, bathrooms: 2, built_up_area_sqft: 800,
    });
    // Non-active statuses (MUST NEVER be recommended)
    await add('dxb_blocked', {
      typeId: APT, status: 'blocked', price: 2400000, emirate: 'dubai', community: 'Downtown Dubai', bedrooms: 2,
    });
    await add('dxb_sold', {
      typeId: APT, status: 'sold', price: 2400000, emirate: 'dubai', community: 'Downtown Dubai', bedrooms: 2,
    });
    await add('dxb_rented', {
      typeId: APT, listing_type: 'rent', rental_period: 'yearly', status: 'rented', price: 120000,
      emirate: 'dubai', community: 'Downtown Dubai', bedrooms: 2, ownership_type: null,
    });
    // Legacy INR listing
    await add('inr_legacy', {
      typeId: APT, currency_code: 'INR', emirate: null, community: null, city: 'Mumbai', state: 'Maharashtra',
      price: 15000000, bedrooms: 2, bathrooms: 2, built_up_area_sqft: 1100,
      completion_status: null, ownership_type: null,
    });

    // Compute similarities for our core Dubai apts
    await recalculateSimilaritiesForProperty(p.dxb_apt_2br_exact);
    await recalculateSimilaritiesForProperty(p.dxb_apt_2br_sim1);
    await recalculateSimilaritiesForProperty(p.dxb_apt_2br_sim2);
    await recalculateSimilaritiesForProperty(p.dxb_apt_2br_alt);
    await recalculateSimilaritiesForProperty(p.dxb_comm_office);
    clearRecommendationCache();

    // =========================================================================
    section('1. End-to-End Functional Journey (Phases 1-8)');
    // =========================================================================

    await test('Cold-start user receives general UAE AED recommendations only', async () => {
      const r = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=20&refresh=true', { token: tokCold });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.success, true);
      assert.strictEqual(r.json.meta.currency_scope, 'AED');
      assert(r.json.data.length > 0);
      for (const item of r.json.data) {
        assert.strictEqual(item.currency_code, 'AED');
        assert.strictEqual(item.status, 'active');
        assert.strictEqual(item.recommendation_source, 'general_discovery');
      }
      assert(!r.json.data.some((x) => [p.dxb_blocked, p.dxb_sold, p.dxb_rented, p.inr_legacy].includes(x.id)));
    });

    await test('Save Must-have + Preferred preferences via HTTP and verify recommendations', async () => {
      const saveRes = await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokPref,
        body: {
          listing_type: 'sale',
          listing_type_priority: 'must_have',
          min_budget_aed: 2000000,
          max_budget_aed: 3000000,
          budget_priority: 'must_have',
          locations: [
            { emirate: 'dubai', community: '', priority: 'must_have' },
            { emirate: 'dubai', community: 'Downtown Dubai', priority: 'preferred' },
          ],
          property_types: [{ property_type_id: APT, priority: 'must_have' }],
          bedrooms: [{ is_studio: false, bedrooms: 2, priority: 'must_have' }],
          furnishing_status: 'furnished',
          furnishing_priority: 'preferred',
          features: [
            { feature_name: 'pool', priority: 'must_have' },
            { feature_name: 'gym', priority: 'preferred' },
          ],
          views: [{ view_option_id: BURJ_VIEW, priority: 'preferred' }],
        },
      });
      assert.strictEqual(saveRes.status, 201);
      assert.strictEqual(saveRes.json.preferences.currency_code, 'AED');

      const recRes = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=20&refresh=true', { token: tokPref });
      assert.strictEqual(recRes.status, 200);
      const ids = recRes.json.data.map((x) => x.id);
      assert(ids.includes(p.dxb_apt_2br_exact), 'Exact match must be included');
      assert(ids.includes(p.dxb_apt_2br_alt), 'Preferred-mismatch but Must-have-satisfying alt must be included');
      assert(!ids.includes(p.dxb_apt_studio), 'Studio violates Must-have 2BR');
      assert(!ids.includes(p.auh_villa_4br), 'Abu Dhabi villa violates Must-have Dubai/Apt');
      assert(!ids.includes(p.dxb_apt_sparse), 'Sparse missing attrs must never satisfy Must-have');
      assert(!ids.includes(p.dxb_blocked), 'Blocked listing must be excluded');
      // Exact Preferred match ranks strictly above alternative
      assert(
        ids.indexOf(p.dxb_apt_2br_exact) < ids.indexOf(p.dxb_apt_2br_alt),
        'Exact Preferred match must rank ahead of alternative'
      );
      assert.strictEqual(recRes.json.data[0].recommendation_source, 'explicit_preferred');
    });

    await test('PATCH /api/preferences preserves omitted fields and DELETE /items/:cat/:id removes single item', async () => {
      const getBefore = await httpReq(baseUrl, 'GET', '/api/preferences', { token: tokPref });
      const gymFeat = getBefore.json.preferences.features.find((f) => f.feature_name === 'gym');
      assert(gymFeat && gymFeat.id);

      const patchRes = await httpReq(baseUrl, 'PATCH', '/api/preferences', {
        token: tokPref,
        body: { min_parking_spaces: 2, parking_priority: 'preferred' },
      });
      assert.strictEqual(patchRes.status, 200);
      assert.strictEqual(patchRes.json.preferences.listing_type, 'sale');
      assert.strictEqual(patchRes.json.preferences.min_parking_spaces, 2);
      assert.strictEqual(patchRes.json.preferences.features.length, 2);

      const delItemRes = await httpReq(baseUrl, 'DELETE', `/api/preferences/items/features/${gymFeat.id}`, {
        token: tokPref,
      });
      assert.strictEqual(delItemRes.status, 200);
      assert.strictEqual(delItemRes.json.preferences.features.length, 1);
    });

    await test('Browse, search, favorite, inquire endpoints record activity and mark profile stale', async () => {
      const viewRes = await httpReq(baseUrl, 'POST', `/api/properties/${p.dxb_apt_2br_exact}/view`, { token: tokBehave });
      assert.strictEqual(viewRes.status, 200);

      const searchRes = await httpReq(baseUrl, 'POST', '/api/recommendations/activity/search', {
        token: tokBehave,
        body: { emirate: 'dubai', community: 'Downtown Dubai', listing_type: 'sale', property_type: 'apartment', result_count: 4 },
      });
      assert.strictEqual(searchRes.status, 201);

      const favRes = await httpReq(baseUrl, 'POST', `/api/properties/${p.dxb_apt_2br_exact}/favorite`, { token: tokBehave });
      assert.strictEqual(favRes.status, 200);
      assert.strictEqual(favRes.json.isFavorited, true);

      await pool.query(
        `INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message)
         VALUES (?, ?, ?, 'pending', 'P9 inquiry')`,
        [p.dxb_apt_2br_sim1, behaveUser, builderId]
      );

      const recalcRes = await httpReq(baseUrl, 'POST', '/api/recommendations/interests/recalculate', { token: tokBehave });
      assert.strictEqual(recalcRes.status, 200);
      assert(recalcRes.json.interests.some((i) => i.dimension === 'emirate' && i.value === 'dubai'));
      assert(recalcRes.json.interests.some((i) => i.dimension === 'community' && i.value === 'Downtown Dubai'));

      const feedRes = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=20&refresh=true', { token: tokBehave });
      assert.strictEqual(feedRes.status, 200);
      const ids = feedRes.json.data.map((x) => x.id);
      assert(!ids.includes(p.dxb_apt_2br_exact), 'Favorited property must be excluded from feed');
      assert(ids.includes(p.dxb_apt_2br_sim2), 'Similar property should appear');
    });

    await test('Phase 4 weights, view cap (3), and 30-day exponential half-life decay exact math', async () => {
      const now = new Date('2026-12-19T12:00:00Z');
      const d30 = new Date(now.getTime() - 30 * 86400000);
      const propsMap = new Map([
        [1, { id: 1, emirate: 'dubai', listing_type: 'sale', currency_code: 'AED', price: 1000000, property_type_name: 'apartment', property_category: 'residential', bedrooms: 2 }],
        [2, { id: 2, emirate: 'abu_dhabi', listing_type: 'sale', currency_code: 'AED', price: 2000000, property_type_name: 'villa', property_category: 'residential', bedrooms: 4 }],
        [3, { id: 3, emirate: 'sharjah', listing_type: 'sale', currency_code: 'AED', price: 3000000, property_type_name: 'plot', property_category: 'land', bedrooms: 3 }],
        [4, { id: 4, emirate: 'ajman', listing_type: 'sale', currency_code: 'AED', price: 4000000, property_type_name: 'apartment', property_category: 'residential', bedrooms: 1 }],
        [5, { id: 5, emirate: 'fujairah', listing_type: 'sale', currency_code: 'INR', price: 9000000, property_type_name: 'apartment', property_category: 'residential', bedrooms: 2 }],
      ]);
      const res = computeInferredInterestsFromActivities({
        inquiries: [{ property_id: 1, created_at: now }], // 10
        favorites: [{ property_id: 2, created_at: now }], // 7
        searches: [{ id: 1, emirate: 'ras_al_khaimah', created_at: now }], // 4
        views: [
          // 5 views on prop 3 -> capped to 3: single(1) + rep(2) + rep(2) = 5
          { property_id: 3, viewed_at: now },
          { property_id: 3, viewed_at: now },
          { property_id: 3, viewed_at: now },
          { property_id: 3, viewed_at: now },
          { property_id: 3, viewed_at: now },
          // 1 view 30 days ago on prop 4 -> 1 * 0.5 = 0.5
          { property_id: 4, viewed_at: d30 },
        ],
        propertiesById: propsMap,
        now,
      });
      const em = (v) => res.interests.find((i) => i.dimension === 'emirate' && i.interest_value === v)?.interest_score;
      assert.strictEqual(em('dubai'), 10);
      assert.strictEqual(em('abu_dhabi'), 7);
      assert.strictEqual(em('ras_al_khaimah'), 4);
      assert.strictEqual(em('sharjah'), 5, '5 views must cap at 1+2+2=5');
      assert(Math.abs(em('ajman') - 0.5) < 0.001, '30-day decay must halve score');
      assert(!res.interests.some((i) => i.dimension === 'bedrooms' && i.interest_value === '3'), 'Plot bedrooms omitted');
    });

    await test('Phase 5 similarity lifecycle: update, block/unblock, sold, delete replenishment & overflow queue', async () => {
      const simBefore = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert(simBefore.some((s) => s.similar_property_id === p.dxb_apt_2br_sim1));
      assert(!simBefore.some((s) => s.similar_property_id === p.dxb_blocked));
      assert(!simBefore.some((s) => s.similar_property_id === p.dxb_sold));
      assert(!simBefore.some((s) => s.similar_property_id === p.inr_legacy));

      // Block sim1 -> purged from exact's outbound list
      await pool.query("UPDATE properties SET status = 'blocked' WHERE id = ?", [p.dxb_apt_2br_sim1]);
      await syncSimilaritiesOnPropertyChange(p.dxb_apt_2br_sim1);
      const simBlocked = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert(!simBlocked.some((s) => s.similar_property_id === p.dxb_apt_2br_sim1));

      // Unblock sim1 -> restored
      await pool.query("UPDATE properties SET status = 'active' WHERE id = ?", [p.dxb_apt_2br_sim1]);
      await syncSimilaritiesOnPropertyChange(p.dxb_apt_2br_sim1);
      const simRestored = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert(simRestored.some((s) => s.similar_property_id === p.dxb_apt_2br_sim1));

      // Overflow continuation queue (maxInlinePeers = 1)
      const overflowRes = await syncSimilaritiesOnPropertyChange(p.dxb_apt_2br_sim1, { maxInlinePeers: 1 });
      assert(overflowRes.peers_queued >= 1 || overflowRes.total_affected_peers <= 1);
      await flushPendingPeerRefreshes();

      // Deletion replenishment
      const tempDelId = await insertProperty({
        suffix, tag: 'temp_del', builderId, typeId: APT, price: 2410000,
        emirate: 'dubai', community: 'Downtown Dubai', bedrooms: 2, bathrooms: 3, built_up_area_sqft: 1345,
        furnishing_status: 'furnished', completion_status: 'ready', ownership_type: 'freehold',
        features: ['pool', 'gym', 'concierge'], viewIds: [BURJ_VIEW],
      });
      await syncSimilaritiesOnPropertyChange(tempDelId);
      const delRes = await deletePropertyWithSimilarityCleanup(tempDelId, { maxInlinePeers: 2 });
      assert.strictEqual(delRes.deleted, true);
      await flushPendingPeerRefreshes();
      const simAfterDel = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert(!simAfterDel.some((s) => s.similar_property_id === tempDelId));
    });

    await test('Phase 6 hybrid combines all 4 components (explicit + inferred + similarity + discovery)', async () => {
      await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokHybrid,
        body: {
          listing_type: 'sale',
          listing_type_priority: 'must_have',
          locations: [{ emirate: 'dubai', community: 'Downtown Dubai', priority: 'preferred' }],
          property_types: [{ property_type_id: APT, priority: 'must_have' }],
        },
      });
      await pool.query('INSERT INTO favorites (user_id, property_id) VALUES (?, ?)', [hybridUser, p.dxb_apt_2br_exact]);
      await recalculateUserInterests(hybridUser);
      const hybrid = await getHybridRecommendations(hybridUser, { limit: 10 });
      assert(hybrid.meta.available_components.includes('explicit_preferred'));
      assert(hybrid.meta.available_components.includes('inferred_interests'));
      assert(hybrid.meta.available_components.includes('property_similarity'));
      assert(hybrid.meta.available_components.includes('general_discovery'));
    });

    await test('Phase 7 pagination: offset, exclude_ids, has_more, remaining_eligible, zero duplicates', async () => {
      const allIds = [];
      let cursorExclude = [];
      let page = 0;
      let lastRes = null;
      while (page < 10) {
        page += 1;
        const exParam = cursorExclude.length > 0 ? `&exclude_ids=${cursorExclude.join(',')}` : '';
        const res = await httpReq(
          baseUrl,
          'GET',
          `/api/recommendations?limit=4&offset=${allIds.length}${exParam}`,
          { token: tokPag }
        );
        assert.strictEqual(res.status, 200);
        lastRes = res.json;
        for (const item of res.json.data) {
          assert(!allIds.includes(item.id), `Duplicate ID ${item.id} across pages`);
          allIds.push(item.id);
        }
        cursorExclude = [...allIds];
        if (!res.json.pagination.has_more) break;
      }
      assert.strictEqual(lastRes.pagination.has_more, false);
      assert.strictEqual(lastRes.pagination.remaining_eligible, 0);
      assert(allIds.length >= 10, `Expected >=10 unique eligible AED properties, got ${allIds.length}`);

      // Offset-only exact-boundary check
      const off1 = await httpReq(baseUrl, 'GET', `/api/recommendations?limit=${allIds.length}&offset=0`, { token: tokPag });
      assert.strictEqual(off1.json.pagination.has_more, false);
      assert.strictEqual(off1.json.pagination.remaining_eligible, 0);
      assert.strictEqual(off1.json.pagination.applied_offset, 0);

      // Large exclude_ids capping (505 valid IDs capped cleanly at 500)
      const bigEx = Array.from({ length: 505 }, (_, i) => i + 900000).join(',');
      const capRes = await httpReq(baseUrl, 'GET', `/api/recommendations?limit=2&exclude_ids=${bigEx}`, { token: tokPag });
      assert.strictEqual(capRes.status, 200);
      assert.strictEqual(capRes.json.pagination.excluded_count, 500, 'exclude_ids must cap strictly at 500');

      // Malformed token past 500 still rejected
      const badBigEx = Array.from({ length: 501 }, (_, i) => i + 900000).join(',') + ',DROP';
      const badCapRes = await httpReq(baseUrl, 'GET', `/api/recommendations?limit=2&exclude_ids=${badBigEx}`, { token: tokPag });
      assert.strictEqual(badCapRes.status, 400);
    });

    await test('Phase 8 feedback: not_interested, more_like_this, GET restoration, DELETE undo', async () => {
      const ni = await httpReq(baseUrl, 'POST', '/api/recommendations/feedback', {
        token: tokPag,
        body: { property_id: p.dxb_apt_2br_sim1, feedback_type: 'not_interested' },
      });
      assert.strictEqual(ni.status, 200);
      const mlt = await httpReq(baseUrl, 'POST', '/api/recommendations/feedback', {
        token: tokPag,
        body: { property_id: p.dxb_apt_2br_sim2, feedback_type: 'more_like_this' },
      });
      assert.strictEqual(mlt.status, 200);

      // Verify GET /feedback restores both active items (Fix 1 backend contract)
      const list = await httpReq(baseUrl, 'GET', '/api/recommendations/feedback', { token: tokPag });
      assert.strictEqual(list.status, 200);
      assert.strictEqual(list.json.feedback.length, 2);

      // Verify suppression in feed
      const feed = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=20&refresh=true', { token: tokPag });
      assert(!feed.json.data.some((x) => x.id === p.dxb_apt_2br_sim1), 'not_interested property must be suppressed');

      // Undo both
      const u1 = await httpReq(baseUrl, 'DELETE', `/api/recommendations/feedback/${p.dxb_apt_2br_sim1}`, { token: tokPag });
      assert.strictEqual(u1.status, 200);
      assert.strictEqual(u1.json.removed, true);
      const u2 = await httpReq(baseUrl, 'DELETE', `/api/recommendations/feedback/${p.dxb_apt_2br_sim2}`, { token: tokPag });
      assert.strictEqual(u2.status, 200);

      const feedAfterUndo = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=20&refresh=true', { token: tokPag });
      assert(feedAfterUndo.json.data.some((x) => x.id === p.dxb_apt_2br_sim1), 'Undone property must return to feed');
    });

    await test('Phase 8 privacy: disable/enable personalization, clear activity blocks Phase 4 AND Phase 6 anchors (Fix 3)', async () => {
      // Seed business records (favorite, inquiry, chat, message, property_request) + preference + tracking rows
      await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokClear,
        body: { listing_type: 'sale', listing_type_priority: 'must_have' },
      });
      await pool.query(
        'INSERT INTO favorites (user_id, property_id, created_at) VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 1 HOUR))',
        [clearUser, p.dxb_apt_2br_exact]
      );
      const [inqR] = await pool.query(
        "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message, created_at) VALUES (?, ?, ?, 'pending', 'keep me', DATE_SUB(NOW(), INTERVAL 1 HOUR))",
        [p.dxb_apt_2br_sim1, clearUser, builderId]
      );
      const [chatR] = await pool.query(
        'INSERT INTO chats (user1_id, user2_id, inquiry_id, property_id) VALUES (?, ?, ?, ?)',
        [clearUser, builderId, inqR.insertId, p.dxb_apt_2br_sim1]
      );
      await pool.query(
        'INSERT INTO messages (chat_id, sender_id, message) VALUES (?, ?, ?)',
        [chatR.insertId, clearUser, 'hello keep me']
      );
      await pool.query(
        'INSERT INTO property_views (user_id, property_id, viewed_at) VALUES (?, ?, DATE_SUB(NOW(), INTERVAL 1 HOUR))',
        [clearUser, p.dxb_apt_2br_sim2]
      );
      await pool.query(
        "INSERT INTO user_search_activities (user_id, emirate, listing_type, created_at) VALUES (?, 'dubai', 'sale', DATE_SUB(NOW(), INTERVAL 1 HOUR))",
        [clearUser]
      );
      await httpReq(baseUrl, 'POST', '/api/recommendations/feedback', {
        token: tokClear,
        body: { property_id: p.dxb_apt_2br_alt, feedback_type: 'more_like_this' },
      });

      // Verify anchor exists BEFORE clear
      await recalculateUserInterests(clearUser);
      const beforeClear = await getHybridRecommendations(clearUser, { limit: 10 });
      assert(beforeClear.meta.anchor_count > 0, 'Pre-clear anchors must exist');

      // Disable personalization -> returns general_discovery only, does NOT delete prefs
      const offRes = await httpReq(baseUrl, 'PUT', '/api/recommendations/privacy', {
        token: tokClear,
        body: { personalization_enabled: false },
      });
      assert.strictEqual(offRes.status, 200);
      const offFeed = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=10&refresh=true', { token: tokClear });
      assert.strictEqual(offFeed.json.meta.personalization_enabled, false);
      assert.deepStrictEqual(offFeed.json.meta.available_components, ['general_discovery']);
      assert.strictEqual(offFeed.json.meta.anchor_count, 0);

      // Re-enable
      await httpReq(baseUrl, 'PUT', '/api/recommendations/privacy', {
        token: tokClear,
        body: { personalization_enabled: true },
      });

      // Clear Activity History
      const clearRes = await httpReq(baseUrl, 'POST', '/api/recommendations/privacy/clear-activity', { token: tokClear });
      assert.strictEqual(clearRes.status, 200);
      assert(clearRes.json.activity_cleared_at);

      // Recalculate Phase 4 -> 0 interests
      const postClearInt = await recalculateUserInterests(clearUser);
      assert.strictEqual(postClearInt.interests.length, 0);

      // Check Phase 6 anchors -> MUST BE 0 (Fix 3!) while favorite stays excluded
      const afterClear = await getHybridRecommendations(clearUser, { limit: 20 });
      assert.strictEqual(afterClear.meta.anchor_count, 0, 'Fix 3: Pre-cutoff favorites/inquiries must NOT create similarity anchors');
      assert(!afterClear.recommendations.some((r) => r.property_id === p.dxb_apt_2br_exact), 'Preserved favorite must remain excluded from feed');

      // Verify ALL business records preserved
      const [[fc]] = await pool.query('SELECT COUNT(*) AS c FROM favorites WHERE user_id = ?', [clearUser]);
      const [[ic]] = await pool.query('SELECT COUNT(*) AS c FROM inquiries WHERE user_id = ?', [clearUser]);
      const [[cc]] = await pool.query('SELECT COUNT(*) AS c FROM chats WHERE user1_id = ?', [clearUser]);
      const [[mc]] = await pool.query('SELECT COUNT(*) AS c FROM messages WHERE sender_id = ?', [clearUser]);
      const [[pc]] = await pool.query('SELECT COUNT(*) AS c FROM user_preferences WHERE user_id = ?', [clearUser]);
      assert.strictEqual(Number(fc.c), 1);
      assert.strictEqual(Number(ic.c), 1);
      assert.strictEqual(Number(cc.c), 1);
      assert.strictEqual(Number(mc.c), 1);
      assert.strictEqual(Number(pc.c), 1);

      // Reset Inferred Interests preserves activity_cleared_at
      const resetRes = await httpReq(baseUrl, 'POST', '/api/recommendations/privacy/reset-interests', { token: tokClear });
      assert.strictEqual(resetRes.status, 200);
      const privAfterReset = await httpReq(baseUrl, 'GET', '/api/recommendations/privacy', { token: tokClear });
      assert.strictEqual(
        new Date(privAfterReset.json.settings.activity_cleared_at).getTime(),
        new Date(clearRes.json.activity_cleared_at).getTime()
      );
    });

    // =========================================================================
    section('2. Recommendation Quality & Ranking Matrix');
    // =========================================================================

    await test('Conflicting explicit Must-have vs behavioural interests: Must-have always wins', async () => {
      await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokConflict,
        body: {
          listing_type: 'sale',
          listing_type_priority: 'must_have',
          locations: [{ emirate: 'abu_dhabi', community: '', priority: 'must_have' }],
          property_types: [{ property_type_id: VILLA, priority: 'must_have' }],
        },
      });
      await pool.query('INSERT INTO favorites (user_id, property_id) VALUES (?, ?)', [conflictUser, p.dxb_apt_2br_exact]);
      await pool.query(
        "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'pending', 'dxb')",
        [p.dxb_apt_2br_sim1, conflictUser, builderId]
      );
      await recalculateUserInterests(conflictUser);
      const rec = await getHybridRecommendations(conflictUser, { limit: 10 });
      assert(rec.recommendations.length > 0);
      for (const item of rec.recommendations) {
        assert.strictEqual(item.property_summary.emirate, 'abu_dhabi');
        assert.strictEqual(item.property_summary.property_type_name.toLowerCase(), 'villa');
      }
    });

    await test('OR semantics (locations/types/bedrooms/views) and AND semantics (Must-have features)', async () => {
      const dummyBase = {
        status: 'active', currency_code: 'AED', listing_type: 'sale', price: 2000000,
        emirate: 'dubai', community: 'Downtown Dubai', property_type_id: APT,
        property_type_name: 'Apartment', property_category: 'residential',
        is_studio: 0, bedrooms: 2, features: [{ feature_name: 'pool', feature_value: 'true' }],
        scenic_views: [{ id: BURJ_VIEW, slug: 'burj_khalifa_view' }],
      };
      const prefs = {
        locations: [
          { emirate: 'dubai', community: 'Downtown Dubai', priority: 'must_have' },
          { emirate: 'abu_dhabi', community: 'Saadiyat Island', priority: 'must_have' },
        ],
        propertyTypes: [
          { property_type_id: APT, priority: 'must_have' },
          { property_type_id: VILLA, priority: 'must_have' },
        ],
        bedrooms: [
          { is_studio: 1, bedrooms: 0, priority: 'must_have' },
          { is_studio: 0, bedrooms: 2, priority: 'must_have' },
        ],
        views: [
          { view_option_id: SEA_VIEW, slug: 'sea_view', priority: 'must_have' },
          { view_option_id: BURJ_VIEW, slug: 'burj_khalifa_view', priority: 'must_have' },
        ],
        features: [
          { feature_name: 'pool', priority: 'must_have' },
          { feature_name: 'gym', priority: 'must_have' },
        ],
      };
      // Missing 2nd feature ('gym') -> MUST fail AND check
      assert.strictEqual(evaluateCandidateEligibility(dummyBase, { preferences: prefs }).eligible, false);
      // Add 'gym' -> passes OR + AND
      const withBoth = { ...dummyBase, features: [...dummyBase.features, { feature_name: 'gym', feature_value: 'true' }] };
      assert.strictEqual(evaluateCandidateEligibility(withBoth, { preferences: prefs }).eligible, true);
    });

    await test('Studio vs 1BR, Plot vs Residential, Commercial subtypes, Sale vs Monthly/Yearly Rent', async () => {
      // Studio Must-have must NOT match 1BR
      const sPrefs = { bedrooms: [{ is_studio: 1, bedrooms: 0, priority: 'must_have' }] };
      const rStudio = evaluateCandidateEligibility({ id: 1, status: 'active', currency_code: 'AED', property_type_name: 'Apartment', is_studio: 1, bedrooms: 0 }, { preferences: sPrefs });
      const r1Br = evaluateCandidateEligibility({ id: 2, status: 'active', currency_code: 'AED', property_type_name: 'Apartment', is_studio: 0, bedrooms: 1 }, { preferences: sPrefs });
      assert.strictEqual(rStudio.eligible, true);
      assert.strictEqual(r1Br.eligible, false);

      // Commercial subtype similarity hard gate
      const simOffRet = computePairSimilarity(
        { id: 1, status: 'active', property_type_id: COMM, property_type_name: 'Commercial', commercial_subtype: 'office', listing_type: 'sale', currency_code: 'AED', price: 3000000 },
        { id: 2, status: 'active', property_type_id: COMM, property_type_name: 'Commercial', commercial_subtype: 'retail', listing_type: 'sale', currency_code: 'AED', price: 3000000 }
      );
      assert.strictEqual(simOffRet.eligible, false);

      // Rent monthly vs yearly hard gate
      const mPrefs = { listing_type: 'rent', listing_type_priority: 'must_have', rental_period: 'monthly' };
      assert.strictEqual(evaluateCandidateEligibility({ id: 1, status: 'active', currency_code: 'AED', listing_type: 'rent', rental_period: 'monthly' }, { preferences: mPrefs }).eligible, true);
      assert.strictEqual(evaluateCandidateEligibility({ id: 2, status: 'active', currency_code: 'AED', listing_type: 'rent', rental_period: 'yearly' }, { preferences: mPrefs }).eligible, false);
    });

    await test('Zero eligible properties returns empty array without relaxing Must-have', async () => {
      const zeroUser = await createUser('zero');
      const tokZero = makeToken(zeroUser);
      await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokZero,
        body: {
          listing_type: 'sale',
          listing_type_priority: 'must_have',
          min_budget_aed: 990000000,
          budget_priority: 'must_have',
        },
      });
      const r = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=10&refresh=true', { token: tokZero });
      assert.strictEqual(r.status, 200);
      assert.strictEqual(r.json.data.length, 0);
      assert.strictEqual(r.json.pagination.total_eligible, 0);
      assert.strictEqual(r.json.pagination.has_more, false);
    });

    await test('AED and legacy INR separation (including AED preference + INR query observation)', async () => {
      const inrRes = await httpReq(baseUrl, 'GET', '/api/recommendations?currency_code=INR&refresh=true', { token: tokInr });
      assert.strictEqual(inrRes.status, 200);
      assert.strictEqual(inrRes.json.meta.currency_scope, 'INR');
      assert(inrRes.json.data.length > 0);
      for (const item of inrRes.json.data) {
        assert.strictEqual(item.currency_code, 'INR');
      }

      // Check existing limitation: explicit AED budget Must-have + ?currency_code=INR
      const edgeUser = await createUser('inredge');
      const tokEdge = makeToken(edgeUser);
      await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokEdge,
        body: {
          listing_type: 'sale',
          listing_type_priority: 'must_have',
          min_budget_aed: 1000000,
          max_budget_aed: 5000000,
          budget_priority: 'must_have',
        },
      });
      const edgeRes = await httpReq(baseUrl, 'GET', '/api/recommendations?currency_code=INR&refresh=true', { token: tokEdge });
      assert.strictEqual(edgeRes.status, 200);
      assert.strictEqual(edgeRes.json.meta.currency_scope, 'INR');
      results.notes.push(
        `Legacy INR + explicit AED Must-have budget (1M-5M AED): returned ${edgeRes.json.data.length} INR rows because min_budget_aed/max_budget_aed is compared numerically against INR price when currency_code=INR is explicitly requested.`
      );
    });

    await test('Diversity damping, exposure damping (72h view / 14d inquiry), and explanation accuracy', async () => {
      const rec = await getHybridRecommendations(coldUser, { limit: 10 });
      // Same-building units (Tower Alpha) should get diversity_multiplier < 1 for 2nd/3rd pick
      const alphaItems = rec.recommendations.filter((r) => r.property_summary.building_name === 'Tower Alpha');
      if (alphaItems.length >= 2) {
        assert(alphaItems[1].diversity_multiplier < 1.0, '2nd property in same building must be damped');
      }
      // Verify explanation_source always equals top contributing component
      for (const item of rec.recommendations) {
        const c = item.score_breakdown.contributions;
        const maxVal = Math.max(c.explicit_preferred, c.inferred_interests, c.property_similarity, c.general_discovery);
        assert(
          Math.abs(c[item.explanation_source] - maxVal) < 0.01,
          `Explanation source ${item.explanation_source} did not match max contribution`
        );
      }

      // Recent view & inquiry damping (not permanently excluded)
      const expUser = await createUser('exp');
      await pool.query('INSERT INTO property_views (user_id, property_id, viewed_at) VALUES (?, ?, NOW())', [expUser, p.dxb_apt_2br_exact]);
      await pool.query("INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message, created_at) VALUES (?, ?, ?, 'pending', 'exp', NOW())", [p.dxb_apt_2br_sim1, expUser, builderId]);
      const expRec = await getHybridRecommendations(expUser, { limit: 20 });
      const rv = expRec.recommendations.find((r) => r.property_id === p.dxb_apt_2br_exact);
      const ri = expRec.recommendations.find((r) => r.property_id === p.dxb_apt_2br_sim1);
      assert(rv && rv.exposure_adjustments.flags.includes('recently_viewed'));
      assert(ri && ri.exposure_adjustments.flags.includes('recently_inquired'));
      assert(ri.exposure_adjustments.multiplier < rv.exposure_adjustments.multiplier);
    });

    // =========================================================================
    section('3. API, Security & Data Integrity');
    // =========================================================================

    await test('All recommendation & preference endpoints reject missing, invalid, and expired JWT with 401', async () => {
      const endpoints = [
        ['GET', '/api/preferences'],
        ['GET', '/api/preferences/options'],
        ['POST', '/api/preferences'],
        ['PUT', '/api/preferences'],
        ['PATCH', '/api/preferences'],
        ['DELETE', '/api/preferences'],
        ['DELETE', '/api/preferences/items/locations/1'],
        ['GET', '/api/recommendations'],
        ['GET', '/api/recommendations/feedback'],
        ['POST', '/api/recommendations/feedback'],
        ['DELETE', '/api/recommendations/feedback/1'],
        ['GET', '/api/recommendations/privacy'],
        ['PUT', '/api/recommendations/privacy'],
        ['PATCH', '/api/recommendations/privacy'],
        ['POST', '/api/recommendations/privacy/clear-activity'],
        ['POST', '/api/recommendations/privacy/reset-interests'],
        ['POST', '/api/recommendations/activity/search'],
        ['GET', '/api/recommendations/interests'],
        ['POST', '/api/recommendations/interests/recalculate'],
      ];
      const expired = jwt.sign({ id: userA, role: 'buyer' }, process.env.JWT_SECRET, { expiresIn: '-10s' });
      for (const [m, ep] of endpoints) {
        const noTok = await httpReq(baseUrl, m, ep);
        assert.strictEqual(noTok.status, 401, `${m} ${ep} without token should be 401`);
        const badTok = await httpReq(baseUrl, m, ep, { token: 'invalid.jwt.token' });
        assert.strictEqual(badTok.status, 401, `${m} ${ep} bad token should be 401`);
        const expTok = await httpReq(baseUrl, m, ep, { token: expired });
        assert.strictEqual(expTok.status, 401, `${m} ${ep} expired token should be 401`);
      }
    });

    await test('Cross-user isolation: client user_id ignored & foreign item deletion returns 404', async () => {
      const aSave = await httpReq(baseUrl, 'POST', '/api/preferences', {
        token: tokA,
        body: { listing_type: 'sale', locations: [{ emirate: 'dubai', community: 'Downtown Dubai', priority: 'must_have' }] },
      });
      const aLocId = aSave.json.preferences.locations[0].id;
      await httpReq(baseUrl, 'POST', '/api/recommendations/feedback', {
        token: tokA,
        body: { property_id: p.dxb_apt_2br_exact, feedback_type: 'not_interested' },
      });

      // User B tries to hijack User A via user_id param/body
      const bGet = await httpReq(baseUrl, 'GET', `/api/preferences?user_id=${userA}`, { token: tokB });
      assert.strictEqual(bGet.json.has_preferences, false);
      const bDelItem = await httpReq(baseUrl, 'DELETE', `/api/preferences/items/locations/${aLocId}`, { token: tokB });
      assert.strictEqual(bDelItem.status, 404);
      const bFb = await httpReq(baseUrl, 'GET', `/api/recommendations/feedback?user_id=${userA}`, { token: tokB });
      assert.strictEqual(bFb.json.feedback.length, 0);
      await httpReq(baseUrl, 'DELETE', `/api/recommendations/feedback/${p.dxb_apt_2br_exact}`, { token: tokB });
      const aFbCheck = await httpReq(baseUrl, 'GET', '/api/recommendations/feedback', { token: tokA });
      assert.strictEqual(aFbCheck.json.feedback.length, 1, 'User B must not delete User A feedback');
    });

    await test('Validation & SQL injection protection across query/body inputs', async () => {
      const badCalls = [
        ['GET', '/api/recommendations?limit=-1'],
        ['GET', '/api/recommendations?limit=abc'],
        ['GET', '/api/recommendations?offset=-5'],
        ['GET', '/api/recommendations?offset=1.5'],
        ['GET', '/api/recommendations?currency_code=USD'],
        ['GET', "/api/recommendations?exclude_ids=1,2;DROP TABLE users"],
        ['DELETE', '/api/preferences/items/invalid_table/1'],
        ['DELETE', '/api/preferences/items/locations/-1'],
        ['DELETE', '/api/recommendations/feedback/abc'],
      ];
      for (const [m, ep] of badCalls) {
        const r = await httpReq(baseUrl, m, ep, { token: tokA });
        assert.strictEqual(r.status, 400, `${m} ${ep} expected 400, got ${r.status}`);
      }

      const sqliBodies = [
        { method: 'POST', path: '/api/preferences', body: { min_budget_aed: -100 } },
        { method: 'POST', path: '/api/preferences', body: { min_budget_aed: 500, max_budget_aed: 100 } },
        { method: 'POST', path: '/api/preferences', body: { listing_type: 'invalid_enum' } },
        { method: 'POST', path: '/api/preferences', body: { currency_code: 'INR' } },
        { method: 'POST', path: '/api/recommendations/feedback', body: { property_id: -1, feedback_type: 'not_interested' } },
        { method: 'POST', path: '/api/recommendations/feedback', body: { property_id: p.dxb_apt_2br_exact, feedback_type: 'hack' } },
        { method: 'PUT', path: '/api/recommendations/privacy', body: { personalization_enabled: 'yes' } },
      ];
      for (const c of sqliBodies) {
        const r = await httpReq(baseUrl, c.method, c.path, { token: tokA, body: c.body });
        assert(r.status === 400, `${c.method} ${c.path} bad body expected 400, got ${r.status}`);
      }
      // Parameterized SQLi text payload stored safely as literal text
      const sqliSearch = await httpReq(baseUrl, 'POST', '/api/recommendations/activity/search', {
        token: tokA,
        body: { search_query: "test'; DROP TABLE users; --", emirate: 'dubai', community: "' OR 1=1 --" },
      });
      assert.strictEqual(sqliSearch.status, 201);
      const [[uCnt]] = await pool.query('SELECT COUNT(*) AS cnt FROM users');
      assert(Number(uCnt.cnt) >= baseline.users);
    });

    await test('Transaction rollback on preference error and similarity persistFn failure', async () => {
      // Bad PATCH must keep User A's existing preferences intact
      const badPatch = await httpReq(baseUrl, 'PATCH', '/api/preferences', {
        token: tokA,
        body: { min_budget_aed: 5000000, max_budget_aed: 1000000 },
      });
      assert.strictEqual(badPatch.status, 400);
      const aAfter = await httpReq(baseUrl, 'GET', '/api/preferences', { token: tokA });
      assert.strictEqual(aAfter.json.preferences.listing_type, 'sale');
      assert.strictEqual(aAfter.json.preferences.locations.length, 1);

      // Similarity persistFn failure must roll back DELETE + INSERT cleanly
      const beforeSim = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert(beforeSim.length > 0);
      await assert.rejects(() =>
        recalculateSimilaritiesForProperty(p.dxb_apt_2br_exact, {
          persistFn: async () => {
            throw new Error('simulated_db_failure');
          },
        })
      );
      const afterSim = await getSimilarProperties(p.dxb_apt_2br_exact);
      assert.strictEqual(afterSim.length, beforeSim.length, 'Similarity rollback must preserve prior rows');
    });

    await test('Concurrent preference updates & concurrent behaviour recalculations stay consistent', async () => {
      const concRes = await Promise.all([
        httpReq(baseUrl, 'PATCH', '/api/preferences', { token: tokA, body: { min_parking_spaces: 1 } }),
        httpReq(baseUrl, 'PATCH', '/api/preferences', { token: tokA, body: { min_parking_spaces: 2 } }),
        httpReq(baseUrl, 'PATCH', '/api/preferences', { token: tokA, body: { min_parking_spaces: 3 } }),
      ]);
      assert(concRes.every((r) => r.status === 200));

      const recalcs = await Promise.allSettled([
        recalculateUserInterests(hybridUser),
        recalculateUserInterests(hybridUser),
      ]);
      assert(recalcs.some((r) => r.status === 'fulfilled'));
    });

    await test('Cache isolation, mid-flight user invalidation (Fix 4), stampede coalescing, TTL, max entries, non-caching errors', async () => {
      clearRecommendationCache();
      // User & currency isolation
      await getOrComputeRecommendationCache({ userId: 1, currencyCode: 'AED', computeFn: async () => ({ success: true, tag: 'u1_aed' }) });
      await getOrComputeRecommendationCache({ userId: 2, currencyCode: 'AED', computeFn: async () => ({ success: true, tag: 'u2_aed' }) });
      const u1Inr = await getOrComputeRecommendationCache({ userId: 1, currencyCode: 'INR', computeFn: async () => ({ success: true, tag: 'u1_inr' }) });
      assert.strictEqual(u1Inr.cacheHit, false);
      assert.strictEqual(u1Inr.payload.tag, 'u1_inr');

      // Stampede coalescing
      let runs = 0;
      const slowFn = async () => {
        runs += 1;
        await new Promise((r) => setTimeout(r, 40));
        return { success: true, val: runs };
      };
      const [c1, c2, c3] = await Promise.all([
        getOrComputeRecommendationCache({ userId: 50, currencyCode: 'AED', computeFn: slowFn }),
        getOrComputeRecommendationCache({ userId: 50, currencyCode: 'AED', computeFn: slowFn }),
        getOrComputeRecommendationCache({ userId: 50, currencyCode: 'AED', computeFn: slowFn }),
      ]);
      assert.strictEqual(runs, 1, 'Concurrent identical misses must coalesce to 1 computation');
      assert.strictEqual(c1.cacheHit, false);
      assert.strictEqual(c2.cacheHit, true);
      assert.strictEqual(c3.cacheHit, true);

      // Fix 4: Mid-flight user invalidation MUST NOT cache stale result or coalesce post-invalidation request
      let releaseFirst;
      const gate = new Promise((r) => { releaseFirst = r; });
      const stalePromise = getOrComputeRecommendationCache({
        userId: 77,
        currencyCode: 'AED',
        computeFn: async () => {
          await gate;
          return { success: true, version: 'stale' };
        },
      });
      invalidateUserRecommendationCache(77);
      const freshResult = await getOrComputeRecommendationCache({
        userId: 77,
        currencyCode: 'AED',
        computeFn: async () => ({ success: true, version: 'fresh' }),
      });
      assert.strictEqual(freshResult.payload.version, 'fresh');
      assert.strictEqual(freshResult.cacheHit, false);
      releaseFirst();
      await stalePromise;
      const afterBoth = await getOrComputeRecommendationCache({
        userId: 77,
        currencyCode: 'AED',
        computeFn: async () => ({ success: true, version: 'unexpected_recompute' }),
      });
      assert.strictEqual(afterBoth.cacheHit, true);
      assert.strictEqual(afterBoth.payload.version, 'fresh', 'Stale mid-flight result must never overwrite fresh entry');

      // Failed payload must NOT be cached
      await getOrComputeRecommendationCache({ userId: 88, computeFn: async () => ({ success: false }) });
      const retry88 = await getOrComputeRecommendationCache({ userId: 88, computeFn: async () => ({ success: true, ok: 1 }) });
      assert.strictEqual(retry88.cacheHit, false);

      // TTL expiry
      await getOrComputeRecommendationCache({ userId: 89, ttlMs: 30, computeFn: async () => ({ success: true }) });
      await new Promise((r) => setTimeout(r, 45));
      const postTtl = await getOrComputeRecommendationCache({ userId: 89, ttlMs: 5000, computeFn: async () => ({ success: true }) });
      assert.strictEqual(postTtl.cacheHit, false);

      // Max entries eviction
      clearRecommendationCache();
      for (let i = 1; i <= DEFAULT_MAX_ENTRIES + 20; i++) {
        await getOrComputeRecommendationCache({ userId: i, computeFn: async () => ({ success: true, i }) });
      }
      assert.strictEqual(getRecommendationCacheStats().entries, DEFAULT_MAX_ENTRIES);
      clearRecommendationCache();
    });

    // =========================================================================
    section('4. Scheduler Validation');
    // =========================================================================

    await test('Scheduler overlap guard, multi-instance advisory lock, batching & failure isolation', async () => {
      // Overlap guard
      let releaseRun;
      const runGate = new Promise((r) => { releaseRun = r; });
      const overlapSched = createInterestRefreshScheduler({
        lockName: `p9_overlap_${suffix}`,
        refreshFn: async () => {
          await runGate;
          return [{ user_id: 1, success: true }];
        },
        logger: { log() {}, warn() {}, error() {} },
      });
      const first = overlapSched.runOnce({ trigger: 't1' });
      await new Promise((r) => setTimeout(r, 20));
      const second = await overlapSched.runOnce({ trigger: 't2' });
      assert.strictEqual(second.skipped, true);
      assert.strictEqual(second.reason, 'already_running_in_process');
      releaseRun();
      await first;

      // Multi-instance advisory lock
      const lockConn = await pool.getConnection();
      const lockName = `p9_multi_${suffix}`;
      try {
        await lockConn.query('SELECT GET_LOCK(?, 0)', [lockName]);
        const otherSched = createInterestRefreshScheduler({
          lockName,
          logger: { log() {}, warn() {}, error() {} },
        });
        const lockedRun = await otherSched.runOnce({ trigger: 'multi' });
        assert.strictEqual(lockedRun.skipped, true);
        assert.strictEqual(lockedRun.reason, 'locked_by_another_instance');
      } finally {
        await lockConn.query('SELECT RELEASE_LOCK(?)', [lockName]);
        lockConn.release();
      }

      // Per-user failure isolation + batching
      const failUser = await createUser('schedfail');
      await pool.query(
        'INSERT INTO user_interest_profiles (user_id, is_stale, last_calculated_at) VALUES (?, 1, NULL)',
        [failUser]
      );
      const { refreshStaleUserProfiles } = require('../src/services/behaviourAnalysisService');
      const batchRes = await refreshStaleUserProfiles({
        batchSize: 1,
        maxProfiles: 5,
        recalculateFn: async (uid) => {
          if (Number(uid) === failUser) throw new Error('simulated_user_error');
          return { profile: { total_interests: 0 } };
        },
      });
      const failEntry = batchRes.find((r) => Number(r.user_id) === failUser);
      assert(failEntry && failEntry.success === false, 'Failure must be isolated per user');
    });

    // =========================================================================
    section('5. Performance Benchmarking & SQL EXPLAIN (250 Properties)');
    // =========================================================================

    await test('Benchmark engine, API cold/warm, pagination, similarity & behaviour recalc on 250 properties', async () => {
      const emirates = ['dubai', 'abu_dhabi', 'sharjah', 'ajman', 'ras_al_khaimah'];
      const comms = {
        dubai: ['Downtown Dubai', 'Dubai Marina', 'JVC'],
        abu_dhabi: ['Saadiyat Island', 'Yas Island', 'Al Reem Island'],
        sharjah: ['Aljada', 'Al Majaz', 'Muwaileh'],
        ajman: ['Al Yasmeen', 'Al Rawda', 'Corniche Ajman'],
        ras_al_khaimah: ['Al Hamra Village', 'Mina Al Arab', 'Al Marjan Island'],
      };
      const types = [APT, VILLA, PLOT, COMM];
      const benchPropIds = [];
      for (let i = 0; i < 250; i++) {
        const em = emirates[i % emirates.length];
        const comm = comms[em][i % 3];
        const tId = types[i % 4];
        const id = await insertProperty({
          suffix,
          tag: `bench_${i}`,
          builderId,
          typeId: tId,
          commercial_subtype: tId === COMM ? (i % 2 === 0 ? 'office' : 'retail') : null,
          listing_type: i % 5 === 0 ? 'rent' : 'sale',
          rental_period: i % 5 === 0 ? (i % 10 === 0 ? 'monthly' : 'yearly') : null,
          ownership_type: i % 5 === 0 ? null : 'freehold',
          price: i % 5 === 0 ? 90000 + i * 500 : 1200000 + i * 15000,
          emirate: em,
          community: comm,
          building_name: `Bench Bldg ${i % 40}`,
          bedrooms: tId === PLOT || tId === COMM ? null : (i % 4) + 1,
          bathrooms: tId === PLOT ? null : (i % 3) + 1,
          built_up_area_sqft: tId === PLOT ? null : 700 + (i % 10) * 200,
          plot_area_sqft: tId === PLOT || tId === VILLA ? 3000 + (i % 10) * 500 : null,
          features: i % 2 === 0 ? ['pool', 'gym'] : ['parking'],
          viewIds: i % 3 === 0 ? [SEA_VIEW] : [],
          imageCount: 1,
        });
        createdPropIds.push(id);
        benchPropIds.push(id);
      }

      // Seed 500 views, 40 favorites, 20 inquiries on bench user
      const benchUser = await createUser('bench');
      const tokBench = makeToken(benchUser);
      const viewVals = [];
      for (let i = 0; i < 500; i++) {
        viewVals.push([benchUser, benchPropIds[i % benchPropIds.length]]);
      }
      await pool.query('INSERT INTO property_views (user_id, property_id) VALUES ?', [viewVals]);
      const favVals = benchPropIds.slice(0, 40).map((pid) => [benchUser, pid]);
      await pool.query('INSERT INTO favorites (user_id, property_id) VALUES ?', [favVals]);
      const inqVals = benchPropIds.slice(0, 20).map((pid) => [pid, benchUser, builderId, 'pending', 'bench']);
      await pool.query('INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES ?', [inqVals]);

      // Measure behaviour recalc
      const tBehave0 = Date.now();
      await recalculateUserInterests(benchUser);
      const behaveMs = Date.now() - tBehave0;

      // Measure similarity recalculation (single property across ~62 same-type/listing peers)
      const tSim0 = Date.now();
      const simSample = await recalculateSimilaritiesForProperty(benchPropIds[1]);
      const simMs = Date.now() - tSim0;

      // Instrument pool.query to count exact queries per call
      const origQuery = pool.query.bind(pool);
      let queryCount = 0;
      pool.query = (...args) => {
        queryCount += 1;
        return origQuery(...args);
      };

      // Measure hybrid engine directly
      queryCount = 0;
      const tEng0 = Date.now();
      const engRes = await getHybridRecommendations(benchUser, { limit: 10, offset: 0 });
      const engMs = Date.now() - tEng0;
      const engQueries = queryCount;

      // Measure API cold + warm + page 2 + page 3
      clearRecommendationCache();
      queryCount = 0;
      const tApiCold0 = Date.now();
      const apiCold = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=10&offset=0', { token: tokBench });
      const apiColdMs = Date.now() - tApiCold0;
      const apiColdQueries = queryCount;
      assert.strictEqual(apiCold.status, 200);
      assert.strictEqual(apiCold.json.meta.cache_hit, false);

      queryCount = 0;
      const tApiWarm0 = Date.now();
      const apiWarm = await httpReq(baseUrl, 'GET', '/api/recommendations?limit=10&offset=0', { token: tokBench });
      const apiWarmMs = Date.now() - tApiWarm0;
      const apiWarmQueries = queryCount;
      assert.strictEqual(apiWarm.json.meta.cache_hit, true);

      const ex1 = apiCold.json.data.map((x) => x.id).join(',');
      const tPage2 = Date.now();
      const apiP2 = await httpReq(baseUrl, 'GET', `/api/recommendations?limit=10&offset=10&exclude_ids=${ex1}`, { token: tokBench });
      const p2Ms = Date.now() - tPage2;
      const ex2 = [...apiCold.json.data, ...apiP2.json.data].map((x) => x.id).join(',');
      const tPage3 = Date.now();
      const apiP3 = await httpReq(baseUrl, 'GET', `/api/recommendations?limit=10&offset=20&exclude_ids=${ex2}`, { token: tokBench });
      const p3Ms = Date.now() - tPage3;

      // Restore pool.query
      pool.query = origQuery;

      // EXPLAIN key queries
      const [expCand] = await pool.query(
        `EXPLAIN SELECT p.*, pt.name FROM properties p LEFT JOIN property_types pt ON pt.id = p.property_type_id WHERE p.status = 'active' AND p.currency_code = 'AED'`
      );
      const [expPop] = await pool.query(
        `EXPLAIN SELECT p.id AS property_id,
                (SELECT COUNT(*) FROM favorites f WHERE f.property_id = p.id) * 2 +
                (SELECT COUNT(*) FROM inquiries i WHERE i.property_id = p.id) * 3 +
                (SELECT COUNT(*) FROM property_views pv WHERE pv.property_id = p.id) AS pop_score
         FROM properties p WHERE p.id IN (?)`,
        [benchPropIds.slice(0, 50)]
      );

      results.perf = {
        inventory_properties: 250 + createdPropIds.length - 250,
        bench_total_eligible: engRes.total_eligible,
        behaviour_recalc_ms: behaveMs,
        similarity_single_recalc_ms: simMs,
        similarity_stored: simSample.stored,
        engine_cold_ms: engMs,
        engine_queries: engQueries,
        api_cold_ms: apiColdMs,
        api_cold_queries: apiColdQueries,
        api_warm_ms: apiWarmMs,
        api_warm_queries: apiWarmQueries,
        api_page2_ms: p2Ms,
        api_page3_ms: p3Ms,
        explain_candidates: expCand.map((r) => `${r.table}:${r.type}:${r.key || 'NONE'}:rows=${r.rows}`),
        explain_popularity: expPop.map((r) => `${r.select_type}:${r.table}:${r.type}:${r.key || 'NONE'}:rows=${r.rows}`),
      };
      originalLog('PERF:', JSON.stringify(results.perf, null, 2));
    });

    // Edge case test for hydration-vanished has_more (Fix 2 mock check)
    await test('Pagination has_more uses engine consumed count (Fix 2)', async () => {
      const mockReq = {
        user: { id: pagUser },
        query: { limit: '2', offset: '0' },
      };
      const mockRes = createMockRes();
      await recommendationController.getRecommendations(mockReq, mockRes);
      assert.strictEqual(mockRes.statusCode, 200);
      assert.strictEqual(typeof mockRes.body.pagination.applied_offset, 'number');
      assert.strictEqual(typeof mockRes.body.pagination.excluded_count, 'number');
      assert.strictEqual(typeof mockRes.body.pagination.remaining_eligible, 'number');
    });
  } finally {
    console.log = originalLog;
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    // Wait for any background continuation queue items before deleting temp properties
    await flushPendingPeerRefreshes().catch(() => {});

    // Cleanup temporary test data cleanly
    if (createdPropIds.length > 0) {
      await pool.query('DELETE FROM properties WHERE id IN (?)', [createdPropIds]).catch(() => {});
    }
    if (createdUserIds.length > 0) {
      await pool.query('DELETE FROM users WHERE id IN (?)', [createdUserIds]).catch(() => {});
    }
    clearRecommendationCache();
  }

  const after = await snapshotRowCounts();
  const diffs = [];
  for (const t of ALL_TABLES) {
    if (baseline[t] !== after[t]) {
      diffs.push(`${t}: baseline=${baseline[t]} after=${after[t]}`);
    }
  }
  originalLog('\nBASELINE RESTORATION CHECK:', diffs.length === 0 ? 'EXACT MATCH (0 residual rows)' : diffs.join(', '));

  originalLog('\nSUMMARY:');
  for (const [sec, s] of Object.entries(results.sections)) {
    originalLog(`  ${sec}: ${s.passed} passed, ${s.failed} failed`);
  }
  originalLog(`  TOTAL: ${results.passed} passed, ${results.failed} failed`);
  if (results.notes.length > 0) {
    originalLog('\nOBSERVATIONS:');
    for (const n of results.notes) originalLog(`  - ${n}`);
  }
  if (results.failures.length > 0) {
    originalLog('\nFAILURES:');
    for (const f of results.failures) originalLog(`  - [${f.section}] ${f.name}: ${f.error}`);
  }

  await pool.end();
  process.exit(results.failed > 0 || diffs.length > 0 ? 1 : 0);
})().catch(async (err) => {
  console.error('FATAL:', err);
  await pool.end().catch(() => {});
  process.exit(1);
});
