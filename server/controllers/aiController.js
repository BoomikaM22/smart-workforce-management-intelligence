const aiAssistantService = require('../services/aiAssistantService');

exports.analyze = async (req, res) => {
  try {
    const { query, department, requireExternalProvider, outputFormat } = req.body;
    const result = await aiAssistantService.analyzeWorkforceQuery({
      req,
      query,
      department,
      requireExternalProvider: !!requireExternalProvider,
      outputFormat: outputFormat || 'auto'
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
        'Generate an executive dashboard report as an image',
        'Summarize workforce productivity, top performers, and completion timing',
        'What is the current task completion, overdue rate, and project progress?',
        'Show today attendance and 7-day trend',
        'Summarize leave and short permission requests',
        'Compare department performance and document access requests'
      ]
    });
  } catch (err) {
    res.status(err.statusCode || 500).json({ success: false, message: err.message });
  }
};
