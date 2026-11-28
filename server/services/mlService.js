/**
 * SWMI ML Microservice Client Service
 * Communicates with the FastAPI service on port 8000.
 */

const ML_SERVICE_URL = process.env.ML_SERVICE_URL || 'http://localhost:8000';

class MLService {
  async getHealth() {
    try {
      const res = await fetch(`${ML_SERVICE_URL}/health`, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`ML service returned status ${res.status}`);
      return await res.json();
    } catch (err) {
      console.warn('ML Service Health Warning:', err.message);
      return { status: 'offline', error: err.message };
    }
  }

  async getModelMetrics() {
    try {
      const res = await fetch(`${ML_SERVICE_URL}/metrics`, { signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`ML service returned status ${res.status}`);
      return await res.json();
    } catch (err) {
      console.error('Error fetching ML metrics:', err.message);
      throw err;
    }
  }

  async predictTaskDuration(payload) {
    try {
      const res = await fetch(`${ML_SERVICE_URL}/predict/task-duration`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
      });
      if (!res.ok) throw new Error(`ML service returned status ${res.status}`);
      return await res.json();
    } catch (err) {
      console.error('Error predicting task duration:', err.message);
      throw err;
    }
  }

  async detectWorkloadAnomaly(payload) {
    try {
      const res = await fetch(`${ML_SERVICE_URL}/detect/workload-anomaly`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000)
      });
      if (!res.ok) throw new Error(`ML service returned status ${res.status}`);
      return await res.json();
    } catch (err) {
      console.error('Error detecting workload anomaly:', err.message);
      throw err;
    }
  }
}

module.exports = new MLService();
