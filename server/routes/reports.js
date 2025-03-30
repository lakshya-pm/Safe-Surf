const express = require('express');
const router = express.Router();
const Report = require('../models/Report');

// Get reports count for a specific domain
router.get('/count/:domain', async (req, res) => {
  try {
    const domain = req.params.domain.toLowerCase();
    const count = await Report.countDocuments({ domain });
    
    res.json({
      domain,
      count
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get report summary for a domain (count by category)
router.get('/summary/:domain', async (req, res) => {
  try {
    const domain = req.params.domain.toLowerCase();
    
    const summary = await Report.aggregate([
      { $match: { domain } },
      { $group: {
          _id: '$category',
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1 } }
    ]);
    
    res.json({
      domain,
      summary
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Submit a new report
router.post('/', async (req, res) => {
  try {
    const { url, category, description, reporterExtensionId } = req.body;
    
    if (!url || !category || !reporterExtensionId) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    
    // Extract domain from URL
    let domain;
    try {
      domain = new URL(url).hostname;
    } catch (e) {
      return res.status(400).json({ error: 'Invalid URL format' });
    }
    
    const report = new Report({
      url,
      domain,
      category,
      description,
      reporterExtensionId
    });
    
    await report.save();
    
    res.status(201).json({
      message: 'Report submitted successfully',
      report
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

module.exports = router; 