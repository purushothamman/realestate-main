const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const recommendationActivityController = require('../controllers/recommendationActivityController');

// Require authenticated JWT on all recommendation activity endpoints
router.use(protect);

router.post('/activity/search', recommendationActivityController.recordSearchActivity);

// Phase 4: Behaviour Analysis & Inferred Interests (always scoped to req.user.id)
router.get('/interests', recommendationActivityController.getInferredInterests);
router.post('/interests/recalculate', recommendationActivityController.recalculateInferredInterests);

module.exports = router;
