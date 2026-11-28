/**
 * EmpMonitor — PM2 Production Process Ecosystem Configuration
 * Usage:
 *   pm2 start deployment/ecosystem.config.js --env production
 *   pm2 save
 *   pm2 startup
 */

module.exports = {
  apps: [
    {
      name: 'empmonitor-backend',
      script: 'server/server.js',
      cwd: '/var/www/empmonitor',
      instances: 'max', // Scale to available CPU cores or specify explicit number (e.g. 2 or 4)
      exec_mode: 'cluster',
      autorestart: true,
      watch: false,
      max_memory_restart: '1500M',
      restart_delay: 4000,
      max_restarts: 10,
      min_uptime: '10s',
      kill_timeout: 10000, // 10s wait for graceful shutdown before SIGKILL
      listen_timeout: 8000,
      node_args: '--max-old-space-size=2048',
      env_production: {
        NODE_ENV: 'production',
        PORT: 5001
      },
      // Centralized Logging
      output: '/var/log/empmonitor/backend-out.log',
      error: '/var/log/empmonitor/backend-error.log',
      merge_logs: true,
      log_date_format: 'YYYY-MM-DD HH:mm:ss.SSS Z'
    }
  ]
};
