/**
 * Automated Verification Suite — Inquiry `closeDeal` Explicit Deal Attribution Integration
 *
 * Non-destructive: creates isolated temporary users, properties, assignments, inquiries,
 * chats, messages, and deals; calls real Express HTTP endpoints using signed JWTs;
 * verifies atomicity/rollback, attribution enforcement, multi-transaction sequences,
 * duplicate handling, and performance counts; restores exact baseline counts.
 */
const path = require('path');
const http = require('http');
const assert = require('assert');
const backendDir = path.resolve(__dirname, '..', '..');
require(path.join(backendDir, 'node_modules/dotenv')).config({ path: path.join(backendDir, '.env') });
const jwt = require(path.join(backendDir, 'node_modules/jsonwebtoken'));
const pool = require('../config/db');
const app = require('../app');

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
    UNION ALL SELECT 'property_agent_assignments', COUNT(*) FROM property_agent_assignments
    UNION ALL SELECT 'property_requests', COUNT(*) FROM property_requests
    UNION ALL SELECT 'properties', COUNT(*) FROM properties
    UNION ALL SELECT 'inquiries', COUNT(*) FROM inquiries
    UNION ALL SELECT 'chats', COUNT(*) FROM chats
    UNION ALL SELECT 'messages', COUNT(*) FROM messages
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
    chatIds: [],
    dealIds: [],
  };

  try {
    tLog('\n=== Inquiry closeDeal Attribution Integration Tests ===');
    tLog('Baseline:', JSON.stringify(baselineCounts));

    const suffix = `${Date.now()}_${Math.floor(Math.random() * 10000)}`;
    const createUser = async (role, label) => {
      const email = `cd_${label}_${suffix}@example.test`;
      const [res] = await conn.query(
        'INSERT INTO users (name, email, phone, role, is_verified, is_blocked) VALUES (?, ?, ?, ?, 1, 0)',
        [`CD ${label}`, email, `+97151${Math.floor(1000000 + Math.random() * 8999999)}`, role]
      );
      const user = { id: res.insertId, role, email };
      created.userIds.push(user.id);
      return { ...user, token: signToken(user) };
    };

    const builder1 = await createUser('builder', 'builder1');
    const builder2 = await createUser('builder', 'builder2');
    const agent1 = await createUser('agent', 'agent1');
    const agent2 = await createUser('agent', 'agent2'); // appointed, NOT assigned
    const unrelatedAgent = await createUser('agent', 'unrelated');
    const buyer = await createUser('buyer', 'buyer');

    await conn.query(
      "INSERT INTO builder_agents (builder_id, agent_id, status) VALUES (?, ?, 'active'), (?, ?, 'active')",
      [builder1.id, agent1.id, builder1.id, agent2.id]
    );

    const [[ptRow]] = await conn.query('SELECT id FROM property_types ORDER BY id ASC LIMIT 1');
    const propTypeId = ptRow.id;

    const createProperty = async (ownerId, label, { price = 100000, listingType = 'rent', status = 'active' } = {}) => {
      const [res] = await conn.query(
        `INSERT INTO properties
         (title, description, price, currency_code, listing_type, property_type_id, address, emirate, community, city, state, uploaded_by, uploaded_by_role, is_verified, status)
         VALUES (?, ?, ?, 'AED', ?, ?, 'Test St', 'dubai', 'Dubai Marina', 'Dubai', 'UAE', ?, 'builder', 1, ?)`,
        [`CD ${label} ${suffix}`, 'CloseDeal test property', price, listingType, propTypeId, ownerId, status]
      );
      created.propertyIds.push(res.insertId);
      return res.insertId;
    };

    const createAcceptedInquiryWithChat = async (propertyId, recipientId) => {
      const [inq] = await conn.query(
        "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'accepted', 'Interested')",
        [propertyId, buyer.id, recipientId]
      );
      const inquiryId = inq.insertId;
      created.inqIds.push(inquiryId);
      const [chat] = await conn.query(
        'INSERT INTO chats (user1_id, user2_id, inquiry_id, property_id, created_at) VALUES (?, ?, ?, ?, NOW())',
        [buyer.id, recipientId, inquiryId, propertyId]
      );
      created.chatIds.push(chat.insertId);
      return { inquiryId, chatId: chat.insertId };
    };

    const prop1 = await createProperty(builder1.id, 'Prop1_RentToSale', { price: 120000, listingType: 'rent' });
    const [paa1] = await conn.query(
      `INSERT INTO property_agent_assignments
       (property_id, agent_id, builder_id, assignment_origin, status, assigned_by)
       VALUES (?, ?, ?, 'builder_assigned', 'active', ?)`,
      [prop1, agent1.id, builder1.id, builder1.id]
    );
    const prop1AssignmentId = paa1.insertId;

    const { inquiryId: inq1, chatId: chat1 } = await createAcceptedInquiryWithChat(prop1, builder1.id);

    console.log = silentLog;

    await test('1. Missing attribution (legacy caller) returns 400 ATTRIBUTION_REQUIRED and mutates nothing', async () => {
      const res = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: {},
      });
      assert.strictEqual(res.status, 400);
      assert.strictEqual(res.data.code, 'ATTRIBUTION_REQUIRED');

      const [[iRow]] = await conn.query('SELECT status FROM inquiries WHERE id = ?', [inq1]);
      const [[pRow]] = await conn.query('SELECT status FROM properties WHERE id = ?', [prop1]);
      const [[dCnt]] = await conn.query('SELECT COUNT(*) AS cnt FROM property_deals WHERE inquiry_id = ?', [inq1]);
      assert.strictEqual(iRow.status, 'accepted');
      assert.strictEqual(pRow.status, 'active');
      assert.strictEqual(Number(dCnt.cnt), 0);
    });

    await test('2. Builder attribution with non-null attributedAgentId rejected (400)', async () => {
      const res = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'builder', attributedAgentId: agent1.id },
      });
      assert.strictEqual(res.status, 400);
    });

    await test('3. Invalid, unrelated, and unassigned agent attributions rejected cleanly', async () => {
      // Unrelated agent
      const r1 = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'agent', attributedAgentId: unrelatedAgent.id },
      });
      assert.strictEqual(r1.status, 403);

      // Appointed agent (agent2) NOT assigned to prop1
      const r2 = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'agent', attributedAgentId: agent2.id },
      });
      assert.strictEqual(r2.status, 403);

      // Non-agent user (buyer)
      const r3 = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'agent', attributedAgentId: buyer.id },
      });
      assert.strictEqual(r3.status, 400);

      const [[iRow]] = await conn.query('SELECT status FROM inquiries WHERE id = ?', [inq1]);
      const [[pRow]] = await conn.query('SELECT status FROM properties WHERE id = ?', [prop1]);
      assert.strictEqual(iRow.status, 'accepted');
      assert.strictEqual(pRow.status, 'active');
    });

    await test('4. Builder-attributed closeDeal creates property_deals with NULL agent and leaves assigned agent at 0 deals', async () => {
      const res = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: {
          attributedToRole: 'builder',
          attributedAgentId: null,
          notes: 'Closed directly by builder via chat',
          builderId: builder2.id, // spoof attempt must be ignored
        },
      });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.data.status, 'rented');
      assert.strictEqual(res.data.messageSent, true);
      assert.strictEqual(res.data.deal.builderId, builder1.id);
      assert.strictEqual(res.data.deal.attributedToRole, 'builder');
      assert.strictEqual(res.data.deal.attributedAgentId, null);
      assert.strictEqual(res.data.deal.inquiryId, inq1);
      assert.strictEqual(res.data.deal.dealPrice, 120000);
      assert.strictEqual(res.data.deal.currencyCode, 'AED');
      assert.strictEqual(res.data.deal.closedByUserId, builder1.id);
      created.dealIds.push(res.data.deal.id);

      const [[iRow]] = await conn.query('SELECT status FROM inquiries WHERE id = ?', [inq1]);
      const [[pRow]] = await conn.query('SELECT status FROM properties WHERE id = ?', [prop1]);
      assert.strictEqual(iRow.status, 'deal_closed');
      assert.strictEqual(pRow.status, 'rented');

      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.status, 200);
      assert.strictEqual(perf.data.agent.totalDealsClosed, 0);
    });

    await test('5. Duplicate closure request returns 409 DEAL_ALREADY_CLOSED without duplicating deal or message', async () => {
      const res = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq1}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'builder', attributedAgentId: null },
      });
      assert.strictEqual(res.status, 409);
      assert.strictEqual(res.data.code, 'DEAL_ALREADY_CLOSED');

      const [[dCnt]] = await conn.query('SELECT COUNT(*) AS cnt FROM property_deals WHERE inquiry_id = ?', [inq1]);
      const [[mCnt]] = await conn.query('SELECT COUNT(*) AS cnt FROM messages WHERE chat_id = ?', [chat1]);
      assert.strictEqual(Number(dCnt.cnt), 1);
      assert.strictEqual(Number(mCnt.cnt), 1);
    });

    await test('6. Subsequent legitimate transactions (rent -> rent -> sale) attribute accurately to agent1', async () => {
      // 2nd rental on prop1, credited to assigned agent1
      const { inquiryId: inq2 } = await createAcceptedInquiryWithChat(prop1, builder1.id);
      const r2 = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq2}/close-deal`, {
        token: builder1.token,
        body: {
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
          dealPrice: 135000,
        },
      });
      assert.strictEqual(r2.status, 200);
      assert.strictEqual(r2.data.status, 'rented');
      assert.strictEqual(r2.data.deal.attributedToRole, 'agent');
      assert.strictEqual(r2.data.deal.attributedAgentId, agent1.id);
      assert.strictEqual(r2.data.deal.assignmentId, prop1AssignmentId);
      assert.strictEqual(r2.data.deal.dealPrice, 135000);
      created.dealIds.push(r2.data.deal.id);

      // Convert prop1 listing_type to 'sale', then close 3rd deal (sale) credited to agent1
      await conn.query("UPDATE properties SET listing_type = 'sale', price = 2500000 WHERE id = ?", [prop1]);
      const { inquiryId: inq3 } = await createAcceptedInquiryWithChat(prop1, builder1.id);
      const r3 = await apiRequest(baseUrl, 'PUT', `/inquiries/${inq3}/close-deal`, {
        token: builder1.token,
        body: {
          attributedToRole: 'agent',
          attributedAgentId: agent1.id,
        },
      });
      assert.strictEqual(r3.status, 200);
      assert.strictEqual(r3.data.status, 'sold');
      assert.strictEqual(r3.data.deal.dealPrice, 2500000);
      created.dealIds.push(r3.data.deal.id);

      // 3 total deals on prop1 (1 builder rent, 1 agent rent, 1 agent sale)
      const [[propDealCnt]] = await conn.query(
        'SELECT COUNT(*) AS cnt FROM property_deals WHERE property_id = ?',
        [prop1]
      );
      assert.strictEqual(Number(propDealCnt.cnt), 3);

      // Agent1 performance counts ONLY agent1's 2 deals (1 rented, 1 sold)
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.data.agent.totalDealsClosed, 2);
      assert.strictEqual(perf.data.agent.rentedDealsCount, 1);
      assert.strictEqual(perf.data.agent.soldDealsCount, 1);
    });

    await test('7. Transaction rollback reverts inquiry, property, and chat message when deal insert fails', async () => {
      const propRb = await createProperty(builder1.id, 'PropRb', { price: 800000, listingType: 'sale' });
      const { inquiryId: inqRb, chatId: chatRb } = await createAcceptedInquiryWithChat(propRb, builder1.id);

      // Pre-insert conflicting property_deals row with same inquiry_id to simulate mid-tx failure
      const [conflictDeal] = await conn.query(
        `INSERT INTO property_deals
         (property_id, builder_id, attributed_to_role, attributed_agent_id, inquiry_id, deal_type, deal_status)
         VALUES (?, ?, 'builder', NULL, ?, 'sold', 'closed')`,
        [propRb, builder1.id, inqRb]
      );
      created.dealIds.push(conflictDeal.insertId);

      const res = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqRb}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'builder', attributedAgentId: null },
      });
      assert.strictEqual(res.status, 409);

      const [[iRow]] = await conn.query('SELECT status FROM inquiries WHERE id = ?', [inqRb]);
      const [[pRow]] = await conn.query('SELECT status FROM properties WHERE id = ?', [propRb]);
      const [[mCnt]] = await conn.query('SELECT COUNT(*) AS cnt FROM messages WHERE chat_id = ?', [chatRb]);
      assert.strictEqual(iRow.status, 'accepted', 'Inquiry must remain accepted after rollback');
      assert.strictEqual(pRow.status, 'active', 'Property must remain active after rollback');
      assert.strictEqual(Number(mCnt.cnt), 0, 'No automated message should persist after rollback');
    });

    await test('8. Pending inquiry guard, builder isolation, and full create -> accept -> close-deal compatibility', async () => {
      const propFlow = await createProperty(builder1.id, 'PropFlow', { price: 950000, listingType: 'sale' });
      await conn.query(
        `INSERT INTO property_agent_assignments
         (property_id, agent_id, builder_id, assignment_origin, status, assigned_by)
         VALUES (?, ?, ?, 'builder_assigned', 'active', ?)`,
        [propFlow, agent1.id, builder1.id, builder1.id]
      );

      // Create via real API
      const createRes = await apiRequest(baseUrl, 'POST', '/inquiries/create', {
        token: buyer.token,
        body: { property_id: propFlow, initial_message: 'Ready to buy' },
      });
      assert.strictEqual(createRes.status, 200);
      const inqFlowId = createRes.data.inquiry_id;
      const chatFlowId = createRes.data.chat_id;
      created.inqIds.push(inqFlowId);
      if (chatFlowId) created.chatIds.push(chatFlowId);

      // Cannot close pending inquiry (400)
      const pendingClose = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqFlowId}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'builder' },
      });
      assert.strictEqual(pendingClose.status, 400);

      // Accept via real API
      const acceptRes = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqFlowId}/accept`, {
        token: builder1.token,
      });
      assert.strictEqual(acceptRes.status, 200);

      // Builder2 cannot close Builder1's inquiry (404)
      const crossClose = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqFlowId}/close-deal`, {
        token: builder2.token,
        body: { attributedToRole: 'builder' },
      });
      assert.strictEqual(crossClose.status, 404);

      // Builder1 closes with agent attribution
      const okClose = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqFlowId}/close-deal`, {
        token: builder1.token,
        body: { attributedToRole: 'agent', attributedAgentId: agent1.id },
      });
      assert.strictEqual(okClose.status, 200);
      assert.strictEqual(okClose.data.status, 'sold');
      created.dealIds.push(okClose.data.deal.id);
    });

    await test('9. Agent closing an inquiry routed to them can self-attribute and cannot credit another agent', async () => {
      const propAgent = await createProperty(builder1.id, 'PropAgentInq', { price: 750000, listingType: 'sale' });
      const [prRes] = await conn.query(
        "INSERT INTO property_requests (property_id, agent_id, builder_id, status, responded_at) VALUES (?, ?, ?, 'approved', NOW())",
        [propAgent, agent1.id, builder1.id]
      );
      created.prIds.push(prRes.insertId);
      await conn.query(
        `INSERT INTO property_agent_assignments
         (property_id, agent_id, builder_id, assignment_origin, source_property_request_id, status, assigned_by)
         VALUES (?, ?, ?, 'agent_submission_approved', ?, 'active', ?)`,
        [propAgent, agent1.id, builder1.id, prRes.insertId, builder1.id]
      );
      const { inquiryId: inqAgent } = await createAcceptedInquiryWithChat(propAgent, agent1.id);

      // Agent1 trying to credit agent2 -> 403
      const bad = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqAgent}/close-deal`, {
        token: agent1.token,
        body: { attributedToRole: 'agent', attributedAgentId: agent2.id },
      });
      assert.strictEqual(bad.status, 403);

      // Agent1 explicitly credits self -> 200
      const ok = await apiRequest(baseUrl, 'PUT', `/inquiries/${inqAgent}/close-deal`, {
        token: agent1.token,
        body: { attributedToRole: 'agent', attributedAgentId: agent1.id },
      });
      assert.strictEqual(ok.status, 200);
      assert.strictEqual(ok.data.deal.attributedAgentId, agent1.id);
      assert.strictEqual(ok.data.deal.closedByUserId, agent1.id);
      assert.strictEqual(ok.data.deal.builderId, builder1.id);
      created.dealIds.push(ok.data.deal.id);

      // Verify final Agent1 counts under Builder1: 4 deals (1 rented, 3 sold)
      const perf = await apiRequest(baseUrl, 'GET', `/builder/agents/${agent1.id}/performance`, {
        token: builder1.token,
      });
      assert.strictEqual(perf.data.agent.totalDealsClosed, 4);
      assert.strictEqual(perf.data.agent.rentedDealsCount, 1);
      assert.strictEqual(perf.data.agent.soldDealsCount, 3);
    });
  } finally {
    console.log = origLog;
    // Cleanup in strict FK-safe order
    if (created.dealIds.length > 0) {
      await conn.query('DELETE FROM property_deals WHERE id IN (?)', [created.dealIds]);
    }
    if (created.chatIds.length > 0) {
      await conn.query('DELETE FROM messages WHERE chat_id IN (?)', [created.chatIds]);
      await conn.query('DELETE FROM chats WHERE id IN (?)', [created.chatIds]);
    }
    if (created.inqIds.length > 0) {
      await conn.query('DELETE FROM inquiries WHERE id IN (?)', [created.inqIds]);
    }
    if (created.propertyIds.length > 0) {
      await conn.query('DELETE FROM property_agent_assignments WHERE property_id IN (?)', [created.propertyIds]);
    }
    if (created.prIds.length > 0) {
      await conn.query('DELETE FROM property_requests WHERE id IN (?)', [created.prIds]);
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
    await test('10. All table counts restored to exact pre-test baseline', async () => {
      assert.deepStrictEqual(afterCounts, baselineCounts);
    });

    conn.release();
    server.close();
    await pool.end();
  }

  tLog(`\nCloseDeal Attribution Summary: ${passed} passed, ${failed} failed\n`);
  process.exit(failed > 0 ? 1 : 0);
})().catch((err) => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
