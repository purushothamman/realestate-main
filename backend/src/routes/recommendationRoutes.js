const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const recommendationActivityController = require('../controllers/recommendationActivityController');
const recommendationController = require('../controllers/recommendationController');
const feedbackPrivacyController = require('../controllers/recommendationFeedbackPrivacyController');

// Require authenticated JWT on all recommendation endpoints
router.use(protect);

// Phase 7: Authenticated Hybrid Recommendation Feed
router.get('/', recommendationController.getRecommendations);

// Phase 8: Recommendation Feedback
router.get('/feedback', feedbackPrivacyController.getMyFeedback);
router.post('/feedback', feedbackPrivacyController.submitFeedback);
router.delete('/feedback/:propertyId', feedbackPrivacyController.undoFeedback);

// Phase 8: Recommendation Privacy & Personalisation Controls
router.get('/privacy', feedbackPrivacyController.getPrivacySettings);
router.put('/privacy', feedbackPrivacyController.updatePrivacySettings);
router.patch('/privacy', feedbackPrivacyController.updatePrivacySettings);
router.post('/privacy/clear-activity', feedbackPrivacyController.clearActivityHistory);
router.post('/privacy/reset-interests', feedbackPrivacyController.resetInferredInterests);

router.post('/activity/search', recommendationActivityController.recordSearchActivity);

// Phase 4: Behaviour Analysis & Inferred Interests (always scoped to req.user.id)
router.get('/interests', recommendationActivityController.getInferredInterests);
router.post('/interests/recalculate', recommendationActivityController.recalculateInferredInterests);

module.exports = router;
