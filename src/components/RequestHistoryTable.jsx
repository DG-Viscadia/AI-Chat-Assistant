// src/components/RequestHistoryTable.jsx
import React, { useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle, AlertCircle, Clock, RotateCcw } from 'lucide-react';
import '../styles/RequestHistory.css';

/**
 * RequestHistoryTable Component
 * Completely rewritten implementation using clean, semantic HTML and robust CSS.
 */
export default function RequestHistoryTable({ requests = [], isLoading = false, onRefresh }) {
    const [isCollapsed, setIsCollapsed] = useState(false);

    // 1. Sort: In-progress first, then by timestamp (newest first)
    const sortedRequests = [...requests].sort((a, b) => {
        const sA = (a.status || '').toUpperCase();
        const sB = (b.status || '').toUpperCase();
        const inProgressA = (sA === 'IN_PROGRESS' || sA === 'PROCESSING') ? 1 : 0;
        const inProgressB = (sB === 'IN_PROGRESS' || sB === 'PROCESSING') ? 1 : 0;
        if (inProgressA !== inProgressB) return inProgressB - inProgressA;
        const timeA = new Date(a.file_generation_timestamp || 0).getTime();
        const timeB = new Date(b.file_generation_timestamp || 0).getTime();
        return timeB - timeA;
    });

    // 2. Formatting Helper
    const formatTime = (ts) => {
        if (!ts) return '-';
        try {
            return new Date(ts).toLocaleString('en-US', {
                month: 'short', day: 'numeric', year: 'numeric',
                hour: '2-digit', minute: '2-digit'
            });
        } catch { return '-'; }
    };

    // 3. Status Helper
    const getStatusConfig = (status) => {
        const s = (status || '').toUpperCase();
        if (s === 'COMPLETED' || s === 'SUCCESS') {
            return { label: 'SUCCESS', className: 'success', icon: <CheckCircle size={14} /> };
        }
        if (s === 'IN_PROGRESS' || s === 'PROCESSING') {
            return { label: 'IN PROGRESS', className: 'processing', icon: <Clock size={14} /> };
        }
        if (s === 'FAILED' || s === 'ERROR') {
            return { label: 'FAILED', className: 'failed', icon: <AlertCircle size={14} /> };
        }
        return { label: status || 'UNKNOWN', className: 'default', icon: <Clock size={14} /> };
    };

    return (
        <div className="rh-container">
            {/* Header / Toggle Section */}
            <div
                className={`rh-header ${!isCollapsed ? 'is-expanded' : ''}`}
                onClick={() => setIsCollapsed(!isCollapsed)}
                role="button"
                tabIndex={0}
                aria-expanded={!isCollapsed}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && setIsCollapsed(!isCollapsed)}
            >
                <div className="rh-header-left">
                    {isCollapsed ? <ChevronRight size={20} /> : <ChevronDown size={20} />}
                    <h3 className="rh-title">Request History</h3>
                    <span className="rh-count">{requests.length} total</span>
                </div>

                <div className="rh-header-right">
                    {/* Stop propagation so clicking refresh doesn't toggle collapse */}
                    <button
                        className="rh-refresh-btn"
                        onClick={(e) => {
                            e.stopPropagation();
                            onRefresh?.();
                        }}
                        title="Refresh data"
                        disabled={isLoading}
                    >
                        <RotateCcw size={16} className={isLoading ? 'rh-icon-rotate' : ''} />
                    </button>
                </div>
            </div>

            {/* Table Body (Collapsible) */}
            {!isCollapsed && (
                <div className="rh-table-wrapper">
                    {requests.length === 0 ? (
                        <div className="rh-empty">No requests found.</div>
                    ) : (
                        <table className="rh-table">
                            <thead>
                                <tr>
                                    <th>Asset</th>
                                    <th>Tumor</th>
                                    <th>Indication</th>
                                    <th>Status</th>
                                    <th>Created</th>
                                </tr>
                            </thead>
                            <tbody>
                                {sortedRequests.map((req) => {
                                    // Robust data access
                                    const meta = req.model_details || {};
                                    const asset = req.asset || meta.asset || 'Unknown';
                                    const tumor = req.indication || meta.indication || '-';
                                    const indication = req.sub_indication || meta.sub_indication || '-';
                                    const { label, className, icon } = getStatusConfig(req.status);

                                    return (
                                        <tr key={req.model_uuid || req.request_id || Math.random()}>
                                            <td><strong>{asset}</strong></td>
                                            <td>{tumor}</td>
                                            <td>{indication}</td>
                                            <td>
                                                <span className={`rh-status ${className}`}>
                                                    {icon} {label}
                                                </span>
                                            </td>
                                            <td style={{ color: '#6b7280', fontSize: '13px' }}>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                                    <Clock size={14} color="#9ca3af" />
                                                    {formatTime(req.file_generation_timestamp)}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    )}
                </div>
            )}
        </div>
    );
}
