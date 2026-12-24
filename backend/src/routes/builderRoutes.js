const express = require("express")
const router = express.Router()
const { protect, allow } = require("../middlewares/authMiddleware")
const builder = require("../controllers/builderController")

//builder dashboard 

router.get(
    "/dashboard",
    protect,
    allow("builder"),
    builder.getDashboard
)

// For agents: list available builders
router.get(
    "/list",
    protect,
    allow("agent"),
    builder.getBuildersList
)

// Assign Agent / Hire Agent
router.get("/assign-agent/properties", protect, allow("builder"), builder.getPropertiesForAssign)
router.get("/assign-agent/agents", protect, allow("builder"), builder.getHiredAgents)
router.get("/assign-agent/agents/available", protect, allow("builder"), builder.getAvailableAgents)
router.post("/assign-agent/agents/:agentId/hire", protect, allow("builder"), builder.hireAgent)
router.get("/assign-agent/assignments", protect, allow("builder"), builder.getAssignments)
router.post("/assign-agent/properties/:propertyId/assign", protect, allow("builder"), builder.assignAgentToProperty)
router.delete("/assign-agent/properties/:propertyId/assign", protect, allow("builder"), builder.unassignAgentFromProperty)

// GET /api/builder/agents/performance — list appointed & former agent performance metrics (must precede /:agentId)
router.get("/agents/performance", protect, allow("builder"), builder.getAgentsPerformance)
router.get("/agents/:agentId/performance", protect, allow("builder"), builder.getAgentPerformanceById)
router.get("/agents/:agentId/listings", protect, allow("builder"), builder.getAgentListings)
router.post("/agents/:agentId/remove", protect, allow("builder"), builder.removeAgent)

// Explicit deal management (builder-scoped)
router.post("/deals", protect, allow("builder"), builder.createDeal)
router.get("/deals", protect, allow("builder"), builder.getDeals)
router.patch("/deals/:dealId/void", protect, allow("builder"), builder.voidDeal)

// GET /api/builder/agents — directory of all registered agents + connection/request status
router.get("/agents", protect, allow("builder"), builder.getAgentsDirectory)

// Builder: incoming connection requests from agents (Agent -> Builder)
router.get("/agent-requests", protect, allow("builder"), builder.getIncomingAgentRequests)
router.post("/agent-requests/:id/accept", protect, allow("builder"), builder.acceptAgentRequest)
router.post("/agent-requests/:id/reject", protect, allow("builder"), builder.rejectAgentRequest)

// GET /api/builder/hire-requests/:id — get full details of a hire request for builder
router.get(
    "/hire-requests/:id",
    protect,
    allow("builder"),
    builder.getHireRequestById
);

module.exports = router