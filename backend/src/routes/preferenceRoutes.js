const express = require('express');
const router = express.Router();
const { protect } = require('../middlewares/authMiddleware');
const preferenceController = require('../controllers/preferenceController');

// All preference endpoints require a valid authenticated JWT
router.use(protect);

// Static options route before parameterized routes
router.get('/options', preferenceController.getPreferenceOptions);

// Remove an individual multi-value preference item (scoped strictly to authenticated user)
router.delete('/items/:category/:itemId', preferenceController.deletePreferenceItem);

// Explicit user preference CRUD
router.get('/', preferenceController.getMyPreferences);
router.post('/', preferenceController.savePreferences);
router.put('/', preferenceController.updatePreferences);
router.patch('/', preferenceController.updatePreferences);
router.delete('/', preferenceController.deleteMyPreferences);

module.exports = router;
