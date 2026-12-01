import React, { useEffect, useState, useCallback } from 'react';
import {
  agentChat,
  agentAnalyzeWorkload,
  agentAnalyzeTasks,
  agentAnalyzeDepartment,
  getAgentProposals,
  approveAgentProposal,
  rejectAgentProposal,
  executeAgentProposal,
  getAgentExecutions
} from '../services/api';
import { getSocket } from '../services/socket';
import AgentChatPanel from '../components/agent/AgentChatPanel';
import AgentPlanViewer from '../components/agent/AgentPlanViewer';
import AgentApprovalDialog from '../components/agent/AgentApprovalDialog';
import AgentExecutionHistory from '../components/agent/AgentExecutionHistory';

const WorkforceAgent = () => {
  const user = JSON.parse(localStorage.getItem('emp_user') || '{}');
  const isAdminOrManager =
    !!user.isAdmin ||
    ['admin', 'manager', 'department manager', 'system administrator', 'team lead'].includes(
      String(user.role || '').toLowerCase()
    );

  const [messages, setMessages] = useState([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [intel, setIntel] = useState(null);
  const [proposals, setProposals] = useState([]);
  const [executions, setExecutions] = useState([]);
  const [activeProposal, setActiveProposal] = useState(null);
  const [busyAction, setBusyAction] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  const loadWorkspace = useCallback(async () => {
    if (!isAdminOrManager) return;
    try {
      const [deptRes, propRes, execRes] = await Promise.all([
        agentAnalyzeDepartment({}),
        getAgentProposals({ limit: 10 }),
        getAgentExecutions({ limit: 10 })
      ]);
      setIntel(deptRes.data);
      setProposals(propRes.data.items || []);
      setExecutions(execRes.data.items || []);
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Unable to load workforce intelligence.');
    }
  }, [isAdminOrManager]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace]);

  useEffect(() => {
    const socket = getSocket();
    if (!socket) return undefined;
    const refresh = () => loadWorkspace();
    socket.on('agent_proposal_created', refresh);
    socket.on('agent_proposal_approved', refresh);
    socket.on('agent_proposal_rejected', refresh);
    socket.on('agent_execution_completed', refresh);
    socket.on('agent_execution_failed', refresh);
    return () => {
      socket.off('agent_proposal_created', refresh);
      socket.off('agent_proposal_approved', refresh);
      socket.off('agent_proposal_rejected', refresh);
      socket.off('agent_execution_completed', refresh);
      socket.off('agent_execution_failed', refresh);
    };
  }, [loadWorkspace]);

  const handleSendMessage = async (text) => {
    setErrorMsg('');
    setMessages((prev) => [...prev, { role: 'user', text }]);
    setChatLoading(true);
    try {
      const res = await agentChat({ message: text });
      const data = res.data;
      setMessages((prev) => [
        ...prev,
        {
          role: 'agent',
          intent: data.intent,
          text: data.response,
          toolsUsed: data.toolsUsed || [],
          recommendations: data.recommendations || []
        }
      ]);
      if (data.proposalId) {
        await loadWorkspace();
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'Agent request failed.';
      setErrorMsg(msg);
      setMessages((prev) => [...prev, { role: 'agent', intent: 'error', text: msg }]);
    } finally {
      setChatLoading(false);
    }
  };

  const handleGenerateProposal = async (mode) => {
    setErrorMsg('');
    setStatusBanner('');
    setBusyAction(true);
    try {
      const res =
        mode === 'workload'
          ? await agentAnalyzeWorkload({ createProposal: true })
          : await agentAnalyzeTasks({ createProposal: true });
      if (res.data.proposalId) {
        setStatusBanner(`Created proposal ${res.data.proposalId} awaiting your approval.`);
      } else {
        setStatusBanner(res.data.explanation || 'Analysis completed; no reassignment actions needed.');
      }
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Failed to generate proposal.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleApprove = async (proposalId) => {
    setBusyAction(true);
    setErrorMsg('');
    try {
      const res = await approveAgentProposal(proposalId);
      setActiveProposal(res.data.proposal);
      setStatusBanner(`Proposal ${proposalId} approved. Click "Execute Approved Actions" to apply.`);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Approval failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleReject = async (proposalId, reason) => {
    setBusyAction(true);
    setErrorMsg('');
    try {
      await rejectAgentProposal(proposalId, reason);
      setActiveProposal(null);
      setStatusBanner(`Proposal ${proposalId} rejected.`);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Rejection failed.');
    } finally {
      setBusyAction(false);
    }
  };

  const handleExecute = async (proposalId) => {
    setBusyAction(true);
    setErrorMsg('');
    try {
      await executeAgentProposal(proposalId);
      setActiveProposal(null);
      setStatusBanner(`Proposal ${proposalId} executed and recorded in AuditLog.`);
      await loadWorkspace();
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'Execution failed.');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
        <div>
          <h1 style={{ margin: 0 }}>Workforce AI Agent</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '14px' }}>
            Observe &rarr; Analyse &rarr; Plan &rarr; Recommend &rarr; Explain &rarr; Approve &rarr; Execute
          </p>
        </div>
        {isAdminOrManager && (
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary" disabled={busyAction} onClick={() => handleGenerateProposal('workload')}>
              Propose Workload Rebalance
            </button>
            <button type="button" className="btn btn-primary" disabled={busyAction} onClick={() => handleGenerateProposal('tasks')}>
              Propose Task Triage
            </button>
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#fee2e2', color: '#991b1b' }}>
          {errorMsg}
        </div>
      )}
      {statusBanner && (
        <div className="card" style={{ padding: '12px', marginBottom: '12px', backgroundColor: '#dcfce7', color: '#166534' }}>
          {statusBanner}
        </div>
      )}

      {isAdminOrManager && intel && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', marginBottom: '16px' }}>
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Overloaded Employees</div>
            <div style={{ fontSize: '24px', fontWeight: 700 }}>{intel.workloadSummary?.overloadedCount ?? 0}</div>
          </div>
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Overdue Tasks</div>
            <div style={{ fontSize: '24px', fontWeight: 700 }}>{intel.taskSummary?.overdueCount ?? 0}</div>
          </div>
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Unassigned Tasks</div>
            <div style={{ fontSize: '24px', fontWeight: 700 }}>{intel.taskSummary?.unassignedCount ?? 0}</div>
          </div>
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Available Capacity Staff</div>
            <div style={{ fontSize: '24px', fontWeight: 700 }}>{intel.workloadSummary?.availableCapacityCount ?? 0}</div>
          </div>
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>ML Inference Status</div>
            <div style={{ fontSize: '16px', fontWeight: 700, marginTop: '6px' }}>
              {intel.mlAvailable ? 'Connected (Live)' : 'Unavailable (Heuristic)'}
            </div>
          </div>
        </div>
      )}

      <AgentChatPanel messages={messages} loading={chatLoading} onSendMessage={handleSendMessage} />

      {isAdminOrManager && (
        <>
          <h3 style={{ marginTop: '8px', marginBottom: '10px' }}>Agent Proposals (Human-in-the-Loop)</h3>
          {proposals.length === 0 ? (
            <div className="card" style={{ padding: '16px', marginBottom: '16px', fontSize: '13px', color: 'var(--text-secondary)' }}>
              No proposals created yet. Use the chat or quick buttons above to generate a structured plan.
            </div>
          ) : (
            proposals.map((prop) => (
              <AgentPlanViewer key={prop.proposalId} proposal={prop} onOpenApproval={setActiveProposal} />
            ))
          )}

          <AgentExecutionHistory executions={executions} />
        </>
      )}

      <AgentApprovalDialog
        proposal={activeProposal}
        busy={busyAction}
        onApprove={handleApprove}
        onReject={handleReject}
        onExecute={handleExecute}
        onClose={() => setActiveProposal(null)}
      />
    </div>
  );
};

export default WorkforceAgent;
