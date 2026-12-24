/**
 * Phase 3 Automated Test Suite — Builder Agent Performance & Deal Tracking
 *
 * Non-destructive: creates isolated temporary users, properties, property_requests,
 * inquiries, assignments, and deals, exercises real Express HTTP endpoints with
 * signed JWT tokens, verifies every requirement & edge case, and cleans up ALL
 * synthetic test rows verifying exact post-Migration-009 baseline counts.
 */
const path = require('path');
const http = require('http');
const assert = require('assert');
const backendDir = path.resolve(__dirname, '..', '..');
require(path.join(backendDir, 'node_modules/dotenv')).config({ path: path.join(backendDir, '.env') });
const jwt = require(path.join(backendDir, 'node_modules/jsonwebtoken'));
const pool = require('../config/db');
const app = require('../app');
const {
  backfillApprovedPropertyRequests,
} = require('../../database/migrations/run_009_assignment_end_state_and_backfill');

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL: ${name}`);
    console.error(`        ${err.message}`);
  }
}

function signToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
}

async function apiRequest(baseUrl, method, urlPath, { token = null, body = undefined } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

async function getBaselineCounts(conn) {
  const [rows] = await conn.query(`
    SELECT 'users' AS tbl, COUNT(*) AS cnt FROM users
    UNION ALL SELECT 'builder_agents', COUNT(*) FROM builder_agents
    UNION ALL SELECT 'builder_agent_requests', COUNT(*) FROM builder_agent_requests
    UNION ALL SELECT 'property_agent_assignments', COUNT(*) FROM property_agent_assignments
    UNION ALL SELECT 'property_requests', COUNT(*) FROM property_requests
    UNION ALL SELECT 'properties', COUNT(*) FROM properties
    UNION ALL SELECT 'inquiries', COUNT(*) FROM inquiries
    UNION ALL SELECT 'property_deals', COUNT(*) FROM property_deals
    UNION ALL SELECT 'notifications', COUNT(*) FROM notifications
  `);
  const map = {};
  for (const r of rows) map[r.tbl] = Number(r.cnt);
  return map;
}

(async () => {
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/api`;

  // Suppress noisy app request logs during test output
  const origLog = console.log;
  const silentLog = () => {};
  const tLog = (...args) => origLog(...args);

  const conn = await pool.getConnection();
  const baselineCounts = await getBaselineCounts(conn);
  const created = {
    userIds: [],
    propertyIds: [],
    prIds: [],
    inqIds: [],
    dealIds: [],
    paaIds: [],
    barIds: [],
  };

  try {
    tLog('\n=== Phase 3 Automated Test Suite ===');
    tLog('Baseline:', JSON.stringify(baselineCounts));

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const createUser = async (role, label) => {
      const email = `p3_${label}_${suffix}@example.test`;
      const [res] = await conn.query(
        'INSERT INTO users (name, email, phone, role, is_verified, is_blocked) VALUES (?, ?, ?, ?, 1, 0)',
        [`P3 ${label}`, email, `+97150${Math.floor(1000000 + Math.random() * 8999999)}`, role]
      );
      const user = { id: res.insertId, role, email, name: `P3 ${label}` };
      created.userIds.push(user.id);
      return { ...user, token: signToken(user) };
    };

    const builder1 = await createUser('builder', 'builder1');
    const builder2 = await createUser('builder', 'builder2');
    const agent1 = await createUser('agent', 'agent1');
    const agent2 = await createUser('agent', 'agent2');
    const buyer = await createUser('buyer', 'buyer');

    const [[ptRow]] = await conn.query('SELECT id FROM property_types ORDER BY id ASC LIMIT 1');
    const propTypeId = ptRow.id;

    const createProperty = async (ownerId, label, { price = 1500000, status = 'active', listingType = 'sale', ownerRole = 'builder' } = {}) => {
      const [res] = await conn.query(
        `INSERT INTO properties
         (title, description, price, currency_code, listing_type, property_type_id, address, emirate, community, city, state, uploaded_by, uploaded_by_role, is_verified, status)
         VALUES (?, ?, ?, 'AED', ?, ?, 'Test Address', 'dubai', 'Dubai Marina', 'Dubai', 'UAE', ?, ?, 1, ?)`,
        [`P3 ${label} ${suffix}`, 'Phase 3 test property', price, listingType, propTypeId, ownerId, ownerRole, status]
      );
      created.propertyIds.push(res.insertId);
      return res.insertId;
    };

    // Temporarily silence Express logger noise during HTTP assertions
    console.log = silentLog;

    // ─── 1. Auth & Role Protection ──────────────────────────────────────────
    tLog('\n=== 1. Authentication & Role Authorization ===');
    await test('Unauthenticated requests rejected with 401 on new builder endpoints', async () => {
      for (const [m, p] of [
        ['GET', '/builder/agents/performance'],
        ['GET', `/builder/agents/${agent1.id}/performance`],
        ['GET', `/builder/agents/${agent1.id}/listings`],
        ['POST', `/builder/agents/${agent1.id}/remove`],
        ['POST', '/builder/deals'],
        ['GET', '/builder/deals'],
        ['PATCH', '/builder/deals/1/void'],
      ]) {
        const res = await apiRequest(baseUrl, m, p);
        assert.strictEqual(res.status, 401, `${m} ${p} expected 401, got ${res.status}`);
      }
    });

    await test('Buyer and Agent roles rejected with 403 on builder performance & deal endpoints', async () => {
      for (const actor of [buyer, agent1]) {
        const r1 = await apiRequest(baseUrl, 'GET', '/builder/agents/performance', { token: actor.token });
        assert.strictEqual(r1.status, 403);
        const r2 = await apiRequest(baseUrl, 'POST', '/builder/deals', { token: actor.token, body: {} });
        assert.strictEqual(r2.status, 403);
      }
    });

    // ─── 2. chk_paa_end_state Constraint ────────────────────────────────────
    tLog('\n=== 2. Database End-State Constraint ===');
    const propConstraintTest = await createProperty(builder1.id, 'ConstraintProp');
    await test('chk_paa_end_state rejects status=ended with ended_at=NULL', async () => {
      await assert.rejects(
        () =>
          conn.query(
            `INSERT INTO property_agent_assignments
             (property_id, agent_id, builder_id, status, end_reason, ended_at)
             VALUES (?, ?, ?, 'ended', 'unassigned', NULL)`,
            [propConstraintTest, agent1.id, builder1.id]
          ),
        (err) => err.code === 'ER_CHECK_CONSTRAINT_VIOLATED'
      );
    });

    // ─── 3. Verified Backfill, Idempotency & Ambiguous Exclusion ────────────
    tLog('\n=== 3. Verified Backfill & Ambiguous Request Exclusion ===');
    const bfValidProp = await createProperty(builder1.id, 'BackfillValid');
    const bfMismatchProp = await createProperty(builder2.id, 'BackfillMismatch');
    const bfConflictProp = await createProperty(builder1.id, 'BackfillConflict');
    const bfInvalidAgentProp = await createProperty(builder1.id, 'BackfillInvalidAgent');
    const bfPendingProp = await createProperty(builder1.id, 'BackfillPending');

    const [conflictAssign] = await conn.query(
      `INSERT INTO property_agent_assignments
       (property_id, agent_id, builder_id, assignment_origin, status, assigned_by)
       VALUES (?, ?, ?, 'builder_assigned', 'active', ?)`,
      [bfConflictProp, agent2.id, builder1.id, builder1.id]
    );
    created.paaIds.push(conflictAssign.insertId);

    const insertPr = async (propId, agentId, builderId, status) => {
      const [res] = await conn.query(
        `INSERT INTO property_requests (property_id, agent_id, builder_id, status, responded_at)
         VALUES (?, ?, ?, ?, ?)`,
        [propId, agentId, builderId, status, status === 'approved' ? new Date() : null]
      );
      created.prIds.push(res.insertId);
      return res.insertId;
    };

    const prValid = await insertPr(bfValidProp, agent1.id, builder1.id, 'approved');
    const prMismatch = await insertPr(bfMismatchProp, agent1.id, builder1.id, 'approved');
    const prConflict = await insertPr(bfConflictProp, agent1.id, builder1.id, 'approved');
    const prInvalidAgent = await insertPr(bfInvalidAgentProp, buyer.id, builder1.id, 'approved');
    const prPending = await insertPr(bfPendingProp, agent1.id, builder1.id, 'pending');

    await test('Backfill inserts valid approved request and excludes ambiguous ones with reasons', async () => {
      const summary1 = await backfillApprovedPropertyRequests(conn, {
        requestIds: [prValid, prMismatch, prConflict, prInvalidAgent, prPending],
      });
      // Only approved rows are scanned (pending excluded from scan)
      assert.strictEqual(summary1.totalApprovedScanned, 4);
      assert.strictEqual(summary1.eligible, 1);
      assert.strictEqual(summary1.inserted, 1);
      assert.strictEqual(summary1.skipped, 0);
      assert.strictEqual(summary1.excludedCount, 3);
      assert.deepStrictEqual(summary1.insertedIds, [prValid]);

      const reasonById = Object.fromEntries(summary1.excluded.map((e) => [e.requestId, e.reason]));
      assert.strictEqual(reasonById[prMismatch], 'property_owner_mismatch');
      assert.strictEqual(reasonById[prConflict], 'active_assignment_conflict');
      assert.strictEqual(reasonById[prInvalidAgent], 'invalid_agent');

      // Second run is strictly idempotent (0 inserted, 1 skipped)
      const summary2 = await backfillApprovedPropertyRequests(conn, {
        requestIds: [prValid, prMismatch, prConflict, prInvalidAgent, prPending],
      });
      assert.strictEqual(summary2.inserted, 0);
      assert.strictEqual(summary2.skipped, 1);
      assert.deepStrictEqual(summary2.skippedIds, [prValid]);
      assert.strictEqual(summary2.excludedCount, 3);
    });

    // ─── 4. Appoint Agents & Both Assignment Origins ────────────────────────
    tLog('\n=== 4. Appointment & Both Assignment Origins ===');
    // Hire agent1 under builder1 via real API flow
    await test('Builder1 hires Agent1 and Agent1 accepts', async () => {
      const hireRes = await apiRequest(baseUrl, 'POST', `/builder/assign-agent/agents/${agent1.id}/hire`, {
        token: builder1.token,
      });
      assert.strictEqual(hireRes.status, 200);
      assert(hireRes.data.requestId);
      created.barIds.push(hireRes.data.requestId);

      const accRes = await apiRequest(baseUrl, 'POST', `/agent/hire-requests/${hireRes.data.requestId}/accept`, {
        token: agent1.token,
      });
      assert.strictEqual(accRes.status, 200);
      assert.strictEqual(accRes.data.success, true);
    });

    // Also appoint agent1 under builder2 to test cross-builder isolation
    await conn.query(
      "INSERT INTO builder_agents (builder_id, agent_id, status) VALUES (?, ?, 'active')",
      [builder2.id, agent1.id]
    );
    await conn.query(
      "INSERT INTO builder_agents (builder_id, agent_id, status) VALUES (?, ?, 'active')",
      [builder1.id, agent2.id]
    );

    const propA = await createProperty(builder1.id, 'PropA_BuilderAssigned', { price: 2000000, listingType: 'rent' });
    const propB = await createProperty(builder1.id, 'PropB_AgentSubmitted', { price: 3500000, listingType: 'sale', status: 'blocked' });
    const propBuilder2 = await createProperty(builder2.id, 'PropB2_OtherBuilder', { price: 9900000, listingType: 'sale' });

    const prPropB = await insertPr(propB, agent1.id, builder1.id, 'pending');

    await test('Explicit builder assignment creates builder_assigned origin; approveRequest creates agent_submission_approved origin', async () => {
      const assignA = await apiRequest(baseUrl, 'POST', `/builder/assign-agent/properties/${propA}/assign`, {
        token: builder1.token,
        body: { agentId: agent1.id },
      });
      assert.strictEqual(assignA.status, 200);

      const approveB = await apiRequest(baseUrl, 'PUT', `/property-requests/${prPropB}/approve`, {
        token: builder1.token,
      });
      assert.strictEqual(approveB.status, 200);

      // Assign Builder2 property to same Agent1 (must NEVER leak to Builder1)
      const assignB2 = await apiRequest(baseUrl, 'POST', `/builder/assign-agent/properties/${propBuilder2}/assign`, {
        token: builder2.token,
        body: { agentId: agent1.id },
      });
      assert.strictEqual(assignB2.status, 200);

      // Verify both origins appear under Builder1 for Agent1 (and PropB2 is absent)
      const listRes = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/listings`, {
        token: builder1.token,
      });
      assert.strictEqual(listRes.status, 200);
      const ids = listRes.data.listings.map((l) => l.id);
      assert(ids.includes(propA), 'PropA missing');
      assert(ids.includes(propB), 'PropB missing');
      assert(ids.includes(bfValidProp), 'Backfilled prop missing');
      assert(!ids.includes(propBuilder2), 'Cross-builder property leaked!');

      const byId = Object.fromEntries(listRes.data.listings.map((l) => [l.id, l]));
      assert.strictEqual(byId[propA].assignment.origin, 'builder_assigned');
      assert.strictEqual(byId[propB].assignment.origin, 'agent_submission_approved');
      assert.strictEqual(byId[propB].assignment.sourcePropertyRequestId, prPropB);
    });

    // ─── 5. Explicit Deal Attribution & Multi-Transaction History ───────────
    tLog('\n=== 5. Explicit Deal Attribution & Multi-Transaction History ===');
    let dealBuilderRentId = null;
    let dealAgentRentId = null;
    let dealAgentSaleId = null;

    await test('Builder-closed deal MUST have null agent and MUST NOT credit assigned agent', async () => {
      // Reject builder role with non-null attributedAgentId
      const badRes = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'rented',
          attributedToRole: 'builder',
          attributedAgentId: agent1.id,
        },
      });
      assert.strictEqual(badRes.status, 400);

      // Record valid builder-closed rental deal on PropA (which IS assigned to Agent1)
      const okRes = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'rented',
          attributedToRole: 'builder',
          attributedAgentId: null,
          dealPrice: 120000,
          currencyCode: 'AED',
          closedAt: '2026-01-15T10:00:00Z',
          notes: 'Builder closed directly',
        },
      });
      assert.strictEqual(okRes.status, 201);
      assert.strictEqual(okRes.data.deal.attributedToRole, 'builder');
      assert.strictEqual(okRes.data.deal.attributedAgentId, null);
      dealBuilderRentId = okRes.data.deal.id;
      created.dealIds.push(dealBuilderRentId);

      // Agent1 must still have 0 attributed deals!
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.status, 200);
      assert.strictEqual(perf.data.agent.totalDealsClosed, 0);
      assert.strictEqual(perf.data.agent.soldDealsCount, 0);
      assert.strictEqual(perf.data.agent.rentedDealsCount, 0);
    });

    await test('Multiple legitimate deals on one property (rent -> rent -> sale) credit accurately', async () => {
      const [inqRes] = await conn.query(
        "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'accepted', 'P3 test')",
        [propA, buyer.id, builder1.id]
      );
      const inquiryId = inqRes.insertId;
      created.inqIds.push(inquiryId);

      // Deal 2 on same PropA: rented again, credited to Agent1
      const dRent = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'rented',
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
          dealPrice: 130000,
          closedAt: '2026-06-01T10:00:00Z',
        },
      });
      assert.strictEqual(dRent.status, 201);
      dealAgentRentId = dRent.data.deal.id;
      created.dealIds.push(dealAgentRentId);

      // Deal 3 on same PropA: sold, credited to Agent1, linked to inquiryId
      const dSale = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'sold',
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
          inquiryId,
          dealPrice: 2100000,
          closedAt: '2026-12-01T10:00:00Z',
        },
      });
      assert.strictEqual(dSale.status, 201);
      dealAgentSaleId = dSale.data.deal.id;
      created.dealIds.push(dealAgentSaleId);

      // Duplicate sale rejected (409)
      const dupSale = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'sold',
          attributedToRole: 'builder',
        },
      });
      assert.strictEqual(dupSale.status, 409);

      // Mismatched inquiryId (inquiry belongs to propA, not propB) rejected (400)
      const mismatchInq = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propB,
          dealType: 'sold',
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
          inquiryId,
        },
      });
      assert.strictEqual(mismatchInq.status, 400);

      // Duplicate inquiryId on matching property rejected (409)
      const dupInq = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propA,
          dealType: 'sold',
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
          inquiryId,
          syncPropertyStatus: false,
        },
      });
      assert.strictEqual(dupInq.status, 409);

      // Verify exact Agent1 counts (2 deals: 1 sold, 1 rented — NOT counting builder's deal!)
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.data.agent.totalDealsClosed, 2);
      assert.strictEqual(perf.data.agent.soldDealsCount, 1);
      assert.strictEqual(perf.data.agent.rentedDealsCount, 1);

      // Verify legacy AssignAgent & AgentsDirectory endpoints also expose real dynamic deal counts
      const hiredRes = await apiRequest(baseUrl, 'GET', '/builder/assign-agent/agents', {
        token: builder1.token,
      });
      const hiredA1 = hiredRes.data.agents.find((a) => a.id === String(agent1.id));
      assert.strictEqual(hiredA1.deals, 2);
      assert.strictEqual(hiredA1.soldCount, 1);
      assert.strictEqual(hiredA1.rentedCount, 1);

      const dirRes = await apiRequest(baseUrl, 'GET', '/builder/agents', {
        token: builder1.token,
      });
      const dirA1 = dirRes.data.agents.find((a) => a.id === agent1.id);
      assert.strictEqual(dirA1.dealsClosed, 2);
      assert.strictEqual(dirA1.soldCount, 1);
      assert.strictEqual(dirA1.rentedCount, 1);
    });

    await test('Voiding a deal requires reason, excludes from counts, and restores property status to prior closed deal', async () => {
      const noReason = await apiRequest(baseUrl, 'PATCH', `/builder/deals/${dealAgentSaleId}/void`, {
        token: builder1.token,
        body: {},
      });
      assert.strictEqual(noReason.status, 400);

      const voidRes = await apiRequest(baseUrl, 'PATCH', `/builder/deals/${dealAgentSaleId}/void`, {
        token: builder1.token,
        body: { reason: 'Buyer financing fell through' },
      });
      assert.strictEqual(voidRes.status, 200);
      assert.strictEqual(voidRes.data.deal.dealStatus, 'voided');
      assert.strictEqual(voidRes.data.deal.voidReason, 'Buyer financing fell through');
      assert.strictEqual(voidRes.data.deal.voidedByUserId, builder1.id);

      // Agent1 drops from 2 -> 1 (sold=0, rented=1)
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.data.agent.totalDealsClosed, 1);
      assert.strictEqual(perf.data.agent.soldDealsCount, 0);
      assert.strictEqual(perf.data.agent.rentedDealsCount, 1);

      // Property status restored to 'rented' (prior remaining closed deal)
      const [[pRow]] = await conn.query('SELECT status FROM properties WHERE id = ?', [propA]);
      assert.strictEqual(pRow.status, 'rented');

      // Default GET /builder/deals excludes voided; ?includeVoided=true includes it
      const defDeals = await apiRequest(baseUrl, 'GET', '/builder/deals', { token: builder1.token });
      assert(!defDeals.data.deals.some((d) => d.id === dealAgentSaleId));
      const allDeals = await apiRequest(baseUrl, 'GET', '/builder/deals?includeVoided=true', { token: builder1.token });
      assert(allDeals.data.deals.some((d) => d.id === dealAgentSaleId));
    });

    // ─── 6. Listing Filters, Sorting & Pagination ───────────────────────────
    tLog('\n=== 6. Listing Filters, Origin Filter, Sorting & Pagination ===');
    await test('Filters (all/active/sold/rented), origin filter, sorting, and pagination work accurately', async () => {
      const rentedOnly = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/listings?status=rented`, {
        token: builder1.token,
      });
      assert.strictEqual(rentedOnly.status, 200);
      assert.strictEqual(rentedOnly.data.counts.rented, 1);
      assert.strictEqual(rentedOnly.data.listings.length, 1);
      assert.strictEqual(rentedOnly.data.listings[0].id, propA);

      const originOnly = await apiRequest(
        baseUrl,
        'GET',
        `/builder/agents/${agent1.id}/listings?origin=builder_assigned`,
        { token: builder1.token }
      );
      assert.strictEqual(originOnly.status, 200);
      assert.strictEqual(originOnly.data.listings.length, 1);
      assert.strictEqual(originOnly.data.listings[0].id, propA);

      const p1 = await apiRequest(
        baseUrl,
        'GET',
        `/builder/agents/${agent1.id}/listings?sort=price_desc&page=1&limit=2`,
        { token: builder1.token }
      );
      assert.strictEqual(p1.data.listings.length, 2);
      assert.strictEqual(p1.data.pagination.hasMore, true);
      assert(p1.data.listings[0].price >= p1.data.listings[1].price);

      const p2 = await apiRequest(
        baseUrl,
        'GET',
        `/builder/agents/${agent1.id}/listings?sort=price_desc&page=2&limit=2`,
        { token: builder1.token }
      );
      assert.strictEqual(p2.data.listings.length, 1);
      assert.strictEqual(p2.data.pagination.hasMore, false);
    });

    // ─── 7. Strict Cross-Builder Isolation ──────────────────────────────────
    tLog('\n=== 7. Cross-Builder Isolation & Client builderId Spoofing ===');
    await test('Builder2 cannot access Builder1 agent metrics, listings, deals, or void Builder1 deal', async () => {
      // Agent2 is ONLY associated with Builder1
      const otherPerf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent2.id}/performance`, {
        token: builder2.token,
      });
      assert.strictEqual(otherPerf.status, 404);

      const otherListings = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent2.id}/listings`, {
        token: builder2.token,
      });
      assert.strictEqual(otherListings.status, 404);

      const otherRemove = await apiRequest(baseUrl, 'POST', `/builder/agents/${agent2.id}/remove`, {
        token: builder2.token,
      });
      assert.strictEqual(otherRemove.status, 404);

      // Builder2 trying to close deal on Builder1 property
      const spoofDeal = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder2.token,
        body: {
          builderId: builder1.id,
          builder_id: builder1.id,
          propertyId: propB,
          dealType: 'sold',
          attributedToRole: 'builder',
        },
      });
      assert.strictEqual(spoofDeal.status, 403);

      // Builder2 trying to void Builder1 deal
      const spoofVoid = await apiRequest(baseUrl, 'PATCH', `/builder/deals/${dealAgentRentId}/void`, {
        token: builder2.token,
        body: { reason: 'Unauthorized attempt' },
      });
      assert.strictEqual(spoofVoid.status, 403);

      // Client-supplied ?builderId=builder1 on GET /builder/agents/performance is ignored
      const spoofList = await apiRequest(
        baseUrl,
        'GET',
        `/builder/agents/performance?builderId=${builder1.id}&builder_id=${builder1.id}`,
        { token: builder2.token }
      );
      assert.strictEqual(spoofList.status, 200);
      assert(!spoofList.data.agents.some((a) => a.id === agent2.id));
    });

    await test('Cannot attribute deal to an agent unrelated to this builder', async () => {
      const otherAgent = await createUser('agent', 'unrelatedAgent');
      const res = await apiRequest(baseUrl, 'POST', '/builder/deals', {
        token: builder1.token,
        body: {
          propertyId: propB,
          dealType: 'sold',
          attributedToRole: 'agent',
          attributedAgentId: otherAgent.id,
        },
      });
      assert.strictEqual(res.status, 403);
    });

    // ─── 8. Agent Removal & Reappointment Lifecycle ─────────────────────────
    tLog('\n=== 8. Agent Removal & Reappointment Lifecycle ===');
    let origHiredAtIso = null;

    await test('Removing agent marks former, ends active assignments with ended_at, preserves history', async () => {
      const [[beforeBa]] = await conn.query(
        'SELECT hired_at FROM builder_agents WHERE builder_id = ? AND agent_id = ?',
        [builder1.id, agent1.id]
      );
      origHiredAtIso = new Date(beforeBa.hired_at).toISOString();

      const rem = await apiRequest(baseUrl, 'POST', `/builder/agents/${agent1.id}/remove`, {
        token: builder1.token,
      });
      assert.strictEqual(rem.status, 200);
      assert.strictEqual(rem.data.relationship.status, 'former');
      assert(rem.data.endedAssignmentsCount >= 2);

      // Historical performance & listings still accessible for Builder1
      const formerList = await apiRequest(
        baseUrl,
        'GET',
        '/builder/agents/performance?relationshipStatus=former',
        { token: builder1.token }
      );
      assert.strictEqual(formerList.status, 200);
      const found = formerList.data.agents.find((a) => a.id === agent1.id);
      assert(found, 'Former agent must appear in relationshipStatus=former');
      assert.strictEqual(found.totalDealsClosed, 1);
      assert.strictEqual(found.rentedDealsCount, 1);
      assert.strictEqual(found.assignedListingsCount, 3);

      // Agent1 no longer sees Builder1 in /agent/my-builders
      const myBuilders = await apiRequest(baseUrl, 'GET', '/agent/my-builders', { token: agent1.token });
      assert(!myBuilders.data.builders.some((b) => b.id === builder1.id));

      // Builder1 still sees Builder2's link untouched!
      const [[b2Ba]] = await conn.query(
        'SELECT status FROM builder_agents WHERE builder_id = ? AND agent_id = ?',
        [builder2.id, agent1.id]
      );
      assert.strictEqual(b2Ba.status, 'active');
    });

    await test('Reappointment reactivates existing builder_agents row without losing history or original hired_at', async () => {
      const hireRes = await apiRequest(baseUrl, 'POST', `/builder/assign-agent/agents/${agent1.id}/hire`, {
        token: builder1.token,
      });
      assert.strictEqual(hireRes.status, 200);
      assert(hireRes.data.requestId);
      created.barIds.push(hireRes.data.requestId);

      const accRes = await apiRequest(baseUrl, 'POST', `/agent/hire-requests/${hireRes.data.requestId}/accept`, {
        token: agent1.token,
      });
      assert.strictEqual(accRes.status, 200);

      const [baRows] = await conn.query(
        'SELECT * FROM builder_agents WHERE builder_id = ? AND agent_id = ?',
        [builder1.id, agent1.id]
      );
      assert.strictEqual(baRows.length, 1);
      assert.strictEqual(baRows[0].status, 'active');
      assert.strictEqual(baRows[0].removed_at, null);
      assert(baRows[0].reactivated_at !== null, 'reactivated_at must be populated');
      assert.strictEqual(new Date(baRows[0].hired_at).toISOString(), origHiredAtIso);

      // Historical deals & ended assignments still preserved
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.data.agent.totalDealsClosed, 1);
      assert.strictEqual(perf.data.agent.assignedListingsCount, 3);
    });
  } finally {
    console.log = origLog;
    // Cleanup in strict FK-safe order
    if (created.dealIds.length > 0) {
      await conn.query('DELETE FROM property_deals WHERE id IN (?)', [created.dealIds]);
    }
    if (created.inqIds.length > 0) {
      await conn.query('DELETE FROM inquiries WHERE id IN (?)', [created.inqIds]);
    }
    if (created.propertyIds.length > 0) {
      await conn.query('DELETE FROM property_agent_assignments WHERE property_id IN (?)', [created.propertyIds]);
    }
    if (created.paaIds.length > 0) {
      await conn.query('DELETE FROM property_agent_assignments WHERE id IN (?)', [created.paaIds]);
    }
    if (created.prIds.length > 0) {
      await conn.query('DELETE FROM property_requests WHERE id IN (?)', [created.prIds]);
    }
    if (created.barIds.length > 0) {
      await conn.query('DELETE FROM builder_agent_requests WHERE id IN (?)', [created.barIds]);
    }
    if (created.userIds.length > 0) {
      await conn.query('DELETE FROM notifications WHERE user_id IN (?)', [created.userIds]);
      await conn.query('DELETE FROM builder_agents WHERE builder_id IN (?) OR agent_id IN (?)', [
        created.userIds,
        created.userIds,
      ]);
    }
    if (created.propertyIds.length > 0) {
      await conn.query('DELETE FROM properties WHERE id IN (?)', [created.propertyIds]);
    }
    if (created.userIds.length > 0) {
      await conn.query('DELETE FROM users WHERE id IN (?)', [created.userIds]);
    }

    const afterCounts = await getBaselineCounts(conn);
    await test('All table counts restored to exact post-Migration-009 baseline', async () => {
      assert.deepStrictEqual(afterCounts, baselineCounts);
    });

    conn.release();
    server.close();
    await pool.end();
  }

  tLog(`\nPhase 3 Summary: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal Phase 3 test error:', err);
  process.exit(1);
});
