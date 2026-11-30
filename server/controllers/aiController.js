const aiAssistantService = require('../services/aiAssistantService');

exports.analyze = async (req, res) => {
  try {
    const { query, department, requireExternalProvider } = req.body;
    const result = await aiAssistantService.analyzeWorkforceQuery({
      req,
      query,
      department,
      requireExternalProvider: !!requireExternalProvider
    });
    res.json(result);
  } catch (err) {
    res.status(err.statusCode || 500).json({
      success: false,
      message: err.message || 'AI analytics service error.'
    });
  }
};

exports.getCapabilities = async (req, res) => {
  try {
    const scope = aiAssistantService.buildAuthorizedScope(req.user);
    const providerStatus = aiAssistantService.getProviderStatus();
    res.json({
      success: true,
      provider: providerStatus.provider,
      externalConfigured: providerStatus.externalConfigured,
      scope,
      supportedQueries: [
        'Summarize workforce productivity and top performers',
        'What is the current task completion and overdue rate?',
        'Show today attendance and 7-day trend',
        'Summarize pending and approved leave requests',
        'Compare department performance and workload distribution'
      ]
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};
