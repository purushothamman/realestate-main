/**
 * Phase 1 Focused Verification: Backend Notification Data Accuracy
 *
 * Tests all 8 Agent notification types through real Express routes:
 *   - GET   /api/notifications
 *   - GET   /api/notifications/:id/detail
 *   - PATCH /api/notifications/:id/read
 *   - PUT   /api/inquiries/:id/accept
 *   - PUT   /api/inquiries/:id/reject
 *
 * Guarantees exact baseline DB row counts are restored in finally{}.
 */

const assert = require("assert");
const path = require("path");
const http = require("http");
const express = require("express");
const jwt = require("jsonwebtoken");

require("dotenv").config({ path: path.join(__dirname, "../../.env") });

const pool = require("../config/db");
const notificationRoutes = require("../routes/notificationRoutes");
const inquiryRoutes = require("../routes/inquiryRoutes");

function makeToken(user) {
    return jwt.sign(
        { id: user.id, role: user.role, email: user.email },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
}

function requestJson(baseUrl, method, urlPath, token, body) {
    return new Promise((resolve, reject) => {
        const u = new URL(urlPath, baseUrl);
        const payload = body !== undefined ? JSON.stringify(body) : null;
        const req = http.request(
            {
                hostname: u.hostname,
                port: u.port,
                path: u.pathname + u.search,
                method,
                headers: {
                    "Content-Type": "application/json",
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    ...(payload ? { "Content-Length": Buffer.byteLength(payload) } : {}),
                },
            },
            (res) => {
                let data = "";
                res.on("data", (chunk) => (data += chunk));
                res.on("end", () => {
                    try {
                        resolve({ status: res.statusCode, body: JSON.parse(data || "{}") });
                    } catch {
                        resolve({ status: res.statusCode, body: { raw: data } });
                    }
                });
            }
        );
        req.on("error", reject);
        if (payload) req.write(payload);
        req.end();
    });
}

async function getCounts() {
    const tables = [
        "users",
        "builders",
        "agents",
        "properties",
        "builder_agents",
        "builder_agent_requests",
        "property_agent_assignments",
        "inquiries",
        "chats",
        "messages",
        "notifications",
    ];
    const out = {};
    for (const t of tables) {
        const [[row]] = await pool.query(`SELECT COUNT(*) AS c FROM \`${t}\``);
        out[t] = Number(row.c);
    }
    return out;
}

(async () => {
    let passed = 0;
    let failed = 0;

    async function test(name, fn) {
        try {
            await fn();
            console.log(`  PASS: ${name}`);
            passed++;
        } catch (err) {
            console.error(`  FAIL: ${name}`);
            console.error("   ", err && err.stack ? err.stack : err);
            failed++;
        }
    }

    const app = express();
    app.use(express.json());
    app.use("/api/notifications", notificationRoutes);
    app.use("/api/inquiries", inquiryRoutes);

    const server = await new Promise((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    const baseUrl = `http://127.0.0.1:${server.address().port}`;

    const baseline = await getCounts();
    console.log("Baseline:", JSON.stringify(baseline));

    const ts = Date.now();
    const userIds = [];
    const propIds = [];
    const inquiryIds = [];
    const chatIds = [];
    const barIds = [];
    const notifIds = [];

    try {
        const [[ptRow]] = await pool.query("SELECT id FROM property_types LIMIT 1");
        assert.ok(ptRow && ptRow.id, "Need at least one property_types row");
        const ptId = ptRow.id;

        // Temp users: builder, agent, buyer
        const [bRes] = await pool.query(
            "INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, 'hash', 'builder', '0501110001')",
            [`N1 Builder ${ts}`, `n1_b_${ts}@test.local`]
        );
        const builderId = bRes.insertId;
        userIds.push(builderId);

        await pool.query(
            "INSERT INTO builders (user_id, company_name, gst_no, city, description, experience_years, verification_status) VALUES (?, 'Emaar Test Dev', 'GSTN1TEST', 'Dubai', 'UAE Test Developer', 12, 'verified')",
            [builderId]
        );

        const [aRes] = await pool.query(
            "INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, 'hash', 'agent', '0501110002')",
            [`N1 Agent ${ts}`, `n1_a_${ts}@test.local`]
        );
        const agentId = aRes.insertId;
        userIds.push(agentId);

        await pool.query(
            "INSERT INTO agents (user_id, professional_title, agency_name, city, experience_years) VALUES (?, 'Senior Broker', 'Test Agency', 'Dubai', 5)",
            [agentId]
        );

        const [uRes] = await pool.query(
            "INSERT INTO users (name, email, password, role, phone) VALUES (?, ?, 'hash', 'buyer', '0501110003')",
            [`N1 Buyer ${ts}`, `n1_u_${ts}@test.local`]
        );
        const buyerId = uRes.insertId;
        userIds.push(buyerId);

        // Relationship marked 'former' for team_removal detail test
        await pool.query(
            "INSERT INTO builder_agents (builder_id, agent_id, status, removed_at) VALUES (?, ?, 'former', CURRENT_TIMESTAMP)",
            [builderId, agentId]
        );

        // 3 properties: UAE AED yearly rent, UAE AED monthly rent, legacy INR sale
        const [p1Res] = await pool.query(
            `INSERT INTO properties (
                uploaded_by, uploaded_by_role, property_type_id, title, description,
                price, currency_code, listing_type, rental_period, emirate, community, building_name,
                address, city, state, status
            ) VALUES (?, 'builder', ?, ?, 'AED yearly rent', 145000, 'AED', 'rent', 'yearly', 'dubai', 'Dubai Marina', 'Marina Gate 2', 'Marina Walk', 'Dubai', 'Dubai', 'active')`,
            [builderId, ptId, `N1 AED Yearly ${ts}`]
        );
        const propAedYearly = p1Res.insertId;
        propIds.push(propAedYearly);

        const [p2Res] = await pool.query(
            `INSERT INTO properties (
                uploaded_by, uploaded_by_role, property_type_id, title, description,
                price, currency_code, listing_type, rental_period, emirate, community, building_name,
                address, city, state, status
            ) VALUES (?, 'builder', ?, ?, 'AED monthly rent', 12000, 'AED', 'rent', 'monthly', 'abu_dhabi', 'Al Reem Island', 'Gate Tower 1', 'Reem Street', 'Abu Dhabi', 'Abu Dhabi', 'active')`,
            [builderId, ptId, `N1 AED Monthly ${ts}`]
        );
        const propAedMonthly = p2Res.insertId;
        propIds.push(propAedMonthly);

        const [p3Res] = await pool.query(
            `INSERT INTO properties (
                uploaded_by, uploaded_by_role, property_type_id, title, description,
                price, currency_code, listing_type, rental_period, emirate, community, building_name,
                address, city, state, status
            ) VALUES (?, 'builder', ?, ?, 'INR legacy sale', 9500000, 'INR', 'sale', NULL, NULL, NULL, NULL, '12 MG Road', 'Mumbai', 'Maharashtra', 'active')`,
            [builderId, ptId, `N1 INR Sale ${ts}`]
        );
        const propInrSale = p3Res.insertId;
        propIds.push(propInrSale);

        // Assignment record for propAedMonthly
        await pool.query(
            `INSERT INTO property_agent_assignments (property_id, agent_id, builder_id, assignment_origin, status, assigned_by)
             VALUES (?, ?, ?, 'builder_assigned', 'active', ?)`,
            [propAedMonthly, agentId, builderId, builderId]
        );

        // 3 inquiries assigned to agent:
        // inqPendingAccept (AED yearly, pending -> accept)
        // inqPendingReject (INR sale, pending -> reject with reason)
        // inqDealClosed    (AED monthly, deal_closed)
        const [i1Res] = await pool.query(
            "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'pending', 'Interested in yearly lease')",
            [propAedYearly, buyerId, agentId]
        );
        const inq1 = i1Res.insertId;
        inquiryIds.push(inq1);

        const [i2Res] = await pool.query(
            "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'pending', 'Interested in buying Mumbai flat')",
            [propInrSale, buyerId, agentId]
        );
        const inq2 = i2Res.insertId;
        inquiryIds.push(inq2);

        const [i3Res] = await pool.query(
            "INSERT INTO inquiries (property_id, user_id, builder_id, status, initial_message) VALUES (?, ?, ?, 'deal_closed', 'Ready to sign')",
            [propAedMonthly, buyerId, agentId]
        );
        const inq3 = i3Res.insertId;
        inquiryIds.push(inq3);

        // Chats
        const [c1Res] = await pool.query(
            "INSERT INTO chats (user1_id, user2_id, inquiry_id, property_id) VALUES (?, ?, ?, ?)",
            [buyerId, agentId, inq1, propAedYearly]
        );
        const chat1 = c1Res.insertId;
        chatIds.push(chat1);

        const [c3Res] = await pool.query(
            "INSERT INTO chats (user1_id, user2_id, inquiry_id, property_id) VALUES (?, ?, ?, ?)",
            [buyerId, agentId, inq3, propAedMonthly]
        );
        const chat3 = c3Res.insertId;
        chatIds.push(chat3);

        // Hire request & hire response records
        const [bar1Res] = await pool.query(
            "INSERT INTO builder_agent_requests (builder_id, agent_id, initiated_by, status) VALUES (?, ?, 'builder', 'pending')",
            [builderId, agentId]
        );
        const barPending = bar1Res.insertId;
        barIds.push(barPending);

        const [bar2Res] = await pool.query(
            "INSERT INTO builder_agent_requests (builder_id, agent_id, initiated_by, status, decided_at) VALUES (?, ?, 'agent', 'accepted', CURRENT_TIMESTAMP)",
            [builderId, agentId]
        );
        const barAccepted = bar2Res.insertId;
        barIds.push(barAccepted);

        // Insert notifications covering all 8 Agent types (+ buyer deal_closed)
        const insertNotif = async (userId, type, title, body, relType, relId) => {
            const [nr] = await pool.query(
                "INSERT INTO notifications (user_id, type, title, body, related_entity_type, related_entity_id) VALUES (?, ?, ?, ?, ?, ?)",
                [userId, type, title, body, relType, relId]
            );
            notifIds.push(nr.insertId);
            return nr.insertId;
        };

        const nInq1 = await insertNotif(agentId, "user_inquiry", "New offer", "Buyer submitted offer on Marina Gate 2", "inquiry", inq1);
        const nInq2 = await insertNotif(agentId, "user_inquiry", "New offer INR", "Buyer submitted offer on MG Road", "inquiry", inq2);
        const nInq3 = await insertNotif(agentId, "user_inquiry", "Closed inquiry", "Buyer inquiry closed", "inquiry", inq3);
        const nAssign = await insertNotif(agentId, "assignment", "Assigned to property", "You have been assigned to Gate Tower 1", "property", propAedMonthly);
        const nApproved = await insertNotif(agentId, "property_approved", "Property Approved", "Your property is live!", "property", propAedMonthly);
        const nHireReq = await insertNotif(agentId, "hire_request", "New hire request", "Builder wants to hire you", "builder_agent_request", barPending);
        const nHireResp = await insertNotif(agentId, "hire_response", "Connection accepted", "Builder accepted your request", "builder_agent_request", barAccepted);
        const nMsg = await insertNotif(agentId, "buyer_message", "New message", "Buyer sent a message", "chat", chat1);
        const nRemoval = await insertNotif(agentId, "team_removal", "Removed from team", "You were removed from builder team", "builder", builderId);
        const nDealClosedBuyer = await insertNotif(buyerId, "deal_closed", "Deal closed", "Deal closed for Gate Tower 1", "inquiry", inq3);

        const agentToken = makeToken({ id: agentId, role: "agent", email: `n1_a_${ts}@test.local` });
        const buyerToken = makeToken({ id: buyerId, role: "buyer", email: `n1_u_${ts}@test.local` });
        const builderToken = makeToken({ id: builderId, role: "builder", email: `n1_b_${ts}@test.local` });

        console.log("\n=== Phase 1 Notification Accuracy Tests ===");

        let sampleResponses = {};

        await test("1. Pending user_inquiry returns UAE AED yearly details, numeric offerAmount, buyer sender & pending status", async () => {
            const listRes = await requestJson(baseUrl, "GET", "/api/notifications", agentToken);
            assert.strictEqual(listRes.status, 200);
            const item = listRes.body.notifications.find((n) => n.id === nInq1);
            assert.ok(item);
            assert.strictEqual(item.inquiryStatus, "pending");
            assert.strictEqual(item.workflowStatus, "pending");
            assert.strictEqual(item.hasWorkflowStatus, true);
            assert.strictEqual(item.offerAmount, 145000);
            assert.strictEqual(typeof item.offerAmount, "number");
            assert.strictEqual(item.currencyCode, "AED");
            assert.strictEqual(item.rentalPeriod, "yearly");
            assert.strictEqual(item.chatId, chat1);
            assert.strictEqual(item.property.emirate, "dubai");
            assert.strictEqual(item.property.emirate_label, "Dubai");
            assert.strictEqual(item.property.community, "Dubai Marina");
            assert.strictEqual(item.property.building_name, "Marina Gate 2");
            assert.strictEqual(item.sender.role, "Buyer");

            const detRes = await requestJson(baseUrl, "GET", `/api/notifications/${nInq1}/detail`, agentToken);
            assert.strictEqual(detRes.status, 200);
            const d = detRes.body.detail;
            assert.strictEqual(d.status, "pending");
            assert.strictEqual(d.inquiryStatus, "pending");
            assert.strictEqual(d.workflowStatus, "pending");
            assert.strictEqual(d.offerAmount, 145000);
            assert.strictEqual(d.currency_code, "AED");
            assert.strictEqual(d.currencyCode, "AED");
            assert.strictEqual(d.rental_period, "yearly");
            assert.strictEqual(d.rentalPeriod, "yearly");
            assert.strictEqual(d.initialMessage, "Interested in yearly lease");
            assert.strictEqual(d.chatId, chat1);
            assert.strictEqual(d.property.building_name, "Marina Gate 2");
            sampleResponses.user_inquiry_pending = d;
        });

        await test("2. Marking pending user_inquiry read keeps inquiryStatus = 'pending' (read != inquiry status)", async () => {
            const patchRes = await requestJson(baseUrl, "PATCH", `/api/notifications/${nInq1}/read`, agentToken);
            assert.strictEqual(patchRes.status, 200);
            const detRes = await requestJson(baseUrl, "GET", `/api/notifications/${nInq1}/detail`, agentToken);
            assert.strictEqual(detRes.body.detail.isRead, true);
            assert.strictEqual(detRes.body.detail.inquiryStatus, "pending");
            assert.strictEqual(detRes.body.detail.workflowStatus, "pending");
        });

        await test("3. Accepting inquiry updates notification list & detail to 'accepted'; duplicate accept/reject returns 400", async () => {
            const acc = await requestJson(baseUrl, "PUT", `/api/inquiries/${inq1}/accept`, agentToken);
            assert.strictEqual(acc.status, 200);
            assert.strictEqual(acc.body.success, true);

            const dup = await requestJson(baseUrl, "PUT", `/api/inquiries/${inq1}/accept`, agentToken);
            assert.strictEqual(dup.status, 400);

            const dupRej = await requestJson(baseUrl, "PUT", `/api/inquiries/${inq1}/reject`, agentToken, { rejection_reason: "Late" });
            assert.strictEqual(dupRej.status, 400);

            const det = await requestJson(baseUrl, "GET", `/api/notifications/${nInq1}/detail`, agentToken);
            assert.strictEqual(det.body.detail.inquiryStatus, "accepted");
            assert.strictEqual(det.body.detail.workflowStatus, "accepted");
            assert.strictEqual(det.body.detail.status, "accepted");
        });

        await test("4. Rejecting legacy INR inquiry preserves INR/city/address and returns rejectionReason", async () => {
            const rej = await requestJson(baseUrl, "PUT", `/api/inquiries/${inq2}/reject`, agentToken, {
                rejection_reason: "Budget mismatch",
            });
            assert.strictEqual(rej.status, 200);

            const det = await requestJson(baseUrl, "GET", `/api/notifications/${nInq2}/detail`, agentToken);
            const d = det.body.detail;
            assert.strictEqual(d.status, "rejected");
            assert.strictEqual(d.inquiryStatus, "rejected");
            assert.strictEqual(d.workflowStatus, "rejected");
            assert.strictEqual(d.rejectionReason, "Budget mismatch");
            assert.strictEqual(d.currency_code, "INR");
            assert.strictEqual(d.rental_period, null);
            assert.strictEqual(d.offerAmount, 9500000);
            assert.strictEqual(d.property.city, "Mumbai");
            assert.strictEqual(d.property.address, "12 MG Road");
            sampleResponses.user_inquiry_rejected_inr = d;
        });

        await test("5. deal_closed inquiry returns 'deal_closed' on user_inquiry and null workflowStatus on buyer deal_closed notification", async () => {
            const agentDet = await requestJson(baseUrl, "GET", `/api/notifications/${nInq3}/detail`, agentToken);
            assert.strictEqual(agentDet.body.detail.inquiryStatus, "deal_closed");
            assert.strictEqual(agentDet.body.detail.workflowStatus, "deal_closed");
            assert.strictEqual(agentDet.body.detail.status, "deal_closed");
            assert.strictEqual(agentDet.body.detail.chatId, chat3);

            const buyerDet = await requestJson(baseUrl, "GET", `/api/notifications/${nDealClosedBuyer}/detail`, buyerToken);
            assert.strictEqual(buyerDet.body.detail.inquiryStatus, "deal_closed");
            assert.strictEqual(buyerDet.body.detail.workflowStatus, null);
            assert.strictEqual(buyerDet.body.detail.hasWorkflowStatus, false);
            assert.strictEqual(buyerDet.body.detail.status, null);
            assert.strictEqual(buyerDet.body.detail.currency_code, "AED");
            assert.strictEqual(buyerDet.body.detail.rental_period, "monthly");
        });

        await test("6. Informational notifications never get artificial 'pending' status and enrich sender/property/builder/assignment", async () => {
            const listRes = await requestJson(baseUrl, "GET", "/api/notifications", agentToken);
            const byId = new Map(listRes.body.notifications.map((n) => [n.id, n]));

            for (const nid of [nAssign, nApproved, nMsg, nRemoval]) {
                const row = byId.get(nid);
                assert.ok(row, `Missing notification ${nid}`);
                assert.strictEqual(row.workflowStatus, null, `${row.type} must not have workflowStatus`);
                assert.strictEqual(row.hasWorkflowStatus, false, `${row.type} must have hasWorkflowStatus=false`);
                assert.strictEqual(row.requestStatus, null);
            }

            // assignment detail
            const assignDet = await requestJson(baseUrl, "GET", `/api/notifications/${nAssign}/detail`, agentToken);
            const ad = assignDet.body.detail;
            assert.strictEqual(ad.status, null);
            assert.strictEqual(ad.workflowStatus, null);
            assert.strictEqual(ad.property.currency_code, "AED");
            assert.strictEqual(ad.property.rental_period, "monthly");
            assert.strictEqual(ad.property.emirate_label, "Abu Dhabi");
            assert.strictEqual(ad.sender.role, "Builder");
            assert.strictEqual(ad.assignment.origin, "builder_assigned");
            assert.strictEqual(ad.assignment.status, "active");
            sampleResponses.assignment = ad;

            // property_approved detail
            const appDet = await requestJson(baseUrl, "GET", `/api/notifications/${nApproved}/detail`, agentToken);
            assert.strictEqual(appDet.body.detail.status, null);
            assert.strictEqual(appDet.body.detail.property.id, propAedMonthly);

            // buyer_message detail
            const msgDet = await requestJson(baseUrl, "GET", `/api/notifications/${nMsg}/detail`, agentToken);
            assert.strictEqual(msgDet.body.detail.status, null);
            assert.strictEqual(msgDet.body.detail.inquiryId, inq1);
            assert.strictEqual(msgDet.body.detail.inquiryStatus, "accepted");
            assert.strictEqual(msgDet.body.detail.sender.id, buyerId);

            // team_removal detail
            const remDet = await requestJson(baseUrl, "GET", `/api/notifications/${nRemoval}/detail`, agentToken);
            const rd = remDet.body.detail;
            assert.strictEqual(rd.status, null);
            assert.strictEqual(rd.sender.companyName, "Emaar Test Dev");
            assert.strictEqual(rd.builder.relationshipStatus, "former");
            sampleResponses.team_removal = rd;
        });

        await test("7. hire_request and hire_response return accurate requestStatus/workflowStatus and builder details", async () => {
            const hrDet = await requestJson(baseUrl, "GET", `/api/notifications/${nHireReq}/detail`, agentToken);
            assert.strictEqual(hrDet.body.detail.requestStatus, "pending");
            assert.strictEqual(hrDet.body.detail.workflowStatus, "pending");
            assert.strictEqual(hrDet.body.detail.initiatedBy, "builder");
            assert.strictEqual(hrDet.body.detail.builder.company_name, "Emaar Test Dev");
            assert.strictEqual(hrDet.body.detail.builder.total_properties, 3);

            const hrsDet = await requestJson(baseUrl, "GET", `/api/notifications/${nHireResp}/detail`, agentToken);
            assert.strictEqual(hrsDet.body.detail.requestStatus, "accepted");
            assert.strictEqual(hrsDet.body.detail.workflowStatus, "accepted");
            assert.strictEqual(hrsDet.body.detail.initiatedBy, "agent");
        });

        await test("8. User isolation: builder cannot read agent's notification detail", async () => {
            const res = await requestJson(baseUrl, "GET", `/api/notifications/${nInq1}/detail`, builderToken);
            assert.strictEqual(res.status, 404);
        });

        console.log("\n=== Sample API Responses ===");
        console.log(JSON.stringify(sampleResponses, null, 2));
    } finally {
        server.close();
        if (notifIds.length > 0) await pool.query("DELETE FROM notifications WHERE id IN (?)", [notifIds]);
        if (chatIds.length > 0) await pool.query("DELETE FROM chats WHERE id IN (?)", [chatIds]);
        if (inquiryIds.length > 0) await pool.query("DELETE FROM inquiries WHERE id IN (?)", [inquiryIds]);
        if (propIds.length > 0) {
            await pool.query("DELETE FROM property_agent_assignments WHERE property_id IN (?)", [propIds]);
            await pool.query("DELETE FROM properties WHERE id IN (?)", [propIds]);
        }
        if (barIds.length > 0) await pool.query("DELETE FROM builder_agent_requests WHERE id IN (?)", [barIds]);
        if (userIds.length > 0) {
            await pool.query("DELETE FROM builder_agents WHERE builder_id IN (?) OR agent_id IN (?)", [userIds, userIds]);
            await pool.query("DELETE FROM builders WHERE user_id IN (?)", [userIds]);
            await pool.query("DELETE FROM agents WHERE user_id IN (?)", [userIds]);
            await pool.query("DELETE FROM users WHERE id IN (?)", [userIds]);
        }
        const after = await getCounts();
        assert.deepStrictEqual(
            after,
            baseline,
            `DB row counts drifted! before=${JSON.stringify(baseline)} after=${JSON.stringify(after)}`
        );
        console.log("\n  PASS: All table counts restored to exact pre-test baseline");
        await pool.end();
    }

    console.log(`\nPhase 1 Notifications Summary: ${passed} passed, ${failed} failed`);
    if (failed > 0) process.exit(1);
})().catch((err) => {
    console.error("Fatal error:", err);
    process.exit(1);
});
